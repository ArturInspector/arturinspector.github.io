// Street poles and the cables between them. In the photos of Toktogul and Chuy (2025) every lamp stands on a pale concrete pole with a bent
// pipe on top, a coil of spare cable under it, and from pole to pole hang three to six cables, some of them across the street.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

// the lamp keeps the place of the old one: 7.5 m up, 1.9 m over the road
export function lampPole() {
  const V = (y, z) => new THREE.Vector3(0, y, z);
  const post = new THREE.CylinderGeometry(0.095, 0.155, 7.0, 8); post.translate(0, 3.5, 0);
  const pipe = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(6.6, 0), V(7.25, 0.08), V(7.62, 0.55), V(7.66, 1.2), V(7.58, 1.75)]), 9, 0.034, 6);
  const head = new THREE.SphereGeometry(1, 9, 6); head.scale(0.13, 0.075, 0.34); head.translate(0, 7.55, 1.95);
  const glass = new THREE.CylinderGeometry(0.095, 0.07, 0.05, 9); glass.translate(0, 7.485, 1.98);
  const coil = new THREE.TorusGeometry(0.2, 0.035, 5, 12); coil.rotateY(0.5); coil.translate(0.05, 5.65, 0.17);
  const box = new THREE.BoxGeometry(0.2, 0.3, 0.12); box.translate(-0.03, 4.9, -0.17);
  const bar = new THREE.BoxGeometry(0.62, 0.05, 0.05); bar.translate(0, 6.55, 0.11);
  const geometry = mergeGeometries([paint(post, 0x9a958b), paint(pipe, 0x8b8f91), paint(head, 0x9da1a3), paint(glass, 0xd9d6cc), paint(coil, 0x17181a), paint(box, 0x6f7375), paint(bar, 0x595c5e)]);
  return { geometry, material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 }) };
}

// white parts take the colour of the hire firm
export function kickScooter() {
  const box = (w, h, l, x, y, z, rx = 0, hex = 0xffffff) => { const g = new THREE.BoxGeometry(w, h, l); g.rotateX(rx); g.translate(x, y, z); return paint(g, hex); };
  const wheel = (z) => { const g = new THREE.TorusGeometry(0.085, 0.03, 6, 12); g.rotateY(Math.PI / 2); g.translate(0, 0.115, z); return paint(g, 0x141416); };
  const tube = (r, l, x, y, z, rx, rz, hex) => { const g = new THREE.CylinderGeometry(r, r, l, 7); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return paint(g, hex); };
  const g = mergeGeometries([wheel(0.47), wheel(-0.47), box(0.15, 0.055, 0.66, 0, 0.155, -0.05), box(0.13, 0.012, 0.6, 0, 0.188, -0.05, 0, 0x1a1a1c), box(0.09, 0.07, 0.26, 0, 0.215, -0.42, 0.25), box(0.08, 0.09, 0.2, 0, 0.23, 0.44, -0.5),
    tube(0.026, 1.0, 0, 0.66, 0.375, -0.17, 0, 0xffffff), tube(0.017, 0.46, 0, 1.15, 0.29, 0, Math.PI / 2, 0x1a1a1c), box(0.07, 0.05, 0.05, 0, 1.17, 0.3, 0, 0x1a1a1c), tube(0.01, 0.17, -0.1, 0.09, -0.1, 0, 0.5, 0x1a1a1c)]);
  g.rotateZ(-0.09); return g;   // leans on its stand
}

const VIEW = 230, STEP = 25;
export class Overhead {
  // lamps: [x, z, yaw, kind]; ground: height of the pole's foot
  constructor(scene, lamps, foot) {
    const C = 24, grid = new Map(), key = (x, z) => Math.floor(x / C) * 65536 + Math.floor(z / C);
    lamps.forEach((l, i) => { const k = key(l[0], l[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
    const near = (x, z, f) => { for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) for (const j of grid.get(key(x + i * C, z + k * C)) || []) f(j); };
    const R = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
    const S = [];   // a, b, sag, radius: 8 numbers a cable
    const put = (p, q, y0, y1, side, sag, r) => S.push(p[0] + Math.cos(p[2]) * side, foot + y0, p[1] - Math.sin(p[2]) * side, q[0] + Math.cos(q[2]) * side, foot + y1, q[1] - Math.sin(q[2]) * side, sag, r);
    lamps.forEach((p, i) => {
      const sx = Math.sin(p[2]), sz = Math.cos(p[2]); let next = -1, bd = 46 * 46, over = -1, od = 34 * 34;
      near(p[0], p[1], (j) => {
        const q = lamps[j], dx = q[0] - p[0], dz = q[1] - p[1], d = dx * dx + dz * dz; if (j === i || d < 100) return;
        const across = dx * sx + dz * sz, along = dx * sz - dz * sx, same = Math.cos(q[2] - p[2]);
        if (same > 0.9 && along > 0 && Math.abs(across) < Math.sqrt(d) * 0.22 && d < bd) { bd = d; next = j; }
        if (same < -0.9 && across > 6 && Math.abs(along) < across * 1.6 && d < od) { od = d; over = j; }
      });
      if (next >= 0) {
        const q = lamps[next], L = Math.sqrt(bd), n = 2 + Math.floor(R(i, 3) * 3);
        for (let k = 0; k < n; k++) put(p, q, 6.56 - (k > 1 ? 0.5 + k * 0.12 : 0), 6.56 - (k > 1 ? 0.5 + k * 0.12 : 0), k < 2 ? (k ? 0.27 : -0.27) : 0.05, L * (0.013 + 0.02 * R(i, k)), k === 2 ? 0.019 : 0.009);
      }
      if (over >= 0 && R(i, 9) < 0.42) { const q = lamps[over], n = 1 + Math.floor(R(i, 5) * 3); for (let k = 0; k < n; k++) put(p, q, 6.75 - k * 0.2, 6.6 - k * 0.25, 0, 0.35 + 0.6 * R(i, k + 20), k ? 0.008 : 0.014); }
    });
    this.all = new Float32Array(S); this.x = this.z = 1e9;
    const N = 9, pos = new Float32Array((N + 1) * 6), idx = [];
    for (let i = 0; i <= N; i++) { pos.set([i / N, -1, 0, i / N, 1, 0], i * 6); if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    this.max = Math.min(6000, this.all.length / 8); this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(this.max * 8), 8).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.buf, 3, 0)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.buf, 3, 3)); g.setAttribute('aS', new THREE.InterleavedBufferAttribute(this.buf, 2, 6));
    const m = new THREE.MeshBasicMaterial({ color: 0x15161a, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'overhead-cables';
    m.onBeforeCompile = (sh) => {
      // a ribbon that faces the eye, never thinner than a pixel: farther away it fades instead
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aA, aB;\nattribute vec2 aS;\nvarying float vFade;')
        .replace('#include <project_vertex>', `float _t = position.x;
vec3 _w = mix(aA, aB, _t) - vec3(0.0, aS.x * 4.0 * _t * (1.0 - _t), 0.0), _d = aB - aA - vec3(0.0, aS.x * 4.0 * (1.0 - 2.0 * _t), 0.0), _e = _w - cameraPosition;
float _far = length(_e), _px = _far * 0.00085, _r = max(aS.y, _px);
vFade = min(1.0, aS.y / _px) * (1.0 - smoothstep(${(VIEW * 0.6).toFixed(1)}, ${(VIEW * 0.95).toFixed(1)}, _far));
_w += normalize(cross(_d, _e)) * position.y * _r;
vec4 mvPosition = viewMatrix * vec4(_w, 1.0);
gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <map_fragment>', 'diffuseColor.a = vFade * 0.92;');
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'OverheadCables'; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.count = this.all.length / 8;
  }

  update(x, z) {
    if (Math.abs(x - this.x) < STEP && Math.abs(z - this.z) < STEP) return;
    this.x = x; this.z = z; const A = this.all, out = this.buf.array; let n = 0;
    for (let i = 0; i < A.length && n < this.max; i += 8) {
      const dx = (A[i] + A[i + 3]) / 2 - x, dz = (A[i + 2] + A[i + 5]) / 2 - z; if (dx * dx + dz * dz > (VIEW + STEP) ** 2) continue;
      for (let k = 0; k < 8; k++) out[n * 8 + k] = A[i + k]; n++;
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; this.buf.needsUpdate = true;
  }
}
