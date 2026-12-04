// Fuse Friends — how each role sees. The Hands only see outlines: edges of shapes, no colour, no writing.
import * as THREE from 'three';
export class Vision {
  constructor(renderer) { this.r = renderer; this.o = null; }
  render(scene, camera, mode, hide) {
    if (mode !== 'outline') { this.r.render(scene, camera); return; }
    const R = this.r, sz = R.getDrawingBufferSize(new THREE.Vector2());
    let O = this.o;
    if (!O || O.w !== sz.x || O.h !== sz.y) {
      if (O) O.target.dispose();
      const target = new THREE.WebGLRenderTarget(sz.x, sz.y, { depthTexture: new THREE.DepthTexture(sz.x, sz.y) });
      const mat = O ? O.mat : new THREE.ShaderMaterial({
        uniforms: { tN: { value: null }, tD: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 0.05 }, far: { value: 500 }, line: { value: new THREE.Color('#eaf2ff') }, bg: { value: new THREE.Color('#05070c') } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D tN; uniform sampler2D tD; uniform vec2 px; uniform float near; uniform float far; uniform vec3 line; uniform vec3 bg; varying vec2 vUv;
          float lin(float d){ float z = d * 2.0 - 1.0; return (2.0 * near * far) / (far + near - z * (far - near)); }
          void main(){
            float d0 = lin(texture2D(tD, vUv).x); vec3 n0 = texture2D(tN, vUv).rgb; float e = 0.0;
            for (int i = 0; i < 4; i++) {
              vec2 o = i == 0 ? vec2(px.x, 0.0) : i == 1 ? vec2(-px.x, 0.0) : i == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y);
              float d1 = lin(texture2D(tD, vUv + o).x);
              e = max(e, smoothstep(0.02, 0.06, abs(d1 - d0) / max(d0, 0.1)));
              e = max(e, smoothstep(0.18, 0.42, length(texture2D(tN, vUv + o).rgb - n0)));
            }
            float sky = step(0.9999, texture2D(tD, vUv).x), fade = clamp(1.0 - d0 / 40.0, 0.25, 1.0);
            gl_FragColor = vec4(mix(bg + (1.0 - sky) * 0.05, line, e * fade), 1.0);
          }`, depthTest: false, depthWrite: false });
      const quad = O ? O.quad : new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
      const sc = O ? O.scene : new THREE.Scene(); if (!O) sc.add(quad);
      O = this.o = { target, mat, quad, scene: sc, cam: O ? O.cam : new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), normal: O ? O.normal : new THREE.MeshNormalMaterial(), w: sz.x, h: sz.y };
    }
    const keep = { o: scene.overrideMaterial, bg: scene.background, fog: scene.fog }, hidden = [];
    scene.traverse(n => { if (n.visible && (n.isSprite || n.isPoints || n.isLine || (hide && hide.includes(n)))) { n.visible = false; hidden.push(n); } });
    scene.overrideMaterial = O.normal; scene.background = null; scene.fog = null;
    R.setRenderTarget(O.target); R.setClearColor(0x000000, 1); R.clear(); R.render(scene, camera); R.setRenderTarget(null);
    for (const n of hidden) n.visible = true;
    scene.overrideMaterial = keep.o; scene.background = keep.bg; scene.fog = keep.fog;
    const u = O.mat.uniforms; u.tN.value = O.target.texture; u.tD.value = O.target.depthTexture; u.px.value.set(1.2 / sz.x, 1.2 / sz.y); u.near.value = camera.near; u.far.value = camera.far;
    R.render(O.scene, O.cam);
  }
}
/** colour-blind helpers: shift colours so red/green differences show up */
export function colourBlindFilters() {
  if (document.getElementById('cbf')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.id = 'cbf'; svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
  svg.innerHTML = '<filter id="cb-protan"><feColorMatrix type="matrix" values="1 0 0 0 0  -0.2549 1.2549 0 0 0  0.3031 -0.5451 1.242 0 0  0 0 0 1 0"/></filter><filter id="cb-deutan"><feColorMatrix type="matrix" values="1 0 0 0 0  -0.4375 1.4375 0 0 0  0.2625 -0.5625 1.3 0 0  0 0 0 1 0"/></filter>';
  document.body.appendChild(svg);
}
