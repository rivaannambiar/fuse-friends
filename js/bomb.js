// Fuse Friends — the bomb: a timer, a mistake limit and up to five puzzle modules.
// The rules come from a "manual version" number, so every bomb follows the same manual,
// and each bomb's puzzles come from a shared seed, so every player sees the same bomb.
import * as THREE from 'three';
import { rng, hash, pick, shuffle, clamp } from './util.js';

export const COLORS = { red: '#e8323c', blue: '#2f6fe8', yellow: '#ffd23f', green: '#2fbf4a', white: '#f2f2f2', black: '#1e1e22' };
export const LEDS = ['red', 'blue', 'yellow', 'green'];
export const SYMS = [['circle', '●'], ['triangle', '▲'], ['square', '■'], ['star', '★'], ['heart', '♥'], ['cross', '✚'], ['moon', '☾'], ['diamond', '◆']];
export const BRAILLE = { 1: [1], 2: [1, 2], 3: [1, 4], 4: [1, 4, 5], 5: [1, 5], 6: [1, 2, 4], 7: [1, 2, 4, 5], 8: [1, 2, 5], 9: [2, 4] };
export const MODULE_NAMES = { WiresModule: 'Wires', SwitchesModule: 'Switches', KeypadModule: 'Keypad', SliderModule: 'Slider', BrailleModule: 'Braille' };

const cache = new Map();
/** the manual's rules: the same for everyone, for a given manual version */
export function rules(ver) {
  ver = +ver || 7; if (cache.has(ver)) return cache.get(ver);
  const R = rng(hash('fuse-manual', ver)), wc = Object.keys(COLORS);
  const r = { wires: { 3: {}, 4: {}, 5: {} }, switches: [], keypad: shuffle(R, SYMS.map(s => s[0])), slider: {}, braille: {} };
  for (const led of LEDS) { r.wires[3][led] = pick(R, wc); r.wires[4][led] = 1 + Math.floor(R() * 4); r.wires[5][led] = 1 + Math.floor(R() * 5); }
  const seen = new Set(); while (r.switches.length < 5) { const p = [0, 1, 2, 3].map(() => (R() < 0.5 ? 1 : 0)), k = p.join(''); if (seen.has(k) || k === '0000') continue; seen.add(k); r.switches.push(p); }
  for (const c of LEDS) r.slider[c] = [0, 1, 2].map(() => 1 + Math.floor(R() * 5));
  for (let d = 1; d <= 9; d++) { r.braille[d] = {}; for (const c of LEDS) r.braille[d][c] = 1 + Math.floor(R() * 4); }
  cache.set(ver, r); return r;
}

const M = (color, o) => new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.5, metalness: 0.1 }, o || {}));
const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
const SLOTS = [[-0.45, 0.08], [0.45, 0.08], [0, 0.08], [-0.225, -0.3], [0.225, -0.3]];
const W = 0.36, H = 0.36;

export class Bomb {
  constructor(world) {
    const look = world.bomb;
    this.look = look; this.group = new THREE.Group(); this.group.position.set(...look.pos);
    this.parts = []; this.mods = []; this.strikes = 0; this.mistakes = 2; this.time = 150; this.startAt = 0; this.armed = false; this.done = false; this.nonce = 0;
    const g = this.group;
    add(g, new THREE.BoxGeometry(1.5, 1.04, 0.3), M(look.caseColor, { clearcoat: 0.7, roughness: 0.35 }), 0, 0, 0);
    const stripe = document.createElement('canvas'); stripe.width = 256; stripe.height = 32; const sg = stripe.getContext('2d'); sg.fillStyle = look.trim; sg.fillRect(0, 0, 256, 32); sg.fillStyle = '#1e1e22'; for (let i = -32; i < 288; i += 32) { sg.beginPath(); sg.moveTo(i, 0); sg.lineTo(i + 16, 0); sg.lineTo(i, 32); sg.lineTo(i - 16, 32); sg.fill(); }
    const st = new THREE.CanvasTexture(stripe); st.colorSpace = THREE.SRGBColorSpace;
    add(g, new THREE.BoxGeometry(1.5, 0.1, 0.01), new THREE.MeshStandardMaterial({ map: st }), 0, -0.47, 0.153);
    for (const x of [-0.62, 0.62]) { const h = add(g, new THREE.TorusGeometry(0.1, 0.025, 10, 24), M(look.trim, { clearcoat: 1 }), x, 0.56, 0); h.rotation.x = Math.PI / 2; }
    const fuse = add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), M('#3b2a1a'), 0.55, 0.62, 0); fuse.rotation.z = 0.5;
    this.spark = add(g, new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffb020', toneMapped: false }), 0.61, 0.73, 0);
    // the timer display
    add(g, new THREE.BoxGeometry(0.38, 0.17, 0.04), M('#111111'), 0, 0.38, 0.16);
    this.cv = document.createElement('canvas'); this.cv.width = 256; this.cv.height = 128;
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.155), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })); scr.position.set(0, 0.38, 0.181); g.add(scr); this.screen = scr;
    // five module slots
    look.order.forEach((type, i) => {
      const [x, y] = SLOTS[i];
      add(g, new THREE.BoxGeometry(W, H, 0.05), M(look.plates[i % look.plates.length], { clearcoat: 0.6, roughness: 0.4 }), x, y, 0.175);
      const face = new THREE.Group(); face.position.set(x, y, 0.2005); g.add(face);
      add(face, new THREE.BoxGeometry(W * 0.94, H * 0.94, 0.006), M('#2b2e33', { metalness: 0.5, roughness: 0.6 }), 0, 0, 0.003);
      const status = add(face, new THREE.SphereGeometry(0.016, 14, 10), M('#3a3a3a', { emissive: '#000000', emissiveIntensity: 1.5 }), -W * 0.4, H * 0.4, 0.012);
      const parts = new THREE.Group(); face.add(parts);
      this.mods.push({ i, type, face, status, parts, solved: false, off: false, st: {} });
    });
    this.drawTimer(this.time);
  }
  /** start a bomb: n modules switched on, puzzles from the seed, ticking from startAt (shared clock) */
  arm(o) {
    this.nonce = o.nonce; this.time = o.time; this.mistakes = o.mistakes; this.startAt = o.startAt; this.manual = o.manual || 7;
    this.strikes = 0; this.armed = true; this.done = false; this.lastSec = -1; this.outcome = null;
    const r = rules(this.manual);
    this.mods.forEach((m, i) => {
      this.clear(m); m.R = rng(hash(o.seed, o.nonce, m.type, i));
      if (i < o.active) { m.off = false; m.solved = false; GEN[m.type](this, m, m.R, r); }
      else { m.off = true; m.solved = true; m.status.material.color.set('#555555');
        add(m.parts, new THREE.BoxGeometry(W * 0.9, H * 0.9, 0.03), M(['#ffd166', '#4ecdc4', '#a98bff', '#ff8fb8'][i % 4], { clearcoat: 0.8, roughness: 0.3 }), 0, 0, 0.02);
        const bolt = add(m.parts, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16), M('#ffffff', { metalness: 0.6 }), 0, 0, 0.045); bolt.rotation.x = Math.PI / 2; }
    });
    this.drawTimer(this.time);
  }
  clear(m) { this.parts = this.parts.filter(p => p.m !== m); m.parts.traverse(n => { if (n.geometry) n.geometry.dispose(); }); m.parts.clear(); m.st = {}; m.status.material.color.set('#3a3a3a'); m.status.material.emissive.set('#000000'); }
  part(m, mesh, name, i, hit) {
    m.parts.add(mesh); let h = mesh;
    if (hit) { h = new THREE.Mesh(new THREE.BoxGeometry(...hit), new THREE.MeshBasicMaterial()); h.visible = false; h.position.copy(mesh.position); m.parts.add(h); }
    this.parts.push({ mesh: h, m, name, i }); return mesh;
  }
  timeLeft(now) { return this.armed ? Math.max(0, this.time - Math.max(0, now - this.startAt) / 1000) : this.time; }
  /** a move on a module: returns 'solved', 'wrong' or nothing */
  act(mi, a, v) {
    const m = this.mods[mi]; if (!m || !this.armed || this.done || m.solved) return null;
    const res = ACT[m.type](this, m, a, v, rules(this.manual));
    if (res === 'solved') { m.solved = true; m.status.material.color.set('#2fdc5a'); m.status.material.emissive.set('#2fdc5a'); m.status.material.emissiveIntensity = 2; }
    if (res === 'wrong') { this.strikes++; m.status.material.emissive.set('#ff2020'); setTimeout(() => { if (!m.solved) m.status.material.emissive.set('#000000'); }, 700); }
    return res;
  }
  allSolved() { return this.mods.every(m => m.solved); }
  showDots(on) { for (const m of this.mods) if (m.st.dots) m.st.dots.visible = on; }
  drawTimer(secs) {
    const g = this.cv.getContext('2d');
    g.fillStyle = '#0b0606'; g.fillRect(0, 0, 256, 128);
    const s = Math.ceil(secs), txt = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    g.font = 'bold 76px "JetBrains Mono", Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#2a0c0c'; g.fillText('88:88', 128, 52);
    g.fillStyle = secs <= 10 ? '#ff2d2d' : '#ff5a4a'; g.shadowColor = '#ff2d2d'; g.shadowBlur = 14; g.fillText(txt, 128, 52); g.shadowBlur = 0;
    g.font = 'bold 26px Nunito, sans-serif'; let marks = ''; for (let i = 0; i < Math.max(this.mistakes, this.strikes); i++) marks += i < this.strikes ? '✕ ' : '○ ';
    g.fillStyle = '#ff8a7a'; g.fillText(marks.trim() || ' ', 128, 108);
    this.tex.needsUpdate = true;
  }
  /** call every frame; returns 'tick' on each new second and 'boom' when time runs out */
  update(now, dt) {
    this.spark.scale.setScalar(0.8 + Math.random() * 0.6);
    if (!this.armed || this.done) return null;
    if (now < this.startAt) { this.drawTimer(this.time); return null; }
    const left = this.timeLeft(now), sec = Math.ceil(left);
    if (sec !== this.lastSec) { this.lastSec = sec; this.drawTimer(left); if (left <= 0) return 'boom'; return sec <= 10 ? 'fast' : 'tick'; }
    return null;
  }
  dispose() { this.group.traverse(n => { if (n.geometry) n.geometry.dispose(); }); }
}

/* ---------------- the five modules: how each is made, and what each move does ---------------- */
const GEN = {}, ACT = {};
// WIRES: count the wires from the top; the light's colour says which one to cut
GEN.WiresModule = (b, m, R, r) => {
  const n = 3 + Math.floor(R() * 3), led = pick(R, LEDS), wc = Object.keys(COLORS), cols = [];
  for (let i = 0; i < n; i++) cols.push(pick(R, wc));
  let ans;
  if (n === 3) { const want = r.wires[3][led]; let at = cols.indexOf(want); if (at < 0) { at = Math.floor(R() * n); cols[at] = want; } ans = cols.indexOf(want); } else ans = r.wires[n][led] - 1;
  m.st = { n, led, cols, ans, cut: [], meshes: [] };
  add(m.parts, new THREE.SphereGeometry(0.026, 16, 12), M(COLORS[led], { emissive: COLORS[led], emissiveIntensity: 1.6 }), W * 0.36, H * 0.38, 0.02);
  const len = W * 0.6;
  for (let i = 0; i < n; i++) {
    const y = H * 0.26 - i * (H * 0.6 / (n - 1));
    for (const sx of [-1, 1]) add(m.parts, new THREE.BoxGeometry(0.03, 0.03, 0.03), M('#9aa0a8', { metalness: 0.8, roughness: 0.3 }), sx * (len / 2 + 0.01), y, 0.02);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, len, 10), M(COLORS[cols[i]], { roughness: 0.35, clearcoat: 0.6 }));
    wire.rotation.z = Math.PI / 2; wire.position.set(0, y, 0.026); wire.castShadow = true;
    b.part(m, wire, 'wire', i, [len, 0.05, 0.05]);
    const stubs = new THREE.Group();
    for (const sx of [-1, 1]) { const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, len * 0.18, 10), wire.material); s2.rotation.z = Math.PI / 2 + sx * 0.35; s2.position.set(sx * len * 0.38, y - 0.01, 0.026); stubs.add(s2); }
    stubs.visible = false; m.parts.add(stubs); m.st.meshes.push({ wire, stubs });
  }
};
ACT.WiresModule = (b, m, a, i) => { const s = m.st; if (a !== 'cut' || s.cut.includes(i) || !s.meshes[i]) return null; s.cut.push(i); s.meshes[i].wire.visible = false; s.meshes[i].stubs.visible = true; return i === s.ans ? 'solved' : 'wrong'; };
// SWITCHES: count the lit lamps, set the four switches to the manual's pattern, press the red button
GEN.SwitchesModule = (b, m, R, r) => {
  const lit = [0, 1, 2, 3].map(() => R() < 0.5), ans = r.switches[lit.filter(Boolean).length];
  const pos = [0, 1, 2, 3].map(() => (R() < 0.5 ? 1 : 0)); if (pos.join('') === ans.join('')) pos[0] = 1 - pos[0];
  m.st = { lit, ans, pos, levers: [] };
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * W * 0.2;
    add(m.parts, new THREE.SphereGeometry(0.024, 16, 12), lit[i] ? M('#fff3b0', { emissive: '#ffd84a', emissiveIntensity: 2.2 }) : M('#4a4a4a'), x, H * 0.27, 0.02);
    add(m.parts, new THREE.BoxGeometry(0.05, 0.07, 0.02), M('#15171a'), x, -H * 0.03, 0.012);
    const geo = new THREE.BoxGeometry(0.016, 0.06, 0.016); geo.translate(0, 0.03, 0);
    const lever = new THREE.Mesh(geo, M('#d9dde3', { metalness: 0.7, roughness: 0.25 })); lever.position.set(x, -H * 0.03, 0.022); lever.rotation.x = pos[i] ? 0.55 : Math.PI - 0.55;
    b.part(m, lever, 'switch', i, [0.06, 0.12, 0.08]); m.st.levers.push(lever);
  }
  const go = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 24), M('#d8262f', { clearcoat: 1 })); go.rotation.x = Math.PI / 2; go.position.set(0, -H * 0.31, 0.02);
  b.part(m, go, 'submit', 0);
};
ACT.SwitchesModule = (b, m, a, i) => { const s = m.st; if (a === 'flip' && s.levers[i]) { s.pos[i] = 1 - s.pos[i]; s.levers[i].rotation.x = s.pos[i] ? 0.55 : Math.PI - 0.55; return null; } if (a === 'submit') return s.pos.join('') === s.ans.join('') ? 'solved' : 'wrong'; return null; };
// KEYPAD: four keys with raised shapes (the Hands can feel them); press in the manual's order
function symShape(name, s) {
  const sh = new THREE.Shape();
  if (name === 'circle') sh.absarc(0, 0, s, 0, Math.PI * 2, false);
  else if (name === 'triangle') { sh.moveTo(0, s); sh.lineTo(s * 0.95, -s * 0.75); sh.lineTo(-s * 0.95, -s * 0.75); sh.closePath(); }
  else if (name === 'square') { sh.moveTo(-s * 0.8, -s * 0.8); sh.lineTo(s * 0.8, -s * 0.8); sh.lineTo(s * 0.8, s * 0.8); sh.lineTo(-s * 0.8, s * 0.8); sh.closePath(); }
  else if (name === 'star') { for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? s * 0.42 : s; if (i) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } sh.closePath(); }
  else if (name === 'heart') { sh.moveTo(0, -s * 0.9); sh.bezierCurveTo(s * 1.3, -s * 0.1, s * 0.7, s * 1.1, 0, s * 0.45); sh.bezierCurveTo(-s * 0.7, s * 1.1, -s * 1.3, -s * 0.1, 0, -s * 0.9); }
  else if (name === 'cross') { const a = s * 0.32; [[-a, s], [a, s], [a, a], [s, a], [s, -a], [a, -a], [a, -s], [-a, -s], [-a, -a], [-s, -a], [-s, a], [-a, a]].forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y))); sh.closePath(); }
  else if (name === 'moon') { sh.absarc(0, 0, s, Math.PI * 0.35, Math.PI * 1.65, false); sh.absarc(s * 0.45, 0, s * 0.78, Math.PI * 1.45, Math.PI * 0.55, true); }
  else { sh.moveTo(0, s); sh.lineTo(s * 0.75, 0); sh.lineTo(0, -s); sh.lineTo(-s * 0.75, 0); sh.closePath(); }
  return new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false, curveSegments: 16 });
}
GEN.KeypadModule = (b, m, R, r) => {
  const syms = shuffle(R, SYMS.map(s => s[0])).slice(0, 4), order = r.keypad.filter(s => syms.includes(s));
  m.st = { syms, order, step: 0, keys: [] };
  syms.forEach((sy, i) => {
    const key = new THREE.Mesh(new THREE.BoxGeometry(W * 0.3, H * 0.3, 0.024), M('#efe8da', { roughness: 0.8 }));
    key.position.set((i % 2 ? 1 : -1) * W * 0.18, (i < 2 ? 1 : -1) * H * 0.17 - H * 0.02, 0.015);
    const sym = new THREE.Mesh(symShape(sy, Math.min(W, H) * 0.08), M('#20232a')); sym.position.set(0, 0, 0.012); key.add(sym);
    b.part(m, key, 'key', i); m.st.keys.push(key);
  });
};
ACT.KeypadModule = (b, m, a, i) => {
  const k = m.st, key = k.keys[i]; if (a !== 'press' || !key || key.userData.done) return null;
  key.position.z = 0.009; setTimeout(() => { if (!key.userData.done) key.position.z = 0.015; }, 160);
  if (k.syms[i] === k.order[k.step]) { k.step++; key.userData.done = true; key.material = key.material.clone(); key.material.emissive.set('#2fdc5a'); key.material.emissiveIntensity = 0.5; return k.step >= 4 ? 'solved' : null; }
  k.step = 0; for (const kk of k.keys) { kk.userData.done = false; kk.position.z = 0.015; if (kk.material.emissive) kk.material.emissive.set('#000000'); }
  return 'wrong';
};
// SLIDER: a coloured screen with a number; move the knob to the right notch and lock it
GEN.SliderModule = (b, m, R, r) => {
  const col = pick(R, LEDS), num = 1 + Math.floor(R() * 9), ans = r.slider[col][Math.floor((num - 1) / 3)], pos = 1 + Math.floor(R() * 5);
  m.st = { col, num, ans, pos };
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = COLORS[col]; g.fillRect(0, 0, 256, 128); g.fillStyle = col === 'yellow' ? '#222' : '#fff'; g.font = 'bold 96px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(num), 128, 70);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.6, H * 0.3), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); screen.position.set(0, H * 0.24, 0.012); m.parts.add(screen);
  const tw = W * 0.56; m.st.tw = tw;
  add(m.parts, new THREE.BoxGeometry(tw, 0.014, 0.01), M('#111'), 0, -H * 0.06, 0.012);
  for (let i = 0; i < 5; i++) add(m.parts, new THREE.BoxGeometry(0.006, 0.04, 0.006), M('#999'), -tw / 2 + i * tw / 4, -H * 0.06 - 0.035, 0.012);
  m.st.knob = add(m.parts, new THREE.BoxGeometry(0.035, 0.065, 0.03), M('#e0e3e8', { metalness: 0.6, roughness: 0.3 }), -tw / 2 + (pos - 1) * tw / 4, -H * 0.06, 0.025);
  for (const d of [-1, 1]) { const ar = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 3), M('#ffb020')); ar.rotation.z = -d * Math.PI / 2; ar.position.set(d * W * 0.38, -H * 0.06, 0.02); b.part(m, ar, 'arrow', d, [0.07, 0.07, 0.06]); }
  const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 24), M('#2a7bff', { clearcoat: 1 })); lock.rotation.x = Math.PI / 2; lock.position.set(0, -H * 0.32, 0.02); b.part(m, lock, 'lock', 0);
};
ACT.SliderModule = (b, m, a, d) => { const s = m.st; if (a === 'move') { s.pos = clamp(s.pos + (d > 0 ? 1 : -1), 1, 5); s.knob.position.x = -s.tw / 2 + (s.pos - 1) * s.tw / 4; return null; } if (a === 'lock') return s.pos === s.ans ? 'solved' : 'wrong'; return null; };
// BRAILLE: raised dots only the Hands can feel, a coloured light, four buttons
GEN.BrailleModule = (b, m, R, r) => {
  const d = 1 + Math.floor(R() * 9), led = pick(R, LEDS), ans = r.braille[d][led];
  m.st = { d, led, ans };
  add(m.parts, new THREE.BoxGeometry(0.1, 0.14, 0.01), M('#c9c2b3', { roughness: 0.9 }), -W * 0.18, H * 0.12, 0.012);
  const dots = new THREE.Group(); dots.position.set(-W * 0.18, H * 0.12, 0.018);
  for (const k of BRAILLE[d]) { const col = k <= 3 ? 0 : 1, row = (k - 1) % 3; const dot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#c9c2b3', { roughness: 0.9 })); dot.rotation.x = Math.PI / 2; dot.position.set((col - 0.5) * 0.035, (1 - row) * 0.035, 0); dots.add(dot); }
  m.parts.add(dots); m.st.dots = dots;
  add(m.parts, new THREE.SphereGeometry(0.028, 16, 12), M(COLORS[led], { emissive: COLORS[led], emissiveIntensity: 1.6 }), W * 0.2, H * 0.14, 0.02);
  for (let i = 0; i < 4; i++) { const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.022, 20), M('#d7d9de', { metalness: 0.4 })); bt.rotation.x = Math.PI / 2; bt.position.set((i - 1.5) * W * 0.2, -H * 0.28, 0.018); b.part(m, bt, 'button', i); }
};
ACT.BrailleModule = (b, m, a, i) => (a === 'press' ? (i + 1 === m.st.ans ? 'solved' : 'wrong') : null);

/* ---------------- the manual: one page per kind of module ---------------- */
const cap = s => s[0].toUpperCase() + s.slice(1);
const sw = c => `<span class="sw" style="background:${COLORS[c]};${c === 'white' || c === 'yellow' ? 'color:#222' : ''}">${cap(c)}</span>`;
const PAGES = {
  WiresModule: r => '<h2>✂️ Wires</h2><p>Count the wires <b>from the top</b>. Look at the colour of the light. Cut exactly one wire.</p>' +
    '<h3>3 wires</h3><table><tr><th>Light</th>' + LEDS.map(c => `<td>${sw(c)}</td>`).join('') + '</tr><tr><th>Cut the…</th>' + LEDS.map(c => `<td>${sw(r.wires[3][c])} wire</td>`).join('') + '</tr></table><p><small>Two wires of that colour? Cut the higher one.</small></p>' +
    [4, 5].map(n => `<h3>${n} wires</h3><table><tr><th>Light</th>` + LEDS.map(c => `<td>${sw(c)}</td>`).join('') + '</tr><tr><th>Cut wire number</th>' + LEDS.map(c => `<td><b>${r.wires[n][c]}</b></td>`).join('') + '</tr></table>').join(''),
  SwitchesModule: r => '<h2>🎚️ Switches</h2><p>Count how many of the four lamps are <b>lit</b>. Set the switches (left to right) like this, then press the <b>red button</b>.</p><table><tr><th>Lit lamps</th><th>Switches</th></tr>' +
    r.switches.map((p, k) => `<tr><td><b>${k}</b></td><td class="big">${p.map(v => (v ? '⬆️' : '⬇️')).join(' ')}</td></tr>`).join('') + '</table>',
  KeypadModule: r => '<h2>🔣 Keypad</h2><p>Find the keypad\'s four shapes in this list. Press them in the order they appear here (skip the ones that aren\'t on the keypad).</p><p class="big">' +
    r.keypad.map((s, i) => `<b>${i + 1}.</b> ${SYMS.find(x => x[0] === s)[1]} <small>${s}</small>`).join('&nbsp;&nbsp; ') + '</p><p><small>A mistake resets the keypad.</small></p>',
  SliderModule: r => '<h2>🎛️ Slider</h2><p>Look at the screen\'s <b>colour</b> and <b>number</b>. Move the knob to this notch (counting <b>from the left</b>, 1 to 5), then press the <b>blue lock</b>.</p><table><tr><th>Screen</th><th>1–3</th><th>4–6</th><th>7–9</th></tr>' +
    LEDS.map(c => `<tr><td>${sw(c)}</td>${r.slider[c].map(v => `<td><b>${v}</b></td>`).join('')}</tr>`).join('') + '</table>',
  BrailleModule: r => {
    const cell = n => '<span class="bc">' + [1, 4, 2, 5, 3, 6].map(k => `<i class="dot${BRAILLE[n].includes(k) ? ' on' : ''}"></i>`).join('') + '</span>';
    return '<h2>⠿ Braille</h2><p>Only the Hands can feel the dots. Match them to a number:</p><p>' + Object.keys(BRAILLE).map(n => `<span class="bcn">${cell(+n)}<br><b>${n}</b></span>`).join('') + '</p>' +
      '<p>Then press this button (counting <b>from the left</b>):</p><table><tr><th>Number</th>' + LEDS.map(c => `<th>${sw(c)} light</th>`).join('') + '</tr>' + Object.keys(BRAILLE).map(n => `<tr><td><b>${n}</b></td>${LEDS.map(c => `<td>${r.braille[n][c]}</td>`).join('')}</tr>`).join('') + '</table>';
  }
};
export function manualPages(ver) {
  const r = rules(ver);
  return ['<h2>📕 Fuse Friends Bomb Manual</h2><p>Stay calm. One instruction at a time. Say it back before anyone cuts, presses or flips.</p><h3>What\'s inside</h3><ul>' + Object.values(MODULE_NAMES).map(n => `<li>${n}</li>`).join('') + '</ul><p><small>Turn pages with ← → or A / D.</small></p>']
    .concat(Object.keys(PAGES).map(k => PAGES[k](r)));
}
