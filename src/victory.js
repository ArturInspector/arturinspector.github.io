// Victory square (1985): three folded ribs of red granite lean together like the poles of a yurt and carry a round tunduk of dark
// metal; under them the eternal flame in a sunken ring and a woman in bronze who waits. After photos of 24.kg, Wikimedia Commons and
// Yandex Maps; the ribs stand where the OSM outline has them. Was: a rough generated model, twice too big, on an empty lawn.
import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { clad, Skin } from './cladding.js';
import { worldMat } from './alatoo.js';
import { NOISE_GLSL } from './shaders.js';
import { lifted } from './terrain.js';
import { Plot } from './plot.js';

export const VICTORY_ID = 341258329;
const X = 1027.5, Z = -316.6, TAU = Math.PI * 2, TOP = 1.35, WHITE = 0xffffff;
const BLOCK = [[960, -463], [1093, -465], [1104, -196], [957, -197]];
const west = (z) => 960 - 3 * (z + 463) / 266, east = (z) => 1093 + 11 * (z + 465) / 269;
const RIBS = [Math.PI, 0, Math.PI / 2];      // west, east, south (angle from +x towards +z)

export function victoryData(data) {
  data.ctx_trees = data.ctx_trees.filter(([x, z]) => !(x > 956 && x < 1104 && z > -465 && z < -196));
  const R = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }, tree = (x, z, h) => data.trees.push([x, z, h, 0]);
  for (let z = -454, i = 0; z < -204; z += 9.5, i++) { for (const [x, s] of [[west(z) + 7, 1], [east(z) - 7, 2], [west(z) + 17, 3], [east(z) - 17, 4]]) if (Math.abs(z + 316) > 11 && (s < 3 || Math.abs(z + 316) > 44)) tree(x + R(i, s) * 2.5, z + R(s, i) * 3, 10 + 5 * R(i + 3, s)); }
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const x = X + s * (22 + i * 3.4); if (i % 2) tree(x, -452 + R(i, s) * 5, 11 + 3 * R(s + 9, i)); tree(x, -206 - R(i, s + 4) * 7, 11 + 4 * R(s + 5, i)); }
  for (let z = -452; z < -350; z += 17) for (const s of [-1, 1]) data.lamps.push([X + s * 12.4, z, 0, 2]);
  for (let z = -276; z < -205; z += 17) for (const s of [-1, 1]) data.lamps.push([X + s * 8.6, z, 0, 2]);
  for (const x of [972, 988, 1067, 1083]) for (const s of [-1, 1]) data.lamps.push([x, -316.6 + s * 7, 0, 2]);
  for (let z = -443; z < -350; z += 17) for (const s of [-1, 1]) data.benches.push([X + s * 10.6, z, s < 0 ? Math.PI / 2 : -Math.PI / 2]);
  for (let z = -268; z < -205; z += 17) for (const s of [-1, 1]) data.benches.push([X + s * 6.9, z, s < 0 ? Math.PI / 2 : -Math.PI / 2]);
  const walks = [[[X, -463], [X, -430], [X, -390], [X, -348]], [[X, -286], [X, -240], [X, -198]], [[959, Z], [985, Z], [1000, -345], [X, -348], [1055, -345], [1070, Z], [1098, Z]], [[1000, -345], [998, Z], [1000, -288], [X, -286], [1055, -288], [1057, Z], [1055, -345]], [[962, -410], [X, -410], [1092, -410]]];
  for (const w of walks) data.ped_paths.push(Object.assign(w, { quiet: true }));   // no stalls and no games at the memorial
}

// people in bronze, turned on a lathe that does not turn round: rings of a body, folds in the cloth, height 1
export function figure(sk, H, m, { coat = false, helmet = false, bald = false, arms = [], turn = 0 } = {}) {
  const P = coat
    ? [[0, .034, .046], [.05, .040, .058], [.10, .062, .052], [.14, .085, .066], [.30, .088, .064], [.46, .086, .064], [.55, .080, .058], [.60, .078, .058], [.68, .096, .066], [.76, .110, .066], [.81, .112, .054], [.835, .070, .046], [.85, .036, .036], [.87, .034, .036]]
    : [[0, .122, .112], [.04, .118, .108], [.18, .104, .092], [.34, .094, .080], [.46, .094, .076], [.53, .082, .066], [.605, .062, .052], [.66, .070, .060], [.72, .084, .072], [.77, .092, .062], [.805, .098, .050], [.83, .062, .042], [.85, .030, .032], [.87, .029, .032]];
  const n = 56, fine = 54, y1 = P[P.length - 1][0], ring = (y) => { let i = 0; while (i < P.length - 2 && P[i + 1][0] < y) i++; const t = Math.min(1, Math.max(0, (y - P[i][0]) / (P[i + 1][0] - P[i][0]))), k = t * t * (3 - 2 * t); return [P[i][1] + (P[i + 1][1] - P[i][1]) * k, P[i][2] + (P[i + 1][2] - P[i][2]) * k]; };
  const body = (i, j) => {
    const y = Math.min(y1, Math.max(0, j / fine * y1)), a = i / n * TAU, [rx, rz] = ring(y), skirt = Math.max(0, 1 - y / (coat ? .56 : .60)), chest = Math.max(0, 1 - Math.abs(y - .70) / .12);
    const f = 1 + (coat ? .05 : .10) * skirt ** .7 * (Math.sin(a * 11 + 3 * Math.sin(y * 5)) * .6 + Math.sin(a * 17 - y * 9) * .4) + .018 * chest * Math.sin(a * 6 + y * 60) + .02 * Math.max(0, 1 - Math.abs(y - .60) / .05) * Math.sin(y * 260);
    return [Math.cos(a) * rx * f + .010 * Math.sin(y * 4), y, Math.sin(a) * rz * f + (y > .62 && y < .78 && !coat ? .016 * Math.max(0, Math.sin(a)) : 0)];
  };
  const T = m.clone().multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeScale(H, H, H)), v = new THREE.Vector3(), on = (fn) => (i, j) => v.set(...fn(i, j)).applyMatrix4(T).toArray();
  sk.sheet(n, fine, on(body), { smooth: true, flip: true });
  if (coat) for (const s of [-1, 1]) sk.add(new THREE.SphereGeometry(1, 14, 8).scale(.036, .03, .075).translate(s * .042, .022, .03), WHITE, T);
  // the head: skull, jaw, nose, brow; a kerchief that falls on the back, or a helmet
  const face = (i, j) => { const a = i / 40 * TAU, b = (j / 26 - .5) * Math.PI, c = Math.cos(b), f = Math.max(0, Math.sin(a)) * c, y = Math.sin(b); let r = 1 - .10 * Math.max(0, -y) * (1 - f); const nose = Math.exp(-(((a - Math.PI / 2) / .13) ** 2) - ((y + .08) / .22) ** 2) * .16, brow = Math.exp(-(((y - .22) / .09) ** 2)) * .035 * f, eye = -Math.exp(-(((Math.abs(a - Math.PI / 2) - .36) / .16) ** 2) - ((y - .08) / .10) ** 2) * .07, lip = Math.exp(-(((a - Math.PI / 2) / .22) ** 2) - ((y + .42) / .07) ** 2) * .05; r += nose + brow + eye + lip; return [Math.cos(a) * c * .046 * r, .918 + y * .064, Math.sin(a) * c * .053 * r]; };
  sk.sheet(40, 26, on(face), { smooth: true, flip: true });
  if (helmet) { sk.add(new THREE.SphereGeometry(1, 26, 12, 0, TAU, 0, Math.PI * .52).scale(.060, .062, .068).translate(0, .925, 0), WHITE, T); sk.add(new THREE.CylinderGeometry(.062, .072, .016, 26, 1, true).scale(1, 1, 1.12).translate(0, .922, 0), WHITE, T); }
  else if (!bald) { const veil = (i, j) => { const a = i / 30 * Math.PI * 1.36 + Math.PI * .82, t = j / 16, y = .992 - t * .30, open = 1 - Math.exp(-t * 9), r = .058 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, t * 3.4)) ** 2)) + .045 * Math.max(0, t - .35), f = 1 + .06 * open * Math.sin(a * 13 + t * 5); return [Math.cos(a) * r * f * (1 + t * .5), y, Math.sin(a) * r * 1.12 * f - .012 * t]; }; sk.sheet(30, 16, on(veil), { smooth: true, flip: true }); sk.sheet(30, 16, on(veil), { smooth: true }); }
  for (const [pts, r0 = .031, r1 = .018] of arms) {   // sleeve along a bent line, then the hand
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), fr = c.computeFrenetFrames(16), q = new THREE.Vector3();
    sk.sheet(14, 16, on((i, j) => { const t = Math.min(1, Math.max(0, j / 16)), k = Math.min(16, Math.max(0, Math.round(j))), a = i / 14 * TAU, r = (r0 + (r1 - r0) * t) * (1 + .09 * Math.sin(t * 30 + a * 2)); c.getPoint(t, q).addScaledVector(fr.normals[k], Math.cos(a) * r).addScaledVector(fr.binormals[k], Math.sin(a) * r); return q.toArray(); }), { smooth: false, flip: true });
    const e = pts[pts.length - 1], d = pts[pts.length - 2]; sk.add(new THREE.SphereGeometry(1, 12, 8).scale(.019, .030, .015).translate(e[0] + (e[0] - d[0]) * .16, e[1] + (e[1] - d[1]) * .16, e[2] + (e[2] - d[2]) * .16), WHITE, T);
  }
}

function flame(shared) {
  const g = new THREE.BufferGeometry(), p = [], u = []; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { p.push(Math.cos(a) * s * .55, t * 1.35, Math.sin(a) * s * .55); u.push(s, t, k); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(u, 3));
  const m = new THREE.Mesh(g, lifted(new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime, uNight: shared.uNight }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec3 aF; varying vec3 vF; void main() { vF = aF; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${NOISE_GLSL}
varying vec3 vF; uniform float uTime; uniform float uNight;
void main() { float s = vF.x, t = vF.y, q = vF.z * 7.3; vec2 w = vec2(vnoise(vec2(t * 2.6 - uTime * 2.1, q)) - 0.5, 0.0) * t * 1.1;
  float n = vnoise(vec2((s + w.x) * 2.4 + q, t * 3.0 - uTime * 3.1)) * 0.6 + vnoise(vec2((s + w.x) * 6.0 - q, t * 6.5 - uTime * 5.2)) * 0.4, wide = 0.62 * pow(1.0 - t, 0.75) + 0.05;
  float d = abs(s + w.x) / wide, a = smoothstep(1.0, 0.25, d) * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.35, t + 0.55 * (0.5 - n)); a *= smoothstep(0.12, 0.5, n + (1.0 - t) * 0.55); if (a < 0.01) discard;
  vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.52, 0.10), smoothstep(0.1, 0.6, a)); c = mix(c, vec3(1.0, 0.86, 0.50), smoothstep(0.55, 1.0, a) * (1.0 - t)); c *= mix(vec3(1.0), vec3(1.0, 0.74, 0.46), uNight); gl_FragColor = vec4(c * a * mix(1.35, 0.95, uNight), a * mix(0.45, 0.7, uNight)); }` })));
  m.name = 'EternalFlame'; m.renderOrder = 5; return m;
}

export function buildVictory(builder, holder) {
  const { shared, physics } = builder, Y = SIDEWALK_Y, F = Y + TOP, root = new THREE.Group(); root.name = 'Victory'; holder.add(root);
  // evening: lamps in the floor, two at every rib, and the fire itself
  const lamps = RIBS.flatMap((a) => [[X + Math.cos(a) * 5.6, F + 0.2, Z + Math.sin(a) * 5.6, 1.0], [X + Math.cos(a) * 19.5, F - 0.6, Z + Math.sin(a) * 19.5, 0.8]]).concat([[X - 9, F + 0.2, Z - 9, 0.8], [X + 9, F + 0.2, Z - 9, 0.8]]);
  const near = ([x, , z]) => Math.abs(x - X) < 1 && z > Z && z < Z + 9;   // the lamp at the foot of the plinth is there for the rib only
  const light = (list) => `${list.map(([x, y, z, k]) => `{ vec3 L = vec3(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) - vW; float d2 = dot(L, L); gl += vec3(1.0, 0.74, 0.50) * max(dot(cN, L) / sqrt(d2), 0.0) * ${(58 * k).toFixed(1)} / (d2 + 10.0); }`).join('\n')}
{ vec3 L = vec3(${X}, ${(F + 0.9).toFixed(2)}, ${Z}) - vW; float d2 = dot(L, L), fl = 0.85 + 0.15 * sin(uTime * 9.0) * sin(uTime * 5.3 + 1.0); gl += vec3(1.0, 0.45, 0.14) * max(dot(cN, L) / sqrt(d2), 0.0) * 4.2 * fl / (d2 + 2.5);
  if (cN.y > 0.6) { float dr = length(vW.xz - vec2(${X}, ${Z})); gl += vec3(1.0, 0.62, 0.38) * (0.42 * exp(-dr * dr / 420.0)); } }`;   // the lit ribs throw their light back on the floor
  const red = [0xa06f5f, 0xb58272, 0x8b5b4d];
  const glow = light(lamps), soft = (k) => `{ vec3 g0 = gl; ${light(lamps.filter((l) => !near(l)))}\n gl = g0 + (gl - g0) * ${k.toFixed(2)}; }`;   // the plinth and the steps stand right by the lamps
  const M = {
    rib: clad(shared, 'v-rib', { w: 0.86, h: 0.52, shift: 'rnd', joint: 0.003, bevel: 0.01, dark: 0.55, tones: red, rare: 0.05, grain: 1, gloss: [0.36, 0.54], tilt: 0.018, streak: 0, attr: true, glow, bounce: 0.24, code: 'c *= 1.0 - 0.22 * smoothstep(0.5, 0.9, vnoise(vec2(P.x * 2.6, P.y * 0.2)));' }),
    granite: clad(shared, 'v-granite', { w: 1.2, h: 0.6, shift: 0.5, tones: red, grain: 1, gloss: [0.16, 0.32], tilt: 0.01, streak: 0.15, foot: 0.2, glow: soft(0.22), bounce: 0.1 }),
    step: clad(shared, 'v-step', { w: 1.5, h: 0.6, shift: 0.5, tones: [0x8b7f78, 0xa79a92, 0x75655e], rare: 0.1, grain: 1, gloss: [0.42, 0.62], streak: 0, glow: soft(0.34), bounce: 0.17 }),
  };
  const S = { rib: new Skin(), granite: new Skin(), step: new Skin(), bronze: new Skin(), dark: new Skin(), lamp: new Skin(), wreath: new Skin() };

  // --- three ribs: a stepped section carried along an arch that leans in
  const A = 78 * Math.PI / 180, NT = 26, arch = (t, foot, h) => { const a = Math.max(0, t) * A, c = (1.75 - foot * Math.cos(A)) / (1 - Math.cos(A)); return [c + (foot - c) * Math.cos(a), h * Math.sin(a) / Math.sin(A)]; };
  const sec = [[-1, .30], [-.64, .30], [-.64, .15], [-.30, .15], [-.30, 0], [.30, 0], [.30, .15], [.64, .15], [.64, .30], [1, .30], [1, .74], [.64, .74], [.64, .87], [.30, .87], [.30, 1], [-.30, 1], [-.30, .87], [-.64, .87], [-.64, .74], [-1, .74]];
  let len = [0]; for (let j = 1; j <= NT; j++) { const [a, b] = arch((j - 1) / NT, 14.6, 13.4), [c, d] = arch(j / NT, 14.6, 13.4); len.push(len[j - 1] + Math.hypot(c - a, d - b)); }
  for (const th of RIBS) {
    const cx = Math.cos(th), cz = Math.sin(th), pt = (q, j) => { const t = j / NT, [ro, yo] = arch(t, 14.6, 13.4), [ri, yi] = arch(t, 9.7, 11.9), w = 2.75 - 1.72 * Math.min(1, Math.max(0, t)) ** 0.8, r = ro + (ri - ro) * q[1], y = yo + (yi - yo) * q[1], s = q[0] * w; return [X + cx * r - cz * s, F + y, Z + cz * r + cx * s]; };
    sec.forEach((a, i) => { const b = sec[(i + 1) % sec.length], off = i * 1.37, at = (k, j) => pt([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], j), wide = (j) => { const p = at(0, j), q = at(1, j); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
      S.rib.sheet(1, NT, at, { smooth: true, hex: Math.abs(a[0] - b[0]) < 1e-6 ? 0x9c9c9c : 0xffffff, s: (k, j) => [off + (k - 0.5) * wide(j), len[Math.min(NT, Math.max(0, Math.round(j)))]] }); });
    for (let i = 0; i < sec.length; i++) S.rib.quad(pt([0, .5], NT), pt(sec[i], NT), pt(sec[(i + 1) % sec.length], NT), pt([0, .5001], NT), 0x8a8a8a);
    const foot = [X + cx * 12.15, Z + cz * 12.15]; physics.addBox(foot[0], foot[1], 5.0, 5.6, -th, F + 9);
    S.step.box(5.9, 0.22, 6.4, 0, 0.11, 0, 0xffffff, new THREE.Matrix4().makeRotationY(-th).setPosition(foot[0], F, foot[1]));
  }
  // the tunduk: a ring, two crossed bundles of three bent bars, tilted hoops
  const ty = F + 12.9; for (const [r, k, dy] of [[1.72, .17, 0], [1.5, .07, .24], [1.88, .06, -.2]]) S.dark.add(new THREE.TorusGeometry(r, k, 10, 48).rotateX(Math.PI / 2).translate(X, ty + dy, Z));
  for (const q of [0, 1]) for (const e of [-.42, 0, .42]) { const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-1.62, 0, e), new THREE.Vector3(0, .95, e), new THREE.Vector3(1.62, 0, e)); S.dark.add(new THREE.TubeGeometry(c, 16, .055, 8).rotateY(q * Math.PI / 2 + Math.PI / 4).translate(X, ty, Z)); }
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; S.dark.add(new THREE.SphereGeometry(.1, 8, 6).scale(1, .6, 1.6).rotateY(-a).translate(X + Math.cos(a) * 1.72, ty + .16, Z + Math.sin(a) * 1.72)); }

  // --- the stepped floor under it
  const x0 = X - 24, x1 = X + 24, z0 = Z - 21.5, z1 = Z + 21.5, n = 9, run = 0.38;
  for (let k = 0; k < n; k++) { const d = run * (n - k), h = TOP / n, y = Y + h * k; S.step.box(x1 - x0 + d * 2, h, z1 - z0 + d * 2, X, y + h / 2, Z); S.step.box(x1 - x0 + d * 2 + .03, .03, z1 - z0 + d * 2 + .03, X, y + h - .015, Z, 0xe4ddd8); }
  const pod = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], sp = run * n; for (const [a, u, L] of [[[x1, z0], [-1, 0], x1 - x0], [[x0, z1], [1, 0], x1 - x0], [[x1, z1], [0, -1], z1 - z0], [[x0, z0], [0, 1], z1 - z0]]) physics.addPlatform?.(pod, TOP, a, u, L, sp);
  // floor pattern: a dark circle and rays
  const ringF = (r0, r1, hex) => { const N = 72, y = F + .004; for (let i = 0; i < N; i++) { const a = i / N * TAU, b = (i + 1) / N * TAU, p = (q, r) => [X + Math.cos(q) * r, y, Z + Math.sin(q) * r]; S.granite.quad(p(b, r0), p(b, r1), p(a, r1), p(a, r0), hex); } };
  ringF(6.4, 7.1, 0xffffff); ringF(16.4, 17.2, 0xffffff); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, c = Math.cos(a), s = Math.sin(a), p = (r, w) => [X + c * r - s * w, F + .003, Z + s * r + c * w]; S.granite.quad(p(7.1, .22), p(16.4, .22), p(16.4, -.22), p(7.1, -.22)); }

  // --- the fire: polished ring, dark hollow, a bronze star
  const lathe = (sk, pr, hex, seg = 56) => sk.add(new THREE.LatheGeometry(pr.map((p) => new THREE.Vector2(...p)), seg).translate(X, F, Z), hex);
  lathe(S.granite, [[2.86, 0], [2.84, .34], [2.78, .40], [2.08, .40], [2.02, .34], [2.0, .02]]); lathe(S.dark, [[2.0, .1], [1.98, .02], [0, .02]]);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2, b = a + TAU / 10, c = a - TAU / 10, p = (q, r, y) => [X + Math.cos(q) * r, F + y, Z + Math.sin(q) * r]; S.bronze.quad(p(b, .55, .12), p(b, .551, .121), p(a, 1.45, .10), p(a, .02, .52)); S.bronze.quad(p(a, .02, .52), p(a, 1.45, .10), p(c, .551, .121), p(c, .55, .12)); S.bronze.quad(p(b, .55, .12), p(a, 1.45, .10), p(a, 1.44, 0), p(b, .55, 0)); S.bronze.quad(p(a, 1.45, .10), p(c, .55, .12), p(c, .55, 0), p(a, 1.44, 0)); }
  lathe(S.bronze, [[.50, .16], [.42, .42], [.30, .56], [.34, .62], [.28, .60], [.12, .50], [0, .48]], WHITE, 28); const fire = flame(shared); fire.position.set(X, F + .5, Z); root.add(fire); physics.addCircle(X, Z, 2.9, F + .6);
  builder.lampSpots.push({ x: X, y: F + 1.4, z: Z, color: 0xff8a3a, intensity: 5 }); for (const [x, , z] of lamps.filter((l, i) => i % 2 === 0 && !near(l))) builder.lampSpots.push({ x, y: F + 1.0, z, color: 0xffc890, intensity: 12 });
  for (const [x, y, z] of lamps) { S.dark.add(new THREE.CylinderGeometry(.22, .26, .12, 16).translate(x, y - .1, z)); S.lamp.add(new THREE.CylinderGeometry(.17, .17, .02, 16).translate(x, y - .03, z)); }
  // carnations and two wreaths lie on the ring
  for (let i = 0; i < 46; i++) { const a = i * 2.39996, r = 2.18 + .5 * ((i * .618) % 1), x = X + Math.cos(a) * r, z = Z + Math.sin(a) * r, q = i * 1.7; S.wreath.add(new THREE.CylinderGeometry(.006, .006, .42, 4).rotateZ(Math.PI / 2).rotateY(q).translate(x, F + .42, z), 0x2f5a22); S.wreath.add(new THREE.IcosahedronGeometry(.036, 1).scale(1, .8, 1).translate(x + Math.cos(q) * .21, F + .43, z - Math.sin(q) * .21), i % 5 ? 0xb3101c : 0xe9e4dc); }
  for (const s of [-1, 1]) { const w = new THREE.Matrix4().makeRotationX(-.5).setPosition(X + s * 1.15, F + .75, Z + 3.35); for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; S.wreath.add(new THREE.IcosahedronGeometry(.085 + .02 * (i % 3), 1).translate(Math.cos(a) * .46, Math.sin(a) * .46, .02 * (i % 2)), i % 4 ? [0x274a1e, 0x32602a][i % 2] : 0xc0141f, w); } S.wreath.box(.12, .8, .01, .1, -.55, .08, 0xb3101c, w); }

  // --- the woman on her pedestal, looking north over the fire
  const pz = Z + 6.6, B = (sx, sy, sz, y, hex) => S.granite.box(sx, sy, sz, X, F + y, pz, hex); B(2.3, .18, 2.0, .09); B(1.9, .16, 1.6, .26); B(1.45, 1.35, 1.2, 1.0); B(1.62, .12, 1.36, 1.72); physics.addBox(X, pz, 2.1, 1.8, 0, F + 5);
  const south = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(X, F + 1.77, pz);
  figure(S.bronze, 3.1, south, { arms: [[[[.098, .785, 0], [.128, .70, -.004], [.140, .60, .012], [.112, .555, .062], [.058, .575, .094]], .034, .019], [[[-.098, .785, 0], [-.126, .70, -.012], [-.138, .60, -.014], [-.134, .50, .008], [-.124, .43, .026]], .034, .019]] });
  S.bronze.add(new THREE.LatheGeometry([[0, 0], [.03, 0], [.06, .03], [.075, .065], [.068, .065], [.05, .03], [0, .02]].map((p) => new THREE.Vector2(p[0] * 3.1, p[1] * 3.1)), 24).translate(.03 * 3.1, .60 * 3.1, .112 * 3.1), WHITE, south);

  // --- two soldiers who came back, on a block by the northern walk
  const gx = X + 25.5, gz = Z - 34, gy = Y; S.granite.box(3.4, .22, 2.6, gx, gy + .11, gz); S.granite.box(2.7, 1.5, 1.9, gx, gy + .97, gz); S.granite.box(2.9, .14, 2.1, gx, gy + 1.79, gz); physics.addBox(gx, gz, 3.4, 2.6, 0, gy + 4.6);
  const sold = (dx, turn, arms) => figure(S.bronze, 2.85, new THREE.Matrix4().makeRotationY(Math.PI * .93).setPosition(gx + dx, gy + 1.86, gz), { coat: true, helmet: true, turn, arms });
  sold(-.34, .12, [[[[-.110, .79, 0], [-.142, .70, -.01], [-.150, .60, .0], [-.138, .50, .02], [-.130, .43, .03]], .036, .022], [[[.105, .79, 0], [.150, .77, -.03], [.215, .775, -.045], [.262, .77, -.02]], .036, .022]]);
  sold(.36, -.10, [[[[.110, .79, 0], [.142, .70, -.01], [.150, .60, .01], [.142, .50, .02], [.138, .43, .02]], .036, .022], [[[-.105, .79, 0], [-.145, .72, .02], [-.12, .63, .07], [-.06, .61, .088]], .036, .022]]);
  S.bronze.box(.16, .62, .92, gx + .78, gy + 2.72, gz - .02); S.bronze.add(new THREE.CylinderGeometry(.018, .024, 2.0, 8).rotateX(.12).translate(gx - .82, gy + 3.35, gz + .1));

  // --- the park round it: walks, lawns with firs and red beds
  const plot = new Plot(builder, 'victory', BLOCK, { y: Y }), quad = (za, zb, xa, xb) => [[xa(za), za], [xb(za), za], [xb(zb), zb], [xa(zb), zb]], c = (v) => () => v, wl = (z) => west(z) + 4, er = (z) => east(z) - 4;
  for (const [za, zb] of [[-458, -414], [-406.5, -360]]) { plot.lawn(quad(za, zb, wl, c(X - 13.6))); plot.lawn(quad(za, zb, c(X + 13.6), er)); }
  for (const [za, zb] of [[-353, -323], [-310, -283]]) { plot.lawn(quad(za, zb, wl, c(X - 34))); plot.lawn(quad(za, zb, c(X + 34), er)); }
  plot.lawn(quad(-275.5, -202, wl, c(X - 9.8))); plot.lawn(quad(-275.5, -202, c(X + 9.8), er));
  const redC = [0xb3140f, 0xc7240f, 0xd8301a], gold = [0xf0c215, 0xe6b010, 0xe8740f];
  for (const s of [-1, 1]) {
    for (const [za, zb] of [[-455, -417], [-403.5, -363]]) { const x = (d) => X + s * d; plot.bed(quad(za, zb, c(Math.min(x(15), x(18))), c(Math.max(x(15), x(18)))), redC); plot.bed(quad(za, zb, c(Math.min(x(18.3), x(19.2))), c(Math.max(x(18.3), x(19.2)))), gold); }
    plot.bed(quad(-272, -226, c(Math.min(X + s * 11.2, X + s * 13.8)), c(Math.max(X + s * 11.2, X + s * 13.8))), redC);
    plot.ornament(X + s * 47, -384, 9, 1); plot.ornament(X + s * 40, -240, 8, 0); plot.ornament(X + s * 50, -337, 5.4, 1);
    for (let i = 0; i < 9; i++) plot.fir(X + s * 24, -453 + i * 11.2 + (i > 3 ? 4 : 0), 8.5 + ((i * 7) % 5) * .7); for (let i = 0; i < 6; i++) plot.fir(X + s * 19, -270 + i * 11.6, 7.5 + ((i * 3) % 4) * .8);
    for (let i = 0; i < 4; i++) { plot.fir(X + s * (38 + i * 5.5), -295 + (i % 2) * 5, 7 + i * .6); plot.fir(X + s * (31 + i * 7), -447 + (i % 2) * 9, 9 + i * .4); }
    for (let i = 0; i < 4; i++) plot.planter(X + s * 29.5, -350 + i * 21.5, .7); plot.hedge(X + s * 14.4, -274, X + s * 14.4, -204, .7);
  }
  plot.finish(root, { pave: [0x8f8680, 0xada39c, 0x77665f], w: 0.9, h: 0.6, axis: { x: X, w: 9.6, z0: -463, z1: -340 }, rose: [1.02, 0.90, 0.85],
    glow: `float dq = length(max(vec2(0.0), abs(vW.xz - vec2(${X}, ${Z})) - vec2(26.0, 23.0))); gl += vec3(1.0, 0.70, 0.46) * 0.16 * exp(-dq / 9.0);` });

  // old bronze: nearly black, brown where hands and rain rub it, green in the folds
  const bronze = worldMat(shared, 'victory-bronze', { vertexColors: true, roughness: 0.42, metalness: 0.72, side: THREE.DoubleSide }, `float bp = vnoise(vW.xy * 2.3 + vW.z) * 0.6 + vnoise(vW.zy * 9.0 + vW.x * 5.0) * 0.4; diffuseColor.rgb *= mix(vec3(0.115, 0.088, 0.062), vec3(0.075, 0.098, 0.080), smoothstep(0.35, 0.8, bp + vWN.y * 0.2)); diffuseColor.rgb *= 0.8 + 0.4 * vnoise(vW.xz * 31.0 + vW.y * 27.0);`,
    { emissive: `if (uNight > 0.01) { vec3 L = vec3(${X}, ${(F + 0.9).toFixed(2)}, ${Z}) - vW; float d2 = dot(L, L); totalEmissiveRadiance += vec3(0.16, 0.085, 0.040) * max(dot(normalize(vWN), L) / sqrt(d2), 0.0) * 14.0 / (d2 + 6.0) * uNight; }` });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23211f, metalness: 0.7, roughness: 0.42 }), glowM = new THREE.MeshBasicMaterial({ color: 0xffe2b8, toneMapped: false });
  glowM.onBeforeCompile = (s) => { s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <opaque_fragment>', 'outgoingLight *= mix(0.4, 2.6, uNight);\n#include <opaque_fragment>'); }; glowM.customProgramCacheKey = () => 'victory-lamp';
  root.add(S.rib.mesh(M.rib, 'VictoryRibs'), S.granite.mesh(M.granite, 'VictoryGranite'), S.step.mesh(M.step, 'VictorySteps'), S.bronze.mesh(bronze, 'VictoryBronze'), S.dark.mesh(dark, 'VictoryTunduk'), S.lamp.mesh(glowM, 'VictoryLamps', false), S.wreath.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), 'VictoryWreaths', false));
  builder.stats.landmarks++; builder.stats.landmarksList.push('victory_memorial');
  return root;
}
