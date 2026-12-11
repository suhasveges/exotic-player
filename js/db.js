// EXOTIC — local-first storage (IndexedDB). No accounts, no network.
// Stores: tracks (metadata), files (audio blobs), art (artwork blobs), playlists, kv (settings/state)
const DB_NAME = 'exotic';
const DB_VERSION = 1;
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tracks')) {
        const t = db.createObjectStore('tracks', { keyPath: 'id' });
        t.createIndex('hash', 'hash', { unique: false });
        t.createIndex('sourceUrl', 'sourceUrl', { unique: false });
      }
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      if (!db.objectStoreNames.contains('art')) db.createObjectStore('art');
      if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function wrap(req) {
  return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
}

async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let out;
    Promise.resolve(fn(t)).then(v => { out = v; }, reject);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction aborted'));
  });
}

export const db = {
  get: (store, key) => tx([store], 'readonly', t => wrap(t.objectStore(store).get(key))),
  all: (store) => tx([store], 'readonly', t => wrap(t.objectStore(store).getAll())),
  put: (store, val, key) => tx([store], 'readwrite', t => { key === undefined ? t.objectStore(store).put(val) : t.objectStore(store).put(val, key); }),
  del: (store, key) => tx([store], 'readwrite', t => { t.objectStore(store).delete(key); }),
  byIndex: (store, index, value) => tx([store], 'readonly', t => wrap(t.objectStore(store).index(index).getAll(value))),

  // Atomic: a track and its audio file are saved together, or not at all.
  async addTrack(track, fileBlob, artBlob) {
    return tx(['tracks', 'files', 'art'], 'readwrite', t => {
      t.objectStore('files').put(fileBlob, track.id);
      if (artBlob && track.artId) t.objectStore('art').put(artBlob, track.artId);
      t.objectStore('tracks').put(track);
    });
  },

  async deleteTrack(id) {
    const tracks = await this.all('tracks');
    const track = tracks.find(t => t.id === id);
    const artStillUsed = track?.artId && tracks.some(t => t.id !== id && t.artId === track.artId);
    const playlists = await this.all('playlists');
    return tx(['tracks', 'files', 'art', 'playlists'], 'readwrite', t => {
      t.objectStore('tracks').delete(id);
      t.objectStore('files').delete(id);
      if (track?.artId && !artStillUsed) t.objectStore('art').delete(track.artId);
      for (const p of playlists) {
        if (p.trackIds.includes(id)) { p.trackIds = p.trackIds.filter(x => x !== id); t.objectStore('playlists').put(p); }
      }
    });
  },

  async clearAll() {
    return tx(['tracks', 'files', 'art', 'playlists', 'kv'], 'readwrite', t => {
      for (const s of ['tracks', 'files', 'art', 'playlists', 'kv']) t.objectStore(s).clear();
    });
  },
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
