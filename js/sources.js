// EXOTIC — music source providers + download manager.
// Every provider must only return tracks whose license explicitly allows downloading.
// To add a source later (e.g. a store you bought music from with a download API), implement:
//   { id, name, description, search(query) -> [{ id, title, artist, album, license, licenseUrl, art, provider }],
//     tracks(item) -> [{ title, artist, album, track, url, size, duration, license, licenseUrl, art }] }
import { db, uid } from './db.js';

const IA = 'https://archive.org';
const MUSIC_Q = '(collection:netlabels OR collection:audio_music OR collection:opensource_audio OR collection:freemusicarchive) AND NOT collection:librivoxaudio AND NOT collection:podcasts AND NOT subject:(audiobook OR podcast OR librivox)';
const LICENSE_Q = '(licenseurl:*creativecommons.org* OR licenseurl:*publicdomain*)';

function licenseName(url = '') {
  if (/publicdomain\/zero/.test(url)) return 'CC0 (Public Domain)';
  if (/publicdomain/.test(url)) return 'Public Domain';
  const m = url.match(/licenses\/([a-z\-]+)\/([\d.]+)/i);
  return m ? `CC ${m[1].toUpperCase()} ${m[2]}` : 'Creative Commons';
}

export const InternetArchive = {
  id: 'ia', name: 'Internet Archive',
  description: 'Public-domain and Creative Commons recordings from archive.org. Every result is licensed for free download.',
  async search(query, page = 1) {
    // Music collections only (the archive's audio section also holds audiobooks and podcasts)
    const q = `(${query}) AND mediatype:audio AND ${MUSIC_Q} AND ${LICENSE_Q} AND format:(MP3 OR "VBR MP3")`;
    const params = new URLSearchParams({ q, rows: '30', page: String(page), output: 'json' });
    params.append('sort[]', 'downloads desc');
    ['identifier', 'title', 'creator', 'licenseurl', 'date'].forEach(f => params.append('fl[]', f));
    const r = await fetch(`${IA}/advancedsearch.php?${params}`);
    if (!r.ok) throw new Error('Catalog search failed (' + r.status + ')');
    const j = await r.json();
    return j.response.docs.filter(d => d.licenseurl).map(d => ({
      id: d.identifier, provider: 'ia',
      title: [].concat(d.title || d.identifier)[0],
      artist: [].concat(d.creator || 'Unknown Artist')[0],
      license: licenseName(d.licenseurl), licenseUrl: d.licenseurl,
      art: `${IA}/services/img/${encodeURIComponent(d.identifier)}`,
      year: (d.date || '').slice(0, 4),
    }));
  },
  async tracks(item, quality = 'high') {
    const r = await fetch(`${IA}/metadata/${encodeURIComponent(item.id)}`);
    if (!r.ok) throw new Error('Could not load album (' + r.status + ')');
    const m = await r.json();
    const lic = m.metadata?.licenseurl;
    if (!lic || !/(creativecommons\.org|publicdomain)/.test(lic)) throw new Error('This item has no download license — skipped.');
    const mp3 = (m.files || []).filter(f => /\.mp3$/i.test(f.name));
    const low = mp3.filter(f => /_64kb\.mp3$/i.test(f.name));
    const high = mp3.filter(f => !/_64kb\.mp3$/i.test(f.name) && !/_vbr\.m3u/i.test(f.name));
    const pick = quality === 'data-saver' ? (low.length ? low : high) : (high.length ? high : low);
    const img = (m.files || []).find(f => /\.(jpe?g|png)$/i.test(f.name) && f.source === 'original') || (m.files || []).find(f => /\.(jpe?g|png)$/i.test(f.name));
    const dlArt = img ? `${IA}/download/${encodeURIComponent(item.id)}/${img.name.split('/').map(encodeURIComponent).join('/')}` : null;
    const album = [].concat(m.metadata.title || item.title)[0];
    const artist = [].concat(m.metadata.creator || item.artist)[0];
    const parseLen = l => { if (!l) return 0; if (String(l).includes(':')) { return String(l).split(':').reduce((a, x) => a * 60 + +x, 0); } return +l || 0; };
    return pick.map((f, i) => ({
      key: `ia:${item.id}/${f.name}`,
      title: f.title || f.name.replace(/(_64kb)?\.mp3$/i, '').replace(/^\d+[\s_.\-]*/, '').replace(/_/g, ' '),
      artist: f.creator || f.artist || artist, album: f.album || album,
      track: String(f.track || i + 1).split('/')[0], genre: [].concat(m.metadata.subject || [])[0] || '',
      url: `${IA}/download/${encodeURIComponent(item.id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
      size: +f.size || 0, duration: parseLen(f.length), license: licenseName(lic), licenseUrl: lic,
      art: item.art, dlArt, pageUrl: `${IA}/details/${item.id}`,
    })).sort((a, b) => (+a.track || 0) - (+b.track || 0));
  },
};

export const providers = [InternetArchive];

// ---------------- Download manager ----------------
export class Downloads extends EventTarget {
  constructor(onSaved) { super(); this.jobs = new Map(); this.onSaved = onSaved; }
  list() { return [...this.jobs.values()].reverse(); }
  _emit() { this.dispatchEvent(new Event('change')); }

  async isDownloaded(key) { return (await db.byIndex('tracks', 'sourceUrl', key)).length > 0; }

  async start(t) {
    const existing = this.jobs.get(t.key);
    if (existing && (existing.status === 'downloading' || existing.status === 'queued')) return;
    if (await this.isDownloaded(t.key)) { this.jobs.set(t.key, { ...t, status: 'done', progress: 1, note: 'Already in your library' }); this._emit(); return; }
    const job = { ...t, status: 'queued', progress: 0, received: 0, error: null, ctrl: new AbortController() };
    this.jobs.set(t.key, job); this._emit();
    this._pump();
  }

  _pump() { // max 2 concurrent downloads: kind to the network and the battery
    const active = [...this.jobs.values()].filter(j => j.status === 'downloading').length;
    const next = [...this.jobs.values()].find(j => j.status === 'queued');
    if (next && active < 2) { this._run(next); this._pump(); }
  }

  async _run(job) {
    job.status = 'downloading'; this._emit();
    try {
      const r = await fetch(job.url, { signal: job.ctrl.signal });
      if (!r.ok) throw new Error('Server responded ' + r.status);
      const total = +r.headers.get('content-length') || job.size || 0;
      const reader = r.body.getReader(); const chunks = []; let got = 0, last = 0;
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        chunks.push(value); got += value.length; job.received = got;
        job.progress = total ? got / total : 0;
        if (Date.now() - last > 200) { last = Date.now(); this._emit(); }
      }
      const blob = new Blob(chunks, { type: 'audio/mpeg' });
      if (blob.size < 1024) throw new Error('Download was empty');
      let artBlob = null;
      if (job.dlArt) try { const ar = await fetch(job.dlArt); if (ar.ok) artBlob = await ar.blob(); } catch {}
      await this.onSaved(job, blob, artBlob);
      job.status = 'done'; job.progress = 1;
    } catch (e) {
      if (e.name === 'AbortError') { job.status = 'cancelled'; }
      else { job.status = 'failed'; job.error = navigator.onLine ? e.message : 'You are offline'; }
    }
    this._emit(); this._pump();
  }

  cancel(key) { const j = this.jobs.get(key); if (!j) return; if (j.status === 'queued') { j.status = 'cancelled'; this._emit(); } else j.ctrl?.abort(); }
  retry(key) { const j = this.jobs.get(key); if (!j) return; this.jobs.delete(key); this.start(j); }
  clearFinished() { for (const [k, j] of this.jobs) if (['done', 'cancelled', 'failed'].includes(j.status)) this.jobs.delete(k); this._emit(); }
}

export { uid };
