import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, makeRng } from './config.js';
import { box, cyl, tint } from './shapes.js';
import { materials, archPanel, slabUv, flatShape } from './arcade.js';
import { ALATOO } from './alatoo.js';
import { marble } from './marble.js';
import { bannerGeometry } from './banners.js';

// «Агропром», the grey marble building that closes Ala-Too square from the south (OSM 36823762), after photos of 2012-2021:
// two long office slabs with taller heads towards the square, and between them a concave portal of five arches one can ride
// through, a heavy box with a screen over it and a flat gold dome behind.
export const AGROPROM_ID = 36823762;
const H = 24.4, HEAD = 26.4, LINK = 18.6, PORT = 20, CEIL = 11.4, T = 0.5;
const WHITE = 0xc9c8c2, FRAME = 0x33383c, ROOF = 0x55585a, RED = 0x6e3630;
const RIBS = [4.7, 8.4, 12.1, 15.8, 19.5];                 // sills of the ribbon windows
const P = { w: [[-58.15, 216.36], [-37.77, 227.74], [-38.45, 242.47], [-40.29, 266.38], [-41.54, 287.31], [-63.36, 299.99]],
  e: [[47.32, 223.35], [40.89, 307.29], [22.33, 292.22], [23.92, 269.08], [25.64, 247.26], [26.2, 230.13]],
  lw: [[-38.45, 242.47], [-28.58, 245.4], [-30.49, 268.0], [-40.29, 266.38]], le: [[16.93, 248.6], [25.64, 247.26], [23.92, 269.08], [15.41, 268.2]] };

// the city screen: a red field with the tunduk and a greeting
function screenMaterial() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 376;
  const g = c.getContext('2d'), bg = g.createLinearGradient(0, 0, 1024, 376);
  bg.addColorStop(0, '#5a0a10'); bg.addColorStop(0.55, '#c01a22'); bg.addColorStop(1, '#6d0c14'); g.fillStyle = bg; g.fillRect(0, 0, 1024, 376);
  g.strokeStyle = g.fillStyle = '#ffd24a'; g.lineWidth = 9;
  g.beginPath(); g.arc(200, 188, 92, 0, 7); g.stroke();
  for (let i = 0; i < 40; i++) { const a = i * Math.PI / 20; g.lineWidth = 6; g.beginPath(); g.moveTo(200 + Math.cos(a) * 104, 188 + Math.sin(a) * 104); g.lineTo(200 + Math.cos(a) * 134, 188 + Math.sin(a) * 134); g.stroke(); }
  g.save(); g.beginPath(); g.arc(200, 188, 88, 0, 7); g.clip(); g.lineWidth = 8;
  for (const e of [-26, 0, 26]) { g.beginPath(); g.arc(200 + e * 5.2, 188, 128, 0, 7); g.stroke(); g.beginPath(); g.arc(200, 188 + e * 5.2, 128, 0, 7); g.stroke(); }
  g.restore(); g.font = 'bold 128px sans-serif'; g.textBaseline = 'middle'; g.fillText('БИШКЕК', 384, 160); g.font = '44px sans-serif'; g.fillStyle = '#fff3d6'; g.fillText('Ала-Тоо аянты', 392, 262);
  g.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 0; y < 376; y += 4) g.fillRect(0, y, 1024, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9 });
}

// a clipped shrub: a ball with a leafy, uneven skin
function shrub(rng, s) {
  const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, v = new THREE.Vector3(), o = rng.range(0, 50);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const h = Math.sin(v.x * 91.7 + o) * Math.sin(v.y * 77.3 + v.z * 63.1 + o), q = 1 + 0.07 * h + 0.05 * Math.sin(v.x * 5 + v.y * 4 + o);
    p.setXYZ(i, v.x * q * s, v.y * q * s * 1.15, v.z * q * s);
  }
  g.computeVertexNormals(); return g;
}

export function buildAgroprom(shared, physics) {
  const base = materials(shared), B = { marble: [], painted: [], glass: [], gold: [], lamp: [], screen: [], banner: [] };
  const mats = { ...base, marble: ALATOO ? marble(shared, { seam: 1.86, tone: 1.10, key: 'agro', slab: ['0.93', '0.62'], bounce: 1.7 }) : Object.assign(base.marble.clone(), { color: new THREE.Color(0xe4e2dc) }), screen: screenMaterial() };
  // a wall frame: x along the wall, z out of the building (away from `inside`)
  const face = (a, b, inside) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); let u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], o = a;
    if ((a[0] - inside[0]) * -u[1] + (a[1] - inside[1]) * u[0] < 0) { u = [-u[0], -u[1]]; o = b; }
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(u[0], 0, u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-u[1], 0, u[0])).setPosition(o[0], 0, o[1]);
    return { L, m, o, yaw: Math.atan2(-u[1], u[0]), at: (s, d) => [o[0] + u[0] * s - u[1] * d, o[1] + u[1] * s + u[0] * d], t: (p) => (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1] };
  };
  const push = (kind, g, f, hex) => {
    if (kind === 'painted') { g = tint(g, hex); g.deleteAttribute('uv'); } else if (g.index) g = g.toNonIndexed();
    if (kind === 'marble') slabUv(g);
    B[kind].push(f ? g.applyMatrix4(f.m) : g);
  };
  const solid = (f, s0, s1, d0, d1, top) => { const [x, z] = f.at((s0 + s1) / 2, (d0 + d1) / 2); physics.addBox(x, z, s1 - s0, d1 - d0, f.yaw, top); };
  // marble wall with real openings and glass at the back of them; holes: [x0, x1, y0, y1, mullion step]
  const wall = (f, s0, s1, y0, y1, d, holes = []) => {
    const s = new THREE.Shape([[s0, y0], [s1, y0], [s1, y1], [s0, y1]].map((p) => new THREE.Vector2(...p)));
    for (const [a, b, c, e] of holes) s.holes.push(new THREE.Path([[a, c], [a, e], [b, e], [b, c]].map((p) => new THREE.Vector2(...p))));
    push('marble', new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false }).translate(0, 0, d - T), f);
    for (const [a, b, c, e, step = 1.5] of holes) {
      push('glass', box(b - a, e - c, 0.06, (a + b) / 2, (c + e) / 2, d - T + 0.05), f);
      const n = Math.max(1, Math.round((b - a) / step));
      for (let i = 1; i < n; i++) push('painted', box(0.08, e - c, 0.12, a + (b - a) * i / n, (c + e) / 2, d - T + 0.12), f, FRAME);
      if (e - c > 2.4) push('painted', box(b - a, 0.08, 0.12, (a + b) / 2, e - (e - c) * 0.32, d - T + 0.12), f, FRAME);
    }
  };
  const ribbons = (s0, s1, rows, h = 1.9, bay = 6.4) => {
    const n = Math.max(1, Math.round((s1 - s0) / bay)), w = (s1 - s0) / n, out = [];
    for (const y of rows) for (let i = 0; i < n; i++) out.push([s0 + i * w + 0.35, s0 + (i + 1) * w - 0.35, y, y + h]);
    return out;
  };
  // sun ledges over the ribbon windows of the inner sides
  const ledges = (f, s0, s1, rows, d) => { for (const y of rows) for (const e of [-0.32, 1.98]) push('marble', box(s1 - s0, 0.34, d, (s0 + s1) / 2, y + e, d / 2), f); };

  // what the years hung on the walls: split air conditioners with a pipe, drainpipes, a dark coping along the top
  const wear = makeRng(4402), dress = (f, s0, s1, top, rows, share) => {
    if (!ALATOO) return;
    push('painted', box(s1 - s0 + 0.1, 0.1, 0.75, (s0 + s1) / 2, top + 0.04, -0.2), f, 0x6b6a66);
    for (const y of rows) for (let s = s0 + 1.6; s < s1 - 1.2; s += 3.2) if (wear.next() < share) {
      const x = s + wear.range(-0.5, 0.5), Y = y - 0.62; push('painted', box(0.86, 0.6, 0.34, x, Y, 0.32), f, [0xe6e5df, 0xd6d4cb, 0xc9c8c4][Math.floor(wear.next() * 3)]);
      push('painted', new THREE.CylinderGeometry(0.22, 0.22, 0.03, 16).rotateX(Math.PI / 2).translate(x - 0.12, Y, 0.5), f, 0x3b3f41); push('painted', box(0.05, wear.range(0.8, 2.4), 0.05, x + 0.48, Y - 0.6, 0.06), f, 0xb9b8b2);
    }
    for (let s = s0 + 7; s < s1 - 3; s += 14) push('painted', cyl(0.07, 0.07, top - 0.4, s, 0.2, 0.12, 8), f, 0x9da09f);
  };
  const centre = (r) => [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length];
  const slab = (r, front, corner, inner) => {
    const c = centre(r), top = H + 0.9;
    push('painted', flatShape(r, H - 0.3, H), null, ROOF);
    physics.addBuildingPoly(r, 0, H);
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length], f = face(a, b, c);
      if (i === front) {
        // t runs from the corner next to the portal outwards: plain strip, glass slit, then the taller head
        const rev = f.t(corner) > f.L / 2, S = (t) => (rev ? f.L - t : t), span = (t0, t1) => (rev ? [f.L - t1, f.L - t0] : [t0, t1]);
        const hole = (t0, t1, y0, y1, st) => [...span(t0, t1), y0, y1, st];
        wall(f, ...span(0, 7.9), 0, top - 0.6, 0, [hole(0.9, 4.8, 0.5, 3.3, 1.3), hole(3.2, 4.1, 17.4, 19.4, 2), hole(5.9, 7.7, 3.9, 23.6, 0.9)]);
        for (let y = 7.4; y < 23; y += 3.7) push('painted', box(1.8, 0.9, 0.14, S(6.8), y, -T + 0.14), f, 0x8f8e88);
        const hs = span(7.9, f.L + 0.02);
        wall(f, ...hs, 0, HEAD + 0.6, 1.1, [hole(8.5, f.L - 6, 0.5, 3.3, 1.4), hole(8.3, 14.4, 5.1, 6.2, 1.2), hole(8.3, 14.2, 8.7, 12.9, 1.45), hole(8.3, 14.4, 18.3, 19.4, 1.2)]);
        push('painted', box(f.L - 14.5, 0.75, 0.16, S((8.5 + f.L - 6) / 2), 3.8, 1.16), f, 0x2f5f94);       // shop fascia
        push('marble', box(6.6, 0.3, 0.7, S(11.3), 8.45, 1.4), f);
        for (const s of hs) push('marble', box(T, HEAD + 0.6, 12.1, s + (s < f.L / 2 ? T / 2 : -T / 2), (HEAD + 0.6) / 2, 1.1 - 6.05), f);
        push('marble', box(hs[1] - hs[0], HEAD - H + 1.5, T, (hs[0] + hs[1]) / 2, HEAD - (HEAD - H) / 2 - 0.15, -11), f);
        push('painted', box(hs[1] - hs[0] - 0.4, 0.3, 12, (hs[0] + hs[1]) / 2, HEAD - 0.1, -5), f, ROOF);
        solid(f, ...hs, -1, 1.1, HEAD);
        if (ALATOO) {
          // plates of the head stand a hand apart; a tall frame round the glass; the big cloth on the blind wall
          const hw = hs[1] - hs[0], X = (t) => S(t), plate = (t0, t1, y0, y1, d) => push('marble', box(t1 - t0, y1 - y0, d, X((t0 + t1) / 2), (y0 + y1) / 2, 1.1 + d / 2), f);
          plate(14.9, 7.9 + hw - 0.2, 5.0, 12.6, 0.16); plate(14.9, 7.9 + hw - 0.2, 12.9, 19.7, 0.16); plate(8.1, 7.9 + hw - 0.2, 20.0, HEAD + 0.3, 0.16); plate(8.1, 14.6, 13.4, 17.8, 0.16);
          push('painted', box(hw + 0.2, 0.12, 0.9, (hs[0] + hs[1]) / 2, HEAD + 0.66, 0.8), f, 0x6b6a66);
          for (const y of [8.6, 13.0]) push('marble', box(6.3, 0.18, 0.34, X(11.25), y, 1.25), f);
          for (const t of [8.2, 14.3]) push('marble', box(0.18, 4.4, 0.34, X(t), 10.8, 1.25), f);
          const bx = X(17.6), bw = 3.9, bh = 9.2; push('banner', bannerGeometry(bx - bw / 2, 18.4, bw, bh, 1.42, 6, front), f);
          for (const y of [18.4, 18.4 - bh]) push('painted', box(bw + 0.2, 0.08, 0.08, bx, y, 1.4), f, 0x777a7c);
          for (let y = 0.8; y < 3.4; y += 0.85) push('painted', box(f.L - 14.6, 0.05, 0.1, X((8.5 + f.L - 6) / 2), y, 0.62), f, FRAME);
        }
        return;
      }
      if (i === inner) { wall(f, 0, f.L, 0, top, 0, ribbons(0.6, f.L - 0.6, RIBS, 1.75, 7)); ledges(f, 0.3, f.L - 0.3, RIBS, 0.95); dress(f, 0, f.L, top, [], 0); return; }
      const rows = f.L > 60 ? [1.0, ...RIBS] : RIBS;
      wall(f, 0, f.L, 0, top, 0, ribbons(0.6, f.L - 0.6, rows));
      dress(f, 0, f.L, top, RIBS, 0.42);
      if (f.L > 60) for (let k = 0, n = Math.round((f.L - 1.2) / 6.4); k <= n; k++) push('marble', box(0.5, H - 1, 0.8, 0.6 + (f.L - 1.2) * k / n, (H - 1) / 2, 0.4), f);
    });
  };
  slab(P.w, 0, P.w[1], 1); slab(P.e, 5, P.e[5], 4);
  for (const r of [P.lw, P.le]) {
    const c = centre(r); physics.addBuildingPoly(r, 0, LINK);
    push('painted', flatShape(r, LINK - 0.3, LINK), null, ROOF);
    r.forEach((a, i) => { const f = face(a, r[(i + 1) % r.length], c); wall(f, 0, f.L, 0, LINK + 0.6, 0, i % 2 ? [] : ribbons(0.4, f.L - 0.4, RIBS.slice(0, 4), 1.6, 9)); if (!i) ledges(f, 0.3, f.L - 0.3, RIBS.slice(0, 4), 0.5); });
  }

  // --- the portal: five flat bays on a shallow arc, arches at the front and at the back
  const A = [-28.6, 243.4], Z = [16.95, 246.6], bow = 3.4, mid = [-6, 258], arc = (k) => { const q = k / 5; return [A[0] + (Z[0] - A[0]) * q, A[1] + (Z[1] - A[1]) * q + bow * 4 * q * (1 - q)]; };
  const front = [0, 1, 2, 3, 4, 5].map(arc), back = front.map((p, k) => [-30.4 + 45.8 * k / 5, 267.7 + 0.6 * k / 5]);
  for (const [line, th] of [[front, 1.5], [back, 1.0]]) for (let k = 0; k < 5; k++) {
    const f = face(line[k], line[k + 1], mid), w = f.L, a = 1.05;
    push('marble', archPanel(w, CEIL + 0.4, a, w - a, 7.1, th).translate(0, 0, -th), f);
    solid(f, 0, a, -th, 0, CEIL); solid(f, w - a, w, -th, 0, CEIL);
    const hi = line === front ? 1.0 : 0;
    // the box over the arches hangs forward and is laid in bands
    wall(f, -0.18 * hi, w + 0.18 * hi, CEIL, PORT + 0.7, hi, hi ? [] : ribbons(0.3, w - 0.3, [13, 16.4], 1.8, 9));
    if (hi) {
      push('marble', box(w + 0.3, 0.5, 1.2, w / 2, CEIL + 0.1, 0.55), f);
      push('painted', box(w + 0.3, 0.12, 0.1, w / 2, 13.5, 1.0), f, 0x77776f);
      push('marble', box(w + 0.4, 0.45, 0.4, w / 2, PORT + 0.5, 1.1), f);
      for (const x of [a / 2, w - a / 2]) push('marble', box(0.75, CEIL, 0.55, x, CEIL / 2, 0.27), f);
    }
    if (k === 2 && hi) {
      push('painted', box(14.2, 5.6, 0.5, w / 2, 16.6, 1.7), f, 0x15171a);
      push('screen', new THREE.PlaneGeometry(13.6, 5.0).translate(w / 2, 16.6, 1.97), f);
      for (const x of [-5.4, 0, 5.4]) for (const e of [-0.5, 0.5]) push('painted', box(0.6, 0.5, 0.5, w / 2 + x + e, PORT + 1.2, 1.1), f, 0x2b2f33);
    }
  }
  const body = [...front, ...[...back].reverse()];
  push('painted', flatShape(body, CEIL, CEIL + 0.25), null, 0xb7b1a4);
  push('painted', flatShape(body, PORT - 0.3, PORT), null, ROOF);
  for (let k = 0; k < 5; k++) for (const q of [0.25, 0.7]) {
    const c = [0, 1].map((i) => (front[k][i] + front[k + 1][i]) / 2 * (1 - q) + (back[k][i] + back[k + 1][i]) / 2 * q);
    push('lamp', cyl(0.38, 0.38, 0.08, c[0], CEIL - 0.1, c[1], 14));
  }

  // --- the dome, its spire and flag, roof plant
  const dx = -5.8, dz = 257.4;
  push('painted', cyl(8.0, 8.0, 1.1, dx, PORT - 0.2, dz, 48), null, WHITE);
  push('gold', new THREE.SphereGeometry(7.4, 64, 18, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.74, 1).translate(dx, PORT + 0.8, dz));
  for (let i = 0; i < 24; i++) push('painted', new THREE.TorusGeometry(7.43, 0.07, 4, 18, Math.PI / 2).scale(1, 0.742, 1).rotateY(i * Math.PI / 12).translate(dx, PORT + 0.8, dz), null, 0x7d6431);
  push('painted', cyl(0.75, 0.5, 0.7, dx, PORT + 6.1, dz, 16), null, 0x3a3f42);
  push('painted', cyl(0.13, 0.05, 5.2, dx, PORT + 6.7, dz, 8), null, 0x3a3f42);
  push('painted', box(1.7, 1.05, 0.03, dx + 0.9, PORT + 11.2, dz), null, 0xd01c1f);
  const r = makeRng(41);
  for (const [x, z] of [[-24, 252], [-20, 262], [9, 254], [12, 263], [-50, 250], [-47, 268], [-54, 286], [33, 250], [34, 268], [33, 284]]) {
    const y = x < -40 || x > 24 ? H : PORT; push('painted', box(r.range(3, 5), r.range(1.6, 2.6), r.range(3, 5), x, y + 0.9, z), null, 0xa3a29c);
  }
  for (const [x, z] of [[-55, 220], [-50, 224], [-42, 229], [44, 226], [38, 228], [30, 232], [-36, 245], [23, 250]]) {
    const y = x < -40 || x > 26 ? HEAD : LINK; push('painted', cyl(0.06, 0.04, r.range(2.5, 5), x, y - 0.3, z, 6), null, 0x4b4f52); push('painted', box(0.9, 0.06, 0.06, x, y + 2, z), null, 0x4b4f52);
  }

  // --- the court towards the square: low red granite walls with openings, clipped thujas
  for (const [x0, x1, z, h] of [[-37, -25, 226, 0.75], [-19, -10, 227.5, 0.75], [-1.5, 7.5, 228.2, 0.75], [13.5, 25, 228, 0.75]]) {
    const w = x1 - x0, x = (x0 + x1) / 2; push('painted', box(w, h, 0.7, x, h / 2, z), null, RED); push('painted', box(w + 0.16, 0.14, 0.9, x, h, z), null, 0x8a4a40);
    physics.addBox(x, z, w, 0.7, 0, h + SIDEWALK_Y);
    push('painted', box(w - 0.4, 0.4, 1.7, x, 0.2, z + 1.3), null, 0x3c5a26);
    for (let i = 0.8; i < w - 0.6; i += 0.55) push('painted', new THREE.IcosahedronGeometry(0.22, 0).translate(x0 + i, 0.5, z + 1.3 + r.range(-0.5, 0.5)), null, [0xa01712, 0xc98d1c, 0x4f7a34][Math.floor(r.next() * 3)]);
  }
  for (const [x, z] of [[-41, 222.5], [-35.5, 233], [-35, 239], [-32, 241.5], [22.5, 233], [22, 239], [20.5, 244], [29.5, 226.5], [-46, 219.3], [36, 224]]) {
    const s = r.range(1.0, 1.35);
    push('painted', shrub(r, s).translate(x, s * 1.05, z), null, r.next() < 0.5 ? 0x2f4a26 : 0x385630);
    physics.addBox(x, z, 1.3, 1.3, 0, 2);
  }

  const node = new THREE.Group(); node.name = 'Agroprom';
  for (const [k, list] of Object.entries(B)) {
    for (const g of list) for (const a of Object.keys(g.attributes)) if (!['position', 'normal', k === 'painted' ? 'color' : 'uv'].includes(a)) g.deleteAttribute(a);
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeometries(list), mats[k]);
    m.castShadow = k === 'marble' || k === 'painted' || k === 'gold'; m.receiveShadow = true; m.name = `Agroprom_${k}`;
    if (mats[k].onBeforeRender) m.onBeforeRender = mats[k].onBeforeRender;
    node.add(m);
  }
  node.position.y = SIDEWALK_Y;
  return node;
}
