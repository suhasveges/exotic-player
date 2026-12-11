// EXOTIC — playback engine. One <audio> element (lets iOS/Android keep playing in the background),
// queue + shuffle + repeat, Media Session (lock screen / headphones / Bluetooth), persisted state.
import { db } from './db.js';

export class Player extends EventTarget {
  constructor({ getTrack, getArtUrl }) {
    super();
    this.getTrack = getTrack; this.getArtUrl = getArtUrl;
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.setAttribute('playsinline', '');
    this.queue = [];        // track ids, in original order
    this.order = [];        // indices into queue (shuffled or not)
    this.pos = -1;          // position in order
    this.shuffle = false;
    this.repeat = 'off';    // off | all | one
    this.url = null;
    this.current = null;
    this._bind();
  }

  get currentId() { return this.pos >= 0 ? this.queue[this.order[this.pos]] : null; }
  get playing() { return !this.audio.paused; }
  upNext() { return this.order.slice(this.pos + 1).map(i => this.queue[i]); }

  _emit(type) { this.dispatchEvent(new Event(type)); }

  _bind() {
    const a = this.audio;
    a.addEventListener('play', () => { this._emit('state'); this._ms('playing'); });
    a.addEventListener('pause', () => { this._emit('state'); this._ms('paused'); this.save(); });
    a.addEventListener('timeupdate', () => { this._emit('time'); if (Math.floor(a.currentTime) % 5 === 0) this.saveSoon(); });
    a.addEventListener('loadedmetadata', () => { this._emit('time'); this._positionState(); });
    a.addEventListener('ended', () => this._ended());
    a.addEventListener('error', () => {
      if (!a.src) return;
      this.dispatchEvent(new CustomEvent('error', { detail: 'This file could not be played on this device (unsupported format?). Skipping.' }));
      setTimeout(() => this.next(true), 600);
    });
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession, h = (k, f) => { try { ms.setActionHandler(k, f); } catch {} };
      h('play', () => this.play()); h('pause', () => this.pause());
      h('previoustrack', () => this.prev()); h('nexttrack', () => this.next());
      h('seekto', d => { this.seek(d.seekTime); });
      h('seekbackward', d => this.seek(a.currentTime - (d.seekOffset || 10)));
      h('seekforward', d => this.seek(a.currentTime + (d.seekOffset || 10)));
      h('stop', () => this.pause());
    }
  }

  _ms(state) { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state; }
  _positionState() {
    const a = this.audio;
    if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && isFinite(a.duration) && a.duration > 0) {
      try { navigator.mediaSession.setPositionState({ duration: a.duration, playbackRate: a.playbackRate, position: Math.min(a.currentTime, a.duration) }); } catch {}
    }
  }

  async _load(autoplay, startAt = 0) {
    const id = this.currentId;
    if (!id) return;
    const track = await this.getTrack(id);
    const file = await db.get('files', id);
    if (!track || !file) { // file missing (deleted) → skip it
      this.queue = this.queue.filter(x => x !== id); this._rebuildOrder(this.pos); return this._load(autoplay);
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(file);
    this.current = track;
    this.audio.src = this.url;
    if (startAt) {
      const s = () => { this.audio.currentTime = startAt; this.audio.removeEventListener('loadedmetadata', s); };
      this.audio.addEventListener('loadedmetadata', s);
    }
    this._emit('track');
    this._mediaMeta(track);
    if (autoplay) await this.play();
    track.lastPlayed = Date.now(); track.plays = (track.plays || 0) + 1;
    db.put('tracks', track).then(() => this._emit('played'));
    this.save();
  }

  async _mediaMeta(t) {
    if (!('mediaSession' in navigator)) return;
    const art = await this.getArtUrl(t);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title, artist: t.artist, album: t.album,
      artwork: art ? [{ src: art, sizes: '600x600', type: 'image/jpeg' }] : [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
  }

  _rebuildOrder(keepPos = 0, startIndex = null) {
    const n = this.queue.length;
    const idx = [...Array(n).keys()];
    if (this.shuffle) {
      const first = startIndex ?? (this.order[keepPos] ?? 0);
      const rest = idx.filter(i => i !== first);
      for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
      this.order = n ? [first, ...rest] : []; this.pos = n ? 0 : -1;
    } else {
      this.order = idx;
      this.pos = n ? Math.min(startIndex ?? keepPos, n - 1) : -1;
    }
  }

  async playList(ids, startIndex = 0, { shuffle } = {}) {
    if (!ids.length) return;
    if (shuffle !== undefined) this.shuffle = shuffle;
    this.queue = [...ids];
    this._rebuildOrder(0, this.shuffle && shuffle ? Math.floor(Math.random() * ids.length) : startIndex);
    this._emit('queue');
    await this._load(true);
  }

  async play() {
    if (!this.currentId) return;
    if (!this.audio.src) { const t = this._resumeAt || 0; this._resumeAt = 0; return this._load(true, t); }
    try { await this.audio.play(); } catch (e) { if (e.name !== 'AbortError') console.warn(e); }
  }
  pause() { this.audio.pause(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(t) { const a = this.audio; if (!isFinite(a.duration)) return; a.currentTime = Math.max(0, Math.min(t, a.duration - 0.1)); this._positionState(); }
  setVolume(v) { this.audio.volume = v; }

  async next(auto = false) {
    if (this.pos < 0) return;
    if (this.pos < this.order.length - 1) this.pos++;
    else if (this.repeat === 'all' || !auto) { this.pos = 0; } // manual "next" on the last song wraps around
    else { this.pause(); return; }
    this._emit('queue');
    await this._load(true);
  }

  async prev() {
    if (this.pos < 0) return;
    if (this.audio.currentTime > 3) { this.seek(0); return; }
    this.pos = this.pos > 0 ? this.pos - 1 : (this.repeat === 'all' ? this.order.length - 1 : 0);
    this._emit('queue');
    await this._load(true);
  }

  _ended() {
    if (this.repeat === 'one') { this.audio.currentTime = 0; this.play(); return; }
    if (this.pos >= this.order.length - 1 && this.repeat === 'off') { this._emit('state'); this.save(); return; }
    this.next(true);
  }

  toggleShuffle() {
    this.shuffle = !this.shuffle;
    const curIdx = this.order[this.pos];
    this._rebuildOrder(curIdx, curIdx);
    this._emit('queue'); this._emit('state'); this.save();
  }
  cycleRepeat() { this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat]; this._emit('state'); this.save(); }

  // Queue editing (operates on the upcoming list as the user sees it)
  addNext(id) { if (this.pos < 0) return this.playList([id]); this.queue.push(id); this.order.splice(this.pos + 1, 0, this.queue.length - 1); this._emit('queue'); this.save(); }
  addToQueue(id) { if (this.pos < 0) return this.playList([id]); this.queue.push(id); this.order.push(this.queue.length - 1); this._emit('queue'); this.save(); }
  removeUpcoming(k) { this.order.splice(this.pos + 1 + k, 1); this._emit('queue'); this.save(); }
  moveUpcoming(k, dir) {
    const i = this.pos + 1 + k, j = i + dir;
    if (j <= this.pos || j >= this.order.length) return;
    [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; this._emit('queue'); this.save();
  }
  async jumpUpcoming(k) { this.pos = this.pos + 1 + k; this._emit('queue'); await this._load(true); }

  forget(id) { // a track was deleted from the library
    if (!this.queue.includes(id)) return;
    const curId = this.currentId;
    const newQueue = this.queue.filter(x => x !== id);
    const mapOld = this.order.map(i => this.queue[i]).filter(x => x !== id);
    this.queue = newQueue;
    this.order = mapOld.map(x => newQueue.indexOf(x));
    if (curId === id) { this.audio.pause(); this.audio.removeAttribute('src'); this.current = null; this.pos = Math.min(this.pos, this.order.length - 1); if (this.pos >= 0) this._load(false); else this._emit('track'); }
    else this.pos = this.order.indexOf(newQueue.indexOf(curId));
    this._emit('queue'); this.save();
  }

  saveSoon() { clearTimeout(this._st); this._st = setTimeout(() => this.save(), 1000); }
  save() {
    db.put('kv', { queue: this.queue, order: this.order, pos: this.pos, shuffle: this.shuffle, repeat: this.repeat, time: this.audio.currentTime || 0, volume: this.audio.volume }, 'player').catch(() => {});
  }
  async restore() {
    const s = await db.get('kv', 'player');
    if (!s || !s.queue?.length) return;
    Object.assign(this, { queue: s.queue, order: s.order, pos: s.pos, shuffle: s.shuffle, repeat: s.repeat });
    if (s.volume !== undefined) this.audio.volume = s.volume;
    this._resumeAt = s.time || 0;
    const t = this.currentId && await this.getTrack(this.currentId);
    if (t) { this.current = t; this._emit('track'); this._emit('queue'); this._mediaMeta(t); }
  }
}
