// Fuse Friends — the three worlds: Candy Town (ice-cream truck), Frosty Peaks (cable car), Stormy Seas (pirate ship).
import * as THREE from 'three';

/* ---------------- little helpers for building ---------------- */
const texCache = new Map();
function canvasTex(key, draw, repeat) {
  const k = key + '|' + (repeat || []).join(',');
  if (texCache.has(k)) return texCache.get(k);
  const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 4;
  texCache.set(k, t); return t;
}
const TEX = {
  checker: (a, b, rep) => canvasTex('ck' + a + b, g => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(x * 32, y * 32, 32, 32); } }, rep),
  stripes: (a, b, rep) => canvasTex('st' + a + b, g => { g.fillStyle = a; g.fillRect(0, 0, 128, 128); g.fillStyle = b; for (let i = -128; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - 128, 128); g.lineTo(i - 128, 128); g.fill(); } }, rep),
  planks: (a, rep) => canvasTex('pl' + a, g => { g.fillStyle = a; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, i * 32, 128, 2); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, i * 32 + 6, 128, 4); g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(((i * 53) % 128), i * 32, 2, 32); } }, rep),
  waffle: (a, rep) => canvasTex('wf' + a, g => { g.fillStyle = a; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(120,60,10,.5)'; g.lineWidth = 6; for (let i = 0; i < 160; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i - 128, 128); g.stroke(); g.beginPath(); g.moveTo(i - 128, 0); g.lineTo(i, 128); g.stroke(); } }, rep)
};
const MAT = new Map();
function mat(color, o) {
  o = o || {}; const k = color + JSON.stringify(o, (key, v) => (v && v.isTexture ? v.uuid : v));
  if (MAT.has(k) && !o.unique) return MAT.get(k);
  let m;
  if (o.glow) m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  else if (o.glass) m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  else if (o.shiny) m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.6, map: o.map || null, metalness: o.metal || 0 });
  else m = new THREE.MeshStandardMaterial({ color, roughness: o.rough === undefined ? 0.6 : o.rough, metalness: o.metal || 0, map: o.map || null, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
  MAT.set(k, m); return m;
}
const GEO = { box: new THREE.BoxGeometry(1, 1, 1), sphere: new THREE.SphereGeometry(0.5, 24, 16), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 20), cone: new THREE.ConeGeometry(0.5, 1, 20), torus: new THREE.TorusGeometry(0.4, 0.1, 10, 24), capsule: new THREE.CapsuleGeometry(0.25, 0.5, 4, 10), plane: new THREE.PlaneGeometry(1, 1) };
function part(kind, color, pos, scale, parent, o) {
  const m = new THREE.Mesh(GEO[kind], mat(color, o)); m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scale[0], scale[1], scale[2]);
  if (o && o.rot) m.rotation.set(o.rot[0] * Math.PI / 180, o.rot[1] * Math.PI / 180, o.rot[2] * Math.PI / 180);
  m.castShadow = !(o && (o.glass || o.noShadow)); m.receiveShadow = true; parent.add(m); return m;
}

/* ---------------- a world ---------------- */
function base(def) {
  const w = Object.assign({ group: new THREE.Group(), colliders: [], scrollers: [], t: 0, roll: 0, rollSpeed: 0.7, bumps: 0.15, bumpEvery: 3, updaters: [] }, def);
  // sky: a big gradient ball
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(def.sky[0]) }, mid: { value: new THREE.Color(def.sky[1]) }, bot: { value: new THREE.Color(def.sky[2]) } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vp; void main(){ float h = vp.y; vec3 c = h > 0.0 ? mix(mid, top, pow(min(1.0, h * 1.6), 0.8)) : mix(mid, bot, min(1.0, -h * 3.0)); gl_FragColor = vec4(c, 1.0); }' }));
  sky.renderOrder = -1; w.group.add(sky);
  const hemi = new THREE.HemisphereLight(def.sky[1], def.ground || '#8a7a62', def.ambient || 1.1); w.group.add(hemi);
  const sun = new THREE.DirectionalLight(def.sun || '#fff4e0', def.sunPower || 1.6); sun.position.set(6, 12, 8); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  w.group.add(sun, sun.target);
  w.box = (color, pos, scale, o, solid) => { const m = part('box', color, pos, scale, w.group, o); if (solid) w.colliders.push({ minX: pos[0] - scale[0] / 2, maxX: pos[0] + scale[0] / 2, minZ: pos[2] - scale[2] / 2, maxZ: pos[2] + scale[2] / 2 }); return m; };
  w.add = (kind, color, pos, scale, o) => part(kind, color, pos, scale, w.group, o);
  w.lamp = (pos, color, power, range, shadow) => { part('sphere', '#fff6c8', pos, [0.32, 0.2, 0.32], w.group, { glow: true }); const l = new THREE.PointLight(color, power, range, 1.6); l.position.set(pos[0], pos[1] - 0.15, pos[2]); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.002; } w.group.add(l); return l; };
  // scenery that slides past the windows and loops round
  w.scenery = (speed, length) => { const g = new THREE.Group(); w.group.add(g); w.scrollers.push({ g, speed, length }); return { g, add: (kind, color, pos, scale, o) => part(kind, color, pos, scale, g, o) }; };
  w.update = (dt) => {
    w.t += dt;
    for (const s of w.scrollers) for (const c of s.g.children) { c.position.x -= s.speed * dt; if (c.position.x < -s.length / 2) c.position.x += s.length; }
    for (const f of w.updaters) f(dt, w.t);
  };
  w.solid = (minX, maxX, minZ, maxZ) => w.colliders.push({ minX, maxX, minZ, maxZ });
  return w;
}

/* ============ 1. Candy Town: the back of an ice-cream truck ============ */
function candyTown() {
  const w = base({ key: 'candy', name: 'Candy Town', icon: '🍦', sky: ['#3d9bff', '#ffd6ec', '#fff6fb'], ground: '#ffb3d1', ambient: 1.15, sun: '#fff1e0', fog: ['#ffd6ec', 0.006],
    spawn: { x: 0, z: 0.6, yaw: 0 }, bounds: { minX: -4.15, maxX: 4.15, minZ: -1.6, maxZ: 1.55 },
    bomb: { pos: [0, 1.47, -1.12], caseColor: '#ff4f5a', trim: '#ffd166', plates: ['#6b4fd8', '#1fa5a0', '#ff8a3d', '#2f6fe8', '#d8326a'], order: ['WiresModule', 'SwitchesModule', 'KeypadModule', 'SliderModule', 'BrailleModule'] },
    manual: { pos: [2.6, 0.99, -1.2], color: '#4ecdc4' },
    campaign: { time: 150, firstModules: 2, bombs: 2 }, bumps: 0.12, bumpEvery: 3,
    hazards: [
      { msg: '📯 HONK HONK! Nobody can hear anything!', noise: 3, sound: 'honk', shake: 0.2 },
      { msg: '🚇 Tunnel! It\'s dark!', fx: 'dark', secs: 5, sound: 'whoosh' },
      { msg: '🕳️ POTHOLE!', shake: 0.9, sound: 'thud' },
      { msg: '🍦 Sharp turn!', shake: 0.5, sound: 'whoosh' }] });
  const pink = '#ffb3d1', hot = '#ff7eb6', lilac = '#a98bff';
  w.box('#b8f2d8', [0, -0.1, 0], [9, 0.2, 3.6], { map: TEX.checker('#b8f2d8', '#ffffff', [9, 3.6]) });
  w.box('#fff4e0', [0, 2.75, 0], [9, 0.2, 3.6]);
  w.box(hot, [0, 1.35, -1.8], [9, 2.7, 0.15], null, true);
  w.box(pink, [0, 0.5, 1.8], [9, 1, 0.15], null, true); w.box(pink, [0, 2.45, 1.8], [9, 0.5, 0.15]);
  w.box(pink, [-3.7, 1.5, 1.8], [1.6, 1.1, 0.15]); w.box(pink, [3.7, 1.5, 1.8], [1.6, 1.1, 0.15]);
  w.box('#ff6fa5', [0, 1.02, 1.93], [5.8, 0.08, 0.35], { shiny: true });
  w.box(lilac, [4.5, 1.35, 0], [0.15, 2.7, 3.6], null, true); w.box(lilac, [-4.5, 1.35, 0], [0.15, 2.7, 3.6], null, true);
  for (let i = 0; i < 9; i++) w.box(['#ff5a8a', '#ffd166', '#4ecdc4', '#a98bff'][i % 4], [-4 + i, 2.55, -1.71], [0.5, 0.18, 0.04]);
  w.lamp([-2.5, 2.55, 0], '#ffe8c8', 6, 6); w.lamp([0, 2.55, 0], '#ffe8c8', 7, 6, true); w.lamp([2.5, 2.55, 0], '#ffe8c8', 6, 6);
  w.box('#ffffff', [0, 0.45, -1.15], [6.5, 0.9, 1.1], { shiny: true }, true);
  w.box('#ff6fa5', [0, 0.93, -1.15], [6.6, 0.06, 1.16], { shiny: true });
  ['#ffd1dc', '#c9f2c7', '#fff1a8', '#c8b6ff', '#a7e9ff', '#ffb38a'].forEach((c, i) => w.add('cyl', c, [-3 + i * 0.35 + (i > 2 ? 4.6 : 0), 1.07, -1.3], [0.28, 0.24, 0.28], { shiny: true }));
  w.add('cone', '#e8a95b', [-3.8, 0.9, 1.25], [0.6, 1.2, 0.6], { rot: [180, 0, 0], map: TEX.waffle('#e8a95b', [2, 2]) }); w.solid(-4.15, -3.45, 0.9, 1.6);
  w.add('sphere', '#ff8fb8', [-3.8, 1.72, 1.25], [0.75, 0.7, 0.75], { shiny: true }); w.add('sphere', '#e8323c', [-3.8, 2.12, 1.25], [0.18, 0.18, 0.18], { shiny: true });
  for (let i = 0; i < 14; i++) w.add('capsule', ['#ff5a8a', '#ffd166', '#4ecdc4', '#a98bff', '#ffffff', '#7bd389'][i % 6], [-3.4 + i * 0.5, 1.75 + Math.sin(i * 1.7) * 0.35, -1.71], [0.12, 0.2, 0.06], { rot: [0, 0, (i * 47) % 180] });
  // Candy Town rolls past the serving window
  const town = w.scenery(11, 120), H = ['#ff8fb8', '#ffd166', '#7bd389', '#a7e9ff', '#c8b6ff', '#ffb38a', '#ff5a8a', '#4ecdc4'];
  w.add('box', '#5a5f6e', [0, -0.42, 0], [400, 0.1, 30]);
  for (let i = 0; i < 24; i++) {
    const x = -60 + i * 5, h = 3 + ((i * 7) % 5), z = 10 + (i % 3);
    town.add('box', H[i % 8], [x, h / 2 - 0.35, z], [4, h, 4]); town.add('cone', H[(i + 3) % 8], [x, h + 0.45, z], [5, 1.6, 5], { rot: [0, 45, 0] });
    town.add('box', '#ffffff', [x - 0.9, h * 0.45, z - 2.02], [0.8, 0.9, 0.05]); town.add('box', '#ffffff', [x + 0.9, h * 0.45, z - 2.02], [0.8, 0.9, 0.05]);
    if (i % 2) { town.add('cyl', '#ffffff', [x + 2.5, 0.55, 6.5], [0.16, 1.8, 0.16]); town.add('sphere', H[(i + 5) % 8], [x + 2.5, 2.05, 6.5], [1.4, 1.4, 0.4], { shiny: true }); }
    if (i % 3 === 0) town.add('cyl', '#ffffff', [x + 1, 1.2, 4.5], [0.12, 3, 0.12]);
    town.add('box', '#ffffff', [-60 + i * 5, -0.36, 3.2], [2, 0.02, 0.25]);
  }
  for (let i = 0; i < 24; i++) town.add('box', H[(i * 3) % 8], [-60 + i * 5 + 2.5, 0.2 + (i % 3) * 0.15, -9 - (i % 2)], [3, 1 + (i % 3) * 0.3, 2.4]);
  return w;
}

/* ============ 2. Frosty Peaks: a cable car above the snow ============ */
function frostyPeaks() {
  const w = base({ key: 'peaks', name: 'Frosty Peaks', icon: '🚡', sky: ['#5aa8ff', '#e6f4ff', '#ffffff'], ground: '#cfe3ff', ambient: 1.15, sun: '#ffffff', fog: ['#e6f4ff', 0.01],
    spawn: { x: 0, z: 0.75, yaw: 0 }, bounds: { minX: -2.15, maxX: 2.15, minZ: -1.35, maxZ: 1.4 },
    bomb: { pos: [0, 1.3, -1.2], caseColor: '#3a7bd5', trim: '#ffffff', plates: ['#e8323c', '#ffd166', '#7bd389', '#a98bff', '#ff8a3d'], order: ['SwitchesModule', 'KeypadModule', 'WiresModule', 'BrailleModule', 'SliderModule'] },
    manual: { pos: [1.85, 0.82, -1.25], color: '#ffd166' },
    campaign: { time: 160, firstModules: 3, bombs: 2 }, roll: 2.2, rollSpeed: 0.6, bumps: 0.1, bumpEvery: 4,
    hazards: [
      { msg: '🌬️ WIND GUST!', shake: 0.8, sound: 'wind' },
      { msg: '❄️ The windows froze over!', fx: 'frost', secs: 5, sound: 'crackle' },
      { msg: '💡 Power flicker!', fx: 'dark', secs: 3, sound: 'switch' },
      { msg: '🔔 CLANG CLANG! The cable is SO loud!', noise: 3, sound: 'clang', shake: 0.3 }] });
  w.box('#c58b4e', [0, -0.1, 0], [5, 0.2, 3.4], { map: TEX.planks('#c58b4e', [3, 2]) });
  w.box('#e8323c', [0, 2.62, 0], [5.3, 0.25, 3.7], { shiny: true });
  for (const [x, z, sx, sz] of [[0, -1.7, 5, 0.12], [0, 1.7, 5, 0.12], [-2.5, 0, 0.12, 3.4], [2.5, 0, 0.12, 3.4]]) {
    w.box('#e8323c', [x, 0.45, z], [sx, 0.9, sz], { shiny: true }, true);
    w.box('#bfe8ff', [x, 1.65, z], [sx, 1.5, sz], { glass: true }, true);
    w.box('#ffffff', [x, 2.42, z], [sx + 0.02, 0.1, sz + 0.02], { shiny: true });
  }
  for (const [x, z] of [[-2.45, -1.65], [2.45, -1.65], [-2.45, 1.65], [2.45, 1.65]]) w.box('#ffffff', [x, 1.3, z], [0.15, 2.6, 0.15], { shiny: true });
  w.box('#7a4a2a', [0, 0.35, -1.25], [3.6, 0.7, 0.7], { map: TEX.planks('#7a4a2a', [2, 1]) }, true);
  w.box('#4ecdc4', [0, 0.74, -1.25], [3.6, 0.08, 0.7], { shiny: true });
  w.lamp([0, 2.4, 0], '#ffe8c8', 7, 6, true);
  w.add('cyl', '#ff8fb8', [1.4, 0.88, -1.3], [0.16, 0.2, 0.16], { shiny: true }); w.add('torus', '#ffd166', [-2.3, 2, -1.55], [0.3, 0.3, 0.3], { shiny: true });
  w.add('cyl', '#333333', [0, 3.4, 0], [0.05, 300, 0.05], { rot: [0, 0, 90] }); w.add('cyl', '#8a8f98', [0, 3.05, 0], [0.12, 0.7, 0.12], { shiny: true, metal: 0.6 });
  const peaks = w.scenery(5, 160);
  w.add('box', '#ffffff', [0, -16, 0], [600, 1, 300]);
  for (let i = 0; i < 16; i++) {
    const x = -80 + i * 10, side = i % 2 ? 1 : -1, h = 18 + ((i * 13) % 14);
    peaks.add('cone', i % 3 ? '#e9f3ff' : '#cfe3ff', [x, -15 + h / 2, side * (26 + (i % 4) * 5)], [18, h, 18]);
    peaks.add('cone', '#ffffff', [x, -15 + h * 0.82, side * (26 + (i % 4) * 5)], [6.5, h * 0.36, 6.5]);
    peaks.add('cone', '#2f8f5a', [x + 4, -12, side * 11], [2.6, 6, 2.6]); peaks.add('cone', '#ffffff', [x + 4, -8.6, side * 11], [1.5, 2, 1.5]);
    peaks.add('cone', '#2a7a4e', [x - 2, -12.5, side * 14], [2.2, 5, 2.2]);
  }
  // falling snow
  const N = 500, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 40; pos[i * 3 + 1] = Math.random() * 20 - 6; pos[i * 3 + 2] = (Math.random() - 0.5) * 40; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 0.12, transparent: true, opacity: 0.9, depthWrite: false })); w.group.add(snow);
  w.updaters.push(dt => { for (let i = 0; i < N; i++) { pos[i * 3 + 1] -= dt * 1.2; pos[i * 3] -= dt * 3; if (pos[i * 3 + 1] < -6) pos[i * 3 + 1] += 20; if (pos[i * 3] < -20) pos[i * 3] += 40; } sg.attributes.position.needsUpdate = true; });
  return w;
}

/* ============ 3. Stormy Seas: a pirate ship in a storm ============ */
function stormySeas() {
  const w = base({ key: 'seas', name: 'Stormy Seas', icon: '🏴‍☠️', sky: ['#2c2f6b', '#ff9a62', '#ffd29a'], ground: '#7a5a8a', ambient: 1.5, sun: '#ffd2a0', sunPower: 1.7, fog: ['#ffb48a', 0.008],
    spawn: { x: 0, z: 0.55, yaw: 0 }, bounds: { minX: -4.6, maxX: 4.6, minZ: -2.0, maxZ: 2.0 },
    bomb: { pos: [0, 1.42, -1.15], caseColor: '#8a4fd8', trim: '#ffd166', plates: ['#e8323c', '#4ecdc4', '#ffd166', '#a98bff', '#ff8fb8'], order: ['KeypadModule', 'WiresModule', 'SliderModule', 'SwitchesModule', 'BrailleModule'] },
    manual: { pos: [3.6, 0.95, 1.35], color: '#e8323c' },
    campaign: { time: 180, firstModules: 4, bombs: 2 }, roll: 4.5, rollSpeed: 0.85, bumps: 0.25, bumpEvery: 2.5,
    hazards: [
      { msg: '🌊 GIANT WAVE!', fx: 'splash', secs: 2, shake: 0.9, sound: 'wave' },
      { msg: '💥 Cannon fire! Can\'t hear a thing!', noise: 3, sound: 'boom', shake: 0.6 },
      { msg: '⚡ Lightning!', fx: 'flash', secs: 2.5, sound: 'boom' },
      { msg: '🐙 Something bumped the ship!', shake: 1.1, sound: 'thud' }] });
  const wood = '#a0673b', dark = '#6b3e23';
  w.box(wood, [0, -0.1, 0], [10, 0.2, 4.4], { map: TEX.planks(wood, [5, 2]) });
  w.box(dark, [0, 0.35, -2.25], [10, 0.7, 0.15], { map: TEX.planks(dark, [5, 1]) }, true); w.box(dark, [0, 0.35, 2.25], [10, 0.7, 0.15], { map: TEX.planks(dark, [5, 1]) }, true);
  w.box('#ffd166', [0, 0.74, -2.25], [10, 0.08, 0.22], { shiny: true }); w.box('#ffd166', [0, 0.74, 2.25], [10, 0.08, 0.22], { shiny: true });
  w.box(dark, [-5, 0.6, 0], [0.15, 1.2, 4.4], null, true); w.box(dark, [5, 0.6, 0], [0.15, 1.2, 4.4], null, true);
  w.add('cyl', '#7a4a2a', [2.2, 3, 0], [0.3, 6, 0.3]); w.solid(2.0, 2.4, -0.2, 0.2);
  w.add('box', '#fff4e0', [2.2, 3.6, 0], [0.05, 3, 3.4], { double: true }); w.add('box', '#e8323c', [2.24, 3.6, 0], [0.04, 0.6, 3.4]);
  const flag = w.add('box', '#4ecdc4', [2.2, 6.3, 0.4], [0.04, 0.5, 0.8]);
  for (let i = 0; i < 4; i++) { const x = -4.2 + (i % 2) * 0.6, z = -1.6 + Math.floor(i / 2) * 3.2; w.add('cyl', '#8a5a2b', [x, 0.4, z], [0.5, 0.8, 0.5], { map: TEX.planks('#8a5a2b', [1, 1]) }); w.add('torus', '#3a3a3a', [x, 0.6, z], [0.6, 0.6, 0.6], { rot: [90, 0, 0] }); w.solid(x - 0.25, x + 0.25, z - 0.25, z + 0.25); }
  for (const z of [-1.85, 1.85]) { w.add('cyl', '#2b2b33', [-1.5, 0.55, z], [0.3, 0.9, 0.3], { rot: [90, 0, 0], metal: 0.6 }); w.solid(-1.7, -1.3, z - 0.45, z + 0.45); }
  w.box('#5b4636', [0, 0.45, -1.2], [2.4, 0.9, 1.1], { map: TEX.planks('#5b4636', [2, 1]) }, true);
  w.box('#7a5a3a', [3.6, 0.45, 1.35], [0.9, 0.9, 0.6], { map: TEX.planks('#7a5a3a', [1, 1]) }, true);
  w.lamp([0, 2.2, -0.4], '#ffcc88', 14, 9, true); w.lamp([-3, 2, 1.2], '#ffcc88', 6, 7);
  // the sea: gentle rolling waves
  const og = new THREE.PlaneGeometry(400, 400, 80, 80); og.rotateX(-Math.PI / 2);
  const ocean = new THREE.Mesh(og, new THREE.MeshPhysicalMaterial({ color: '#1d6fb8', roughness: 0.25, clearcoat: 0.6 })); ocean.position.y = -0.9; ocean.receiveShadow = true; w.group.add(ocean);
  const op = og.attributes.position, base0 = Float32Array.from(op.array);
  w.updaters.push((dt, t) => { for (let i = 0; i < op.count; i++) { const x = base0[i * 3], z = base0[i * 3 + 2]; op.array[i * 3 + 1] = Math.sin(x * 0.12 + t * 1.6) * 0.45 + Math.cos(z * 0.18 + t * 1.1) * 0.3; } op.needsUpdate = true; og.computeVertexNormals(); flag.rotation.y = Math.sin(t * 5) * 0.2; });
  const isl = w.scenery(7, 200);
  for (let i = 0; i < 10; i++) {
    const x = -100 + i * 20, side = i % 2 ? 1 : -1, z = side * (24 + (i % 3) * 7);
    isl.add('sphere', '#f4d58d', [x, -1.6, z], [14, 5, 11]); isl.add('cyl', '#8a5a2b', [x, 1.6, z], [0.35, 4.5, 0.35], { rot: [0, 0, 10] });
    isl.add('sphere', '#3fbf6f', [x + 0.4, 3.9, z], [3.2, 0.9, 3.2]);
    if (i % 3 === 0) isl.add('cone', '#6b6f80', [x + 30, -1, -side * 40], [10, 14, 10]);
  }
  return w;
}

export const WORLDS = [candyTown, frostyPeaks, stormySeas];
export const WORLD_INFO = [{ key: 'candy', name: 'Candy Town', icon: '🍦' }, { key: 'peaks', name: 'Frosty Peaks', icon: '🚡' }, { key: 'seas', name: 'Stormy Seas', icon: '🏴‍☠️' }];
export function buildWorld(i) { return WORLDS[i](); }
export { mat, part, GEO };
