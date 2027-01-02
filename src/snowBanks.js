import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { MS, MS_PARS } from './weather.js';
import { WINTER_GLSL, winterUniforms } from './lawn.js';

// What the plough and the shovels leave along the kerbs: real relief, not paint. One strip of a fine grid per 2 m of kerb, only
// around the player; the vertex shader raises it from the baked snow layer (weather.js), so nothing is stored per metre of street.
// Low at zebras and thin where cars are parked. The physics does not know about it: wheels cut into the foot of the bank a little.
const NEAR = 42, FAR = 112, STEP = 2, MOVE = 7;
const ACROSS = [-1.75, -1.35, -1.0, -0.7, -0.42, -0.2, -0.03, 0.03, 0.16, 0.32, 0.5, 0.7, 0.92, 1.2];   // m from the kerb, + is the road

function strip(nu, es) {
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [], n = es.length;
  for (let i = 0; i <= nu; i++) for (const e of es) pos.push(i / nu, e, 0);
  for (let i = 0; i < nu; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.instanceCount = 0;
  return g;
}

const VERT = /* glsl */ `
attribute vec4 aAB; attribute vec4 aN; attribute vec4 aAmp;
uniform float uSnow;
varying vec3 vW; varying float vTh; varying float vE; varying vec3 vNw;
uniform highp sampler2DArray tMs;
float msNoise(vec2 p) { return textureLod(tMs, vec3(p, 3.0), 1.0).b; }
// height over the ground at p, e metres on the road side of the kerb (negative: on the pavement); a = strength there and here
float bankH(vec2 p, float e, vec2 a, float fine) {
  float n1 = msNoise(p * 0.071), n2 = msNoise(p * 0.29 + 0.4), n3 = msNoise(p * 0.83 + 0.15);
  float g = smoothstep(0.34, 0.56, n1 * 0.75 + n2 * 0.25), lum = textureLod(tMs, vec3(p / 2.4, 3.0), 1.5).g - 0.45;
  float hp = (0.05 + 0.17 * n1 + 0.13 * n2 * g + 0.05 * (n3 - 0.5)) * mix(0.35, 1.0, g) * a.x;
  float h, w;
  if (e < 0.0) { w = 0.95 + 0.75 * n2; h = hp * (1.0 - smoothstep(0.12 * w, w, -e + 0.35 * (n3 - 0.5))); }
  else { w = 0.55 + 0.55 * n2 + 0.25 * (n3 - 0.5); float s = 1.0 - smoothstep(-0.05, w, e); h = (${SIDEWALK_Y.toFixed(2)} + hp) * s * mix(0.25, 1.0, s) * g * a.y; }
  return h + lum * 0.10 * fine * smoothstep(0.0, 0.07, h);
}
`;
const BEGIN = /* glsl */ `
  float bU = position.x, bE = position.y;
  vec2 bN = normalize(mix(aN.xy, aN.zw, bU)), bA = mix(aAmp.xy, aAmp.zw, bU) * smoothstep(0.25, 0.8, uSnow);
  vec2 bT = normalize(aAB.zw - aAB.xy + 1e-5), bP = mix(aAB.xy, aAB.zw, bU) + bN * bE;
  float bD = distance(bP, cameraPosition.xz), bF = 1.0 - smoothstep(25.0, 60.0, bD);
  bA *= 1.0 - smoothstep(${(FAR - 22).toFixed(1)}, ${(FAR - 4).toFixed(1)}, bD);
  float bH = bankH(bP, bE, bA, bF), bQ = 0.09;
  float bHt = bankH(bP + bT * bQ, bE, bA, bF), bHe = bankH(bP + bN * bQ, bE + bQ, bA, bF);
  float bBase = bE < 0.0 ? ${SIDEWALK_Y.toFixed(2)} : 0.0;
  if (bE < 0.0 && bE + bQ > 0.0) bHe -= ${SIDEWALK_Y.toFixed(2)};
  vec2 bG = bT * (bHt - bH) / bQ + bN * clamp((bHe - bH) / bQ, -1.6, 1.6);
  vTh = bH; vE = bE;
  vec3 objectNormal = normalize(vec3(-bG.x, 1.0, -bG.y));
  vNw = objectNormal;
`;
const FRAG = /* glsl */ `
uniform float uSnow, uThaw;
varying vec3 vW; varying float vTh; varying float vE; varying vec3 vNw;
${MS_PARS}
${WINTER_GLSL}
`;

function material(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'snow-banks';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { ...MS, uSnow: shared.uSnow, uThaw: shared.uThaw });
    winterUniforms(sh.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', BEGIN)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(bP.x, bBase + bH, bP.y);\nvW = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', `
float bn = msNoise(vW.xz * 0.9), bm = msNoise(vW.xz * 0.21 + 0.6);
float bz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
if (vTh < 0.008 + 0.024 * bn + 0.012 * bz || winterCut(vW.xz)) discard;
vec2 bv = (vW.xz + vW.y * vec2(0.95, 0.70)) / 2.4;   // sheared by the height: no streaks down the steep side
vec3 bt = texture(tMs, vec3(bv, 2.0)).rgb;
float bh = texture(tMs, vec3(bv, 3.0)).g;
// clean on the pavement side, grey with sand and splashes towards the wheels; the dirt stays in the hollows
float bd = smoothstep(-0.55, 0.75, vE + (bm - 0.5) * 0.9) * (0.45 + 0.55 * uThaw);
float bg = smoothstep(0.40, 0.72, bn * 0.45 + bd * 0.70 + (0.45 - bh) * 0.5);
diffuseColor.rgb = mix(vec3(0.90, 0.92, 0.96), mix(vec3(0.66, 0.65, 0.645), vec3(0.30, 0.27, 0.24), smoothstep(0.55, 1.05, bg * 0.6 + bd * 0.5)), bg * (0.20 + 0.55 * bd)) * mix(0.90, 1.06, bh) * mix(1.0, bt.r * 2.0, 0.6);
diffuseColor.rgb *= mix(vec3(0.72, 0.71, 0.71), vec3(1.0), smoothstep(0.02, 0.07, vTh));   // wet, half melted rim`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.82, 0.55, bg * uThaw);')
      .replace('#include <normal_fragment_maps>', `vec3 bW = normalize(vNw + vec3(bt.g * 2.0 - 1.0, 0.0, bt.b * 2.0 - 1.0) * 0.85);
normal = normalize((viewMatrix * vec4(bW, 0.0)).xyz);`);
  };
  return m;
}

export class SnowBanks {
  // runs: [{ p: flat [x, z, ...], flip }], road on the left-hand normal (-dz, dx), flip: on the other; crossings [x, z, angle, width]
  constructor(holder, shared, runs, crossings, parked) {
    this.shared = shared;
    this.runs = runs.map(({ p, flip }) => {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
      return { p: Float32Array.from(p), s: flip ? -1 : 1, x0, x1, z0, z1, seg: null };
    });
    const grid = (list, put) => { const g = new Map(); for (const o of list) { const k = `${Math.floor(o[0] / 40)}_${Math.floor(o[1] / 40)}`; if (!g.has(k)) g.set(k, []); g.get(k).push(put(o)); } return g; };
    this.zebra = grid(crossings, ([x, z, a, w]) => { const c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2; return [x - c, z - s, x + c, z + s]; });
    this.cars = grid(parked, ([x, z]) => [x, z]);
    const mat = material(shared), mk = (nu, es, name) => {
      const g = strip(nu, es), m = new THREE.Mesh(g, mat);
      m.name = name; m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.matrixAutoUpdate = false;
      holder.add(m);
      return { g, m, cap: 0 };
    };
    this.lod = [mk(10, ACROSS, 'SnowBanksNear'), mk(4, [-1.6, -0.9, -0.4, -0.03, 0.03, 0.4, 0.95], 'SnowBanksFar')];
    this._x = this._z = 1e9;
  }

  *_around(map, x, z) {
    const i = Math.floor(x / 40), j = Math.floor(z / 40);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = map.get(`${a}_${b}`); if (l) yield* l; }
  }

  _amp(x, z) {
    let d = 1e9, c = 1e9;
    for (const [ax, az, bx, bz] of this._around(this.zebra, x, z)) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
    for (const [px, pz] of this._around(this.cars, x, z)) c = Math.min(c, Math.hypot(x - px, z - pz));
    const k = Math.max(0, Math.min(1, (d - 2.2) / 1.6)), q = Math.max(0, Math.min(1, (c - 2.4) / 1.8));
    return [k, k * (0.22 + 0.78 * q)];
  }

  // a run as even steps with smooth normals: 12 numbers a segment
  _cut(r) {
    const { p, s } = r, pts = [];
    let left = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz);
      if (L < 1e-3) continue;
      for (let t = left; t < L; t += STEP) pts.push([p[i] + dx * t / L, p[i + 1] + dz * t / L]);
      left = (left - L) % STEP; if (left < 0) left += STEP;
    }
    pts.push([p[p.length - 2], p[p.length - 1]]);
    const n = pts.length, nor = pts.map((q, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
      return [-dz / L * s, dx / L * s];
    }), amp = pts.map((q) => this._amp(q[0], q[1])), out = new Float32Array(Math.max(0, n - 1) * 12);
    if (Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) > 0.5) { amp[0] = [0, 0]; amp[n - 1] = [0, 0]; }   // open ends run out
    for (let i = 0; i < n - 1; i++) out.set([...pts[i], ...pts[i + 1], ...nor[i], ...nor[i + 1], ...amp[i], ...amp[i + 1]], i * 12);
    return out;
  }

  _fill(l, segs) {
    const n = segs.length;
    if (n > l.cap) {
      l.cap = Math.ceil(n * 1.4) + 32;
      l.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(l.cap * 12), 12).setUsage(THREE.DynamicDrawUsage);
      l.g.dispose();
      for (const [k, o] of [['aAB', 0], ['aN', 4], ['aAmp', 8]]) l.g.setAttribute(k, new THREE.InterleavedBufferAttribute(l.buf, 4, o));
    }
    for (let i = 0; i < n; i++) l.buf.array.set(segs[i], i * 12);
    if (l.buf) l.buf.needsUpdate = true;
    l.g.instanceCount = n;
    l.m.visible = n > 0;
  }

  update(x, z) {
    const on = this.shared.uSnow.value > 0.3;
    if (!on) { if (this._on) for (const l of this.lod) l.m.visible = false; this._on = false; this._x = 1e9; return; }
    this._on = true;
    if (Math.hypot(x - this._x, z - this._z) < MOVE) return;
    this._x = x; this._z = z;
    const a = [], b = [];
    for (const r of this.runs) {
      const d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
      if (d > FAR) { if (r.seg && d > 400) r.seg = null; continue; }
      r.seg ??= this._cut(r);
      for (let i = 0; i < r.seg.length; i += 12) {
        const q = Math.hypot(r.seg[i] - x, r.seg[i + 1] - z);
        if (q < FAR) (q < NEAR ? a : b).push(r.seg.subarray(i, i + 12));
      }
    }
    this._fill(this.lod[0], a); this._fill(this.lod[1], b);
  }
}
