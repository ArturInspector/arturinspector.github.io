// Ala-Too square as it is since the repair of 2024. Every size here is read off a drone photo of September 2024 whose camera was
// solved from the domes, the flagpole and the monument (OSM places), so the ground of the photo could be laid out as a plan.
// Asphalt from Chuy up to the monument, the flag on its real place, flower beds in the shape of horns, two pools of bowls, the
// round fountain, the curved steps with planters in the south. ?alatoo=0 = the square before.
import { outline } from './smallCull.js';
import { skylineData } from './skyline.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, makeRng, pointInPolygon } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { PARADE_Z, PARADE_K, paradeRing } from './square.js';
import { box, cyl, tint } from './shapes.js';
import { InstanceLodSet } from './instanceLod.js';
import { lifted } from './terrain.js';
import { clothFlag } from './flag.js';

const Q = new URLSearchParams(globalThis.location?.search || '');
export const ALATOO = Q.get('alatoo') !== '0' && Q.get('square') !== '0';
const LITE = Q.get('lite') === '1';
const FLAG = [-30.4, -20.1], MANAS = [11.8, -32.6], TERRACE = 0.75;
// the south half: centre, turned with the avenue
const C = [1.35, 94.3], A = 0.047, CS = Math.cos(A), SN = Math.sin(A);
const at = (u, v, c = C) => [c[0] + u * CS - v * SN, c[1] + u * SN + v * CS];
const turn = (x, z, y = 0, a = A) => new THREE.Matrix4().makeRotationY(-a).setPosition(x, y, z);
const north = (x) => PARADE_Z + PARADE_K * x;                                   // where the slabs of the north half end

// one quarter of the ornament (north-east), as it lies on the photo; the other three are turned by 90 degrees
const HORNS = [
  [[11.7, 67.2], [18.07, 68.0], [17.96, 73.1], [16.9, 76.1], [13.86, 78.25], [10.46, 79.1], [7.7, 78.6], [5.93, 76.1], [8.43, 74.2], [9.93, 75.5], [12.07, 75.3], [13.8, 74.0], [14.57, 70.6]],
  [[19.4, 68.1], [29.57, 68.6], [29.0, 73.1], [26.9, 72.7], [26.5, 70.6], [23.86, 70.6], [21.9, 72.7], [20.3, 70.75]],
  [[24.6, 75.4], [27.07, 74.0], [28.86, 74.3], [28.7, 80.6], [27.86, 85.2], [25.3, 82.5], [22.4, 82.2], [20.1, 82.7], [19.2, 84.9], [20.3, 87.5], [18.5, 89.5], [16.2, 87.0], [15.6, 84.1], [16.2, 81.5], [18.9, 79.1], [26, 78.8], [26.36, 77.4]],
];
const ROUND = [[11.2, 72.9], [23, 86]], LAMP = [18.95, 75.9];
const quarter = ([x, z], k) => { let u = x - C[0], v = z - C[1]; for (let i = 0; i < k; i++) [u, v] = [v, -u]; return [C[0] + u, C[1] + v]; };
const quarters = (p) => [0, 1, 2, 3].map((k) => quarter(p, k));

// before anything reads the map data
export function alaTooData(data) {
  if (!ALATOO) return;
  data.ctx_buildings = skylineData(data.ctx_buildings);
  const here = (x, z) => x > -58 && x < 74 && z > 5 && z < 172;
  data.buildings = data.buildings.filter((b) => Number(b.id) !== 1106163940);          // the glass post at the flag, not a house
  data.lamps = data.lamps.filter(([x, z, , k]) => !(here(x, z) && (k !== 2 || (z > 66 && z < 160 && x > -56 && x < 58))));
  for (const [x, z] of quarters(LAMP)) data.lamps.push([x, z, 0.3, 2]);
  for (const s of [-1, 1]) for (const v of [-24, 24]) data.lamps.push([...at(s * 31.5, v), 0, 2]);
  for (const r of ROUND) for (const [x, z] of quarters(r)) data.trees.push([x, z, 5.2, 0]);
  // no trolley wires over the square any more
  if (data.trolley) {
    data.trolley.spans = data.trolley.spans.filter((s) => !(s[0] > -60 && s[0] < 76 && s[1] < 62 && s[1] > 20));
    data.trolley.wires = data.trolley.wires.flatMap((w) => { const l = w.filter(([x, z]) => x <= -60 && z < 80), r = w.filter(([x, z]) => x >= 76 || z >= 80); return l.length + r.length === w.length && !(l.length && r.length) ? [w] : [l, r].filter((q) => q.length > 1); });
  }
  for (const m of data.marks) if (m.k === 'zebra_y' && Math.abs(m.q[0]) < 110 && m.q[1] > -60 && m.q[1] < 75) m.k = 'zebra';
  // thin white lines of the parade ground
  const line = (x0, z0, x1, z1, w) => { const l = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / l * w / 2, nz = (x1 - x0) / l * w / 2; data.marks.push({ k: 'dash', q: [x0 + nx, z0 + nz, x1 + nx, z1 + nz, x1 - nx, z1 - nz, x0 - nx, z0 - nz] }); };
  for (const d of [3.1, 4.4, 5.4, 11.2]) for (let x = -55; x < 72; x += 12.7) line(x, north(x) + d, x + 12.7, north(x + 12.7) + d, 0.13);
  line(-55.4, north(-55.4) + 0.3, -56.4, 31, 0.13);
}

// --- materials: world position, snow and a bit of noise for all of them
export function worldMat(shared, key, params, code, extra = {}) {
  const m = new THREE.MeshStandardMaterial(params);
  m.customProgramCacheKey = () => `alatoo-${key}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSnow: shared.uSnow, uTime: shared.uTime, uNight: shared.uNight, ...extra.uniforms });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;\nvarying vec3 vWN;\nuniform float uTime;\n${extra.vhead || ''}`)
      .replace('#include <beginnormal_vertex>', extra.vnormal || '#include <beginnormal_vertex>').replace('#include <begin_vertex>', extra.vpos || '#include <begin_vertex>')
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 wq = vec4(transformed, 1.0); vec3 wn = objectNormal;
#ifdef USE_INSTANCING
wq = instanceMatrix * wq; wn = mat3(instanceMatrix) * wn;
#endif
vW = (modelMatrix * wq).xyz; vWN = normalize(mat3(modelMatrix) * wn);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;\nuniform float uTime;\nuniform float uNight;\nvarying vec3 vW;\nvarying vec3 vWN;\n${extra.head || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${code}
${extra.dry ? '' : `if (uSnow > 0.01) { float _s = smoothstep(0.45, 0.85, vWN.y) * smoothstep(0.2, 0.7, vnoise(vW.xz * 1.3) * 0.5 + uSnow * 0.7) * uSnow; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.72), _s); }`}`);
    if (extra.emissive) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${extra.emissive}`);
    if (extra.normal) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', extra.normal);
  };
  return m;
}

let M = null;
export function squareMaterials(shared) {
  if (M) return M;
  M = {
    painted: worldMat(shared, 'paint', { vertexColors: true, roughness: 0.82 }, 'diffuseColor.rgb *= 0.86 + 0.24 * vnoise(vW.xz * 3.1 + vW.y * 5.0);'),
    // light granite of kerbs and basins, sawn blocks
    stone: worldMat(shared, 'stone', { vertexColors: true, roughness: 0.7 }, `float _g = vnoise(vW.xz * 38.0 + vW.y * 31.0) * 0.5 + vnoise(vW.xz * 90.0 - vW.y * 70.0) * 0.5;
float _st = smoothstep(0.35, 0.8, vnoise(vec2(vW.x * 1.7 + vW.z * 1.3, vW.y * 0.6)));
diffuseColor.rgb *= (0.80 + 0.34 * _g) * mix(1.0, 0.82, _st * step(vWN.y, 0.5));`),
    // salmon granite in blocks, no two alike
    granite: worldMat(shared, 'granite', { vertexColors: true, roughness: 0.5 }, `vec3 _n = abs(vWN);
vec2 _b = (_n.y > 0.7 ? vW.xz : _n.x > _n.z ? vW.zy : vW.xy) / vec2(1.05, 0.56);
float _r = floor(_b.y); _b.x += h21(vec2(_r, 3.0)) * 0.9; vec2 _i = floor(_b), _e = min(fract(_b), 1.0 - fract(_b)) * vec2(1.05, 0.56);
float _k = h21(_i + 7.0), _aa = fwidth(vW.y) + fwidth(vW.x) + fwidth(vW.z);
vec3 _c = mix(vec3(0.50, 0.225, 0.150), vec3(0.62, 0.315, 0.215), _k) * (0.86 + 0.24 * h21(_i + 19.0));
_c *= 0.86 + 0.28 * vnoise(vW.xz * 34.0 + vW.y * 29.0);
_c = mix(_c, _c * 0.42, (1.0 - smoothstep(0.004, 0.013 + _aa, min(_e.x, _e.y))) * (1.0 - smoothstep(0.03, 0.22, _aa)));
diffuseColor.rgb *= _c;`),
    bronze: worldMat(shared, 'bronze', { vertexColors: true, roughness: 0.46, metalness: 0.62, side: THREE.DoubleSide }, `float _p = vnoise(vW.xy * 1.7 + vW.z) * 0.6 + vnoise(vW.zy * 6.0) * 0.4;
diffuseColor.rgb *= mix(vec3(0.165, 0.135, 0.095), vec3(0.15, 0.175, 0.14), smoothstep(0.3, 0.75, _p + vWN.y * 0.18));`),
    brass: new THREE.MeshStandardMaterial({ color: 0xc79a4a, metalness: 0.8, roughness: 0.35 }),
    // a carpet of marigolds and salvia: blossoms near, the mean colour far
    flowers: worldMat(shared, 'flowers', { vertexColors: true, roughness: 0.95 }, FLOWER_GLSL),
    water: worldMat(shared, 'water', { color: 0x46544f, roughness: 0.10, metalness: 0.0, envMapIntensity: 1.0 }, `vec2 _t = fract(vW.xz / 0.6);
diffuseColor.rgb *= (0.62 + 0.5 * vnoise(vW.xz * 1.4 + uTime * 0.35)) * (1.0 - 0.28 * step(0.93, max(_t.x, _t.y)));
float _fo = vnoise(vW.xz * 4.0 + vec2(uTime * 0.6, -uTime * 0.4)) * vnoise(vW.xz * 11.0 - uTime * 0.9) * (0.6 + 0.8 * vnoise(vW.xz * 0.45)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.68, 0.69), smoothstep(0.34, 0.62, _fo) * 0.5 * (1.0 - 0.8 * smoothstep(35.0, 130.0, distance(vW, cameraPosition))));`, {
      normal: `vec2 _wp = vW.xz; vec3 _wn = normalize(vec3((vnoise(_wp * 5.2 + uTime * 1.1) - 0.5) * 0.34 + (vnoise(_wp * 13.0 - uTime * 1.7) - 0.5) * 0.2, 1.0, (vnoise(_wp * 5.7 - uTime * 0.9 + 9.0) - 0.5) * 0.34 + (vnoise(_wp * 12.0 + uTime * 1.5 + 4.0) - 0.5) * 0.2));
normal = normalize((viewMatrix * vec4(mix(_wn, vec3(0.0, 1.0, 0.0), uSnow), 0.0)).xyz);` }),
    leaf: worldMat(shared, 'leaf', { vertexColors: true, roughness: 0.95 }, 'diffuseColor.rgb *= (0.45 + 0.9 * vnoise(vW.xz * 17.0 + vW.y * 23.0)) * (0.7 + 0.5 * vnoise(vW.zy * 31.0 + vW.x * 11.0));'),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa1a6, metalness: 0.75, roughness: 0.36 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb6c0, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2, depthWrite: false }),
  };
  return M;
}
const FLOWER_GLSL = `vec2 _q = vW.xz; float _d = distance(vW, cameraPosition), _near = 1.0 - smoothstep(12.0, 55.0, _d);
vec3 _b = diffuseColor.rgb; _b.g *= 0.55 + 0.95 * vnoise(_q * 0.55 + 3.0); _b *= 0.78 + 0.45 * vnoise(_q * 1.9);
float _fa = fwidth(_q.x) + fwidth(_q.y), _cov = mix(0.62, smoothstep(0.34, 0.56, vnoise(_q * 4.6) * 0.6 + vnoise(_q * 10.0 + 7.0) * 0.4), 1.0 - smoothstep(0.08, 0.35, _fa));
vec3 _far = mix(vec3(0.045, 0.080, 0.020), _b, _cov * 0.88);
if (_near > 0.0) { vec2 _v = voronoiFast(_q * 6.5); vec3 _c = _b * (0.75 + 0.75 * fract(_v.y * 7.31)); _far = mix(_far, mix(vec3(0.035, 0.07, 0.016), _c, smoothstep(0.52, 0.24, _v.x)), _near); }
diffuseColor.rgb = mix(_far, vec3(0.085, 0.06, 0.045), smoothstep(0.2, 0.5, uSnow));`;

function flagTexture() {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 720;
  const g = c.getContext('2d'); g.fillStyle = '#e3051b'; g.fillRect(0, 0, 1200, 720); g.translate(600, 360);
  g.fillStyle = '#ffc400';
  for (let i = 0; i < 40; i++) { g.save(); g.rotate(i * Math.PI / 20); g.beginPath(); g.moveTo(-9.5, -150); g.lineTo(0, -218); g.lineTo(9.5, -150); g.closePath(); g.fill(); g.restore(); }
  g.beginPath(); g.arc(0, 0, 142, 0, 7); g.fill();
  g.strokeStyle = '#e3051b'; g.lineWidth = 11; g.beginPath(); g.arc(0, 0, 112, 0, 7); g.stroke();
  g.beginPath(); g.arc(0, 0, 108, 0, 7); g.clip(); g.lineWidth = 9;
  for (const s of [0, 1]) { g.save(); g.rotate(s ? Math.PI / 4 : -Math.PI / 4); for (const o of [-30, 0, 30]) { g.beginPath(); g.moveTo(-130, o + 26); g.quadraticCurveTo(0, o - 26, 130, o + 26); g.stroke(); } g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// the flower carpet on the south slope: a green field with a round red and yellow ornament
function carpetTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768; const g = c.getContext('2d');
  g.fillStyle = '#5f7f22'; g.fillRect(0, 0, 1024, 768); g.lineCap = 'round';
  const ring = (r, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.ellipse(512, 384, r * 1.35, r, 0, 0, 7); g.stroke(); };
  ring(250, 34, '#d9a514'); ring(205, 62, '#b51f17'); ring(120, 26, '#d9a514'); ring(70, 40, '#b51f17');
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const [col, w] of [['#d9a514', 54], ['#b51f17', 30]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(512 + sx * 420, 384 + sy * 290, 52, sy * sx > 0 ? 0.4 : 1.2, sy * sx > 0 ? 4.6 : 5.6); g.stroke(); }
  g.strokeStyle = '#d9b514'; g.lineWidth = 26; g.strokeRect(13, 13, 998, 742);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// --- water in the air
export function spray(shared, jets, sheets, drops) {
  const pos = [], q = [], p = [], idx = [], N = 7;
  for (const [x, y, z, h, w] of jets) {
    const ph = Math.abs(Math.sin(x * 12.9 + z * 78.2)), k = pos.length / 3;
    for (let i = 0; i <= N; i++) for (const s of [-1, 1]) { pos.push(x, y, z); q.push(s, i / N); p.push(h, ph, w, 0); }
    for (let i = 0; i < N; i++) { const a = k + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  for (const [ax, az, bx, bz, y0, y1] of sheets) {
    const k = pos.length / 3, L = Math.hypot(bx - ax, bz - az);
    for (const [x, y, z, s, t] of [[ax, y0, az, 0, 0], [bx, y0, bz, L, 0], [ax, y1, az, 0, 1], [bx, y1, bz, L, 1]]) { pos.push(x, y, z); q.push(s, t); p.push(0, 0, 0, 1); }
    idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2)); g.setAttribute('aP', new THREE.Float32BufferAttribute(p, 4)); g.setIndex(idx);
  const U = { uTime: shared.uTime, uNight: shared.uNight, uSnow: shared.uSnow };
  const light = 'vec3 lit(vec3 c, float id) { vec3 n = mix(vec3(0.10, 0.22, 0.75), vec3(0.62, 0.12, 0.55), step(0.5, id)); return mix(c, n * 1.15 + 0.10, uNight); }';
  const m = new THREE.Mesh(g, lifted(new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec2 aQ; attribute vec4 aP; varying vec2 vQ; varying vec4 vP; uniform float uTime;
void main() { vQ = aQ; vP = aP; vec3 p = position;
  if (aP.w < 0.5) { float t = aQ.y; vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - position)); p += r * aQ.x * aP.z * (0.16 + 1.05 * pow(t, 1.3)); p.y += aP.x * t * (0.94 + 0.06 * sin(uTime * 3.0 + aP.y * 20.0)); p.x += 0.10 * aP.x * t * t * 0.5; }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${NOISE_GLSL}
varying vec2 vQ; varying vec4 vP; uniform float uTime; uniform float uNight; uniform float uSnow; ${light}
void main() { float a; vec3 c = vec3(0.86, 0.90, 0.93);
  if (vP.w > 0.5) { float s = vnoise(vec2(vQ.x * 13.0, vQ.y * 1.2 + uTime * 2.4)) * 0.55 + vnoise(vec2(vQ.x * 41.0, vQ.y * 2.6 + uTime * 4.4)) * 0.5; a = 0.16 + smoothstep(0.35, 0.95, s) * 0.5; c *= 0.82 + 0.2 * s; }
  else { float s = vQ.x, t = vQ.y, ph = vP.y;
    float n = vnoise(vec2(s * 4.0 + ph * 9.0, t * 6.0 - uTime * 3.0 + ph * 20.0)), n2 = vnoise(vec2(s * 15.0 - ph * 4.0, t * 21.0 - uTime * 6.5));
    float core = exp(-s * s * mix(9.0, 2.6, t)) * smoothstep(1.0, 0.72, abs(s));
    a = core * mix(1.0, n * 0.95 + n2 * 0.55, smoothstep(0.1, 0.6, t)) * (1.0 - smoothstep(0.55 + 0.35 * n, 1.0, t)); a = clamp(a * 1.25, 0.0, 0.92); c *= 0.80 + 0.3 * n2; }
  a *= 1.0 - smoothstep(0.1, 0.4, uSnow); if (a < 0.012) discard; gl_FragColor = vec4(lit(c, step(0.5, fract(vP.y * 7.0))), a); }` })));
  m.name = 'AlaTooJets'; m.renderOrder = 3; m.frustumCulled = false;
  // drops that fall around the jets
  const rng = makeRng(8), o = [], v = [], h = [];
  for (const [x, y, z, H, spread, n] of drops) for (let i = 0; i < (LITE ? n / 2 : n); i++) { const a = rng.range(0, 6.283), r = Math.sqrt(rng.next()) * spread; o.push(x, y, z); v.push(rng.next(), Math.cos(a) * r, Math.sin(a) * r); h.push(H * rng.range(0.65, 1.0)); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(o, 3)); dg.setAttribute('aV', new THREE.Float32BufferAttribute(v, 3)); dg.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
  const pts = new THREE.Points(dg, lifted(new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aV; attribute float aH; uniform float uTime; varying float vA;
void main() { float t = fract(uTime * 0.62 + aV.x); vec3 p = position; p.y += aH * 4.0 * t * (1.0 - t) - t * t * 0.6; p.xz += aV.yz * t; vA = 0.55 * smoothstep(0.0, 0.25, t); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(26.0 / max(1.0, -mv.z), 1.0, 5.0); vA *= clamp(60.0 / max(1.0, -mv.z), 0.15, 1.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; uniform float uNight; uniform float uSnow; ${light}
void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(lit(vec3(0.88, 0.93, 0.97), 0.0), vA * smoothstep(0.5, 0.15, r) * (1.0 - smoothstep(0.1, 0.4, uSnow))); }` })));
  pts.frustumCulled = false; pts.renderOrder = 4; pts.name = 'AlaTooDrops';
  return [m, pts];
}

const area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
// the same outline d metres further in
export function inset(ring, d) {
  const n = ring.length, sg = area(ring) > 0 ? 1 : -1;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], e = (s, t) => { const l = Math.hypot(t[0] - s[0], t[1] - s[1]); return [(t[0] - s[0]) / l, (t[1] - s[1]) / l]; };
    const u = e(a, p), w = e(p, b), n1 = [-u[1] * sg, u[0] * sg], n2 = [-w[1] * sg, w[0] * sg], k = 1 + n1[0] * n2[0] + n1[1] * n2[1], m = Math.min(1.7, 1 / Math.max(k, 0.3));
    return [p[0] + (n1[0] + n2[0]) * d * m, p[1] + (n1[1] + n2[1]) * d * m];
  });
}
const slab = (ring, y0, y1, holes = []) => {
  const v = (r) => r.map(([x, z]) => new THREE.Vector2(x, -z)), s = new THREE.Shape(v(ring)); for (const h of holes) s.holes.push(new THREE.Path(v(h)));
  return new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0);
};
const circle = (x, z, r, n = 28) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.28319) * r, z + Math.sin(i / n * 6.28319) * r]);
// a clipped bush with an uneven skin
export function bush(rng, s, tall = 1) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, o = rng.range(0, 40);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = s * (1 + 0.13 * Math.sin(x * 9 + o) * Math.sin(y * 8 + z * 7 + o) + 0.06 * Math.sin(x * 23 + z * 19 + o)) * (tall > 1.4 ? 1 - 0.45 * Math.max(0, y) : 1); p.setXYZ(i, x * k, y * s * tall * (0.94 + 0.06 * Math.sin(x * 31 + z * 27)), z * k); }
  g.computeVertexNormals(); return g;
}

// a tuft of blossoms for one instance
const bloom = (r, hex, a, x, y, z) => {   // six notched petals round a raised, darker heart
  const N = 12, p = [], c = [], A2 = new THREE.Color(hex), B2 = A2.clone().multiplyScalar(0.42), q = new THREE.Euler(0.5 * Math.sin(a * 3), a, 0.5 * Math.cos(a * 2)), v = new THREE.Vector3();
  for (let i = 0; i < N; i++) for (const [t, k] of [[-1, 0], [i, 1], [i + 1, 1]]) { const w = t < 0 ? 0 : r * (t % 2 ? 0.72 : 1), e = t * Math.PI * 2 / N; v.set(Math.cos(e) * w, k ? -r * 0.12 : r * 0.30, -Math.sin(e) * w).applyEuler(q); p.push(x + v.x, y + v.y, z + v.z); (k ? A2 : B2).toArray(c, c.length); }
  const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); return g2; };
export const tuft = (cols) => { const l = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.04 + 0.022 * i, y = 0.15 + 0.022 * ((i * 5) % 4); l.push(bloom(0.040 + 0.008 * (i % 3), cols[i % cols.length], a, Math.cos(a) * r, y, Math.sin(a) * r)); }
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.2, q = tint(new THREE.PlaneGeometry(0.07, 0.17).rotateX(-0.75).translate(0, 0.075, 0.07 + 0.06 * (i % 3)).rotateY(a), [0x35591c, 0x476f26, 0x2c4c18][i % 3]); q.deleteAttribute('uv'); l.push(q); } return mergeGeometries(l); };
let _tm = null;
export const tuftMaterial = (shared) => (_tm ??= worldMat(shared, 'tuft', { vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }, 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.075, 0.05), smoothstep(0.2, 0.5, uSnow));'));

export async function buildAlaToo(builder, holder) {
  const { shared, physics } = builder, m = squareMaterials(shared), g = new THREE.Group(), rng = makeRng(2309);
  g.name = 'AlaToo'; g.position.y = SIDEWALK_Y; holder.add(g);
  const P = {};
  const put = (kind, geo, hex = 0xffffff, mx = null) => { let q = tint(geo, hex); if (mx) q.applyMatrix4(mx); for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'color'].includes(a)) q.deleteAttribute(a); (P[kind] ??= []).push(q); };
  const jets = [], sheets = [], drops = [], clumps = [[], [], []];
  const kitReady = builder.gltfLoader.loadAsync('/web-assets/ala_too/kit.glb');

  // ---- parade ground: asphalt from the avenue to the monument, a granite edge
  const ring = paradeRing(), rg = new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, 0.004 - SIDEWALK_Y, 0);
  const field = new THREE.Mesh(rg, builder.mats.road); field.receiveShadow = true; field.name = 'ParadeGround'; g.add(field);
  for (let x = -57; x < 74; x += 1.3) put('stone', box(1.27, 0.24, 0.36, 0, -0.1 + rng.range(-0.004, 0.004), 0), new THREE.Color(0xb9aca0).multiplyScalar(rng.range(0.86, 1.06)), turn(x + 0.65, north(x + 0.65) - 0.16));

  // ---- the flag: granite podium, glass post of the guard, a pole of 43 m
  const [fx, fz] = FLAG, F = turn(fx, fz);
  put('granite', box(14.8, 0.9, 7.6, 0.6, 0.45, -0.6), 0xffffff, F);
  put('stone', box(14.5, 0.06, 7.3, 0.6, 0.93, -0.6), 0xb7aea4, F);
  for (let i = 0; i < 6; i++) put('stone', box(3.4, 0.15, 0.36, 5.6, 0.075 + (5 - i) * 0.15 - 0.0, 3.4 + i * 0.36), 0xc2bbb0, F);
  physics.addPlatform([[-6.8, -4.4], [8, -4.4], [8, 3.2], [-6.8, 3.2]].map(([u, v]) => at(u, v, FLAG)), 0.95, at(3.9, 3.2, FLAG), [CS, SN], 3.4, 2.2);
  for (const [x, z] of [[-6.6, -4.2], [7.8, -4.2], [-6.6, 3.0], [7.8, 3.0]]) put('painted', cyl(0.16, 0.16, 0.35, x, 0.95, z, 10), 0xc9c6be, F);   // floodlights
  const post = (sx, sy, sz, x, y, z) => put('steel', box(sx, sy, sz, x, y, z), 0xffffff, F);
  for (const x of [-1.9, 0, 1.9]) for (const z of [-1.5, 1.5]) post(0.1, 2.9, 0.1, x, 2.4, z);
  for (const y of [1.0, 3.85]) { for (const z of [-1.5, 1.5]) post(3.9, 0.14, 0.14, 0, y, z); for (const x of [-1.9, 1.9]) post(0.14, 0.14, 3.1, x, y, 0); }
  for (const x of [-0.95, 0.95]) { post(0.06, 0.06, 3.0, x, 3.88, 0); put('painted', box(1.2, 0.04, 1.5, x, 1.0, 0.2), 0x8f1420, F); }
  put('steel', cyl(0.34, 0.12, 43, 0, 0.9, 0, 20), 0xffffff, F); put('brass', new THREE.SphereGeometry(0.28, 16, 12).translate(0, 44.1, 0), 0xffffff, F);
  for (const [w, h, d, x, y, z] of [[3.8, 2.7, 0.03, 0, 2.42, -1.5], [0.03, 2.7, 3, -1.9, 2.42, 0], [0.03, 2.7, 3, 1.9, 2.42, 0], [3.9, 0.04, 3.1, 0, 3.93, 0]]) put('glass', box(w, h, d, x, y, z), 0xffffff, F);
  physics.addCircle(fx, fz, 0.5, 40); { const [x, z] = at(0, -1.5, FLAG); physics.addBox(x, z, 4, 0.2, -A, 4); for (const s of [-1.9, 1.9]) { const [a, b] = at(s, 0, FLAG); physics.addBox(a, b, 0.2, 3, -A, 4); } }
  // two guards of honour in the post
  for (const x of [-0.95, 0.95]) {
    const U = 0x2f3a2c, y = 1.02, B = (sx, sy, sz, a, b, c, hex) => put('painted', box(sx, sy, sz, x + a, y + b, 0.25 + c), hex, F);
    for (const s of [-0.09, 0.09]) { put('painted', cyl(0.07, 0.085, 0.45, x + s, y, 0.25, 8), 0x15120f, F); put('painted', cyl(0.085, 0.1, 0.45, x + s, y + 0.42, 0.25, 8), U, F); put('painted', cyl(0.05, 0.06, 0.62, x + s * 2.7, y + 0.82, 0.25, 8), U, F); }
    put('painted', cyl(0.17, 0.2, 0.62, x, y + 0.85, 0.25, 12), U, F); B(0.37, 0.05, 0.27, 0, 0.98, 0, 0xe8e4da); put('painted', new THREE.SphereGeometry(0.105, 12, 10).translate(x, y + 1.6, 0.25), 0xb98563, F);
    put('painted', cyl(0.12, 0.17, 0.09, x, y + 1.66, 0.25, 14), U, F); put('painted', cyl(0.125, 0.125, 0.04, x, y + 1.64, 0.25, 14), 0xa81820, F); put('painted', cyl(0.018, 0.018, 1.25, x + 0.27, y + 0.1, 0.36, 6), 0x4a2f1c, F);
  }
  // thin red cloth: lit from the front or glowing with the sun behind it
  const cloth = worldMat(shared, 'cloth', { map: flagTexture(), roughness: 0.8, side: THREE.DoubleSide }, 'diffuseColor.rgb *= 0.96;', { dry: true, uniforms: { uSunDir: shared.uSunDir }, head: 'uniform vec3 uSunDir;',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (abs(dot(normalize(vWN), uSunDir)) * 0.42 + 0.10) * (1.0 - uNight * 0.45);' });
  const flag = clothFlag(cloth, shared, 15, 9.4, LITE); flag.position.set(fx + 0.12, 43.7, fz); flag.rotation.y = 0.25; flag.castShadow = true; g.add(flag);

  // ---- the monument on its terrace
  const [mx, mz] = MANAS, T = [[-4.5, -47], [28.5, -47], [28.5, -21.5], [-4.5, -21.5]];
  put('stone', slab(T, 0, TERRACE), 0xc4bdb2);
  for (let i = 0; i < 5; i++) { const h = TERRACE - 0.15 * i; if (i) { put('stone', box(0.42, h, 25.5, -4.5 - 0.42 * (i - 0.5), h / 2, -34.25), i % 2 ? 0xd2ccc1 : 0xb9b2a7); put('stone', box(33 + 0.84 * i, h, 0.42, 12, h / 2, -21.5 + 0.42 * (i - 0.5)), i % 2 ? 0xd2ccc1 : 0xb9b2a7); } }
  physics.addPlatform(T, TERRACE, [-4.5, -47], [0, 1], 25.5, 1.7); physics.addPlatform(T, TERRACE, [-4.5, -21.5], [1, 0], 33, 1.7);   // steps on the west and the south
  for (const [w, d, x, z] of [[15.6, 0.9, 11.2, -13.9], [0.9, 7, 3.9, -17.6], [0.9, 7, 18.6, -17.6], [2.2, 0.9, 2.4, -19.4], [2.2, 0.9, 20.0, -19.4]]) { put('granite', box(w, 0.85, d, x, 0.42, z)); put('stone', box(w + 0.1, 0.07, d + 0.1, x, 0.88, z), 0xa58d80); physics.addBox(x, z, w, d, 0, 1.0); }
  const bed = (x0, x1, z0, z1, y, hex, edge = 0xb0a598) => { const r = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; put('stone', slab(r, 0, y + 0.22, [inset(r, 0.3)]), edge); put('flowers', slab(inset(r, 0.3), 0, y + 0.26), hex); sow(inset(r, 0.45), y + 0.26, hex === 0xb8b01c ? 2 : 0); };
  const sow = (r, y, kind, step = 0.3) => {
    if (LITE) return; const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += step) for (let z = Math.min(...zs); z < Math.max(...zs); z += step) {
      const X = x + rng.range(-0.13, 0.13), Z = z + rng.range(-0.13, 0.13); if (!pointInPolygon(X, Z, r)) continue;
      const k = kind === 0 && rng.next() < 0.45 ? 1 : kind, s = rng.range(0.8, 1.25);
      clumps[k].push(new THREE.Matrix4().makeRotationY(rng.range(0, 6.28)).scale(new THREE.Vector3(s, s, s)).setPosition(X, y + SIDEWALK_Y - 0.05, Z));
    }
  };
  bed(-4.2, -0.6, -37.6, -32, TERRACE, 0xb8a018); bed(24.6, 28.2, -36.4, -30.8, TERRACE, 0xb8a018); bed(-4.2, -0.6, -46.6, -41.5, TERRACE, 0xb8b01c); bed(24.6, 28.2, -46.6, -41.5, TERRACE, 0xb8b01c);
  for (const x of [-14.4, 0.2, 25.2, 39.4]) for (const z of [-57, -64.6, -72.3, -80]) bed(x - 2.9, x + 2.9, z - 2.5, z + 2.5, 0.02, (x + z) % 2 > 0.7 ? 0xc05212 : 0x7d8c1f);
  // the two long pools of the north half
  for (const R of [[[-23.12, -85.35], [-26.01, -35.83], [-43.84, -36.86], [-40.96, -86.37]], [[52.15, -80.99], [69.01, -80.02], [66.06, -29.25], [49.19, -30.23]]]) {
    put('stone', slab(inset(R, -0.55), -0.3, 0.42, [inset(R, 0.25)]), 0xbdb5aa); put('water', slab(inset(R, 0.2), -0.1, 0.24));
    const c = R.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]), L = 21, d = [0.058, -0.9983];
    for (let i = -3; i <= 3; i++) { const x = c[0] + d[0] * i * L / 3.4, z = c[1] + d[1] * i * L / 3.4; jets.push([x, 0.25, z, 5.2, 1.25]); drops.push([x, 0.6, z, 4.2, 2.2, 46]); for (const s of [-1, 1]) jets.push([x + s * 5.2, 0.25, z + 2.2, 2.4, 0.7]); }
    for (let i = 0; i < 4; i++) { const a = inset(R, -0.55)[i], b = inset(R, -0.55)[(i + 1) % 4]; physics.addBox((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.8, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), 0.7); }
  }

  // ---- flower beds in the shape of horns
  for (let k = 0; k < 4; k++) {
    for (const h of HORNS) {
      const r = h.map((p) => quarter(p, k)), i1 = inset(r, 0.12), i2 = inset(r, 0.78);
      put('stone', slab(r, 0, 0.13, [i1]), 0x6d655c); put('flowers', slab(i1, 0, 0.25), 0xd0ab12); put('flowers', slab(i2, 0, 0.36), 0xc0330b);
      sow(inset(r, 0.95), 0.36, 0); sow(inset(r, 0.3), 0.25, 2, 0.42);
    }
    for (const c of ROUND) { const [x, z] = quarter(c, k); put('granite', slab(circle(x, z, 1.5), 0, 0.32, [circle(x, z, 1.22)])); put('flowers', slab(circle(x, z, 1.24), 0, 0.34), 0xc4500e); sow(circle(x, z, 1.05), 0.34, 0); physics.addCircle(x, z, 1.5, 0.6); }
  }

  // ---- the round fountain
  { const [x, z] = [1.2, 93.8], R = 8.1, cy = (r, h, y, n = 64) => new THREE.CylinderGeometry(r, r, h, n).translate(x, y, z);
    put('stone', new THREE.LatheGeometry([[R + 0.35, 0], [R + 0.35, 0.12], [R + 0.1, 0.16], [R + 0.02, 0.5], [R + 0.16, 0.56], [R + 0.16, 0.66], [R - 0.8, 0.66], [R - 0.8, 0.1]].map(([a, b]) => new THREE.Vector2(a, b)), 72).translate(x, 0, z), 0xe2ddd3);
    put('water', cy(R - 0.75, 0.06, 0.44)); for (const r of [5.4, 3.0]) put('stone', new THREE.TorusGeometry(r, 0.07, 6, 60).rotateX(Math.PI / 2).translate(x, 0.5, z), 0x8a8a86);
    jets.push([x, 0.5, z, 8.6, 1.9]); drops.push([x, 0.7, z, 7.6, 3.4, 150]);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28319; jets.push([x + Math.cos(a) * 5.4, 0.5, z + Math.sin(a) * 5.4, 2.9, 0.75]); drops.push([x + Math.cos(a) * 5.4, 0.6, z + Math.sin(a) * 5.4, 2.4, 0.9, 12]); }
    physics.addCircle(x, z, R + 0.2, 0.75); }

  // ---- the two side pools: terraces of bowls at both ends, a lower basin between them, flowers along two sides
  const bowls = [];
  for (const s of [-1, 1]) {
    const c = at(43.4, 0.6 * 0); const o = s > 0 ? c : at(-43.4, 0), X = turn(o[0], o[1]), W = (u, v) => at(s * u, v, o);
    const B = (kind, w, h, d, u, y, v, hex) => put(kind, box(w, h, d, s * u, y, v), hex, X);
    const flat = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => W(u, v));
    const strip = (u0, u1, v0, v1, hex, kind) => { const r = flat(u0, u1, v0, v1); put('stone', slab(r, 0, 0.2, [inset(r, 0.18)]), 0x8d857a); put('flowers', slab(inset(r, 0.18), 0, 0.3), hex); sow(inset(r, 0.35), 0.3, kind, 0.36); };
    strip(-9.7, 6.2, -20.8, -18.7, 0xb06a12, 0); strip(6.5, 9.7, -20.8, -18.7, 0xc9b414, 2); strip(6.5, 9.7, -18.4, -5.6, 0xb5500f, 0); strip(6.5, 9.7, -4.6, 7.2, 0xb5500f, 0); strip(6.5, 9.7, 8.2, 20.8, 0xb5500f, 0);
    const outer = flat(-9.7, 6.2, -18.4, 20.8); put('stone', slab(outer, 0, 0.55, [inset(outer, 0.55)]), 0xcfc8bc); put('water', slab(inset(outer, 0.5), 0, 0.27));
    for (const v0 of [-12.1, 14.5]) {
      const t = flat(-8.4, 4.9, v0 - 5.5, v0 + 5.5), inner = inset(t, 0.4); put('stone', slab(t, 0, 0.98, [inner]), 0x4b4a49); put('water', slab(inner, 0, 0.86));
      for (let i = 0; i < 4; i++) { const a = t[i], b = t[(i + 1) % 4]; sheets.push([a[0] * 0.97 + b[0] * 0.03 + (a[0] - o[0]) * 0.004, a[1] * 0.97 + b[1] * 0.03, b[0] * 0.97 + a[0] * 0.03 + (b[0] - o[0]) * 0.004, b[1] * 0.97 + a[1] * 0.03, 0.27, 1.0]); }
      for (const u of [-8.6, 5.1]) for (const v of [v0 - 3.4, v0 + 3.4]) { const [x, z] = W(u, v); put('stone', slab(circle(x, z, 1.15), 0, 0.62), 0xdad5cb); }   // round pale steps in the water
      for (const [u, v, k, h] of [[-5.9, v0 - 3.1, 1.15, 4.4], [2.4, v0 - 3.1, 1.15, 4.4], [-5.9, v0 + 3.1, 1.15, 4.4], [2.4, v0 + 3.1, 1.15, 4.4], [-1.75, v0, 2.1, 5.6]]) {
        const [x, z] = W(u, v), top = 0.62 + 1.25 * k; bowls.push([x, z, k]); jets.push([x, top, z, h, 0.95 + 0.25 * k]); drops.push([x, top, z, h * 0.85, 1.5 * k, k > 2 ? 60 : 30]);
        put('water', cyl(0.93 * k, 0.93 * k, 0.03, x, 0.62 + 1.19 * k - 0.05, z, 28)); physics.addCircle(x, z, 0.6 * k, 2);
      }
    }
    for (let i = -4; i <= 4; i++) { const [x, z] = W(-1.75 + i * 1.5, 1.2); jets.push([x, 0.3, z, 1.9, 0.42]); }
    const [px, pz] = W(-1.75, 1.2); physics.addBox(px, pz, 15.9, 39.2, -A, 0.75);
  }

  // ---- south: curved steps, two rows of planters, a flower slope in the middle
  const arc = (r0, r1, a0, a1, y0, y1, n = 40) => { const pt = (r, a) => at(Math.sin(a) * r, -67.3 + Math.cos(a) * r), o = []; for (let i = 0; i <= n; i++) o.push(pt(r1, a0 + (a1 - a0) * i / n)); for (let i = n; i >= 0; i--) o.push(pt(r0, a0 + (a1 - a0) * i / n)); return slab(o, y0, y1); };
  const END = 0.575; for (let i = 0; i < 5; i++) put('stone', arc(106.5 + i * 1.05, 107.55 + i * 1.05 + (i === 4 ? 7 : 0), -END, END, -0.05, 0.02 + i * 0.022), i === 4 ? 0xbfb8ad : i % 2 ? 0x8b6f63 : 0xa98f82);
  const crate = (x, z, a, big) => { const X = turn(x, z, 0, a); put('painted', box(2.5, 0.8, 1.0, 0, 0.5, 0), 0x33302d, X); put('painted', box(2.3, 0.05, 0.8, 0, 0.9, 0), 0x2a2018, X);
    for (let i = 0; i < 3; i++) put('leaf', bush(rng, rng.range(0.38, 0.5)).translate(-0.75 + i * 0.75, 1.12, rng.range(-0.1, 0.1)), [0x5d7a35, 0x4c6b30, 0x6a8439][i], X); if (big) put('leaf', bush(rng, 0.42, 2.9).translate(0, 1.9, 0), 0x3f5e34, X); physics.addBox(x, z, 2.5, 1.0, -a, 1.2); };
  for (let i = -10; i <= 10; i++) for (const [r, sk] of [[113.0, 2], [124.6, 2]]) { const a = i * 6.0 / r; if (Math.abs(i) <= sk || Math.abs(a) > 0.54) continue; const [x, z] = at(Math.sin(a) * r, -67.3 + Math.cos(a) * r); crate(x, z, A - a, i % 3 === 0); }
  { const pt = (u, v, y) => { const [x, z] = at(u, v); return new THREE.Vector3(x, y, z); }, a = pt(-12.8, 40.8, 0.4), b = pt(12.8, 40.8, 0.4), c = pt(12.8, 59.5, 1.9), d = pt(-12.8, 59.5, 1.9);
    const q = new THREE.BufferGeometry().setFromPoints([d, c, b, d, b, a]); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2)); q.computeVertexNormals();
    const carpet = worldMat(shared, 'carpet', { map: carpetTexture(), roughness: 0.95 }, FLOWER_GLSL.replace('_b.g *= 0.55 + 0.95 * vnoise(_q * 0.55 + 3.0);', '')); const cm = new THREE.Mesh(q, carpet); cm.receiveShadow = true; cm.name = 'FlowerSlope'; g.add(cm);
    const side = (p, r) => { const u = new THREE.Vector3(r.x, 0, r.z), v = new THREE.Vector3(p.x, 0, p.z), o = [p, r, u, p, u, v, u, r, p, v, u, p], e = new THREE.BufferGeometry().setFromPoints(o); e.computeVertexNormals(); put('stone', e, 0xb5aca0); }; side(b, a); side(c, b); side(d, c); side(a, d);
    const [x, z] = at(0, 50.1); physics.addBox(x, z, 25.6, 18.7, -A, 1.9); }
  for (let i = 0; i < 16; i++) { const [x, z] = at(-56 + i * 7.5, 63.5); put('steel', cyl(0.09, 0.05, 11.5, x, 0, z, 8)); physics.addCircle(x, z, 0.12, 8); }   // a row of bare flagpoles along Kiev street

  // ---- models from Blender (scripts/blender/ala_too/kit.py)
  const kit = (await kitReady).scene, part = (n) => { let r; kit.traverse((o) => { if (o.isMesh && o.name.replace(/[._]?\d+$/, '') === n) r = o.geometry; }); return r; };
  const mon = new THREE.Group(); mon.position.set(mx, TERRACE + 0.62, mz); mon.name = 'AikolManas'; g.add(mon);
  const add = (geo, mat, parent = g, cast = true, name = '') => { const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = true; o.name = name; parent.add(o); return o; };
  { const c = part('ManasGranite').attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, 1, 1, 1); }   // the baked shade of a flat wall is only noise
  add(part('ManasGranite'), m.granite, mon, true, 'ManasPillar'); add(part('ManasLetters'), m.brass, mon, false, 'ManasLetters');
  const lod = new THREE.LOD(); if (!LITE) lod.addLevel(add(part('ManasBronze'), m.bronze, lod), 0); lod.addLevel(add(part('ManasBronzeFar'), m.bronze, lod), LITE ? 0 : 75); mon.add(lod);
  physics.addBox(mx, mz + 0.35, 4.6, 8.4, 0, 14);
  const bg = part('FountainBowl').clone(); const bi = new THREE.InstancedMesh(bg, m.granite, bowls.length); bowls.forEach(([x, z, k], i) => bi.setMatrixAt(i, new THREE.Matrix4().makeScale(k, k, k).setPosition(x, 0.62, z))); bi.castShadow = bi.receiveShadow = true; bi.name = 'FountainBowls'; bi.computeBoundingSphere(); g.add(bi);
  { const f = outline(bg, 0.9); if (f) { const whole = bi.geometry; bi.onBeforeRender = (r, sc, cam) => { const b = bi.boundingSphere, q = Math.hypot(cam.position.x - b.center.x - g.position.x, cam.position.z - b.center.z - g.position.z) - b.radius > 30 ? f.geo : whole; if (bi.geometry !== q) bi.geometry = q; }; } }      // from the avenue: the larger faces

  for (const [k, list] of Object.entries(P)) { const o = add(mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q))), m[k], g, !['water', 'glass', 'flowers'].includes(k), `AlaToo_${k}`); if (k === 'glass') o.renderOrder = 2; }
  for (const o of spray(shared, jets, sheets, drops)) g.add(o);

  // blossoms that stand up near the camera
  if (!LITE) {
    const tm = tuftMaterial(shared);
    [[0xe0560c, 0xd8420c, 0xe8740f], [0xb3140f, 0xc7240f, 0xa81010], [0xf0c215, 0xe6b010, 0xc9cf2a]].forEach((cols, i) => { if (clumps[i].length) builder.lodSets.push(new InstanceLodSet(holder, `Tufts${i}`, clumps[i], [{ parts: [{ geometry: tuft(cols), material: tm }], maxDist: 34 }], { cell: 14 })); });
  }
  builder.stats.alatoo = { jets: jets.length, bowls: bowls.length, tufts: clumps.reduce((s, q) => s + q.length, 0) };
  builder.stats.landmarks += 2;
}
