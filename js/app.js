// EXOTIC — UI layer. Views are plain template strings; all user/file/catalog text is escaped.
import { db, uid } from './db.js';
import { readTags, guessFromFilename, audioDuration, compressArt, hashFile } from './meta.js';
import { Player } from './player.js';
import { providers, Downloads } from './sources.js';

const VERSION = '1.1.1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const fmtBytes = b => b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(0, Math.round(b / 1e3)) + ' KB';
const hashStr = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const AUDIO_EXT = /\.(mp3|flac|m4a|aac|wav|ogg|oga|opus|alac|aif|aiff|mp4)$/i;

const I = {
  play: '<svg viewBox="0 0 24 24" class="fill"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" class="fill"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.7l2.4 4.6c1.1 1.7 2.3 2.7 4.3 2.7H21m0 0l-2.5-2.5M21 17l-2.5 2.5M3 17h3.5c1.3 0 2.2-.4 3-1.2M21 7h-3.5c-1.3 0-2.2.4-3 1.2M21 7l-2.5-2.5M21 7l-2.5 2.5"/></svg>',
  repeat: '<svg viewBox="0 0 24 24"><path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1"/></svg>',
  repeat1: '<svg viewBox="0 0 24 24"><path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1"/><path d="M11.5 10.5l1.5-1v5"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  retry: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg>',
  queue: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M4 6h11M4 12h11M4 18h7M17 14l4 3-4 3z"/></svg>',
  addlist: '<svg viewBox="0 0 24 24"><path d="M4 6h11M4 12h11M4 18h7M18 14v7M14.5 17.5h7"/></svg>',
  album: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/></svg>',
  artist: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.4-6.5 8-6.5s7 2 8 6.5"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20 16l-5-5-8 8.5"/></svg>',
  import: '<svg viewBox="0 0 24 24"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2 2 4-4"/></svg>',
};

// ---------------- State ----------------
const S = {
  tracks: [], byId: new Map(), playlists: [],
  settings: { accent: 'aurora', oled: false, quality: 'high', sort: 'added', libTab: 'songs' },
  recentSearches: [], embeds: [], ctx: 'Your library', editPl: false, catalog: { q: '', results: null, loading: false, error: '' },
};
const artCache = new Map();

async function loadLibrary() {
  S.tracks = await db.all('tracks');
  S.byId = new Map(S.tracks.map(t => [t.id, t]));
  S.playlists = (await db.all('playlists')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  for (const p of S.playlists) if (p.spotify && syncSpotify(p)) db.put('playlists', p);
}

// ---------------- Spotify: playlist import (CSV) + official embeds ----------------
// EXOTIC never downloads Spotify audio. Imported playlists are matched against songs you own;
// the rest are listed as "missing" with legal places to get them. Embeds use Spotify's own player (online only).
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\((?:feat|ft|with)[^)]*\)|\[(?:feat|ft|with)[^\]]*\]/g, ' ')
  .replace(/\s-\s.*\b(remaster(ed)?|version|edit|live|mix|mono|stereo|from)\b.*$/, '')
  .replace(/\s(feat|ft)\.?\s.*$/, '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
function findMatch(e) {
  const t = norm(e.title), a = norm((e.artist || '').split(/,|;| & /)[0]);
  if (!t) return null;
  const hits = S.tracks.filter(x => norm(x.title) === t);
  const good = hits.find(x => { const xa = norm(x.artist); return !a || !xa || xa.includes(a) || a.includes(xa); });
  return good ? good.id : null;
}
function syncSpotify(p) {
  const matched = p.spotify.entries.filter(e => !e.skip).map(e => { if (!(e.trackId && S.byId.has(e.trackId))) e.trackId = findMatch(e); return e.trackId; }).filter(Boolean);
  const keep = p.trackIds.filter(id => S.byId.has(id));
  const next = [...keep, ...matched.filter(id => !keep.includes(id))];
  const changed = next.join() !== p.trackIds.join();
  p.trackIds = next; return changed;
}
function removeFromPlaylist(p, id) {
  p.trackIds = p.trackIds.filter(x => x !== id);
  if (p.spotify) p.spotify.entries.forEach(e => { if (e.trackId === id) e.skip = true; });
}
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
function entriesFromCSV(text) {
  const rows = parseCSV(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw new Error('That file has no songs in it.');
  const h = rows[0].map(x => x.trim().toLowerCase());
  const col = (...names) => { for (const n of names) { const i = h.findIndex(x => x === n); if (i >= 0) return i; } for (const n of names) { const i = h.findIndex(x => x.includes(n)); if (i >= 0) return i; } return -1; };
  const ti = col('track name', 'name', 'title', 'song'), ai = col('artist name(s)', 'artist name', 'artists', 'artist'), al = col('album name', 'album'), ui = col('track uri', 'spotify uri', 'uri');
  if (ti < 0) throw new Error('Could not find a song-name column. Export the playlist with Exportify and try again.');
  return rows.slice(1).map(r => ({ title: (r[ti] || '').trim(), artist: ai >= 0 ? (r[ai] || '').trim() : '', album: al >= 0 ? (r[al] || '').trim() : '', uri: ui >= 0 ? (r[ui] || '').trim() : '' })).filter(e => e.title);
}
function entriesFromText(text) { // one song per line: "Artist - Title"
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.+?)\s[-–—]\s(.+)$/); return m ? { artist: m[1].trim(), title: m[2].trim(), album: '', uri: '' } : { artist: '', title: l, album: '', uri: '' }; });
}
async function createSpotifyPlaylist(name, entries) {
  const p = { id: uid(), name: name || 'Spotify playlist', description: 'Imported from Spotify', trackIds: [], createdAt: Date.now(), artId: null, spotify: { entries, importedAt: Date.now() } };
  syncSpotify(p); await savePlaylist(p);
  const owned = p.trackIds.length;
  toast(`Imported ${entries.length} songs · ${owned} already in your library`, 4000);
  location.hash = '#/playlist/' + p.id;
}
function parseSpotifyUrl(u) {
  u = String(u || '').trim();
  let m = u.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{10,})/);
  if (!m) m = u.match(/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]{10,})$/);
  return m ? { type: m[1], id: m[2] } : null;
}
const embedSrc = e => `https://open.spotify.com/embed/${e.type}/${encodeURIComponent(e.id)}?utm_source=exotic&theme=0`;
const embedFrame = (e, h) => `<iframe title="Spotify ${esc(e.type)}" src="${embedSrc(e)}" width="100%" height="${h || (e.type === 'track' || e.type === 'episode' ? 152 : 352)}" frameborder="0" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" style="border-radius:14px;display:block"></iframe>`;
function buyLinks(e) {
  const q = encodeURIComponent(`${e.artist ? e.artist.split(',')[0] + ' ' : ''}${e.title}`);
  return [['Freegal (free with library card)', 'https://www.freegalmusic.com/'], ['Apple / iTunes', `https://music.apple.com/us/search?term=${q}`], ['Amazon MP3', `https://www.amazon.com/s?k=${q}&i=digital-music`], ['Bandcamp', `https://bandcamp.com/search?q=${q}`]];
}

const albumKey = t => (t.album || 'Unknown Album').trim().toLowerCase();
function albums() {
  const m = new Map();
  for (const t of S.tracks) {
    const k = albumKey(t); if (!m.has(k)) m.set(k, { key: k, name: t.album || 'Unknown Album', artist: t.artist, tracks: [], artId: null, lastPlayed: 0, addedAt: 0 });
    const a = m.get(k); a.tracks.push(t); a.artId ||= t.artId; a.lastPlayed = Math.max(a.lastPlayed, t.lastPlayed || 0); a.addedAt = Math.max(a.addedAt, t.addedAt || 0);
    if (a.artist !== t.artist) a.various = true;
  }
  for (const a of m.values()) { if (a.various) a.artist = 'Various Artists'; a.tracks.sort((x, y) => (x.track || 999) - (y.track || 999) || x.title.localeCompare(y.title)); }
  return [...m.values()];
}
function artists() {
  const m = new Map();
  for (const t of S.tracks) {
    const k = (t.artist || 'Unknown Artist').trim().toLowerCase();
    if (!m.has(k)) m.set(k, { key: k, name: t.artist || 'Unknown Artist', tracks: [], artId: null });
    const a = m.get(k); a.tracks.push(t); a.artId ||= t.artId;
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------- Artwork (lazy-loaded) ----------------
const gradient = seed => { const h = hashStr(seed) % 360; return `linear-gradient(135deg, hsl(${h} 65% 52%), hsl(${(h + 55) % 360} 70% 22%))`; };
function art(artId, seed, cls = '', label) {
  const l = (label ?? seed ?? '?').trim().charAt(0).toUpperCase() || '♪';
  return `<div class="art gen ${cls}" ${artId ? `data-art="${esc(artId)}"` : ''} data-l="${esc(l)}" style="--gen:${gradient(seed || '')}"></div>`;
}
async function artUrl(artId) {
  if (!artId) return null;
  if (artCache.has(artId)) return artCache.get(artId);
  const blob = await db.get('art', artId);
  const url = blob ? URL.createObjectURL(blob) : null;
  artCache.set(artId, url); return url;
}
const io = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); paintArt(e.target); }
}, { rootMargin: '300px' });
async function paintArt(el) {
  const url = await artUrl(el.dataset.art);
  if (url) { el.style.backgroundImage = `url("${url}")`; el.classList.remove('gen'); }
}
function hydrate(root = document) { $$('.art[data-art]', root).forEach(el => io.observe(el)); }

// ---------------- Toast ----------------
let toastT;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }

// ---------------- Player ----------------
const player = new Player({ getTrack: async id => S.byId.get(id) || db.get('tracks', id), getArtUrl: t => artUrl(t.artId) });
function playIds(ids, i = 0, ctx = 'Your library', opts) { S.ctx = ctx; db.put('kv', ctx, 'ctx'); player.playList(ids, i, opts); }

// ---------------- Import ----------------
async function importFiles(files) {
  files = [...files];
  if (!files.length) return;
  navigator.storage?.persist?.();
  let added = 0, dup = 0, bad = 0, n = 0;
  const probe = document.createElement('audio');
  for (const f of files) {
    n++; toast(`Importing ${n} of ${files.length}…`, 60000);
    try {
      if (!AUDIO_EXT.test(f.name) && !f.type.startsWith('audio/')) { bad++; continue; }
      const mime = f.type || mimeFromExt(f.name);
      if (mime && probe.canPlayType(mime) === '' && !/\.(flac|m4a|aac|mp3|wav)$/i.test(f.name)) { bad++; continue; }
      const hash = await hashFile(f);
      if ((await db.byIndex('tracks', 'hash', hash)).length) { dup++; continue; }
      await saveTrack(f, { source: 'import', hash, fileName: f.name, mime });
      added++;
    } catch (e) { console.error(e); bad++; }
  }
  await loadLibrary(); render();
  toast([added && `Added ${added} song${added > 1 ? 's' : ''}`, dup && `${dup} duplicate${dup > 1 ? 's' : ''} skipped`, bad && `${bad} unsupported`].filter(Boolean).join(' · ') || 'Nothing imported', 4000);
}
const mimeFromExt = n => ({ mp3: 'audio/mpeg', flac: 'audio/flac', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff' })[n.split('.').pop().toLowerCase()] || '';

async function saveTrack(blob, extra) {
  const tags = await readTags(blob);
  const guess = extra.fileName ? guessFromFilename(extra.fileName) : {};
  const meta = extra.meta || {};
  const title = tags.title || meta.title || guess.title || 'Untitled';
  const artist = tags.artist || meta.artist || guess.artist || 'Unknown Artist';
  const album = tags.album || meta.album || '';
  const duration = (await audioDuration(blob)) || meta.duration || 0;
  let artBlob = null, artId = null;
  const pic = tags.picture || extra.artBlob;
  if (pic) {
    artBlob = await compressArt(pic);
    if (artBlob) artId = 'art:' + (album ? hashStr(album.toLowerCase() + '|' + artist.toLowerCase()) : uid());
    if (artId && await db.get('art', artId)) artBlob = null; // shared album art already stored
  } else if (album) { // no embedded art: reuse the album's cover if another track has one
    const shared = 'art:' + hashStr(album.toLowerCase() + '|' + artist.toLowerCase());
    if (await db.get('art', shared)) artId = shared;
  }
  const track = {
    id: uid(), title, artist, album, track: parseInt(tags.track || meta.track || guess.track) || null,
    genre: tags.genre || meta.genre || '', year: tags.year || meta.year || '', duration, size: blob.size,
    mime: extra.mime || blob.type || 'audio/mpeg', hash: extra.hash, artId,
    source: extra.source, license: meta.license || '', licenseUrl: meta.licenseUrl || '', sourceUrl: extra.sourceUrl || '', pageUrl: meta.pageUrl || '',
    fileName: extra.fileName || '', addedAt: Date.now(), lastPlayed: 0, plays: 0, favorite: false,
  };
  await db.addTrack(track, blob, artBlob);
  return track;
}

// ---------------- Downloads ----------------
const downloads = new Downloads(async (job, blob, artBlob) => {
  const hash = await hashFile(blob);
  if ((await db.byIndex('tracks', 'hash', hash)).length) { job.note = 'Already in your library'; return; }
  await saveTrack(blob, { source: 'download', hash, sourceUrl: job.key, artBlob, mime: 'audio/mpeg', meta: job, fileName: job.url.split('/').pop() });
  await loadLibrary();
  if (['home', 'library'].includes(route().name)) render();
});
downloads.addEventListener('change', () => { if (route().name === 'discover') renderDownloadsPanel(); if (route().name === 'catalog') refreshCatalogButtons(); });

// ---------------- Router ----------------
function route() {
  const [name = 'home', a, b] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { name: name || 'home', a, b };
}
const TOP = ['home', 'search', 'library', 'discover', 'settings'];
window.addEventListener('hashchange', () => { closeSheet(true); render(true); });

function setTop(title, actions = '', isTop = true) {
  $('#title').innerHTML = title === null ? '<span class="wordmark">EXOTIC</span>' : esc(title);
  $('#top-actions').innerHTML = actions;
  $('#back').hidden = isTop;
}

function render(nav = false) {
  const r = route(), v = $('#view');
  const tab = TOP.includes(r.name) ? r.name : ({ album: 'library', artist: 'library', playlist: 'library', collection: 'home', catalog: 'discover', spotify: 'library' }[r.name] || 'home');
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  const views = { home: vHome, search: vSearch, library: vLibrary, discover: vDiscover, settings: vSettings, album: vAlbum, artist: vArtist, playlist: vPlaylist, collection: vCollection, catalog: vCatalog, spotify: vSpotify };
  const y = v.scrollTop;
  v.innerHTML = (views[r.name] || vHome)(r);
  if (nav) { v.scrollTop = 0; v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); } else v.scrollTop = y;
  hydrate(v); markNow();
  if (r.name === 'search') { const i = $('#q'); if (i && nav) setTimeout(() => i.focus(), 50); }
  if (r.name === 'discover') renderDownloadsPanel(), renderStorage();
}

// ---------------- Shared fragments ----------------
function srcBadge(t) {
  if (t.source === 'download') return '<span class="badge ok" title="Downloaded — plays offline">' + I.check.replace('<svg', '<svg style="width:10px;height:10px;stroke-width:3"') + 'Offline</span>';
  if (t.source === 'purchased') return '<span class="badge acc">Purchased</span>';
  return '';
}
function rowHTML(t, i, { ctx = 'list', num = false, pl } = {}) {
  return `<div class="row" role="button" tabindex="0" data-act="play-row" data-i="${i}" data-id="${esc(t.id)}">
    ${num ? `<div class="num">${t.track || i + 1}</div>` : art(t.artId, t.album || t.title)}
    <div class="meta"><div class="t">${esc(t.title)}</div><div class="s">${srcBadge(t)}${t.favorite ? '<span style="color:var(--a-solid)">♥</span>' : ''}<span>${esc(t.artist)}${!num && t.album ? ' · ' + esc(t.album) : ''}</span></div></div>
    <span class="dur">${fmt(t.duration)}</span>
    <button class="icon-btn" data-act="track-menu" data-id="${esc(t.id)}" ${pl ? `data-pl="${esc(pl)}"` : ''} aria-label="More">${I.more}</button></div>`;
}
function rows(list, opts = {}) { return `<div class="rows" data-list="${esc(list.map(t => t.id).join(','))}" data-ctx="${esc(opts.ctxName || '')}">${list.map((t, i) => rowHTML(t, i, opts)).join('')}</div>`; }
function card(o) { return `<button class="card ${o.round ? 'round' : ''}" data-href="${esc(o.href)}" ${o.act ? `data-act="${o.act}"` : ''} ${o.id ? `data-id="${esc(o.id)}"` : ''}>${o.art}<div class="t">${esc(o.t)}</div><div class="s">${esc(o.s || '')}</div></button>`; }
function shelf(title, items, more) { if (!items.length) return ''; return `<div class="section"><div class="section-head"><h3>${esc(title)}</h3>${more ? `<a href="${more}">See all</a>` : ''}</div><div class="shelf">${items.join('')}</div></div>`; }
function plArt(p, cls = '') {
  if (p.artId) return art(p.artId, p.name, cls);
  const first = p.trackIds.map(id => S.byId.get(id)).find(t => t?.artId);
  return art(first?.artId, p.name, cls);
}
function empty(icon, title, text, buttons = '') { return `<div class="empty glass"><div class="orb">${icon}</div><h3>${esc(title)}</h3><p>${text}</p><div class="btn-row">${buttons}</div></div>`; }
const importBtn = `<button class="btn primary" data-act="import">${I.import}Import music</button>`;
const freeBtn = `<a class="btn ghost" href="#/discover">${I.globe}Get free music</a>`;

// ---------------- Views ----------------
function vHome() {
  setTop(null, `<button class="icon-btn" data-act="import" aria-label="Import music">${I.plus}</button>`);
  const hr = new Date().getHours();
  const hi = hr < 5 ? 'Late night listening' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  if (!S.tracks.length) return `<div class="hello"><h2>${hi}</h2><p>Your music. Your device. No ads, ever.</p></div>
    ${empty(I.music, 'Start your library', 'Import songs you own from your phone, or download free, legally licensed music. Everything plays offline.', importBtn + freeBtn)}`;
  const total = S.tracks.reduce((a, t) => a + (t.duration || 0), 0);
  const recent = S.tracks.filter(t => t.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 12);
  const added = [...S.tracks].sort((a, b) => b.addedAt - a.addedAt).slice(0, 12);
  const favs = S.tracks.filter(t => t.favorite);
  const dl = S.tracks.filter(t => t.source === 'download');
  const albs = albums().filter(a => a.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 10);
  const quick = [
    `<button data-href="#/collection/favorites">${art(null, 'Favorites ♥', '', '♥')}<span>Favorites</span></button>`,
    `<button data-href="#/collection/downloaded">${art(null, 'Downloaded offline', '', '↓')}<span>Downloaded</span></button>`,
    ...S.playlists.slice(0, 2).map(p => `<button data-href="#/playlist/${esc(p.id)}">${plArt(p)}<span>${esc(p.name)}</span></button>`),
    ...albs.slice(0, 2).map(a => `<button data-href="#/album/${encodeURIComponent(a.key)}">${art(a.artId, a.name)}<span>${esc(a.name)}</span></button>`),
  ].slice(0, 6);
  const songCard = t => card({ href: '', act: 'play-one', id: t.id, art: art(t.artId, t.album || t.title), t: t.title, s: t.artist });
  return `<div class="hello"><h2>${hi}</h2><p>${S.tracks.length} songs · ${fmt(total)} of music, ready offline</p></div>
    <div class="section"><div class="quick">${quick.join('')}</div></div>
    ${shelf('Recently played', recent.map(songCard))}
    ${shelf('Recently added', added.map(songCard), '#/library/songs')}
    ${shelf('Your playlists', [...S.playlists.map(p => card({ href: '#/playlist/' + p.id, art: plArt(p), t: p.name, s: `${p.trackIds.length} songs` })), `<button class="card" data-act="new-playlist"><div class="art gen" data-l="+" style="--gen:linear-gradient(135deg,var(--a1),var(--a2))"></div><div class="t">New playlist</div><div class="s">Create</div></button>`])}
    ${shelf('Albums you played', albs.map(a => card({ href: '#/album/' + encodeURIComponent(a.key), art: art(a.artId, a.name), t: a.name, s: a.artist })))}
    ${shelf('Favorites', favs.slice(0, 12).map(songCard), '#/collection/favorites')}
    ${shelf('Downloaded', dl.slice(0, 12).map(songCard), '#/collection/downloaded')}`;
}

function sortTracks(list) {
  const s = S.settings.sort, c = (a, b) => (a || '').localeCompare(b || '', undefined, { sensitivity: 'base' });
  const f = { added: (a, b) => b.addedAt - a.addedAt, title: (a, b) => c(a.title, b.title), artist: (a, b) => c(a.artist, b.artist) || c(a.album, b.album) || (a.track || 0) - (b.track || 0), album: (a, b) => c(a.album, b.album) || (a.track || 0) - (b.track || 0), plays: (a, b) => (b.plays || 0) - (a.plays || 0) }[s];
  return [...list].sort(f);
}

function vLibrary(r) {
  const tab = r.a || S.settings.libTab || 'songs';
  setTop('Library', `<button class="icon-btn" data-act="new-playlist" aria-label="New playlist">${I.addlist}</button><button class="icon-btn" data-act="import" aria-label="Import music">${I.plus}</button>`);
  const chips = ['songs', 'albums', 'artists', 'playlists', 'downloaded'].map(k => `<button class="chip ${k === tab ? 'on' : ''}" data-href="#/library/${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('') + `<button class="chip" data-href="#/spotify" style="color:#1ed760">Spotify</button>`;
  let body = '';
  if (!S.tracks.length && tab !== 'playlists') body = empty(I.music, 'No music yet', 'Import audio files you own (MP3, FLAC, M4A, AAC, WAV) or grab free music.', importBtn + freeBtn);
  else if (tab === 'songs' || tab === 'downloaded') {
    const list = sortTracks(tab === 'downloaded' ? S.tracks.filter(t => t.source === 'download') : S.tracks);
    const sel = `<select data-act="sort" aria-label="Sort">${[['added', 'Recently added'], ['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['plays', 'Most played']].map(([k, l]) => `<option value="${k}" ${S.settings.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    body = list.length ? `<div class="toolbar"><span>${list.length} songs</span>${sel}</div>
      <div class="hero-actions"><div class="left"><button class="btn ghost sm" data-act="shuffle-list">${I.shuffle}Shuffle</button></div><div class="right"><button class="play-fab" data-act="play-list" aria-label="Play all">${I.play}</button></div></div>
      ${rows(list, { ctxName: tab === 'downloaded' ? 'Downloaded' : 'Songs' })}`
      : empty(I.download, 'Nothing downloaded yet', 'Find public-domain and Creative Commons music and save it for offline listening.', freeBtn);
  } else if (tab === 'albums') {
    const al = albums().sort((a, b) => a.name.localeCompare(b.name));
    body = `<div class="toolbar"><span>${al.length} albums</span></div><div class="rows">${al.map(a => `<div class="row" role="button" tabindex="0" data-href="#/album/${encodeURIComponent(a.key)}">${art(a.artId, a.name)}<div class="meta"><div class="t">${esc(a.name)}</div><div class="s">${esc(a.artist)} · ${a.tracks.length} songs</div></div></div>`).join('')}</div>`;
  } else if (tab === 'artists') {
    const ar = artists();
    body = `<div class="toolbar"><span>${ar.length} artists</span></div><div class="rows">${ar.map(a => `<div class="row" role="button" tabindex="0" data-href="#/artist/${encodeURIComponent(a.key)}">${art(a.artId, a.name, 'round-art')}<div class="meta"><div class="t">${esc(a.name)}</div><div class="s">${a.tracks.length} songs</div></div></div>`).join('')}</div>`;
  } else if (tab === 'playlists') {
    body = `<div class="toolbar"><span>${S.playlists.length} playlists</span></div><div class="rows">
      <div class="row" role="button" tabindex="0" data-act="new-playlist"><div class="art gen" data-l="+" style="--gen:linear-gradient(135deg,var(--a1),var(--a2));font-size:48px"></div><div class="meta"><div class="t">New playlist</div><div class="s">Build your own mix</div></div></div>
      <div class="row" role="button" tabindex="0" data-href="#/spotify"><div class="art gen" data-l="S" style="--gen:linear-gradient(135deg,#1ed760,#0b3d22);font-size:48px"></div><div class="meta"><div class="t">Import Spotify playlist</div><div class="s">Match it to songs you own</div></div></div>
      <div class="row" role="button" tabindex="0" data-href="#/collection/favorites">${art(null, 'Favorites ♥', '', '♥')}<div class="meta"><div class="t">Favorites</div><div class="s">${S.tracks.filter(t => t.favorite).length} songs</div></div></div>
      ${S.playlists.map(p => `<div class="row" role="button" tabindex="0" data-href="#/playlist/${esc(p.id)}">${plArt(p)}<div class="meta"><div class="t">${esc(p.name)}</div><div class="s">${p.trackIds.length} songs</div></div></div>`).join('')}</div>`;
  }
  return `<div class="chips" style="padding-top:4px">${chips}</div>${body}`;
}

function detail({ title, sub, artHtml, list, ctxName, round, extra = '', num, pl, actions = '' }) {
  return `<div class="hero ${round ? 'round' : ''}">${artHtml}<h2>${esc(title)}</h2><p>${sub}</p></div>
    <div class="hero-actions"><div class="left">${actions}</div><div class="right"><button class="icon-btn" data-act="shuffle-list" aria-label="Shuffle">${I.shuffle}</button><button class="play-fab" data-act="play-list" aria-label="Play">${I.play}</button></div></div>
    ${extra}${list.length ? rows(list, { ctxName, num, pl }) : '<p class="muted pad small" style="text-align:center;padding:30px">No songs here yet.</p>'}`;
}

function vAlbum(r) {
  const a = albums().find(x => x.key === r.a);
  setTop('', '', false);
  if (!a) return empty(I.album, 'Album not found', 'It may have been removed.');
  const dur = a.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  return detail({ title: a.name, sub: `${esc(a.artist)} · ${a.tracks.length} songs · ${fmt(dur)}`, artHtml: art(a.artId, a.name), list: a.tracks, ctxName: a.name, num: true });
}
function vArtist(r) {
  const a = artists().find(x => x.key === r.a);
  setTop('', '', false);
  if (!a) return empty(I.artist, 'Artist not found', '');
  const al = albums().filter(x => x.tracks.some(t => (t.artist || 'Unknown Artist').trim().toLowerCase() === a.key));
  const list = [...a.tracks].sort((x, y) => (y.plays || 0) - (x.plays || 0));
  return detail({ title: a.name, sub: `${a.tracks.length} songs`, artHtml: art(a.artId, a.name), round: true, list, ctxName: a.name,
    extra: shelf('Albums', al.map(x => card({ href: '#/album/' + encodeURIComponent(x.key), art: art(x.artId, x.name), t: x.name, s: `${x.tracks.length} songs` }))) + '<div class="section-head"><h3>Songs</h3></div>' });
}
function vCollection(r) {
  setTop('', '', false);
  const fav = r.a === 'favorites';
  const list = fav ? S.tracks.filter(t => t.favorite) : sortTracks(S.tracks.filter(t => t.source === 'download'));
  return detail({ title: fav ? 'Favorites' : 'Downloaded', sub: `${list.length} songs${fav ? '' : ' · available offline'}`, artHtml: art(null, fav ? 'Favorites ♥' : 'Downloaded offline', '', fav ? '♥' : '↓'), list, ctxName: fav ? 'Favorites' : 'Downloaded' });
}
function vPlaylist(r) {
  const p = S.playlists.find(x => x.id === r.a);
  setTop('', p ? `<button class="icon-btn" data-act="pl-menu" data-id="${esc(p.id)}" aria-label="Playlist options">${I.more}</button>` : '', false);
  if (!p) return empty(I.queue, 'Playlist not found', 'It may have been deleted.');
  const list = p.trackIds.map(id => S.byId.get(id)).filter(Boolean);
  const dur = list.reduce((s, t) => s + (t.duration || 0), 0);
  if (S.editPl === p.id) {
    return `<div class="hero">${plArt(p)}<h2>${esc(p.name)}</h2><p>Reorder or remove songs</p></div>
      <div class="pad" style="margin-bottom:10px"><button class="btn primary sm" data-act="pl-done">${I.check}Done</button></div>
      <div class="rows">${list.map((t, i) => `<div class="row qrow">${art(t.artId, t.album || t.title)}<div class="meta"><div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div></div>
      <div class="qbtns"><button class="icon-btn" data-act="pl-move" data-i="${i}" data-d="-1" aria-label="Move up">${I.up}</button><button class="icon-btn" data-act="pl-move" data-i="${i}" data-d="1" aria-label="Move down">${I.down}</button><button class="icon-btn" data-act="pl-remove" data-i="${i}" aria-label="Remove">${I.x}</button></div></div>`).join('')}</div>`;
  }
  const missing = p.spotify ? p.spotify.entries.filter(e => !e.skip && !e.trackId) : [];
  const missingHTML = missing.length ? `<div class="section"><div class="section-head"><h3>Missing · ${missing.length}</h3></div>
    <p class="muted small pad" style="margin:-6px 0 10px">Get these legally and import them — they’ll slot into this playlist automatically.</p>
    <div class="rows">${missing.map(e => { const k = p.spotify.entries.indexOf(e); return `<div class="row"><div class="art gen" data-l="${esc((e.title[0] || '?').toUpperCase())}" style="--gen:${gradient(e.album || e.title)};opacity:.45"></div>
      <div class="meta"><div class="t" style="color:var(--muted)">${esc(e.title)}</div><div class="s"><span class="badge">Not owned</span><span>${esc(e.artist)}</span></div></div>
      <button class="icon-btn" data-act="missing-menu" data-pl="${esc(p.id)}" data-k="${k}" aria-label="Options">${I.more}</button></div>`; }).join('')}</div></div>` : '';
  return detail({ title: p.name, sub: `${p.description ? esc(p.description) + ' · ' : ''}${p.spotify ? `${list.length} of ${list.length + missing.length} owned` : list.length + ' songs'} · ${fmt(dur)}`, artHtml: plArt(p), list, ctxName: p.name, pl: p.id,
    actions: `<button class="icon-btn" data-act="pl-add-songs" data-id="${esc(p.id)}" aria-label="Add songs">${I.plus}</button><button class="icon-btn" data-act="pl-edit" data-id="${esc(p.id)}" aria-label="Edit order">${I.queue}</button>` }) + missingHTML;
}

function vSearch(r) {
  setTop('Search');
  const q = r.a || '';
  const head = `<div class="pad" style="position:sticky;top:0;z-index:2;padding-bottom:10px"><div class="field glass">${I.search}<input id="q" type="search" placeholder="Songs, artists, albums, playlists" value="${esc(q)}" autocomplete="off" enterkeyhint="search"></div></div>`;
  return head + `<div id="search-results">${searchResults(q)}</div>`;
}
function searchResults(q) {
  q = q.trim().toLowerCase();
  if (!q) {
    const genres = [...new Set(S.tracks.map(t => t.genre).filter(Boolean))].slice(0, 12);
    return `${S.recentSearches.length ? `<div class="section-head" style="margin-top:8px"><h3>Recent searches</h3><button class="link" data-act="clear-recent">Clear</button></div><div class="chips">${S.recentSearches.map(s => `<button class="chip" data-act="set-q" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
      ${genres.length ? `<div class="section-head" style="margin-top:22px"><h3>Your genres</h3></div><div class="chips">${genres.map(g => `<button class="chip" data-act="set-q" data-q="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
      ${!S.tracks.length ? empty(I.search, 'Search works offline', 'Once you add music, search your songs, artists, albums and playlists instantly — no internet needed.', freeBtn) : '<p class="muted small pad" style="margin-top:24px;text-align:center">Search runs entirely on your device.</p>'}`;
  }
  const has = (...f) => f.some(x => (x || '').toLowerCase().includes(q));
  const songs = S.tracks.filter(t => has(t.title, t.artist, t.album, t.genre)).sort((a, b) => (b.title.toLowerCase().startsWith(q)) - (a.title.toLowerCase().startsWith(q))).slice(0, 50);
  const ar = artists().filter(a => has(a.name)).slice(0, 10);
  const al = albums().filter(a => has(a.name, a.artist)).slice(0, 10);
  const pls = S.playlists.filter(p => has(p.name, p.description));
  const catalogBtn = `<div class="pad" style="margin:16px 0"><a class="btn ghost" style="width:100%" href="#/discover/${encodeURIComponent(q)}">${I.globe}Search free catalog for “${esc(q)}”</a></div>`;
  if (!songs.length && !ar.length && !al.length && !pls.length) return `<p class="muted pad" style="text-align:center;margin-top:30px">No matches in your library for “${esc(q)}”.</p>${catalogBtn}`;
  return `${shelf('Artists', ar.map(a => card({ round: true, href: '#/artist/' + encodeURIComponent(a.key), art: art(a.artId, a.name), t: a.name, s: 'Artist' })))}
    ${shelf('Albums', al.map(a => card({ href: '#/album/' + encodeURIComponent(a.key), art: art(a.artId, a.name), t: a.name, s: a.artist })))}
    ${shelf('Playlists', pls.map(p => card({ href: '#/playlist/' + p.id, art: plArt(p), t: p.name, s: `${p.trackIds.length} songs` })))}
    ${songs.length ? `<div class="section-head"><h3>Songs</h3></div>${rows(songs, { ctxName: 'Search' })}` : ''}${catalogBtn}`;
}

// ---- Get Music (authorized catalog + downloads) ----
const SUGGEST = ['Classical', 'Jazz', 'Piano', 'Lo-fi', 'Ambient', 'Blues', 'Chiptune', 'Electronic', 'Guitar', 'Orchestra', 'Folk', 'Swing'];
function vDiscover(r) {
  setTop('Get Music');
  if (r.a !== undefined && r.a !== S.catalog.q) { S.catalog.q = r.a; runCatalogSearch(r.a); }
  const c = S.catalog;
  const results = c.loading ? '<div class="spinner"></div>' : c.error ? `<p class="pad" style="color:#ff8a9a">${esc(c.error)}</p>`
    : c.results ? (c.results.length ? `<div class="rows">${c.results.map(x => `<div class="row" role="button" tabindex="0" data-act="open-item" data-id="${esc(x.id)}">
        <div class="art" style="background-image:url('${esc(x.art)}');width:56px;height:56px"></div>
        <div class="meta"><div class="t">${esc(x.title)}</div><div class="s"><span class="badge acc">${esc(x.license)}</span><span>${esc(x.artist)}${x.year ? ' · ' + esc(x.year) : ''}</span></div></div>
        <svg viewBox="0 0 24 24" style="color:var(--faint)"><path d="M9 6l6 6-6 6"/></svg></div>`).join('')}</div>` : '<p class="muted pad" style="text-align:center">No licensed results. Try another search.</p>') : '';
  return `<div class="pad" style="margin-bottom:12px"><form class="field glass" data-act="catalog-form">${I.search}<input id="cq" type="search" placeholder="Search free & legal music" value="${esc(c.q)}" enterkeyhint="search" autocomplete="off"></form></div>
    ${!c.results && !c.loading ? `<div class="chips" style="margin-bottom:18px">${SUGGEST.map(s => `<button class="chip" data-act="catalog-q" data-q="${s}">${s}</button>`).join('')}</div>
    <div class="notice glass">${I.shield.replace('<svg', '<svg style="width:18px;height:18px;vertical-align:-4px;margin-right:6px;color:var(--a-solid)"')}<b>Only legal downloads.</b> EXOTIC searches the Internet Archive for <b>public-domain</b> and <b>Creative Commons</b> recordings — every result is licensed for free download. Songs you own can be imported from your device. EXOTIC never rips or bypasses DRM from streaming services.</div>` : ''}
    <div id="catalog-results">${results}</div>
    <div class="pad" style="margin-bottom:8px"><a class="btn ghost" style="width:100%" href="#/spotify"><span style="color:#1ed760;font-weight:900">●</span>Spotify: import playlists & listen online</a></div>
    <div class="section"><div class="section-head"><h3>Downloads</h3><button class="link" data-act="dl-clear">Clear finished</button></div><div id="dl-list"></div></div>
    <div class="section"><div class="section-head"><h3>Storage</h3></div><div id="storage" class="pad"></div></div>`;
}
async function runCatalogSearch(q) {
  if (!q.trim()) return;
  Object.assign(S.catalog, { q, loading: true, error: '', results: null });
  if (route().name === 'discover') $('#catalog-results') && ($('#catalog-results').innerHTML = '<div class="spinner"></div>');
  try {
    if (!navigator.onLine) throw new Error('You are offline. Your downloaded music still plays — connect to search the free catalog.');
    S.catalog.results = await providers[0].search(q);
  } catch (e) { S.catalog.error = e.message || 'Search failed'; }
  S.catalog.loading = false;
  if (route().name === 'discover') render();
}
function renderDownloadsPanel() {
  const el = $('#dl-list'); if (!el) return;
  const jobs = downloads.list();
  if (!jobs.length) { el.innerHTML = '<p class="muted small pad">No downloads in this session. Downloaded songs live in Library → Downloaded.</p>'; return; }
  el.innerHTML = `<div class="rows">${jobs.map(j => {
    const pct = Math.round((j.progress || 0) * 100);
    const status = { queued: 'Waiting…', downloading: `${pct}% · ${fmtBytes(j.received || 0)}${j.size ? ' of ' + fmtBytes(j.size) : ''}`, done: j.note || 'Saved · plays offline', failed: 'Failed: ' + (j.error || ''), cancelled: 'Cancelled' }[j.status];
    const btn = j.status === 'downloading' || j.status === 'queued' ? `<button class="icon-btn" data-act="dl-cancel" data-key="${esc(j.key)}" aria-label="Cancel">${I.x}</button>`
      : j.status === 'failed' || j.status === 'cancelled' ? `<button class="icon-btn" data-act="dl-retry" data-key="${esc(j.key)}" aria-label="Retry">${I.retry}</button>` : `<span class="icon-btn" style="color:#6ff0b0">${I.check}</span>`;
    return `<div class="row dl-row"><div class="ring"><svg viewBox="0 0 34 34"><circle class="bgc" cx="17" cy="17" r="15"/><circle class="fg" cx="17" cy="17" r="15" style="stroke-dashoffset:${94.25 * (1 - (j.progress || 0))}"/></svg></div>
      <div class="meta"><div class="t">${esc(j.title)}</div><div class="s">${esc(status)}</div></div>${btn}</div>`;
  }).join('')}</div>`;
}
async function renderStorage() {
  const el = $('#storage'); if (!el) return;
  const used = S.tracks.reduce((a, t) => a + (t.size || 0), 0);
  const dl = S.tracks.filter(t => t.source === 'download').reduce((a, t) => a + (t.size || 0), 0);
  let est = {}; try { est = await navigator.storage?.estimate?.() || {}; } catch {}
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  el.innerHTML = `<div class="glass" style="border-radius:var(--r-lg);padding:16px">
    <div style="display:flex;justify-content:space-between;font-size:14px"><b>${fmtBytes(used)} of music</b><span class="muted">${est.quota ? fmtBytes(est.quota - (est.usage || 0)) + ' free for EXOTIC' : ''}</span></div>
    <div class="meter"><i style="width:${est.quota ? Math.max(1, Math.min(100, (est.usage || 0) / est.quota * 100)) : 0}%"></i></div>
    <p class="muted small" style="margin:10px 0 0">${S.tracks.length} songs · ${fmtBytes(dl)} downloaded · ${fmtBytes(used - dl)} imported<br>${persisted ? '✓ Protected: your browser won’t auto-clear this music.' : 'Tip: add EXOTIC to your Home Screen so your music is never cleared.'}</p></div>`;
}
function vCatalog(r) {
  setTop('', '', false);
  setTimeout(() => loadCatalogItem(r.a), 0);
  return `<div id="catalog-item"><div class="spinner"></div></div>`;
}
let catalogItem = null;
async function loadCatalogItem(id) {
  const item = (S.catalog.results || []).find(x => x.id === id) || { id, title: id, artist: '', art: `https://archive.org/services/img/${encodeURIComponent(id)}` };
  const el = $('#catalog-item'); if (!el) return;
  try {
    if (!navigator.onLine) throw new Error('You are offline. Connect to browse the catalog.');
    const tracks = await providers[0].tracks(item, S.settings.quality);
    catalogItem = { item, tracks };
    if (route().a !== id) return;
    el.innerHTML = `<div class="hero"><div class="art" style="background-image:url('${esc(item.art)}')"></div><h2>${esc(item.title)}</h2><p>${esc(item.artist)}</p>
      <p style="margin-top:8px"><span class="badge acc">${esc(tracks[0]?.license || item.license || '')}</span> <a class="link" href="${esc(tracks[0]?.pageUrl || '')}" target="_blank" rel="noopener">Source & license ↗</a></p></div>
      <div class="hero-actions"><div class="left"><span class="muted small">${tracks.length} tracks · ${fmtBytes(tracks.reduce((a, t) => a + t.size, 0))}</span></div><div class="right"><button class="btn primary sm" data-act="dl-all">${I.download}Download all</button></div></div>
      <div class="rows">${tracks.map((t, i) => `<div class="row"><div class="num">${i + 1}</div><div class="meta"><div class="t">${esc(t.title)}</div><div class="s"><span class="badge" data-badge="${esc(t.key)}">Online only</span><span>${t.duration ? fmt(t.duration) + ' · ' : ''}${fmtBytes(t.size)}</span></div></div>
        <button class="icon-btn" data-act="dl-one" data-i="${i}" data-key="${esc(t.key)}" aria-label="Download">${I.download}</button></div>`).join('') || '<p class="muted pad">No downloadable audio files in this item.</p>'}</div>`;
    refreshCatalogButtons();
  } catch (e) { el.innerHTML = `<p class="pad" style="color:#ff8a9a;margin-top:30px">${esc(e.message)}</p>`; }
}
async function refreshCatalogButtons() {
  if (!catalogItem) return;
  const have = new Set(S.tracks.map(t => t.sourceUrl).filter(Boolean));
  for (const t of catalogItem.tracks) {
    const btn = $(`[data-act="dl-one"][data-key="${CSS.escape(t.key)}"]`), badge = $(`[data-badge="${CSS.escape(t.key)}"]`);
    if (!btn) continue;
    const j = downloads.jobs.get(t.key);
    if (have.has(t.key) || j?.status === 'done') { btn.innerHTML = I.check; btn.style.color = '#6ff0b0'; btn.disabled = true; badge.className = 'badge ok'; badge.textContent = 'Downloaded'; }
    else if (j && (j.status === 'downloading' || j.status === 'queued')) { btn.innerHTML = `<span style="font-size:11px;font-weight:700;color:var(--a-solid)">${Math.round((j.progress || 0) * 100)}%</span>`; badge.className = 'badge warn'; badge.textContent = 'Downloading'; }
    else if (j?.status === 'failed') { btn.innerHTML = I.retry; badge.className = 'badge warn'; badge.textContent = 'Failed — tap retry'; }
  }
}

// ---- Spotify page ----
function vSpotify() {
  setTop('Spotify', '', false);
  const online = navigator.onLine;
  return `<div class="notice glass"><b>How this works.</b> Spotify’s songs are copy-protected, so they can’t be downloaded into EXOTIC. What you <i>can</i> do: bring your playlists over (EXOTIC plays every song you own and lists the rest), and play anything through Spotify’s official player below while online.</div>
    <div class="section"><div class="section-head"><h3>1 · Import a playlist</h3></div>
      <div class="pad"><div class="glass" style="border-radius:var(--r-lg);padding:16px">
        <ol class="small" style="margin:0 0 14px;padding-left:18px;line-height:1.7;color:var(--muted)">
          <li>Open <a class="link" style="color:var(--a-solid)" href="https://exportify.net" target="_blank" rel="noopener">exportify.net ↗</a> and log in with Spotify.</li>
          <li>Tap <b style="color:var(--text)">Export</b> next to a playlist — a .csv file downloads.</li>
          <li>Come back and tap the button below to pick that file.</li></ol>
        <div class="btn-row"><button class="btn primary sm" data-act="sp-csv">${I.import}Import CSV file</button><button class="btn ghost sm" data-act="sp-paste">Paste a list instead</button></div>
      </div></div></div>
    <div class="section"><div class="section-head"><h3>2 · Listen online</h3></div>
      <div class="pad"><form class="field glass" data-act="sp-embed-form"><svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg><input id="sp-url" placeholder="Paste a Spotify album, playlist or song link" autocomplete="off" enterkeyhint="go"></form>
      <p class="muted small" style="margin:8px 2px 14px">In Spotify: ⋯ → Share → Copy link. Plays full songs if you’re logged into Spotify in this browser, otherwise 30-second previews. Needs internet.</p>
      ${!online ? '<p class="small" style="color:#ffb86b">You’re offline — Spotify players appear when you reconnect. Your own music still plays.</p>' : ''}
      ${S.embeds.length ? S.embeds.map((e, i) => `<div style="margin-bottom:14px"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><span class="badge warn">Online only · Spotify</span><button class="link" data-act="sp-remove" data-i="${i}">Remove</button></div>${online ? embedFrame(e) : `<div class="glass small muted" style="padding:16px;border-radius:14px">Spotify ${esc(e.type)} · available when online</div>`}</div>`).join('') : '<p class="muted small" style="text-align:center;margin:20px 0">Saved Spotify players will appear here.</p>'}
      </div></div>`;
}
function pickTextFile(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); }); }

// ---- Settings ----
const ACCENTS = { aurora: ['#9d8cff', '#4fe0ff'], ember: ['#ffb36b', '#ff4f8b'], lagoon: ['#5effc4', '#2fb4ff'], rose: ['#ffc2e6', '#c46bff'], mono: ['#ffffff', '#9aa3b5'] };
function vSettings() {
  setTop('Settings');
  const s = S.settings, sw = (k, on) => `<button class="switch ${on ? 'on' : ''}" data-act="toggle" data-k="${k}" role="switch" aria-checked="${!!on}" aria-label="${k}"></button>`;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<div class="group-title">Appearance</div><div class="group glass">
      <div class="set"><div class="lbl2">Accent<small>The liquid-glass light used across EXOTIC</small></div></div>
      <div class="set" style="padding-top:0"><div class="swatches">${Object.entries(ACCENTS).map(([k, [a, b]]) => `<button class="swatch ${s.accent === k ? 'on' : ''}" style="background:linear-gradient(135deg,${a},${b})" data-act="accent" data-k="${k}" aria-label="${k} accent"></button>`).join('')}</div></div>
      <div class="set"><div class="lbl2">Pure black (OLED)<small>Deeper blacks, saves battery on OLED screens</small></div>${sw('oled', s.oled)}</div></div>
    <div class="group-title">Playback</div><div class="group glass">
      <div class="set"><div class="lbl2">Resume where you left off<small>Queue, song and position are restored on launch</small></div><span class="muted small">Always on</span></div>
      <div class="set"><div class="lbl2">Background & lock screen<small>${standalone ? 'Installed — playback continues when locked, with lock-screen controls.' : 'Add EXOTIC to your Home Screen for the best background playback.'}</small></div></div></div>
    <div class="group-title">Downloads</div><div class="group glass">
      <div class="set"><div class="lbl2">Download quality<small>Data saver uses 64 kbps files when available</small></div><select data-act="quality"><option value="high" ${s.quality === 'high' ? 'selected' : ''}>High</option><option value="data-saver" ${s.quality === 'data-saver' ? 'selected' : ''}>Data saver</option></select></div>
      <a class="set" href="#/discover"><div class="lbl2">Manage downloads & storage</div><svg viewBox="0 0 24 24" style="color:var(--faint)"><path d="M9 6l6 6-6 6"/></svg></a>
      <button class="set" data-act="persist"><div class="lbl2">Protect my music from cleanup<small>Asks the browser to never auto-delete your library</small></div></button></div>
    <div class="group-title">Library</div><div class="group glass">
      <button class="set" data-act="import"><div class="lbl2">Import music<small>MP3, FLAC, WAV, AAC, M4A (Files app on iPhone)</small></div>${I.import}</button>
      <button class="set" data-act="del-downloads"><div class="lbl2" style="color:#ff7a8a">Delete all downloads</div></button>
      <button class="set" data-act="reset"><div class="lbl2" style="color:#ff7a8a">Erase library & settings</div></button></div>
    <div class="group-title">Privacy</div><div class="group glass">
      <div class="set"><div class="lbl2">${I.shield.replace('<svg', '<svg style="width:18px;height:18px;vertical-align:-4px;margin-right:6px;color:var(--a-solid)"')}Your music stays on this device<small>No account, no tracking, no analytics, no ads. EXOTIC only goes online when you search or download from the free catalog (archive.org).</small></div></div></div>
    <div class="group-title">About</div><div class="group glass">
      <div class="set"><div class="lbl2"><span class="wordmark" style="font-size:15px">EXOTIC</span><small>Version ${VERSION} · Offline-first music player</small></div></div>
      ${standalone ? '' : `<div class="set"><div class="lbl2">Install on your phone<small>iPhone: Safari → Share → Add to Home Screen. Android: Chrome → ⋮ → Install app.</small></div></div>`}</div>`;
}
async function saveSettings() { await db.put('kv', S.settings, 'settings'); applySettings(); }
function applySettings() {
  document.documentElement.dataset.accent = S.settings.accent === 'aurora' ? '' : S.settings.accent;
  document.documentElement.dataset.oled = S.settings.oled ? '1' : '';
  $('meta[name=theme-color]').content = S.settings.oled ? '#000000' : '#07070b';
}

// ---------------- Sheets & modals ----------------
function openSheet(html, cls = '') {
  closeSheet(true);
  $('#sheet-root').innerHTML = `<div class="scrim" data-act="close-sheet"></div><div class="sheet glass ${cls}" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  hydrate($('#sheet-root'));
  const f = $('#sheet-root input:not([type=hidden])'); if (f) setTimeout(() => f.focus(), 250);
}
function closeSheet(now) {
  const r = $('#sheet-root'); if (!r.firstChild) return;
  if (now) { r.innerHTML = ''; return; }
  $$('.scrim, .sheet', r).forEach(e => e.classList.add('out'));
  setTimeout(() => { r.innerHTML = ''; }, 200);
}
const act = (a, icon, label, data = '', cls = '') => `<button class="act ${cls}" data-act="${a}" ${data}>${icon}<span>${label}</span></button>`;

function trackMenu(id, pl) {
  const t = S.byId.get(id); if (!t) return;
  openSheet(`<div class="sheet-head">${art(t.artId, t.album || t.title, 'md')}<div style="min-width:0"><div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div></div></div>
    ${act('play-next', I.next, 'Play next', `data-id="${esc(id)}"`)}${act('add-queue', I.queue, 'Add to queue', `data-id="${esc(id)}"`)}
    ${act('add-to-pl', I.addlist, 'Add to playlist', `data-id="${esc(id)}"`)}${act('fav', I.heart, t.favorite ? 'Remove from favorites' : 'Add to favorites', `data-id="${esc(id)}"`)}
    ${act('go', I.album, 'Go to album', `data-href="#/album/${encodeURIComponent(albumKey(t))}"`)}${act('go', I.artist, 'Go to artist', `data-href="#/artist/${encodeURIComponent((t.artist || 'Unknown Artist').trim().toLowerCase())}"`)}
    ${act('edit-track', I.edit, 'Edit info', `data-id="${esc(id)}"`)}${act('track-info', I.info, 'Track details', `data-id="${esc(id)}"`)}
    ${pl ? act('rm-from-pl', I.x, 'Remove from this playlist', `data-id="${esc(id)}" data-pl="${esc(pl)}"`) : ''}
    ${act('delete-track', I.trash, 'Delete from library', `data-id="${esc(id)}"`, 'danger')}`);
}
function trackInfo(id) {
  const t = S.byId.get(id); if (!t) return;
  const src = { import: 'Imported from your device', download: 'Downloaded (authorized free license)', purchased: 'Purchased music' }[t.source] || t.source;
  const r = (k, v) => v ? `<div class="set"><div class="lbl2"><small style="margin:0 0 2px">${k}</small>${v}</div></div>` : '';
  openSheet(`<h3>Track details</h3>${r('Title', esc(t.title))}${r('Artist', esc(t.artist))}${r('Album', esc(t.album))}${r('Genre', esc(t.genre))}${r('Year', esc(t.year))}
    ${r('Duration', fmt(t.duration))}${r('File', esc(t.fileName || '') + ' · ' + esc(t.mime) + ' · ' + fmtBytes(t.size))}${r('Source', esc(src) + ' · <span class="badge ok">Plays offline</span>')}
    ${r('License', t.licenseUrl ? `<a class="link" style="color:var(--a-solid)" href="${esc(t.licenseUrl)}" target="_blank" rel="noopener">${esc(t.license)} ↗</a>` : '')}${r('Added', new Date(t.addedAt).toLocaleDateString())}${r('Plays', String(t.plays || 0))}`);
}
function editTrack(id) {
  const t = S.byId.get(id); if (!t) return;
  const f = (k, l, v, type = 'text') => `<label class="lbl" for="e-${k}">${l}</label><div class="field"><input id="e-${k}" name="${k}" type="${type}" value="${esc(v ?? '')}" ${type === 'number' ? 'inputmode="numeric"' : ''}></div>`;
  openSheet(`<h3>Edit info</h3><form class="form" data-act="save-track" data-id="${esc(id)}">
    <div style="display:flex;gap:14px;align-items:center;margin-top:8px">${art(t.artId, t.album || t.title, 'md')}<button type="button" class="btn ghost sm" data-act="track-art" data-id="${esc(id)}">${I.image}Change artwork</button></div>
    ${f('title', 'Title', t.title)}${f('artist', 'Artist', t.artist)}${f('album', 'Album', t.album)}
    <div style="display:flex;gap:10px"><div style="flex:1">${f('track', 'Track #', t.track, 'number')}</div><div style="flex:1">${f('year', 'Year', t.year)}</div></div>
    ${f('genre', 'Genre', t.genre)}
    ${t.source !== 'download' ? `<label class="lbl" for="e-source">Source</label><div class="field"><select id="e-source" name="source"><option value="import" ${t.source === 'import' ? 'selected' : ''}>Imported from device</option><option value="purchased" ${t.source === 'purchased' ? 'selected' : ''}>Purchased</option></select></div>` : ''}
    <div class="btn-row"><button type="button" class="btn ghost" data-act="close-sheet">Cancel</button><button class="btn primary">Save</button></div></form>`);
}
function playlistPicker(trackIds) {
  openSheet(`<h3>Add to playlist</h3>${act('new-playlist', I.plus, 'New playlist', `data-add="${esc(trackIds.join(','))}"`)}
    ${S.playlists.map(p => `<button class="act" data-act="add-to-this-pl" data-pl="${esc(p.id)}" data-add="${esc(trackIds.join(','))}">${plArt(p, 'sm')}<span>${esc(p.name)} <small class="muted">· ${p.trackIds.length}</small></span></button>`).join('')}`);
}
function playlistForm(p, addIds = '') {
  openSheet(`<h3>${p ? 'Edit playlist' : 'New playlist'}</h3><form class="form" data-act="save-pl" data-id="${esc(p?.id || '')}" data-add="${esc(addIds)}">
    <label class="lbl" for="p-name">Name</label><div class="field"><input id="p-name" name="name" required maxlength="80" value="${esc(p?.name || '')}" placeholder="My playlist"></div>
    <label class="lbl" for="p-desc">Description</label><div class="field"><input id="p-desc" name="description" maxlength="200" value="${esc(p?.description || '')}" placeholder="Optional"></div>
    ${p ? `<div style="margin-top:14px"><button type="button" class="btn ghost sm" data-act="pl-art" data-id="${esc(p.id)}">${I.image}Choose cover image</button></div>` : ''}
    <div class="btn-row"><button type="button" class="btn ghost" data-act="close-sheet">Cancel</button><button class="btn primary">${p ? 'Save' : 'Create'}</button></div></form>`);
}
function addSongsSheet(plId) {
  const p = S.playlists.find(x => x.id === plId); if (!p) return;
  const list = sortTracks(S.tracks);
  openSheet(`<h3>Add songs to ${esc(p.name)}</h3><div class="pad" style="padding:0 4px 8px"><div class="field">${I.search}<input id="add-q" placeholder="Filter" type="search"></div></div>
    <div class="rows" id="add-list" style="padding:0">${list.map(t => `<div class="row" data-name="${esc((t.title + ' ' + t.artist).toLowerCase())}">${art(t.artId, t.album || t.title)}<div class="meta"><div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div></div>
    <button class="icon-btn" data-act="pl-add-one" data-pl="${esc(plId)}" data-id="${esc(t.id)}" aria-label="Add">${p.trackIds.includes(t.id) ? I.check : I.plus}</button></div>`).join('') || '<p class="muted pad">Your library is empty.</p>'}</div>`);
}
function queueSheet() {
  const cur = player.current, up = player.upNext().map(id => S.byId.get(id)).filter(Boolean);
  openSheet(`<h3>Queue</h3>${cur ? `<p class="muted small" style="margin:8px 8px 6px">NOW PLAYING</p><div class="row now">${art(cur.artId, cur.album || cur.title)}<div class="meta"><div class="t">${esc(cur.title)}</div><div class="s">${esc(cur.artist)}</div></div></div>` : ''}
    <p class="muted small" style="margin:14px 8px 6px">UP NEXT${player.shuffle ? ' · SHUFFLED' : ''}</p>
    ${up.length ? up.map((t, k) => `<div class="row qrow"><div style="display:flex;gap:12px;flex:1;min-width:0;align-items:center" role="button" data-act="q-jump" data-k="${k}">${art(t.artId, t.album || t.title)}<div class="meta"><div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div></div></div>
      <div class="qbtns"><button class="icon-btn" data-act="q-move" data-k="${k}" data-d="-1" aria-label="Move up">${I.up}</button><button class="icon-btn" data-act="q-move" data-k="${k}" data-d="1" aria-label="Move down">${I.down}</button><button class="icon-btn" data-act="q-rm" data-k="${k}" aria-label="Remove">${I.x}</button></div></div>`).join('') : '<p class="muted small pad">Nothing queued. Use “Play next” on any song.</p>'}`);
}
async function savePlaylist(p) { p.updatedAt = Date.now(); await db.put('playlists', p); await loadLibrary(); }
async function pickImage() {
  return new Promise(res => { const i = $('#image-input'); i.value = ''; i.onchange = () => res(i.files[0] || null); i.click(); });
}

// ---------------- Player UI ----------------
function setRange(el, v) { el.style.setProperty('--p', (v * 100).toFixed(2) + '%'); }
let seeking = false;
function updatePlayerTrack() {
  const t = player.current;
  $('#mini').hidden = !t;
  if (!t) return;
  $('#mini-title').textContent = t.title; $('#mini-artist').textContent = t.artist;
  $('#player-title').textContent = t.title; $('#player-artist').textContent = t.artist;
  $('#player-ctx').textContent = S.ctx;
  for (const sel of ['#mini-art', '#player-art']) {
    const el = $(sel); el.className = `art gen ${sel === '#mini-art' ? 'sm' : 'xl'}`; el.style.backgroundImage = ''; el.style.setProperty('--gen', gradient(t.album || t.title)); el.dataset.l = (t.album || t.title).charAt(0).toUpperCase();
  }
  $('#player-bg').style.backgroundImage = '';
  artUrl(t.artId).then(url => {
    if (player.current !== t) return;
    if (url) {
      for (const sel of ['#mini-art', '#player-art']) { const el = $(sel); el.style.backgroundImage = `url("${url}")`; el.classList.remove('gen'); }
      $('#player-bg').style.backgroundImage = `url("${url}")`;
      ambientFrom(url);
    } else { const h = hashStr(t.album || t.title) % 360; setAmbient(`hsl(${h} 65% 45%)`); $('#player-bg').style.backgroundImage = gradient(t.album || t.title); }
  });
  updateFav(); updatePlayerTime(); markNow();
}
function setAmbient(css) { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = css; c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; document.documentElement.style.setProperty('--ambient', `${r}, ${g}, ${b}`); }
function ambientFrom(url) {
  const img = new Image(); img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 12; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 12, 12);
    const d = x.getImageData(0, 0, 12, 12).data; let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); const w = (mx - mn) / 255 + .05; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; n += w; }
    document.documentElement.style.setProperty('--ambient', `${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)}`);
  }; img.src = url;
}
function updateFav() {
  const t = player.current; if (!t) return;
  for (const b of [$('#mini-fav'), $('#player-fav')]) { b.innerHTML = I.heart; b.classList.toggle('fav-on', !!t.favorite); b.setAttribute('aria-label', t.favorite ? 'Remove from favorites' : 'Add to favorites'); }
}
function updatePlayerState() {
  const p = player.playing;
  $('#mini-play').innerHTML = p ? I.pause : I.play; $('#btn-play').innerHTML = p ? I.pause : I.play;
  $('#mini-play').setAttribute('aria-label', p ? 'Pause' : 'Play'); $('#btn-play').setAttribute('aria-label', p ? 'Pause' : 'Play');
  $('#player-art').classList.toggle('paused', !p);
  $('#btn-shuffle').classList.toggle('on', player.shuffle);
  $('#btn-repeat').innerHTML = player.repeat === 'one' ? I.repeat1 : I.repeat;
  $('#btn-repeat').classList.toggle('on', player.repeat !== 'off');
  $('#btn-repeat').setAttribute('aria-label', `Repeat: ${player.repeat}`);
  $$('.eq').forEach(e => e.classList.toggle('paused', !p));
}
function updatePlayerTime() {
  const a = player.audio, d = isFinite(a.duration) ? a.duration : (player.current?.duration || 0), c = a.currentTime || player._resumeAt || 0;
  const frac = d ? c / d : 0;
  $('#mini-bar').style.width = (frac * 100) + '%';
  if (!seeking) { $('#seek').value = Math.round(frac * 1000); setRange($('#seek'), frac); $('#t-cur').textContent = fmt(c); }
  $('#t-dur').textContent = fmt(d);
}
function markNow() {
  const id = player.currentId;
  $$('.row[data-id]').forEach(r => {
    const on = r.dataset.id === id; r.classList.toggle('now', on);
    const n = r.querySelector('.num');
    if (n) n.innerHTML = on ? `<span class="eq ${player.playing ? '' : 'paused'}"><i></i><i></i><i></i></span>` : (S.byId.get(r.dataset.id)?.track || (+r.dataset.i + 1));
  });
}
function openPlayer() { $('#player').classList.add('open'); $('#player').setAttribute('aria-hidden', 'false'); history.pushState({ player: 1 }, ''); }
function closePlayer(fromPop) { if (!$('#player').classList.contains('open')) return; $('#player').classList.remove('open'); $('#player').setAttribute('aria-hidden', 'true'); if (!fromPop && history.state?.player) history.back(); }
window.addEventListener('popstate', () => closePlayer(true));

async function toggleFav(id) {
  const t = S.byId.get(id); if (!t) return;
  t.favorite = !t.favorite; await db.put('tracks', t);
  toast(t.favorite ? 'Added to favorites' : 'Removed from favorites');
  if (player.current?.id === id) { player.current = t; updateFav(); }
  const r = route().name; if (r !== 'search') render();
}

// ---------------- Events ----------------
function bindPlayerUI() {
  player.addEventListener('track', updatePlayerTrack);
  player.addEventListener('state', updatePlayerState);
  player.addEventListener('time', updatePlayerTime);
  player.addEventListener('queue', markNow);
  player.addEventListener('played', () => { const t = player.current; if (t) S.byId.set(t.id, t); });
  player.addEventListener('error', e => toast(e.detail, 3500));
  $('#mini').addEventListener('click', e => { if (!e.target.closest('button')) openPlayer(); });
  $('#mini').addEventListener('keydown', e => { if (e.key === 'Enter') openPlayer(); });
  $('#mini-play').onclick = () => player.toggle();
  $('#btn-play').onclick = () => player.toggle();
  $('#btn-next').onclick = () => player.next();
  $('#btn-prev').onclick = () => player.prev();
  $('#btn-shuffle').onclick = () => { player.toggleShuffle(); toast(player.shuffle ? 'Shuffle on' : 'Shuffle off', 1200); };
  $('#btn-repeat').onclick = () => { player.cycleRepeat(); toast({ off: 'Repeat off', all: 'Repeat all', one: 'Repeat one' }[player.repeat], 1200); };
  $('#mini-fav').onclick = $('#player-fav').onclick = () => player.current && toggleFav(player.current.id);
  $('#player-close').onclick = () => closePlayer();
  $('#player-queue').onclick = () => queueSheet();
  $('#player-add').onclick = () => player.current && playlistPicker([player.current.id]);
  $('#player-more').onclick = () => player.current && trackMenu(player.current.id);
  const seek = $('#seek');
  seek.addEventListener('input', () => { seeking = true; const d = player.audio.duration || player.current?.duration || 0; setRange(seek, seek.value / 1000); $('#t-cur').textContent = fmt(seek.value / 1000 * d); });
  seek.addEventListener('change', () => { player.seek(seek.value / 1000 * player.audio.duration); seeking = false; });
  const vol = $('#vol');
  const probe = new Audio(); probe.volume = 0.5;
  if (probe.volume !== 0.5) $('#vol-wrap').style.visibility = 'hidden'; // iOS: volume is hardware-only
  vol.value = player.audio.volume; setRange(vol, player.audio.volume);
  vol.addEventListener('input', () => { player.setVolume(+vol.value); setRange(vol, +vol.value); });
  // swipe down to close the full player
  let y0 = null;
  $('#player').addEventListener('touchstart', e => { if (!e.target.closest('input')) y0 = e.touches[0].clientY; }, { passive: true });
  $('#player').addEventListener('touchend', e => { if (y0 !== null && e.changedTouches[0].clientY - y0 > 110) closePlayer(); y0 = null; });
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
    if (e.key === 'Escape') { closeSheet(); closePlayer(); }
  });
}

function listFromEl(el) {
  const r = el.closest('.rows');
  if (r?.dataset.list) return { ids: r.dataset.list.split(','), ctx: r.dataset.ctx || 'Your library' };
  const rr = $('#view .rows[data-list]');
  return rr ? { ids: rr.dataset.list.split(','), ctx: rr.dataset.ctx } : { ids: [], ctx: '' };
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act], [data-href]');
  if (!el) return;
  const a = el.dataset.act, id = el.dataset.id;
  if (!a && el.dataset.href) { location.hash = el.dataset.href; return; }
  switch (a) {
    case 'import': $('#file-input').click(); break;
    case 'play-row': { if (e.target.closest('[data-act="track-menu"]')) return; const { ids, ctx } = listFromEl(el); playIds(ids, +el.dataset.i, ctx); break; }
    case 'play-one': { const ids = [...el.parentElement.querySelectorAll('[data-act="play-one"]')].map(x => x.dataset.id); playIds(ids, ids.indexOf(id), 'Home'); break; }
    case 'play-list': { const { ids, ctx } = listFromEl($('#view .rows[data-list]') || el); if (ids.length) playIds(ids, 0, ctx, { shuffle: false }); break; }
    case 'shuffle-list': { const { ids, ctx } = listFromEl($('#view .rows[data-list]') || el); if (ids.length) { playIds(ids, 0, ctx, { shuffle: true }); toast('Shuffling ' + ids.length + ' songs', 1500); } break; }
    case 'track-menu': e.stopPropagation(); trackMenu(id, el.dataset.pl); break;
    case 'close-sheet': closeSheet(); break;
    case 'go': closeSheet(true); closePlayer(); location.hash = el.dataset.href; break;
    case 'play-next': player.addNext(id); closeSheet(); toast('Playing next'); break;
    case 'add-queue': player.addToQueue(id); closeSheet(); toast('Added to queue'); break;
    case 'add-to-pl': playlistPicker([id]); break;
    case 'fav': closeSheet(); toggleFav(id); break;
    case 'track-info': trackInfo(id); break;
    case 'edit-track': editTrack(id); break;
    case 'track-art': { const f = await pickImage(); if (!f) return; const b = await compressArt(f); if (!b) return toast('Could not read that image'); const t = S.byId.get(id); t.artId = 'art:' + uid(); await db.put('art', b, t.artId); await db.put('tracks', t); await loadLibrary(); editTrack(id); render(); if (player.current?.id === id) { player.current = t; updatePlayerTrack(); } break; }
    case 'delete-track': {
      const t = S.byId.get(id); if (!confirm(`Delete “${t.title}” from EXOTIC? The file will be removed from this app.`)) return;
      player.forget(id); await db.deleteTrack(id); await loadLibrary(); closeSheet(); render(); toast('Deleted'); break;
    }
    case 'rm-from-pl': { const p = S.playlists.find(x => x.id === el.dataset.pl); removeFromPlaylist(p, id); await savePlaylist(p); closeSheet(); render(); toast('Removed from playlist'); break; }
    case 'new-playlist': playlistForm(null, el.dataset.add || ''); break;
    case 'add-to-this-pl': {
      const p = S.playlists.find(x => x.id === el.dataset.pl); const add = el.dataset.add.split(',').filter(x => !p.trackIds.includes(x));
      p.trackIds.push(...add); await savePlaylist(p); closeSheet(); toast(add.length ? `Added to ${p.name}` : `Already in ${p.name}`); if (route().name !== 'search') render(); break;
    }
    case 'pl-menu': {
      const p = S.playlists.find(x => x.id === id);
      openSheet(`<div class="sheet-head">${plArt(p, 'md')}<div><div class="t">${esc(p.name)}</div><div class="s">${p.trackIds.length} songs</div></div></div>
        ${act('pl-add-songs', I.plus, 'Add songs', `data-id="${esc(id)}"`)}${act('pl-rename', I.edit, 'Edit name, description & cover', `data-id="${esc(id)}"`)}
        ${act('pl-edit', I.queue, 'Reorder & remove songs', `data-id="${esc(id)}"`)}${act('pl-delete', I.trash, 'Delete playlist', `data-id="${esc(id)}"`, 'danger')}`); break;
    }
    case 'pl-rename': playlistForm(S.playlists.find(x => x.id === id)); break;
    case 'pl-art': { const f = await pickImage(); if (!f) return; const b = await compressArt(f); if (!b) return toast('Could not read that image'); const p = S.playlists.find(x => x.id === id); p.artId = 'art:pl:' + uid(); await db.put('art', b, p.artId); await savePlaylist(p); closeSheet(); render(); toast('Cover updated'); break; }
    case 'pl-delete': { const p = S.playlists.find(x => x.id === id); if (!confirm(`Delete playlist “${p.name}”? Songs stay in your library.`)) return; await db.del('playlists', id); if (p.artId) db.del('art', p.artId); await loadLibrary(); closeSheet(true); location.hash = '#/library/playlists'; toast('Playlist deleted'); break; }
    case 'pl-edit': closeSheet(true); S.editPl = id; render(); break;
    case 'pl-done': S.editPl = false; render(); break;
    case 'pl-move': { const p = S.playlists.find(x => x.id === route().a); const i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= p.trackIds.length) return; [p.trackIds[i], p.trackIds[j]] = [p.trackIds[j], p.trackIds[i]]; await savePlaylist(p); render(); break; }
    case 'pl-remove': { const p = S.playlists.find(x => x.id === route().a); removeFromPlaylist(p, p.trackIds[+el.dataset.i]); await savePlaylist(p); render(); break; }
    case 'pl-add-songs': addSongsSheet(id); break;
    case 'pl-add-one': { const p = S.playlists.find(x => x.id === el.dataset.pl); if (p.trackIds.includes(id)) { p.trackIds = p.trackIds.filter(x => x !== id); el.innerHTML = I.plus; } else { p.trackIds.push(id); el.innerHTML = I.check; } await savePlaylist(p); render(); break; }
    case 'q-jump': closeSheet(); player.jumpUpcoming(+el.dataset.k); break;
    case 'q-move': player.moveUpcoming(+el.dataset.k, +el.dataset.d); queueSheet(); break;
    case 'q-rm': player.removeUpcoming(+el.dataset.k); queueSheet(); break;
    case 'set-q': { const i = $('#q'); i.value = el.dataset.q; i.dispatchEvent(new Event('input')); break; }
    case 'clear-recent': S.recentSearches = []; db.put('kv', [], 'recent'); render(); break;
    case 'catalog-q': $('#cq').value = el.dataset.q; location.hash = '#/discover/' + encodeURIComponent(el.dataset.q); break;
    case 'open-item': location.hash = '#/catalog/' + encodeURIComponent(id); break;
    case 'dl-one': if (catalogItem) { downloads.start(catalogItem.tracks[+el.dataset.i]); navigator.storage?.persist?.(); } break;
    case 'dl-all': if (catalogItem) { catalogItem.tracks.forEach(t => downloads.start(t)); navigator.storage?.persist?.(); toast(`Downloading ${catalogItem.tracks.length} tracks`); } break;
    case 'dl-cancel': downloads.cancel(el.dataset.key); break;
    case 'dl-retry': downloads.retry(el.dataset.key); break;
    case 'dl-clear': downloads.clearFinished(); break;
    case 'accent': S.settings.accent = el.dataset.k; await saveSettings(); render(); break;
    case 'toggle': S.settings[el.dataset.k] = !S.settings[el.dataset.k]; await saveSettings(); render(); break;
    case 'persist': { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Protected — your music won’t be auto-cleared' : 'Your browser decides this. Installing EXOTIC to your Home Screen helps.', 3500); break; }
    case 'del-downloads': {
      const dl = S.tracks.filter(t => t.source === 'download'); if (!dl.length) return toast('No downloads to delete');
      if (!confirm(`Delete all ${dl.length} downloaded songs?`)) return;
      for (const t of dl) { player.forget(t.id); await db.deleteTrack(t.id); } await loadLibrary(); render(); toast('Downloads deleted'); break;
    }
    case 'sp-csv': {
      const f = await pickTextFile(''); if (!f) return;
      if (f.size > 20 * 1024 * 1024 || /^(audio|video|image)\//.test(f.type)) { toast('Pick the .csv file from Exportify', 3500); return; }
      try { const entries = entriesFromCSV(await f.text()); await createSpotifyPlaylist(f.name.replace(/\.(csv|txt)$/i, '').replace(/[_]+/g, ' ').trim(), entries); }
      catch (err) { toast(err.message, 4000); }
      break;
    }
    case 'sp-paste': openSheet(`<h3>Paste a song list</h3><form class="form" data-act="sp-paste-form">
      <label class="lbl" for="sp-name">Playlist name</label><div class="field"><input id="sp-name" name="name" placeholder="My Spotify mix" maxlength="80"></div>
      <label class="lbl" for="sp-list">One song per line: Artist - Title</label><textarea id="sp-list" name="list" rows="8" style="width:100%;border-radius:14px;padding:12px;background:var(--glass-2);border:1px solid var(--glass-line);font-size:15px;resize:vertical" placeholder="Daft Punk - One More Time&#10;Frank Ocean - Pink + White"></textarea>
      <div class="btn-row"><button type="button" class="btn ghost" data-act="close-sheet">Cancel</button><button class="btn primary">Import</button></div></form>`); break;
    case 'sp-remove': S.embeds.splice(+el.dataset.i, 1); await db.put('kv', S.embeds, 'embeds'); render(); break;
    case 'missing-menu': {
      const p = S.playlists.find(x => x.id === el.dataset.pl), e = p.spotify.entries[+el.dataset.k];
      const sp = e.uri && parseSpotifyUrl(e.uri);
      openSheet(`<div class="sheet-head"><div style="min-width:0"><div class="t">${esc(e.title)}</div><div class="s">${esc(e.artist)}</div></div></div>
        ${sp && navigator.onLine ? `<div style="padding:4px 4px 10px">${embedFrame(sp, 152)}</div>` : ''}
        <p class="muted small" style="margin:6px 10px">Get it legally, then Import it — it joins this playlist automatically:</p>
        ${buyLinks(e).map(([l, u]) => `<a class="act" href="${esc(u)}" target="_blank" rel="noopener">${I.globe}<span>${esc(l)}</span></a>`).join('')}
        ${act('missing-hide', I.x, 'Hide from this playlist', `data-pl="${esc(p.id)}" data-k="${el.dataset.k}"`, 'danger')}`); break;
    }
    case 'missing-hide': { const p = S.playlists.find(x => x.id === el.dataset.pl); p.spotify.entries[+el.dataset.k].skip = true; await savePlaylist(p); closeSheet(); render(); break; }
    case 'reset': if (!confirm('Erase your entire EXOTIC library, playlists and settings from this device? This cannot be undone.')) return; player.pause(); await db.clearAll(); location.hash = '#/home'; location.reload(); break;
  }
});

document.addEventListener('change', async e => {
  if (e.target.id === 'file-input') { await importFiles(e.target.files); e.target.value = ''; }
  if (e.target.dataset.act === 'sort') { S.settings.sort = e.target.value; await saveSettings(); render(); }
  if (e.target.dataset.act === 'quality') { S.settings.quality = e.target.value; await saveSettings(); toast('Download quality saved'); }
});

let searchT;
document.addEventListener('input', e => {
  if (e.target.id === 'q') {
    const q = e.target.value; $('#search-results').innerHTML = searchResults(q); hydrate($('#search-results')); markNow();
    history.replaceState(null, '', '#/search/' + encodeURIComponent(q));
    clearTimeout(searchT); searchT = setTimeout(() => { const v = q.trim(); if (v.length > 1) { S.recentSearches = [v, ...S.recentSearches.filter(x => x.toLowerCase() !== v.toLowerCase())].slice(0, 8); db.put('kv', S.recentSearches, 'recent'); } }, 1500);
  }
  if (e.target.id === 'add-q') { const q = e.target.value.toLowerCase(); $$('#add-list .row').forEach(r => { r.style.display = r.dataset.name.includes(q) ? '' : 'none'; }); }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, a = f.dataset.act, data = Object.fromEntries(new FormData(f));
  if (a === 'catalog-form') { const q = $('#cq').value.trim(); if (q) { $('#cq').blur(); if (decodeURIComponent(route().a || '') === q) runCatalogSearch(q); else location.hash = '#/discover/' + encodeURIComponent(q); } }
  if (a === 'save-track') {
    const t = S.byId.get(f.dataset.id);
    Object.assign(t, { title: data.title.trim() || t.title, artist: data.artist.trim() || 'Unknown Artist', album: data.album.trim(), track: parseInt(data.track) || null, year: data.year.trim(), genre: data.genre.trim() });
    if (data.source) t.source = data.source;
    await db.put('tracks', t); await loadLibrary(); closeSheet(); render(); toast('Saved');
    if (player.current?.id === t.id) { player.current = t; updatePlayerTrack(); player._mediaMeta(t); }
  }
  if (a === 'sp-embed-form') {
    const e = parseSpotifyUrl($('#sp-url').value);
    if (!e) { toast('That doesn’t look like a Spotify link'); return; }
    if (!S.embeds.some(x => x.id === e.id)) { S.embeds.unshift({ ...e, addedAt: Date.now() }); await db.put('kv', S.embeds, 'embeds'); }
    render(); toast('Added Spotify player');
  }
  if (a === 'sp-paste-form') {
    const entries = entriesFromText(data.list || ''); if (!entries.length) { toast('Paste at least one song'); return; }
    closeSheet(true); await createSpotifyPlaylist(data.name.trim() || 'Pasted playlist', entries);
  }
  if (a === 'save-pl') {
    const name = data.name.trim(); if (!name) return;
    let p = f.dataset.id ? S.playlists.find(x => x.id === f.dataset.id) : null;
    if (p) Object.assign(p, { name, description: data.description.trim() });
    else p = { id: uid(), name, description: data.description.trim(), trackIds: f.dataset.add ? f.dataset.add.split(',') : [], createdAt: Date.now(), artId: null };
    await savePlaylist(p); closeSheet();
    if (!f.dataset.id && !f.dataset.add) location.hash = '#/playlist/' + p.id; else render();
    toast(f.dataset.id ? 'Playlist saved' : f.dataset.add ? `Added to ${name}` : 'Playlist created');
  }
});

window.addEventListener('blur', () => setTimeout(() => { if (document.activeElement?.tagName === 'IFRAME' && player.playing) { player.pause(); toast('Paused EXOTIC for Spotify', 1500); } }, 0));
window.addEventListener('online', () => { if (route().name === 'spotify') render(); });
window.addEventListener('offline', () => { if (route().name === 'spotify') render(); });
$('#back').onclick = () => history.length > 1 ? history.back() : (location.hash = '#/home');
$('#view').addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', $('#view').scrollTop > 4), { passive: true });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.row[role=button]')) e.target.click(); });
// Drag-and-drop import on desktop
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer?.files?.length) importFiles(e.dataTransfer.files); });

// ---------------- Boot ----------------
(async function boot() {
  try {
    const [settings, recent, ctx, embeds] = await Promise.all([db.get('kv', 'settings'), db.get('kv', 'recent'), db.get('kv', 'ctx'), db.get('kv', 'embeds')]);
    S.embeds = embeds || [];
    if (settings) Object.assign(S.settings, settings);
    S.recentSearches = recent || []; S.ctx = ctx || S.ctx;
    applySettings();
    await loadLibrary();
    bindPlayerUI();
    render(true);
    await player.restore();
    updatePlayerState(); updatePlayerTime();
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<div class="empty glass"><h3>EXOTIC couldn’t open its library</h3><p>${esc(e.message)}. If you're in private browsing mode, storage may be disabled.</p></div>`;
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !window.__reloaded) { window.__reloaded = true; location.reload(); } }); navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {}); }
})();
