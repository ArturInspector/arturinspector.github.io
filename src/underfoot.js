import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// What lies under the wheels: paving, lawn or bare earth. The ground shader knows it from the maps of the quarters; here the graphics card draws a
// small window of the same maps round the player and hands it back a moment later, without holding up the frame.
const N = 80, CELL = 0.8, SIDE = N * CELL, MOVE = 12;
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// the same thresholds as in createGroundMaterial (shaders.js): neither paving nor lawn on the map is old asphalt, thin grass is trodden earth
const FRAG = `varying vec2 vUv; uniform sampler2D uS; uniform vec4 uRect, uWin;
void main() {
  vec2 u = (uWin.xy + vUv * uWin.zw - uRect.xy) / uRect.zw; if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) discard;
  vec4 s = textureLod(uS, u, 0.0); float pave = smoothstep(0.42, 0.58, s.r), hard = max(smoothstep(0.35, 0.6, s.b), smoothstep(0.30, 0.12, s.g)), g = smoothstep(0.30, 0.62, s.g);
  float soft = (1.0 - pave) * (1.0 - hard); gl_FragColor = vec4(pave, soft * g, soft * (1.0 - g), 1.0);
}`;

export class Underfoot {
  // zones: { splat, rect: [x, z, width, depth] } as installRealYard gets them
  constructor(renderer, zones, physics) {
    this.r = renderer; this.zones = zones.filter((q) => q?.splat && q.rect); this.physics = physics;
    this.rt = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
    this.px = new Uint8Array(N * N * 4); this.now = null; this.busy = false; this.out = { pave: 0, grass: 0, soil: 0 };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, uniforms: { uS: { value: null }, uRect: { value: new THREE.Vector4() }, uWin: { value: new THREE.Vector4() } }, vertexShader: VERT, fragmentShader: FRAG }));
  }

  // once a frame: vx, vz look ahead, a fast car needs what is in front of it
  step(x, z, vx = 0, vz = 0) {
    const ax = x + vx * 0.35, az = z + vz * 0.35, W = this.now;
    if (this.busy || (W && Math.max(Math.abs(ax - W.x - SIDE / 2), Math.abs(az - W.z - SIDE / 2)) < MOVE && W.v === this._ver(W.q))) return;
    const X = Math.round((ax - SIDE / 2) / CELL) * CELL, Z = Math.round((az - SIDE / 2) / CELL) * CELL, r = this.r, was = r.getRenderTarget(), auto = r.autoClear, U = this.quad.material.uniforms, a = r.getClearAlpha(), c = r.getClearColor(this._c ??= new THREE.Color());
    const q = this.zones.filter(({ rect: [x0, z0, w, h], splat }) => splat.image?.width && x0 < X + SIDE && x0 + w > X && z0 < Z + SIDE && z0 + h > Z);
    U.uWin.value.set(X, Z, SIDE, SIDE); r.autoClear = false; r.setRenderTarget(this.rt); r.setClearColor(0x009955, 1); r.clear(true, false, false);      // beyond the maps: grass with bald patches
    for (let i = q.length - 1; i >= 0; i--) { U.uS.value = q[i].splat; U.uRect.value.set(...q[i].rect); this.quad.render(r); }                             // the first one lies on top, as in realYard.js
    r.setClearColor(c, a); r.setRenderTarget(was); r.autoClear = auto; this.busy = true;
    const v = this._ver(q);
    r.readRenderTargetPixelsAsync(this.rt, 0, 0, N, N, this.px).then(() => { this.map = this.px.slice(); this.now = { x: X, z: Z, q, v }; }).catch(() => { this.dead = (this.dead || 0) + 1; }).finally(() => { this.busy = this.dead > 3; });
  }
  _ver(q) { let v = q.length; for (const z of q) v = v * 31 + (z.splat.version || 0); return v; }

  // shares of what is under (x, z); h: the height there. null: not known yet
  at(x, z, h) {
    const o = this.out, W = this.now, rut = h < 0.2 && h > -0.3 && this.physics.relief ? this.physics.relief(x, z) : null;
    if (rut !== null) { o.pave = 0; o.grass = 0.1; o.soil = 0.85; return o; }          // a yard with ruts (winterYard.js)
    if (h < 0.05) { o.pave = o.grass = o.soil = 0; return o; }
    if (!W) return null;
    const i = Math.floor((x - W.x) / CELL), j = Math.floor((z - W.z) / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return null;
    const k = (j * N + i) * 4, m = this.map; o.pave = m[k] / 255; o.grass = m[k + 1] / 255; o.soil = m[k + 2] / 255;
    return o;
  }
}
