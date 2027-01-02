// Building kit of the places (src/sights.js): walls with real openings, columns, mouldings, steps, domes, letters, flags, doves.
// A place is drawn in metres round its own centre, front to +z, floor at 0; meshes are merged by material. The materials are the
// same for all places, so a new place costs geometry and no new shaders.
import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { clad, Skin, flat } from './cladding.js';
import { worldMat, squareMaterials, inset } from './alatoo.js';
import { GLOW } from './heroes.js';
import { WASH_PARS, washUniforms } from './wallWash.js';
import { windowRooms, windowGlass } from './shopGlass.js';
import { lifted } from './terrain.js';
import { LITE, fit } from './phoneMem.js';

export const TAU = Math.PI * 2, WHITE = 0xffffff, GY = SIDEWALK_Y;
const f = (v) => Number(v).toFixed(3), v0 = new THREE.Vector3(), n0 = new THREE.Vector3();
export const ringOf = (x0, z0, x1, z1) => [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];           // front side first, outwards on every side
export const circle = (x, z, r, n = 40, k = 1) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * TAU) * r * k, z + Math.sin(i / n * TAU) * r]);
export const rnd = (a, b = 1) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

const nightly = (m, key, glsl, chunk = '#include <emissivemap_fragment>') => {
  m.onBeforeCompile = (s) => { s.uniforms.uNight = shared0.uNight; s.uniforms.uTime = shared0.uTime; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform float uTime;').replace(chunk, chunk === '#include <opaque_fragment>' ? `${glsl}\n${chunk}` : `${chunk}\n${glsl}`); };
  m.customProgramCacheKey = () => `kit-${key}`; return m;
};
let M = null, shared0 = null;
export function kitMaterials(shared) {
  if (M) return M; shared0 = shared; const sq = squareMaterials(shared);
  const W = (o) => ({ y0: GY, glow: GLOW, pars: WASH_PARS, uniforms: washUniforms(o) }), warm = { per: 5.2, power: 0.56, col: [1, 0.80, 0.56], reach: 0.17 };
  const stone = { w: 1.2, h: 0.6, shift: 0.5, joint: 0.003, bevel: 0.009, dark: 0.42, tones: [0xcfcdc7, 0xdedcd6, 0xbfbdb7], rare: 0.05, grain: 0.18, gloss: [0.36, 0.56], tilt: 0.014, streak: 0.4, bounce: 0.10, ...W(warm) };
  const plaster = { w: 2.4, h: 2.4, shift: 0, joint: 0.0001, bevel: 0.0001, dark: 0, tones: [0xd8d7d3, 0xdcdbd7, 0xd5d4d0], rare: 0, grain: 0.10, gloss: [0.80, 0.90], tilt: 0, streak: 0.55, bounce: 0.11, ...W({ ...warm, power: 0.30 }) };
  const roof = { w: 0.62, h: 2.4, shift: 0.5, joint: 0.006, bevel: 0.02, dark: 0.32, tones: [0xcfcfcf, 0xe0e0e0, 0xc2c2c2], rare: 0.06, grain: 0.10, gloss: [0.34, 0.50], tilt: 0.03, streak: 0, ...W({ per: 4, power: 0.34, col: [1, 0.82, 0.60], reach: 0.2 }), bounce: 0.06, code: 'c *= 1.0 - 0.18 * smoothstep(0.5, 0.85, vnoise(vec2(P.x * 2.1, P.y * 0.3)));' };
  const granite = { w: 1.2, h: 0.6, shift: 0.5, tones: [0x8f8d8b, 0xa9a7a4, 0x777573], grain: 1, gloss: [0.18, 0.34], tilt: 0.01, streak: 0.2, foot: 0.25, bounce: 0.08, ...W({ ...warm, power: 0.34 }) };
  const step = { w: 1.5, h: 0.6, shift: 0.5, tones: [0x94908b, 0xaca8a2, 0x7f7b76], rare: 0.1, grain: 1, gloss: [0.42, 0.62], streak: 0, bounce: 0.12, glow: 'gl += vec3(1.0, 0.76, 0.50) * 0.16;' };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  M = {
    stone: clad(shared, 'k-stone', stone), stoneA: clad(shared, 'k-stoneA', { ...stone, attr: true, w: 1.6, h: 0.9, shift: 0 }),
    plaster: clad(shared, 'k-plaster', plaster), plasterA: clad(shared, 'k-plasterA', { ...plaster, attr: true }),
    granite: clad(shared, 'k-granite', granite), step: clad(shared, 'k-step', step), roof: clad(shared, 'k-roof', { ...roof, attr: true }, { metalness: 0.3 }),
    paint: sq.painted, bronze: sq.bronze, water: sq.water, flowers: sq.flowers,
    metal: std({ vertexColors: true, metalness: 0.68, roughness: 0.38 }),
    gold: nightly(std({ color: 0xdca62c, metalness: 0.9, roughness: 0.24, envMapIntensity: 1.3, side: THREE.DoubleSide }), 'gold', 'totalEmissiveRadiance += vec3(1.0, 0.60, 0.16) * 0.24 * uNight;'),
    // things lit from inside: colour of the vertex, dim by day
    lamp: nightly(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 'lamp', 'outgoingLight *= mix(0.62, 2.3, uNight);', '#include <opaque_fragment>'),
    hall: nightly(std({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), 'hall', 'totalEmissiveRadiance += vColor.rgb * mix(vec3(0.05), vec3(0.95, 0.66, 0.38), uNight);'),
    pane: new THREE.MeshPhysicalMaterial({ color: 0x3d4a50, metalness: 0.3, roughness: 0.04, transparent: true, opacity: 0.44, envMapIntensity: 1.7, depthWrite: false, side: THREE.DoubleSide }),
    win: std({ name: 'glass' }), shop: std({ name: 'glass' }), cloth: clothMat(shared), flag: flagMat(shared),
  };
  return M;
}
// a sheet of cloth on a mast: aS.x metres from the mast, aS.y phase
const waveV = { vhead: 'attribute vec2 aS; varying vec2 vS;', head: 'varying vec2 vS;', vpos: `#include <begin_vertex>
vS = aS; { vec3 wn0 = normalize(objectNormal), sd = normalize(cross(vec3(0.0, 1.0, 0.0), wn0)); float q = aS.x, ph = uTime * 3.4 + aS.y; transformed += wn0 * (sin(q * 2.6 - ph + position.y * 0.6) * 0.13 + sin(q * 5.3 - ph * 1.6) * 0.05) * min(1.0, q * 1.2); transformed.y -= 0.10 * q * q * 0.5 + 0.03 * sin(q * 3.0 - ph) * q; }` };
const clothMat = (shared) => worldMat(shared, 'k-cloth', { vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }, 'diffuseColor.rgb *= 0.78 + 0.34 * sin(vS.x * 2.6 - uTime * 3.4 - vS.y);', { ...waveV, dry: true, emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.25 * uNight);' });
// the state flag for small masts: red, a sun of forty rays, the tunduk; uv comes in the vertex colour (r, g)
const flagMat = (shared) => worldMat(shared, 'k-flag', { vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }, `vec2 fq = (vColor.rg - 0.5) * vec2(5.0, 3.0); float fr0 = length(fq), fa0 = atan(fq.y, fq.x), aaf = fwidth(fr0) + 1e-4;
float ray = 1.0 - smoothstep(-aaf, aaf, fr0 - mix(0.62, 0.93, 1.0 - abs(fract(fa0 / 0.15708) - 0.5) * 2.0)); vec3 fy = vec3(1.0, 0.62, 0.0), fc = mix(vec3(0.78, 0.012, 0.02), fy, ray);
float hoop = 1.0 - smoothstep(0.035, 0.035 + aaf, abs(fr0 - 0.47)); vec2 fd = vec2(fq.x + fq.y, fq.x - fq.y) * 0.7071; float bars = 0.0; for (int i = -1; i <= 1; i++) { bars = max(bars, 1.0 - smoothstep(0.02, 0.02 + aaf, abs(fd.x + float(i) * 0.13 - fd.y * fd.y * 0.35 + 0.05))); bars = max(bars, 1.0 - smoothstep(0.02, 0.02 + aaf, abs(fd.y + float(i) * 0.13 - fd.x * fd.x * 0.35 + 0.05))); }
fc = mix(fc, vec3(0.78, 0.012, 0.02), max(hoop, bars * step(fr0, 0.45))); diffuseColor.rgb = fc * (0.78 + 0.34 * sin(vS.x * 2.6 - uTime * 3.4 - vS.y));`, { ...waveV, dry: true, emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (0.05 + 0.30 * uNight);' });

class Sk extends Skin {
  constructor(o) { super(); this.o = o; }
  quad(a, b, c, d, hex, s, N) {
    const T = this.o.T; if (T) { const P = (p) => v0.set(...p).applyMatrix4(T).toArray(); [a, b, c, d] = [P(a), P(b), P(c), P(d)]; if (N) N = N.map((n) => n0.set(...n).transformDirection(T).toArray()); }
    super.quad(a, b, c, d, hex, s, N);
  }
  add(g, hex, m) { const T = this.o.T; return super.add(g, hex, T ? (m ? T.clone().multiply(m) : T) : m); }
  // a flat shape in the plane z, front to +z, with holes
  poly(ring, z, hex = WHITE, holes = []) {
    const V = (r) => r.map((p) => new THREE.Vector2(p[0], p[1])), area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), o = area(ring) > 0 ? ring : [...ring].reverse(), hs = holes.map((h) => (area(h) < 0 ? h : [...h].reverse())), pts = [...o, ...hs.flat()], g = new THREE.BufferGeometry(), v = [], n = [];
    for (const t of THREE.ShapeUtils.triangulateShape(V(o), hs.map(V))) for (const i of t) { v.push(pts[i][0], pts[i][1], z); n.push(0, 0, 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); this.add(g, hex);
  }
  flat(ring, y, hex = WHITE, holes = []) { const t = new Skin(); flat(t, ring, y, holes); if (t.empty) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(t.n, 3)); this.add(g, hex); }
  cyl(r0, r1, h, x, y, z, hex, n = 12) { return this.add(new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y + h / 2, z), hex); }
  ball(r, x, y, z, hex, n = 12, k = 1) { return this.add(new THREE.SphereGeometry(r, n, Math.max(6, n * 0.7 | 0)).scale(1, k, 1).translate(x, y, z), hex); }
  rod(a, b, r, hex, n = 6) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(); return this.add(new THREE.CylinderGeometry(r, r, l, n), hex, new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).setPosition(A.add(B).multiplyScalar(0.5))); }
}

// the outline of an opening from its bottom middle: arch 0 = straight, 1 = round, 2 = pointed
export function outline(w, h, arch = 0, n = 7) {
  const r = w / 2; if (!arch) return [[-r, 0], [r, 0], [r, h], [-r, h]]; const p = [[-r, 0], [r, 0]];
  if (arch === 1) for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * Math.PI; p.push([Math.cos(a) * r, h - r + Math.sin(a) * r]); }
  else { const R = w * 0.78, e = Math.acos((R - r) / R), top = Math.sin(e) * R; for (let i = 0; i <= n; i++) { const a = i / n * e; p.push([r - R + Math.cos(a) * R, h - top + Math.sin(a) * R]); } for (let i = n - 1; i >= 0; i--) { const a = i / n * e; p.push([R - r - Math.cos(a) * R, h - top + Math.sin(a) * R]); } }
  return p;
}

export class Place {
  constructor(builder, name, x, z, yaw = 0) {
    Object.assign(this, { b: builder, name, X: x, Z: z, yaw, far: {}, close: {}, own: {}, T: null, words: [], ticks: [], root: new THREE.Group(), extra: [] }); this.root.name = name;
    this.M = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, GY, z); this.shared = builder.shared; this.mats = kitMaterials(builder.shared); this.phys = builder.physics;
  }
  s(k) { return this.far[k] ??= new Sk(this); }          // seen from afar
  n(k) { return this.close[k] ??= new Sk(this); }        // small things, gone after 260 m
  rest() { return this.b.data?.start && this.hurry ? null : new Promise((r) => { setTimeout(r, 0); }); }
  in(T, fn) { const was = this.T; this.T = was ? was.clone().multiply(T) : T; fn(); this.T = was; }
  at(x, y, z, yaw = 0) { return new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z); }
  spin(n, r, fn, a0 = 0, x = 0, z = 0) { for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; this.in(this.at(x + Math.sin(a) * r, 0, z + Math.cos(a) * r, a), () => fn(i, a)); } }
  w(x, z, y = 0) { v0.set(x, y, z); if (this.T) v0.applyMatrix4(this.T); v0.applyMatrix4(this.M); return [v0.x, v0.z, v0.y]; }
  turn(yaw = 0) { const e = this.T?.elements; return yaw + this.yaw + (e ? Math.atan2(e[8], e[10]) : 0); }

  // --- what stops feet and wheels
  solid(x, z, sx, sz, top = 4, yaw = 0, bottom = 0) { const [a, b] = this.w(x, z); this.phys.addBox(a, b, sx, sz, this.turn(yaw), GY + top, bottom ? GY + bottom : 0); }
  post(x, z, r, top = 6) { const [a, b] = this.w(x, z); this.phys.addCircle(a, b, r, GY + top); }
  deck(ring, h, a = null, u = [1, 0], L = 0.01, run = 0.01) { const R = ring.map(([x, z]) => this.w(x, z).slice(0, 2)), A = a ? this.w(...a).slice(0, 2) : R[0], c = Math.cos(this.turn()), s = Math.sin(this.turn()); this.phys.addPlatform?.(R, h, A, [u[0] * c + u[1] * s, -u[0] * s + u[1] * c], L, run); }
  light(x, y, z, color = 0xffd9a0, k = 14) { const [a, b] = this.w(x, z); this.b.lampSpots.push({ x: a, y: GY + y, z: b, color, intensity: k }); }

  // --- a wall from a to b, front to the right hand of the walker... seen from the front a is on the left
  // rows: { y, h, w, bays, arch, depth, glass: 'win' | 'pane' | 'none' | skin name, sill, trim, only(i) }
  facade(a, b, { y0 = 0, y1, mat = 'stone', hex = WHITE, bays = 1, m = 0, rows = [], trim = null, sill = null, depth = 0.24 } = {}) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), W = this.s(mat), R = [...rows].sort((p, q) => p.y - q.y), T = this.at(a[0], 0, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]));
    this.in(T, () => {
      const Q = (x0, x1, ya, yb) => { if (x1 - x0 > 0.001 && yb - ya > 0.001) W.quad([x0, ya, 0], [x1, ya, 0], [x1, yb, 0], [x0, yb, 0], hex); };
      if (!R.length) { Q(0, L, y0, y1); return; }
      R.forEach((r, k) => {
        const ya = k ? (R[k - 1].y + R[k - 1].h + r.y) / 2 : y0, yb = k < R.length - 1 ? (r.y + r.h + R[k + 1].y) / 2 : y1, n = r.bays ?? bays, mm = r.m ?? m, P = (L - 2 * mm) / n, hole = outline(r.w, r.h, r.arch), d = r.depth ?? depth, tr = r.trim === undefined ? trim : r.trim, sl = r.sill === undefined ? sill : r.sill, g = r.glass ?? 'win';
        Q(0, mm, ya, yb); Q(L - mm, L, ya, yb);
        for (let i = 0; i < n; i++) {
          const x = mm + (i + 0.5) * P; if (r.only && !r.only(i, n)) { Q(x - P / 2, x + P / 2, ya, yb); continue; }
          const o = hole.map(([u, v]) => [x + u, r.y + v]); W.poly([[x - P / 2, ya], [x + P / 2, ya], [x + P / 2, yb], [x - P / 2, yb]], 0, hex, [o]);
          o.forEach((p, j) => { const q = o[(j + 1) % o.length]; W.quad([...p, 0], [...q, 0], [...q, -d], [...p, -d], shade(hex, j ? 0.80 : 0.92)); });
          if (g !== 'none') this.s(g).poly(o, -d, r.tint ?? WHITE);
          if (tr) { const { w: t = 0.16, d: e = 0.07, hex: c = hex, mat: tm = mat } = tr, big = outline(r.w + 2 * t, r.h + t, r.arch).map(([u, v]) => [x + u, r.y + v]), S = this.n(tm); S.poly(big, e, c, [o]); big.forEach((p, j) => { if (!j) return; const q = big[(j + 1) % big.length]; S.quad([...p, e], [...p, 0], [...q, 0], [...q, e], shade(c, 0.9)); }); o.forEach((p, j) => { if (!j) return; const q = o[(j + 1) % o.length]; S.quad([...p, e], [...q, e], [...q, 0], [...p, 0], shade(c, 0.85)); }); }
          if (sl) this.n(sl.mat ?? mat).box(r.w + 0.36, 0.09, 0.22, x, r.y - 0.045, 0.08, sl.hex ?? hex);
        }
      });
    });
  }
  // a moulding round a closed line: profile of [out, up] from below to above; cap = the roof on it
  mould(ring, y, prof, mat = 'stone', hex = WHITE, cap = false, skin = this.s(mat)) {
    const at = prof.map(([o]) => (Math.abs(o) < 1e-4 ? ring : inset(ring, -o)));
    for (let k = 0; k + 1 < prof.length; k++) for (let i = 0, l = 0; i < ring.length; i++) { const j = (i + 1) % ring.length, A = at[k][i], B = at[k][j], C = at[k + 1][j], D = at[k + 1][i], ya = y + prof[k][1], yb = y + prof[k + 1][1], w = Math.hypot(B[0] - A[0], B[1] - A[1]), e = Math.hypot(yb - ya, prof[k + 1][0] - prof[k][0]); skin.quad([A[0], ya, A[1]], [B[0], ya, B[1]], [C[0], yb, C[1]], [D[0], yb, D[1]], yb <= ya + 0.001 && prof[k + 1][0] > prof[k][0] ? shade(hex, 0.7) : hex, [[l, 0], [l + w, 0], [l + w, e], [l, e]]); l += w; }
    if (cap) this.s(cap === true ? mat : cap).flat(at.at(-1), y + prof.at(-1)[1], cap === true ? hex : 0x8b8b88);
  }
  cornice(ring, y, d = 0.6, h = 0.7, mat = 'stone', hex = WHITE, cap = false) { this.mould(ring, y, [[0, 0], [d * 0.22, h * 0.10], [d * 0.22, h * 0.32], [d * 0.62, h * 0.40], [d * 0.62, h * 0.62], [d, h * 0.72], [d, h], [0, h + 0.03]], mat, hex, cap); }
  slab(ring, y0, y1, mat = 'granite', hex = WHITE) { this.mould(ring, 0, [[0, y0], [0, y1]], mat, hex, true); }

  // a body turned round the axis: profile of [radius, height]
  lathe(k, x, y, z, prof, { n = 40, hex = WHITE, seams = 0, a0 = 0, a1 = TAU, near = false } = {}) {
    const S = near ? this.n(k) : this.s(k), L = [0]; for (let i = 1; i < prof.length; i++) L.push(L[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1])); const R = Math.max(...prof.map((p) => p[0])), W = seams ? seams * 0.62 : R * (a1 - a0);
    const P = (j) => { const q = Math.min(prof.length - 1.0001, Math.max(0, j)), m = Math.floor(q), t = q - m; return [prof[m][0] + (prof[m + 1][0] - prof[m][0]) * t, prof[m][1] + (prof[m + 1][1] - prof[m][1]) * t]; };
    // corners sharper than 35 degrees stay corners
    let from = 0; const run = (i0, i1) => S.sheet(n, i1 - i0, (i, j) => { const [r, h] = P(i0 + Math.min(i1 - i0 - 0.001, Math.max(0.001, j))), a = a0 + i / n * (a1 - a0); return [x + Math.sin(a) * r, y + h, z + Math.cos(a) * r]; }, { hex, smooth: true, s: (i, j) => [i / n * W, L[i0 + j]] });
    for (let i = 1; i < prof.length; i++) { const last = i === prof.length - 1, A = Math.atan2(prof[i][1] - prof[i - 1][1], prof[i][0] - prof[i - 1][0]), B = last ? 9 : Math.atan2(prof[i + 1][1] - prof[i][1], prof[i + 1][0] - prof[i][0]); if (last || Math.abs(Math.atan2(Math.sin(A - B), Math.cos(A - B))) > 0.6) { run(from, i); from = i; } }
  }
  dome(k, x, y, z, R, H = R, o = {}) { const n = o.rings ?? 12; this.lathe(k, x, y, z, Array.from({ length: n + 1 }, (_, i) => [Math.max(0.02, R * Math.cos(i / n * Math.PI / 2)), H * Math.sin(i / n * Math.PI / 2)]), { n: 48, seams: Math.max(12, Math.round(R * 6)), ...o }); }
  // the bulb of a church dome on its neck, r = widest radius; ends with a ball and a cross
  onion(k, x, y, z, r, { hex = WHITE, cross = 1, n = 28 } = {}) {
    this.lathe(k, x, y, z, [[0.70, 0], [0.86, 0.22], [0.97, 0.50], [1, 0.76], [0.95, 1.04], [0.82, 1.32], [0.62, 1.60], [0.40, 1.86], [0.22, 2.10], [0.11, 2.34], [0.05, 2.56]].map(([a, b]) => [a * r, b * r]), { n, hex, seams: 20 });
    if (cross) this.cross(x, y + 2.5 * r, z, cross * r * 1.5);
  }
  cross(x, y, z, h) { const G = this.s('gold'), t = h * 0.05; G.ball(h * 0.11, x, y + h * 0.06, z, WHITE, 12); G.box(t, h, t, x, y + h * 0.6, z); G.box(h * 0.52, t, t, x, y + h * 0.78, z); G.box(h * 0.26, t, t, x, y + h * 0.95, z); G.add(new THREE.BoxGeometry(h * 0.34, t, t).rotateZ(0.45).translate(x, y + h * 0.42, z)); }

  column(x, z, y, h, r, { hex = WHITE, flutes = 20, cap = 'ionic', mat = 'stoneA', base = 'granite', solid = true } = {}) {
    const S = this.s(mat), n = flutes ? flutes * 3 : 28, hb = r * 0.75, hc = r * (cap === 'leaf' ? 2.3 : 1.0), hs = h - hb - hc;
    S.sheet(n, 6, (i, j) => { const t = Math.min(1, Math.max(0, j / 6)), a = i / n * TAU, R = r * (1 - 0.15 * t * t) * (flutes ? 1 - 0.065 * Math.abs(Math.sin(a * flutes / 2)) ** 0.5 * -1 - 0.065 : 1); return [x + Math.sin(a) * R, y + hb + hs * j / 6, z + Math.cos(a) * R]; }, { hex, smooth: true, s: (i, j) => [i / n * TAU * r, y + hs * j / 6] });
    this.lathe(mat, x, y, z, [[1.36, 0.2], [1.40, 0.34], [1.34, 0.46], [1.14, 0.52], [1.14, 0.58], [1.22, 0.66], [1.0, 0.75]].map(([a, b]) => [a * r, b * r]), { n: 24, hex }); this.s(base).box(r * 2.9, r * 0.22, r * 2.9, x, y + r * 0.11, z, hex);
    const R = r * 0.85, yc = y + h - hc;
    if (cap === 'leaf') { this.lathe(mat, x, yc, z, [[R, 0], [R * 1.12, r * 0.1], [R * 1.02, r * 0.22], [R * 1.06, r * 1.4], [R * 1.42, r * 2.0]], { n: 20, hex: shade(hex, 0.86) }); const N = this.n('plaster'); for (let q = 0; q < 2; q++) for (let i = 0; i < 8; i++) { const a = (i + q * 0.5) / 8 * TAU, w = r * 0.36, y1 = yc + r * (0.2 + q * 0.55), hh = r * 0.95; this.in(this.at(x + Math.sin(a) * R * 1.06, y1, z + Math.cos(a) * R * 1.06, a), () => { N.quad([-w, 0, 0], [w, 0, 0], [w * 0.8, hh * 0.75, r * 0.10], [-w * 0.8, hh * 0.75, r * 0.10], hex); N.quad([-w * 0.8, hh * 0.75, r * 0.10], [w * 0.8, hh * 0.75, r * 0.10], [w * 0.4, hh, r * 0.42], [-w * 0.4, hh, r * 0.42], hex); N.quad([w * 0.4, hh, r * 0.42], [-w * 0.4, hh, r * 0.42], [-w * 0.3, hh * 0.84, r * 0.46], [w * 0.3, hh * 0.84, r * 0.46], hex); }); } for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; N.add(new THREE.TorusGeometry(r * 0.22, r * 0.09, 6, 14).rotateY(Math.PI / 2 + a).translate(x + Math.sin(a) * R * 1.55, yc + r * 1.85, z + Math.cos(a) * R * 1.55), hex); } }
    else { this.lathe(mat, x, yc, z, [[R, 0], [R * 1.08, r * 0.08], [R, r * 0.16], [R * 1.05, r * 0.4], [R * 1.4, r * 0.72]], { n: 24, hex }); if (cap === 'ionic') for (const s of [-1, 1]) { const N = this.n('plaster'); N.add(new THREE.CylinderGeometry(r * 0.36, r * 0.36, r * 1.9, 16).rotateX(Math.PI / 2).translate(x + s * R * 1.25, yc + r * 0.42, z), hex); for (const e of [-1, 1]) N.add(new THREE.TorusGeometry(r * 0.26, r * 0.07, 6, 16).translate(x + s * R * 1.25, yc + r * 0.42, z + e * r * 0.95), hex); } }
    this.s(mat === 'stoneA' ? 'stone' : 'plaster').box(r * 2.7, r * 0.28, r * 2.7, x, y + h - r * 0.14, z, hex); if (solid) this.post(x, z, r * 1.25, y + h);
  }

  // steps down to +z from the edge of a floor of height h; the floor itself is `ring`
  steps(x, z, w, h, { n = Math.round(h / 0.15), run = 0.34, ring = null, hex = WHITE, cheeks = 0, mat = 'step', rail = false } = {}) {
    const S = this.s(mat), N = this.n(mat), R = h / n; for (let k = 0; k < n; k++) { const y = h - k * R, d = (k + 1) * run; S.quad([x - w / 2, y - R, z + d], [x + w / 2, y - R, z + d], [x + w / 2, y, z + d], [x - w / 2, y, z + d], shade(hex, 0.84)); S.quad([x - w / 2, y, z + d], [x + w / 2, y, z + d], [x + w / 2, y, z + d - run], [x - w / 2, y, z + d - run], hex); N.box(w, 0.035, 0.035, x, y - 0.0175, z + d + 0.01, shade(hex, 1.12)); for (const s of [-1, 1]) S.quad([x + s * w / 2, 0, z + d - (s > 0 ? 0 : run)], [x + s * w / 2, 0, z + d - (s > 0 ? run : 0)], [x + s * w / 2, y, z + d - (s > 0 ? run : 0)], [x + s * w / 2, y, z + d - (s > 0 ? 0 : run)], hex); }
    this.deck(ring || [[x - w / 2, z - 0.5], [x + w / 2, z - 0.5], [x + w / 2, z], [x - w / 2, z]], h, [x - w / 2, z], [1, 0], w, n * run);
    if (cheeks) for (const s of [-1, 1]) { this.s('granite').box(cheeks, h + 0.12, n * run + 0.2, x + s * (w / 2 + cheeks / 2), (h + 0.12) / 2, z + n * run / 2 + 0.1, hex); this.solid(x + s * (w / 2 + cheeks / 2), z + n * run / 2 + 0.1, cheeks, n * run + 0.2, h + 0.5); }
    if (rail) for (const q of rail === true ? [-w / 2 + 0.3, w / 2 - 0.3] : rail) { const G = this.n('metal'); G.rod([x + q, h + 0.92, z], [x + q, 0.92, z + n * run], 0.028, 0xb9bcbe); for (let k = 0; k <= 3; k++) G.rod([x + q, h * (1 - k / 3) - 0.02, z + n * run * k / 3], [x + q, h * (1 - k / 3) + 0.92, z + n * run * k / 3], 0.022, 0xb9bcbe); }
  }
  fence(pts, { h = 1.6, gap = 0.16, hex = 0x2b2d2f, post = 3, tip = false, base = 0, solid = true } = {}) {
    const G = this.n('metal'), F = this.s('metal'); for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / gap)), m = Math.max(1, Math.round(l / post)), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      this.in(this.at(a[0], 0, a[1], yaw), () => { for (const y of [base + 0.14, h - 0.16]) F.box(l, 0.04, 0.03, l / 2, y, 0, hex); for (let k = 0; k <= n; k++) { G.box(0.018, h - base - 0.06, 0.018, l * k / n, (h + base) / 2, 0, hex); if (tip) G.add(new THREE.ConeGeometry(0.03, 0.12, 4).translate(l * k / n, h + 0.03, 0), tip); } for (let k = 0; k <= m; k++) F.box(0.09, h + 0.1, 0.09, l * k / m, (h + 0.1) / 2, 0, hex); if (base) this.s('stone').box(l, base, 0.3, l / 2, base / 2, 0, 0xd8d6d0); if (solid) this.solid(l / 2, 0, l, 0.2, h); }); }
  }
  mast(x, z, h, { state = false, hex = 0xc8102e, w = 2.4, H = 1.45, yaw = 0.5, r = 0.05 } = {}) {
    this.s('metal').cyl(r * 0.6, r, h, x, 0, z, 0xd7dadc, 8); this.s('gold').ball(r * 1.7, x, h + r, z, WHITE, 8); this.post(x, z, r + 0.05, h);
    const S = this.s(state ? 'flag' : 'cloth'), n = 10, ph = rnd(x, z) * 6, c = new THREE.Color(); this.in(this.at(x, 0, z, yaw), () => { for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const q = (a, b) => [a / n * w, h - 0.12 - H + b / 2 * H, 0], C = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], at = S.p.length / 3; S.quad(...C.map(([a, b]) => q(a, b)), hex, C.map(([a]) => [a / n * w, ph])); if (state) [0, 1, 2, 0, 2, 3].forEach((k, m) => { const [a, b] = C[k]; S.c.splice((at + m) * 3, 3, a / n, b / 2, 0); }); } });
  }

  // --- letters and pictures: one sheet for the whole place. deep: raised letters
  word(str, x, y, z, h, { yaw = 0, color = '#e2b64a', back = null, deep = 0.10, font = 'bold 100px "Arial Narrow", Arial, sans-serif', fit = 0, pitch = 0 } = {}) {
    const g = Place.pen(), lines = str.split('\n'); g.font = font; const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 24, H = lines.length * 112 + 8, k = h / 100, W = fit || w * k;
    this.words.push({ pw: w, ph: H, T: this._word(x, y, z, yaw, pitch), w: W, h: H * k, deep, draw: (c) => { if (back) { c.fillStyle = back; c.fillRect(0, 0, w, H); } c.font = font; c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach((l, i) => c.fillText(l, w / 2, 62 + i * 112)); } });
  }
  picture(pw, ph, draw, x, y, z, w, h, { yaw = 0, pitch = 0 } = {}) { this.words.push({ pw, ph, T: this._word(x, y, z, yaw, pitch), w, h, deep: 0, draw }); }
  _word(x, y, z, yaw, pitch) { const m = this.at(x, y, z, yaw); if (pitch) m.multiply(new THREE.Matrix4().makeRotationX(pitch)); return this.T ? this.T.clone().multiply(m) : m; }
  static pen() { return Place._pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true }); }
  _letters() {
    if (!this.words.length) return null; const L = [...this.words].sort((a, b) => b.ph - a.ph), S = Math.max(2048, ...L.map((q) => q.pw + 8)); let x = 4, y = 4, row = 0;
    for (const q of L) { if (x + q.pw + 4 > S) { x = 4; y += row + 6; row = 0; } q.x = x; q.y = y; x += q.pw + 6; row = Math.max(row, q.ph); } const Hh = Math.ceil((y + row + 4) / 64) * 64, c = document.createElement('canvas'); c.width = S; c.height = Hh; const g = c.getContext('2d');
    const pos = [], uv = [], col = [], nor = []; for (const q of L) { g.save(); g.translate(q.x, q.y); g.beginPath(); g.rect(0, 0, q.pw, q.ph); g.clip(); q.draw(g); g.restore(); const n = q.deep ? 4 : 1; for (let i = 0; i < n; i++) { const zz = q.deep * (i + 1) / n, t = i === n - 1 ? 1 : 0.32, A = [[-q.w / 2, -q.h / 2], [q.w / 2, -q.h / 2], [q.w / 2, q.h / 2], [-q.w / 2, q.h / 2]], N = n0.set(0, 0, 1).transformDirection(q.T).toArray(); for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...v0.set(A[k][0], A[k][1], zz).applyMatrix4(q.T).toArray()); nor.push(...N); col.push(t, t, t); uv.push((q.x + (k === 1 || k === 2 ? q.pw : 0)) / S, 1 - (q.y + (k < 2 ? q.ph : 0)) / Hh); } } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const t = new THREE.CanvasTexture(fit(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = nightly(new THREE.MeshStandardMaterial({ map: t, vertexColors: true, alphaTest: 0.4, roughness: 0.45, metalness: 0.15 }), 'words', 'totalEmissiveRadiance += diffuseColor.rgb * vColor.r * (0.06 + 0.95 * uNight);'); const o = new THREE.Mesh(geo.applyMatrix4(this.M), m); o.name = `${this.name}_words`; return o;
  }

  // a part that moves by itself: drawn round its own 0, hangs in a group at a point of the world
  part(x, y, z, draw) {
    const g = new THREE.Group(), q = new Place(this.b, 'part', 0, 0); q.own = this.own; q.M.identity(); draw(q); for (const [k, sk] of [...Object.entries(q.far), ...Object.entries(q.close)]) if (!sk.empty) g.add(sk.mesh(this.own[k] || this.mats[k], `Part_${k}`, !['lamp', 'pane', 'hall', 'bulb'].includes(k)));
    const w = q._letters(); if (w) g.add(w); g.position.set(x, y, z); this.root.add(g); return g;
  }
  tick(fn, r = 170) { this.ticks.push({ fn, r }); }
  mesh(g, mat, name = 'part') { const m = new THREE.Mesh(g.applyMatrix4(this.M), mat); m.name = `${this.name}_${name}`; this.root.add(m); return m; }

  finish(holder, { near = 260 } = {}) {
    const { root } = this, small = new THREE.Group(), dull = new Set(['lamp', 'pane', 'win', 'shop', 'hall', 'water']);
    const put = (set, to) => { for (const [k, sk] of Object.entries(set)) { if (sk.empty) continue; const m = sk.mesh(this.own[k] || this.mats[k], `${this.name}_${k}`, !dull.has(k)); m.geometry.applyMatrix4(this.M); m.geometry.computeBoundingSphere(); if (k === 'pane') m.renderOrder = 3; if (k === 'win' || k === 'shop') { m.updateMatrixWorld(true); if (windowRooms(m, 1, GY)) windowGlass(m.material, this.shared, k === 'shop'); } to.add(m); } };
    put(this.far, root); put(this.close, small); const w = this._letters(); if (w) { root.add(w); if (LITE) (this.b.sightWords ??= []).push({ m: w, x: this.X, z: this.Z }); }
    if (small.children.length) { const lod = new THREE.LOD(); lod.addLevel(small, 0); lod.addLevel(new THREE.Group(), near); lod.position.set(this.X, 0, this.Z); small.position.set(-this.X, 0, -this.Z); root.add(lod); }
    if (this.Z > 320) root.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && !/^Part_/.test(m.name) && !m.geometry.index) m.geometry = bendable(m.geometry); });   // the relief lifts points: long faces need some between their ends
    holder.add(root); for (const t of this.ticks) (this.b.sightTicks ??= []).push({ ...t, x: this.X, z: this.Z }); this.b.stats.landmarks++; this.b.stats.landmarksList.push(this.name); this.far = this.close = null; return root;
  }
}
// triangles longer than `max` metres are cut in two at the longest side until none is left
function bendable(g, max = 9) {
  const K = Object.entries(g.attributes), src = K.map(([, a]) => a.array), sz = K.map(([, a]) => a.itemSize), P = K.findIndex(([k]) => k === 'position'), out = K.map(() => []), n = src[P].length / 9, st = []; let cut = false;
  const get = (v) => src.map((a, k) => Array.from(a.subarray(v * sz[k], (v + 1) * sz[k]))), d = (a, b) => (a[P][0] - b[P][0]) ** 2 + (a[P][2] - b[P][2]) ** 2, half = (a, b) => a.map((q, k) => q.map((v, i) => (v + b[k][i]) / 2));
  for (let t = 0; t < n; t++) { st.push([get(t * 3), get(t * 3 + 1), get(t * 3 + 2)]); while (st.length) { const [a, b, c] = st.pop(), l = [d(a, b), d(b, c), d(c, a)], m = Math.max(...l); if (m <= max * max) { for (const v of [a, b, c]) v.forEach((q, k) => out[k].push(...q)); continue; } cut = true; const [A, B, D] = l[0] === m ? [a, b, c] : l[1] === m ? [b, c, a] : [c, a, b], h = half(A, B); st.push([A, h, D], [h, B, D]); } }
  if (!cut) return g; const r = new THREE.BufferGeometry(); K.forEach(([k, a], i) => r.setAttribute(k, new THREE.BufferAttribute(new a.array.constructor(out[i]), sz[i], a.normalized))); r.computeBoundingSphere(); return r;
}
const cc = new THREE.Color(); export const shade = (hex, k) => { cc.set(hex).multiplyScalar(k); cc.r = Math.min(1, cc.r); cc.g = Math.min(1, cc.g); cc.b = Math.min(1, cc.b); return cc.getHex(); };

// the shadow that gathers on the ground at the foot of a wall, for Plot.finish({ more }): [x, z, half x, half z, yaw]
export const footShade = (list, k = 0.42) => list.map(([x, z, a, b, yaw = 0]) => `{ vec2 fp = vW.xz - vec2(${f(x)}, ${f(z)}); fp = vec2(fp.x * ${f(Math.cos(yaw))} - fp.y * ${f(Math.sin(yaw))}, fp.x * ${f(Math.sin(yaw))} + fp.y * ${f(Math.cos(yaw))}); float fd = length(max(abs(fp) - vec2(${f(a)}, ${f(b)}), 0.0)); c *= 1.0 - ${f(k)} * exp(-fd / 1.3); }`).join('\n');
export const footGlow = (list, k = 0.34, far = 5) => list.map(([x, z, a, b, yaw = 0]) => `{ vec2 fp = vW.xz - vec2(${f(x)}, ${f(z)}); fp = vec2(fp.x * ${f(Math.cos(yaw))} - fp.y * ${f(Math.sin(yaw))}, fp.x * ${f(Math.sin(yaw))} + fp.y * ${f(Math.cos(yaw))}); gl += vec3(1.0, 0.76, 0.50) * ${f(k)} * exp(-length(max(abs(fp) - vec2(${f(a)}, ${f(b)}), 0.0)) / ${f(far)}); }`).join('\n');

// --- doves on the pavement: they peck, walk and go up all together when somebody comes close
let doveG = null, doveM = null;
function doveGeometry() {
  const p = [], w = [], c = [], add = (g, part, hex) => { g = g.index ? g.toNonIndexed() : g; const a = g.attributes.position.array, k = new THREE.Color(hex); for (let i = 0; i < a.length; i += 3) { p.push(a[i], a[i + 1], a[i + 2]); w.push(part); c.push(k.r, k.g, k.b); } };
  add(new THREE.SphereGeometry(1, 8, 6).scale(0.055, 0.052, 0.115).rotateX(-0.22).translate(0, 0.115, 0), 0, 0xffffff); add(new THREE.SphereGeometry(0.030, 7, 5).translate(0, 0.195, 0.105), 2, 0xe8e8ee); add(new THREE.ConeGeometry(0.009, 0.035, 4).rotateX(Math.PI / 2).translate(0, 0.19, 0.147), 2, 0x9a6a58); add(new THREE.CylinderGeometry(0.030, 0.045, 0.08, 7).rotateX(0.5).translate(0, 0.16, 0.085), 2, 0xf0f0f6); add(new THREE.BoxGeometry(0.06, 0.008, 0.10).rotateX(0.12).translate(0, 0.095, -0.15), 0, 0xd4d4dc);
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.008, 0.055, 0.008).translate(s * 0.02, 0.03, 0.01), 0, 0xb05a48); const t = [[0.03, 0.14, 0.06], [0.20, 0.14, 0.05], [0.03, 0.14, -0.08], [0.20, 0.14, 0.05], [0.18, 0.14, -0.07], [0.03, 0.14, -0.08], [0.20, 0.14, 0.05], [0.34, 0.14, -0.03], [0.18, 0.14, -0.07]]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute((s > 0 ? t : [...t]).flatMap(([x, y, z]) => [x * s, y, z]), 3)); add(g, s * 1.5, 0xe2e2ea); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1)); g.computeVertexNormals(); return g;
}
export class Doves {
  constructor(scene, shared, x, z, r, n = 26, { white = 0.5, clear = () => true } = {}) {
    doveG ??= doveGeometry(); if (!doveM) { doveM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }); doveM.customProgramCacheKey = () => 'kit-dove'; doveM.onBeforeCompile = (s) => { s.uniforms.uTime = shared.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aW; attribute vec2 aB; uniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
{ float up = aB.x, ph = aB.y; if (abs(aW) > 1.2 && abs(aW) < 1.8) { float s = sign(aW), d = abs(position.x); if (up < 0.5) { transformed = vec3(s * (0.045 + d * 0.06), 0.135 - d * 0.10, position.z * 0.9 - d * 0.35); } else { float b = sin(uTime * 21.0 + ph * 40.0) * 1.05 + 0.15; transformed = vec3(s * (0.03 + cos(b) * (d - 0.03)), 0.14 + sin(b) * (d - 0.03), position.z); } }
if (aW > 1.9 && up < 0.5) { float pk = smoothstep(0.55, 0.8, sin(uTime * (1.4 + ph) + ph * 30.0)) * (0.6 + 0.4 * sin(uTime * 11.0 + ph * 9.0)); transformed.y -= pk * 0.13; transformed.z += pk * 0.05; } }`); }; }
    const g = doveG.clone(); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); g.setAttribute('aB', this.b); this.m = new THREE.InstancedMesh(g, doveM, n); this.m.frustumCulled = false; this.m.name = 'Doves'; this.m.castShadow = false; scene.add(this.m); this.at = [x, z, r]; this.o = new THREE.Object3D();
    this.l = Array.from({ length: n }, (_, i) => { let a, d, X, Z, t = 0; do { a = rnd(i, x + t) * TAU; d = Math.sqrt(rnd(i + 5, z + t)) * r; X = x + Math.sin(a) * d; Z = z + Math.cos(a) * d; } while (!clear(X, Z) && ++t < 9); this.b.array[i * 2 + 1] = rnd(i, 3); const q = rnd(i, 8); this.m.setColorAt(i, new THREE.Color(q < white ? 0xf2f2f4 : q < 0.8 ? 0x7d8494 : 0x5a5f6c)); return { x: X, z: Z, hx: X, hz: Z, y: 0, yaw: rnd(i, 7) * TAU, fly: 0, sp: 0.8 + rnd(i, 4) * 0.5, k: rnd(i, 11) }; }); this.first = true; this.up = 0;
  }
  update(dt, P, ground, audio) {
    const [x, z, r] = this.at, d = Math.hypot(P.x - x, P.z - z), show = d < 130; this.m.visible = show; if (!show && !this.first) return; this.first = false; this.up -= dt;
    let near = 1e9; for (const q of this.l) if (!q.fly) near = Math.min(near, Math.hypot(q.x - P.x, q.z - P.z)); if (near < 3.4 && this.up <= 0) { this.up = 9 + Math.random() * 6; for (const q of this.l) if (!q.fly) q.fly = -0.02 - Math.random() * 0.35; for (let i = 0; i < 3; i++) setTimeout(() => audio?.play3d('step_grass_1', x, z, -8, 1.9 + i * 0.3), i * 90); }
    this.l.forEach((q, i) => {
      if (q.fly) { q.fly += dt * (q.fly < 0 ? 1 : q.sp / 9); if (q.fly > 0) { const t = Math.min(1, q.fly), a = t * TAU * (1.15 + q.k * 0.5) + q.k * 6, R = Math.sin(t * Math.PI) * (r * 0.8 + 9 + 8 * q.k), px = q.x, pz = q.z, e = Math.min(1, t * 6); q.x = q.hx + (Math.sin(a) - Math.sin(q.k * 6)) * R * e; q.z = q.hz + (Math.cos(a) - Math.cos(q.k * 6)) * R * e; q.y = Math.sin(Math.min(1, t * 1.02) * Math.PI) ** 0.6 * (7 + 7 * q.k); if (Math.hypot(q.x - px, q.z - pz) > 1e-4) q.yaw = Math.atan2(q.x - px, q.z - pz); if (t >= 1) { q.fly = 0; q.y = 0; q.x = q.hx; q.z = q.hz; } } }
      else if (Math.sin(this.up * 0.7 + q.k * 50) > 0.72) { const nx = q.x + Math.sin(q.yaw) * dt * 0.28, nz = q.z + Math.cos(q.yaw) * dt * 0.28; if (Math.hypot(nx - q.hx, nz - q.hz) > 1.6) q.yaw += dt * 3; else { q.x = nx; q.z = nz; } }
      this.b.array[i * 2] = q.fly > 0 ? 1 : 0; this.o.position.set(q.x, ground(q.x, q.z) + q.y, q.z); this.o.rotation.set(0, q.yaw, 0); this.o.updateMatrix(); this.m.setMatrixAt(i, this.o.matrix);
    }); this.m.instanceMatrix.needsUpdate = true; this.b.needsUpdate = true;
  }
}

// points of light that move by the clock in the vertex shader: confetti, drones, sparks. body: GLSL that sets p (local metres), k (brightness), c (colour) from aA, aB
export function sparks(shared, key, n, body, { size = 0.08, add = true, uniforms = {}, box = 60, square = false } = {}) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => rnd(i, 1.7)), 4)); g.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => rnd(i, 9.1)), 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), box);
  const m = lifted(new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime, uNight: shared.uNight, ...uniforms }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, vertexShader: `attribute vec4 aA; attribute vec4 aB; uniform float uTime; uniform float uNight; ${Object.keys(uniforms).map((u) => `uniform ${uniforms[u].type || 'float'} ${u};`).join(' ')} varying vec4 vC; varying float vR;
void main() { vec3 p = vec3(0.0), c = vec3(1.0); float k = 1.0, sz = 1.0; ${body} vC = vec4(c, k); vR = aA.x * 6.28 + uTime * (2.0 + 5.0 * aA.y); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(sz * ${f(size)} * projectionMatrix[1][1] * 420.0 / max(0.5, -mv.z), 1.5, 90.0); if (k < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `varying vec4 vC; varying float vR; void main() { vec2 q = gl_PointCoord - 0.5; ${square ? 'q = mat2(cos(vR), sin(vR), -sin(vR), cos(vR)) * q; q.y *= 1.4 + 1.8 * abs(sin(vR * 1.7)); if (max(abs(q.x), abs(q.y)) > 0.34) discard; gl_FragColor = vec4(vC.rgb * vC.a, 1.0);' : `float d = length(q), a = smoothstep(0.5, 0.0, d); a = a * a * 0.55 + smoothstep(0.17, 0.05, d); if (a < 0.01) discard; gl_FragColor = vec4(vC.rgb * a * vC.a, ${add ? '1.0' : 'a * vC.a'});`}
  #include <colorspace_fragment>
}` })); const o = new THREE.Points(g, m); o.name = `Sparks_${key}`; o.renderOrder = 6; return o;
}

// beams of searchlights: cones of light that sway, only in the dark. list: [x, y, z (local), colour, phase, lean]
export function beams(shared, list, { len = 70, r = 4.2 } = {}) {
  const p = [], a = [], c = [], n = 18, col = new THREE.Color();
  for (const [x, y, z, hex, ph, lean] of list) { col.set(hex); for (let i = 0; i < n; i++) for (const [q, t] of [[i, 0], [i + 1, 0], [i + 1, 1], [i, 0], [i + 1, 1], [i, 1]]) { p.push(x, y, z); a.push(q / n * TAU, t, ph, lean); c.push(col.r, col.g, col.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const m = lifted(new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime, uNight: shared.uNight }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 aC; attribute vec3 color; uniform float uTime; varying vec4 vC; varying float vE;
void main() { float yw = aC.z * 6.28 + uTime * 0.21 * (fract(aC.z * 7.0) > 0.5 ? 1.0 : -1.0), ln = aC.w * (0.55 + 0.45 * sin(uTime * 0.33 + aC.z * 20.0)); vec3 d = normalize(vec3(sin(yw) * ln, 1.0, cos(yw) * ln)), u = normalize(cross(d, vec3(0.0, 0.0, 1.0))), v = cross(d, u); vec3 rd = u * cos(aC.x) + v * sin(aC.x);
vec3 q = position + d * aC.y * ${f(len)} + rd * mix(0.32, ${f(r)}, aC.y); vec4 mv = modelViewMatrix * vec4(q, 1.0); vE = abs(dot(normalize(mat3(modelViewMatrix) * rd), normalize(-mv.xyz))); vC = vec4(color, 1.0 - aC.y); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uNight; varying vec4 vC; varying float vE; void main() { gl_FragColor = vec4(vC.rgb * vC.a * vC.a * vE * vE * vE * 0.20 * uNight, 1.0);
  #include <colorspace_fragment>
}` })); const o = new THREE.Mesh(g, m); o.name = 'Beams'; o.frustumCulled = false; o.renderOrder = 6; return o;
}
