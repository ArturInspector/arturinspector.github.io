import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { box, cyl, bar, merge } from './shapes.js';

// Asman park south of Tokombaev street, by the satellite image: round amphitheatre, chain swing, carousel, small coaster,
// drop tower, soft playground, tents, entrance arch. The observation wheel is in magistral.js, buildings, paths and trees
// come from the map (scripts/build_uptown.py). Heights and colours that a satellite cannot show are guesses.
const T2 = Math.PI * 2;
const dome = (r, x, y, z, k = 1) => new THREE.SphereGeometry(r, 18, 8, 0, T2, 0, Math.PI / 2).scale(1, k, 1).translate(x, y, z);
const ring = (r, tube, x, y, z, n = 40) => new THREE.TorusGeometry(r, tube, 6, n).rotateX(Math.PI / 2).translate(x, y, z);

export function buildAsman({ root, b, fields }, painted) {
  const ph = b.physics, P = [], G = new THREE.Group(), Y = SIDEWALK_Y, moving = [];
  G.name = 'Asman'; root.add(G);
  const add = (geo, name, x = 0, y = Y, z = 0) => { const m = new THREE.Mesh(geo, painted); m.name = name; m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.add(m); return m; };

  // amphitheatre: grey paving ring, round arena, five rows of seats on the west half
  {
    const x = 1242, z = 6416;
    P.push([cyl(19, 19, 0.1, x, 0, z, 48), 0x74787c], [cyl(13.6, 13.6, 0.08, x, 0.08, z, 48), 0xa9a69c]);
    for (let r = 0; r < 5; r++) for (let i = 0; i < 16; i++) {
      const a = Math.PI * (0.55 + (i + 0.5) / 16), R = 7.4 + r * 1.25, h = 0.45 * (r + 1);
      P.push([box(1.25, h, (Math.PI * (R + 0.6)) / 16 + 0.05, 0, h / 2).rotateY(-a).translate(x + Math.cos(a) * R, 0.1, z + Math.sin(a) * R), r % 2 ? 0xc9c5b9 : 0xbab6aa]);
    }
    for (let i = 0; i < 8; i++) { const a = Math.PI * (0.55 + (i + 0.5) / 8); ph.addBox(x + Math.cos(a) * 9.9, z + Math.sin(a) * 9.9, 6.2, 4.2, -a, 2.3); }
    P.push([box(7, 0.6, 5, 0, 0.3).rotateY(0.7).translate(x + 6.5, 0.1, z - 3), 0x6d5038]);
  }
  // soft playground, tents and the round plinth beside it
  {
    const s = new THREE.Shape(); s.absellipse(0, 0, 13.5, 7.4, 0, T2);
    P.push([new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 14 }).rotateX(-Math.PI / 2).rotateY(-0.35).translate(1161.5, 0, 6361), 0x7a5a9c]);
    for (const [u, v, r, c] of [[-7, -2, 1.7, 0xe0a030], [-1, 1, 2.2, 0x4f9fd0], [5, 3, 1.6, 0xd9534a], [8, 0, 1.1, 0x5cb070]]) { P.push([dome(r, 1161.5 + u, 0.1, 6361 + v, 0.8), c]); ph.addCircle(1161.5 + u, 6361 + v, r, r); }
    P.push([cyl(5.7, 5.7, 0.35, 1165, 0, 6346, 28), 0x8c7c68]);
    for (const [x, z] of [[1184, 6367], [1188.5, 6368], [1186, 6372]]) { P.push([dome(2.4, x, 1.6, z, 0.75), 0x8fc4b0]); for (let i = 0; i < 6; i++) P.push([cyl(0.06, 0.06, 1.7, x + Math.cos(i * T2 / 6) * 2.3, 0, z + Math.sin(i * T2 / 6) * 2.3, 5), 0xf0f0ee]); }
  }
  // glass dome, pink dome and small pavilions
  P.push([dome(3.7, 1278, 0, 6411), 0x54707e], [cyl(3.9, 3.9, 0.4, 1278, 0, 6411, 20), 0xd5d2c8], [dome(3.7, 1303, 0.6, 6384, 0.85), 0xe6c4b8], [cyl(3.8, 3.8, 0.7, 1303, 0, 6384, 20), 0xf0ece2]);
  ph.addCircle(1278, 6411, 3.8, 4); ph.addCircle(1303, 6384, 3.8, 4);
  const pavilion = (x, z, w, l, yaw, roof, h = 3) => {
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const px = u * (w / 2 - 0.3), pz = v * (l / 2 - 0.3), c = Math.cos(yaw), s = Math.sin(yaw), X = x + px * c + pz * s, Z = z - px * s + pz * c; P.push([box(0.2, h, 0.2, X, h / 2, Z), 0xeeece6]); ph.addCircle(X, Z, 0.15, h); }
    P.push([box(w, 0.3, l, 0, h + 0.15).rotateY(yaw).translate(x, 0, z), roof]);
  };
  pavilion(1371, 6413, 8, 8, 0.7, 0x4b5058); pavilion(1296, 6403, 9, 7, 0.6, 0x70402c); pavilion(1395, 6346, 6, 5, 0.7, 0xd98a80); pavilion(1336, 6376.4, 10, 3.4, 0.6, 0x6a5a9e);

  // small coaster: a closed track with two humps round its station, posts under it and a train that runs
  {
    const pt = (t) => { const a = t * T2, R = 1 + 0.12 * Math.cos(2 * a), u = Math.cos(a) * 13 * R, v = Math.sin(a) * 8.6 * R, c = 0.77, s = -0.64; return [1332.7 + u * c - v * s, 2.1 + 1.5 * Math.sin(2 * a + 0.8), 6370 + u * s + v * c]; };
    const N = 56;
    for (let i = 0; i < N; i++) {
      const p = pt(i / N), q = pt((i + 1) / N), L = Math.hypot(q[0] - p[0], q[2] - p[2]), nx = -(q[2] - p[2]) / L * 0.45, nz = (q[0] - p[0]) / L * 0.45;
      for (const s of [-1, 1]) P.push([bar([p[0] + nx * s, p[1], p[2] + nz * s], [q[0] + nx * s, q[1], q[2] + nz * s], 0.11), 0xa8567c]);
      P.push([bar([p[0] - nx, p[1], p[2] - nz], [p[0] + nx, p[1], p[2] + nz], 0.08), 0xa8567c]);
      if (i % 4 === 0) { P.push([bar([p[0], 0, p[2]], [p[0], p[1], p[2]], 0.13), 0xd8d4d0]); ph.addCircle(p[0], p[2], 0.12, 2); }
    }
    const car = merge([[box(0.9, 0.55, 1.5, 0, 0.45), 0xe0b030], [box(0.8, 0.5, 0.2, 0, 0.9, -0.5), 0x7a2d50], [box(0.95, 0.2, 1.55, 0, 0.12), 0x3a3a40]]);
    const cars = [0, 1, 2, 3].map(() => add(car, 'AsmanTrain'));
    moving.push((t) => cars.forEach((m, i) => { const k = (t / 16 - i * 0.028) % 1, p = pt(k), q = pt(k + 0.01); m.position.set(p[0], Y + p[1], p[2]); m.rotation.set(-Math.atan2(q[1] - p[1], Math.hypot(q[0] - p[0], q[2] - p[2])), Math.atan2(q[0] - p[0], q[2] - p[2]), 0, 'YXZ'); }));
  }
  // carousel under a cream tent
  {
    const x = 1350, z = 6400.3, R = 5.5, C = [[cyl(R, R, 0.3, 0, 0.1, 0, 28), 0xb98a58], [cyl(0.5, 0.5, 4, 0, 0.3, 0, 12), 0xe9d9ae]];
    for (let i = 0; i < 16; i++) C.push([new THREE.ConeGeometry(R + 0.3, 1.7, 2, 1, true, (i / 16) * T2, T2 / 16).translate(0, 4.9, 0), i % 2 ? 0xeadba8 : 0xc9a860]);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * T2, r = i % 2 ? 4.4 : 3, X = Math.cos(a) * r, Z = Math.sin(a) * r; C.push([cyl(0.04, 0.04, 3.7, X, 0.4, Z, 5), 0xf4e6b0], [box(0.35, 0.5, 1.1, 0, 1.35).rotateY(-a).translate(X, 0, Z), [0xf2efe8, 0x7a4a30, 0x35363c][i % 3]], [box(0.25, 0.6, 0.3, 0, 1.8, 0.55).rotateY(-a).translate(X, 0, Z), [0xf2efe8, 0x7a4a30, 0x35363c][i % 3]]); }
    const m = add(merge(C), 'AsmanCarousel', x, Y, z);
    moving.push((t) => { m.rotation.y = t * 0.35; }); ph.addCircle(x, z, R, 6);
    for (const [cx, cz, r, c] of [[1332.7, 6401, 4.3, 0x3c4248], [1360.8, 6386, 5.2, 0xc7b8a4]]) { P.push([cyl(r, r, 0.35, cx, 0, cz, 24), c], [ring(r - 0.3, 0.06, cx, 1.1, cz, 24), 0xe8e8e6], [cyl(0.35, 0.35, 1.8, cx, 0, cz, 10), 0xd0503c]); for (let i = 0; i < 8; i++) { const a = (i / 8) * T2; P.push([dome(0.75, cx + Math.cos(a) * (r - 1.5), 0.5, cz + Math.sin(a) * (r - 1.5), 0.9), [0xd8403a, 0x2f8fd0, 0xf0b429, 0x3aa35b][i % 4]]); } ph.addCircle(cx, cz, r, 1.5); }
  }
  // chain swing: twenty purple arms, seats fly out
  {
    const x = 1332.7, z = 6437, N = 20, C = [[cyl(1.2, 0.8, 2, 0, 7.4, 0, 14), 0x6b4a96], [dome(1.3, 0, 9.4, 0), 0xe8c860]];
    P.push([cyl(0.7, 0.5, 8, x, 0, z, 12), 0x6b4a96], [cyl(8.2, 8.2, 0.15, x, 0, z, 32), 0xa9a59c]);
    for (let i = 0; i < N; i++) { const a = (i / N) * T2, c = Math.cos(a), s = Math.sin(a); C.push([bar([c, 8.4, s], [c * 6.6, 8.9, s * 6.6], 0.16), i % 2 ? 0x8f6cc0 : 0xe6dff0], [bar([c * 6.6, 8.9, s * 6.6], [c * 8.6, 3.3, s * 8.6], 0.03), 0x888888], [box(0.5, 0.5, 0.5, c * 8.6, 3.1, s * 8.6), [0xd8403a, 0x2f8fd0, 0xf0b429][i % 3]]); }
    const m = add(merge(C), 'AsmanSwing', x, Y, z);
    moving.push((t) => { m.rotation.y = -t * 0.8; }); ph.addCircle(x, z, 1, 8);
  }
  // drop tower: the ring of seats climbs slowly and falls
  {
    const x = 1194, z = 6387, H = 26;
    for (const [u, v] of [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]]) P.push([box(0.18, H, 0.18, x + u, H / 2, z + v), 0x6b4a96]);
    for (let y = 0.6; y < H - 1; y += 1.6) P.push([bar([x - 0.7, y, z - 0.7], [x + 0.7, y + 1.6, z - 0.7], 0.08), 0xd9d2e6], [bar([x - 0.7, y, z + 0.7], [x + 0.7, y + 1.6, z + 0.7], 0.08), 0xd9d2e6], [bar([x - 0.7, y, z - 0.7], [x - 0.7, y + 1.6, z + 0.7], 0.08), 0xd9d2e6], [bar([x + 0.7, y, z - 0.7], [x + 0.7, y + 1.6, z + 0.7], 0.08), 0xd9d2e6]);
    P.push([cyl(6, 6, 0.2, x, 0, z, 28), 0x8b8f94], [cyl(1.6, 1.6, 0.8, x, H, z, 12), 0xe0b030]);
    const C = [[ring(1.9, 0.3, 0, 0.9, 0, 20), 0xe0b030]];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * T2; C.push([box(0.45, 0.9, 0.6).rotateY(-a).translate(Math.cos(a) * 2.35, 0.9, Math.sin(a) * 2.35), i % 2 ? 0xd8403a : 0x2f6fb0]); }
    const m = add(merge(C), 'AsmanDrop', x, Y, z);
    moving.push((t) => { const k = (t % 24) / 24; m.position.y = Y + 0.4 + (H - 3) * (k < 0.6 ? k / 0.6 : k < 0.7 ? 1 : k < 0.8 ? 1 - ((k - 0.7) / 0.1) ** 2 : 0); });
    ph.addCircle(x, z, 2.8, H);
  }
  // white hoop by the central path, entrance arch on the Tokombaev side
  P.push([new THREE.TorusGeometry(5, 0.35, 8, 30, Math.PI).rotateY(0.6).translate(1357, 0, 6372), 0xf2f1ec]);
  {
    const yaw = -0.75, x = 1398, z = 6329, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const u of [-4.2, 4.2]) { P.push([box(1.1, 6, 1.1, 0, 3).rotateY(yaw).translate(x + u * c, 0, z - u * s), 0xf0eee8]); ph.addBox(x + u * c, z - u * s, 1.1, 1.1, yaw, 6); }
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 120;
    const g = cv.getContext('2d'); g.fillStyle = '#4a2f86'; g.fillRect(0, 0, 640, 120); g.fillStyle = '#ffffff'; g.font = '800 84px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('АСМАН ПАРК', 320, 64);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 });
    mat.onBeforeRender = () => { mat.emissiveIntensity = b.shared.uNight.value * 0.9; };
    const m = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.8, 0.6), [painted, painted, painted, painted, mat, mat].map((q) => (q === painted ? new THREE.MeshStandardMaterial({ color: 0x4a2f86 }) : q)));
    m.name = 'AsmanArch'; m.position.set(x, Y + 6.6, z); m.rotation.y = yaw; m.castShadow = true; G.add(m);
  }
  add(merge(P), 'AsmanStatic');
  fields.push({ update: (x, z) => {
    const e = Math.hypot(x - 1290, z - 6400);
    G.visible = e < 900;
    if (e < 350) { const t = performance.now() / 1000; for (const f of moving) f(t); }
  } });
  for (const f of moving) f(0);
}
