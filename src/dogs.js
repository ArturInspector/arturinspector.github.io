import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Street dogs: they sleep by the stalls, trot from one to the next along the pavement and leap out of the way of a wheel.
// One draw call; the legs, the head and the tail are moved by the shader.
const N = 22, PI = Math.PI, R = (a, b) => a + Math.random() * (b - a);
const COATS = [0xb98a55, 0x2a2624, 0x8a6a48, 0xd9cdb8, 0x5a4a3c, 0xc9a470, 0x75706a];

// part: 0 body, 1..4 legs, 5 head, 6 tail; belly and muzzle are lighter
function model() {
  const out = [], add = (g, part, pale = 0) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = part; a[i * 2 + 1] = pale; } g.setAttribute('aPart', new THREE.BufferAttribute(a, 2)); g.deleteAttribute('uv'); out.push(g); };
  const egg = (rx, ry, rz, x, y, z, p, pale, tilt = 0, n = 12) => add(new THREE.SphereGeometry(1, n, Math.max(6, n - 3)).scale(rx, ry, rz).rotateX(tilt).translate(x, y, z), p, pale);
  // rump, belly, chest, neck, skull and muzzle are one skin stretched over rings: z, height, half width, half height, how pale the belly is
  const rings = [[-0.385, 0.475, 0.012, 0.014], [-0.37, 0.47, 0.055, 0.062], [-0.31, 0.46, 0.086, 0.095], [-0.22, 0.455, 0.088, 0.096], [-0.12, 0.462, 0.076, 0.082], [-0.02, 0.455, 0.085, 0.096], [0.08, 0.442, 0.097, 0.118], [0.16, 0.445, 0.096, 0.125], [0.225, 0.478, 0.078, 0.112],
    [0.275, 0.53, 0.062, 0.088], [0.32, 0.585, 0.058, 0.074], [0.36, 0.622, 0.064, 0.068], [0.405, 0.632, 0.064, 0.062], [0.44, 0.624, 0.048, 0.048], [0.475, 0.612, 0.034, 0.036], [0.52, 0.606, 0.030, 0.031], [0.548, 0.606, 0.022, 0.024], [0.556, 0.606, 0.004, 0.005]];
  { const K = 14, pos = [], pale = [], idx = [];
    rings.forEach(([z, y, rx, ry], i) => { for (let k = 0; k < K; k++) { const a = k / K * 2 * PI, c = Math.cos(a); pos.push(Math.sin(a) * rx, y + c * ry, z); pale.push(0, Math.max(0, -c) * 0.75 + (i > 13 ? 0.25 : 0)); } });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K; idx.push(a, a + K, b, b, a + K, b + K); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(pale, 2)); g.setIndex(idx); g.computeVertexNormals(); out.push(g.toNonIndexed()); }
  egg(0.013, 0.011, 0.010, 0, 0.622, 0.552, 5, -1, 0, 7);
  for (const s of [-1, 1]) {
    add(new THREE.ConeGeometry(0.030, 0.085, 5).scale(1, 1, 0.45).rotateX(-0.25).rotateZ(-s * 0.35).translate(s * 0.05, 0.715, 0.36), 5, -0.4); egg(0.009, 0.009, 0.006, s * 0.034, 0.652, 0.458, 5, -1, 0, 6);
    [[0.15, 1], [-0.27, 3]].forEach(([z, k]) => { const p = k + (s > 0 ? 1 : 0), hind = z < 0; egg(hind ? 0.036 : 0.030, hind ? 0.12 : 0.10, hind ? 0.062 : 0.042, s * 0.058, 0.345, z, p, 0, hind ? 0.12 : 0, 10); add(new THREE.CylinderGeometry(0.019, 0.0125, 0.27, 8).translate(s * 0.066, 0.155, z), p, 0.15); egg(0.019, 0.015, 0.032, s * 0.066, 0.017, z + 0.014, p, 0.5, 0, 7); });
  }
  add(new THREE.CylinderGeometry(0.009, 0.026, 0.30, 8, 3).translate(0, 0.15, 0).rotateX(-0.9).translate(0, 0.485, -0.355), 6, 0.1);
  return mergeGeometries(out);
}

export class Dogs {
  constructor({ scene, physics, life, spots, path }) {
    Object.assign(this, { physics, life, path, all: spots, near: [], t: 0 });
    const g = model(); this.pose = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPose', this.pose);   // phase, gait 0..1, lies 0..1, spotted
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 }), fix = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 aPart; attribute vec4 iPose; varying vec4 vDog;
vec3 dogPose(vec3 p) {
  float leg = aPart.x, lie = iPose.z;
  if (leg > 0.5 && leg < 4.5) {
    float hind = step(2.5, leg), side = mod(leg, 2.0), ph = iPose.x + 3.14159 * abs(hind - side), hip = 0.40, z0 = mix(0.15, -0.27, hind), a = sin(ph) * 0.62 * iPose.y, k = clamp((hip - p.y) / hip, 0.0, 1.0);
    p.y += max(0.0, cos(ph)) * 0.075 * iPose.y * k * k;
    vec2 q = vec2(p.z - z0, p.y - hip); a = mix(a, hind > 0.5 ? -1.25 : -1.42, lie); q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; p.z = z0 + q.x; p.y = hip + q.y;
  } else if (leg > 5.5) { p.x += sin(iPose.x * 1.7 + iPose.w * 9.0) * 0.09 * clamp((-p.z - 0.34) / 0.2, 0.0, 1.0) * (1.0 - lie); p.y -= lie * 0.16 * clamp((-p.z - 0.36) / 0.2, 0.0, 1.0); }
  else if (leg > 4.5) { p.y += sin(iPose.x * 2.0) * 0.012 * iPose.y - lie * 0.17; p.x += lie * 0.05; }
  else { float w = smoothstep(0.14, 0.32, p.z); p.y += sin(iPose.x * 2.0) * 0.011 * iPose.y - lie * 0.17 * w; p.x += lie * 0.05 * w; }
  p.y -= lie * 0.305; return vec3(p.x, max(p.y, 0.012), p.z);
}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = dogPose(transformed);\n#ifdef DOG_COAT\nvDog = vec4(position, aPart.y);\n#endif');
    };
    m.defines = { ...m.defines, DOG_COAT: '' };
    m.onBeforeCompile = (s) => { fix(s); s.vertexShader = s.vertexShader.replace('vDog = vec4(position, aPart.y);', 'vDog = vec4(position + iPose.w * 31.0, aPart.y);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vDog;\nfloat dH(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.7))) * 43758.5); }\nfloat dN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(dH(i), dH(i + vec3(1, 0, 0)), f.x), mix(dH(i + vec3(0, 1, 0)), dH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(dH(i + vec3(0, 0, 1)), dH(i + vec3(1, 0, 1)), f.x), mix(dH(i + vec3(0, 1, 1)), dH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }')
        .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 c = diffuseColor.rgb; float fur = dN(vDog.xyz * vec3(190.0, 190.0, 42.0)), pat = smoothstep(0.52, 0.60, dN(vDog.xyz * 6.5)); c *= 0.72 + 0.5 * fur; c = mix(c, vec3(0.62, 0.57, 0.48) * (0.8 + 0.3 * fur), clamp(vDog.w, 0.0, 1.0) * 0.75 + pat * 0.55 * (1.0 - clamp(vDog.w, 0.0, 1.0))); c = mix(c, vec3(0.018), clamp(-vDog.w, 0.0, 1.0)); diffuseColor.rgb = c; }'); };
    m.customProgramCacheKey = () => 'street-dog';
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = fix; dm.customProgramCacheKey = () => 'street-dog-depth';
    const im = this.im = new THREE.InstancedMesh(g, m, N); im.name = 'Dogs'; im.customDepthMaterial = dm; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im);
    this.dogs = Array.from({ length: N }, (_, i) => ({ on: false, wait: i * 0.05, x: 0, z: 0, yaw: 0, v: 0, ph: R(0, 6), lie: 0, st: 'sleep', t: 0, k: Math.random(), size: R(0.82, 1.22) }));
    this.dogs.forEach((d, i) => im.setColorAt(i, new THREE.Color(COATS[i % COATS.length])));
    this.o = new THREE.Object3D(); this.o.rotation.order = 'YXZ';
  }

  _free(x, z, r = 0.3) { const h = this.physics.groundHeight(x, z); return h > 0.08 && h < 0.35 && !this.physics.resolveCircle(x, z, r, h).hit; }
  _way(x0, z0, x1, z1) { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.8); for (let i = 1; i <= n; i++) if (!this._free(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return false; return true; }

  _born(d, P) {
    for (let k = 0; k < 14; k++) {
      const s = this.near[Math.floor(Math.random() * this.near.length)]; if (!s) return;
      const a = R(0, 6.28), r = R(1.6, 4.5), x = s[0] + Math.sin(a) * r, z = s[1] + Math.cos(a) * r, q = Math.hypot(x - P.x, z - P.z);
      if (q < (this.t < 3 ? 6 : 45) || q > 130 || !this._free(x, z, 0.5) || this.path?.any(x, z, 0.7) || this.dogs.some((o) => o !== d && o.on && Math.hypot(o.x - x, o.z - z) < 5)) continue;
      Object.assign(d, { on: true, x, z, yaw: R(0, 6.28), v: 0, st: Math.random() < 0.5 ? 'sleep' : 'stand', t: R(4, 30), lie: 0 }); if (d.st === 'sleep') d.lie = 1; return;
    }
  }

  update(dt, P, v) {
    this.t += dt; const o = this.o;
    if (Math.hypot(P.x - (this._nx ?? 1e9), P.z - (this._nz ?? 0)) > 40) { if (this._nx !== undefined && Math.hypot(P.x - this._nx, P.z - this._nz) > 200) this.t = 0; this._nx = P.x; this._nz = P.z; this.near = this.all.filter((s) => Math.abs(s[0] - P.x) < 130 && Math.abs(s[1] - P.z) < 130); }
    this.dogs.forEach((d, i) => {
      const q = d.on ? Math.hypot(d.x - P.x, d.z - P.z) : 0; if (d.on && q > 165) d.on = false;
      if (!d.on) { if ((d.wait -= dt) <= 0) { d.wait = 0.4; this._born(d, P); } if (!d.on) { o.position.set(0, -90, 0); o.scale.setScalar(0.001); o.updateMatrix(); this.im.setMatrixAt(i, o.matrix); return; } }
      d.t -= dt; let want = 0;
      // a wheel is coming: up and aside
      let tx = 0, tz = 0; if (q < 2.2 + v * 0.75 && v > 2) { tx = d.x - P.x; tz = d.z - P.z; } else if (this.t % 0.2 < dt) for (const c of this.life.cars) { const p = c.node.position; if (c.v > 2 && Math.abs(p.x - d.x) < 4 && Math.abs(p.z - d.z) < 4) { tx = d.x - p.x; tz = d.z - p.z; break; } }
      if ((tx || tz) && d.st !== 'flee') { const a = Math.atan2(tx, tz); for (const b of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) { const l = 7, x = d.x + Math.sin(a + b) * l, z = d.z + Math.cos(a + b) * l; if (this._way(d.x, d.z, x, z)) { d.gx = x; d.gz = z; d.st = 'flee'; d.t = 3; break; } } }
      if (d.st === 'walk' || d.st === 'flee') {
        const dx = d.gx - d.x, dz = d.gz - d.z, l = Math.hypot(dx, dz); want = d.st === 'flee' ? 5.5 : 1.45 + d.k * 0.5;
        let e = Math.atan2(dx, dz) - d.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); d.yaw += e * Math.min(1, dt * (d.st === 'flee' ? 11 : 5));
        if (l < 0.35 || d.t < -20) { d.st = Math.random() < 0.4 && !this.path?.any(d.x, d.z, 0.7) ? 'sleep' : 'stand'; d.t = d.st === 'sleep' ? R(20, 70) : R(2, 9); want = 0; }
        else { const nx = d.x + Math.sin(d.yaw) * d.v * dt, nz = d.z + Math.cos(d.yaw) * d.v * dt; if (this._free(nx, nz, 0.2)) { d.x = nx; d.z = nz; } else { d.st = 'stand'; d.t = R(0.5, 2); } }
      } else if (d.t < 0) {
        d.t = 1; for (let k = 0; k < 5; k++) { const a = R(0, 6.28), r = R(5, 24), x = d.x + Math.sin(a) * r, z = d.z + Math.cos(a) * r; if (this._way(d.x, d.z, x, z)) { d.gx = x; d.gz = z; d.st = 'walk'; break; } }
      }
      d.v += (want - d.v) * Math.min(1, dt * 6); d.lie += ((d.st === 'sleep' ? 1 : 0) - d.lie) * Math.min(1, dt * (d.st === 'flee' ? 9 : 2.5)); d.ph += dt * (d.v > 0.1 ? 3.5 + d.v * 3.6 : 1.4);
      this.pose.setXYZW(i, d.ph, Math.min(1, d.v / 1.4) * (d.v > 3 ? 1.35 : 1), d.lie, d.k);
      o.position.set(d.x, this.physics.groundHeight(d.x, d.z), d.z); o.rotation.set(0, d.yaw, d.lie * 0.1); o.scale.setScalar(d.size); o.updateMatrix(); this.im.setMatrixAt(i, o.matrix);
    });
    this.im.instanceMatrix.needsUpdate = true; this.pose.needsUpdate = true;
  }
}
