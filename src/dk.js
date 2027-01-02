import * as THREE from 'three';
import { SIDEWALK_Y, hash2, pointInPolygon } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { WINTER } from './lawn.js';

// The trade centre DK in the 12th microdistrict: modelled and lit in Blender (scripts/blender/dk) after photographs and the satellite
// picture. Metres of the building: u to the right of somebody in the street, o out of the middle of the front.
export const DK = 62104690;
const O = [2386.675, 6858.61], U = [-0.666316, 0.745669], N = [-0.745669, -0.666316];
const at = (u, o) => [O[0] + U[0] * u + N[0] * o, O[1] + U[1] * u + N[1] * o];
const loc = (x, z) => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (x - O[0]) * N[0] + (z - O[1]) * N[1]];
const box = (u0, u1, o0, o1) => [[u0, o0], [u1, o0], [u1, o1], [u0, o1]];
// what stands on the ground: outline, height
const ANNEX = [[box(-42.95, -23.85, 15, 19.4), 4.1], [box(22.95, 42.6, 16, 20.5), 4.0], [box(-23.75, -16.6, 9, 12.4), 5.5], [box(-16.6, -6.35, 0, 11.0), 5.4], [box(5.35, 17.75, 0, 10.9), 6.0], [box(17.8, 22.87, 9, 13.2), 4.3]];
const SQUARE = box(-47, 48, -3, 45);

export function prepareDk(d, brands) {
  const inSquare = (x, z) => { const [u, o] = loc(x, z); return u > -47 && u < 48 && o > -1.5 && o < 44.6; };
  const wide = (x, z) => { const [u, o] = loc(x, z); return u > -47 && u < 49 && o > -30 && o < 44.6; };
  d.trees = d.trees.filter(([x, z]) => !wide(x, z));
  d.hedges = (d.hedges || []).filter(([x, z]) => !wide(x, z));
  d.parked = d.parked.filter(([x, z]) => !wide(x, z));
  d.yards = (d.yards || []).filter(([x, z]) => !wide(x, z));
  d.lamps = d.lamps.filter(([x, z]) => !inSquare(x, z));
  for (const t of Object.values(d.tiles)) if (t.signs) t.signs = t.signs.filter(([x, z]) => { const [u, o] = loc(x, z); return !(u > -45 && u < 45 && o > -28 && o < 22); });
  if (brands) brands.signs = brands.signs.filter((q) => { const [u, o] = loc(q[1], q[2]); return !(u > -45 && u < 45 && o > -28 && o < 22); });
  // the walk along the front keeps clear of the cafes
  for (const p of d.ped_paths) for (const q of p.pts || p) { const [u, o] = loc(q[0], q[1]); if (u > -52 && u < 66 && o > 16 && o < 23.5) [q[0], q[1]] = at(u, 21.4); }
  for (const e of d.doors || []) if (e.name === 'ДК' && Math.hypot(e.x - O[0], e.z - O[1]) < 60) { [e.x, e.z] = at(-0.5, 11.6); e.yaw = Math.atan2(N[0], N[1]); }
  // cars nose to the hedge, a little askew; free: the crossings and the way to the steps
  const row = (o, u0, u1, lean, seed, skip) => {
    for (let u = u0, i = 0; u < u1; u += 2.85, i++) {
      if (skip.some(([a, b]) => u > a && u < b) || hash2(i, seed) < 0.13) continue;
      const a = lean + (hash2(i, seed + 1) - 0.5) * 0.09, hu = Math.sin(a), ho = -Math.cos(a), k = hash2(i, seed + 2) < 0.12 ? Math.PI : 0;
      const [x, z] = at(u, o + (hash2(i, seed + 3) - 0.5) * 0.7);
      d.parked.push([x, z, Math.atan2(U[0] * hu + N[0] * ho, U[1] * hu + N[1] * ho) + k]);
    }
  };
  row(25.6, -44, 47, 0.24, 5, [[-20.5, -14.5], [-3.6, 2.4], [20.6, 26.6]]);
  row(-31.4, -14, 18, 0, 9, []);
  // hedge between the cars and the walk, a few trees at both ends
  for (const [a, b] of [[-43, -21], [-14, -4], [3, 20], [27, 46]]) for (let u = a; u < b - 1; u += 3.4) { const p = at(u, 22.0), q = at(Math.min(b, u + 3.3), 22.0); d.hedges.push([p[0], p[1], q[0], q[1], 0]); }
  for (const [u, o, h, k] of [[-48.6, 19, 9, 0], [46.4, 13, 8, 0], [47.2, 5, 9.5, 0], [-45.4, 4, 8.5, 0]]) { const [x, z] = at(u, o); d.trees.push([x, z, h, k]); }
  (WINTER.flat ??= []).push(SQUARE.map(([u, o]) => at(u, o)));          // no ruts and mud here (yardFields.js)
}

// kinds of surface: 0 panel, 1 metal, 2 granite, 3 paint, 4 glow, 5 sign, 6 fan, 7 roof, 8 ribbed, 9 leaf, 10 wood, 11 cloth, 12 shop, 13 office, 14 vault
const VAULT = 14;

// pack.py: whole numbers, each the difference to the one before, one component after another
async function load(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  let buf = await res.arrayBuffer();
  const m = new Uint8Array(buf, 0, 2);
  if (m[0] === 0x1f && m[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let at = 4 + n;
  const take = (T, len) => { const a = new T(buf.slice(at, at + len * T.BYTES_PER_ELEMENT)); at += a.byteLength; return a; };
  const weave = (T, k, wide = k) => { const src = take(T, h.nv * k), dst = new T(h.nv * wide); for (let c = 0; c < k; c++) for (let i = 0, v = 0; i < h.nv; i++) dst[i * wide + c] = v = (v + src[c * h.nv + i]) & (T === Int16Array || T === Uint16Array ? 0xffff : 0xff); return dst; };
  const di = take(Int32Array, h.ni), index = new Uint32Array(h.ni);
  for (let i = 0, v = 0; i < h.ni; i++) index[i] = v += di[i];
  const q = weave(Uint16Array, 3), pos = new Float32Array(h.nv * 3);
  for (let i = 0; i < q.length; i++) pos[i] = h.lo[i % 3] + q[i] * h.step;
  const uv = weave(Int16Array, 2), light = weave(Uint16Array, 2), color = weave(Uint16Array, 4), raw = take(Int8Array, h.nv * 3), nor = new Int8Array(h.nv * 4);
  for (let c = 0; c < 3; c++) for (let i = 0; i < h.nv; i++) nor[i * 4 + c] = raw[c * h.nv + i];
  const g = new THREE.BufferGeometry(), set = (k, a, s, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, s, norm));
  set('position', pos, 3); set('normal', nor, 4, true); set('uv', uv, 2); set('aL', light, 2, true); set('aC', color, 4, true);
  const part = (f) => { const l = h.parts.filter(([k]) => f(k)), o = new THREE.BufferGeometry(), a = new Uint32Array(l.reduce((s, p) => s + p[2], 0)); let e = 0; for (const [, from, len] of l) { a.set(index.subarray(from, from + len), e); e += len; } for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(new THREE.BufferAttribute(a, 1)); return o; };
  return { body: part((k) => k !== VAULT), vault: part((k) => k === VAULT) };
}

const VERT_PARS = /* glsl */ `
attribute vec4 aC; attribute vec2 aL;
varying vec3 vC; varying vec2 vQ, vL; varying vec3 vP0, vEye, vN0; flat varying float vK;
`;
const FRAG_PARS = /* glsl */ `
${NOISE_GLSL}
uniform float uSnow, uNight; uniform sampler2D tLight, tSigns;
varying vec3 vC; varying vec2 vQ, vL; varying vec3 vP0, vEye, vN0; flat varying float vK;
float dkLine(float x, float p, float w) { float f = abs(fract(x / p + 0.5) - 0.5) * p, a = fwidth(x); return (1.0 - smoothstep(w, w + a, f)) * smoothstep(p * 0.7, p * 0.2, a); }
// a shelf of goods, in metres
vec3 dkGoods(vec2 q, float s) {
  float row = floor(q.y / 0.36), y = fract(q.y / 0.36) * 0.36, g = floor(q.x / 0.48 + row * 0.37), h = h21(vec2(g, row + s * 90.0)), h2 = h21(vec2(g + 31.0, row + 7.0));
  float w = h2 < 0.4 ? 0.08 : 0.15, top = h2 < 0.4 ? 0.27 : 0.14 + 0.13 * h;
  vec3 c = h < 0.24 ? vec3(0.62, 0.58, 0.50) : h < 0.40 ? vec3(0.46, 0.05, 0.04) : h < 0.54 ? vec3(0.60, 0.40, 0.06) : h < 0.66 ? vec3(0.07, 0.22, 0.08) : h < 0.78 ? vec3(0.24, 0.12, 0.05) : h < 0.88 ? vec3(0.05, 0.14, 0.34) : vec3(0.55, 0.56, 0.56);
  c = mix(c, vec3(0.62, 0.60, 0.55), 0.7 * step(abs(y - top * 0.45), top * 0.16));
  float on = step(y, top) * step(abs(fract(q.x / w) - 0.5), 0.43);
  return mix(vec3(0.10, 0.09, 0.08), c, mix(0.55, on, smoothstep(0.12, 0.04, fwidth(q.x)))) * (1.0 - 0.5 * step(0.335, y));
}
// the room behind a pane: floor, ceiling, back and side walls, all found by one ray
vec3 dkRoom(int k, vec2 q, vec3 rd, float zf, float zc, float seed) {
  bool shop = k == 12;
  float W = shop ? 6.4 : 3.7, D = shop ? 5.5 : 4.2, cell = floor(q.x / W + seed * 7.0), x = q.x + seed * 7.0 * W - cell * W, h = h21(vec2(cell, seed * 53.0)), h2 = h21(vec2(cell + 5.0, seed * 31.0));
  vec3 r = vec3(abs(rd.x) < 1e-4 ? 1e-4 : rd.x, abs(rd.y) < 1e-4 ? 1e-4 : rd.y, max(rd.z, 1e-3));
  float tx = ((r.x > 0.0 ? W : 0.0) - x) / r.x, ty = max(0.0, ((r.y > 0.0 ? zc : zf) - q.y) / r.y), tz = D / r.z, t = min(tx, min(ty, tz));
  vec3 p = vec3(x, q.y, 0.0) + r * t, c;
  vec3 wall = h < 0.3 ? vec3(0.62, 0.56, 0.45) : h < 0.55 ? vec3(0.60, 0.62, 0.60) : h < 0.75 ? vec3(0.45, 0.18, 0.12) : vec3(0.30, 0.36, 0.38);
  float lampy = 0.0, up = p.y - zf;
  if (t == tz) {
    c = wall;
    if (shop) { if (h2 < 0.62) c = up > 0.15 && up < 2.2 ? dkGoods(vec2(p.x, up), h) : c; else { c = up < 1.05 ? vec3(0.20, 0.12, 0.07) : c; if (up > 1.7 && up < 2.4 && abs(p.x - W * 0.5) < 2.2) c = mix(vec3(0.05), vec3(0.75, 0.55, 0.25), step(0.45, h21(floor(vec2(p.x * 5.0, up * 7.0))))); } }
    else if (up > 0.9 && up < 2.1 && abs(p.x - W * 0.5) < 1.0) c = h2 < 0.4 ? vec3(0.05, 0.13, 0.09) : c * 0.8;
  } else if (t == ty) {
    if (r.y > 0.0) { c = vec3(0.70); lampy = step(abs(fract(p.x / 1.8) - 0.5), 0.17) * step(abs(fract(p.z / 1.8 + 0.3) - 0.5), 0.17); }
    else c = vec3(0.46, 0.43, 0.39) * (0.86 + 0.14 * step(0.5, fract((floor(p.x / 0.6) + floor(p.z / 0.6)) * 0.5)));
  } else c = shop && h2 < 0.62 && up > 0.15 && up < 2.0 ? dkGoods(vec2(p.z, up), h + 0.3) : wall * 0.85;
  float lit = shop ? 1.0 : step(h2, 0.45), day = 1.0 - uNight;
  vec3 lamp = h < 0.6 ? vec3(1.0, 0.86, 0.66) : vec3(0.92, 0.97, 1.0);
  c = c * (day * (shop ? 0.30 : 0.20) / (1.0 + 0.45 * p.z) + lamp * lit * (uNight * 0.95 + day * 0.20)) + lampy * lamp * lit * (0.6 + 1.6 * uNight);
  if (!shop) {                                                  // blinds and curtains
    vec3 cl = vec3(0.74, 0.73, 0.68) * (day * 0.26 + lit * uNight * 0.6 * lamp); float g = h21(vec2(floor(q.x / 1.25), seed * 17.0));
    if (g < 0.26) c = mix(c, cl * (0.84 + 0.16 * sin(q.x * 46.0)), 0.85); else if (g < 0.42) c = mix(c, cl * (0.75 + 0.25 * step(0.2, fract(q.y / 0.09))), step(zc - 2.2, q.y) * 0.9);
  } else {                                                      // posters stuck to the glass
    vec2 a = vec2(q.x / 1.45, 0.0); float g = h21(vec2(floor(a.x), seed * 41.0)); vec2 m = abs(vec2((fract(a.x) - 0.5) * 1.45, q.y - zf - 1.25 - g * 0.4));
    if (g < 0.20 && m.x < 0.26 && m.y < 0.36) { vec3 pc = g < 0.06 ? vec3(0.55, 0.06, 0.05) : g < 0.12 ? vec3(0.62, 0.46, 0.06) : vec3(0.60, 0.60, 0.58); c = pc * (0.55 + 0.45 * step(0.45, h21(floor(vec2(q.x * 14.0, q.y * 17.0))))) * (day * 0.55 + uNight * 0.45); }
  }
  return c;
}
`;
const FRAG = /* glsl */ `
int k = int(vK + 0.5); vec2 q = vQ; vec3 c = vC, em = vec3(0.0), Ng = normalize(vN0); float rough = 0.72, metal = 0.0; vec2 bump = vec2(0.0);
vec3 lt = texture2D(tLight, vL).rgb; float ao = lt.r, lamp = lt.g * lt.g * 2.0;
float drip = smoothstep(0.52, 0.85, vnoise(vec2(q.x * 3.1, q.y * 0.22))) , cloud = fbm(q * 0.55 + vK);
if (k == 0) {                                    // sheet panels, 60 cm, each hung a hair askew
  vec2 id = floor(q / 0.6), f = fract(q / 0.6) - 0.5; float h = h21(id), near = smoothstep(0.35, 0.08, max(fwidth(q.x), fwidth(q.y)));
  c *= 0.93 + 0.10 * h * near + 0.05 * (cloud - 0.5);
  bump = ((vec2(h, h21(id + 19.0)) - 0.5) * 0.03 + f * 0.018) * near;
  float seam = max(dkLine(q.x, 0.6, 0.007), dkLine(q.y, 0.6, 0.007)); c *= 1.0 - 0.36 * seam; rough = 0.42 + 0.2 * cloud;
  c *= 1.0 - 0.09 * drip * smoothstep(1.0, 0.2, fract(q.y / 9.7 + 0.02)) - 0.07 * smoothstep(0.45, 0.8, cloud);
}
else if (k == 1) { rough = 0.38; metal = 0.25; c *= 0.94 + 0.10 * cloud; }
else if (k == 2) { float s = vnoise(q * 90.0); c *= 0.84 + 0.22 * cloud + 0.16 * (s - 0.5) * smoothstep(0.02, 0.004, fwidth(q.x)); c *= 1.0 - 0.4 * dkLine(q.x, 1.2, 0.004); rough = 0.62; }
else if (k == 3 || k == 11) { c *= 0.92 + 0.12 * cloud; rough = k == 3 ? 0.55 : 0.9; if (k == 11) c *= 0.93 + 0.07 * smoothstep(0.02, 0.0, abs(fract(q.x) - 0.5)); }
else if (k == 4) { em = c * (0.10 + 2.6 * uNight); rough = 0.35; }
else if (k == 5) { c = texture2D(tSigns, q).rgb; em = c * (0.04 + 1.25 * uNight); rough = 0.4; }
else if (k == 6) { vec2 p = q - 0.5; float r = length(p); c = mix(vec3(0.72), vec3(0.03), smoothstep(0.47, 0.45, r)); c = mix(c, vec3(0.30), step(r, 0.45) * step(0.55, fract(r * 13.0)) * smoothstep(0.05, 0.01, fwidth(q.x))); rough = 0.5; }
else if (k == 7) { c *= 0.84 + 0.30 * fbm(q * 0.35) + 0.10 * (vnoise(q * 14.0) - 0.5); c *= 1.0 - 0.22 * dkLine(q.y, 1.0, 0.02); rough = 0.95; }
else if (k == 8) { float a = fract(q.x / 0.16), n = smoothstep(0.06, 0.015, fwidth(q.x)); bump.x = (step(0.5, a) - 0.5) * smoothstep(0.5, 0.25, abs(fract(q.x / 0.08) - 0.5)) * 0.9 * n; c *= 1.0 - 0.35 * n * step(0.6, a); rough = 0.45; metal = 0.3; }
else if (k == 9) { rough = 0.8; }
else if (k == 10) { float b = floor(q.y / 0.12); c *= 0.72 + 0.5 * h21(vec2(b, floor(q.x / 3.0 + b * 0.37))) * 0.6 + 0.16 * vnoise(vec2(q.x * 2.5, q.y * 60.0)); c *= 1.0 - 0.7 * dkLine(q.y, 0.12, 0.006); rough = 0.6; }
else {
  vec3 V = normalize(vEye), T = vec3(Ng.z, 0.0, -Ng.x);
  em = dkRoom(k, q, vec3(dot(V, T), V.y, -dot(V, Ng)), vC.r * 10.0, vC.g * 10.0, vC.b);
  c = vec3(0.012, 0.016, 0.018); rough = 0.05; vec2 id = floor(q / vec2(1.25, 1.0)); bump = (vec2(h21(id + vC.b), h21(id + 9.0)) - 0.5) * 0.02;
  em *= 0.55 + 0.45 * ao;
}
if (k < 12 && k != 4 && k != 5) {
  float low = smoothstep(0.75, 0.02, vP0.y + 0.25 * vnoise(q * vec2(3.0, 0.7)));
  if (Ng.y < 0.5) c = mix(c, c * vec3(0.55, 0.50, 0.43), low * 0.55);
  c *= 0.22 + 0.78 * smoothstep(0.0, 0.95, ao);
  em += c * min(lamp, 1.6) * uNight * vec3(1.0, 0.87, 0.66) * 0.9;
}
c = mix(c, vec3(0.87, 0.89, 0.93), uSnow * smoothstep(0.35, 0.75, Ng.y) * smoothstep(0.25, 0.8, ao));
diffuseColor.rgb = c;
`;

function material(shared, light, signs) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.customProgramCacheKey = () => 'dk';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSnow: shared.uSnow, uNight: shared.uNight, tLight: { value: light }, tSigns: { value: signs } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = aC.rgb; vK = floor(aC.a * 32.0 + 0.5); vQ = uv / (vK == 5.0 || vK == 6.0 ? 30000.0 : 500.0); vL = aL; vP0 = position; vN0 = normal; vEye = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`).replace('#include <map_fragment>', FRAG)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', '{ vec3 T_ = abs(Ng.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(Ng.z, 0.0, -Ng.x)), B_ = cross(Ng, T_); vec3 n0 = Ng + T_ * bump.x + B_ * bump.y; normal = normalize(normal + (viewMatrix * vec4(uTurn * (n0 - Ng), 0.0)).xyz); }')
      .replace('uniform float uSnow, uNight;', 'uniform float uSnow, uNight; uniform mat3 uTurn;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += em;');
    s.uniforms.uTurn = { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(N[0], N[1]))) };
  };
  return m;
}

export async function buildDk(up) {
  const { shared, physics } = up.b, dir = '/web-assets/dk/', L = new THREE.TextureLoader();
  const pic = (f, srgb) => L.loadAsync(dir + f).then((t) => { t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const [geo, light, signs] = await Promise.all([load(`${dir}dk.bin.gz`), pic('light.webp', false), pic('signs.webp', true)]);
  const root = new THREE.Group(), body = new THREE.Mesh(geo.body, material(shared, light, signs));
  root.name = 'DK'; body.name = 'DK_body'; body.castShadow = body.receiveShadow = true;
  root.add(body);
  const roof = new THREE.Mesh(geo.vault, new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.25, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
  roof.name = 'DK_vault'; roof.renderOrder = 3; root.add(roof);
  root.position.set(O[0], SIDEWALK_Y, O[1]); root.rotation.y = Math.atan2(N[0], N[1]);
  up.root.add(root);
  const T = up._tileAt(O[0], O[1]);
  if (T) T.meshes.push([root, 900]);
  // walls, boxes in front, the posts of the vault; the terrace with its steps
  const ring = up.dk.outer.map((p) => [p[0], p[1]]), solid = (r, h) => physics.addBuildingPoly(r.map(([a, b]) => at(a, b)), 0, SIDEWALK_Y + h);
  physics.addBuildingPoly(ring, 0, SIDEWALK_Y + 9.7);
  for (const [r, h] of ANNEX) solid(r, h);
  const add = (u, o, r, h) => { const [x, z] = at(u, o); physics.addCircle(x, z, r, h); };
  for (const u of [-6.25, 5.25]) add(u, 11.2, 0.12, 5);
  for (const u of [-10.2, 13.4]) for (const s of [-0.5, 0.5]) add(u + s, 22.1, 0.1, 6);
  for (const u of [-8.6, 7.6]) add(u, 19.6, 0.1, 4);
  for (const [u, o] of [[-13.5, 15.6], [9.2, 15.4], [13.6, 15.8]]) add(u, o, 0.5, 2);
  physics.addPlatform(box(-6.3, 5.3, -0.1, 6.8).map(([a, b]) => at(a, b)), 1.65, at(-6.3, 6.8), U, 11.6, 3.9);
  physics.addPlatform(box(-23.75, -16.7, 12.3, 14.9).map(([a, b]) => at(a, b)), 0.9, at(-23.6, 14.9), U, 2.4, 1.8);
  return root;
}
