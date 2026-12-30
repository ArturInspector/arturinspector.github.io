import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Sheep on the waste ground at the edge of the city: they graze, go a few steps, drift after each other and run from a wheel.
// One draw call for all of them; legs, neck and jaw are moved by the shader. The shepherd is a post of the crowd (lots.js).
const EACH = 11, NEAR = 4, N = EACH * NEAR, PI = Math.PI, R = (a, b) => a + Math.random() * (b - a);
const FLEECE = [0xd8cfbc, 0xcfc4ae, 0xe2dac8, 0xb9a98c, 0x5a4a3c, 0x2e2925, 0xc9bca2, 0x8a7a66];

function sheep() {   // aPart: 0 body, 1..4 legs, 5 head and neck; how dark
  const out = [], add = (g, part, dark = 0) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = part; a[i * 2 + 1] = dark; } g.setAttribute('aPart', new THREE.BufferAttribute(a, 2)); g.deleteAttribute('uv'); out.push(g); };
  // skins stretched over rings: [z, middle height, half width, half height, how much of the side is flat]
  const skin = (rings, part, dark, n = 14, puff = 0) => {
    const v = [], q = [], M = rings.length; rings.forEach(([z, y, w, h], i) => { for (let k = 0; k < n; k++) { const t = k / n * 2 * PI, e = 1 + puff * (Math.sin(t * 5 + i * 2.1) * 0.5 + Math.sin(t * 9 + i * 3.7) * 0.5); v.push(Math.sin(t) * w * e, y + Math.cos(t) * h * e, z); } });
    for (let i = 0; i < M - 1; i++) for (let k = 0; k < n; k++) { const A = i * n + k, B = i * n + (k + 1) % n; q.push(A, A + n, B, B, A + n, B + n); }
    v.push(0, rings[0][1], rings[0][0], 0, rings[M - 1][1], rings[M - 1][0]); for (let k = 0; k < n; k++) { q.push(M * n, k, (k + 1) % n, M * n + 1, (M - 1) * n + (k + 1) % n, (M - 1) * n + k); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(q); g.computeVertexNormals(); add(g, part, dark);
  };
  // the barrel of the body with the heavy fat tail these sheep are bred for
  skin([[-0.60, 0.55, 0.05, 0.07], [-0.57, 0.56, 0.14, 0.15], [-0.49, 0.57, 0.185, 0.19], [-0.41, 0.60, 0.185, 0.20], [-0.33, 0.61, 0.215, 0.225], [-0.18, 0.59, 0.245, 0.245], [0.02, 0.58, 0.25, 0.25], [0.19, 0.60, 0.225, 0.24], [0.31, 0.63, 0.18, 0.205], [0.39, 0.66, 0.11, 0.14], [0.42, 0.67, 0.03, 0.05]], 0, 0, 16, 0.05);
  // neck, rising forward; head: a wedge with a bent nose, closed by the muzzle
  skin([[0.24, 0.66, 0.12, 0.15], [0.33, 0.73, 0.11, 0.135], [0.41, 0.81, 0.092, 0.11], [0.47, 0.87, 0.080, 0.090], [0.51, 0.90, 0.045, 0.055]], 5, 0, 12, 0.05);
  skin([[0.41, 0.905, 0.030, 0.035], [0.44, 0.91, 0.062, 0.066], [0.50, 0.905, 0.070, 0.074], [0.56, 0.885, 0.060, 0.068], [0.62, 0.855, 0.045, 0.056], [0.67, 0.825, 0.040, 0.046], [0.70, 0.808, 0.032, 0.034], [0.71, 0.80, 0.012, 0.014]], 5, 1, 10);
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(1, 7, 5).scale(0.070, 0.014, 0.032).rotateY(s * 0.35).rotateZ(s * -0.75).translate(s * 0.108, 0.885, 0.455), 5, 1); add(new THREE.SphereGeometry(0.0125, 6, 5).translate(s * 0.062, 0.915, 0.535), 5, 1.7);
    [[0.25, 1], [-0.31, 3]].forEach(([z, k]) => { const f = k === 1, part = k + (s > 0 ? 1 : 0), x = s * 0.115;
      add(new THREE.SphereGeometry(1, 9, 7).scale(0.075, 0.15, f ? 0.085 : 0.115).translate(x, 0.45, z + (f ? 0 : 0.015)), part); add(new THREE.CylinderGeometry(0.036, 0.023, 0.21, 7).translate(x, 0.285, z), part, 1);
      add(new THREE.SphereGeometry(0.028, 7, 5).translate(x, 0.185, z), part, 1); add(new THREE.CylinderGeometry(0.021, 0.019, 0.15, 6).translate(x, 0.105, z), part, 1); add(new THREE.CylinderGeometry(0.023, 0.032, 0.045, 6).translate(x, 0.022, z + 0.008), part, 1.6); });
  }
  return mergeGeometries(out);
}

export class Flocks {
  constructor({ scene, physics, life, places }) {
    Object.assign(this, { physics, life, all: places, on: [] });
    const g = sheep(); this.pose = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPose', this.pose);   // step, gait, head down, own number
    const m = new THREE.MeshStandardMaterial({ roughness: 1 }), fix = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 aPart; attribute vec4 iPose; varying vec4 vWool;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vWool = vec4(position, aPart.y);
if (aPart.x > 4.5) { float a = iPose.z * 1.32 + sin(iPose.x * 2.0) * 0.05 * iPose.y; vec2 q = transformed.zy - vec2(0.26, 0.66); a *= smoothstep(-0.02, 0.22, q.x); q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; transformed.zy = vec2(0.26, 0.66) + q; transformed.x += sin(iPose.x * 0.31 + iPose.w * 9.0) * 0.05 * iPose.z; }
else if (aPart.x > 0.5) { float hind = step(2.5, aPart.x), ph = iPose.x + 3.14159 * abs(hind - mod(aPart.x, 2.0)), k = clamp((0.56 - transformed.y) / 0.56, 0.0, 1.0); transformed.z += sin(ph) * 0.13 * iPose.y * k; transformed.y += max(0.0, cos(ph)) * 0.05 * iPose.y * k; }
else transformed.y += sin(iPose.x * 2.0) * 0.012 * iPose.y;`); };
    m.onBeforeCompile = (s) => { fix(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vWool; float wH(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.7))) * 43758.5); }
float wN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(wH(i), wH(i + vec3(1,0,0)), f.x), mix(wH(i + vec3(0,1,0)), wH(i + vec3(1,1,0)), f.x), f.y), mix(mix(wH(i + vec3(0,0,1)), wH(i + vec3(1,0,1)), f.x), mix(wH(i + vec3(0,1,1)), wH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float n = wN(vWool.xyz * 34.0) * 0.6 + wN(vWool.xyz * 75.0) * 0.4; if (vWool.w > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb * 0.62, vec3(0.030, 0.026, 0.024), vWool.w > 1.1 ? 1.0 : 0.72 - 0.25 * smoothstep(0.80, 0.93, vWool.y)) * (0.8 + 0.3 * n); else diffuseColor.rgb *= (0.50 + 0.72 * n) * mix(0.62, 1.0, smoothstep(0.36, 0.62, vWool.y)); }'); };
    m.customProgramCacheKey = () => 'sheep'; const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = fix; dm.customProgramCacheKey = () => 'sheep-depth';
    const im = this.im = new THREE.InstancedMesh(g, m, N); im.name = 'Sheep'; im.customDepthMaterial = dm; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.visible = false; scene.add(im);
    const c = new THREE.Color(); for (let i = 0; i < N; i++) im.setColorAt(i, c.setHex(FLEECE[Math.floor(Math.abs(Math.sin(i * 7.7)) ** 1.6 * FLEECE.length) % FLEECE.length])); this.o = new THREE.Object3D();
  }

  _free(x, z) { const h = this.physics.groundHeight(x, z); return h > 0.08 && h < 0.3 && !this.physics.resolveCircle(x, z, 0.35, h).hit; }

  update(dt, P, v) {
    if (Math.hypot(P.x - (this._x ?? 1e9), P.z - (this._z ?? 0)) > 30) {
      this._x = P.x; this._z = P.z; const near = this.all.filter((q) => Math.abs(q[0] - P.x) < 240 && Math.abs(q[1] - P.z) < 240).slice(0, NEAR);
      this.on = near.map((q) => this.on.find((f) => f.q === q) || { q, x: q[0], z: q[1], t: 0, gx: q[0], gz: q[1], s: Array.from({ length: EACH }, (_, i) => ({ x: q[0] + R(-5, 5), z: q[1] + R(-4, 4), yaw: R(0, 6.3), v: 0, ph: R(0, 6), down: 1, t: R(0, 8), k: Math.random(), size: i > EACH - 3 ? 0.68 : R(0.94, 1.1) })) });
    }
    let n = 0; const o = this.o;
    for (const f of this.on) {
      if ((f.t -= dt) < 0) { f.t = R(9, 22); f.gx = f.q[0] + R(-4.5, 4.5); f.gz = f.q[1] + R(-3.2, 3.2); }   // the place the flock is drawn to now
      for (const s of f.s) {
        const fx = s.x - P.x, fz = s.z - P.z, near = Math.hypot(fx, fz), fear = near < 2.4 + v * 0.7 && v > 1.6; s.t -= dt;
        if (fear) { s.go = 1; s.fast = 1; s.t = R(0.8, 1.8); s.want = Math.atan2(fx, fz) + R(-0.5, 0.5); }
        else if (s.t < 0) { s.fast = 0; const back = Math.hypot(s.x - f.gx, s.z - f.gz); s.go = Math.random() < (back > 3.5 ? 0.8 : 0.28) ? 1 : 0; s.t = s.go ? R(1, 3) : R(3, 11); s.want = back > 2.5 ? Math.atan2(f.gx - s.x, f.gz - s.z) + R(-0.6, 0.6) : s.yaw + R(-1, 1); }
        const want = s.go ? (s.fast ? 4.2 : 0.62) : 0; s.v += (want - s.v) * Math.min(1, dt * 4); s.down += ((s.go ? (s.fast ? 0 : 0.35) : s.k * 7 % 1 < 0.8 ? 1 : 0.1) - s.down) * Math.min(1, dt * 2.2);
        if (s.want !== undefined && s.v > 0.05) { const e = s.want - s.yaw; s.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * (s.fast ? 7 : 2)); }
        let nx = s.x + Math.sin(s.yaw) * s.v * dt, nz = s.z + Math.cos(s.yaw) * s.v * dt; for (const q of f.s) if (q !== s) { const a = nx - q.x, b = nz - q.z, l = Math.hypot(a, b); if (l < 0.72 && l > 0.01) { nx += a / l * (0.72 - l) * Math.min(1, dt * 3); nz += b / l * (0.72 - l) * Math.min(1, dt * 3); } }
        if (s.v < 0.02 || this._free(nx, nz)) { s.x = nx; s.z = nz; } else { s.want = s.yaw + PI + R(-0.8, 0.8); s.v *= 0.5; }
        s.ph += dt * (s.v > 0.05 ? 3 + s.v * 5.2 : 1); this.pose.setXYZW(n, s.ph, Math.min(1.5, s.v / 0.5), s.down, s.k); o.position.set(s.x, this.physics.groundHeight(s.x, s.z), s.z); o.rotation.set(0, s.yaw, 0); o.scale.setScalar(s.size); o.updateMatrix(); this.im.setMatrixAt(n++, o.matrix);
      }
    }
    this.im.count = n; this.im.visible = n > 0; if (n) { this.im.instanceMatrix.needsUpdate = true; this.pose.needsUpdate = true; }
  }
}
