// State History Museum on Ala-Too square after street photos: a marble cube on a red granite podium, a deep stepped frame round
// the glass front, an entrance of salmon granite with gilt letters, ribbed sides under a carved frieze. The plan is the OSM ring.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, makeRng } from './config.js';
import { box, cyl, tint } from './shapes.js';
import { materials, flatShape } from './arcade.js';
import { bush, inset, squareMaterials, worldMat } from './alatoo.js';
import { marble } from './marble.js';
import { horns } from './banners.js';
import { hallGlass } from './hallGlass.js';

export const MUSEUM_ID = 36823758;
const P = 1.8, H = 24, FRAME = 0x5d5138, GOLD = 0xb8925a;

function friezeTexture() {   // two carved squares of horns
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#c9c7c0'; g.fillRect(0, 0, 512, 256);
  for (const x of [128, 384]) { g.strokeStyle = '#8f8d87'; g.lineWidth = 8; g.strokeRect(x - 112, 16, 224, 224); horns(g, x + 3, 131, 1.02, '#77756f'); horns(g, x, 128, 1.02, '#eeece5'); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function lettersTexture() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 448; const g = c.getContext('2d'); g.textAlign = 'center'; g.fillStyle = '#ffffff';
  for (const [t, y, s, w] of [['УЛУТТУК ТАРЫХ МУЗЕЙИ', 128, 122, 1880], ['НАЦИОНАЛЬНЫЙ ИСТОРИЧЕСКИЙ МУЗЕЙ', 262, 84, 1820], ['NATIONAL HISTORY MUSEUM', 386, 84, 1500]]) { g.font = `bold ${s}px Georgia, "Times New Roman", serif`; g.fillText(t, 1024, y, w); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

export function buildMuseum(outer, shared, physics) {
  const base = materials(shared), sq = squareMaterials(shared), K = {}, rng = makeRng(1984);
  const mats = { painted: base.painted, glass: hallGlass(shared, 'museum', { base: P, storey: 7.5, depth: 14, pane: [2.0, 1.49], shows: 5.2, tint: [0.80, 0.78, 0.66], drape: P + 6.4 - P }), lamp: base.lamp, granite: sq.granite, leaf: sq.leaf, marble: marble(shared, { seam: 2.4, tone: 0.90, key: 'museum', slab: ['0.90', '0.60'], bounce: 1.2, clouds: true }),
    frieze: worldMat(shared, 'frieze', { map: friezeTexture(), roughness: 0.7 }, 'diffuseColor.rgb *= 0.9 + 0.2 * vnoise(vW.xz * 3.0 + vW.y * 2.0);'), letters: new THREE.MeshStandardMaterial({ alphaMap: lettersTexture(), alphaTest: 0.5, color: 0xffffff, vertexColors: true, roughness: 0.32, metalness: 0.65, emissive: 0xffb95a, emissiveIntensity: 0 }) };
  mats.letters.onBeforeRender = () => { mats.letters.emissiveIntensity = shared.uNight.value * 0.55; };
  const [SW, NW, NE, SE] = outer, frame = (a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    return { L, u, a, yaw: Math.atan2(-u[1], u[0]), m: new THREE.Matrix4().makeBasis(new THREE.Vector3(u[0], 0, u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-u[1], 0, u[0])).setPosition(a[0], 0, a[1]), at: (s, d) => [a[0] + u[0] * s - u[1] * d, a[1] + u[1] * s + u[0] * d] };
  };
  const front = frame(SW, SE), sides = [frame(SE, NE), frame(NE, NW), frame(NW, SW)];
  const push = (kind, g, f, hex = 0xffffff) => {
    const map = kind === 'frieze' || kind === 'letters'; if (kind === 'letters') g = tint(g, hex); else if (map) g = g.index ? g.toNonIndexed() : g; else g = tint(g, hex);
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', ...(kind === 'letters' ? ['uv', 'color'] : [map ? 'uv' : 'color'])].includes(a)) g.deleteAttribute(a);
    (K[kind] ??= []).push(f ? g.applyMatrix4(f.m) : g);
  };
  const B = (kind, f, x0, x1, y0, y1, z0, z1, hex) => push(kind, box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), f, hex);

  // podium of red granite, wide steps in front
  const RED = 0xd9c6bd, pod = inset(outer, -3.6); push('granite', flatShape(pod, 0, P - 0.12), null, RED); push('granite', flatShape(inset(outer, -3.75), P - 0.12, P), null, 0xf2e2d8);
  const L = front.L, mid = L / 2, N = 12, S0 = mid - 17, S1 = mid + 17;
  for (let i = 0; i < N; i++) B('granite', front, S0, S1, 0, P * (N - i - 0.02) / N, 3.6 + i * 0.36 - 0.02, 3.6 + (i + 1) * 0.36, i % 2 ? 0xe0cfc6 : 0xcab6ac);
  for (const [a, b] of [[S0 - 1.1, S0], [S1, S1 + 1.1]]) { B('granite', front, a, b, 0, P + 0.55, 3.0, 8.3, RED); B('granite', front, a - 0.06, b + 0.06, P + 0.55, P + 0.68, 2.95, 8.36, 0xf2e2d8); const [x, z] = front.at((a + b) / 2, 5.6); physics.addBox(x, z, 1.1, 5.3, front.yaw, P + 0.8); }
  { const e0 = front.at(-3.6, 3.6); physics.addPlatform(pod, P, e0, front.u, L + 7.2, N * 0.36); }

  // a white parapet along the edge of the podium
  for (const [f, runs] of [[front, [[-3.5, S0 - 1.15], [S1 + 1.15, L + 3.5]]], ...sides.map((q) => [q, [[-3.5, q.L + 3.5]]])]) for (const [x0, x1] of runs) {
    B('marble', f, x0, x1, P, P + 0.16, 3.16, 3.48); B('marble', f, x0, x1, P + 0.74, P + 0.90, 3.12, 3.52); const k = Math.round((x1 - x0) / 2.6), w = (x1 - x0) / k;
    for (let i = 0; i <= k; i++) { const x = x0 + i * w; B('marble', f, x - 0.17, x + 0.17, P, P + 0.98, 3.10, 3.54); if (i < k) for (let j = 1; j < 5; j++) B('marble', f, x + w * j / 5 - 0.06, x + w * j / 5 + 0.06, P + 0.16, P + 0.74, 3.25, 3.39); }
    const [px, pz] = f.at((x0 + x1) / 2, 3.32); physics.addBox(px, pz, x1 - x0, 0.4, f.yaw, P + 1.0);
  }

  // the stepped frame: three portals one inside the other
  const a = [0, 6.4, 8.7, 11.0], t = [H, H - 5.0, H - 6.2, H - 7.3], z = [0, -1.5, -3.0];
  for (let k = 0; k < 3; k++) {
    B('marble', front, a[k], a[k + 1], P, t[k], z[k] - 1.9, z[k]); B('marble', front, L - a[k + 1], L - a[k], P, t[k], z[k] - 1.9, z[k]); B('marble', front, a[k + 1], L - a[k + 1], t[k + 1], t[k], z[k] - 1.9, z[k]);
    if (k) { for (const s of [a[k + 1] - 0.12, L - a[k + 1] + 0.0]) B('marble', front, s, s + 0.12, P, t[k + 1], z[k], z[k] + 0.1); B('marble', front, a[k + 1], L - a[k + 1], t[k + 1], t[k + 1] + 0.14, z[k], z[k] + 0.1); }
  }
  const g0 = a[3], g1 = L - a[3], gz = -4.5, n = 16; B('glass', front, g0, g1, P, t[3], gz - 0.1, gz);
  for (let i = 0; i <= n; i++) B('painted', front, g0 + (g1 - g0) * i / n - 0.05, g0 + (g1 - g0) * i / n + 0.05, P, t[3], gz, gz + 0.2, FRAME);
  for (let y = P; y < t[3] - 0.3; y += 1.49) B('painted', front, g0, g1, y - 0.04, y + 0.04, gz, gz + 0.14, FRAME);
  B('painted', front, g0, g1, P + 7.3, P + 7.75, gz, gz + 0.26, 0x3c3a36);
  for (let i = 0; i < 7; i++) { const x = a[1] + 2 + i * (L - 2 * a[1] - 4) / 6; push('lamp', box(0.5, 0.05, 0.3, x, t[1] - 0.04, -0.8), front); }

  // lines of warm light tucked under every step of the frame and behind the coping
  for (let k = 0; k < 3; k++) { push('lamp', box(L - 2 * a[k + 1] - 0.3, 0.035, 0.05, mid, t[k + 1] - 0.02, z[k] - 0.42), front); for (const x of [a[k + 1] + 0.02, L - a[k + 1] - 0.02]) push('lamp', box(0.035, t[k + 1] - P - 0.4, 0.05, x, (t[k + 1] + P) / 2, z[k] - 0.42), front); }

  // entrance
  const E = 6.8, eh = P + 7.6;
  for (const [w, o, h, top, z0, z1] of [[E, 4.4, eh, P + 5.2, -4.5, -1.0], [4.5, 3.6, P + 5.3, P + 4.3, -4.5, -2.2]]) {
    B('granite', front, mid - w, mid - o, P, h, z0, z1, 0xffffff); B('granite', front, mid + o, mid + w, P, h, z0, z1, 0xffffff); B('granite', front, mid - o, mid + o, top, h, z0, z1, 0xffffff);
  }
  B('granite', front, mid - E - 0.12, mid + E + 0.12, eh, eh + 0.16, -4.5, -0.88, 0xffffff);
  for (let i = 0; i < 6; i++) push('letters', new THREE.PlaneGeometry(9.0, 1.97).translate(mid, P + 6.42, -0.985 + i * 0.013), front, i < 5 ? 0x5c4020 : 0xe6b963);   // cast letters: five dark sheets make the edge
  B('glass', front, mid - 3.6, mid + 3.6, P, P + 4.3, -3.9, -3.8); for (let i = 0; i <= 6; i++) B('painted', front, mid - 3.6 + i * 1.2 - 0.05, mid - 3.6 + i * 1.2 + 0.05, P, P + 4.3, -3.8, -3.66, GOLD);
  for (const y of [P + 0.06, P + 2.7, P + 4.24]) B('painted', front, mid - 3.6, mid + 3.6, y - 0.05, y + 0.05, -3.8, -3.66, GOLD);
  for (const x of [-1.32, -1.08, 1.08, 1.32]) B('painted', front, mid + x - 0.02, mid + x + 0.02, P + 0.7, P + 1.6, -3.64, -3.58, 0xe2c179);
  for (const x of [-2.4, 0, 2.4]) push('lamp', cyl(0.16, 0.16, 0.05, mid + x, P + 4.24, -2.9, 12), front);
  for (const s of [-1, 1]) { const [x, zz] = front.at(mid + s * 5.6, -2.8); physics.addBox(x, zz, 2.6, 3.6, front.yaw, eh); }

  // the other three sides: tall ribs, glass between them, a carved frieze
  for (const f of sides) {
    const m = 5.6, top = H - 4.2, sill = P + 1.5, F = 2.5, k = Math.round((f.L - 2 * m) / 3.0), w = (f.L - 2 * m) / k;
    B('marble', f, 0, m, P, H, -2, 0); B('marble', f, f.L - m, f.L, P, H, -2, 0); B('marble', f, m, f.L - m, top, H, -2, 0); B('marble', f, m, f.L - m, P, sill, -2, -0.35);
    B('glass', f, m, f.L - m, sill, top - F, -1.95, -1.85);
    for (let i = 0; i <= k; i++) { const x = m + i * w; B('marble', f, Math.max(m, x - 0.3), Math.min(f.L - m, x + 0.3), sill, top, -1.9, -0.7); if (i < k) { push('frieze', new THREE.PlaneGeometry(w - 0.6, F).translate(x + w / 2, top - F / 2, -1.45), f); B('marble', f, x + 0.3, x + w - 0.3, top - F - 0.22, top - F, -1.9, -1.3); B('painted', f, x + w / 2 - 0.04, x + w / 2 + 0.04, sill, top - F, -1.85, -1.72, FRAME); } }
    for (let y = sill + 2.35; y < top - F; y += 2.35) B('painted', f, m, f.L - m, y - 0.05, y + 0.05, -1.85, -1.74, FRAME);
    for (const y of [sill + 4.7, sill + 9.4]) B('painted', f, m, f.L - m, y, y + 0.75, -1.86, -1.7, 0x6d7478);
  }

  // roof: coping, lantern block, plant, the small flag
  push('marble', flatShape(inset(outer, -0.14), H, H + 0.3)); push('painted', flatShape(inset(outer, 0.55), H + 0.2, H + 0.34), null, 0x85878a);
  B('marble', front, mid - 9, mid + 9, H, H + 2.2, -26, -7); B('marble', front, mid - 9.15, mid + 9.15, H + 2.2, H + 2.42, -26.15, -6.85); B('painted', front, mid - 8.6, mid + 8.6, H + 2.3, H + 2.5, -25.6, -7.4, 0x7d8082);
  B('painted', front, mid - 0.05, mid + 0.05, H + 2.4, H + 7.6, -8.1, -8.0, 0xd8dadc); B('painted', front, mid + 0.05, mid + 1.7, H + 6.5, H + 7.5, -8.07, -8.03, 0xd01c1f);
  for (let i = 0; i < 12; i++) { const x = rng.range(5, L - 5), d = -rng.range(29, 50), s = rng.range(1.4, 3.2); B('painted', front, x - s / 2, x + s / 2, H + 0.3, H + rng.range(1.2, 2.1), d - 0.8, d + 0.8, [0xb9bcbb, 0x9ea3a4, 0xc9c8c2][i % 3]); }
  for (const f of [front, ...sides]) for (const s of [4, f.L - 4]) { push('painted', box(0.5, 0.32, 0.4, s, H + 0.46, -0.3), f, 0x24282a); }

  // junipers in low granite beds on the podium
  for (const [x0, x1] of [[mid - 15.2, mid - 8.4], [mid + 8.4, mid + 15.2]]) {
    B('granite', front, x0, x1, P, P + 0.4, -1.1, 1.3, 0xf2e2d8); B('painted', front, x0 + 0.2, x1 - 0.2, P + 0.3, P + 0.43, -0.9, 1.1, 0x2c2016);
    for (let x = x0 + 0.7; x < x1 - 0.4; x += 0.78) push('leaf', bush(rng, rng.range(0.40, 0.58), rng.next() < 0.25 ? 1.9 : 0.85, 150).translate(x, P + 0.75, rng.range(-0.3, 0.5)), front, [0x33491f, 0x3f5727, 0x2b4024][Math.floor(rng.next() * 3)]);
    const [x, zz] = front.at((x0 + x1) / 2, 0.1); physics.addBox(x, zz, x1 - x0, 2.4, front.yaw, P + 1.2);
  }
  // floodlights along the podium, lamps over the doors (builder.lampSpots)
  const lights = [-22, -13, 13, 22].map((s) => [...front.at(mid + s, 4.4), 4.2, 0xffd6a6, 9, 24]); for (const s of [-5, 0, 5]) lights.push([...front.at(mid + s, -0.2), P + 4.4, 0xffc88c, 6, 16]);
  // walls with the deep front cut out of them
  physics.addBuildingPoly([SW, NW, NE, SE, front.at(g1, 0), front.at(g1, gz), front.at(g0, gz), front.at(g0, 0)], 0, H);

  const node = new THREE.Group(); node.name = 'HistoryMuseum'; node.position.y = SIDEWALK_Y;
  for (const [k, list] of Object.entries(K)) {
    const m = new THREE.Mesh(mergeGeometries(list), mats[k]); m.name = `Museum_${k}`; m.receiveShadow = true; m.castShadow = ['marble', 'granite', 'painted', 'leaf'].includes(k); if (mats[k].onBeforeRender) m.onBeforeRender = mats[k].onBeforeRender; node.add(m);
  }
  node.userData.lights = lights.map(([x, z, y, color, intensity, reach]) => ({ x, y: y + SIDEWALK_Y, z, color, intensity, reach, dark: true }));
  return node;
}
