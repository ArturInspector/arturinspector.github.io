import * as THREE from 'three';

// What the rules of details.js can put up. Every thing is a function that draws itself into a Mesher at the current frame
// (x along the wall, y up, z out of it); q = 1 is the far version. One Mesher = one mesh = one draw for a whole house.

const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const COL = Object.fromEntries(Object.entries({
  gas: 0xd9a514, gasOld: 0xb58f2e, gasBlue: 0x5f86a0, red: 0xa82a1e, steel: 0x84898c, iron: 0x3f4142, white: 0xdcdcd6, grey: 0x8d8f8e, dark: 0x1c1e20, black: 0x111213, wire: 0x1a1a1b, hose: 0xc9c8c0,
  wood: 0x7d5a38, woodOld: 0x6a5e50, brown: 0x5a3a24, green: 0x3c7a4c, blue: 0x3a6ea5, sky: 0x7fb0cc, yellow: 0xd8b23a, tyre: 0x232425, soil: 0x4a3a2a, terra: 0xa65a3a, card: 0xa88a60, pink: 0xc8627e, basin: 0x4a90b8, conc: 0x8f8c84,
}).map(([k, v]) => [k, lin(v)]));
export const CLOTH = [0xe9e8e2, 0xe4e6ea, 0xd8d2c4, 0xaec2d6, 0xd8a9ae, 0x35507a, 0x26292e, 0x7c2f38, 0x4f7f6a, 0xd2a04a, 0x8a6aa0, 0xb84a3c, 0x6f94b4, 0xe0c9a0].map(lin);
const BLOOM = [0xb8405a, 0xd8bc4c, 0xe6e0d6, 0xc8733a, 0x8f5a94, 0xcf7f94, 0xa32a30].map(lin);

// surface: 0 matte, 1 painted steel, 2 cloth (sways), 3 plastic, 4 raw metal, 5 flowers (gone under snow). cloth pattern: 0 plain, 1 stripes, 2 flowers, 3 check, 4 carpet
export class Mesher {
  constructor(n = 4096) { this.cap = n; this.n = 0; this.ni = 0; this.f = new Float32Array(n * 3); this.b = new Int8Array(n * 4); this.c = new Uint8Array(n * 4); this.a = new Int16Array(n * 4); this.i = new Uint32Array(n * 3); this.e = null; this.col = COL.white; this.sf = 0; this.pat = 0; this.org = [0, 0, 0]; }
  frame(m) { this.e = m.elements; return this; }
  paint(col, sf = 0, k = 1) { this.col = k === 1 ? col : [col[0] * k, col[1] * k, col[2] * k]; this.sf = sf; return this; }
  _grow() {
    this.cap *= 2; const g = (T, a, k) => { const b = new T(this.cap * k); b.set(a); return b; };
    this.f = g(Float32Array, this.f, 3); this.b = g(Int8Array, this.b, 4); this.c = g(Uint8Array, this.c, 4); this.a = g(Int16Array, this.a, 4);
  }
  v(x, y, z, nx, ny, nz, u = 0, w = 0, down = 0) {
    if (this.n === this.cap) this._grow();
    const e = this.e, n = this.n++, o = this.org, q = n * 4, C = this.col;
    this.f[n * 3] = e[0] * x + e[4] * y + e[8] * z + e[12] - o[0]; this.f[n * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13] - o[1]; this.f[n * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] - o[2];
    let a = e[0] * nx + e[4] * ny + e[8] * nz, b = e[1] * nx + e[5] * ny + e[9] * nz, c = e[2] * nx + e[6] * ny + e[10] * nz; const l = 127 / (Math.hypot(a, b, c) || 1);
    this.b[q] = a * l; this.b[q + 1] = b * l; this.b[q + 2] = c * l;
    this.c[q] = Math.sqrt(Math.min(1, C[0])) * 255; this.c[q + 1] = Math.sqrt(Math.min(1, C[1])) * 255; this.c[q + 2] = Math.sqrt(Math.min(1, C[2])) * 255; this.c[q + 3] = this.sf * 16 + this.pat;
    this.a[q] = u * 1000; this.a[q + 1] = w * 1000; this.a[q + 2] = down * 1000;
    return n;
  }
  t(a, b, c) { if (this.ni + 3 > this.i.length) { const k = new Uint32Array(this.i.length * 2); k.set(this.i); this.i = k; } this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c; }
  quad(p, n, uv) { const k = p.map((q, j) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], uv ? uv[j][0] : 0, uv ? uv[j][1] : 0)); this.t(k[0], k[1], k[2]); this.t(k[0], k[2], k[3]); }
  // skip: letters of the faces nobody sees: l r d u b f
  box(x0, x1, y0, y1, z0, z1, skip = '') {
    const s = (c) => !skip.includes(c);
    if (s('f')) this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
    if (s('b')) this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
    if (s('l')) this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
    if (s('r')) this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]);
    if (s('u')) this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]);
    if (s('d')) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    return this;
  }
  // round bar through the points; bend = radius of the elbows, 0 = the points are already a curve
  tube(P, r, sides = 7, bend = 0) {
    let pts = P;
    if (bend) {
      pts = [P[0]];
      for (let i = 1; i < P.length - 1; i++) {
        const [a, b, c] = [P[i - 1], P[i], P[i + 1]], u = b.map((v, k) => a[k] - v), w = b.map((v, k) => c[k] - v), lu = Math.hypot(...u), lw = Math.hypot(...w), d = Math.min(bend, lu * 0.45, lw * 0.45);
        const s = b.map((v, k) => v + (u[k] / lu) * d), t = b.map((v, k) => v + (w[k] / lw) * d);
        for (const f of sides > 5 ? [0, 0.33, 0.67, 1] : [0, 1]) pts.push(b.map((v, k) => s[k] * (1 - f) ** 2 + 2 * v * f * (1 - f) + t[k] * f * f));
      }
      pts.push(P.at(-1));
    }
    let U = null, prev = -1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...T) || 1; T[0] /= l; T[1] /= l; T[2] /= l;
      if (!U) U = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const d = U[0] * T[0] + U[1] * T[1] + U[2] * T[2]; U = [U[0] - T[0] * d, U[1] - T[1] * d, U[2] - T[2] * d]; const k = Math.hypot(...U) || 1; U = [U[0] / k, U[1] / k, U[2] / k];
      const W = [T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0]], first = this.n, c = pts[i];
      for (let s = 0; s < sides; s++) { const q = (s / sides) * 6.2832, x = Math.cos(q), y = Math.sin(q), n = [U[0] * x + W[0] * y, U[1] * x + W[1] * y, U[2] * x + W[2] * y]; this.v(c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r, n[0], n[1], n[2]); }
      if (prev >= 0) for (let s = 0; s < sides; s++) { const s1 = (s + 1) % sides; this.t(prev + s, prev + s1, first + s1); this.t(prev + s, first + s1, first + s); }
      prev = first;
    }
    return this;
  }
  // flat ring or disc facing z
  disc(x, y, z, r, n = 14, r0 = 0) {
    const f = this.n;
    for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, c = Math.cos(a), s = Math.sin(a); this.v(x + c * r, y + s * r, z, 0, 0, 1); this.v(x + c * r0, y + s * r0, z, 0, 0, 1); }
    for (let i = 0; i < n; i++) { const k = f + i * 2; this.t(k, k + 2, k + 3); if (r0) this.t(k, k + 3, k + 1); }
    return this;
  }
  // washing out of laundry.json
  cloth(g, x, y, z, col, pat, flip, q) {
    this.pat = pat; this.paint(col, 2);
    if (q) { const w = g.w / 2 * 0.95, h = g.low; const o = this.n; for (const [a, b] of [[-w, 0], [w, 0], [w, h], [-w, h]]) this.v(x + a, y + b, z, 0, 0, 1, a, b, -b); this.t(o, o + 2, o + 1); this.t(o, o + 3, o + 2); }
    else {
      const o = this.n, s = flip ? -1 : 1;
      for (let i = 0; i < g.nv; i++) this.v(x + g.P[i * 3] * s, y + g.P[i * 3 + 1], z + g.P[i * 3 + 2], g.N[i * 3] * s, g.N[i * 3 + 1], g.N[i * 3 + 2], g.U[i * 2], g.U[i * 2 + 1], Math.max(0, -g.P[i * 3 + 1]));
      for (let i = 0; i < g.i.length; i += 3) this.t(o + g.i[i], o + g.i[i + 1], o + g.i[i + 2]);
    }
    this.pat = 0; return this;
  }
  geometry() {
    if (!this.ni) return null;
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.f.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.b.slice(0, n * 4), 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4)); g.setAttribute('aAux', new THREE.BufferAttribute(this.a.slice(0, n * 4), 4));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.i.subarray(0, this.ni)) : this.i.slice(0, this.ni), 1));
    g.computeBoundingSphere();
    for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { this.array = null; });      // the video card has it
    return g;
  }
}

// cards of the tree leaf atlas: bushes and vines
const CELLS = [[0.005, 0.075, 0.485, 0.495], [0.545, 0.135, 0.92, 0.488], [0.002, 0.505, 0.43, 0.975], [0.52, 0.55, 0.96, 0.91]];
export class Leaves {
  constructor() { this.p = []; this.n = []; this.u = []; this.m = []; this.i = []; }
  // centre, size, right and up vectors, outward normal, shade
  card(c, w, h, R, U, N, ao, rnd) {
    const o = this.p.length / 3, k = CELLS[Math.floor(rnd * 3.999)], f = rnd * 97 % 1 < 0.5;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.p.push(c[0] + R[0] * a * w / 2 + U[0] * b * h / 2, c[1] + R[1] * a * w / 2 + U[1] * b * h / 2, c[2] + R[2] * a * w / 2 + U[2] * b * h / 2);
      const n = [N[0] + R[0] * a * 0.5 + U[0] * b * 0.35, N[1] + R[1] * a * 0.5 + U[1] * b * 0.35, N[2] + R[2] * a * 0.5 + U[2] * b * 0.35], l = Math.hypot(...n);
      this.n.push(n[0] / l, n[1] / l, n[2] / l); this.u.push((a > 0) !== f ? k[2] : k[0], b > 0 ? k[1] : k[3]); this.m.push(b > 0 ? ao : ao * 0.72, rnd, rnd * 13 % 1, 0.8);
    }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  geometry() {
    if (!this.i.length) return null;
    const g = new THREE.BufferGeometry(), F = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.u, 2)); g.setAttribute('aLeafMeta', F(this.m, 4)); g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}

export function detailMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  m.customProgramCacheKey = () => 'city-details';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: shared.uTime, uSnow: shared.uSnow, uSunDir: shared.uSunDir, uNight: shared.uNight });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aCol; attribute vec4 aAux; uniform float uTime, uSnow;
varying vec3 vC; varying vec2 vUvM; varying vec3 vWp; varying float vUp; flat varying float vSf; flat varying float vPat;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vC = aCol.rgb / 255.0; vC *= vC; vSf = floor(aCol.a / 16.0 + 0.01); vPat = aCol.a - vSf * 16.0; vUvM = aAux.xy / 1000.0; vUp = normal.y;
vec4 _wp = vec4(position, 1.0);
#ifdef USE_INSTANCING
_wp = instanceMatrix * _wp;
#endif
vWp = (modelMatrix * _wp).xyz;
if (aAux.z > 0.0) { float d = aAux.z / 1000.0, p = dot(vWp.xz, vec2(0.7, 1.3)); vec3 o = vec3(normal.x, 0.0, normal.z); transformed += o * d * d * 0.07 * (0.4 + sin(uTime * 1.6 + p) + 0.6 * sin(uTime * 3.3 + p * 2.7 + d * 2.0)); }
if (vSf == 5.0 && uSnow > 0.5) transformed = vec3(0.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uSnow, uNight; uniform vec3 uSunDir;
varying vec3 vC; varying vec2 vUvM; varying vec3 vWp; varying float vUp; flat varying float vSf; flat varying float vPat;
float dh(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float dn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(dh(i), dh(i + vec3(1,0,0)), f.x), mix(dh(i + vec3(0,1,0)), dh(i + vec3(1,1,0)), f.x), f.y), mix(mix(dh(i + vec3(0,0,1)), dh(i + vec3(1,0,1)), f.x), mix(dh(i + vec3(0,1,1)), dh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `vec3 dC = vC; float dR = 0.82, dM = 0.0; vec2 q = vUvM;
if (vSf == 1.0) { float r = dn(vWp * vec3(7.0, 3.0, 7.0)) * 0.65 + dn(vWp * 31.0) * 0.35, k = smoothstep(0.66, 0.76, r); dC = mix(dC * (0.82 + 0.3 * dn(vWp * 2.0)), vec3(0.16, 0.07, 0.035) * (0.6 + r), k * 0.85); dR = mix(0.42, 0.9, k); }
else if (vSf == 4.0) { dC *= 0.8 + 0.4 * dn(vWp * 9.0); dR = 0.45; dM = 0.6; }
else if (vSf == 3.0) { dC *= 0.88 + 0.2 * dn(vWp * vec3(3.0, 9.0, 3.0)); dR = 0.5; }
else if (vSf == 2.0) {
  vec3 alt = mix(dC * 0.35 + 0.02, vec3(0.75, 0.73, 0.68), step(dot(dC, vec3(0.33)), 0.25));
  if (vPat == 1.0) dC = mix(dC, alt, step(0.62, fract(q.x * 11.0)));
  else if (vPat == 3.0) dC = mix(dC, alt, 0.5 * step(0.5, fract(q.x * 9.0)) + 0.5 * step(0.5, fract(q.y * 9.0)));
  else if (vPat == 2.0) { vec2 g = q * 9.0, c = floor(g); g = fract(g) - 0.5 - 0.22 * (vec2(dh(vec3(c, 1.0)), dh(vec3(c, 2.0))) - 0.5); float a = atan(g.y, g.x), l = length(g); vec3 fl = mix(vec3(0.55, 0.08, 0.13), vec3(0.10, 0.22, 0.50), step(0.5, dh(vec3(c, 3.0)))); dC = mix(dC, fl, step(l, 0.25 + 0.07 * cos(a * 5.0))); dC = mix(dC, vec3(0.75, 0.55, 0.1), step(l, 0.08)); }
  else if (vPat == 4.0) { vec2 g = abs(fract(q * vec2(2.4, 1.6)) - 0.5); float d = g.x + g.y; dC = mix(dC, vec3(0.03, 0.04, 0.10), step(abs(d - 0.34), 0.05)); dC = mix(dC, vec3(0.62, 0.47, 0.22), step(d, 0.16)); dC = mix(dC, vec3(0.05, 0.12, 0.08), step(d, 0.08)); dC *= 0.8 + 0.3 * dh(floor(vec3(q * 90.0, 1.0))); }
  dC *= 0.94 + 0.08 * dn(vWp * 40.0); dR = 0.95;
}
else dC *= 0.8 + 0.35 * dn(vWp * 6.0);
dC = mix(dC, vec3(0.62, 0.66, 0.72), uSnow * smoothstep(0.55, 0.85, vUp) * step(vSf, 1.5));
diffuseColor.rgb = dC;`)
      // the kit gives every point its outward normal, so the winding does not matter: only what is really seen from behind turns
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); if (dot(normal, normalize(vViewPosition)) < -0.12) normal = -normal; nonPerturbedNormal = normal;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = dM;')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n{ vec3 bw = vec3(1.3, 1.12, 0.9); irradiance *= bw; iblIrradiance *= bw; }')
      // sun through the cloth
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vSf == 2.0 && vPat != 4.0) totalEmissiveRadiance += dC * max(dot(normal, -normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)), 0.0) * 0.55 * (1.0 - uNight);');
  };
  return m;
}

// ---------------------------------------------------------------- things

let WASH = null;
export async function loadLaundry() {
  if (WASH) return WASH;
  const j = await (await fetch('/web-assets/laundry.json')).json();
  for (const g of Object.values(j)) {
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g.p.map((v) => v / 1000), 3)); b.setIndex(g.i); b.computeVertexNormals();
    g.P = b.attributes.position.array; g.N = b.attributes.normal.array; g.U = new Float32Array(g.uv.map((v) => v / 1000)); g.nv = g.P.length / 3; g.low = Math.min(...Array.from(g.P).filter((_, i) => i % 3 === 1));
  }
  return (WASH = j);
}
const BIG = ['sheet', 'sheet', 'pillow', 'towel', 'pillow'], WEAR = ['tshirt', 'shirt', 'trousers', 'dress', 'towel', 'tshirt'], KIDS = ['kid', 'kid', 'sock', 'sock', 'towel', 'kid', 'dress'];
// one line from x0 to x1: a wash is all bed linen, all clothes or all small things, never a random mix
export function washLine(M, x0, x1, y, z, R, q, kind = R(), full = 0.85, maxDrop = 9) {
  if (!q) M.paint(COL.wire, 0).tube([[x0, y, z], [(x0 + x1) / 2, y - 0.035, z], [x1, y, z]], 0.004, 3);
  const set = kind < 0.3 ? BIG : kind < 0.75 ? WEAR : KIDS, house = Math.floor(R() * CLOTH.length);
  let x = x0 + 0.06 + R() * 0.15;
  while (x < x1 - 0.1) {
    let n = set[Math.floor(R() * set.length)]; if (-WASH[n].low > maxDrop) n = R() < 0.5 ? 'kid' : 'sock';
    const g = WASH[n]; if (x + g.w > x1) { if (x + 0.17 > x1) break; x += 0.17; continue; }
    if (R() < full) {
      const c = CLOTH[set === BIG ? (R() < 0.6 ? Math.floor(R() * 5) : house) : Math.floor(R() * CLOTH.length)], w = R(), pat = n === 'trousers' || n === 'kid' ? 0 : set === BIG ? (w < 0.45 ? 0 : w < 0.75 ? 2 : w < 0.88 ? 1 : 3) : w < 0.72 ? 0 : w < 0.84 ? 1 : w < 0.93 ? 3 : 2;
      M.cloth(g, x + g.w / 2, y - 0.02, z, c, pat, R() < 0.5, q);
      if (!q) for (const p of g.pegs) M.paint(R() < 0.5 ? COL.wood : COL.sky, 3).box(x + g.w / 2 + p - 0.006, x + g.w / 2 + p + 0.006, y - 0.05, y + 0.025, z - 0.01, z + 0.01, 'd');
    }
    x += g.w * (0.93 + R() * 0.2) + 0.02;
  }
}
// welded frame in front of a balcony or under a window, three or four lines on it
export function washRack(M, x0, x1, y, z, d, R, q, small) {
  M.paint(COL.iron, 1);
  if (!q) { for (const x of [x0, x1]) M.tube([[x, y - 0.32, z], [x, y, z + d], [x, y, z]], 0.011, 5); M.tube([[x0, y, z + d], [x1, y, z + d]], 0.011, 5); }
  const kind = R(), n = small ? 2 : 3, fill = 0.55 + R() * 0.45;
  for (let k = 0; k < n; k++) if (k === n - 1 || R() < fill) washLine(M, x0 + 0.03, x1 - 0.03, y, z + d * (k + 0.75) / n, R, q, kind, 0.9, small ? 0.95 : 9);
}
export function acUnit(M, x, y, z, R, q, len) {
  const w = 0.78, h = 0.54, z0 = z + 0.1, z1 = z + 0.38, c = R() < 0.8 ? COL.white : [0.66, 0.64, 0.56];
  M.paint(c, 3).box(x, x + w, y, y + h, z0, z1, q ? 'bd' : '');
  if (q) { M.paint(COL.dark, 3).disc(x + 0.29, y + h / 2, z1 + 0.004, 0.2, 8); return; }
  M.paint(COL.dark, 3).disc(x + 0.29, y + h / 2, z1 + 0.003, 0.215, 18); M.paint(c, 3, 0.8);
  for (const r of [0.05, 0.1, 0.15, 0.2]) M.disc(x + 0.29, y + h / 2, z1 + 0.012, r + 0.006, 16, r);
  for (let k = 0; k < 4; k++) { const a = k * 0.785, s = Math.sin(a) * 0.21, o = Math.cos(a) * 0.21; M.tube([[x + 0.29 - o, y + h / 2 - s, z1 + 0.013], [x + 0.29 + o, y + h / 2 + s, z1 + 0.013]], 0.004, 3); }
  M.box(x + 0.57, x + 0.572, y + 0.02, y + h - 0.02, z1, z1 + 0.004); for (let k = 0; k < 5; k++) M.paint(c, 3, 0.7).box(x + w - 0.002, x + w + 0.004, y + 0.1 + k * 0.07, y + 0.13 + k * 0.07, z0 + 0.04, z1 - 0.04);
  M.paint(COL.iron, 1); for (const a of [x + 0.1, x + w - 0.13]) { M.box(a, a + 0.03, y - 0.03, y, z, z1 + 0.03); M.box(a, a + 0.03, y - 0.03, y + 0.3, z, z + 0.025); }
  M.paint(COL.hose, 3).tube([[x + w, y + 0.12, z0 + 0.1], [x + w + 0.09, y + 0.16, z0 + 0.02], [x + w + 0.1, y + 0.5, z + 0.03], [x + w + 0.02, y + 0.72, z + 0.03], [x + w - 0.02, y + 0.74, z - 0.03]], 0.02, 5, 0.06);
  M.paint(COL.hose, 3).tube([[x + w - 0.1, y, z0 + 0.1], [x + w - 0.1, y - 0.2, z + 0.06], [x + w - 0.08, y - len, z + 0.04]], 0.008, 4);      // drip hose
}
// yaw: turn of the mirror from the wall's normal: every dish of the city looks at the same satellite
export function dish(M, x, y, z, yaw, R, q) {
  const n = q ? 8 : 16, r = 0.3 + R() * 0.12, c = Math.cos(yaw), s = Math.sin(yaw), tl = 0.42, ct = Math.cos(tl), st = Math.sin(tl), col = R() < 0.75 ? COL.white : COL.grey;
  const T = (a, b, d) => { const yy = b * ct + d * st, zz = -b * st + d * ct; return [x + a * c + zz * s, y + yy, z + 0.32 - a * s + zz * c]; }, N = (a, b) => { const p = T(0, 0, 0), k = T(-a * 0.8, -b * 0.8, 1); return [k[0] - p[0], k[1] - p[1], k[2] - p[2]]; };
  M.paint(col, 3); const f = M.n; { const p = T(0, 0, 0); M.v(...p, ...N(0, 0)); }
  for (const k of q ? [1] : [0.55, 1]) for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, X = Math.cos(a) * k, Y = Math.sin(a) * k; M.v(...T(X * r, Y * r * 1.08, 0.1 * k * k), ...N(X, Y)); }
  for (let i = 0; i < n; i++) M.t(f, f + 1 + i, f + 2 + i); if (!q) for (let i = 0; i < n; i++) { const a = f + 1 + i, b = a + n + 1; M.t(a, b, b + 1); M.t(a, b + 1, a + 1); }
  if (q) return;
  M.paint(COL.steel, 1).tube([[x, y - 0.1, z], [x, y - 0.1, z + 0.18], [x, y, z + 0.3]], 0.018, 6, 0.05).tube([T(0, -r, 0.08), T(0, -r * 0.5, 0.42)], 0.009, 4); const l = T(0, -r * 0.45, 0.44);
  M.paint(COL.white, 3).box(l[0] - 0.03, l[0] + 0.03, l[1] - 0.05, l[1] + 0.03, l[2] - 0.03, l[2] + 0.04); M.paint(COL.wire, 3).tube([[x, y - 0.1, z + 0.17], [x + 0.05, y - 0.3, z + 0.03], [x + 0.3, y - 0.34, z + 0.012]], 0.005, 3);
}
// gas: the drop to the ground with its tap and the yellow cabinet
export function gasDrop(M, x, y1, z, col, q) {
  M.paint(col, 1).tube([[x, 0, z], [x, y1, z]], 0.038, q ? 4 : 8);
  if (q) { M.box(x + 0.14, x + 0.6, 1.1, 1.7, z - 0.1, z + 0.12, 'bd'); return; }
  M.paint(COL.steel, 4).tube([[x, 1.36, z], [x, 1.39, z]], 0.075, 10).tube([[x, 1.51, z], [x, 1.54, z]], 0.075, 10); M.paint(COL.red, 1).box(x - 0.012, x + 0.012, 1.44, 1.46, z, z + 0.24);
  M.paint(col, 1).box(x + 0.14, x + 0.6, 1.1, 1.7, z - 0.1, z + 0.12).tube([[x, 1.85, z], [x + 0.37, 1.85, z], [x + 0.37, 1.7, z]], 0.016, 6, 0.06); M.paint(COL.red, 1).box(x + 0.27, x + 0.47, 1.42, 1.49, z + 0.12, z + 0.124, 'b'); M.paint(COL.dark, 0).box(x + 0.16, x + 0.58, 1.675, 1.68, z + 0.12, z + 0.123, 'b').box(x + 0.55, x + 0.565, 1.35, 1.45, z + 0.12, z + 0.135, 'b');
}
// carpet over the rail, beaten and left in the sun
export function carpet(M, x0, x1, y, z, R, q) {
  const h = 0.75 + R() * 0.15, col = [[0.32, 0.035, 0.03], [0.22, 0.03, 0.05], [0.30, 0.10, 0.03]][Math.floor(R() * 3)], L = [[y - 0.45, z - 0.07], [y + 0.03, z - 0.05], [y + 0.05, z], [y + 0.02, z + 0.05], [y - h, z + 0.07]]; M.pat = 4; M.paint(col, 2);
  const f = M.n; let v = 0; L.forEach(([a, b], i) => { if (i) v += Math.hypot(a - L[i - 1][0], b - L[i - 1][1]); const up = i > 0 && i < 4 ? 1 : 0; for (const x of [x0, x1]) M.v(x, a, b, 0, up, i < 2 ? -1 : 1, x - x0, v); if (i) { const k = f + i * 2; M.t(k - 2, k - 1, k + 1); M.t(k - 2, k + 1, k); } }); M.pat = 0;
}
export function flowers(M, x, y, z, w, d, R, q, tall) {
  const n = Math.round((q ? 5 : 11) * w), one = Math.floor(R() * BLOOM.length);
  for (let i = 0; i < n; i++) {
    const a = x + (R() - 0.5) * w, b = z + (R() - 0.5) * d, h = tall * (0.6 + 0.5 * R()), l = (R() - 0.5) * 0.15, c = BLOOM[tall > 1 ? (one + Math.floor(R() * 2)) % 7 : one];
    M.paint([0.07, 0.13, 0.03], 5).quad([[a - 0.008, y, b], [a + 0.008, y, b], [a + l + 0.005, y + h, b], [a + l - 0.005, y + h, b]], [0, 0.6, 0.8]);
    for (let k = 0; k < (tall > 1 ? 6 : 1); k++) {
      const t = tall > 1 ? 0.45 + k * 0.1 : 1, r = tall > 1 ? 0.062 - k * 0.005 : 0.035 + R() * 0.02, X = a + l * t + (tall > 1 ? (R() - 0.5) * 0.09 : 0), Y = y + h * t, Z = b + (tall > 1 ? 0.03 : 0), o = M.n; M.paint(c, 5, 0.8 + R() * 0.4);
      if (tall > 1) { M.v(X, Y, Z, 0, 0.3, 1); for (let s = 0; s <= 6; s++) { const g = s * 1.047; M.v(X + Math.cos(g) * r, Y + Math.sin(g) * r, Z + 0.02, Math.cos(g) * 0.4, 0.4, 0.9); } } else { M.v(X, Y, Z, 0, 1, 0); for (let s = 0; s <= 6; s++) { const g = s * 1.047; M.v(X + Math.cos(g) * r, Y + 0.015, Z + Math.sin(g) * r, 0, 1, 0.2); } }
      for (let s = 0; s < 6; s++) M.t(o, o + 1 + s, o + 2 + s);
    }
    if (!q) for (let k = 0; k < 3; k++) { const g = R() * 6.28, t = 0.08 + R() * h * 0.5, e = 0.06 + R() * 0.07; M.paint([0.06, 0.12, 0.03], 5, 0.8 + R() * 0.5).quad([[a, y + t, b], [a + Math.cos(g + 0.5) * e, y + t + 0.05, b + Math.sin(g + 0.5) * e], [a + Math.cos(g) * e * 2, y + t + 0.03, b + Math.sin(g) * e * 2], [a + Math.cos(g - 0.5) * e, y + t + 0.05, b + Math.sin(g - 0.5) * e]], [0, 1, 0.3]); }
  }
}
// low fence round a front garden along x from x0 to x1, depth z0..z1, by kind: pickets, half-buried tyres, bent rebar
export function gardenFence(M, x0, x1, z0, z1, kind, col, R, q) {
  const run = [[x0, z0, x0, z1], [x0, z1, x1, z1], [x1, z1, x1, z0]];
  for (const [ax, az, bx, bz] of run) {
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, at = (u) => [ax + ux * u, az + uz * u];
    if (kind === 0) {
      const n = Math.round(L / 0.17); M.paint(col[0], 0);
      for (const y of [0.16, 0.42]) { const [a, b] = [at(0), at(L)]; M.tube([[a[0], y, a[1]], [b[0], y, b[1]]], 0.016, 4); }
      for (let i = 0; i <= n; i++) { if (R() < 0.03) continue; const [x, z] = at((i / n) * L), t = (R() - 0.5) * 0.03, h = 0.52 + R() * 0.05, w = 0.036; if (!q) M.paint(col[i % 2], 0, 0.85 + R() * 0.25); const p = (s, y) => [x + ux * s * w + t * y, y, z + uz * s * w + (ux ? 0.018 : 0)], N = [-uz, 0, ux || 0.01]; M.quad([p(-1, 0.03), p(1, 0.03), p(1, h), p(-1, h)], N); if (!q) { const o = M.n; M.v(...p(-1, h), ...N); M.v(...p(1, h), ...N); M.v(...p(0, h + 0.05), ...N); M.t(o, o + 1, o + 2); } }
    } else if (kind === 1) {
      const n = Math.max(1, Math.round(L / 0.62));
      for (let i = 0; i < n; i++) { const [x, z] = at(((i + 0.5) / n) * L), k = q ? 6 : 10, P = []; for (let s = 0; s <= k; s++) { const a = (s / k) * Math.PI; P.push([x + ux * Math.cos(a) * 0.24, Math.sin(a) * 0.24, z + uz * Math.cos(a) * 0.24]); } M.paint(R() < 0.85 ? col[i % 2] : COL.tyre, 0, 0.8 + R() * 0.2).tube(P, 0.075, q ? 4 : 8); }
    } else {
      const n = Math.max(2, Math.round(L / 0.42)); M.paint(col[0], 1);
      for (let i = 0; i < n; i++) { const P = [], [x, z] = at((i / n) * L), w = L / n * 1.3; for (let s = 0; s <= (q ? 4 : 8); s++) { const a = (s / (q ? 4 : 8)) * Math.PI; P.push([x + ux * w * (0.5 - Math.cos(a) / 2), Math.sin(a) ** 0.7 * 0.42, z + uz * w * (0.5 - Math.cos(a) / 2)]); } M.tube(P, 0.008, q ? 3 : 4); }
    }
  }
}
// a swan cut out of an old tyre and a pair of painted tyres with flowers: the pride of the yard
export function swan(M, L, x, z, R, q) {
  const s = q ? 5 : 9, neck = [[0, 0.18, 0.2], [0, 0.42, 0.34], [0, 0.72, 0.3], [0, 0.9, 0.16], [0, 0.9, 0.0], [0, 0.8, -0.08]].map(([a, b, c]) => [x + c, b, z + a]);
  M.paint(COL.white, 0).tube(neck, 0.035, s, q ? 0 : 0.1); M.paint(COL.red, 0).box(x - 0.17, x - 0.07, 0.77, 0.81, z - 0.02, z + 0.02);
  for (const k of [-1, 1]) { const P = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; P.push([x + 0.25 - Math.cos(a) * 0.33, 0.12 + Math.sin(a) * 0.32, z + k * (0.1 + Math.sin(a) * 0.12)]); } M.paint(COL.white, 0).tube(P, 0.05, s); }
  flowers(M, x + 0.25, 0.12, z, 0.45, 0.25, R, q, 0.3);
}
// things that gather in the grass: a tyre with flowers, a log to sit on, a heap of sand somebody ordered, a concrete ring
export function oddment(M, kind, R, q) {
  const s = q ? 6 : 12, ring = (r, y, k, col, sf) => { const P = []; for (let i = 0; i <= s * 2; i++) { const a = (i / (s * 2)) * 6.2832; P.push([Math.cos(a) * r, y, Math.sin(a) * r]); } M.paint(col, sf).tube(P, k, q ? 5 : 9); };
  if (kind === 0) { const c = [COL.yellow, COL.sky, COL.white, COL.green, COL.red]; const n = 1 + Math.floor(R() * 2); for (let i = 0; i < n; i++) ring(0.31, 0.09 + i * 0.17, 0.1, c[Math.floor(R() * 5)], 0); M.paint(COL.soil, 0).box(-0.24, 0.24, 0, 0.05 + n * 0.13, -0.24, 0.24, 'd'); flowers(M, 0, 0.05 + n * 0.13, 0, 0.55, 0.42, R, q, 0.36); }
  else if (kind === 1) { M.paint(COL.woodOld, 0).tube([[-1.1, 0.19, 0], [0.2, 0.21, 0.03], [1.2, 0.18, 0]], 0.19, s); for (const e of [-1.1, 1.2]) { const f = M.n; M.paint(COL.wood, 0, 1.2); M.v(e, 0.185, 0, Math.sign(e), 0, 0); for (let i = 0; i <= s; i++) { const a = (i / s) * 6.2832; M.v(e + Math.sign(e) * 0.004, 0.185 + Math.sin(a) * 0.19, Math.cos(a) * 0.19, Math.sign(e), 0, 0); } for (let i = 0; i < s; i++) M.t(f, f + 1 + i, f + 2 + i); } M.paint(COL.woodOld, 0, 0.8).tube([[1.7, 0, 0.7], [1.7, 0.4, 0.7]], 0.2, s).box(1.55, 1.85, 0.385, 0.402, 0.55, 0.85); }
  else if (kind === 2) { const f = M.n, r = 0.8 + R() * 0.5, h = r * 0.42, n = s * 2, K = q ? [0.4, 0.75, 1] : [0.14, 0.3, 0.48, 0.66, 0.84, 1]; M.paint([0.42, 0.34, 0.22], 0); M.v(0, h, 0, 0, 1, 0); for (const k of K) for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, b = r * k * (1 + 0.16 * k * Math.sin(a * 2 + r * 5) + 0.12 * Math.sin(a * 3 + r * 9) + 0.06 * Math.sin(a * 7)); M.v(Math.cos(a) * b, h * (0.5 + 0.5 * Math.cos(k * Math.PI)) * (1 + 0.1 * Math.sin(a * 4 + k * 5)) + 0.01, Math.sin(a) * b * 0.85, Math.cos(a) * 0.75 * Math.sin(k * Math.PI), 1, Math.sin(a) * 0.75 * Math.sin(k * Math.PI)); } for (let i = 0; i < n; i++) { M.t(f, f + 1 + i, f + 2 + i); for (let j = 0; j < K.length - 1; j++) { const a = f + 1 + i + j * (n + 1), b = a + n + 1; M.t(a, b, b + 1); M.t(a, b + 1, a + 1); } } }
  else { M.paint(COL.conc, 0); const f = M.n; for (const [r, y, nx, ny] of [[0.5, 0, 1, 0], [0.5, 0.55, 1, 0], [0.5, 0.55, 0, 1], [0.41, 0.55, 0, 1], [0.41, 0.55, -1, 0], [0.41, 0.1, -1, 0]]) for (let i = 0; i <= s * 2; i++) { const a = (i / (s * 2)) * 6.2832; M.v(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * nx, ny, Math.sin(a) * nx); } const w = s * 2 + 1; for (const j of [0, 2, 4]) for (let i = 0; i < w - 1; i++) { const a = f + j * w + i, b = a + w; M.t(a, b, b + 1); M.t(a, b + 1, a + 1); } M.paint(COL.soil, 0).box(-0.33, 0.33, 0.3, 0.42, -0.33, 0.33, 'd'); flowers(M, 0, 0.42, 0, 0.7, 0.55, R, q, 0.4); }
}
// domino table with two benches, a game left on it
export function table(M, R, q) {
  const c = [COL.blue, COL.green, COL.woodOld][Math.floor(R() * 3)]; M.paint(COL.iron, 1); for (const x of [-0.7, 0.7]) M.box(x - 0.03, x + 0.03, 0, 0.72, -0.03, 0.03, 'd');
  for (let k = 0; k < 4; k++) M.paint(c, 0, 0.8 + R() * 0.3).box(-0.95, 0.95, 0.72, 0.76, -0.37 + k * 0.19, -0.2 + k * 0.19);
  for (const s of [-1, 1]) { M.paint(COL.iron, 1); for (const x of [-0.7, 0.7]) M.box(x - 0.025, x + 0.025, 0, 0.42, s * 0.75 - 0.025, s * 0.75 + 0.025, 'd'); for (let k = 0; k < 2; k++) M.paint(c, 0, 0.75 + R() * 0.3).box(-0.95, 0.95, 0.42, 0.46, s * 0.75 - 0.15 + k * 0.155, s * 0.75 - 0.005 + k * 0.155); }
  if (!q) for (let i = 0; i < 15; i++) { const x = (R() - 0.5) * 0.8, z = (R() - 0.5) * 0.4; M.paint(COL.white, 3).box(x, x + 0.045, 0.76, 0.768, z, z + 0.022, 'd'); }
}
