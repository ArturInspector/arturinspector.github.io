// Ala-Too square as it is since the repair of 2024. Every size here is read off a drone photo of September 2024 whose camera was
// solved from the domes, the flagpole and the monument (OSM places), so the ground of the photo could be laid out as a plan.
// Asphalt from Chuy up to the monument, the flag on its real place, flower beds in the shape of horns, two pools of bowls, the
// round fountain, the curved steps with planters in the south. ?alatoo=0 = the square before.
import { skylineData } from './skyline.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, makeRng, pointInPolygon } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { PARADE_Z, PARADE_K, paradeRing } from './square.js';
import { box, cyl, tint } from './shapes.js';
import { InstanceLodSet } from './instanceLod.js';
import { clothFlag } from './flag.js';
import { FLOWER_GLSL, TUFT_FAR, TUFT_GLSL, TUFT_SWAY, flowerAtlas, tuft } from './flowers.js';
import { jetLamps, spray } from './fountains.js';
import { LEAVES } from './hedge.js';
import { buildNewYear } from './newYear.js';

export { spray, tuft, TUFT_FAR };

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
  for (const s of [-1, 1]) for (let z = -58; z < 14; z += 14) data.lamps.push([-283.5 + s * 10.4, z, 0, 2]);                 // the alley of the White House
  for (const x of [-335, -315, -252, -232]) data.lamps.push([x, -44 + (x + 282) * 0.019, 0, 2]);
  for (const x of [844, 900, 916, 932]) data.lamps.push([x, 63, 0, 2]);                                                  // before TSUM
  for (let z = -226; z < -156; z += 13.6) data.lamps.push([679, z, Math.PI / 2, 2]);                                   // in front of the opera
  const here = (x, z) => x > -58 && x < 74 && z > 5 && z < 172;
  data.buildings = data.buildings.filter((b) => Number(b.id) !== 1106163940);          // the glass post at the flag, not a house
  data.lamps = data.lamps.filter(([x, z, , k]) => !(here(x, z) && (k !== 2 || (z > 66 && z < 160 && x > -56 && x < 58))));
  for (const [x, z] of quarters(LAMP)) data.lamps.push([x, z, 0.3, 2]);
  for (const s of [-1, 1]) for (const v of [-24, 24]) data.lamps.push([...at(s * 31.5, v), 0, 2]);
  for (const z of [-52.5, -68.4, -84.5]) for (const x of [-19.4, -7.1, 32.3, 44.4]) data.lamps.push([x, z, 0.4, 2]);   // lanterns between the beds of the north half
  for (const [x, z] of [[-9.5, -18.5], [33, -18.5], [-14, -2], [14, -2], [-9.5, -47.5], [33, -47.5]]) data.lamps.push([x, z, 0.4, 2]);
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
    if (extra.rough) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${extra.rough}`);
    if (extra.normal) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', extra.normal);
  };
  return m;
}

let M = null;
// four floodlights on the terrace, two warm in front and two cold behind: they shine only on the monument, so they are worked
// out in its own granite and bronze
const LAMPS4 = [[-8.4, 9.6, '1.0, 0.76, 0.48', 1.0], [8.4, 9.6, '1.0, 0.80, 0.55', 0.85], [-8.0, -8.5, '0.62, 0.74, 1.0', 0.65], [8.0, -8.5, '0.62, 0.74, 1.0', 0.65]];
const MANAS_LIGHT = `vec3 manasLight(vec3 w, vec3 n, vec3 col, float metal) {
  vec3 o = w - vec3(${MANAS[0].toFixed(1)}, ${(TERRACE + 0.3).toFixed(2)}, ${MANAS[1].toFixed(1)}), sum = vec3(0.0), v = normalize(cameraPosition - w); if (dot(o.xz, o.xz) > 60.0 || o.y < -0.1) return sum; vec3 l; float d, k;
  ${LAMPS4.map(([x, z, c, p]) => `l = vec3(${x.toFixed(1)}, 0.0, ${z.toFixed(1)}) - o; d = dot(l, l); l /= sqrt(d); k = ${(p * 190).toFixed(1)} / (d + 60.0); sum += vec3(${c}) * k * (col * max(dot(n, l), 0.0) * mix(0.55, 2.6, metal) + (0.03 + metal * col * 1.6) * pow(max(dot(n, normalize(l + v)), 0.0), mix(38.0, 14.0, metal)));`).join('\n  ')}
  return sum;
}`;
export function squareMaterials(shared) {
  if (M) return M;
  M = {
    painted: worldMat(shared, 'paint', { vertexColors: true, roughness: 0.82 }, 'diffuseColor.rgb *= 0.86 + 0.24 * vnoise(vW.xz * 3.1 + vW.y * 5.0);'),
    // light granite of kerbs and basins, sawn blocks
    stone: worldMat(shared, 'stone', { vertexColors: true, roughness: 0.7 }, `float _g = vnoise(vW.xz * 38.0 + vW.y * 31.0) * 0.5 + vnoise(vW.xz * 90.0 - vW.y * 70.0) * 0.5;
float _st = smoothstep(0.35, 0.8, vnoise(vec2(vW.x * 1.7 + vW.z * 1.3, vW.y * 0.6)));
diffuseColor.rgb *= (0.80 + 0.34 * _g) * mix(1.0, 0.82, _st * step(vWN.y, 0.5));`),
    // rose granite: sawn plates with a hair joint, polished; pink feldspar, grey quartz and black mica close up
    granite: worldMat(shared, 'granite', { vertexColors: true, roughness: 0.4 }, `vec3 _n = abs(vWN); const vec2 _S = vec2(1.6, 0.8);
vec2 _p = _n.y > 0.7 ? vW.xz : _n.x > _n.z ? vW.zy : vW.xy, _b = _p / _S; float _r = floor(_b.y); _b.x += 0.5 * mod(_r, 2.0);
vec2 _i = floor(_b), _f = fract(_b), _e = min(_f, 1.0 - _f) * _S; vec2 _fw = fwidth(_p); float _aa = max(_fw.x, _fw.y), _k = h21(_i + 7.0), _k2 = h21(_i + 19.0);
vec3 _c = mix(vec3(0.245, 0.160, 0.133), vec3(0.310, 0.212, 0.180), _k); float _v = 0.5, _s1 = 1.0 - smoothstep(0.004, 0.018, _aa), _s2 = 1.0 - smoothstep(0.0025, 0.010, _aa);
_c *= 0.92 + 0.16 * fbm3(_p * 1.1 + _k * 30.0);
if (_s1 > 0.0) { vec2 _q = mat2(0.85, 0.53, -0.53, 0.85) * _p; _v = vnoise(_q * 64.0 + _k * 40.0); float _m = vnoise(_q.yx * 128.0 + _k2 * 31.0); _c = mix(_c, vec3(0.400, 0.275, 0.232), smoothstep(0.60, 0.85, _v) * 0.65 * _s1); _c = mix(_c, vec3(0.270, 0.255, 0.245), smoothstep(0.36, 0.20, _v) * 0.6 * _s1); _c = mix(_c, vec3(0.070, 0.060, 0.056), smoothstep(0.72, 0.88, _m) * 0.65 * _s1);
  if (_s2 > 0.0) _c *= 1.0 + 0.45 * (vnoise(_p * 210.0) - 0.5) * _s2; }
float _jw = max(0.0022, 0.7 * _aa), _j = (1.0 - smoothstep(_jw, _jw * 2.0, min(_e.x, _e.y))) * min(1.0, 0.0045 / _jw); _c *= 1.0 - 0.62 * _j;
vec2 _bw = max(vec2(0.007), 1.4 * vec2(_aa)); vec2 _bn = (1.0 - smoothstep(vec2(0.0), _bw, _e)) * sign(_f - 0.5) * min(vec2(1.0), 0.016 / _bw) + (vec2(_k, _k2) - 0.5) * 0.022;
float _gr = clamp(0.24 + 0.14 * _k2 + 0.16 * (_v - 0.5) * _s1 + 0.4 * _j + 0.10 * step(0.7, _n.y), 0.16, 0.9);
if (_n.y < 0.7) { float _st = smoothstep(0.55, 0.9, vnoise(vec2((vW.x + vW.z) * 2.4, vW.y * 0.22)));  _c *= 1.0 - 0.16 * _st; _gr += 0.10 * _st; }
diffuseColor.rgb *= _c;`, { head: MANAS_LIGHT, rough: 'roughnessFactor = _gr;',
      normal: `#include <normal_fragment_maps>
{ vec3 _u = _n.y > 0.7 ? vec3(1.0, 0.0, 0.0) : _n.x > _n.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), _w = _n.y > 0.7 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0); normal = normalize(normal + (viewMatrix * vec4(_u * _bn.x + _w * _bn.y, 0.0)).xyz * 0.55); }`,
      emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.075, 0.069, 0.061) * (1.0 - uNight) * (1.0 - smoothstep(0.2, 0.7, vWN.y));\nif (uNight > 0.01) totalEmissiveRadiance += manasLight(vW, normalize(vWN), diffuseColor.rgb, 0.0) * uNight;' }),
    bronze: worldMat(shared, 'bronze', { vertexColors: true, roughness: 0.46, metalness: 0.62, side: THREE.DoubleSide }, `float _p = vnoise(vW.xy * 1.7 + vW.z) * 0.6 + vnoise(vW.zy * 6.0) * 0.4;
diffuseColor.rgb *= mix(vec3(0.165, 0.135, 0.095), vec3(0.15, 0.175, 0.14), smoothstep(0.3, 0.75, _p + vWN.y * 0.18));`, { head: MANAS_LIGHT, emissive: 'if (uNight > 0.01) totalEmissiveRadiance += manasLight(vW, normalize(vWN) * (gl_FrontFacing ? 1.0 : -1.0), diffuseColor.rgb * 1.7, 1.0) * uNight;' }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc79a4a, metalness: 0.8, roughness: 0.35 }),
    // a carpet of marigolds and salvia: blossoms near, the mean colour far
    flowers: worldMat(shared, 'flowers', { vertexColors: true, roughness: 0.95 }, FLOWER_GLSL),
    water: worldMat(shared, 'water', { color: 0x46544f, roughness: 0.10, metalness: 0.0, envMapIntensity: 1.0 }, `vec2 _t = fract(vW.xz / 0.6);
diffuseColor.rgb *= (0.62 + 0.5 * vnoise(vW.xz * 1.4 + uTime * 0.35)) * (1.0 - 0.28 * step(0.93, max(_t.x, _t.y)));
float _fo = vnoise(vW.xz * 4.0 + vec2(uTime * 0.6, -uTime * 0.4)) * vnoise(vW.xz * 11.0 - uTime * 0.9) * (0.6 + 0.8 * vnoise(vW.xz * 0.45)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.68, 0.69), smoothstep(0.34, 0.62, _fo) * 0.5 * (1.0 - 0.8 * smoothstep(35.0, 130.0, distance(vW, cameraPosition))));`, {
      normal: `vec2 _wp = vW.xz; vec3 _wn = normalize(vec3((vnoise(_wp * 5.2 + uTime * 1.1) - 0.5) * 0.34 + (vnoise(_wp * 13.0 - uTime * 1.7) - 0.5) * 0.2, 1.0, (vnoise(_wp * 5.7 - uTime * 0.9 + 9.0) - 0.5) * 0.34 + (vnoise(_wp * 12.0 + uTime * 1.5 + 4.0) - 0.5) * 0.2));
normal = normalize((viewMatrix * vec4(mix(_wn, vec3(0.0, 1.0, 0.0), uSnow), 0.0)).xyz);`,
      emissive: `if (uNight > 0.01) { vec2 _cq = vW.xz * 0.9; float _c1 = 1.0 - abs(vnoise(_cq * 1.7 + uTime * 0.5) * 2.0 - 1.0), _c2 = 1.0 - abs(vnoise(_cq * 2.9 - uTime * 0.6 + 7.0) * 2.0 - 1.0), _cs = _c1 * _c1 * _c2 * _c2; totalEmissiveRadiance += uNight * (1.0 - uSnow) * mix(vec3(0.012, 0.055, 0.11), vec3(0.10, 0.34, 0.46), _cs * _cs * 1.6) * (0.7 + 0.6 * vnoise(vW.xz * 0.25)); }` }),
    leaf: worldMat(shared, 'leaf', { vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }, `vec3 _ln = abs(vWN); vec2 _lp = _ln.y > 0.6 ? vW.xz : _ln.x > _ln.z ? vW.zy : vW.xy; float _lk = 1.0 - smoothstep(12.0, 40.0, distance(vW, cameraPosition)); vec4 _lf = vec4(0.0, 0.0, 0.6, 0.5); if (_lk > 0.0) _lf = mix(_lf, lfLeaf(_lp * 34.0), _lk);
diffuseColor.rgb *= (0.26 + 1.15 * _lf.z) * mix(vec3(0.72, 0.85, 0.68), vec3(1.45, 1.32, 0.92), _lf.w) * (0.72 + 0.5 * vnoise(vW.xz * 3.0 + vW.y * 4.0));`, { head: LEAVES, normal: '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3(_lf.xy, 0.0) * 0.5);' }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa1a6, metalness: 0.75, roughness: 0.36 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb6c0, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2, depthWrite: false }),
  };
  return M;
}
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
export function bush(rng, s, tall = 1, loose = 0) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, o = rng.range(0, 40);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = s * (1 + 0.13 * Math.sin(x * 9 + o) * Math.sin(y * 8 + z * 7 + o) + 0.06 * Math.sin(x * 23 + z * 19 + o)) * (tall > 1.4 ? 1 - 0.45 * Math.max(0, y) : 1); p.setXYZ(i, x * k, y * s * tall * (0.94 + 0.06 * Math.sin(x * 31 + z * 27)), z * k); }
  g.computeVertexNormals(); if (!loose || LITE) return g;
  // shoots that stick out break the round outline
  const P = [...p.array], N = [...g.attributes.normal.array], U = [...g.attributes.uv.array], n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < loose; i++) {
    const k = Math.floor(rng.next() * p.count); q.fromBufferAttribute(p, k); n.fromBufferAttribute(g.attributes.normal, k); if (n.y < -0.3) continue;
    a.set(rng.range(-1, 1), rng.range(-0.2, 1), rng.range(-1, 1)).cross(n).normalize().multiplyScalar(s * rng.range(0.05, 0.09)); b.copy(n).multiplyScalar(s * rng.range(0.13, 0.26)).addScaledVector(a, rng.range(-1, 1));
    for (const [x, y] of [[-1, 0], [1, 0], [0, 1]]) { P.push(q.x + a.x * x + b.x * y, q.y + a.y * x + b.y * y, q.z + a.z * x + b.z * y); N.push(n.x, n.y, n.z); U.push(0, 0); }
  }
  const o2 = new THREE.BufferGeometry(); for (const [k, A, c] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2]]) o2.setAttribute(k, new THREE.Float32BufferAttribute(A, c)); return o2;
}

let _tm = null;
export const tuftMaterial = (shared) => (_tm ??= worldMat(shared, 'tuft2', { map: flowerAtlas(), alphaTest: 0.42, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }, TUFT_GLSL, { vpos: TUFT_SWAY }));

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
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (abs(dot(normalize(vWN), uSunDir)) * 0.42 + 0.10) * (1.0 - uNight * 0.45) + diffuseColor.rgb * uNight * (0.42 + 0.40 * abs(vWN.x * 0.6 + vWN.z * 0.8));' });   // searchlights hold it at night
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
    for (let i = 0; i < 3; i++) put('leaf', bush(rng, rng.range(0.38, 0.5), 1, 26).translate(-0.75 + i * 0.75, 1.12, rng.range(-0.1, 0.1)), [0x5d7a35, 0x4c6b30, 0x6a8439][i], X); if (big) put('leaf', bush(rng, 0.42, 2.9, 40).translate(0, 1.9, 0), 0x3f5e34, X); physics.addBox(x, z, 2.5, 1.0, -a, 1.2); };
  for (let i = -10; i <= 10; i++) for (const [r, sk] of [[113.0, 2], [124.6, 2]]) { const a = i * 6.0 / r; if (Math.abs(i) <= sk || Math.abs(a) > 0.54) continue; const [x, z] = at(Math.sin(a) * r, -67.3 + Math.cos(a) * r); crate(x, z, A - a, i % 3 === 0); }
  { const pt = (u, v, y) => { const [x, z] = at(u, v); return new THREE.Vector3(x, y, z); }, a = pt(-12.8, 40.8, 0.4), b = pt(12.8, 40.8, 0.4), c = pt(12.8, 59.5, 1.9), d = pt(-12.8, 59.5, 1.9);
    const q = new THREE.BufferGeometry().setFromPoints([d, c, b, d, b, a]); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2)); q.computeVertexNormals();
    if (!LITE) {   // the pattern planted: the colour of every clump is read off the picture
      const pic = carpetTexture().image, W = pic.width, H2 = pic.height, px = pic.getContext('2d').getImageData(0, 0, W, H2).data, xs = [], cs = [], mm = new THREE.Matrix4();
      for (let u = -12.6; u < 12.7; u += 0.31) for (let v = 41.0; v < 59.4; v += 0.31) { const U = u + rng.range(-0.1, 0.1), V = v + rng.range(-0.1, 0.1), i = (Math.min(W - 1, Math.max(0, Math.round((U + 12.8) / 25.6 * W))) + Math.min(H2 - 1, Math.max(0, Math.round((1 - (V - 40.8) / 18.7) * H2))) * W) * 4, [x, z] = at(U, V), k = rng.range(0.72, 0.98);
        xs.push(mm.makeRotationY(rng.range(0, 6.28)).scale(new THREE.Vector3(k, k * 0.85, k)).setPosition(x, SIDEWALK_Y + 0.36 + (V - 40.8) / 18.7 * 1.5, z).clone()); const c = new THREE.Color().setRGB(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, THREE.SRGBColorSpace); if (px[i + 1] > px[i]) c.multiplyScalar(0.62); cs.push(c); }
      builder.lodSets.push(new InstanceLodSet(holder, 'TuftsSlope', xs, [{ parts: [{ geometry: tuft([0xffffff]), material: tuftMaterial(shared) }], maxDist: TUFT_FAR }], { cell: 14, colors: cs, tintAll: true }));
    }
    const carpet = worldMat(shared, 'carpet', { map: carpetTexture(), roughness: 0.95 }, FLOWER_GLSL.replace('_b = mix(_b, _b * vec3(1.05, 0.52, 0.60), 0.75 * smoothstep(0.50, 0.66, vnoise(_q * 0.55 + 3.0)))', '_b = _b')); const cm = new THREE.Mesh(q, carpet); cm.receiveShadow = true; cm.name = 'FlowerSlope'; g.add(cm);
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

  for (const [k, list] of Object.entries(P)) { const o = add(mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q))), m[k], g, !['water', 'glass', 'flowers'].includes(k), `AlaToo_${k}`); if (k === 'glass') o.renderOrder = 2; }
  for (const o of spray(shared, jets, sheets, drops)) g.add(o);
  builder.lampSpots.push(...jetLamps(jets, SIDEWALK_Y));
  for (const [x, z, , p] of LAMPS4) { add(new THREE.BoxGeometry(0.5, 0.36, 0.34).rotateY(Math.atan2(-x, -z)).translate(mx + x, TERRACE + 0.2, mz + z), m.steel, g, false, 'FloodLamp'); builder.lampSpots.push({ x: mx + x * 1.12, y: SIDEWALK_Y + TERRACE + 1.5, z: mz + z * 1.12, color: z > 0 ? 0xffc88a : 0xa8c0ff, intensity: 9 * p, reach: 22, dark: true }); }
  for (const [dx, dz] of [[-6.6, -4.2], [7.8, -4.2], [-6.6, 3.0], [7.8, 3.0]]) { const [x, z] = at(dx, dz, FLAG); builder.lampSpots.push({ x, y: SIDEWALK_Y + 1.9, z, color: 0xe8f0ff, intensity: 5, reach: 15, dark: true }); }

  // blossoms that stand up near the camera
  if (!LITE) {
    const tm = tuftMaterial(shared);
    [[0xe0560c, 0xd8420c, 0xe8740f], [0xb3140f, 0xc7240f, 0xa81010], [0xf0c215, 0xe6b010, 0xc9cf2a]].forEach((cols, i) => { if (clumps[i].length) builder.lodSets.push(new InstanceLodSet(holder, `Tufts${i}`, clumps[i], [{ parts: [{ geometry: tuft(cols), material: tm }], maxDist: TUFT_FAR }], { cell: 14 })); });
  }
  buildNewYear(builder, holder);
  builder.stats.alatoo = { jets: jets.length, bowls: bowls.length, tufts: clumps.reduce((s, q) => s + q.length, 0) };
  builder.stats.landmarks += 2;
}
