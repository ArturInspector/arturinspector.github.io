import * as THREE from 'three';

// Smoke over the braziers, the tandyrs and (in winter) the chimneys: soft puffs that rise, lean with the wind, grow and thin out.
// The whole life of a puff is worked out in the vertex shader from the clock, the processor only picks the nearest hearths.
//   source: [x, y, z, strength 0..1.5, 1 = summer only | 2 = winter only | 0 = always]
const EACH = 11, MAX = 26;

export class Smoke {
  constructor({ scene, shared, sources }) {
    this.all = sources; this.season = 'summer';
    const q = new THREE.PlaneGeometry(1, 1), g = this.g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * EACH * 4), 4).setUsage(THREE.DynamicDrawUsage); this.B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * EACH * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSrc', this.A); g.setAttribute('aPuff', this.B); g.instanceCount = 0;
    this.u = { uTime: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) }, uNight: shared.uNight || { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aSrc; attribute vec2 aPuff; uniform float uTime; varying vec2 vUv; varying vec3 vK;
void main() {
  float life = 3.4 + 2.2 * aSrc.w, t = fract(uTime / life + aPuff.x), s = aPuff.y, age = t * life, seed = floor(uTime / life + aPuff.x) * 7.13 + s * 31.0;
  float sway = sin(uTime * 0.7 + s * 6.0) * 0.12, h = age * (0.62 + 0.25 * fract(sin(seed) * 91.7)) * (1.0 - 0.32 * t);
  vec3 c = aSrc.xyz + vec3(0.36, 0.0, 0.21) * age * age * 0.17 + vec3(sin(seed * 1.7), 0.0, cos(seed * 2.3)) * (0.07 + 0.22 * t) + vec3(sway * t, h, sway * t);
  float r = (0.20 + 0.85 * sqrt(t)) * (0.55 + 0.6 * aSrc.w), a = seed + t * 1.1; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec4 v = viewMatrix * vec4(c, 1.0); float near = smoothstep(0.6, 2.5, -v.z); v.xy += R * position.xy * r * 2.0;
  vUv = uv - 0.5; vK = vec3(smoothstep(0.0, 0.10, t) * (1.0 - t) * (1.0 - t) * near * min(1.0, 0.5 + aSrc.w * 0.5), seed, h); gl_Position = projectionMatrix * v;
}`,
      fragmentShader: `uniform vec3 uLight; varying vec2 vUv; varying vec3 vK;
float H(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float N(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(H(i), H(i + vec2(1, 0)), f.x), mix(H(i + vec2(0, 1)), H(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float d = length(vUv) * 2.0; vec2 p = vUv * 3.2 + vK.y; float n = N(p) * 0.6 + N(p * 2.3) * 0.4, a = (1.0 - smoothstep(0.15, 1.0, d + (n - 0.5) * 0.85)) * vK.x * 0.42;
  if (!(a > 0.004)) discard; gl_FragColor = vec4(uLight * (0.62 + 0.38 * n), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    const mesh = this.mesh = new THREE.Mesh(g, m); mesh.name = 'Smoke'; mesh.frustumCulled = false; mesh.renderOrder = 6; scene.add(mesh);
  }
  setSeason(s) { this.season = s; this._x = 1e9; }

  update(dt, P, sun, night) {
    this.u.uTime.value += dt;
    // grey by day, almost nothing to see at night but what the lamps catch
    const k = THREE.MathUtils.lerp(0.74, 0.085, night); this.u.uLight.value.setRGB(k, k * 1.01, k * 1.04); void sun;
    if (Math.hypot(P.x - (this._x ?? 1e9), P.z - (this._z ?? 0)) < 8) return; this._x = P.x; this._z = P.z;
    const w = this.season === 'winter', L = this.all.filter((s) => (s[4] !== 1 || !w) && (s[4] !== 2 || w) && Math.abs(s[0] - P.x) < 230 && Math.abs(s[2] - P.z) < 230).map((s) => [(s[0] - P.x) ** 2 + (s[2] - P.z) ** 2, s]).sort((a, b) => a[0] - b[0]).slice(0, MAX); let n = 0;
    for (let i = L.length - 1; i >= 0; i--) { const s = L[i][1], h = Math.abs(Math.sin(s[0] * 12.9 + s[2] * 7.7)); for (let j = 0; j < EACH; j++, n++) { this.A.setXYZW(n, s[0], s[1], s[2], s[3]); this.B.setXY(n, j / EACH + h, (j * 0.618 + h) % 1); } }
    this.g.instanceCount = n; this.mesh.visible = n > 0; this.A.needsUpdate = this.B.needsUpdate = true;
  }
}
