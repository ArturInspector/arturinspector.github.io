// The Kyrgyz state circus (L. Segal, A. Nezhurin, 1976) as it stands since the repair of 2023-24, after press photos of October and
// November 2024: a white disc of folded plates over a ring of glass, a white drum with gilt letters, the podium with round windows in
// threes, steps on both sides, the canopy with the name, the ribbed wing behind, lawns with ornament beds and a pool with jets in the
// east. Was: a lumpy generated model alone in a field.
import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { clad, Skin, flat } from './cladding.js';
import { windowRooms, windowGlass } from './shopGlass.js';
import { Plot } from './plot.js';

export const CIRCUS_ID = 76447982, WING_ID = 1166635;
const X = 863.3, Z = -556.4, N = 60, TAU = Math.PI * 2, F = 4.6;      // centre, folds, height of the terrace
const WHITE = 0xffffff, GOLD = 0xd9a227;
const WING = [[791.2, -618], [925, -619], [925.3, -576.6], [893.1, -575.7], [886.2, -583.6], [877.8, -589], [866.2, -591.8], [851, -589.7], [841.1, -584.2], [832.4, -573.4], [791.6, -573.4]];
const BLOCK = [[793, -632], [942, -634], [941.4, -484], [793, -482]];
// the podium, from the centre: a straight front to the south, cut corners with the steps
const POD = [[-33, 30.5], [33, 30.5], [39, 19], [39, -17.5], [-39, -17.5], [-39, 19]];

export function circusData(data) {
  data.ctx_buildings = data.ctx_buildings.filter((b) => Number(b.id) !== WING_ID);
  data.ctx_trees = data.ctx_trees.filter(([x, z]) => !(x > 792 && x < 943 && z > -634 && z < -481));
  // the avenue of trees along the street, a grove by the pool
  for (const [x, z, h] of [[797, -488, 11], [806, -487, 12.5], [816, -488, 11.5], [827, -487, 12], [838, -488, 10.5], [888, -487, 11], [899, -488, 12.5], [910, -487, 11.5], [921, -488, 13], [932, -487, 12], [936, -498, 13.5], [929, -505, 11], [937, -511, 12.5], [936, -568, 12], [931, -586, 11], [936, -600, 12.5], [797, -560, 11], [798, -545, 12], [797, -530, 10.5]]) data.trees.push([x, z, h, 0]);
  for (const [x, z] of [[848, -485.5], [878, -485.5], [848, -502], [878, -502], [848, -516], [878, -516], [820, -519], [905, -519], [808, -502], [919, -502], [902, -527], [902, -556]]) data.lamps.push([x, z, 0, 2]);
  for (const [x, z, y] of [[851, -494, Math.PI / 2], [851, -509, Math.PI / 2], [875.6, -494, -Math.PI / 2], [875.6, -509, -Math.PI / 2], [902.5, -536, Math.PI / 2], [902.5, -546, Math.PI / 2], [812, -519.6, Math.PI], [834, -519.6, Math.PI], [893, -519.6, Math.PI], [915, -519.6, Math.PI]]) data.benches.push([x, z, y]);
  const quiet = (l) => Object.assign(l, { quiet: true });   // nobody sells in front of the doors
  data.ped_paths.push(quiet([[863, -484], [863, -502], [863, -520]]), [[798, -502], [830, -502], [863, -502], [896, -502], [930, -502]], quiet([[812, -520.5], [840, -520.5], [863, -520.5], [890, -520.5], [905, -522]]), [[905, -522], [904.5, -540], [904.5, -562]], [[796, -484.4], [840, -484.4], [863, -484.4], [900, -484.4], [938, -484.4]]);
}

function letters() {   // Ц И Р К out of bars: [x0, y0, x1, y1, ...] outlines in a field 1 high
  const P = (o, ...h) => { const s = new THREE.Shape(o.map((p) => new THREE.Vector2(...p))); for (const q of h) s.holes.push(new THREE.Path(q.map((p) => new THREE.Vector2(...p)))); return s; }, t = 0.2;
  const bow = (r, x, y, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * i / n; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
  return [
    [P([[0, 0], [0.74, 0], [0.74, -0.2], [0.88, -0.2], [0.88, t], [0.76, t], [0.76, 1], [0.56, 1], [0.56, t], [t, t], [t, 1], [0, 1]])],
    [P([[0, 0], [t, 0], [0.54, 0.62], [0.54, 0], [0.74, 0], [0.74, 1], [0.54, 1], [t, 0.38], [t, 1], [0, 1]])],
    [P([[0, 0], [t, 0], [t, 0.36], ...bow(0.32, 0.36, 0.68), [0, 1]], [...bow(0.14, 0.34, 0.68), [t, 0.82], [t, 0.54]].reverse())],
    [P([[0, 0], [t, 0], [t, 0.38], [0.3, 0.5], [0.52, 0], [0.76, 0], [0.45, 0.62], [0.74, 1], [0.5, 1], [t, 0.62], [t, 1], [0, 1]])],
  ];
}

function nameTexture() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 128; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 104px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  const s = 'КЫРГЫЗ МАМЛЕКЕТТИК ЦИРКИ', k = Math.min(1, 1960 / g.measureText(s).width); g.translate(1024, 68); g.scale(k, 1); g.fillStyle = '#fff'; g.fillText(s, 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
// two posters and a price board by the doors: a big top, a star and a ball, nothing about real shows
function posterTexture() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 512; const g = c.getContext('2d');
  const card = (x, a, b, draw) => { g.save(); g.translate(x, 0); g.beginPath(); g.rect(8, 8, 496, 496); g.clip(); const l = g.createRadialGradient(256, 300, 30, 256, 300, 420); l.addColorStop(0, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(0, 0, 512, 512); draw(); g.restore(); };
  const rays = (n, col) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const q = i / n * TAU, w = TAU / n / 2; g.beginPath(); g.moveTo(256, 300); g.lineTo(256 + Math.cos(q) * 600, 300 + Math.sin(q) * 600); g.lineTo(256 + Math.cos(q + w) * 600, 300 + Math.sin(q + w) * 600); g.fill(); } };
  const star = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const q = -Math.PI / 2 + i * TAU / 10, R = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(q) * R, y + Math.sin(q) * R); } g.fill(); };
  const word = (t, y, h, col) => { g.fillStyle = col; g.textAlign = 'center'; g.font = `bold ${h}px "Arial Narrow", Arial`; g.strokeStyle = '#2a0a18'; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeText(t, 256, y); g.fillText(t, 256, y); };
  card(0, '#ff9c2e', '#a3123c', () => { rays(18, 'rgba(255,214,90,.35)'); g.fillStyle = '#f4efe2'; g.beginPath(); g.moveTo(256, 150); g.lineTo(436, 300); g.lineTo(76, 300); g.fill(); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#f4efe2' : '#d2213b'; g.beginPath(); g.moveTo(256, 150); g.lineTo(76 + i * 60, 300); g.lineTo(136 + i * 60, 300); g.fill(); g.fillRect(92 + i * 55, 300, 55, 110); } star(256, 130, 34, '#ffd84a'); word('ЦИРК', 96, 96, '#fff3c4'); word('АФИША', 478, 62, '#ffe27a'); });
  card(512, '#6a4bd8', '#160a3e', () => { rays(24, 'rgba(255,120,210,.22)'); star(256, 250, 130, '#ffd84a'); star(256, 250, 84, '#f26a2a'); for (let i = 0; i < 5; i++) { const q = Math.PI + (i + 0.5) / 5 * Math.PI; g.fillStyle = ['#e8364f', '#35b6e8', '#ffd84a', '#49c76b', '#ff8ad0'][i]; g.beginPath(); g.arc(256 + Math.cos(q) * 195, 330 + Math.sin(q) * 190, 26, 0, 7); g.fill(); } word('ЖОНГЛЁРЫ', 470, 74, '#fff'); });
  card(1024, '#e6e0cf', '#c9bfa4', () => { g.fillStyle = '#8c1c2c'; g.fillRect(8, 8, 496, 92); g.fillStyle = '#fff'; g.font = 'bold 62px "Arial Narrow", Arial'; g.textAlign = 'center'; g.fillText('КАССА', 256, 76); g.fillStyle = '#4a4032'; for (let i = 0; i < 8; i++) { g.fillRect(46, 146 + i * 42, 220 + (i * 71) % 90, 10); g.fillRect(400, 146 + i * 42, 62, 10); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function buildCircus(builder, holder) {
  const { shared, physics } = builder, Y = SIDEWALK_Y, root = new THREE.Group(); root.name = 'Circus'; holder.add(root);
  const near = new THREE.Group(), put = (skin, mat, name, small, shadow = true) => { if (!skin.empty) (small ? near : root).add(skin.mesh(mat, name, shadow)); };
  // evening: lamps on the terrace wash the folds from below, the hall glows through the glass, a line of light under the canopy
  const RAD = `vec2 rv = vW.xz - vec2(${X}, ${Z}); float rr = length(rv);`;
  const washUp = `${RAD} float an = atan(rv.x, rv.y) / ${(TAU / N).toFixed(6)}, hot = 0.55 + 0.45 * cos((fract(an) - 0.5) * 6.2832); vec3 lp = vec3(rv.x / rr * 26.0, ${F + 0.6}, rv.y / rr * 26.0) - vec3(rv.x, vW.y, rv.y); float ld = dot(lp, lp); gl += vec3(1.0, 0.80, 0.56) * max(dot(cN, normalize(lp)), 0.0) * 62.0 / (ld + 8.0) * hot;`;
  const wallWash = `float wx = (fract(P.x / 4.2) - 0.5) * 4.2, wh = max(0.0, vW.y - ${Y}); vec3 wl = vec3(-wx, -wh, 0.9); gl += vec3(1.0, 0.78, 0.54) * max(dot(vec3(dot(cN, T), cN.y, dot(cN, wN)), normalize(wl)), 0.0) * 1.5 / (dot(wl, wl) + 0.5) * wall;`;
  const white = [0xd8d7d2, 0xe6e5e0, 0xcfcec8];
  const M = {
    soffit: clad(shared, 'c-soffit', { w: 3.0, h: 2.9, shift: 0, joint: 0.004, bevel: 0.012, dark: 0.35, tones: [0xdfded9, 0xe6e5e0, 0xdad9d4], rare: 0, grain: 0.06, gloss: [0.5, 0.6], tilt: 0.004, streak: 0, attr: true, glow: washUp, bounce: 0.17,
      // sky light gets into the open edges of the folds and not into the valleys, less and less towards the glass
      code: `${RAD} float fa = atan(rv.x, rv.y) / ${(TAU / N).toFixed(6)}, up = 0.5 + 0.5 * cos(fa * 6.2832), dp = clamp((rr - ${23.4}) / 11.5, 0.0, 1.0); up = mix(up, 0.42, smoothstep(0.35, 1.2, fwidth(fa))); c *= mix(1.0, mix(0.34, 0.62, dp), up) * mix(0.74, 1.0, smoothstep(0.0, 0.7, dp));` }),
    roof: clad(shared, 'c-roof', { w: 0.62, h: 3.1, shift: 0.5, joint: 0.006, bevel: 0.02, dark: 0.28, tones: white, grain: 0.1, gloss: [0.38, 0.52], tilt: 0.03, streak: 0, attr: true, code: 'c *= 1.0 - 0.16 * smoothstep(0.5, 0.85, vnoise(vec2(P.x * 2.1, P.y * 0.22)));' }, { metalness: 0.15 }),
    tar: clad(shared, 'c-tar', { w: 1.0, h: 6.0, shift: 0, joint: 0.012, bevel: 0.03, tones: [0x33363a, 0x3f4347, 0x2c2f32], grain: 0.8, gloss: [0.8, 0.95], streak: 0, attr: true }),
    wall: clad(shared, 'c-wall', { w: 1.2, h: 0.6, shift: 0, joint: 0.004, bevel: 0.01, dark: 0.42, tones: white, grain: 0.16, gloss: [0.42, 0.6], tilt: 0.014, streak: 0.35, foot: 0.45, glow: wallWash, bounce: 0.12 }),
    stone: clad(shared, 'c-stone', { w: 0.9, h: 0.45, shift: 0.5, tones: [0x7f7d79, 0x9d9a94, 0x5f5e5b], rare: 0.12, grain: 1, gloss: [0.4, 0.62], streak: 0.3 }),
    gold: new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.25, emissive: 0xffb02e, emissiveIntensity: 0 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x9a7a3a, metalness: 0.75, roughness: 0.34 }),
    mullion: new THREE.MeshStandardMaterial({ color: 0x3b332a, metalness: 0.6, roughness: 0.42 }),
    hall: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff0d8, toneMapped: false }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc2c6c8, metalness: 0.85, roughness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x57442c, metalness: 0.35, roughness: 0.035, transparent: true, opacity: 0.42, envMapIntensity: 1.7, specularIntensity: 1, depthWrite: false }),
  };
  M.hall.onBeforeCompile = (s) => { s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor.rgb * mix(vec3(0.10, 0.092, 0.080), vec3(1.05, 0.72, 0.42), uNight);'); };
  M.hall.customProgramCacheKey = () => 'circus-hall';
  M.gold.onBeforeCompile = (s) => { s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vec3(1.0, 0.62, 0.16) * 1.5 * uNight;'); };
  M.gold.customProgramCacheKey = () => 'circus-gold';
  M.lamp.onBeforeCompile = (s) => { s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <opaque_fragment>', 'outgoingLight *= mix(0.55, 2.4, uNight);\n#include <opaque_fragment>'); };
  M.lamp.customProgramCacheKey = () => 'circus-lamp';
  const at = (a, r, y) => [X + Math.sin(a) * r, Y + y, Z + Math.cos(a) * r], S = Object.fromEntries(['soffit', 'roof', 'tar', 'wall', 'stone', 'stone2', 'gold', 'frame', 'mullion', 'hall', 'lamp', 'steel'].map((k) => [k, new Skin()]));

  // --- the disc: folds from below, a rounded edge, a dark ring, folds from above
  const R1 = 23.4, R2 = 34.9, RS = 5, low = (t) => 12.0 + 4.2 * t ** 0.82, amp = (t) => 1.7 - 1.05 * t;
  const fold = (i, j) => { const t = j / RS, up = Math.abs((i % 2 + 2) % 2 - 1), a = i * TAU / (N * 2); return at(a, R1 + (R2 - R1) * t, low(t) + (up - 0.5) * 2 * amp(t)); };   // even i: the ridge
  S.soffit.sheet(N * 2, RS, fold, { s: (i, j) => { const r = R1 + (R2 - R1) * j / RS; return [(i % 2 ? 0 : 1) * r * TAU / N / 2 + (i - (i % 2)) * 3, r * 1.08]; } });
  for (let i = 0; i < N * 2; i++) {   // scallops close against the edge
    const A = fold(i, RS), B = fold(i + 1, RS), a = i * TAU / (N * 2), b = (i + 1) * TAU / (N * 2), y = 16.35; S.soffit.quad(A, B, at(b, 35.35, y), at(a, 35.35, y), WHITE, [[0, 0], [1, 0], [1, 0.6], [0, 0.6]]);
  }
  const rim = [[35.35, 16.35], [35.62, 16.5], [35.75, 16.85], [35.72, 17.25], [35.5, 17.55], [35.05, 17.7], [34.5, 17.72]];
  S.roof.sheet(N * 3, rim.length - 1, (i, j) => { const k = Math.min(rim.length - 1.001, Math.max(0, j)), n = Math.floor(k), q = k - n, [r0, y0] = rim[n], [r1, y1] = rim[n + 1]; return at(i * TAU / (N * 3), r0 + (r1 - r0) * q, y0 + (y1 - y0) * q); }, { smooth: true, s: (i, j) => [i * 0.31 * 4, j * 0.05] });
  S.tar.sheet(N * 2, 2, (i, j) => at(i * TAU / (N * 2), 34.5 - 6.4 * j / 2, 17.66 + 1.25 * j / 2), { s: (i, j) => [i * 1.7, j * 3.2] });
  const roofY = (r) => 18.75 + (29.4 - r) * 0.142 + 0.9 * Math.exp(-(r - 6) / 2.2);
  const upper = (i, j) => { const odd = Math.abs((i % 2 + 2) % 2 - 1), t = Math.min(1, Math.max(0, j / 8)), r1 = odd ? 30.4 : 28.7, r = r1 + (6.3 - r1) * t; return at(i * TAU / (N * 2), r, roofY(r) + odd * (0.62 - 0.36 * t)); };
  S.roof.sheet(N * 2, 8, upper, { s: (i, j) => { const r = 29.5 - 23.2 * j / 8; return [(i % 2) * r * TAU / N / 2, r * 1.01]; } });
  for (let i = 0; i < N * 2; i++) { const A = upper(i, 0), B = upper(i + 1, 0); S.roof.quad([A[0], Y + 18.45, A[2]], [B[0], Y + 18.45, B[2]], B, A, 0xb9b8b4, [[0, 0], [0.7, 0], [0.7, 0.4], [0, 0.4]]); }

  // --- the drum: a cone with the letters, a smaller one on top, a flag
  const turnD = (pr, n = 72) => S.roof.sheet(n, pr.length - 1, (i, j) => { const k = Math.min(pr.length - 1.001, Math.max(0, j)), m = Math.floor(k), q = k - m; return at(i * TAU / n, pr[m][0] + (pr[m + 1][0] - pr[m][0]) * q, pr[m][1] + (pr[m + 1][1] - pr[m][1]) * q); }, { s: (i, j) => [i * TAU / n * 6, j * 0.9] });
  turnD([[6.9, 21.6], [6.75, 22.1], [6.05, 24.7], [6.2, 24.8], [6.2, 25.05], [3.95, 25.2], [3.85, 27.1], [4.05, 27.2], [4.05, 27.45], [0.05, 27.75]]);
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; S.lamp.add(new THREE.SphereGeometry(0.09, 6, 4).translate(...at(a, 6.28, 24.93))); }
  const L = letters(), adv = [1.05, 0.92, 0.84, 0.86], H = 2.0, slope = Math.atan2(0.7, 2.6);
  for (let copy = 0; copy < 3; copy++) {   // the word stands three times round the drum
    const total = adv.reduce((s, q) => s + q, 0) * H; let x = -total / 2;
    L.forEach((sh, i) => { const g = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 6 }), a = copy * TAU / 3 + (x + adv[i] * H / 2) / 6.4; g.translate(-0.38, 0, 0).scale(H, H, 1.6);
      g.rotateX(-slope).rotateY(a); const [px, py, pz] = at(a, 6.62, 22.42); S.gold.add(g.translate(px, py, pz)); x += adv[i] * H; });
  }
  S.steel.add(new THREE.CylinderGeometry(0.03, 0.05, 5.2, 8).translate(X, Y + 30.2, Z));

  // --- the glass ring: panes from fold to fold up into the zigzag, bars, and a hall one can look into
  const G = new Skin(), RG = R1 - 0.12, bar = (A, B, w, d = w) => { const a = new THREE.Vector3(...A), b = new THREE.Vector3(...B), v = b.clone().sub(a), l = v.length(), o = new THREE.Vector3((a.x + b.x) / 2 - X, 0, (a.z + b.z) / 2 - Z).normalize(), y = v.normalize(), z = o.sub(y.clone().multiplyScalar(o.dot(y))).normalize(), x = new THREE.Vector3().crossVectors(y, z);
    S.mullion.add(new THREE.BoxGeometry(w, l, d), WHITE, new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.add(b).multiplyScalar(0.5))); };
  for (let i = 0; i < N * 2; i++) {
    const a = i * TAU / (N * 2), b = (i + 1) * TAU / (N * 2), y0 = F + 0.25, ya = low(0) + (i % 2 ? -1 : 1) * amp(0), yb = low(0) + (i % 2 ? 1 : -1) * amp(0), A = at(a, RG, y0), B = at(b, RG, y0), C = at(b, RG, yb), D = at(a, RG, ya); G.quad(A, B, C, D);
    bar(A, D, i % 2 ? 0.06 : 0.11, 0.14); bar(D, C, 0.09, 0.12); for (const y of [F + 0.3, F + 2.7, F + 5.3]) bar(at(a, RG, y), at(b, RG, y), 0.06, 0.1);
  }
  const inner = (r, y0, y1, hex, n = 60) => S.hall.sheet(n, 1, (i, j) => at(i * TAU / n, r, y0 + (y1 - y0) * j), { hex }), disc = (r0, r1, y, hex, flip = false, n = 60) => S.hall.sheet(n, 1, (i, j) => at(i * TAU / n, r0 + (r1 - r0) * j, y), { hex, flip });
  inner(15.6, F, F + 9, (i) => (i % 10 < 2 ? 0x7a4a24 : 0xd9cdb8)); disc(15.6, RG, F + 0.06, 0xb9ad9a, true); disc(15.6, 21.2, F + 4.1, 0xe6dfd2); disc(15.6, 21.2, F + 4.35, 0xa4917a, true); inner(21.2, F + 4.1, F + 5.3, 0xe9e2d4); disc(15.6, RG, F + 8.6, 0xe3dccf);
  for (let i = 0; i < 30; i++) { const a = (i + 0.5) / 30 * TAU; S.hall.add(new THREE.CylinderGeometry(0.26, 0.26, 8.6, 12).translate(...at(a, 20.4, F + 4.3)), 0xf0ebe0); for (const [r, y] of [[18.6, F + 8.45], [18.3, F + 4.02]]) S.lamp.add(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12).translate(...at(a, r, y))); }

  // --- the podium
  const pod = POD.map(([x, z]) => [X + x, Z + z]), W = (i) => [pod[i], pod[(i + 1) % pod.length]], doorL = X - 11.5, doorR = X + 11.5, front = Z + 30.5, TOPW = F + 1.05;
  physics.addPlatform?.(pod, F, pod[0], [1, 0], 0.01, 0.01);
  const wallQ = (a, b, y0, y1, hex = WHITE, sk = S.wall) => sk.quad([a[0], Y + y0, a[1]], [b[0], Y + y0, b[1]], [b[0], Y + y1, b[1]], [a[0], Y + y1, a[1]], hex);
  // front wall with real round holes, left and right of the doors
  const holes = []; for (const s of [-1, 1]) for (const g of [16.2, 25.6]) for (const k of [-1, 0, 1]) holes.push(X + s * g + k * 1.85);
  for (const [x0, x1] of [[X - 33, doorL], [doorR, X + 33]]) {
    const sh = new THREE.Shape([[x0, 0], [x1, 0], [x1, TOPW], [x0, TOPW]].map((p) => new THREE.Vector2(...p))); for (const x of holes) if (x > x0 && x < x1) { const p = new THREE.Path(); p.absarc(x, 2.55, 0.62, 0, TAU, true); sh.holes.push(p); }
    S.wall.add(new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false, curveSegments: 28 }).translate(0, Y, front - 0.35));
  }
  for (const x of holes) {
    S.wall.add(new THREE.TorusGeometry(0.7, 0.085, 10, 36).translate(x, Y + 2.55, front + 0.02)); S.steel.add(new THREE.TorusGeometry(0.6, 0.025, 6, 32).translate(x, Y + 2.55, front - 0.16));
    G.add(new THREE.CircleGeometry(0.62, 28).translate(x, Y + 2.55, front - 0.18)); S.hall.add(new THREE.BoxGeometry(1.7, 1.7, 1.6).translate(x, Y + 2.55, front - 1.2), 0x7d6c50);
  }
  for (const i of [1, 2, 3, 4, 5]) wallQ(...W(i), 0, i === 1 || i === 5 ? F : TOPW); wallQ([doorL, front - 3.2], [doorR, front - 3.2], 0, F, 0xdedcd6);
  wallQ([doorL, front], [doorL, front - 3.2], 0, F); wallQ([doorR, front - 3.2], [doorR, front], 0, F); wallQ([doorL, front], [doorR, front], F - 0.9, TOPW);
  pod.forEach((p, i) => {   // a parapet with a rail, open where the steps come up
    const q = pod[(i + 1) % 6], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = new THREE.Matrix4().makeRotationY(Math.atan2(-(q[1] - p[1]), q[0] - p[0])).setPosition(p[0], Y + TOPW + 0.05, p[1]);
    for (const [s0, s1] of i === 1 || i === 5 ? [[0, l / 2 - 3.42], [l / 2 + 3.42, l]] : [[0, l]]) {
      const w = s1 - s0, c = (s0 + s1) / 2; S.wall.box(w + 0.02, 0.12, 0.55, c, 0, -0.12, 0xf4f3ef, m); S.wall.box(w, 1.0, 0.22, c, -0.55, -0.3, WHITE, m); if (i !== 1 && i !== 5) S.wall.box(w, 1.0, 0.1, c, -0.55, -0.03, WHITE, m);
      for (const y of [0.28, 0.52]) S.steel.add(new THREE.CylinderGeometry(0.022, 0.022, w - 0.1, 6).rotateZ(Math.PI / 2).translate(c, y, -0.15), WHITE, m); for (let k = 0, n = Math.max(1, Math.round(w / 1.6)); k <= n; k++) S.steel.box(0.03, 0.5, 0.03, s0 + 0.06 + (w - 0.12) * k / n, 0.28, -0.15, WHITE, m);
    }
  });
  flat(S.stone, pod, Y + F, [Array.from({ length: 60 }, (_, i) => { const a = i / 60 * TAU; return [X + Math.sin(a) * 23, Z + Math.cos(a) * 23]; })], 0xffffff);
  // steps climb the cut corners from outside
  for (const s of [-1, 1]) {
    const a = [X + s * 33, front], b = [X + s * 39, Z + 19], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, nx = s * Math.abs(uz), nz = Math.abs(ux), n = 27, run = 9.4, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, hw = 3.1, yaw = Math.atan2(nx, nz), T4 = new THREE.Matrix4().makeRotationY(yaw).setPosition(mx, Y, mz);
    for (let k = 0; k < n; k++) { const h = F * (n - k) / n, d0 = run * k / n; S.stone.box(hw * 2, h, run / n + 0.002, 0, h / 2, d0 + run / n / 2, 0xffffff, T4); S.stone.box(hw * 2, 0.035, 0.05, 0, h - 0.016, d0 + run / n + 0.015, 0xd8d6d0, T4); }
    for (const e of [-1, 1]) { const g = new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], [run + 0.6, 0], [run + 0.6, 0.75], [0, TOPW]].map((p) => new THREE.Vector2(...p))), { depth: 0.32, bevelEnabled: false }).rotateY(-Math.PI / 2); S.wall.add(g.translate(e * (hw + 0.16) + 0.16, 0, 0), WHITE, T4);
      for (let k = 0; k <= 6; k++) S.steel.box(0.03, 0.55, 0.03, e * (hw + 0.16), TOPW - (TOPW - 0.75) * k / 6 + 0.25 - 0.02, (run + 0.6) * k / 6, WHITE, T4); const v = [run + 0.6, TOPW - 0.75], ll = Math.hypot(...v); S.steel.add(new THREE.CylinderGeometry(0.025, 0.025, ll, 6).rotateX(Math.PI / 2 + Math.atan2(v[1], v[0])).translate(e * (hw + 0.16), (TOPW + 0.75) / 2 + 0.5, v[0] / 2), WHITE, T4); }
    const q = [[mx - Math.cos(yaw) * hw - nx * 6, mz + Math.sin(yaw) * hw - nz * 6], [mx + Math.cos(yaw) * hw - nx * 6, mz - Math.sin(yaw) * hw - nz * 6], [mx + Math.cos(yaw) * hw, mz - Math.sin(yaw) * hw], [mx - Math.cos(yaw) * hw, mz + Math.sin(yaw) * hw]];
    const o = [mx + Math.cos(yaw) * hw, mz - Math.sin(yaw) * hw], u = [-Math.cos(yaw), Math.sin(yaw)]; physics.addPlatform?.(q, F, u[0] * nz - u[1] * nx > 0 ? o : q[3], u[0] * nz - u[1] * nx > 0 ? u : [-u[0], -u[1]], hw * 2, run);
    for (const e of [-1, 1]) physics.addBox(mx + nx * run / 2 + Math.cos(yaw) * e * (hw + 0.2), mz + nz * run / 2 - Math.sin(yaw) * e * (hw + 0.2), 0.34, run + 1, yaw, TOPW);
  }
  // walls keep people out below and in above, except where the steps are
  const solid = (a, b, t = 0.4) => physics.addBox((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), t, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), TOPW + 0.6);
  solid([X - 33, front], [X + 33, front]); solid(pod[2], pod[3]); solid(pod[4], pod[5]); solid(pod[3], pod[4]); physics.addCircle(X, Z, R1 + 0.3, 30);

  // --- doors under the canopy, gilt frames as on the photos, posters beside them
  for (let i = 0; i < 9; i++) { const x = X - 9.6 + i * 2.4, z = front - 3.1; G.quad([x - 1.05, Y + 0.05, z], [x + 1.05, Y + 0.05, z], [x + 1.05, Y + 3.2, z], [x - 1.05, Y + 3.2, z]);
    for (const e of [-1.12, 0, 1.12]) S.frame.box(e ? 0.13 : 0.08, 3.3, 0.12, x + e, Y + 1.65, z); for (const y of [0.1, 2.45, 3.25]) S.frame.box(2.3, y === 0.1 ? 0.2 : 0.09, 0.12, x, Y + y, z); for (const e of [-0.12, 0.12]) S.steel.box(0.035, 0.7, 0.05, x + e, Y + 1.15, z + 0.1); }
  S.hall.box(22.6, 3.6, 4.6, X, Y + 1.85, front - 5.5, 0xc8b797); for (let i = 0; i < 6; i++) S.lamp.box(1.3, 0.05, 0.3, X - 9 + i * 3.6, Y + 3.5, front - 5);
  const cz = front + 2.6; S.wall.box(27, 1.3, 5.6, X, Y + 4.15, cz); S.wall.box(27.3, 0.14, 5.9, X, Y + 4.86, cz, 0xb8b6b0); S.stone.box(26.6, 0.06, 5.2, X, Y + 3.47, cz, 0xe8e6e0);
  for (const s of [-1, 1]) for (const x of [12.2]) { S.wall.add(new THREE.CylinderGeometry(0.32, 0.32, 3.5, 24).translate(X + s * x, Y + 1.75, front + 4.6)); physics.addCircle(X + s * x, front + 4.6, 0.36, 4); }
  for (let i = 0; i < 9; i++) for (const d of [1.2, 3.8]) S.lamp.add(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14).translate(X - 11.2 + i * 2.8, Y + 3.43, front + d));
  const name = new THREE.Mesh(new THREE.PlaneGeometry(19, 1.19).translate(X, Y + 4.17, front + 5.43), new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.7, roughness: 0.35, alphaMap: nameTexture(), alphaTest: 0.5, emissive: 0xffa92e, emissiveIntensity: 0 })); name.onBeforeRender = () => { name.material.emissiveIntensity = 0.9 * shared.uNight.value; }; near.add(name);
  const pt = posterTexture(), poster = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.8).translate(X + 20.9, Y + 2.05, front + 0.14), new THREE.MeshStandardMaterial({ map: pt, roughness: 0.35, emissiveMap: pt, emissive: 0xffffff, emissiveIntensity: 0 })); poster.onBeforeRender = () => { poster.material.emissiveIntensity = 0.75 * shared.uNight.value; };

  // --- the wing behind: two floors of white fins
  const win = new Skin(), wH = 9.3; physics.addBuildingPoly(WING, 0, wH); flat(S.tar, WING, Y + wH - 0.5, [], 0xb0b0b0);
  WING.forEach((a, i) => {
    const b = WING[(i + 1) % WING.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), T4 = new THREE.Matrix4().makeRotationY(Math.atan2(-(b[1] - a[1]), b[0] - a[0])).setPosition(a[0], Y, a[1]), out = -1, z = (d) => out * d, Q = (x0, x1, y0, y1, d, sk = S.wall, hex = WHITE) => { const p = (x, y) => new THREE.Vector3(x, y, z(d)).applyMatrix4(T4).toArray(); sk.quad(p(x1, y0), p(x0, y0), p(x0, y1), p(x1, y1), hex); };
    if (l < 15) { Q(0, l, 0, wH, 0); return; }
    Q(0, l, 0, 1.1, 0); Q(0, l, 3.3, 4.7, 0); Q(0, l, 8.3, wH, 0); Q(0, l, 1.1, 3.3, -0.35, S.wall, 0xd8d6cf); Q(0, l, 4.7, 8.3, -0.45, S.wall, 0xd8d6cf);
    S.wall.box(l + 0.5, 0.14, 0.8, l / 2, wH + 0.05, z(-0.05), 0xe8e7e2, T4); S.wall.box(l, 0.16, 0.45, l / 2, 4.72, z(0), WHITE, T4); S.wall.box(l, 0.12, 0.45, l / 2, 1.1, z(-0.05), WHITE, T4);
    const n = Math.round(l / 1.5), st = l / n; for (let k = 0; k <= n; k++) S.wall.box(0.16, 4.3, 0.75, Math.min(l - 0.08, Math.max(0.08, k * st)), 6.5, z(0.05), WHITE, T4);
    for (let k = 0; k < n; k++) Q(k * st + 0.12, (k + 1) * st - 0.12, 5.0, 8.1, -0.40, win); const m = Math.round(l / 3), sm = l / m; for (let k = 0; k < m; k++) { Q(k * sm + 0.5, (k + 1) * sm - 0.5, 1.2, 3.2, -0.30, win); S.wall.box(0.6, 2.3, 0.4, k * sm, 2.2, z(-0.1), WHITE, T4); }
  });
  for (let i = 0; i < 9; i++) { const x = 803 + i * 13.5, z = -606 + (i % 3) * 6; S.steel.box(2.2, 1.3, 1.5, x, Y + 9.5, z); S.steel.add(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 14).translate(x, Y + 10.2, z)); }

  // --- the ground round it
  const plot = new Plot(builder, 'circus', BLOCK, { y: Y }), ring = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const lawns = [[796.5, -500, 819, -484.8 - 1.4], [822.5, -500, 846, -486.2], [880, -500, 904, -486.2], [907.5, -500, 938, -486.2], [796.5, -517.5, 819, -503.6], [822.5, -517.5, 846, -503.6], [880, -517.5, 904, -503.6], [907.5, -517.5, 938, -503.6]].map((q) => ring(...q));
  for (const l of lawns) plot.lawn(l);
  plot.lawn(ring(796.5, -568, 806, -524)); plot.lawn(ring(934, -628, 939.5, -522)); plot.lawn(ring(908, -572, 931, -562)); plot.lawn(ring(796, -630, 939, -623.5));
  for (const k of [1, 2, 5, 6]) plot.ornament((lawns[k][0][0] + lawns[k][1][0]) / 2, (lawns[k][0][1] + lawns[k][2][1]) / 2, 5.4, k % 2);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) plot.planter(X + s * (9.4 + (i > 1 ? 0 : 0)), -488 - i * 8.6);
  plot.pool(ring(909, -557, 929, -526), 3, 5);
  plot.finish(root, { pave: [0x8d8c88, 0xa9a7a1, 0x6c6b68], stripe: 0x5d5c5a, axis: { x: X, w: 7.6, z0: -520, z1: -483 },
    glow: `float dd = max(0.0, max(abs(vW.x - ${X}) - 39.0, abs(vW.z - ${(Z + 6.5).toFixed(1)}) - 24.0)), dc = length(vec2(max(0.0, abs(vW.x - ${X}) - 11.0), max(0.0, vW.z - ${(Z + 36).toFixed(1)}))); gl += vec3(1.0, 0.76, 0.50) * (0.30 * exp(-dd / 5.5) + 0.75 * exp(-dc / 4.5) * step(${(Z + 27).toFixed(1)}, vW.z));` });

  put(S.soffit, M.soffit, 'CircusFolds'); put(S.roof, M.roof, 'CircusRoof'); put(S.tar, M.tar, 'CircusTar'); put(S.wall, M.wall, 'CircusWalls'); put(S.stone, M.stone, 'CircusStone'); put(S.hall, M.hall, 'CircusHall', false, false);
  put(S.gold, M.gold, 'CircusLetters'); put(S.mullion, M.mullion, 'CircusBars', true); put(S.frame, M.frame, 'CircusDoors', true); put(S.steel, M.steel, 'CircusSteel', true); put(S.lamp, M.lamp, 'CircusLamps', true, false);
  const g = G.mesh(M.glass, 'CircusGlass', false); g.renderOrder = 3; root.add(g); near.add(poster);
  const w = win.mesh(new THREE.MeshStandardMaterial({ name: 'glass' }), 'CircusWing', false); w.updateMatrixWorld(true); if (windowRooms(w, 1, Y)) windowGlass(w.material, shared, false); root.add(w);
  const lod = new THREE.LOD(); lod.addLevel(near, 0); lod.addLevel(new THREE.Group(), 420); lod.position.set(X, 0, Z); near.position.set(-X, 0, -Z); root.add(lod);
  for (const [x, y, z, k] of [[X - 8, 3.2, front + 3, 20], [X + 8, 3.2, front + 3, 20], [X - 22, F + 1.6, Z + 27, 14], [X + 22, F + 1.6, Z + 27, 14]]) builder.lampSpots.push({ x, y: Y + y, z, color: 0xffd9a0, intensity: k });
  builder.stats.landmarks++; builder.stats.landmarksList.push('circus');
  return root;
}
