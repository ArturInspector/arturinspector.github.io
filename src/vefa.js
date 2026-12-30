import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, hash2, pointInPolygon } from './config.js';
import { createLedScreenMaterial } from './shaders.js';
import { lifted } from './terrain.js';

// The mall on the corner of Abdrakhmanov and Ankara streets as it looks since the rebuild of 2026 (press photos of December
// 2026, plan and roofs from satellite imagery): grey panels round a big curved screen, a white ribbon over brown louvres,
// silver columns under the corner, two white towers with red roofs and a glass tent between them.
// Local frame: u along the north wall to the east, v to the south, origin in the north-west corner.
export const VEFA = 52038330;
const A = [455.37, 2066.98], B = [524.59, 2070.14], W = 69.3, D = 70, R = 9, H = 16.4, DOOR = 10, DEEP = 4.6;
const L0 = Math.hypot(B[0] - A[0], B[1] - A[1]), ex = (B[0] - A[0]) / L0, ez = (B[1] - A[1]) / L0;
const world = (u, v) => [A[0] + u * ex - v * ez, A[1] + u * ez + v * ex];
const ARC = (Math.PI / 2) * R, SOUTH = -(ARC / 2 + W - R), EAST = ARC / 2 + D - R;

// along the two street fronts: s = 0 in the middle of the corner, < 0 to the west, > 0 to the north; o metres outwards
function front(s, o = 0) {
  let u, v, nu, nv;
  if (s < -ARC / 2) { u = W - R + (s + ARC / 2); v = D; nu = 0; nv = 1; } else if (s > ARC / 2) { u = W; v = D - R - (s - ARC / 2); nu = 1; nv = 0; } else { const a = Math.PI / 4 - s / R; nu = Math.cos(a); nv = Math.sin(a); u = W - R + nu * R; v = D - R + nv * R; }
  return [u + nu * o, v + nv * o, nu, nv];
}

const STREET = [[546, 2163], [548, 2150], [550, 2142], [554, 2078], [556, 2060]];
const axis = (z) => { for (let i = 1; i < STREET.length; i++) if (z >= STREET[i][1]) { const [a, b] = [STREET[i - 1], STREET[i]], t = (z - b[1]) / (a[1] - b[1]); return b[0] + (a[0] - b[0]) * t; } return 556; };
const PLAZA = [[449, 2136], [518, 2139], [524.4, 2130], [524.4, 2063], [537, 2063], [535.4, 2078], [531.5, 2142], [532, 2146.6], [537.4, 2147.4], [537, 2151.2], [533, 2152.4], [449, 2149.2]];

// before trees and hedges are placed: the square is clear, the bed along the street is planted
export function prepareVefa(d) {
  const on = (x, z) => pointInPolygon(x, z, PLAZA), bed = (x, z) => z > 2064 && z < 2146 && x < axis(z) - 9.5 && x > axis(z) - 18.6;
  d.trees = d.trees.filter(([x, z]) => !bed(x, z) && !(on(x, z) && z < 2146));
  d.hedges = (d.hedges || []).filter(([x, z]) => !on(x, z) && !bed(x, z));
  d.parked = d.parked.filter(([x, z]) => !on(x, z) && !bed(x, z));
  for (const t of Object.values(d.tiles)) if (t.signs) t.signs = t.signs.filter(([x, z]) => !(x > 446 && x < 527 && z > 2064 && z < 2142));
  for (let z = 2067, i = 0; z < 2144; z += 6.5, i++) {
    d.trees.push([axis(z) - 12.4 - hash2(i, 1) * 1.2, z, 12 + hash2(i, 2) * 6, 2]);
    if (z < 2112) d.trees.push([axis(z + 3) - 16.4, z + 3, 10 + hash2(i, 3) * 6, 0]);
  }
  for (const o of [10.4, 18.0]) for (let z = 2065; z < 2140; z += 7) d.hedges.push([axis(z) - o, z, axis(z + 6.9) - o, z + 6.9, 0]);
  for (let z = 2116; z < 2142; z += 4) d.hedges.push([axis(z) - 17.2, z, axis(z) - 11.2, z, 0]);
}

const canvas = (w, h, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / rep[0], 1 / rep[1]); } return t; };
const noise = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { const v = hash2(i, 5) > 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(hash2(i, 1) * w, hash2(i, 2) * h, 2 + hash2(i, 3) * 26, 1 + hash2(i, 4) * 5); } };
const panels = (c, pw, ph) => canvas(512, 512, (g) => {
  g.fillStyle = c; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = `rgba(${hash2(i, j) > 0.5 ? '255,255,255' : '0,0,0'},${hash2(j, i + 9) * 0.05})`; g.fillRect(i * 128, j * 128, 128, 128); }
  g.fillStyle = 'rgba(30,30,32,0.55)'; for (let i = 0; i < 4; i++) { g.fillRect(i * 128, 0, 2, 512); g.fillRect(0, i * 128, 512, 2); }
}, [pw * 4, ph * 4]);

export function buildVefa(up) {
  const root = new THREE.Group(), { shared, physics } = up.b, bins = {};
  root.name = 'Vefa'; up.root.add(root);
  root.position.set(A[0], SIDEWALK_Y, A[1]); root.rotation.y = -Math.atan2(ez, ex); root.updateMatrixWorld(true);
  const add = (k, g) => { const q = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); (bins[k] ??= []).push(q); };
  const box = (k, u0, u1, y0, y1, v0, v1) => {            // uv in metres on every side
    const w = u1 - u0, h = y1 - y0, d = v1 - v0, g = new THREE.BoxGeometry(w, h, d).translate((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
    for (let i = 0; i < p.count; i++) t.setXY(i, Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i), Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i));
    add(k, g);
  };
  // a skin on the street fronts between s0 and s1, its lower and upper edge as functions of s
  const skin = (k, s0, s1, lo, hi, o = 0, unit = false) => {
    const pos = [], nor = [], uv = [], n = Math.max(1, Math.ceil((s1 - s0) / 0.5)), at = (i) => { const s = s0 + ((s1 - s0) * i) / n, a = typeof lo === 'function' ? lo(s) : lo, b = Math.max(a, typeof hi === 'function' ? hi(s) : hi); return [s, a, b, ...front(s, o)]; };
    for (let i = 0; i < n; i++) {
      const p = at(i), q = at(i + 1); if (p[2] - p[1] < 0.01 && q[2] - q[1] < 0.01) continue;
      const U = (s) => (unit ? (s - s0) / (s1 - s0) : s), V = (y, c) => (unit ? (y - c[1]) / Math.max(0.01, c[2] - c[1]) : y), P = (c, y) => { pos.push(c[3], y, c[4]); nor.push(c[5], 0, c[6]); uv.push(U(c[0]), V(y, c)); };
      for (const [c, y] of [[p, p[1]], [q, q[1]], [q, q[2]], [p, p[1]], [q, q[2]], [p, p[2]]]) P(c, y);
    }
    const g = new THREE.BufferGeometry(); for (const [m, v, c] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(m, new THREE.Float32BufferAttribute(v, c)); add(k, g);
  };
  // a moulding along the fronts that stands out by o1
  const band = (k, s0, s1, lo, hi, o1) => {
    skin(k, s0, s1, lo, hi, o1);
    const n = Math.ceil((s1 - s0) / 0.5), pos = [], nor = [], uv = [], f = (g, s) => (typeof g === 'function' ? g(s) : g);
    for (let i = 0; i < n; i++) for (const [g, d] of [[lo, -1], [hi, 1]]) { const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, [p, q, r, t] = [front(a), front(b), front(b, o1), front(a, o1)]; for (const [c, s] of [[p, a], [q, b], [r, b], [p, a], [r, b], [t, a]]) { pos.push(c[0], f(g, s), c[1]); nor.push(0, d, 0); uv.push(s, 0); } }
    const g = new THREE.BufferGeometry(); for (const [m, v, c] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(m, new THREE.Float32BufferAttribute(v, c)); add(k, g);
  };
  const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));

  // ---- the podium
  const G = 5.0, LV = 23, cut = (s) => lerp(5.9, 11.9, (Math.abs(s) - LV + 1.4) / 1.4);       // the white ribbon climbs over the louvres
  const slope = (s) => lerp(14.8, 5.9, (Math.abs(s) - 9.5) / 6.5);                               // the dark field narrows upwards
  skin('panel', SOUTH, EAST, (s) => (Math.abs(s) > LV - 1.4 ? cut(s) : Math.max(5.9, slope(s) * (Math.abs(s) < 16 ? 1 : 0))), H);
  for (const [a, b] of [[SOUTH, -LV], [LV, EAST]]) {
    skin('louvreBack', a, b, 5.5, 11.6, -0.12);
    for (let y = 5.75; y < 11.5; y += 0.34) band('louvre', a, b, y, y + 0.15, 0.16);
  }
  skin('dark', -16, 16, 5.9, slope, 0.02);
  skin('screen', -11.2, 11.2, 6.2, 11.2, 0.1, true);
  skin('strip', -11.4, 11.4, 11.7, (s) => Math.max(11.7, slope(s) - 0.35), 0.07);
  for (const s of [-1, 1]) skin('white', Math.min(s * 11.9, s * 14.6), Math.max(s * 11.9, s * 14.6), 6.0, (q) => lerp(9.4, 6.0, (Math.abs(q) - 11.9) / 2.7), 0.06);
  band('white', SOUTH, EAST, (s) => (Math.abs(s) > LV - 1.4 ? cut(s) - 0.05 : G), (s) => (Math.abs(s) > LV - 1.4 ? cut(s) + 0.6 : G + 0.95), 0.34);
  for (const s of [-1, 1]) band('white', Math.min(s * (LV - 1.7), s * (LV - 0.1)), Math.max(s * (LV - 1.7), s * (LV - 0.1)), (q) => lerp(G, cut(q) - 0.1, (Math.abs(q) - LV + 1.7) / 1.5), (q) => cut(q) + 0.6, 0.33);
  band('trim', SOUTH, EAST, H - 0.35, H, 0.12);
  skin('stone', SOUTH, EAST, 4.4, G + 1, -0.02);

  // ground floor: granite piers, shop windows, lit posters; under the corner it steps back to the revolving doors
  for (const [a, b] of [[SOUTH, -DOOR], [DOOR, EAST]]) {
    const n = Math.round((b - a) / 5.2), w = (b - a) / n;
    skin('stone', a, b, 0, 0.45); skin('glass', a, b, 0.45, 4.4, -0.25);
    for (let i = 0; i <= n; i++) skin('stone', Math.max(a, a + i * w - 0.55), Math.min(b, a + i * w + 0.55), 0, 4.45, 0.02);
    for (let i = 0; i < n; i++) if (hash2(i * 3.7, a) > 0.6) skin('poster', a + i * w + 1.1, a + (i + 1) * w - 1.1, 0.9, 3.7, -0.12, true);
    band('steel', a, b, 4.35, 4.5, 0.05);
  }
  skin('glass', -DOOR, DOOR, 0, G, -DEEP);
  for (let s = -DOOR; s <= DOOR; s += 1.6) skin('frame', s - 0.05, s + 0.05, 0, G, -DEEP + 0.03);
  skin('frame', -DOOR, DOOR, 2.9, 3.05, -DEEP + 0.04);
  const quadUV = (k, pts, n) => { const g = new THREE.BufferGeometry(), I = [0, 1, 2, 0, 2, 3]; g.setAttribute('position', new THREE.Float32BufferAttribute(I.flatMap((i) => pts[i]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(I.flatMap(() => n), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(I.flatMap((i) => [pts[i][0] + pts[i][2], pts[i][1]]), 2)); add(k, g); };
  for (const s of [-DOOR, DOOR]) { const a = front(s), b = front(s, -DEEP); quadUV('stone', [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], G, b[1]], [a[0], G, a[1]]], [s < 0 ? 1 : 0, 0, s < 0 ? 0 : 1]); }
  for (let s = -DOOR; s < DOOR - 0.01; s += 1) { const [a, b, c, d] = [front(s, 0.3), front(s + 1, 0.3), front(s + 1, -DEEP), front(s, -DEEP)]; quadUV('soffit', [[a[0], G, a[1]], [b[0], G, b[1]], [c[0], G, c[1]], [d[0], G, d[1]]], [0, -1, 0]); }
  for (const s of [-7.2, 0, 7.2]) {
    const [u, v] = front(s, -0.95); add('column', new THREE.CylinderGeometry(0.48, 0.48, G, 24).translate(u, G / 2, v)); add('stone', new THREE.CylinderGeometry(0.56, 0.56, 0.1, 24).translate(u, 0.05, v));
    physics.addCircle(...world(u, v), 0.5, G);
  }
  for (const s of [-3.4, 3.4]) { const [u, v] = front(s, -DEEP + 0.5); add('frame', new THREE.CylinderGeometry(1.5, 1.5, 0.35, 24).translate(u, 2.95, v)); add('glass', new THREE.CylinderGeometry(1.42, 1.42, 2.8, 24, 1, true).translate(u, 1.4, v)); }
  // back walls and roof
  box('panel', 0, W - 0.3, 0, H, 0, 0.3); box('panel', 0, 0.3, 0, H, 0, D);
  const roof = new THREE.Shape(); for (let s = SOUTH; s <= EAST + 0.01; s += 0.5) { const [u, v] = front(Math.min(s, EAST), -0.1); s === SOUTH ? roof.moveTo(u, -v) : roof.lineTo(u, -v); } roof.lineTo(0, 0); roof.closePath();
  add('roof', new THREE.ShapeGeometry(roof).rotateX(-Math.PI / 2).translate(0, H - 0.7, 0));
  skin('inner', SOUTH, EAST, H - 0.7, H, -0.3);

  // ---- on the roof: white block behind, glass tent, sheds, air conditioners
  box('tower', 1, 25, H - 0.7, H + 4.6, 1, 17); box('tower', 25, 45, H - 0.7, H + 6.4, 1, 21); box('trim', 0.8, 45.2, H + 4.6, H + 4.8, 0.8, 17.2);
  const oct = (r0, r1, h) => new THREE.CylinderGeometry(r1, r0, h, 8, 1, true).rotateY(Math.PI / 8).toNonIndexed(), T = [35.6, 37.7];
  add('tent', oct(11, 0.9, 5.4).translate(T[0], H + 1.9, T[1])); add('teal', oct(11.3, 11.3, 0.9).translate(T[0], H - 0.45, T[1])); add('tower', new THREE.CylinderGeometry(0.95, 0.95, 0.6, 8).translate(T[0], H + 4.9, T[1]));
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 + Math.PI / 8; const g = new THREE.BoxGeometry(0.14, 0.14, 11.6).rotateX(Math.atan2(5.4, 10.1)).translate(0, H + 1.98, 5.95).rotateY(a); add('white', g.translate(T[0], 0, T[1])); }
  add('teal', new THREE.ConeGeometry(6, 1.8, 4).rotateY(Math.PI / 4).translate(57, H + 2.6, 58)); box('glass', 53.2, 60.8, H - 0.7, H + 1.8, 54.2, 61.8);
  for (let i = 0; i < 9; i++) { const u = 30 + hash2(i, 3) * 30, v = 52 + hash2(i, 4) * 12; if (Math.abs(u - 57) > 6) box('trim', u, u + 1.6, H - 0.7, H + 0.7, v, v + 1.2); }

  // ---- towers: white piers, tall strips of glass, a teal gate in the middle of every side
  const tower = (u0, v0, w, d) => {
    const y0 = H - 0.7, y1 = 33.6, u1 = u0 + w, v1 = v0 + d;
    box('tower', u0, u1, y0, y1, v0, v1);
    for (const [len, put] of [[w, (k, a, b, lo, hi, o) => { box(k, u0 + a, u0 + b, lo, hi, v1, v1 + o); box(k, u0 + a, u0 + b, lo, hi, v0 - o, v0); }], [d, (k, a, b, lo, hi, o) => { box(k, u1, u1 + o, lo, hi, v0 + a, v0 + b); box(k, u0 - o, u0, lo, hi, v0 + a, v0 + b); }]]) {
      const m = len / 2;
      put('strip', m - 2.6, m + 2.6, y0 + 1.6, y1 - 4.2, 0.08); put('teal', m - 3.2, m + 3.2, y1 - 4.2, y1 + 1.5, 0.75);
      put('strip', m - 2, m + 2, y1 - 3.4, y1 - 2.2, 0.8);
      for (const q of [-1, 1]) for (const o of [4.6, 7.4]) if (o + 1 < m - 0.8) { put('strip', m + q * o - 0.75, m + q * o + 0.75, y0 + 1.6, y1 - 2.8, 0.06); put('tower', m + q * (o + 1.35) - 0.3, m + q * (o + 1.35) + 0.3, y0, y1, 0.34); }
    }
    box('tower', u0 - 0.7, u1 + 0.7, y1, y1 + 1.1, v0 - 0.7, v1 + 0.7); box('strip', u0 + 1.2, u1 - 1.2, y1 + 1.1, y1 + 3.6, v0 + 1.2, v1 - 1.2); box('tower', u0 - 0.2, u1 + 0.2, y1 + 3.6, y1 + 4.1, v0 - 0.2, v1 + 0.2);
    const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w - 0.6, 4.2, d - 0.6).translate((u0 + u1) / 2, y1 + 6.2, (v0 + v1) / 2).toNonIndexed(); g.computeVertexNormals(); add('red', g);
    box('tower', (u0 + u1) / 2 - 2, (u0 + u1) / 2 + 2, y1 + 5, y1 + 8.4, (v0 + v1) / 2 - 3, (v0 + v1) / 2 + 1);
  };
  tower(46, 1.2, 22.4, 25); tower(1.2, 45, 23.4, 23.8);

  // ---- the square: granite slabs round the building up to the bed
  const sq = new THREE.ShapeGeometry(new THREE.Shape(PLAZA.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), plaza = new THREE.Mesh(sq, new THREE.MeshStandardMaterial({ map: canvas(512, 512, (g) => {
    g.fillStyle = '#8f8d89'; g.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) { const v = 118 + hash2(r, c) * 44; g.fillStyle = `rgb(${v},${v - 1},${v - 4})`; g.fillRect(c * 128 + (r % 2) * 64 + 1, r * 64 + 1, 125, 61); if (r % 2 && c === 3) g.fillRect(1, r * 64 + 1, 62, 61); }
    noise(g, 512, 512, 900, 0.05);
  }, [4.8, 4.8]), roughness: 0.82 }));
  plaza.position.y = SIDEWALK_Y + 0.014; plaza.receiveShadow = true; plaza.name = 'VefaSquare'; up.root.add(plaza);
  // kerb of the bed, benches and urns along it
  const sit = [], inv = root.matrixWorld.clone().invert(), local = (g) => g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, SIDEWALK_Y, 0).premultiply(inv));
  for (let z = 2064; z < 2142; z += 4) { const x0 = axis(z) - 18.5, x1 = axis(z + 4) - 18.5; add('stone', local(new THREE.BoxGeometry(0.2, 0.36, Math.hypot(4, x1 - x0) + 0.02).rotateY(Math.atan2(x1 - x0, 4)).translate((x0 + x1) / 2, 0.18, z + 2))); }
  for (let z = 2074; z < 2140; z += 13) { const x = axis(z) - 19.5; for (const [k, w, h, y, o] of [['bench', 0.5, 0.07, 0.46, 0], ['bench', 0.06, 0.4, 0.75, 0.24]]) add(k, local(new THREE.BoxGeometry(w, h, 1.9).translate(x + o, y, z))); for (const q of [-0.8, 0.8]) add('steel', local(new THREE.BoxGeometry(0.45, 0.44, 0.06).translate(x, 0.22, z + q))); add('steel', local(new THREE.CylinderGeometry(0.2, 0.17, 0.7, 12).translate(x, 0.35, z + 1.8))); physics.addBox(x, z, 0.6, 2, 0, 0.9); }

  // ---- letters over the panels
  const word = new THREE.MeshStandardMaterial({ map: canvas(1024, 256, (g) => { g.fillStyle = '#26272a'; g.font = 'bold 210px "DejaVu Sans", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ВЕФА', 512, 136, 980); }), transparent: true, roughness: 0.5 });
  for (const s of [-18.9, 18.9]) { const [u, v, nu, nv] = front(s, 0.1), m = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 1.9).rotateY(Math.atan2(nu, nv)).translate(u, 12.9, v), word); m.name = 'VefaSign'; root.add(m); }

  // ---- materials
  const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o }), win = (c, pw, ph, base) => canvas(256, 256, (g) => { g.fillStyle = base; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = `rgba(255,255,255,${hash2(i + 3, j) * 0.13})`; g.fillRect(i * 64, j * 64, 64, 64); } g.fillStyle = c; for (let i = 0; i < 4; i++) { g.fillRect(i * 64, 0, 5, 256); g.fillRect(0, i * 64, 256, 5); } }, [pw * 4, ph * 4]);
  const lit = (m, k, warm) => { m.emissive = new THREE.Color(warm); m.emissiveMap = m.map; m.customProgramCacheKey = () => `vefa-lit-${k}`; m.onBeforeCompile = (s) => { s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= ${k.toFixed(2)} * uNight;`); }; return m; };
  const snow = (m) => { m.customProgramCacheKey = () => 'vefa-snow'; m.onBeforeCompile = (s) => { s.uniforms.uSnow = shared.uSnow; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTop;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTop = normal.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow; varying float vTop;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.87, 0.89), uSnow * smoothstep(0.35, 0.7, vTop) * 0.9);'); }; return m; };
  snow(plaza.material);
  const mats = {
    panel: M({ map: panels('#8b8984', 1.9, 1.25), roughness: 0.55, metalness: 0.15 }), louvre: M({ color: 0x5f4f45 }), louvreBack: M({ color: 0x241e1b }), dark: M({ color: 0x17181b, roughness: 0.35 }), white: snow(M({ color: 0xeceae5, roughness: 0.45 })),
    trim: snow(M({ color: 0x9b9a96 })), inner: M({ color: 0x9b9a96, side: THREE.BackSide }), stone: M({ map: panels('#77736d', 1.2, 0.6) }), steel: M({ color: 0xb9bcc0, metalness: 0.7, roughness: 0.35 }), column: M({ color: 0xc4c7ca, metalness: 0.75, roughness: 0.32 }),
    frame: M({ color: 0x1d1e20, roughness: 0.4 }), soffit: M({ color: 0x4a3a30 }), roof: snow(M({ color: 0xb5ab9c, roughness: 0.95 })), tower: snow(M({ map: panels('#e9e8e4', 1.5, 3.3), roughness: 0.5 })), teal: snow(M({ color: 0x1c5a62, roughness: 0.45 })), red: snow(M({ color: 0x7c2620, roughness: 0.6 })), bench: M({ color: 0x6d4a30 }),
    glass: lit(M({ map: win('#22252a', 1.3, 2.6, '#3a4650'), roughness: 0.12, metalness: 0.2, envMapIntensity: 1.3 }), 2.2, 0xffd9a8), strip: lit(M({ map: win('#dfe4e6', 1.3, 1.65, '#2f6470'), roughness: 0.1, metalness: 0.25, envMapIntensity: 1.4 }), 1.3, 0xffe2b8),
    tent: M({ map: win('#e4ecee', 1.4, 0.4, '#6fa9bd'), roughness: 0.12, metalness: 0.2, side: THREE.DoubleSide }),
  };
  const poster = canvas(256, 256, (g) => { const q = g.createLinearGradient(0, 0, 256, 256); q.addColorStop(0, '#0d2fd0'); q.addColorStop(0.5, '#4f7dff'); q.addColorStop(1, '#1b1a8c'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(235,240,255,0.75)'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(128, 128, 16 + i * 12, i, i + 4.4); g.stroke(); } });
  mats.poster = M({ map: poster, emissive: 0xffffff, emissiveMap: poster, emissiveIntensity: 0.35 });
  const led = lifted(createLedScreenMaterial(shared)); led.fragmentShader = led.fragmentShader.replace('vec2(300.0, 376.0)', 'vec2(640.0, 144.0)').replace('vec3 ad(float i, vec2 p) {', 'vec3 ad(float i, vec2 p) { p.x *= 4.0; i = mod(i + floor(p.x), 4.0); p.x = fract(p.x);'); mats.screen = led;
  for (const [k, list] of Object.entries(bins)) {
    const m = new THREE.Mesh(mergeGeometries(list), mats[k]); m.name = `Vefa_${k}`; if (!['screen', 'poster', 'inner'].includes(k)) mats[k].side = THREE.DoubleSide;
    m.castShadow = ['panel', 'tower', 'red', 'white', 'column', 'tent', 'roof'].includes(k); m.receiveShadow = true; root.add(m);
  }

  const ring = [[0, 0], [0, D]]; for (let s = SOUTH; s <= EAST + 0.01; s += 1) { const inDoor = Math.abs(s) < DOOR; if (Math.abs(s) < ARC / 2 + 4 || s === SOUTH || s + 1 > EAST) { const [u, v] = front(s, inDoor ? -DEEP : 0); ring.push([u, v]); } } ring.push([W, 0]);
  physics.addBuildingPoly(ring.map(([u, v]) => world(u, v)), 0, SIDEWALK_Y + H);
}
