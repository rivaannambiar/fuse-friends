// Fuse Friends — the game: three friends, one bomb, nobody has all the information.
import * as THREE from 'three';
import { Net } from './net.js';
import { Sound } from './audio.js';
import { buildWorld, WORLD_INFO } from './worlds.js';
import { Bomb, manualPages } from './bomb.js';
import { makeBlob, animateBlob } from './blob.js';
import { Vision, colourBlindFilters } from './vision.js';
import { Voice } from './voice.js';
import { UI } from './ui.js';
import { el, button, clamp, hash, rng, load, save } from './util.js';

/* ---------------- settings ---------------- */
const q = new URLSearchParams(location.search);
const testDb = q.get('db') || '';
const DB = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(testDb) ? testDb : 'https://customrpg-b5289-default-rtdb.firebaseio.com';
const MIN_PLAYERS = +q.get('min') || 3, MAX_PLAYERS = 3, MANUAL = 7, EYE = 1.32;
const ROLES = {
  Hands: { name: 'Hands', icon: '🖐️', color: '#ffd166', desc: 'Sees only outlines, but is the only one who can touch the bomb.' },
  Eyes: { name: 'Eyes', icon: '👀', color: '#4ecdc4', desc: 'Sees every colour and light, but hears nothing at all.' },
  Brain: { name: 'Brain', icon: '📖', color: '#ff6fa5', desc: 'Has the manual (press H) and can hear, but can\'t say a word.' }
};
const MODES = [{ key: 'campaign', icon: '🗺️', name: 'Campaign', desc: 'Three worlds, bombs keep getting bigger' }, { key: 'endless', icon: '♾️', name: 'Endless', desc: 'How many bombs can you survive?' }, { key: 'custom', icon: '🛠️', name: 'Custom', desc: 'Set it up your way' }];
const CAMPAIGN = [{ time: 150, first: 2, bombs: 2 }, { time: 160, first: 3, bombs: 2 }, { time: 180, first: 4, bombs: 2 }];
const DEFAULT_CUSTOM = { time: 150, mistakes: 2, modules: 3, more: true, bombs: 3, hazards: true, world: 0 };
const PALETTE = ['#ffd166', '#4ecdc4', '#ff8fb8', '#a98bff', '#7bd389', '#ffb38a'];

/* ---------------- the 3D view ---------------- */
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 600); camera.rotation.order = 'YXZ';
const vision = new Vision(renderer);
const resize = () => { renderer.setSize(window.innerWidth, window.innerHeight, false); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); };
window.addEventListener('resize', resize); resize();
UI.init(); colourBlindFilters();

/* ---------------- everything the game knows ---------------- */
const G = {
  net: null, voice: null, world: null, worldIndex: -1, bomb: null, book: null,
  name: load('name', ''), color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
  role: null, practice: false, phase: 'menu', stateN: -1, state: null,
  p: { x: 0, z: 0, y: 0, vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0 },
  keys: new Set(), sens: load('sens', 1), volume: load('volume', 0.8), cb: load('cb', ''),
  avatars: new Map(), seq: 0, lastSeq: {}, waiting: {}, known: new Set(),
  hazards: [], noiseUntil: 0, shake: 0, bumpT: 0, nextBump: 3, outcome: null, hostDid: -1,
  emoteAt: 0, emote: '', pt: null, beams: new Map(), particles: [], goUntil: 0
};
window.FF = G; window.FFsound = Sound; // handy for testing in the browser console
Sound.setVolume(G.volume);

/* ---------------- worlds ---------------- */
function loadWorld(i) {
  if (G.world) { scene.remove(G.world.group); G.world.group.traverse(n => { if (n.geometry) n.geometry.dispose(); }); if (G.bomb) G.bomb.dispose(); }
  const w = buildWorld(i); G.world = w; G.worldIndex = i;
  scene.add(w.group); scene.fog = w.fog ? new THREE.FogExp2(w.fog[0], w.fog[1]) : null;
  G.bomb = new Bomb(w); w.group.add(G.bomb.group);
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.44), new THREE.MeshPhysicalMaterial({ color: w.manual.color, clearcoat: 0.8, roughness: 0.3 }));
  book.position.set(...w.manual.pos); book.rotation.y = -0.26; book.castShadow = true; book.userData.manual = true; w.group.add(book); G.book = book;
  spawn();
}
function spawn() { const s = G.world.spawn; Object.assign(G.p, { x: s.x + (Math.random() - 0.5) * 0.6, z: s.z, y: 0, vy: 0, vx: 0, vz: 0, yaw: s.yaw, pitch: -0.12 }); }
loadWorld(0);

/* ---------------- who can do what ---------------- */
const can = what => {
  const r = G.role; if (!r) return true;
  if (what === 'touch') return r === 'Hands';
  if (what === 'read') return r !== 'Hands';
  if (what === 'hear') return r !== 'Eyes';
  if (what === 'talk') return r !== 'Brain';
  if (what === 'manual') return r === 'Brain';
  return true;
};
function applyRole() {
  document.body.classList.toggle('noread', G.phase === 'play' && !can('read'));
  Sound.setHearing(G.phase === 'play' && !can('hear') ? 'none' : 'all');
  if (G.bomb) G.bomb.showDots(can('touch'));
}

/* ---------------- input ---------------- */
const keyName = e => { const k = e.key.toLowerCase(); return k === ' ' ? 'space' : k; };
window.addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  Sound.ensure(); if (G.voice && !G.voice.asked) G.voice.askMic();
  const k = keyName(e); if (k === 'tab' || k === 'space') e.preventDefault();
  if (G.keys.has(k)) return; G.keys.add(k);
  if (G.phase !== 'play') return;
  if (UI.modalOpen()) { if (k === 'arrowleft' || k === 'a') UI.turnPage(-1); if (k === 'arrowright' || k === 'd') UI.turnPage(1); if (k === 'escape' || k === 'h') { UI.closeModal(); lock(); } return; }
  if (k === 'e') press();
  if (k === 'h') openManual();
  if (k === 'b') { unlock(); UI.wheel((emoji, name) => { G.emote = name; G.emoteAt = G.net.now(); UI.myEmote(emoji); lock(); }); }
  if (k === 'g') slap();
});
window.addEventListener('keyup', e => G.keys.delete(keyName(e)));
window.addEventListener('blur', () => G.keys.clear());
canvas.addEventListener('mousedown', e => {
  Sound.ensure(); if (G.voice && !G.voice.asked) G.voice.askMic();
  if (G.phase !== 'play' || UI.modalOpen()) return;
  if (!document.pointerLockElement) { lock(); return; }
  if (e.button === 0) press();
});
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas) return;
  G.p.yaw -= e.movementX * 0.0022 * G.sens; G.p.pitch = clamp(G.p.pitch - e.movementY * 0.0022 * G.sens, -1.35, 1.35);
});
function lock() { if (G.phase === 'play' && !UI.modalOpen() && document.pointerLockElement !== canvas) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ } } }
function unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && G.phase === 'play' && !UI.modalOpen() && !UI.lobbyOpen()) openMenu();
});
function openMenu() {
  UI.pause({ volume: G.volume, sens: G.sens, cb: G.cb,
    onResume: () => lock(), onVolume: v => { G.volume = v; Sound.setVolume(v); save('volume', v); }, onSens: v => { G.sens = v; save('sens', v); },
    onCB: v => { G.cb = v; save('cb', v); }, onLeave: () => leaveRoom() });
}

/* ---------------- pressing things on the bomb ---------------- */
const ray = new THREE.Raycaster();
function aimed() {
  if (!G.bomb) return null; ray.setFromCamera(new THREE.Vector2(0, 0), camera); ray.far = 3.4;
  const targets = G.bomb.parts.map(p => p.mesh); if (G.book) targets.push(G.book);
  const hit = ray.intersectObjects(targets, false)[0]; if (!hit) return null;
  if (hit.object === G.book) return { book: true };
  return G.bomb.parts.find(p => p.mesh === hit.object) || null;
}
function press() {
  const a = aimed(); if (!a) return;
  if (a.book) { openManual(); return; }
  if (!can('touch')) { UI.toast('🙅 Only the Hands can touch the bomb. Tell them what to do!', 2.5); Sound.play('buzz', 0.3); return; }
  const b = G.bomb; if (!b.armed || b.done || G.net.now() < b.startAt) return;
  const act = a.name === 'wire' ? ['cut', a.i] : a.name === 'switch' ? ['flip', a.i] : a.name === 'submit' ? ['submit', 0] : a.name === 'key' ? ['press', a.i] : a.name === 'arrow' ? ['move', a.i] : a.name === 'lock' ? ['lock', 0] : ['press', a.i];
  Sound.play(act[0] === 'cut' ? 'snip' : act[0] === 'flip' ? 'switch' : 'click', 0.8);
  doAct(b.mods.indexOf(a.m), act[0], act[1], true);
}
function doAct(mi, action, v, mine) {
  const b = G.bomb, res = b.act(mi, action, v);
  if (mine) G.net.send('act', { n: b.nonce, q: ++G.seq, m: mi, a: action, v });
  else Sound.play(action === 'cut' ? 'snip' : action === 'flip' ? 'switch' : 'click', 0.5);
  if (res === 'solved') { Sound.play('ding', 0.8); if (!b.allSolved()) UI.toast('✅ Module solved!', 1.8); }
  if (res === 'wrong') { Sound.play('buzz', 0.8); UI.redFlash(); G.shake = Math.max(G.shake, 0.18); b.drawTimer(b.timeLeft(G.net.now())); UI.toast(`❌ Wrong! Mistakes: ${b.strikes} of ${b.mistakes + 1}`, 2.2); }
  if (b.strikes > b.mistakes) explode();
  else if (b.allSolved()) defused();
}
// moves from each player are numbered, so everyone applies them in the same order even if the internet shuffles them
function onAct(ev) {
  const d = ev.data || {}, from = ev.from, q2 = +d.q || 0;
  if (G.lastSeq[from] === undefined) G.lastSeq[from] = q2 - 1;
  if (q2 <= G.lastSeq[from]) return;
  (G.waiting[from] = G.waiting[from] || []).push(Object.assign({ at: performance.now() }, d));
  flushActs(from, false); setTimeout(() => flushActs(from, true), 2200);
}
function flushActs(from, force) {
  const list = (G.waiting[from] || []).sort((a, b) => a.q - b.q);
  while (list.length && (list[0].q === G.lastSeq[from] + 1 || (force && performance.now() - list[0].at > 2000))) { const d = list.shift(); G.lastSeq[from] = d.q; if (G.bomb && d.n === G.bomb.nonce) doAct(d.m, d.a, d.v, false); }
}
function openManual() {
  if (!can('manual')) { UI.toast('📖 Only the Brain can read the manual!', 2); return; }
  unlock(); UI.manual(manualPages(MANUAL)); Sound.play('whoosh', 0.3);
}

/* ---------------- defused / boom ---------------- */
function defused() {
  if (G.outcome) return; G.outcome = 'win'; G.bomb.done = true;
  Sound.play('win'); UI.banner('💣 DEFUSED! 🎉', 2.5); burst(G.bomb.group.getWorldPosition(new THREE.Vector3()), 'confetti');
}
function explode() {
  if (G.outcome) return; G.outcome = 'lose'; G.bomb.done = true;
  Sound.play('boom'); UI.boomFlash(); G.shake = 1.2; burst(G.bomb.group.getWorldPosition(new THREE.Vector3()), 'boom');
  G.bomb.drawTimer(0);
}
const PCOL = { confetti: ['#ff5a8a', '#ffd166', '#4ecdc4', '#a98bff', '#7bd389', '#ffffff'], boom: ['#ff7a1a', '#ffd166', '#ff3b30', '#555555', '#333333'] };
function burst(at, kind) {
  const geo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  for (let i = 0; i < (kind === 'boom' ? 90 : 70); i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: PCOL[kind][i % PCOL[kind].length], transparent: true }));
    m.position.copy(at); const s = kind === 'boom' ? 6 : 3.5;
    m.userData.v = new THREE.Vector3((Math.random() - 0.5) * s, Math.random() * s * 0.9 + 1, (Math.random() - 0.5) * s + (kind === 'confetti' ? 1.5 : 0));
    m.userData.life = 1.6 + Math.random(); if (kind === 'boom') m.scale.setScalar(1 + Math.random() * 3);
    scene.add(m); G.particles.push(m);
  }
}
function particles(dt) {
  G.particles = G.particles.filter(m => { m.userData.life -= dt; m.userData.v.y -= 7 * dt; m.position.addScaledVector(m.userData.v, dt); m.rotation.x += dt * 6; m.rotation.y += dt * 4; m.material.opacity = Math.min(1, m.userData.life); if (m.userData.life > 0) return true; scene.remove(m); m.material.dispose(); return false; });
}

/* ---------------- the room's shared game: the host decides what comes next ---------------- */
function bombSettings(kind, custom, world, bombInWorld, total, prevTime) {
  if (kind === 'campaign') { const c = CAMPAIGN[world]; return { world, bomb: bombInWorld, total, of: c.bombs, time: c.time, active: Math.min(5, c.first + bombInWorld - 1), mistakes: 2, hazards: true }; }
  if (kind === 'endless') return { world: custom ? custom.world || 0 : 0, bomb: total, total, of: 0, time: total === 1 ? 150 : Math.max(60, Math.round(prevTime * 0.95)), active: Math.min(5, 1 + total), mistakes: 2, hazards: true };
  const c = Object.assign({}, DEFAULT_CUSTOM, custom || {});
  return { world: +c.world || 0, bomb: total, total, of: +c.bombs || 0, time: +c.time, active: clamp(+c.modules + (c.more ? total - 1 : 0), 1, 5), mistakes: +c.mistakes, hazards: !!c.hazards };
}
function hostStart() {
  const n = G.net, me = n.players().find(p => p.me), kind = (me && me.mode) || 'campaign', custom = Object.assign({}, DEFAULT_CUSTOM, (me && me.cust) || {});
  const roles = {}; for (const p of n.players()) roles[p.id] = p.role || null;
  const st = Object.assign({ phase: 'play', n: (G.stateN || 0) + 1, seed: (Math.random() * 1e9) >>> 0, roles, kind, custom, startAt: n.now() + 4500 }, bombSettings(kind, custom, kind === 'campaign' ? 0 : +custom.world || 0, 1, 1, 150));
  n.setState(st);
  if (!n.offline) n.patchRoom(n.code, { started: true });
}
function hostNext() {
  const n = G.net, s = G.state; if (!s || s.phase !== 'play') return;
  if (G.outcome === 'lose') {
    let text = s.kind === 'campaign' ? `${WORLD_INFO[s.world].icon} You made it to ${WORLD_INFO[s.world].name}, bomb ${s.bomb}.` : `You defused ${s.total - 1} bomb${s.total - 1 === 1 ? '' : 's'}.`;
    n.setState({ phase: 'over', n: s.n + 1, result: 'lose', text, kind: s.kind, total: s.total }); return;
  }
  let next = null;
  if (s.kind === 'campaign') {
    if (s.bomb < s.of) next = bombSettings('campaign', null, s.world, s.bomb + 1, s.total + 1);
    else if (s.world < 2) next = bombSettings('campaign', null, s.world + 1, 1, s.total + 1);
    else { n.setState({ phase: 'over', n: s.n + 1, result: 'win', text: 'You saved Candy Town, Frosty Peaks AND the pirate ship! Best friends forever? 🏆', kind: s.kind, total: s.total }); return; }
  } else if (s.kind === 'endless') next = bombSettings('endless', s.custom, s.world, s.total + 1, s.total + 1, s.time);
  else { if (s.of > 0 && s.total >= s.of) { n.setState({ phase: 'over', n: s.n + 1, result: 'win', text: `All ${s.of} bombs defused! 🎉`, kind: s.kind, total: s.total }); return; } next = bombSettings('custom', s.custom, s.world, s.total + 1, s.total + 1); }
  n.setState(Object.assign({}, s, next, { n: s.n + 1, startAt: n.now() + (next.world !== s.world ? 6000 : 4500) }));
}
function hostTick() {
  const n = G.net; if (!n || !n.isHost() || !G.state || G.state.phase !== 'play' || !G.outcome || G.hostDid === G.state.n) return;
  G.hostDid = G.state.n; setTimeout(hostNext, G.outcome === 'win' ? 2600 : 2200);
}
function applyState(s) {
  if (!s || s.n === G.stateN) return;
  G.stateN = s.n; G.state = s;
  if (s.phase === 'play') startBomb(s);
  else if (s.phase === 'over') showOver(s);
  else if (s.phase === 'lobby') { G.phase = 'room'; G.outcome = null; UI.closeModal(); G.net.setMe({ ready: false }); applyRole(); showRoom(); }
}
function startBomb(s) {
  UI.closeLobby(); UI.closeModal();
  G.role = G.practice ? G.role : (s.roles && s.roles[G.net.id]) || null;
  const fresh = s.total === 1 || G.worldIndex !== s.world;
  if (G.worldIndex !== s.world) loadWorld(s.world); else if (fresh) spawn();
  G.outcome = null; G.phase = 'play';
  G.bomb.arm({ seed: s.seed, nonce: s.n, time: s.time, active: s.active, mistakes: s.mistakes, startAt: s.startAt, manual: MANUAL });
  // the same surprises for everyone, at the same moments
  G.hazards = [];
  if (s.hazards !== false) { const R = rng(hash(s.seed, s.n, 'hazards')); let t = 16 + R() * 6; while (t < s.time - 5) { G.hazards.push({ at: s.startAt + t * 1000, h: G.world.hazards[Math.floor(R() * G.world.hazards.length)] }); t += 13 + R() * 11; } }
  applyRole();
  if (fresh && G.role) UI.toast(`${ROLES[G.role].icon} You are the ${G.role}: ${ROLES[G.role].desc}`, 6, true);
  if (G.worldIndex === s.world && s.bomb === 1 && s.total > 1) UI.banner(`${WORLD_INFO[s.world].icon} Welcome to ${WORLD_INFO[s.world].name}!`, 3);
}
function showOver(s) {
  G.phase = 'over'; applyRole(); unlock();
  let text = s.text || '';
  if (s.kind === 'endless') { const got = (s.total || 1) - 1, best = Math.max(load('best', 0), got); save('best', best); text += ` Best: ${best}.`; }
  const host = G.net.isHost();
  UI.result({ win: s.result === 'win', text, buttons: host ? [['↺ Play again', () => G.net.setState({ phase: 'lobby', n: s.n + 1 }), 'go'], ['🚪 Leave', () => leaveRoom()]] : [['⏳ Waiting for the host…', () => {}], ['🚪 Leave', () => leaveRoom()]] });
  Sound.play(s.result === 'win' ? 'win' : 'lose', 0.8);
}

/* ---------------- the lobby ---------------- */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function showHome() {
  G.phase = 'menu';
  UI.lobby(card => {
    UI.title(card, 'Three friends. One bomb. Nobody has all the information.');
    const name = el('input', 'txt'); name.placeholder = 'Your name'; name.maxLength = 16; name.value = G.name;
    const code = el('input', 'txt code'); code.placeholder = 'CODE'; code.maxLength = 4;
    const need = () => { const v = name.value.trim(); if (!v) { name.focus(); name.style.borderColor = '#e8323c'; return false; } G.name = v; save('name', v); return true; };
    code.addEventListener('keydown', e => { if (e.key === 'Enter' && need()) joinRoom(code.value); });
    card.append(el('div', 'row', el('b', '', 'Your name'), name),
      el('div', 'row', button('✨ New public room', () => need() && createRoom(true), 'go'), button('🔒 New private room', () => need() && createRoom(false)), el('span', '', 'or join:'), code, button('Join', () => need() && joinRoom(code.value), 'blue')),
      el('div', 'row', button('🧪 Practise alone', () => need() && practise(), 'small')),
      el('h3', '', 'Public rooms'));
    const list = el('div', 'rooms', el('small', '', 'Looking for rooms…')); card.append(list);
    const refresh = async () => {
      if (G.phase !== 'menu') return;
      const rooms = await G.lobbyNet.listRooms(), t = G.lobbyNet.now(), open = Object.entries(rooms).filter(([, r]) => r && r.pub && !r.started && t - (r.t || 0) < 15000 && (r.n || 0) < MAX_PLAYERS);
      list.innerHTML = ''; if (!open.length) list.append(el('small', '', 'No public rooms right now. Make one!'));
      for (const [cd, r] of open) list.append(el('div', 'r', el('b', '', r.name || 'Room'), el('small', '', `${r.n || 1}/${MAX_PLAYERS} players`), button('Join', () => need() && joinRoom(cd), 'small blue')));
    };
    refresh(); clearInterval(G.homeT); G.homeT = setInterval(refresh, 2500);
  });
}
function createRoom(pub) { let code = ''; for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; enterRoom(code, pub, true); }
async function joinRoom(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { UI.toast('Room codes have 4 letters', 2, true); return; }
  const info = await G.lobbyNet.roomInfo(code);
  if (!info) { UI.toast('No room called ' + code, 2.5, true); return; }
  if (info.started) { UI.toast('That game has already started', 2.5, true); return; }
  if ((info.n || 0) >= MAX_PLAYERS) { UI.toast('That room is full', 2.5, true); return; }
  enterRoom(code, !!info.pub, false);
}
function enterRoom(code, pub, host) {
  clearInterval(G.homeT);
  G.practice = false; G.net = new Net(DB); G.net.offset = G.lobbyNet.offset;
  G.net.on('event', onEvent); G.voice = new Voice(G.net);
  G.net.join(code, { name: G.name, c: G.color, ready: false, role: null, mode: 'campaign', cust: DEFAULT_CUSTOM });
  if (host) { G.net.setState({ phase: 'lobby', n: 0 }); G.net.publishRoom(code, { name: G.name + '\'s room', pub, n: 1, started: false, t: G.net.now() }); }
  G.pub = pub; G.stateN = -1; G.state = null; G.phase = 'room';
  showRoom();
  clearInterval(G.beatT); G.beatT = setInterval(() => { const n = G.net; if (n && n.code && !n.offline && n.isHost()) n.patchRoom(n.code, { n: n.players().length, t: n.now(), started: G.phase !== 'room' }); }, 2000);
}
function practise() {
  clearInterval(G.homeT);
  G.practice = true; G.net = new Net(''); G.net.on('event', onEvent); G.voice = null;
  G.net.join('SOLO', { name: G.name, c: G.color, ready: true, role: null, mode: 'campaign', cust: DEFAULT_CUSTOM });
  G.stateN = -1; G.state = null; G.phase = 'room'; G.role = null; showRoom();
}
function leaveRoom() {
  unlock(); UI.closeModal(); clearInterval(G.beatT); clearInterval(G.roomT);
  if (G.voice) G.voice.shutdown(); G.voice = null;
  if (G.net) G.net.leave(); G.net = null;
  for (const id of [...G.avatars.keys()]) dropAvatar(id);
  G.role = null; G.state = null; G.stateN = -1; G.outcome = null; G.phase = 'menu';
  if (G.bomb) G.bomb.armed = false; applyRole(); loadWorld(0); showHome();
}
function showRoom() {
  const draw = () => {
    if (G.phase !== 'room' || !G.net) return;
    const n = G.net, pl = n.players(), me = pl.find(p => p.me) || {}, host = n.isHost(), hostP = pl[0] || me;
    UI.lobby(card => {
      UI.title(card, G.practice ? 'Practice: try any role, or play with every sense' : (G.pub ? 'Public room · share the code with friends' : 'Private room · share the code with friends'));
      if (!G.practice) card.append(el('p', 'bigcode', n.code));
      const list = el('div', 'players');
      for (const p of pl) { const d = el('span', 'dot'); d.style.background = p.c || '#fff'; const r = ROLES[p.role]; list.append(el('div', 'p', d, el('b', '', (p.me ? '⭐ ' : '') + (p.name || 'Player') + (p === pl[0] && !G.practice ? ' (host)' : '')), r ? el('span', 'chip', r.icon + ' ' + r.name) : null, G.practice ? null : el('span', 'chip', p.ready ? '✅ Ready' : '⏳ Not ready'))); }
      if (!G.practice) for (let i = pl.length; i < MAX_PLAYERS; i++) list.append(el('div', 'p', el('b', '', '…waiting for a friend')));
      card.append(list);
      const taken = new Set(pl.filter(p => !p.me && p.role).map(p => p.role));
      card.append(el('h3', '', G.practice ? 'Try a role (optional)' : 'Pick your role'));
      const rs = el('div', 'roles');
      for (const r of Object.values(ROLES)) { const b = el('button', 'role' + (me.role === r.name ? ' on' : '') + (taken.has(r.name) ? ' taken' : ''), el('div', 'i', r.icon), el('b', '', 'The ' + r.name), el('small', '', r.desc)); b.addEventListener('click', () => { const pickR = me.role === r.name && G.practice ? null : r.name; n.setMe({ role: pickR, ready: G.practice }); if (G.practice) G.role = pickR; Sound.play('pop', 0.5); draw(); }); rs.append(b); }
      card.append(rs);
      // the host picks the mode; everyone sees it
      const mode = (host ? me.mode : hostP.mode) || 'campaign', cust = Object.assign({}, DEFAULT_CUSTOM, (host ? me.cust : hostP.cust) || {});
      card.append(el('h3', '', host ? 'Pick a mode' : 'Mode (the host picks)'));
      const ms = el('div', 'modes');
      for (const m of MODES) { const b = el('button', 'mode' + (mode === m.key ? ' on' : ''), el('i', '', m.icon), el('b', '', m.name), el('small', '', m.desc)); if (host) b.addEventListener('click', () => { n.setMe({ mode: m.key }); Sound.play('pop', 0.4); draw(); }); else b.disabled = true; ms.append(b); }
      card.append(ms);
      if (mode === 'custom') card.append(customBox(cust, host, v => { n.setMe({ cust: v }); draw(); }));
      const why = startProblem(pl);
      const row = el('div', 'row', button('← Leave', () => leaveRoom(), 'small'));
      if (!G.practice) row.append(button(me.ready ? '✋ Not ready' : '✅ I\'m ready', () => { const cur = n.players().find(p => p.me) || {}; if (!cur.ready && !cur.role) { UI.toast('Pick a role first!', 2, true); return; } n.setMe({ ready: !cur.ready }); Sound.play('pop', 0.4); draw(); }, me.ready ? '' : 'go'));
      if (host) { const go = button('💣 Start!', () => hostStart(), 'pink'); go.disabled = !!why; row.append(go); }
      card.append(row, el('div', 'note', why || (host ? 'Everyone is ready. Press Start!' : 'Waiting for the host to start…')));
    });
  };
  G.redrawRoom = draw; G.roomSig = ''; draw();
  clearInterval(G.roomT); G.roomT = setInterval(() => { if (G.phase !== 'room' || !G.net) return; const sig = JSON.stringify(G.net.players().map(p => [p.id, p.name, p.role, p.ready, p.mode, p.cust])); if (sig !== G.roomSig) { G.roomSig = sig; draw(); } }, 400);
}
function startProblem(pl) {
  if (G.practice) return '';
  if (pl.length < MIN_PLAYERS) return `Waiting for ${MIN_PLAYERS - pl.length} more friend${MIN_PLAYERS - pl.length > 1 ? 's' : ''}…`;
  if (pl.length > MAX_PLAYERS) return 'Too many players';
  if (pl.some(p => !p.role)) return 'Everyone needs a role';
  if (new Set(pl.map(p => p.role)).size < pl.length) return 'Two players picked the same role';
  if (pl.some(p => !p.ready)) return 'Waiting for everyone to be ready';
  return '';
}
function customBox(v, host, set) {
  const box = el('div', 'custom');
  const sel = (label, key, opts) => { const s = el('select'); for (const [val, t] of opts) { const o = el('option', '', t); o.value = String(val); s.append(o); } s.value = String(v[key]); s.disabled = !host; s.addEventListener('change', () => { const nv = Object.assign({}, v); nv[key] = s.value === 'true' ? true : s.value === 'false' ? false : +s.value; set(nv); }); return el('label', '', el('span', '', label), s); };
  box.append(sel('⏱️ Timer', 'time', [[60, '1:00'], [90, '1:30'], [120, '2:00'], [150, '2:30'], [180, '3:00'], [240, '4:00'], [300, '5:00']]),
    sel('❌ Mistakes allowed', 'mistakes', [[0, '0 (one slip!)'], [1, '1'], [2, '2'], [3, '3'], [5, '5']]),
    sel('🧩 Modules on the first bomb', 'modules', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]),
    sel('➕ Bombs get bigger', 'more', [[true, 'Yes'], [false, 'No']]),
    sel('💣 Bombs to win', 'bombs', [[1, '1'], [3, '3'], [5, '5'], [10, '10'], [0, '∞ Endless']]),
    sel('🌪️ Chaos hazards', 'hazards', [[true, 'On'], [false, 'Off']]),
    sel('🗺️ World', 'world', WORLD_INFO.map((w, i) => [i, w.icon + ' ' + w.name])));
  return box;
}

/* ---------------- messages from other players ---------------- */
function onEvent(ev) {
  if (ev.type === 'act') onAct(ev);
  else if (ev.type === 'slap' && ev.data && ev.data.to === G.net.id) gotSlapped(ev.data);
  else if (ev.type === 'slap') Sound.play('punch', 0.4);
}
function slap() {
  const me = G.p, dir = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)); let best = null, bd = 2.4;
  for (const [id, av] of G.avatars) { const d = new THREE.Vector3(av.mesh.position.x - me.x, 0, av.mesh.position.z - me.z), dist = d.length(); if (dist < bd && (dist < 0.8 || d.normalize().dot(dir) > 0.5)) { bd = dist; best = id; } }
  if (!best) return;
  G.net.send('slap', { to: best, name: G.name, dx: +dir.x.toFixed(2), dz: +dir.z.toFixed(2) }); Sound.play('punch', 0.8);
}
function gotSlapped(d) { Sound.play('punch', 1); G.shake = Math.max(G.shake, 0.4); G.p.vx += (+d.dx || 0) * 4; G.p.vz += (+d.dz || 0) * 4; G.p.vy = 3; UI.redFlash(); UI.toast(`👋 ${d.name || 'Someone'} slapped you!`, 2.5, true); }

/* ---------------- other players' blobs ---------------- */
function dropAvatar(id) { const a = G.avatars.get(id); if (!a) return; G.world.group.remove(a.mesh); scene.remove(a.mesh); UI.dropTag(id); const b = G.beams.get(id); if (b) { scene.remove(b); G.beams.delete(id); } G.avatars.delete(id); }
function avatars(dt) {
  const n = G.net; if (!n || !n.code) return;
  const pl = n.players(), seen = new Set();
  for (const p of pl) {
    if (p.me || p.x === undefined) continue; seen.add(p.id);
    let a = G.avatars.get(p.id);
    if (!a) { a = { mesh: makeBlob(p.c || '#ffd166'), x: p.x, z: p.z, yaw: p.yaw || 0, emoteAt: 0 }; scene.add(a.mesh); G.avatars.set(p.id, a); if (G.known.size && !G.known.has(p.id)) UI.toast(`👋 ${p.name || 'A friend'} joined`, 2.5, true); }
    const k = 1 - Math.exp(-12 * dt), ox = a.x, oz = a.z;
    a.x += (p.x - a.x) * k; a.z += (p.z - a.z) * k; a.yaw += (((p.yaw || 0) - a.yaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) * k;
    a.mesh.position.set(a.x, (p.y || 0), a.z); a.mesh.rotation.y = a.yaw + Math.PI;
    const moving = Math.hypot(a.x - ox, a.z - oz) / Math.max(dt, 1e-4) > 0.4, emote = p.emoteAt && n.now() - p.emoteAt < 3000 ? p.emote : '';
    animateBlob(a.mesh, dt, { moving, talk: G.voice ? G.voice.levelOf(p.id) : 0, emote, pointing: !!p.pt, pointPitch: p.pitch || 0, pitch: p.pitch || 0 });
    // name tag and emote bubble above the head
    const t = UI.tag(p.id), v = new THREE.Vector3(a.x, 1.55, a.z).project(camera), on = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 && G.phase !== 'menu';
    t.name.style.display = on ? '' : 'none'; t.name.textContent = p.name || 'Player'; t.name.classList.toggle('talk', G.voice ? G.voice.levelOf(p.id) > 0.02 : false);
    t.name.style.left = ((v.x + 1) / 2 * window.innerWidth) + 'px'; t.name.style.top = ((1 - v.y) / 2 * window.innerHeight) + 'px';
    if (p.emoteAt && p.emoteAt !== a.emoteAt) { a.emoteAt = p.emoteAt; const e = { wave: '👋', cheer: '🎉', dance: '💃', scared: '😱', yes: '👍', no: '👎', what: '❓', laugh: '😂' }[p.emote]; if (e) UI.emote(p.id, e); }
    if (t.emo) { if (performance.now() > t.emoUntil) { t.emo.remove(); t.emo = null; } else { t.emo.style.left = t.name.style.left; t.emo.style.top = ((1 - v.y) / 2 * window.innerHeight - 22) + 'px'; t.emo.style.display = on ? '' : 'none'; } }
    beam(p.id, p.pt ? new THREE.Vector3(a.x, 1.1, a.z) : null, p.pt, p.c);
  }
  for (const id of [...G.avatars.keys()]) if (!seen.has(id)) { const p = (n.tree.players || {})[id]; if (G.phase === 'play') UI.toast(`🚪 ${(p && p.name) || 'A friend'} left`, 3, true); dropAvatar(id); }
  G.known = seen;
}
// pointing: a beam from the head to whatever someone points at
function beam(id, from, to, color) {
  let b = G.beams.get(id);
  if (!to) { if (b) { scene.remove(b); G.beams.delete(id); } return; }
  if (!b) {
    b = new THREE.Group(); const c = new THREE.Color(color || '#ffd166');
    b.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: c, toneMapped: false, depthTest: false })));
    b.add(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.7 })));
    b.children[0].renderOrder = 10; scene.add(b); G.beams.set(id, b);
  }
  const dot = b.children[0], line = b.children[1], tv = new THREE.Vector3().fromArray(to);
  dot.position.copy(tv); dot.scale.setScalar(1 + Math.sin(performance.now() / 120) * 0.25);
  line.visible = !!from;
  if (from) { const d = tv.clone().sub(from), len = d.length(); line.position.copy(from).addScaledVector(d, 0.5); line.scale.set(1, len, 1); line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); }
}

/* ---------------- walking around ---------------- */
function move(dt) {
  const p = G.p, w = G.world, busy = UI.modalOpen() || UI.lobbyOpen() || G.phase !== 'play' || !document.pointerLockElement;
  let fx = 0, fz = 0;
  if (!busy) { if (G.keys.has('w') || G.keys.has('arrowup')) fz -= 1; if (G.keys.has('s') || G.keys.has('arrowdown')) fz += 1; if (G.keys.has('a') || G.keys.has('arrowleft')) fx -= 1; if (G.keys.has('d') || G.keys.has('arrowright')) fx += 1; }
  const len = Math.hypot(fx, fz) || 1, sp = (G.keys.has('shift') ? 4.3 : 2.9) / len, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  let dx = (fx * c + fz * s) * sp * dt + p.vx * dt, dz = (-fx * s + fz * c) * sp * dt + p.vz * dt;
  p.vx *= Math.exp(-5 * dt); p.vz *= Math.exp(-5 * dt);
  p.x += dx; p.z += dz;
  if (!busy && G.keys.has('space') && p.y <= 0.001) p.vy = 3.6;
  p.vy -= 11 * dt; p.y = Math.max(0, p.y + p.vy * dt); if (p.y === 0) p.vy = Math.max(0, p.vy);
  const r = 0.28;
  for (const b of w.colliders) {
    const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ), ex = p.x - cx, ez = p.z - cz, d = Math.hypot(ex, ez);
    if (d < r) { if (d > 1e-5) { p.x = cx + ex / d * r; p.z = cz + ez / d * r; } else { const l = p.x - b.minX, rr = b.maxX - p.x, t = p.z - b.minZ, bt = b.maxZ - p.z, m = Math.min(l, rr, t, bt); if (m === l) p.x = b.minX - r; else if (m === rr) p.x = b.maxX + r; else if (m === t) p.z = b.minZ - r; else p.z = b.maxZ + r; } }
  }
  p.x = clamp(p.x, w.bounds.minX, w.bounds.maxX); p.z = clamp(p.z, w.bounds.minZ, w.bounds.maxZ);
  // the camera: eyes, a little bob, the vehicle rocking and any shaking
  const t = performance.now() / 1000, walking = !busy && (fx || fz);
  G.shake = Math.max(0, G.shake - dt * 1.4);
  const sh = G.shake * G.shake * 0.25;
  camera.position.set(p.x + (Math.random() - 0.5) * sh, EYE + p.y + (walking ? Math.abs(Math.sin(t * 9)) * 0.04 : 0) + (Math.random() - 0.5) * sh, p.z + (Math.random() - 0.5) * sh);
  camera.rotation.set(p.pitch + (Math.random() - 0.5) * sh * 0.3, p.yaw, (w.roll ? Math.sin(t * w.rollSpeed) * w.roll * Math.PI / 180 : 0) + (Math.random() - 0.5) * sh * 0.3);
}

/* ---------------- every frame ---------------- */
function tick(dt) {
  const n = G.net, now = n ? n.now() : Date.now();
  if (n) { n.pump(); if (n.state) applyState(n.state); hostTick(); }
  const rs = G.phase + '|' + G.role + '|' + (G.bomb && G.bomb.nonce);
  if (rs !== G.roleSig) { G.roleSig = rs; applyRole(); }
  G.world.update(dt);
  move(dt);
  // bumps on the road
  if (G.phase === 'play' && G.world.bumps) { G.bumpT += dt; if (G.bumpT > G.nextBump) { G.bumpT = 0; G.nextBump = G.world.bumpEvery * (0.5 + Math.random()); G.shake = Math.max(G.shake, G.world.bumps * (0.6 + Math.random() * 0.8)); } }
  // the bomb
  if (G.bomb && G.phase === 'play') {
    const b = G.bomb;
    if (b.armed && !b.done) {
      const wait = (b.startAt - now) / 1000;
      if (wait > 0) { const s = Math.ceil(wait); UI.countdown(s > 3 ? 'Get ready…' : String(s)); if (s <= 3 && s !== G.lastCount) { G.lastCount = s; Sound.play('beep', 0.6); } G.goUntil = performance.now() + 700; }
      else if (performance.now() < G.goUntil) { if (G.lastCount !== 0) { G.lastCount = 0; Sound.play('ding', 0.6); } UI.countdown('GO!'); }
      else UI.countdown(null);
    } else UI.countdown(null);
    const ev = b.update(now, dt);
    if (ev === 'tick') Sound.play('tick', 0.5); else if (ev === 'fast') Sound.play('beep', 0.4); else if (ev === 'boom') explode();
    // hazards
    for (const hz of G.hazards) if (!hz.done && now >= hz.at && !b.done) { hz.done = true; hazard(hz.h); }
  } else UI.countdown(null);
  // pointing (hold X)
  G.pt = null;
  if (G.phase === 'play' && G.keys.has('x') && !UI.modalOpen()) { ray.setFromCamera(new THREE.Vector2(0, 0), camera); ray.far = 40; const hit = ray.intersectObjects(G.world.group.children, true).find(h => h.object.type === 'Mesh' && h.distance > 0.2 && !(h.object.geometry && h.object.geometry.type === 'SphereGeometry' && h.object.geometry.parameters.radius >= 400)); if (hit) G.pt = [+hit.point.x.toFixed(2), +hit.point.y.toFixed(2), +hit.point.z.toFixed(2)]; }
  beam('me', null, G.pt, G.color);
  avatars(dt);
  // talking (hold V): only roles that can talk, and not while it's too loud
  const talk = !!(G.voice && G.phase === 'play' && can('talk') && G.keys.has('v') && now > G.noiseUntil && !UI.modalOpen());
  if (G.voice) { G.voice.tick(talk); UI.talking(talk && G.voice.level > 0.02); }
  Sound.muteVoices(now < G.noiseUntil);
  // tell the room where I am
  if (n && n.code) n.setMe({ x: +G.p.x.toFixed(2), z: +G.p.z.toFixed(2), y: +G.p.y.toFixed(2), yaw: +G.p.yaw.toFixed(2), pitch: +G.p.pitch.toFixed(2), pt: G.pt, emote: G.emote, emoteAt: G.emoteAt, c: G.color, name: G.name });
  particles(dt);
  // HUD
  const playing = G.phase === 'play' && !UI.lobbyOpen();
  UI.showCross(playing && !UI.modalOpen());
  if (playing) {
    const s = G.state || {}, wi = WORLD_INFO[G.worldIndex];
    UI.hud({ world: `${wi.icon} ${wi.name}`, bomb: s.kind === 'campaign' ? `💣 Bomb ${s.bomb} of ${s.of}` : s.of ? `💣 Bomb ${s.total} of ${s.of}` : `💣 Bomb ${s.total}`, code: G.practice ? '' : n && n.code, role: G.role ? ROLES[G.role] : null, mic: G.voice ? (!can('talk') ? 'muted' : G.voice.micError ? 'none' : 'ok') : '' });
    const a = document.pointerLockElement ? aimed() : null;
    UI.hand(a ? (a.book ? (can('manual') ? '📖' : '🚫') : can('touch') ? '✋' : '🚫') : '');
    UI.hint(!document.pointerLockElement && !UI.modalOpen() ? '🖱️ Click to play' : '');
  } else { UI.hud({}); UI.hint(''); }
  canvas.style.filter = G.cb && !(G.role === 'Hands' && G.phase === 'play') ? `url(#cb-${G.cb})` : '';
}
function hazard(h) {
  UI.banner(h.msg, 2.2);
  if (h.sound) Sound.play(h.sound, 0.9);
  if (h.shake) G.shake = Math.max(G.shake, h.shake);
  if (h.fx) UI.fx(h.fx, h.secs || 3);
  if (h.noise) { G.noiseUntil = G.net.now() + h.noise * 1000; UI.noise(h.noise); Sound.play('static', 0.5); }
}
let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t;
  try { tick(dt); } catch (e) { console.error(e); }
  vision.render(scene, camera, G.role === 'Hands' && G.phase === 'play' ? 'outline' : 'normal');
  requestAnimationFrame(frame);
}
G.lobbyNet = new Net(DB);
showHome();
requestAnimationFrame(frame);
// for tests: make a move as if this player pressed it
window.FFtest = { act: (mi, a, v) => doAct(mi, a, v, true), state: () => G };
