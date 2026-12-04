// Fuse Friends — the blob buddies: round, glossy, big eyes, rosy cheeks and a leaf sprout.
import * as THREE from 'three';
const geo = new THREE.SphereGeometry(1, 28, 20);
const shiny = color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.25 });
const flat = color => new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
function ball(mat, x, y, z, sx, sy, sz, parent) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; }

/** a blob buddy about 1.2 m tall, standing on y = 0, facing +z */
export function makeBlob(color) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const skin = shiny(color);
  const torso = ball(skin, 0, 0.5, 0, 0.43, 0.4, 0.4, body);
  const head = new THREE.Group(); head.position.set(0, 0.95, 0); body.add(head);
  ball(skin, 0, 0, 0, 0.39, 0.36, 0.37, head);
  const white = flat('#ffffff'), dark = new THREE.MeshPhysicalMaterial({ color: '#1b1530', roughness: 0.15, clearcoat: 1 }), cheek = flat('#ff8fb8');
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = ball(white, s * 0.14, 0.04, 0.31, 0.11, 0.13, 0.07, head);
    ball(dark, s * 0.15, 0.03, 0.37, 0.065, 0.08, 0.04, head);
    ball(white, s * 0.13, 0.07, 0.405, 0.018, 0.018, 0.01, head);
    ball(cheek, s * 0.25, -0.1, 0.29, 0.06, 0.035, 0.02, head);
    eyes.push(eye);
  }
  const mouth = ball(flat('#5a1f3a'), 0, -0.12, 0.345, 0.06, 0.025, 0.02, head);
  const sprout = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.16, 8), flat('#3fa86f')); sprout.position.set(0, 0.42, 0); head.add(sprout);
  const leaf = ball(flat('#6fe0a0'), 0.07, 0.5, 0, 0.09, 0.03, 0.05, head); leaf.rotation.z = -0.5;
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(-0.4, 0.62, 0.02); armR.position.set(0.4, 0.62, 0.02); body.add(armL, armR);
  ball(skin, 0, -0.14, 0, 0.09, 0.17, 0.09, armL); ball(skin, 0, -0.14, 0, 0.09, 0.17, 0.09, armR);
  const feet = [ball(skin, -0.16, 0.08, 0.05, 0.12, 0.09, 0.15, root), ball(skin, 0.16, 0.08, 0.05, 0.12, 0.09, 0.15, root)];
  root.userData.blob = { body, head, mouth, armL, armR, feet, eyes, torso, t: Math.random() * 10, talk: 0 };
  return root;
}
/** idle bounce, walking waddle, a mouth that moves with the voice, and an arm that points */
export function animateBlob(root, dt, opts) {
  const b = root.userData.blob; if (!b) return;
  b.t += dt * (opts.moving ? 9 : 2.2);
  const bounce = opts.moving ? Math.abs(Math.sin(b.t)) * 0.06 : Math.sin(b.t) * 0.015;
  b.body.position.y = bounce; b.body.rotation.z = opts.moving ? Math.sin(b.t) * 0.08 : 0;
  b.feet[0].position.z = 0.05 + (opts.moving ? Math.sin(b.t) * 0.08 : 0); b.feet[1].position.z = 0.05 - (opts.moving ? Math.sin(b.t) * 0.08 : 0);
  b.talk += ((opts.talk || 0) - b.talk) * 0.4;
  b.mouth.scale.y = 0.025 + Math.min(0.09, b.talk * 1.6);
  const wave = opts.emote === 'wave' ? Math.sin(b.t * 4) * 0.6 : 0;
  b.armR.rotation.x = opts.pointing ? -1.5 + opts.pointPitch : opts.emote === 'cheer' ? -2.6 : 0;
  b.armR.rotation.z = opts.emote === 'wave' ? 2.4 + wave : opts.emote === 'cheer' ? -0.2 : 0.15;
  b.armL.rotation.z = opts.emote === 'cheer' ? 0.2 : -0.15; b.armL.rotation.x = opts.emote === 'cheer' ? -2.6 : 0;
  b.head.rotation.x = -(opts.pitch || 0) * 0.5;
  if (opts.emote === 'dance') { b.body.rotation.y = Math.sin(b.t * 3) * 0.5; b.body.position.y += Math.abs(Math.sin(b.t * 6)) * 0.08; } else b.body.rotation.y = 0;
  if (opts.emote === 'scared') b.body.position.x = Math.sin(b.t * 40) * 0.02; else b.body.position.x = 0;
}
