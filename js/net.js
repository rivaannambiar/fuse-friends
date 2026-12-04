// Fuse Friends — online rooms through a Firebase Realtime Database (plain HTTPS, no SDK).
// Everything lives under fizz/fuse-friends/: a list of open rooms, and one branch per room.
// With no database (practising alone) the same object works offline.
const BASE = 'fizz/fuse-friends';

export class Net {
  constructor(dbUrl) {
    this.url = dbUrl ? dbUrl.replace(/\/+$/, '') : '';
    this.offline = !this.url;
    this.id = 'p' + Math.random().toString(36).slice(2, 10);
    this.offset = 0; this.tree = {}; this.code = null; this.es = null; this.ok = false;
    this.me = {}; this.sentKey = ''; this.lastSend = 0; this.seenEvents = new Set(); this.seenSignals = new Set();
    this.listeners = { event: [], signal: [] };
    if (!this.offline) this.syncClock();
  }
  now() { return Date.now() + this.offset; }
  _u(path) { return `${this.url}/${BASE}/${path}.json`; }
  _fetch(path, method, body) {
    if (this.offline) return Promise.resolve(null);
    return fetch(this._u(path), { method, body: body === undefined ? undefined : JSON.stringify(body), keepalive: method === 'DELETE' }).then(r => r.json()).catch(() => null);
  }
  // the server's clock, so everyone's timers agree even if their computers' clocks don't
  async syncClock() {
    const t0 = Date.now(), v = await this._fetch('clock/' + this.id, 'PUT', { '.sv': 'timestamp' }), t1 = Date.now();
    if (typeof v === 'number') this.offset = v - (t0 + t1) / 2;
    this._fetch('clock/' + this.id, 'DELETE');
  }

  /* ---------------- the list of open rooms ---------------- */
  async listRooms() { const all = await this._fetch('lobby', 'GET'); return all && typeof all === 'object' ? all : {}; }
  roomInfo(code) { return this._fetch('lobby/' + code, 'GET'); }
  publishRoom(code, info) { return this._fetch('lobby/' + code, 'PUT', info); }
  patchRoom(code, patch) { return this._fetch('lobby/' + code, 'PATCH', patch); }

  /* ---------------- being in a room ---------------- */
  join(code, me) {
    this.leave();
    this.code = code; this.me = Object.assign({ j: this.now() }, me); this.tree = { players: { [this.id]: this._myState() } };
    this.seenEvents = new Set(); this.seenSignals = new Set(); this.joinedAt = this.now();
    if (this.offline) return;
    this.sendMe(true);
    const es = new EventSource(this._u('rooms/' + code));
    const apply = (e, patch) => { this.ok = true; const d = JSON.parse(e.data); applyTree(this.tree, d.path, d.data, patch); };
    es.addEventListener('put', e => apply(e, false));
    es.addEventListener('patch', e => apply(e, true));
    es.onerror = () => { if (!this.ok) this.failed = true; };
    this.es = es;
    this._bye = () => { fetch(this._u(`rooms/${code}/players/${this.id}`), { method: 'DELETE', keepalive: true }).catch(() => {}); };
    window.addEventListener('beforeunload', this._bye);
  }
  leave() {
    if (!this.code) return;
    const code = this.code; this.code = null;
    if (this.es) { this.es.close(); this.es = null; }
    if (this._bye) window.removeEventListener('beforeunload', this._bye);
    this._fetch(`rooms/${code}/players/${this.id}`, 'DELETE');
    this.tree = {};
  }
  _myState() { return Object.assign({}, this.me, { t: this.now() }); }
  /** change things about me (name, role, ready, position…); sent at most 10 times a second */
  setMe(patch) { Object.assign(this.me, patch); }
  sendMe(force) {
    if (!this.code) return;
    const st = this._myState(), key = JSON.stringify(Object.assign({}, st, { t: 0 }));
    if (!force && key === this.sentKey && Date.now() - this.lastSend < 2500) return;
    if (!force && Date.now() - this.lastSend < 100) return;
    this.sentKey = key; this.lastSend = Date.now();
    this.tree.players = this.tree.players || {}; this.tree.players[this.id] = st;
    this._fetch(`rooms/${this.code}/players/${this.id}`, 'PUT', st);
  }
  /** everyone still here, oldest first (the first one is the host) */
  players() {
    const t = this.now(), out = [];
    for (const [id, p] of Object.entries(this.tree.players || {})) if (p && id !== this.id && t - (p.t || 0) < 12000) out.push(Object.assign({ id, me: false }, p));
    out.push(Object.assign({ id: this.id, me: true }, this.me)); // my own entry is always up to date
    return out.sort((a, b) => (a.j || 0) - (b.j || 0) || (a.id < b.id ? -1 : 1));
  }
  isHost() { const p = this.players(); return !p.length || p[0].id === this.id; }
  /** the room's shared game state; only the host writes it */
  get state() { return this.tree.state || null; }
  setState(s) { this.tree.state = s; return this._fetch(`rooms/${this.code}/state`, 'PUT', s); }
  /** a message to everyone else in the room */
  send(type, data) { if (!this.code || this.offline) return; this._fetch(`rooms/${this.code}/events`, 'POST', { from: this.id, type, data: data === undefined ? null : data, t: this.now() }); }
  signal(to, msg) { if (!this.code || this.offline) return; this._fetch(`rooms/${this.code}/signal/${to}`, 'POST', Object.assign({ from: this.id, t: this.now() }, msg)); }
  on(kind, fn) { this.listeners[kind].push(fn); }
  /** call every frame: hands new messages to whoever listens */
  pump() {
    if (!this.code) return;
    this.sendMe();
    const evs = this.tree.events || {};
    for (const k of Object.keys(evs).sort()) {
      if (this.seenEvents.has(k)) continue; this.seenEvents.add(k);
      const ev = evs[k]; if (!ev || ev.from === this.id || ev.t < this.joinedAt - 3000) continue;
      for (const fn of this.listeners.event) try { fn(ev); } catch (e) { console.error(e); }
    }
    const box = (this.tree.signal || {})[this.id] || {};
    for (const k of Object.keys(box).sort()) {
      if (this.seenSignals.has(k)) continue; this.seenSignals.add(k);
      this._fetch(`rooms/${this.code}/signal/${this.id}/${k}`, 'DELETE');
      for (const fn of this.listeners.signal) try { fn(box[k]); } catch (e) { console.error(e); }
    }
  }
}
function applyTree(tree, path, data, patch) {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) { if (patch) Object.assign(tree, data || {}); else { for (const k of Object.keys(tree)) delete tree[k]; Object.assign(tree, data || {}); } return; }
  let o = tree;
  for (let i = 0; i < parts.length - 1; i++) { if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
  const last = parts[parts.length - 1];
  if (patch) o[last] = Object.assign(o[last] && typeof o[last] === 'object' ? o[last] : {}, data);
  else if (data === null) delete o[last]; else o[last] = data;
}
