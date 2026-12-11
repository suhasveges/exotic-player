// EXOTIC — dependency-free tag reader: ID3v2.2/2.3/2.4 + ID3v1 (MP3), Vorbis comments (FLAC), iTunes atoms (M4A/AAC/MP4).
// Returns { title, artist, album, track, genre, year, picture: Blob|null }. Unknown fields stay empty (editable later).

const td = (enc) => { try { return new TextDecoder(enc); } catch { return new TextDecoder('utf-8'); } };
const latin1 = td('iso-8859-1'), utf8 = td('utf-8'), utf16 = td('utf-16le'), utf16be = td('utf-16be');
const clean = s => (s || '').replace(/\0+$/g, '').replace(/\0/g, ' ').trim();

function decodeText(bytes, enc) {
  if (!bytes.length) return '';
  if (enc === 0) return clean(latin1.decode(bytes));
  if (enc === 3) return clean(utf8.decode(bytes));
  if (enc === 1) { // UTF-16 with BOM
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return clean(utf16be.decode(bytes.subarray(2)));
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return clean(utf16.decode(bytes.subarray(2)));
    return clean(utf16.decode(bytes));
  }
  if (enc === 2) return clean(utf16be.decode(bytes));
  return clean(utf8.decode(bytes));
}

const syncsafe = (b, o) => (b[o] & 0x7f) << 21 | (b[o + 1] & 0x7f) << 14 | (b[o + 2] & 0x7f) << 7 | (b[o + 3] & 0x7f);
const u32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];

function findTerm(b, start, enc) {
  if (enc === 1 || enc === 2) { for (let i = start; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i; return b.length; }
  const i = b.indexOf(0, start); return i < 0 ? b.length : i;
}

function unsync(b) { // remove 0xFF 0x00 unsynchronisation
  const out = []; for (let i = 0; i < b.length; i++) { out.push(b[i]); if (b[i] === 0xFF && b[i + 1] === 0x00) i++; }
  return new Uint8Array(out);
}

function parseID3v2(b, out) {
  const ver = b[3], flags = b[5];
  const size = syncsafe(b, 6);
  let tag = b.subarray(10, 10 + size);
  if (flags & 0x80 && ver < 4) tag = unsync(tag);
  let p = 0;
  if (flags & 0x40) p += ver === 4 ? syncsafe(tag, 0) : u32(tag, 0) + 4; // extended header
  const map = ver === 2
    ? { TT2: 'title', TP1: 'artist', TAL: 'album', TRK: 'track', TCO: 'genre', TYE: 'year', PIC: 'pic' }
    : { TIT2: 'title', TPE1: 'artist', TALB: 'album', TRCK: 'track', TCON: 'genre', TYER: 'year', TDRC: 'year', APIC: 'pic' };
  const idLen = ver === 2 ? 3 : 4, hdrLen = ver === 2 ? 6 : 10;
  while (p + hdrLen < tag.length) {
    const id = latin1.decode(tag.subarray(p, p + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let fsize = ver === 2 ? (tag[p + 3] << 16 | tag[p + 4] << 8 | tag[p + 5]) : ver === 4 ? syncsafe(tag, p + 4) : u32(tag, p + 4);
    if (ver === 4 && fsize > tag.length) fsize = u32(tag, p + 4); // some encoders write non-syncsafe sizes in v2.4
    const fflags = ver === 2 ? 0 : tag[p + 9];
    let data = tag.subarray(p + hdrLen, p + hdrLen + fsize);
    p += hdrLen + fsize;
    const key = map[id];
    if (!key || !data.length) continue;
    if (ver === 4 && (fflags & 0x02)) data = unsync(data);
    if (ver === 4 && (fflags & 0x01)) data = data.subarray(4); // data length indicator
    if (key === 'pic') {
      if (out.picture) continue;
      const enc = data[0]; let q = 1, mime;
      if (ver === 2) { const fmt = latin1.decode(data.subarray(1, 4)).toLowerCase(); mime = fmt === 'png' ? 'image/png' : 'image/jpeg'; q = 4; }
      else { const e = data.indexOf(0, 1); mime = latin1.decode(data.subarray(1, e)) || 'image/jpeg'; q = e + 1; }
      q += 1; // picture type
      q = findTerm(data, q, enc) + ((enc === 1 || enc === 2) ? 2 : 1); // description
      if (!mime.includes('/')) mime = 'image/' + (mime.toLowerCase() === 'png' ? 'png' : 'jpeg');
      out.picture = new Blob([data.slice(q)], { type: mime });
    } else {
      let v = decodeText(data.subarray(1), data[0]);
      if (key === 'genre') v = v.replace(/^\((\d+)\)$/, (m, n) => GENRES[+n] || m).replace(/^(\d+)$/, (m, n) => GENRES[+n] || m);
      if (!out[key]) out[key] = v;
    }
  }
}

function parseID3v1(b, out) {
  if (b.length < 128) return;
  const t = b.subarray(b.length - 128);
  if (latin1.decode(t.subarray(0, 3)) !== 'TAG') return;
  const s = (a, z) => clean(latin1.decode(t.subarray(a, z)));
  out.title ||= s(3, 33); out.artist ||= s(33, 63); out.album ||= s(63, 93); out.year ||= s(93, 97);
  if (t[125] === 0 && t[126]) out.track ||= String(t[126]);
  out.genre ||= GENRES[t[127]] || '';
}

function parseFLAC(b, out) {
  let p = 4;
  while (p + 4 <= b.length) {
    const last = b[p] & 0x80, type = b[p] & 0x7f, len = b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3];
    const blk = b.subarray(p + 4, p + 4 + len);
    const dv = new DataView(blk.buffer, blk.byteOffset, blk.byteLength);
    if (type === 4 && blk.length >= 8) { // VORBIS_COMMENT (little-endian)
      let q = 4 + dv.getUint32(0, true); const n = dv.getUint32(q, true); q += 4;
      for (let i = 0; i < n && q + 4 <= blk.length; i++) {
        const l = dv.getUint32(q, true); q += 4;
        const kv = utf8.decode(blk.subarray(q, q + l)); q += l;
        const eq = kv.indexOf('='); const k = kv.slice(0, eq).toUpperCase(), v = kv.slice(eq + 1).trim();
        const key = { TITLE: 'title', ARTIST: 'artist', ALBUM: 'album', TRACKNUMBER: 'track', GENRE: 'genre', DATE: 'year' }[k];
        if (key && !out[key]) out[key] = v;
      }
    } else if (type === 6 && !out.picture && blk.length > 32) { // PICTURE (big-endian)
      let q = 4; const ml = dv.getUint32(q); q += 4; const mime = latin1.decode(blk.subarray(q, q + ml)); q += ml;
      const dl = dv.getUint32(q); q += 4 + dl + 16; const pl = dv.getUint32(q); q += 4;
      out.picture = new Blob([blk.slice(q, q + pl)], { type: mime || 'image/jpeg' });
    }
    p += 4 + len;
    if (last) break;
  }
}

function parseMP4(b, out) {
  const box = (start, end, cb) => {
    let p = start;
    while (p + 8 <= end) {
      let size = u32(b, p); const type = latin1.decode(b.subarray(p + 4, p + 8)); let hdr = 8;
      if (size === 1) { size = u32(b, p + 12) + u32(b, p + 8) * 2 ** 32; hdr = 16; }
      else if (size === 0) size = end - p;
      if (size < hdr || p + size > end) break;
      if (cb(type, p + hdr, p + size) === false) return;
      p += size;
    }
  };
  const keys = { '©nam': 'title', '©ART': 'artist', aART: 'artist', '©alb': 'album', '©gen': 'genre', '©day': 'year', trkn: 'track', covr: 'pic', gnre: 'gnre' };
  const ilst = (s, e) => box(s, e, (type, cs, ce) => {
    const key = keys[type]; if (!key) return;
    box(cs, ce, (t2, ds, de) => {
      if (t2 !== 'data') return;
      const flag = u32(b, ds) & 0xffffff, val = b.subarray(ds + 8, de);
      if (key === 'pic') { if (!out.picture) out.picture = new Blob([val.slice()], { type: flag === 14 ? 'image/png' : 'image/jpeg' }); }
      else if (key === 'track') { if (val.length >= 4 && !out.track) out.track = String(val[2] << 8 | val[3]); }
      else if (key === 'gnre') { if (!out.genre && val.length >= 2) out.genre = GENRES[(val[0] << 8 | val[1]) - 1] || ''; }
      else if (!out[key]) out[key] = clean(utf8.decode(val));
    });
  });
  const walk = (s, e) => box(s, e, (type, cs, ce) => {
    if (type === 'moov' || type === 'udta' || type === 'trak' || type === 'mdia') walk(cs, ce);
    else if (type === 'meta') walk(cs + 4, ce); // full box: skip version/flags
    else if (type === 'ilst') ilst(cs, ce);
  });
  walk(0, b.length);
}

export async function readTags(file) {
  const out = { title: '', artist: '', album: '', track: '', genre: '', year: '', picture: null };
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    const sig = latin1.decode(head.subarray(0, 4));
    if (sig.startsWith('ID3')) {
      const size = syncsafe(head, 6) + 10;
      const b = new Uint8Array(await file.slice(0, size + 10).arrayBuffer());
      parseID3v2(b, out);
      if (latin1.decode(b.subarray(size, size + 4)) === 'fLaC') { // FLAC with ID3 prefix
        parseFLAC(new Uint8Array(await file.slice(size, size + 16 * 1024 * 1024).arrayBuffer()), out);
      }
    } else if (sig === 'fLaC') {
      parseFLAC(new Uint8Array(await file.slice(0, 16 * 1024 * 1024).arrayBuffer()), out);
    } else if (latin1.decode(head.subarray(4, 8)) === 'ftyp') {
      // moov may sit at the end of the file; read all (bounded) to find it
      if (file.size < 200 * 1024 * 1024) parseMP4(new Uint8Array(await file.arrayBuffer()), out);
    }
    if (!out.title || !out.artist) {
      const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 128)).arrayBuffer());
      parseID3v1(tail, out);
    }
  } catch (e) { console.warn('Tag read failed', e); }
  return out;
}

// Fallback: "Artist - Title.mp3" or "01 Title.mp3"
export function guessFromFilename(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  const num = base.match(/^(\d{1,3})[\s.\-]+(.+)$/);
  if (m) return { artist: m[1].replace(/^\d{1,3}[\s.\-]+/, ''), title: m[2] };
  if (num) return { track: num[1], title: num[2] };
  return { title: base };
}

export function audioDuration(blob) {
  return new Promise(resolve => {
    const a = document.createElement('audio'); a.preload = 'metadata';
    const url = URL.createObjectURL(blob);
    const done = d => { URL.revokeObjectURL(url); a.removeAttribute('src'); resolve(isFinite(d) ? d : 0); };
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    setTimeout(() => done(a.duration || 0), 8000);
    a.src = url;
  });
}

// Shrink artwork to 600px JPEG so the library stays light in memory/storage.
export async function compressArt(blob, max = 600) {
  try {
    const bmp = await createImageBitmap(blob);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    return await new Promise(r => c.toBlob(b => r(b || blob), 'image/jpeg', 0.85));
  } catch { return null; }
}

export async function hashFile(blob) {
  // Duplicate detection: SHA-256 of size + first 512KB + last 64KB (fast even for large FLACs)
  const parts = [new TextEncoder().encode(String(blob.size)), await blob.slice(0, 512 * 1024).arrayBuffer(), await blob.slice(Math.max(0, blob.size - 65536)).arrayBuffer()];
  const buf = await new Blob(parts).arrayBuffer();
  if (!crypto.subtle) { // non-HTTPS origins (e.g. testing over Wi-Fi): fall back to FNV-1a
    const b = new Uint8Array(buf); let h1 = 2166136261, h2 = 5381;
    for (let i = 0; i < b.length; i++) { h1 = Math.imul(h1 ^ b[i], 16777619); h2 = (Math.imul(h2, 33) + b[i]) | 0; }
    return 'f' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16) + blob.size.toString(16);
  }
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

const GENRES = ['Blues','Classic Rock','Country','Dance','Disco','Funk','Grunge','Hip-Hop','Jazz','Metal','New Age','Oldies','Other','Pop','R&B','Rap','Reggae','Rock','Techno','Industrial','Alternative','Ska','Death Metal','Pranks','Soundtrack','Euro-Techno','Ambient','Trip-Hop','Vocal','Jazz+Funk','Fusion','Trance','Classical','Instrumental','Acid','House','Game','Sound Clip','Gospel','Noise','AlternRock','Bass','Soul','Punk','Space','Meditative','Instrumental Pop','Instrumental Rock','Ethnic','Gothic','Darkwave','Techno-Industrial','Electronic','Pop-Folk','Eurodance','Dream','Southern Rock','Comedy','Cult','Gangsta','Top 40','Christian Rap','Pop/Funk','Jungle','Native American','Cabaret','New Wave','Psychedelic','Rave','Showtunes','Trailer','Lo-Fi','Tribal','Acid Punk','Acid Jazz','Polka','Retro','Musical','Rock & Roll','Hard Rock'];
