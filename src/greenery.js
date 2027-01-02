import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { Field, putXf } from './field.js';
import { paint, box, rod, rnd } from './dressing.js';
import { join } from './busy.js';
import { OUTER, OuterDitches } from './outerLife.js';

// What grows along the streets and the aryks that water it. A strip of bare earth between the kerb and the pavement is the
// emptiest thing in a city, so here it gets its concrete ditches with little bridges, bushes, tall grass along kerbs and walls,
// and the street trees that were missing. All of it is set out beforehand by plant.js (?green=new) and kept in green.bin.gz:
//   for each kind of KINDS its columns (COLS), each as the differences from one thing to the next, the four bytes of the numbers apart:
//   neighbours differ little, so three of the four are nearly all zeros and the archive is small. Turn and size of a plant come from its place
export const KINDS = ['tree', 'water', 'dry', 'slab', 'spirea', 'rose', 'lilac', 'wild', 'grass', 'weed'];
const COLS = { tree: 'xzs', water: 'xza', dry: 'xza', slab: 'xzak' }, UNIT = { x: 50, z: 50, a: 2000, s: 10, k: 1 }, AT = { x: 0, z: 1, a: 2, s: 3, k: 4 }, SIZE = { spirea: [78, 40], rose: [78, 40], lilac: [80, 50], wild: [80, 55], grass: [80, 70], weed: [75, 65] };
const Q = new URLSearchParams(globalThis.location?.search), TAU = Math.PI * 2;
export const GREEN = Q.get('green') !== '0' && Q.get('lite') !== '1', ANEW = Q.get('green') === 'new';

export function pack(lists) {
  const parts = [];
  for (const k of KINDS) {
    const C = 32, cell = ([x, z]) => { const j = Math.floor(z / C), i = Math.floor(x / C); return j * 1000 + (j & 1 ? -i : i); }, L = [...(lists[k] || [])].sort((p, q) => cell(p) - cell(q) || p[0] - q[0]), n = L.length; parts.push(new Uint8Array(new Uint32Array([n]).buffer));
    for (const c of COLS[k] || 'xz') { const out = new Uint8Array(n * 4); let was = 0; L.forEach((p, i) => { const v = Math.round((p[AT[c]] || 0) * UNIT[c]), d = v - was; was = v; for (let q = 0; q < 4; q++) out[q * n + i] = (d >> (q * 8)) & 255; }); parts.push(out); }
  }
  return new Blob(parts).arrayBuffer();
}
function unpack(buf) {
  const b = new Uint8Array(buf), out = {}; let o = 0;
  for (const k of KINDS) {
    const n = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24), L = Array.from({ length: n }, () => [0, 0, 0, 100, 0]); o += 4;
    for (const c of COLS[k] || 'xz') { let v = 0; for (let i = 0; i < n; i++) { v += b[o + i] | (b[o + n + i] << 8) | (b[o + 2 * n + i] << 16) | (b[o + 3 * n + i] << 24); L[i][AT[c]] = v / UNIT[c]; } o += n * 4; }
    const s = SIZE[k]; if (s) for (const p of L) { p[2] = rnd(p[1], p[0]) * TAU; p[3] = s[0] + s[1] * rnd(p[0], p[1]); }
    out[k] = L;
  }
  return out;
}
let asked = null;
export const green = () => asked ??= !GREEN || ANEW ? Promise.resolve(null) : fetch('/web-assets/uptown/green.bin.gz').then((r) => (r.ok ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : null)).then((b) => b && unpack(b)).catch(() => null);

// ---- the ditch: a tray of concrete three metres long. Nothing is dug: the lid between its lips is a window, behind which the
// shader follows the look to the wall, to the water or to the silt, so it is as deep as it seems from any side.
const HW = 0.27, LIP = 0.09, LEN = 3;
function ditch() {
  const out = [], g = new THREE.PlaneGeometry(LEN + 0.1, HW * 2).rotateX(-Math.PI / 2).translate(0, 0.012, 0); out.push(g.toNonIndexed());
  for (const s of [-1, 1]) out.push(new THREE.BoxGeometry(LEN + 0.1, 0.07, LIP).translate(0, 0.02, s * (HW + LIP / 2)).toNonIndexed());
  return join(out.map((q) => paint(q, 0xffffff)));
}
function ditchMat(shared, wet) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
  m.customProgramCacheKey = () => `street-aryk-${wet}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.uTime || { value: 0 }; s.uniforms.uSnow = shared.uSnow || { value: 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vR; varying vec2 vW; varying vec4 vAx;').replace('#include <begin_vertex>', `#include <begin_vertex>
vP = position; vec3 _w = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vR = transpose(mat3(instanceMatrix)) * (_w - cameraPosition); vW = _w.xz; vAx = vec4(instanceMatrix[0].xz, instanceMatrix[2].xz);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vP; varying vec3 vR; varying vec2 vW; varying vec4 vAx; uniform float uTime, uSnow;
float arH(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float arN(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(arH(i), arH(i + vec2(1.0, 0.0)), f.x), mix(arH(i + vec2(0.0, 1.0)), arH(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `
bool arIn = vP.y < 0.013 && abs(vP.z) < ${(HW - 0.001).toFixed(3)}; float arRough = 0.94, arK = 0.0; vec3 arNo = vec3(0.0, 1.0, 0.0); vec2 arQ = vP.xz; bool arBed = false;
if (arIn) {
  vec3 d = normalize(vR); d.y = min(d.y, -0.015); float s = d.z < 0.0 ? -1.0 : 1.0, D = ${wet ? '0.30' : '0.40'};
  float tw = (s * ${HW.toFixed(2)} - vP.z) / (d.z - s * 0.20 * d.y), tb = -D / d.y; arBed = tb < tw; vec3 q = vec3(vP.x, 0.0, vP.z) + d * min(tb, tw);
  arQ = q.xz; arK = clamp(-q.y / D, 0.0, 1.0); arNo = arBed ? vec3(0.0, 1.0, 0.0) : normalize(vec3(0.0, 0.25, -s));
}
float arL = dot(vW, vAx.xy) + (arQ.x - vP.x), arC = arIn ? (arBed ? arQ.y : arK * 0.4 + sign(arQ.y) * 3.0) : vP.z;
float arB = arN(vec2(arL, arC) * vec2(1.3, 3.0)), arF = arN(vec2(arL, arC) * 23.0);
vec3 arT = vec3(0.285, 0.272, 0.245) * (0.66 + 0.42 * arB + 0.22 * arF);
arT *= 1.0 - 0.6 * smoothstep(0.022, 0.008, abs(fract(arL / 1.5) - 0.5) * 1.5);
arT = mix(arT, vec3(0.20, 0.165, 0.11), arIn ? 0.0 : 0.55 * smoothstep(0.45, 0.8, arB + (arF - 0.5) * 0.3));
if (arIn && !arBed) { arT = mix(arT, vec3(0.055, 0.075, 0.028), smoothstep(0.35, 0.95, arK + (arB - 0.5) * 0.7) * 0.85); arT *= mix(0.85, 0.42, arK); }
if (arBed) {
  vec2 lc = floor(vec2(arL ${wet ? '+ uTime * 0.22' : ''}, arC) * 9.0), lf = fract(vec2(arL ${wet ? '+ uTime * 0.22' : ''}, arC) * 9.0) - 0.5 - (vec2(arH(lc), arH(lc + 7.0)) - 0.5) * 0.5; float lh = arH(lc + 3.0), leaf = step(${wet ? '0.90' : '0.62'}, lh) * smoothstep(0.30, 0.24, length(lf * vec2(1.0, 1.0 + lh)));
${wet ? `  float rx = arN(vec2(arL + uTime * 0.6, arC) * vec2(5.0, 14.0)) - arN(vec2(arL + uTime * 0.6 + 0.12, arC) * vec2(5.0, 14.0)), rz = arN(vec2(arL + uTime * 0.5, arC + 3.0) * vec2(4.0, 15.0)) - arN(vec2(arL + uTime * 0.5, arC + 3.06) * vec2(4.0, 15.0));
  arT = mix(vec3(0.050, 0.047, 0.030), vec3(0.09, 0.075, 0.045), arN(vec2(arL * 1.7, arC * 5.0))); arNo = normalize(vec3(rx * 0.35, 1.0, rz * 0.35)); arRough = mix(0.05, 0.8, leaf);`
    : `  arT = mix(vec3(0.155, 0.125, 0.085), vec3(0.085, 0.085, 0.045), smoothstep(0.45, 0.75, arB)) * (0.65 + 0.7 * arF);`}
  arT = mix(arT, mix(vec3(0.25, 0.15, 0.045), vec3(0.24, 0.23, 0.06), fract(lh * 31.0)), leaf) * ${wet ? '0.85' : '0.62'};
  arT *= 0.55 + 0.45 * smoothstep(${(HW - 0.07).toFixed(2)}, 0.10, abs(arQ.y));
}
arT = mix(arT, vec3(0.87, 0.89, 0.93), uSnow * (arBed ? 0.85 : arIn ? 0.25 : 0.7)); arRough = mix(arRough, 0.9, uSnow);
diffuseColor.rgb = arT;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = arRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (arIn) normal = normalize((viewMatrix * vec4(vAx.x * arNo.x + vAx.z * arNo.z, arNo.y, vAx.y * arNo.x + vAx.w * arNo.z, 0.0)).xyz);');
  };
  return m;
}
// a bridge over it: a slab with worn edges, or planks somebody laid
const slab = () => join([box(0.62, 0.075, HW * 2 + 0.46, 0, 0.075, 0, 0x8f8b81, 0.95), box(0.56, 0.02, HW * 2 + 0.38, 0, 0.118, 0, 0x99958a, 0.95), box(0.5, 0.05, 0.12, 0.02, 0.03, HW + 0.2, 0x7b776d, 0.95), box(0.5, 0.05, 0.12, -0.02, 0.03, -HW - 0.2, 0x7b776d, 0.95)]);
const planks = () => join([0, 1, 2, 3, 4].map((k) => box(0.155, 0.04, HW * 2 + 0.5 + 0.12 * rnd(k, 3), -0.33 + k * 0.165, 0.085 + 0.008 * rnd(k, 1), 0.05 * (rnd(3, k) - 0.5), k % 2 ? 0x6f5434 : 0x7d6040, 0.9)).concat([box(0.8, 0.05, 0.07, 0, 0.045, HW + 0.1, 0x5a442c, 0.9), box(0.8, 0.05, 0.07, 0, 0.045, -HW - 0.1, 0x5a442c, 0.9)]));

// ---- bushes: cards of the leaf atlas of the trees (its four sprays) set over a dome, so they sway, turn yellow and are lit like the trees
const SPRAY = [[0.032, 0.487, 0.465, 0.085], [0.545, 0.485, 0.915, 0.135], [0.004, 0.965, 0.430, 0.505], [0.520, 0.905, 0.962, 0.550]];
function leaves(n, R, H, sprays, size, seed, low = 1.15) {
  const pos = [], nor = [], uv = [], meta = [], idx = [], r = (a) => rnd(a * 1.7 + seed, a * 0.9 + 3), N = new THREE.Vector3(), U = new THREE.Vector3(), S = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const y = 1 - low * (i + 0.5) / n, k = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + seed; N.set(Math.sin(a) * k, y, Math.cos(a) * k);
    c.set(N.x * R * 0.60, H * (0.46 + 0.36 * N.y), N.z * R * 0.60); N.x += (r(i) - 0.5) * 0.9; N.y += (r(i + 50) - 0.3) * 0.7; N.z += (r(i + 90) - 0.5) * 0.9; N.normalize();
    U.set((r(i + 20) - 0.5) * 0.9, 1, (r(i + 30) - 0.5) * 0.9).addScaledVector(N, -U.dot(N)).normalize(); S.crossVectors(U, N).normalize(); const s = size * (0.8 + 0.4 * r(i + 11)) / 2, [u0, v0, u1, v1] = SPRAY[sprays[i % sprays.length]], o = pos.length / 3, cr = r(i + 7), ph = r(i + 8);
    for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.copy(c).addScaledVector(S, e * s).addScaledVector(U, f * s); pos.push(p.x, Math.max(0.02, p.y), p.z); uv.push(e < 0 ? u0 : u1, f < 0 ? v0 : v1); meta.push(Math.min(1, 0.30 + 0.75 * Math.max(0, p.y) / H), cr, ph, 0.35); p.y -= H * 0.25; p.normalize(); p.y += 0.35; p.normalize(); nor.push(p.x, p.y, p.z); }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aLeafMeta', new THREE.Float32BufferAttribute(meta, 4)); g.setIndex(idx); return g;
}
const twigs = (n, R, H, hex, seed) => join(Array.from({ length: n }, (_, i) => { const a = i * 2.4 + seed, r = R * (0.35 + 0.55 * rnd(i, seed)), h = H * (0.48 + 0.34 * rnd(seed, i)), m = [Math.sin(a) * r * 0.42, h * 0.5, Math.cos(a) * r * 0.42], e = [Math.sin(a + 0.2) * r, h, Math.cos(a + 0.2) * r], b = 0.012 + 0.008 * rnd(i, 3); return [rod([Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05], m, b, hex, 0.9, 0, 4), rod(m, e, b * 0.6, hex, 0.9, 0, 3), rod(m, [e[0] * 0.7 + 0.12 * R * (rnd(i, 7) - 0.5) * 3, h * 0.86, e[2] * 0.7 + 0.12 * R * (rnd(7, i) - 0.5) * 3], b * 0.45, hex, 0.9, 0, 3)]; }));
// blossoms over the same dome
function bloom(n, R, H, hues, make, seed) {
  const out = []; for (let i = 0; i < n; i++) { const y = 1 - 0.95 * (i + 0.5) / n, k = Math.sqrt(1 - y * y), a = i * 2.39996 + seed * 2, q = 0.74 + 0.15 * rnd(i, seed); out.push(make([Math.sin(a) * k * R * q, H * (0.45 + 0.54 * y * q), Math.cos(a) * k * R * q], hues[Math.floor(rnd(i * 3, seed) * hues.length)], i)); }
  return join(out);
}
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// flat little petals facing away from the bush: [centre, outward, size, colour] each a pair of triangles
function petals(list) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), u = V3(), w = V3(), p = V3();
  for (const [at, n, s, hex, turn = 0, k = 1] of list) { u.set(n.y, -n.x, 0.3).cross(n).normalize(); w.crossVectors(n, u); const a = Math.cos(turn), b = Math.sin(turn); c.set(hex); const q = [[-1, 0], [0, -0.8], [1, 0], [0, 0.8]].map(([e, f]) => { const g = (e * a - f * b) * s, h = (e * b + f * a) * s; return p.copy(at).addScaledVector(u, g).addScaledVector(w, h).toArray(); }); for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i]); nor.push(n.x, n.y, n.z); col.push(c.r * k, c.g * k, c.b * k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); paint(g, 0xffffff, 0.75); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const out3 = (p, H) => V3(p[0], (p[1] - H * 0.4) * 0.9, p[2]).normalize();
const DAY = V3(0, 1, 0);
const cyme = (H, n = 9) => (p, hex, i) => { const N = out3(p, H), U = V3(N.y, -N.x, 0.2).cross(N).normalize(), W = V3().crossVectors(N, U), l = []; for (let k = 0; k < n; k++) { const a = k * 2.4 + i, r = 0.034 * Math.sqrt(k / n) * 1.5; l.push([V3(...p).addScaledVector(U, Math.cos(a) * r).addScaledVector(W, Math.sin(a) * r).addScaledVector(N, 0.012 - r * 0.25), V3().copy(N).addScaledVector(U, Math.cos(a) * 0.4).addScaledVector(W, Math.sin(a) * 0.4).normalize(), 0.0125 + 0.004 * rnd(k, i), hex, a, 0.82 + 0.25 * rnd(i, k)]); } return petals(l); };
const rosebud = (H) => (p, hex, i) => { const N = out3(p, H).addScaledVector(DAY, 0.5).normalize(), U = V3(N.y, -N.x, 0.2).cross(N).normalize(), W = V3().crossVectors(N, U), l = [], R = 0.034 * (0.75 + 0.5 * rnd(i, 1)); for (const [n, r, up, s, tilt, k] of [[5, 0.75, 0, 0.62, 0.55, 0.8], [5, 0.45, 0.25, 0.5, 0.9, 1], [3, 0.16, 0.42, 0.36, 1.4, 0.68]]) for (let q = 0; q < n; q++) { const a = q * TAU / n + r * 5 + i; l.push([V3(...p).addScaledVector(U, Math.cos(a) * R * r).addScaledVector(W, Math.sin(a) * R * r).addScaledVector(N, R * up), V3().copy(N).addScaledVector(U, Math.cos(a) * tilt).addScaledVector(W, Math.sin(a) * tilt).normalize(), R * s, hex, a, k]); } return petals(l); };
const panicle = (H, n = 34) => (p, hex, i) => { const N = out3(p, H).addScaledVector(DAY, 0.9).normalize(), U = V3(N.y, -N.x, 0.2).cross(N).normalize(), W = V3().crossVectors(N, U), l = [], h = 0.15 + 0.07 * rnd(i, 2); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, a = k * 2.4 + i, r = 0.042 * Math.sin(Math.min(1, t * 3.2 + 0.25) * 1.57) * (1 - t * 0.8); l.push([V3(...p).addScaledVector(N, t * h).addScaledVector(U, Math.cos(a) * r).addScaledVector(W, Math.sin(a) * r), V3().addScaledVector(U, Math.cos(a)).addScaledVector(W, Math.sin(a)).addScaledVector(N, 0.35).normalize(), 0.0145 + 0.005 * rnd(k, i), hex, a, 0.7 + 0.5 * rnd(i, k)]); } return petals(l); };
const dab = (s) => (p, hex, i) => petals([[V3(...p), V3(p[0], 0.4, p[2]).normalize(), s, hex, i], [V3(...p), V3(p[2], 0.5, -p[0]).normalize(), s * 0.8, hex, i, 0.85]]);   // from afar: a spot of colour
const BUSH = {   // radius, height (metres at size 100), cards near and far, sprays, size of a card
  spirea: { R: 0.70, H: 0.95, n: 26, far: 9, s: [0, 1, 0], size: 0.72, wood: 0x4c3a28, flower: (k) => bloom(k ? 26 : 74, 0.70, 0.95, [0xf4f2ea, 0xe9e6dc, 0xf6f0f2], k ? dab(0.045) : cyme(0.95), 3) },
  rose: { R: 0.55, H: 0.85, n: 20, far: 8, s: [3, 2, 3], size: 0.60, wood: 0x46402a, flower: (k) => bloom(k ? 16 : 40, 0.56, 0.90, [0xb8122a, 0xc82f54, 0xecccd2, 0xa80f22, 0xe8b45a], k ? dab(0.04) : rosebud(0.9), 5) },
  lilac: { R: 1.05, H: 2.15, n: 34, far: 12, s: [3, 1, 3, 0], size: 1.10, wood: 0x4a4036, flower: (k) => bloom(k ? 24 : 46, 1.0, 2.15, [0x9468b8, 0xa884c8, 0x8058a4, 0xc4aad8], k ? dab(0.07) : panicle(2.15), 7) },
  wild: { R: 0.85, H: 1.55, n: 22, far: 9, s: [1, 0], size: 0.95, wood: 0x54452f },
};

// ---- grass by itself: a tuft of tall blades gone to seed, and broad-leaved weeds
function tuft(weed, seed) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), tri = (a, b, d, hex, k0, k1) => { c.set(hex); for (const [v, k] of [[a, k0], [b, k0], [d, k1]]) { pos.push(...v); nor.push(v[0] * 1.2, 1, v[2] * 1.2 + 0.2); col.push(c.r * k, c.g * k, c.b * k); } };
  if (!weed) for (let i = 0; i < 64; i++) {   // a sheaf of fine blades, a third of them dry; some carry a feathery ear
    const a = i * 2.4 + seed, q = 0.16 * Math.sqrt(rnd(i, seed)), l = 0.45 + 0.75 * rnd(seed, i), h = 0.36 * l, o = 0.15 * l * rnd(i, 5) + q * 0.7, w = 0.0032 + 0.003 * rnd(i, 2), s = Math.sin(a), k = Math.cos(a), x = s * q, z = k * q, dry = rnd(i, 8) < 0.45;
    const hex = dry ? [0xb39a5e, 0xa68c50, 0xc2ab70][i % 3] : [0x5c7a34, 0x708a40, 0x4c6c2c][i % 3], m = [x + s * o * 0.35, h * 0.6, z + k * o * 0.35], e = [x + s * o, h, z + k * o], t = a + 1.3 * rnd(i, 4), P = (p, f) => [p[0] - Math.cos(t) * w * f, p[1], p[2] + Math.sin(t) * w * f];
    tri(P([x, 0, z], 1), P([x, 0, z], -1), m, hex, 0.42, 0.85); tri(P(m, 0.9), P(m, -0.9), e, hex, 0.8, 1.15); if (i % 2) tri(P(m, 0.9), P([x, 0, z], -1), P(m, -0.9), hex, 0.6, 0.85);
    if (dry && i % 3 === 0) for (let u = 0; u < 3; u++) tri([e[0] - 0.004, e[1] + u * 0.018 - 0.01, e[2]], [e[0] + 0.004, e[1] + u * 0.018 - 0.01, e[2]], [e[0] + (u % 2 ? 0.009 : -0.009), e[1] + u * 0.018 + 0.016, e[2]], 0xcbb684, 1, 1.1);
  } else for (let i = 0; i < 9; i++) {   // burdock and plantain: small rounded leaves on stalks, each of four triangles bent along the midrib
    const a = i * 2.4 + seed, q = 0.05 + 0.10 * rnd(i, seed), L = 0.10 + 0.09 * rnd(seed, i), W = L * (0.30 + 0.14 * rnd(i, 3)), y = 0.04 + 0.13 * rnd(i, 6), s = Math.sin(a), k = Math.cos(a), hex = [0x47702c, 0x5a8436, 0x3c6428][i % 3], at = (f, g, up) => [s * (q + L * f) + k * W * g, y + up, k * (q + L * f) - s * W * g];
    const b0 = at(0, 0, 0), l0 = at(0.42, 1, 0.022), r0 = at(0.42, -1, 0.022), c0 = at(0.45, 0, 0.008), t0 = at(1, 0, -0.02); tri(b0, c0, l0, hex, 0.7, 1); tri(b0, r0, c0, hex, 0.7, 0.9); tri(l0, c0, t0, hex, 0.95, 1.1); tri(c0, r0, t0, hex, 0.85, 1.1); tri([0.004, 0, 0], [-0.004, 0, 0], b0, 0x6a8040, 0.6, 0.8);
  }
  if (weed) for (let i = 0; i < 5; i++) { const a = i * 1.7 + seed, x = Math.sin(a) * 0.05, z = Math.cos(a) * 0.05, h = 0.26 + 0.22 * rnd(i, seed), hue = [0xe8c020, 0x8a74c4, 0xf0ece0, 0xe8c020, 0xf0ece0][i]; tri([x - 0.003, 0, z], [x + 0.003, 0, z], [x * 1.8, h, z * 1.8], 0x5f7a34, 0.7, 1); for (let t = 0; t < 7; t++) { const b = t * 0.9, r = 0.014; tri([x * 1.8, h, z * 1.8], [x * 1.8 + Math.sin(b) * r, h + 0.006, z * 1.8 + Math.cos(b) * r], [x * 1.8 + Math.sin(b + 0.8) * r, h + 0.006, z * 1.8 + Math.cos(b + 0.8) * r], hue, 1, 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.normalizeNormals(); paint(g, 0xffffff, 6.9); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

// The lawn (realYard.js) is grown by a shader that knows nothing of the ditches: a small map around the camera tells it where they are
export const DITCH = { map: { value: null }, rect: { value: new THREE.Vector4(1e9, 1e9, 1, 1) } };
function lawnCut(b, trays) {
  const N = 256, S = 64, px = new Uint8Array(N * N), t = new THREE.DataTexture(px, N, N, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; DITCH.map.value = t;
  const grid = new Map(), key = (x, z) => Math.floor(x / 32) * 10007 + Math.floor(z / 32); for (const q of trays) { const k = key(q[0], q[1]); if (grid.has(k)) grid.get(k).push(q); else grid.set(k, [q]); }
  let X = 1e9, Z = 1e9; b.lodSets.push({ update(x, z) {
    if (Math.abs(x - X) < 6 && Math.abs(z - Z) < 6) return; X = x; Z = z; px.fill(0); const x0 = x - S / 2, z0 = z - S / 2, m = N / S;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, c, yaw] of grid.get(key(x + i * 32, z + j * 32)) || []) for (let u = -1.5; u <= 1.5; u += 0.125) for (let v = -0.375; v <= 0.375; v += 0.125) { const p = Math.floor((a + Math.cos(yaw) * u + Math.sin(yaw) * v - x0) * m), q = Math.floor((c - Math.sin(yaw) * u + Math.cos(yaw) * v - z0) * m); if (p >= 0 && q >= 0 && p < N && q < N) px[q * N + p] = 255; }
    DITCH.rect.value.set(x0, z0, S, S); t.needsUpdate = true;
  } });
}

export async function greenery(dr, mat) {
  if (ANEW) { window.__plant = async () => (await import('./plant.js')).plant(dr); return; }
  const L = await green(); if (!L) return;
  const { builder: b, shared } = dr, add = (root, name, list, levels, step = 5, same = null) => {
    if (!list.length) return null; const M = same || new Float32Array(list.length * 16); if (!same) list.forEach(([x, z, a, s], i) => { const k = s / 100, w = k * (0.86 + 0.28 * rnd(x, z)); putXf(M, i, x, SIDEWALK_Y, z, a, w, k, w); }); b.lodSets.push(new Field(root, name, M, levels, { step })); dr.stats[name] = list.length; return M;
  };
  const flat = (list) => list.map(([x, z, a]) => { const o = [x, z, a, 100]; return o; }), P = (geometry, material = mat) => ({ geometry, material });
  const straight = (name, list, parts, far, root = dr.root) => { if (!list.length) return; const M = new Float32Array(list.length * 16); flat(list).forEach(([x, z, a], i) => putXf(M, i, x, SIDEWALK_Y, z, a)); b.lodSets.push(new Field(root, name, M, [{ parts, maxDist: far }], { step: 8 })); dr.stats[name] = list.length; };
  const tray = ditch(); straight('GR_aryk', L.water, [P(tray, ditchMat(shared, true))], 170); straight('GR_arykdry', L.dry, [P(tray, ditchMat(shared, false))], 170);
  straight('GR_bridge', L.slab.filter((q) => !q[4]), [P(slab())], 130); straight('GR_planks', L.slab.filter((q) => q[4]), [P(planks())], 110);
  lawnCut(b, L.water.concat(L.dry));
  // grass along the lips: bunches laid out for one tray, three layouts in turn
  const edge = (v) => join(Array.from({ length: 11 }, (_, i) => tuft(rnd(i, v) < 0.3, i + v * 3).scale(1.1, 0.5 + 0.55 * rnd(v, i), 0.8).translate((rnd(i, v + 5) - 0.5) * 2.9, 0, (i % 2 ? 1 : -1) * (HW + LIP + 0.06 + 0.16 * rnd(v + 2, i)))));
  for (let v = 0; v < 3; v++) straight(`GR_edge${v}`, L.water.concat(L.dry).filter((q, i) => (Math.floor(q[0] * 3.1) + Math.floor(q[1] * 2.3)) % 3 === v), [P(edge(v))], 48, dr.summer);
  if (dr.outer && OUTER) b.lodSets.push(new OuterDitches(dr.root, dr.outer, { wet: [tray, ditchMat(shared, true), 900], dry: [tray, ditchMat(shared, false), 900], slab: [slab(), mat, 400], grass: [edge(1), mat, 1200, dr.summer] }));
  const leaf = b.mats.leaf, depth = b.mats.leafDepth;
  for (const [k, o] of Object.entries(BUSH)) {
    const near = leaves(o.n, o.R, o.H, o.s, o.size, o.n), far = leaves(o.far, o.R, o.H, o.s, o.size * 1.45, o.n), F = (q) => (o.flower ? [P(o.flower(q))] : []);
    const M = add(dr.summer, `GR_${k}`, L[k], [{ parts: [{ geometry: near, material: leaf, depth }, ...F(0)], maxDist: 34, castShadow: true }, { parts: [P(far, leaf), ...F(1)], maxDist: k === 'lilac' ? 190 : 130 }]);
    add(dr.root, `GR_${k}twigs`, L[k], [{ parts: [P(twigs(k === 'lilac' ? 18 : 13, o.R, o.H, o.wood, o.n))], maxDist: 46, castShadow: true }], 5, M);
  }
  add(dr.summer, 'GR_grass', L.grass, [{ parts: [P(tuft(false, 2))], maxDist: 70 }], 4); add(dr.summer, 'GR_weed', L.weed, [{ parts: [P(tuft(true, 5))], maxDist: 60 }], 4);
}
