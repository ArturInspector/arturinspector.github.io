// Erkindik boulevard from Chuy avenue to the railway station, after photos of 2025-2026, the 2015 street panoramas and the
// present satellite picture: two alleys of faded pink pavers with a lawn between them, tall straight trunks in rows,
// dark lamps with two arms, long slatted benches, a water tray, busts at the crossings, the rose garden and the station.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, hash2, makeRng } from './config.js';
import { box, cyl, tint, merge, bar } from './shapes.js';
import { Field, putXf } from './field.js';

const q0 = new URLSearchParams(globalThis.location?.search || '');
const ON = q0.get('erkindik') !== '0' && q0.get('uptown') !== '0' && q0.get('lite') !== '1';   // the light build has no districts, so it keeps the old grove
export const ERK_ON = ON;
export const STATION_ID = 37079635;
// centre lines of the two alleys (OSM), as functions of z
const W = [[68, 234.7], [166.4, 229], [208.8, 226.55], [268, 223.35], [296, 221.84], [380, 217.06], [443, 219.42], [470, 218.4], [486, 217.6], [621.6, 209], [758, 200.9], [783, 200], [908.4, 194.9], [1040.7, 186.2], [1060, 184.9], [1184.7, 174.5], [1208.5, 168], [1244, 167.4]];
const E = [[68, 254.2], [155, 248.35], [202.9, 245.5], [269, 242.02], [296, 240.56], [380, 235.7], [428, 232.83], [469, 232.55], [486.8, 231.7], [622.4, 223.1], [759, 215.7], [784, 214.2], [911.4, 207.3], [1041.5, 200.2], [1060.8, 198.8], [1185.8, 193.5], [1209.8, 196.6], [1244, 196.4]];
const BLOCKS = [[74, 182], [209.5, 462.5], [489.5, 756.5], [784, 1038], [1063.5, 1244]];   // between the cross streets
const HALF = 2.35, KERB = 0.12;
const at = (L, z) => { let i = 1; while (i < L.length - 1 && z > L[i][0]) i++; const [a, b] = [L[i - 1], L[i]]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0]))); };
const slope = (L, z) => (at(L, z + 2) - at(L, z - 2)) / 4;
const blockAt = (z) => BLOCKS.find(([a, b]) => z >= a && z <= b);
const FORE = 9;      // paved from alley to alley at both ends of a block
const hasFore = (z) => BLOCKS.some(([a, b], i) => (z >= a && z < a + FORE) || (i < 4 && z <= b && z > b - FORE));

// the square before the station: plaza, a round bed, paths between the rose beds
const PLAZA = [165, 1244, 198.6, 1279.6], NODE = [176.3, 1290.3];
const PATHS = [[177, 1279, 176.6, 1286, 2.3], [161.2, 1279, 159.0, 1323, 1.5], [195.2, 1279, 193.6, 1325, 1.5], [160.6, 1291.4, 171.5, 1290.4, 1.6], [181.5, 1289.5, 194.9, 1287.4, 1.6], [172.2, 1294.6, 170.9, 1317.4, 1.1], [180.9, 1294.4, 180.3, 1317.6, 1.1],
  [158.8, 1322.8, 164.1, 1319, 1.3], [164.1, 1319, 170.4, 1317.2, 1.3], [170.4, 1317.2, 180.7, 1317.6, 1.3], [180.7, 1317.6, 187, 1320.2, 1.3], [187, 1320.2, 193.8, 1325.3, 1.3], [166.8, 1243, 161.2, 1281, 1.6]];
const segD = (x, z, [ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
const inGarden = (x, z) => x > 158 && x < 199 && z >= 1279 && z < 1327;
const onAlley = (x, z, pad = 0) => ON && Boolean(blockAt(z)) && [W, E].some((L) => Math.abs(x - at(L, z)) < HALF + pad);
const paved = (x, z) => ON && (onAlley(x, z, KERB) || (hasFore(z) && x > at(W, z) && x < at(E, z)) || (x > PLAZA[0] && x < PLAZA[2] && z > PLAZA[1] && z < PLAZA[3])
  || (inGarden(x, z) && (PATHS.some((s) => segD(x, z, s) < s[4]) || Math.abs(Math.hypot(x - NODE[0], z - NODE[1]) - 4.6) < 1.7)));
export const onErkindik = (x, z) => ON && x > 150 && x < 262 && z > 60 && z < 1330 && onAlley(x, z, 1);

const f = (v) => { const s = String(+v.toFixed(3)); return s.includes('.') ? s : `${s}.0`; };
const line = (name, L) => `float ${name}(float z) {\n${L.slice(1).map((b, i) => `  ${i < L.length - 2 ? `if (z < ${f(b[0])}) ` : ''}return mix(${f(L[i][1])}, ${f(b[1])}, clamp((z - ${f(L[i][0])}) / ${f(b[0] - L[i][0])}, 0.0, 1.0));`).join('\n')}\n}`;
// 4 where the pink pavers lie; no noise needed, the lawn blades ask too
export const ERK_GLSL = `
${line('erkW', W)}
${line('erkE', E)}
float erkSeg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
float erkKind(vec2 p) {
  if (!${ON} || p.x < 126.0 || p.x > 262.0 || p.y < 70.0 || p.y > 1370.0) return 0.0;
  float z = p.y;
  if (z > 1328.0) return z > 1351.0 && p.x < 216.0 ? 4.0 : 0.0;
  if (p.x < 155.0) return 0.0;
  if (z < 1244.0) {
    float a = ${BLOCKS.map(([a, b]) => `step(${f(a)}, z) * step(z, ${f(b)})`).join(' + ')};
    if (a < 0.5) return 0.0;
    float w = erkW(z), e = erkE(z);
    if (min(abs(p.x - w), abs(p.x - e)) < ${f(HALF)}) return 4.0;
    float r = ${BLOCKS.map(([a, b], i) => `step(${f(a)}, z) * step(z, ${f(a + FORE)})${i < 4 ? ` + step(${f(b - FORE)}, z) * step(z, ${f(b)})` : ''}`).join(' + ')};
    return r > 0.5 && p.x > w && p.x < e ? 4.0 : 0.0;
  }
  if (z < ${f(PLAZA[3])}) return p.x > ${f(PLAZA[0])} && p.x < ${f(PLAZA[2])} || erkSeg(p, vec2(166.8, 1243.0), vec2(161.2, 1281.0)) < 1.6 ? 4.0 : 0.0;
  if (abs(length(p - vec2(${NODE.map(f)})) - 4.6) < 1.7) return 4.0;
${PATHS.map((s) => `  if (erkSeg(p, vec2(${f(s[0])}, ${f(s[1])}), vec2(${f(s[2])}, ${f(s[3])})) < ${f(s[4])}) return 4.0;`).join('\n')}
  return 0.0;
}
`;
// needs h21, vnoise, fbm3: small bricks in a running bond, sun-bleached, some darker or greyer than the rest
export const ERK_PAVE_GLSL = `
vec3 erkPave(vec2 p) {
  vec2 q = p / vec2(0.105, 0.21);
  float col = floor(q.x); q.y += 0.5 * mod(col, 2.0);
  vec2 id = vec2(col, floor(q.y)), e = min(fract(q), 1.0 - fract(q)) * vec2(0.105, 0.21);
  float aa = clamp(fwidth(p.x) + fwidth(p.y), 0.0005, 1.0), r = h21(id + 3.0), near = 1.0 - smoothstep(0.03, 0.16, aa);
  vec3 c = mix(vec3(0.345, 0.232, 0.200), vec3(0.330, 0.268, 0.236), smoothstep(0.3, 0.7, vnoise(p * 0.5)));
  c = mix(c, c * mix(vec3(0.78, 0.74, 0.72), vec3(1.16, 1.12, 1.08), r), near);
  float joint = (1.0 - smoothstep(0.003, 0.008 + aa, min(e.x, e.y))) * near;
  c = mix(c, vec3(0.15, 0.125, 0.105), joint * 0.65);
  return c * (0.84 + 0.28 * fbm3(p * 0.35)) * (0.92 + 0.14 * vnoise(p * 31.0) * near);
}
`;

const inBoulevard = (x, z) => { if (z < 70 || z > 1330 || x < 150 || x > 262) return false; const w = at(W, Math.min(z, 1244)), e = at(E, Math.min(z, 1244)); return x > w - 18 && x < e + 18; };
const PLACES = [];            // things a trunk must not stand in: [x, z, r]

// before the trees are placed. data = the Chuy strip, d = the uptown map
export function prepareErkindik(data, d) {
  if (!ON) return;
  PLACES.length = 0;
  const core = (x, z) => x > 150 && x < 262 && ((blockAt(z) && x > at(W, z) - HALF - 2.6 && x < at(E, z) + HALF + 2.6) || (x > 158 && x < 199.5 && z >= 1236 && z < 1327));
  data.trees = data.trees.filter(([x, z]) => !core(x, z));
  data.benches = (data.benches || []).filter(([x, z]) => !core(x, z));
  data.ctx_trees = (data.ctx_trees || []).filter(([x, z]) => !core(x, z));
  const front = (x, z) => x > 126 && x < 216 && z > 1326 && z < 1368;   // nothing hides the station from the square
  d.trees = d.trees.filter(([x, z]) => !core(x, z) && !front(x, z));
  for (const t of d.trees) if (inBoulevard(t[0], t[1])) t[2] = Math.max(t[2] * 1.2, 15);
  for (const h of ['hedges', 'parked']) d[h] = (d[h] || []).filter(([x, z]) => !core(x, z));
  for (const s of stands()) PLACES.push([s.x, s.z, 3.2]);
  const free = (x, z) => !PLACES.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2]);
  const put = (x, z, h, k, slim) => { if (free(x, z)) d.trees.push([x, z, h, 0, k, slim]); };
  BLOCKS.forEach(([a, b], n) => {
    for (const [L, s] of [[W, 1], [E, -1]]) {
      for (let z = a + FORE + 1, i = 0; z < b - (n < 4 ? FORE + 1 : 8); z += 5.4, i++) {
        const j = hash2(i * 1.7 + n, s * 3.1), q = hash2(i * 2.9, n + s * 7.7), zz = z + (j - 0.5) * 1.1;
        if (q > 0.07) put(at(L, zz) + s * (HALF + 1.25 + j * 0.5), zz, 27 + 6 * q, q > 0.55 ? 5 : Math.floor(j * 2.99), 0.44);
        if (i % 4 !== 1 && q < 0.86) put(at(L, zz + 2) - s * (HALF + 2.3 + q * 1.6), zz + 2, 24 + 7 * j, j > 0.6 ? 5 : Math.floor(q * 2.99), 0.44);
      }
    }
  });
  // dark conifers behind the rider and at the corners of the garden
  for (const [x, z, h] of [[163.5, 1240, 12], [186, 1240.5, 11], [156.5, 1287, 11], [156, 1300, 13], [199.5, 1284, 12], [198.5, 1298, 10], [155.5, 1314, 11], [197.5, 1313, 12]]) d.trees.push([x, z, h, 0, 3 + (z % 2 > 1 ? 1 : 0), 1.5]);
}

// what stands on the boulevard: kind, place, yaw (0 = faces south)
function stands() {
  const mid = (z) => (at(W, z) + at(E, z)) / 2;
  return [
    { k: 'pillar', x: mid(747), z: 747, yaw: 0, name: 'НАСИРДИН ИСАНОВ' },
    { k: 'pillar', x: mid(1027.5), z: 1027.5, yaw: 0, name: 'КУБАНЫЧБЕК МАЛИКОВ' },
    { k: 'cart', x: at(E, 520) + 4.6, z: 520, yaw: -Math.PI / 2 },
    { k: 'ivy', x: at(W, 690) - 4.4, z: 690, yaw: Math.PI / 2 },
    { k: 'cart', x: at(W, 860) - 4.6, z: 860, yaw: Math.PI / 2 },
    { k: 'ivy', x: at(E, 1100) + 4.4, z: 1100, yaw: -Math.PI / 2 },
  ];
}

const snowy = (m, shared, key) => {
  m.customProgramCacheKey = () => `erk-snow-${key}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uSnow = shared.uSnow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUp = objectNormal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;\nuniform float uSnow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.72), uSnow * smoothstep(0.6, 0.9, vUp) * 0.9);');
  };
  return m;
};
const label = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

function lampParts() {
  const D = 0x1d2422, P = [[box(0.46, 0.62, 0.46, 0, 0.31), D], [box(0.56, 0.08, 0.56, 0, 0.04), D], [box(0.54, 0.07, 0.54, 0, 0.64), D], [cyl(0.15, 0.09, 0.35, 0, 0.66), D], [cyl(0.055, 0.04, 3.1, 0, 0.9, 0, 10), D], [new THREE.SphereGeometry(0.07, 10, 8).translate(0, 4.1, 0), D]], G = [];
  for (const s of [-1, 1]) {
    P.push([new THREE.TorusGeometry(0.33, 0.022, 6, 16, Math.PI).translate(s * 0.33, 3.85, 0), D], [cyl(0.15, 0.05, 0.1, s * 0.66, 3.76, 0, 12), D]);
    G.push(new THREE.SphereGeometry(0.17, 14, 10).translate(s * 0.66, 3.62, 0));
  }
  return [merge(P), mergeGeometries(G)];
}

function benchParts() {
  const P = [], IRON = 0x8b8f8d, L = 2.5;
  for (let i = 0; i < 6; i++) P.push([box(L, 0.032, 0.058, 0, 0.45 - (i < 1 ? 0.02 : 0), 0.24 - i * 0.075), i % 2 ? 0x6f5233 : 0x7d5f3e]);
  for (let i = 0; i < 6; i++) P.push([box(L, 0.058, 0.03, 0, 0.55 + i * 0.072, -0.2 - i * 0.025), i % 2 ? 0x7d5f3e : 0x6f5233]);
  for (const x of [-1.05, 0, 1.05]) P.push([bar([x, 0, 0.24], [x, 0.44, 0.17], 0.05), IRON], [bar([x, 0, -0.3], [x, 0.44, -0.16], 0.05), IRON], [bar([x, 0.43, 0.25], [x, 0.43, -0.18], 0.045), IRON], [bar([x, 0.43, -0.17], [x, 0.94, -0.34], 0.045), IRON]);
  for (const x of [-1.05, 1.05]) P.push([bar([x, 0.44, 0.2], [x, 0.66, 0.2], 0.04), IRON], [bar([x, 0.67, 0.24], [x, 0.67, -0.24], 0.045), IRON]);
  return merge(P);
}

// a head and shoulders, bronze
function bust(s = 1) {
  const pts = [[0.02, 0], [0.34, 0], [0.42, 0.12], [0.46, 0.34], [0.36, 0.5], [0.15, 0.58], [0.13, 0.7]].map((p) => new THREE.Vector2(...p));
  const body = new THREE.LatheGeometry(pts, 20).scale(1, 1, 0.62), head = new THREE.SphereGeometry(0.21, 20, 16).scale(0.84, 1.2, 1).translate(0, 0.9, 0.03);
  const nose = box(0.05, 0.11, 0.08, 0, 0.88, 0.24), brow = box(0.24, 0.035, 0.05, 0, 0.97, 0.205), jaw = new THREE.SphereGeometry(0.13, 12, 8).scale(1, 0.7, 0.9).translate(0, 0.74, 0.08), hair = new THREE.SphereGeometry(0.215, 18, 10, 0, Math.PI * 2, 0, 1.25).scale(0.92, 1.18, 1.06).translate(0, 0.945, -0.005);
  return [body, head, nose, brow, jaw, hair].map((g) => g.scale(s, s, s));
}

function drawStands(add, painted, shared, physics) {
  for (const s of stands()) {
    const g = new THREE.Group(); g.position.set(s.x, SIDEWALK_Y, s.z); g.rotation.y = s.yaw;
    if (s.k === 'pillar') {
      const GR = 0x7a7672, P = [[box(3.2, 0.16, 3.2, 0, 0.08), 0x9a948c], [box(2.4, 0.18, 2.4, 0, 0.24), 0x8d877f], [box(0.86, 2.1, 0.72, 0, 1.38), GR], [box(1.02, 0.12, 0.88, 0, 2.45), 0x8d877f]];
      for (const b of bust(1.05)) P.push([b.translate(0, 2.5, 0), 0x4a3a28]);
      g.add(new THREE.Mesh(merge(P), painted));
      const t = label(512, 128, (c) => { c.fillStyle = '#5f5b57'; c.fillRect(0, 0, 512, 128); c.fillStyle = '#d8bd7c'; c.textAlign = 'center'; c.font = 'bold 40px serif'; const [a, b] = s.name.split(' '); c.fillText(a, 256, 56); c.fillText(b, 256, 104); });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.185), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 })); p.position.set(0, 1.7, 0.362); g.add(p);
      physics.addBox(s.x, s.z, 2.4, 2.4, 0, 3);
    } else {
      const pink = s.k === 'cart', C = pink ? 0xc4145c : 0x3f7a2c, P = [];
      if (pink) {
        P.push([box(2.9, 1.05, 1.55, 0, 0.95), C], [box(2.9, 0.34, 1.55, 0, 2.3), C], [box(2.94, 0.07, 1.6, 0, 1.5), 0xf2f0ea], [box(3.2, 0.07, 1.95, 0, 2.5), 0xf2f0ea], [box(2.7, 0.62, 1.3, 0, 1.82), 0x39444a], [box(2.9, 0.06, 0.55, 0, 2.08, 1.02), 0xe58aa6]);
        for (const x of [-1.42, -0.45, 0.45, 1.42]) for (const z of [-0.75, 0.75]) P.push([box(0.06, 0.66, 0.06, x, 1.8, z), 0xf2f0ea]);
        for (const x of [-0.95, 0.95]) for (const z of [-0.7, 0.7]) P.push([cyl(0.27, 0.27, 0.16, 0, -0.08, 0, 18).rotateX(Math.PI / 2).translate(x, 0.27, z), 0x1b1c1e], [cyl(0.13, 0.13, 0.18, 0, -0.09, 0, 12).rotateX(Math.PI / 2).translate(x, 0.27, z), 0xc9ccce]);
      } else {
        const r = makeRng(Math.round(s.z)), leaf = (x, y, z, ry) => { const q = r.range(0.75, 1.3); P.push([new THREE.PlaneGeometry(0.17, 0.15).rotateX(r.range(-0.6, 0.6)).rotateY(ry + r.range(-0.6, 0.6)).translate(x, y, z), new THREE.Color(C).multiplyScalar(q).getHex()]); };
        P.push([box(2.5, 2.1, 1.7, 0, 1.3), 0x27481d], [box(2.7, 0.08, 1.95, 0, 2.42), 0x8d9a94], [box(1.5, 0.8, 0.08, 0, 1.65, 0.84), 0x2a2f31], [box(1.7, 0.07, 0.42, 0, 1.2, 1.02), 0xd9cdb4], [box(0.5, 0.25, 1.5, -1, 0.13), 0xb8b2a6], [box(0.5, 0.25, 1.5, 1, 0.13), 0xb8b2a6]);
        for (let i = 0; i < 620; i++) { const a = r.range(-1.25, 1.25), y = r.range(0.28, 2.34); if (i % 3 === 0) { if (Math.abs(a) < 0.8 && y > 1.15 && y < 2.1) continue; leaf(a, y, 0.88, 0); } else if (i % 3 === 1) leaf(a, y, -0.88, Math.PI); else { const e = i % 2 ? 1 : -1; leaf(e * 1.28, y, r.range(-0.84, 0.84), e * Math.PI / 2); } }
      }
      g.add(new THREE.Mesh(merge(P), painted));
      const t = label(512, 96, (c) => { c.fillStyle = pink ? '#f7f4ee' : '#e9dfa8'; c.fillRect(0, 0, 512, 96); c.font = 'bold 74px sans-serif'; c.textAlign = 'center'; const s0 = pink ? 'Мороженое' : 'Кофе · чай', col = pink ? ['#c4145c', '#1c74b8', '#e38a12', '#2f8f3a'] : ['#3a2a18']; let x = 256 - c.measureText(s0).width / 2; c.textAlign = 'left'; [...s0].forEach((ch, i) => { c.fillStyle = col[i % col.length]; c.fillText(ch, x, 74); x += c.measureText(ch).width; }); });
      const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0 }); m.onBeforeRender = () => { m.emissiveIntensity = shared.uNight.value * 0.7; };
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.38, 0.05), m); p.position.set(0, pink ? 2.74 : 2.64, 0.8); g.add(p);
      physics.addBox(s.x, s.z, 1.8, 3.0, 0, 2.5);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    add(g);
  }
}

// a wall with openings; holes: [x0, x1, y0, y1, arched]
function pierced(x0, x1, y0, y1, holes, T) {
  const s = new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => new THREE.Vector2(...p)));
  for (const [a, b, c, e, arch] of holes) {
    const h = new THREE.Path(), r = (b - a) / 2, top = arch ? e - r : e; h.moveTo(a, c); h.lineTo(a, top);
    if (arch) h.absarc((a + b) / 2, top, r, Math.PI, 0, true); else h.lineTo(b, top);
    h.lineTo(b, top); h.lineTo(b, c); s.holes.push(h);
  }
  return new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -T);
}

// the station «Бишкек-2» (1946): a green front with beige pilasters on a red granite base, a tall portal with an arched window.
// Frame: x along the front to the west... seen from the square x runs to the right, z out of the building, origin at the portal
function buildStation(add, painted, shared, physics) {
  const GREEN = 0xa3c4a0, BEIGE = 0xe6d6c0, PINK = 0xdcc6b2, STONE = 0xa88a78, TRIM = 0xefe6d4, ROOF = 0xa6c8a8, FRAME = 0xe9e6dd, T = 0.45;
  const P = [], glass = [], put = (g, c, x = 0, z = 0) => P.push([g.translate(x, 0, z), c]);
  const window = (a, b, c, e, z, arch) => {
    glass.push(box(b - a, e - c, 0.05, (a + b) / 2, (c + e) / 2, z - T + 0.08));
    const w = b - a, n = w > 3 ? 5 : 2;
    for (let i = 1; i < n; i++) put(box(0.07, e - c, 0.08, a + (w * i) / n, (c + e) / 2, z - T + 0.15), FRAME);
    for (const y of w > 3 ? [c + 2.4, c + 4.2] : [c + (e - c) * 0.62]) put(box(w, 0.07, 0.08, (a + b) / 2, y, z - T + 0.15), FRAME);
    if (!arch) put(box(w + 0.3, 0.12, 0.2, (a + b) / 2, c - 0.06, z + 0.06), TRIM);
  };
  const BASE = 2.3, X = 9.4, WING = 28.6, END = 42.5;
  // wings: a granite base with small windows, arched windows, square ones over them, double pilasters between
  for (const s of [-1, 1]) {
    const N = 6, bay = (WING - X) / N, holes = [], low = [];
    for (let i = 0; i < N; i++) { const c = X + bay * (i + 0.5); holes.push([c - 0.72, c + 0.72, BASE + 0.7, BASE + 3.5, 1], [c - 0.62, c + 0.62, BASE + 5.1, BASE + 6.6, 0]); low.push([c - 0.6, c + 0.6, 0.7, 1.75, 0]); }
    const side = (h) => h.map(([a, b, c, e, r]) => (s > 0 ? [a, b, c, e, r] : [-b, -a, c, e, r])), span = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    put(pierced(...span(X, WING), BASE, 9.9, side(holes), T), PINK); put(pierced(...span(X, WING), 0, BASE, side(low), T + 0.12), STONE, 0, 0.12);
    for (const h of side(holes)) window(...h.slice(0, 4), 0, h[4]);
    for (const h of side(low)) window(...h.slice(0, 4), 0.12, 0);
    const mid = s * (X + WING) / 2, w = WING - X;
    put(box(w, 0.5, 0.35, mid, 9.65, 0.12), GREEN); put(box(w + 0.6, 0.22, 0.9, mid, 9.98, 0.25), TRIM); put(box(w, 0.35, 0.2, mid, 4.5 + BASE, 0.08), GREEN); put(box(w, 0.18, 0.24, mid, BASE + 0.1, 0.14), TRIM);
    for (let i = 0; i <= N; i++) for (const o of i === 0 ? [0.35] : i === N ? [-0.45] : [-0.36, 0.36]) put(box(0.42, 7.1, 0.26, s * (X + bay * i + o), BASE + 3.65, 0.13), i % N ? BEIGE : GREEN);
    put(box(1.5, 7.6, 0.2, s * (WING - 0.75), BASE + 3.8, 0.05), GREEN);
    put(box(w, 7.6, 14.5, mid, BASE + 3.7, -7.7), GREEN); put(box(w, BASE, 14.6, mid, BASE / 2, -7.7), STONE);
    put(new THREE.CylinderGeometry(0.1, 1, 1, 4, 1).rotateY(Math.PI / 4).scale(w / 1.38, 1.5, 11.2).translate(mid, 10.8, -7.4), ROOF);
    // low ends
    const e0 = s > 0 ? WING : WING, e1 = s > 0 ? END - 1 : END - 2, em = s * (e0 + e1) / 2, ew = e1 - e0, eh = [];
    for (let i = 0; i < 3; i++) { const c = e0 + (ew * (i + 0.5)) / 3; eh.push([c - 0.55, c + 0.55, BASE + 0.8, BASE + 2.6, 0]); }
    put(pierced(...span(e0, e1), BASE, 6.4, side(eh), T), PINK, 0, -2); put(box(ew, BASE, 11.6, em, BASE / 2, -7.7), STONE); put(box(ew, 4.1, 10.9, em, 4.35, -7.95), GREEN);
    for (const h of side(eh)) window(...h.slice(0, 4), -2, 0);
    put(box(ew + 0.3, 0.2, 12.4, em, 6.5, -7.8), TRIM); put(new THREE.CylinderGeometry(0.1, 1, 1, 4, 1).rotateY(Math.PI / 4).scale(ew / 1.38, 1.1, 8.6).translate(em, 7.1, -7.8), ROOF);
    // porch beside the great stair
    const px = s * 6.8; for (const [dx, dz] of [[-1.7, 2.5], [1.7, 2.5]]) put(box(0.85, 4.6, 0.85, px + dx, BASE + 2.3, dz), BEIGE);
    put(box(4.9, 0.55, 3.4, px, BASE + 4.85, 1.5), BEIGE); put(box(5.3, 0.2, 3.8, px, BASE + 5.2, 1.6), TRIM); put(box(4.3, BASE, 3.1, px, BASE / 2, 1.5), STONE); put(box(2.6, 0.9, 0.16, px, BASE + 0.5, 2.7), BEIGE);
  }
  // the portal: a green block, a beige frame, an arched window over the doors
  const TOP = 14.2;
  put(pierced(-X, X, BASE, TOP, [[-3, 3, BASE, BASE + 7.6, 1], [-8, -6.4, 8.4, 10.2, 0], [6.4, 8, 8.4, 10.2, 0], [-7.5, -6.1, BASE + 0.2, BASE + 3.6, 1], [6.1, 7.5, BASE + 0.2, BASE + 3.6, 1]], 0.9), GREEN, 0, 0.6);
  window(-3, 3, BASE, BASE + 7.6, 0.3, 1); window(-8, -6.4, 8.4, 10.2, 0.3, 0); window(6.4, 8, 8.4, 10.2, 0.3, 0); window(-7.5, -6.1, BASE + 0.2, BASE + 3.6, 0.3, 1); window(6.1, 7.5, BASE + 0.2, BASE + 3.6, 0.3, 1);
  put(pierced(-4.6, 4.6, BASE, 11.4, [[-3, 3, BASE, BASE + 7.6, 1]], 0.5), BEIGE, 0, 0.95);
  put(box(10.4, 1.5, 0.5, 0, 12.35, 0.75), BEIGE); for (let i = 0; i < 9; i++) put(box(0.62, 0.9, 0.1, -4.4 + i * 1.1, 12.4, 1.02), 0x8c7f66);
  for (const x of [-4.95, 4.95]) put(box(0.5, 11.6, 0.4, x, BASE + 5.8, 0.75), TRIM);
  put(box(19.4, 0.4, 16.8, 0, TOP, -7.4), TRIM); put(box(18.6, 11.8, 15.5, 0, BASE + 5.9, -8.2), GREEN); put(box(18.7, BASE, 15.6, 0, BASE / 2, -7.4), STONE);
  put(box(11.5, 2.1, 9.5, 0, TOP + 1.1, -6.5), BEIGE); for (let i = 0; i < 7; i++) put(box(0.9, 1.1, 0.08, -4.5 + i * 1.5, TOP + 1.15, -1.7), 0x39444a); put(box(12.3, 0.25, 10.3, 0, TOP + 2.25, -6.5), TRIM);
  put(new THREE.CylinderGeometry(2.2, 7.6, 1.8, 8, 1).rotateY(Math.PI / 8).scale(1, 1, 0.82).translate(0, TOP + 3.25, -6.5), ROOF);
  put(cyl(0.06, 0.04, 5, 0, TOP + 4, -6.5, 8), 0xd8d8d4); put(box(1.8, 1.1, 0.03, 0.95, TOP + 8.3, -6.5), 0xd01c1f);
  put(box(1.9, 2.5, 0.12, -1.0, BASE + 1.25, 0.1), 0x3a2c22); put(box(1.9, 2.5, 0.12, 1.0, BASE + 1.25, 0.1), 0x3a2c22);
  // the stair with low walls and two vases
  const STEPS = 14, RUN = 0.36; for (let i = 0; i < STEPS; i++) put(box(9.2, BASE * (1 - i / STEPS), RUN + 0.01, 0, (BASE * (1 - i / STEPS)) / 2, 3.2 + RUN * (i + 0.5)), i % 2 ? 0x8f8a82 : 0x98938b);
  put(box(9.2, BASE, 2.7, 0, BASE / 2, 1.9), 0x98938b);
  for (const s of [-1, 1]) { put(box(0.7, BASE + 0.5, 3.2, s * 4.9, (BASE + 0.5) / 2, 4.2), STONE); put(box(0.9, 1.3, 2.4, s * 4.9, 0.65, 7.2), STONE); put(cyl(0.2, 0.55, 0.45, s * 4.9, 1.3, 7.4, 16), 0x7fb7a8); put(bar([s * 4.2, BASE + 0.9, 3.2], [s * 4.2, 0.95, 8.2], 0.05), 0xc9ccce); }
  put(bar([0, BASE + 0.9, 3.2], [0, 0.95, 8.2], 0.05), 0xc9ccce); for (let i = 0; i < 4; i++) for (const x of [-4.2, 0, 4.2]) put(cyl(0.025, 0.025, 0.95, x, BASE * (1 - i / 3.2), 3.3 + i * 1.6, 6), 0xc9ccce);

  const g = new THREE.Group(); g.name = 'Station'; g.position.set(171.8, SIDEWALK_Y, 1368.7); g.rotation.y = Math.PI - 0.053;
  const m = new THREE.Mesh(merge(P), painted); m.castShadow = m.receiveShadow = true; g.add(m);
  const gm = new THREE.MeshStandardMaterial({ color: 0x6d7a80, metalness: 0.7, roughness: 0.16, envMapIntensity: 1.2, emissive: 0xffc987, emissiveIntensity: 0 }); gm.onBeforeRender = () => { gm.emissiveIntensity = shared.uNight.value * 0.55; };
  g.add(new THREE.Mesh(mergeGeometries(glass.map((q) => q.toNonIndexed())), gm));
  const sign = (text, w, h, x, y, z, bg, fg) => { const t = label(1024, Math.round((1024 * h) / w), (c, W0, H0) => { if (bg) { c.fillStyle = bg; c.fillRect(0, 0, W0, H0); } c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; let s = H0 * 0.86; c.font = `bold ${s}px sans-serif`; s *= Math.min(1, (W0 * 0.96) / c.measureText(text).width); c.font = `bold ${s}px sans-serif`; c.fillText(text, W0 / 2, H0 / 2); }), sm = new THREE.MeshStandardMaterial({ map: t, transparent: !bg, alphaTest: bg ? 0 : 0.4, side: THREE.DoubleSide, roughness: 0.5, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.75 }); sm.onBeforeRender = () => { sm.emissiveIntensity = 0.75 + shared.uNight.value * 0.25; }; const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), sm); q.position.set(x, y, z); g.add(q); };
  sign('БИШКЕК-2 ВОКЗАЛЫ', 6.2, 0.75, 0, 11.1, 1.0, '#2c3a63', '#f1eee2');
  sign('КЫРГЫЗ ТЕМИР ЖОЛУ', 13, 1.15, -19, 10.75, 0.3, null, '#f4f4f0'); sign('KYRGYZ TEMIR ZHOLU', 13, 1.15, 19, 10.75, 0.3, null, '#f4f4f0');
  add(g); g.updateMatrixWorld(true);
  const solid = (x, z, w, d, top) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(g.matrixWorld); physics.addBox(v.x, v.z, w, d, g.rotation.y, top + SIDEWALK_Y); };
  solid(0, -7.4, WING * 2, 15.2, 12); solid(0, -7.8, END * 2 - 3, 11.8, 6.5); solid(0, 4.2, 10.6, 8.4, BASE); for (const s of [-1, 1]) solid(s * 6.8, 1.5, 4.9, 3.4, 5);
}

export async function buildErkindik(up) {
  if (!ON) return;
  const { physics, shared, lampSpots, gltfLoader } = up.b, G = new THREE.Group(), Y = SIDEWALK_Y; G.name = 'Erkindik'; up.root.add(G);
  const painted = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, side: THREE.DoubleSide }), shared, 'paint'), parts = [];
  const add = (o) => { G.add(o); parts.push(o); };
  const field = (name, list, geo, mat, near, far, step = 8) => { const M = new Float32Array(list.length * 16); list.forEach((p, i) => putXf(M, i, ...p)); up.fields.push(new Field(up.root, name, M, near ? [{ parts: [].concat(geo).map((g, i) => ({ geometry: g, material: [].concat(mat)[i] })), maxDist: near, castShadow: true }, { parts: [].concat(geo).map((g, i) => ({ geometry: g, material: [].concat(mat)[i] })), maxDist: far }] : [{ parts: [{ geometry: geo, material: mat }], maxDist: far }], { step })); };

  // concrete kerbs, the water tray, lamps, benches, bins
  const kerbs = [], tray = [], lamps = [], benches = [], bins = [], LEN = 2;
  BLOCKS.forEach(([a, b], n) => {
    for (const [L, s] of [[W, 1], [E, -1]]) {
      for (let z = a; z < b - 0.5; z += LEN) {
        const zz = z + LEN / 2, k = slope(L, zz), len = Math.hypot(1, k) * LEN + 0.02, yaw = Math.PI / 2 + Math.atan(k);
        for (const e of [-1, 1]) if (!(e === s && hasFore(zz))) kerbs.push([at(L, zz) + e * (HALF + KERB / 2), Y, zz, yaw, len]);
        if (L === E && n < 4 && !hasFore(zz)) tray.push([at(L, zz) - (HALF + 0.42), Y, zz, yaw, len]);
      }
      for (let z = a + FORE + 5, i = 0; z < b - FORE; z += 25, i++) {
        const zz = z + (s < 0 ? 12 : 0); if (zz > b - 8) break;
        const x = at(L, zz) + s * (HALF + (s < 0 ? 1.1 : 0.55)); lamps.push([x, Y, zz, 0]); physics.addCircle(x, zz, 0.3, 4);
        for (const e of [-0.66, 0.66]) lampSpots.push({ x: x + e, y: Y + 3.6, z: zz, color: 0xffe6c0, intensity: e > 0 ? 16 : 0.01 });
      }
      for (let z = a + FORE + 9, i = 0; z < b - FORE - 3; z += 14, i++) {
        const x = at(L, z) - s * (HALF + 0.55), yaw = s * Math.PI / 2; if (PLACES.some((p) => Math.hypot(p[0] - x, p[1] - z) < 4.5) || hash2(i, n * 3 + s) < 0.12) continue;
        benches.push([x, Y, z, yaw + Math.atan(slope(L, z))]); physics.addBox(x, z, 0.6, 2.5, 0, 0.9);
        if (i % 2 === 0) bins.push([x, Y, z + 1.75, 0]);
      }
    }
  });
  for (const [x, z, yaw] of [[166.4, 1252, Math.PI / 2], [166.2, 1259, Math.PI / 2], [165.9, 1267, Math.PI / 2], [197.6, 1254, -Math.PI / 2], [197.4, 1262, -Math.PI / 2], [197.2, 1270, -Math.PI / 2]]) { benches.push([x, Y, z, yaw]); physics.addBox(x, z, 0.6, 2.5, 0, 0.9); }
  for (const [x, z] of [[168, 1247], [195.5, 1247], [168, 1277], [193.5, 1277], [163, 1306], [191.8, 1306]]) { lamps.push([x, Y, z, 0]); lampSpots.push({ x, y: Y + 3.6, z, color: 0xffe6c0, intensity: 18 }); }
  const con = snowy(new THREE.MeshStandardMaterial({ color: 0x9b968c, roughness: 0.9 }), shared, 'kerb');
  field('ErkKerbs', kerbs, new THREE.BoxGeometry(1, 0.2, KERB).translate(0, -0.02, 0), con, 0, 190);
  field('ErkTray', tray, mergeGeometries([box(1, 0.16, 0.09, 0, 0, -0.27), box(1, 0.16, 0.09, 0, 0, 0.27)]), con, 0, 190);
  field('ErkWater', tray, box(1, 0.02, 0.46, 0, 0.03, 0), new THREE.MeshStandardMaterial({ color: 0x3d4a48, roughness: 0.08, metalness: 0.35, envMapIntensity: 1.2 }), 0, 190);
  const [iron, globes] = lampParts(), globe = new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.35, emissive: 0xffe2b4, emissiveIntensity: 0 }); globe.onBeforeRender = () => { globe.emissiveIntensity = shared.uNight.value * 2.4; };
  field('ErkLamps', lamps, [iron, globes], [painted, globe], 45, 260);
  field('ErkBenches', benches, benchParts(), painted, 40, 150);
  field('ErkBins', bins, merge([[cyl(0.2, 0.24, 0.62, 0, 0.1, 0, 14), 0x23282a], [cyl(0.26, 0.26, 0.05, 0, 0.7, 0, 14), 0x15181a], [box(0.06, 0.12, 0.4, 0, 0.05), 0x15181a]]), painted, 30, 120);

  // flower beds: before the ends of the blocks, round the node and between the paths of the garden
  const plants = [], beds = [], r = makeRng(2026);
  const bed = (x0, x1, z0, z1, step, hex, ok = () => true, k = 1) => { for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) { const a = x + r.range(-0.4, 0.4) * step, c = z + r.range(-0.4, 0.4) * step; if (ok(a, c)) plants.push([a, c, k * r.range(0.75, 1.25), hex[Math.floor(r.next() * hex.length)]]); } };
  BLOCKS.forEach(([a, b], i) => { for (const z of [a + 1.2, ...(i < 4 ? [b - 3.4] : [])]) { const w = at(W, z) + 3.9, e = at(E, z) - 3.9; beds.push([[box(e - w, 0.22, 2.3, (w + e) / 2, Y + 0.05, z + 1.1), 0x9b968c], [box(e - w - 0.24, 0.24, 2.06, (w + e) / 2, Y + 0.06, z + 1.1), 0x3b2c20]]); bed(w + 0.35, e - 0.3, z + 0.35, z + 2, 0.42, [0xc8201c, 0xd9731a, 0xe2b322, 0xb01d4a]); } });
  bed(173.6, 179.1, 1287.6, 1293.1, 0.42, [0xe2b322, 0xd9731a], (x, z) => Math.hypot(x - NODE[0], z - NODE[1]) < 2.7);
  bed(159, 196, 1280.2, 1324, 0.66, [0xb3222b, 0xd8d2c4, 0xd06a3a, 0xc4486a], (x, z) => { if (!inGarden(x, z) || paved(x, z) || Math.hypot(x - NODE[0], z - NODE[1]) < 7) return false; const lo = at([[159, 1319], [170, 1315], [181, 1315], [195, 1321]].map(([p, q]) => [p, q]), x); return x > 162.2 && x < 192.4 && z < lo && !PATHS.some((s) => segD(x, z, s) < s[4] + 0.35); }, 1.5);
  for (const q of beds) { const m = new THREE.Mesh(merge(q), painted); m.receiveShadow = true; add(m); }
  // one bush: a low heap of leaves with a few blooms, two meshes for all of them
  const heap = [], bloom = []; for (let i = 0; i < 26; i++) { const a = i * 2.4, q = 0.04 + 0.23 * Math.sqrt(i / 26), h = 0.34 - q * 0.6; heap.push(new THREE.PlaneGeometry(0.13, 0.1).rotateX(-0.9 + (i % 5) * 0.35).rotateY(a).translate(Math.cos(a) * q, h, Math.sin(a) * q)); if (i % 3 === 1) bloom.push(new THREE.IcosahedronGeometry(0.05, 0).translate(Math.cos(a + 1) * q, h + 0.1, Math.sin(a + 1) * q)); }
  for (const g of heap) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.3, 0.95, n.getZ(i) * 0.3); }   // lit like a bush, not like single cards
  const hg = mergeGeometries(heap), bg = mergeGeometries(bloom), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  // in pieces, so that a bed out of sight costs nothing
  const cells = new Map(); for (const p of plants) { const k = Math.round(p[1] / 60); (cells.get(k) ?? cells.set(k, []).get(k)).push(p); }
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x567a38, roughness: 0.85, side: THREE.DoubleSide }), bloomMat = new THREE.MeshStandardMaterial({ roughness: 0.7 }), green = [];
  for (const all of cells.values()) for (const [g, m] of [[hg, leafMat], [bg, bloomMat]]) {
    const list = m === bloomMat ? all.filter((p) => p[2] < 1.1 || hash2(p[0], p[1]) < 0.42) : all;   // roses: many leaves, few blooms
    const im = new THREE.InstancedMesh(g, m, list.length); im.name = 'ErkFlowers'; im.receiveShadow = true;
    list.forEach(([x, z, s, hex], i) => { im.setMatrixAt(i, M4.compose(new THREE.Vector3(x, Y + 0.12, z), Q.setFromAxisAngle(UP, x * 7.1 + z), new THREE.Vector3(s, s, s).multiplyScalar(m === bloomMat && s > 1.26 ? 0.85 : 1))); if (m === bloomMat) im.setColorAt(i, C.setHex(hex)); });
    im.computeBoundingSphere(); add(im); green.push(im);
  }

  drawStands(add, painted, shared, physics);

  // the rider on the square: a tall granite block on a pale terrace
  const [fx, fz] = [178, 1265.7], base = [[box(10.4, 0.14, 12.4, fx, Y + 0.07, fz), 0xc2b8a6], [box(6.4, 0.3, 7.6, fx, Y + 0.28, fz), 0xa79c8d], [box(2.9, 4.2, 5.0, fx, Y + 2.5, fz), 0x6d4f47], [box(3.3, 0.35, 5.4, fx, Y + 0.6, fz), 0x5c423b], [box(3.2, 0.28, 5.3, fx, Y + 4.7, fz), 0x7d5d54]];
  const bm = new THREE.Mesh(merge(base), painted); bm.castShadow = bm.receiveShadow = true; add(bm); physics.addBox(fx, fz, 6.4, 7.6, 0, 5);
  add(rider(fx, Y + 4.84, fz));

  buildStation(add, painted, shared, physics);
  up.fields.push({ update: (x, z) => {
    const t = Math.hypot(Math.max(0, Math.abs(x - 205) - 40), Math.max(0, Math.abs(z - 700) - 640)); G.visible = t < 900;
    const w = shared.uSnow.value > 0.5; for (const m of green) m.visible = !w && Math.abs(m.boundingSphere.center.z - z) < 190 && Math.abs(x - 200) < 160;
  } });
  up.b.stats.erkindik = { lamps: lamps.length, benches: benches.length, kerbs: kerbs.length, plants: plants.length };
}

// horse and rider in dark bronze, facing the station
function rider(x, y, z) {
  const B = [], ball = (px, py, pz, a, b, c, rx = 0) => B.push(new THREE.SphereGeometry(1, 20, 14).scale(a, b, c).rotateX(rx).translate(px, py, pz));
  const limb = (pts, r0, r1) => { for (let i = 1; i < pts.length; i++) { const a = new THREE.Vector3(...pts[i - 1]), b = new THREE.Vector3(...pts[i]), d = b.clone().sub(a), l = d.length(), k = (i - 1) / (pts.length - 1), e = i / (pts.length - 1), ra = r0 + (r1 - r0) * k, rb = r0 + (r1 - r0) * e; B.push(new THREE.CylinderGeometry(rb, ra, l, 12).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), new THREE.SphereGeometry(rb, 12, 8).translate(b.x, b.y, b.z)); } };
  // horse: +z is forward
  ball(0, 1.75, -0.1, 0.46, 0.52, 1.05); ball(0, 1.8, 0.75, 0.42, 0.55, 0.5); ball(0, 1.85, -0.85, 0.47, 0.55, 0.55);
  limb([[0, 1.95, 0.95], [0, 2.45, 1.35], [0, 2.85, 1.55]], 0.36, 0.2); limb([[0, 2.9, 1.5], [0, 2.7, 1.85], [0, 2.42, 2.08]], 0.2, 0.11);
  for (const s of [-1, 1]) { B.push(new THREE.ConeGeometry(0.05, 0.18, 6).translate(s * 0.09, 3.14, 1.48)); limb([[s * 0.26, 1.55, -0.95], [s * 0.27, 0.95, -0.85], [s * 0.27, 0.5, -1.12], [s * 0.27, 0.08, -1.02]], 0.24, 0.08); ball(s * 0.27, 0.07, -0.98, 0.1, 0.08, 0.14); }
  limb([[-0.24, 1.5, 0.85], [-0.24, 0.8, 0.9], [-0.24, 0.08, 0.86]], 0.19, 0.08); ball(-0.24, 0.07, 0.9, 0.1, 0.08, 0.14); limb([[0.24, 1.5, 0.9], [0.24, 1.2, 1.4], [0.24, 0.75, 1.28]], 0.19, 0.08);
  limb([[0, 2.05, -1.3], [0, 1.7, -1.62], [0, 1.0, -1.68]], 0.13, 0.05); for (let i = 0; i < 7; i++) ball(0, 2.4 + i * 0.1, 1.02 + i * 0.075, 0.05, 0.16, 0.12);
  // rider: greatcoat, cap, one hand on the reins
  limb([[0, 2.15, -0.12], [0, 2.75, -0.1], [0, 3.05, -0.06]], 0.32, 0.25); ball(0, 3.0, -0.07, 0.36, 0.2, 0.22); ball(0, 3.42, -0.02, 0.15, 0.2, 0.17); B.push(new THREE.CylinderGeometry(0.21, 0.16, 0.12, 16).translate(0, 3.6, -0.02), box(0.24, 0.03, 0.14, 0, 3.54, 0.17));
  for (const s of [-1, 1]) { limb([[s * 0.22, 2.2, 0.0], [s * 0.5, 1.75, 0.35], [s * 0.52, 1.15, 0.2]], 0.2, 0.11); ball(s * 0.52, 1.08, 0.3, 0.09, 0.08, 0.2); limb([[s * 0.36, 3.0, -0.05], [s * 0.48, 2.62, 0.08], [s * 0.14, 2.45, 0.5]], 0.12, 0.08); }
  B.push(box(0.98, 0.7, 1.0, 0, 2.02, -0.45));
  const m = new THREE.Mesh(mergeGeometries(B.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); return q; })), new THREE.MeshStandardMaterial({ color: 0x3a332a, metalness: 0.55, roughness: 0.48 }));
  m.name = 'ErkRider'; m.position.set(x, y, z); m.scale.setScalar(1.35); m.castShadow = true; return m;
}
