import * as THREE from 'three';
import { SIDEWALK_Y, hash2 } from './config.js';
import { MeshBuf } from './meshBuf.js';

// The lone 13-storey block east of the "Азия" shop (reference photo): sand-coloured brick, a rust-brown strip between two
// columns of white glazed loggias on the wide side, white parapets. Outline from OSM, everything above it from the photo.
export const ASIA_TOWER = 620954804;
const FLOORS = 13, FH = 3.08, BASE = 1.6;

function brick() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d');
  g.fillStyle = '#b9b0a0'; g.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 32; r++) for (let c = -1; c < 8; c++) { const v = 200 + Math.floor(hash2(r * 3.1, c * 7.7) * 55); g.fillStyle = `rgb(${v},${v - 3},${v - 8})`; g.fillRect(c * 64 + (r % 2) * 32 + 2, r * 16 + 2, 60, 12); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function buildAsiaTower(up, b) {
  const root = new THREE.Group(); root.name = 'AsiaTower'; up.root.add(root);
  const top = SIDEWALK_Y + BASE + FLOORS * FH, map = brick(), night = up.b.shared.uNight;
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, map, roughness: 0.92 }), sand = new MeshBuf(), rust = new MeshBuf(), pale = new MeshBuf();
  const wins = [], logs = [], acs = [], q = b.outer; let area = 0;
  q.forEach((p, i) => { const r = q[(i + 1) % q.length]; area += p[0] * r[1] - r[0] * p[1]; });
  const wall = (buf, a, c, y0, y1, n, k = 1.92) => { const L = Math.hypot(c[0] - a[0], c[1] - a[1]); buf.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], n, [(c[0] - a[0]) / L, 0, (c[1] - a[1]) / L], [0, y0 / k], [L / k, y0 / k], [L / k, y1 / k], [0, y1 / k]); };
  q.forEach((p0, i) => {
    let a = p0, c = q[(i + 1) % q.length]; const L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.3) return;
    // outward normal, a -> c runs to the viewer's right
    let n = [(c[1] - a[1]) / L, 0, -(c[0] - a[0]) / L]; if (area < 0) n = [-n[0], 0, -n[2]]; else [a, c] = [a, c];
    const dx = (c[0] - a[0]) / L, dz = (c[1] - a[1]) / L, at = (t) => [a[0] + dx * t, a[1] + dz * t], yaw = Math.atan2(n[0], n[2]), wide = L > 11;
    if (wide) { const s = 3.9; wall(sand, at(0), at(s), 0, top, n); wall(rust, at(s), at(L - s), 0, top, n); wall(sand, at(L - s), at(L), 0, top, n); } else wall(sand, a, c, 0, top, n);
    for (const [y0, y1] of [[top, top + 1.1], [0, BASE]]) { const o = 0.06, e = (p) => [p[0] + n[0] * o, p[1] + n[2] * o]; wall(pale, e(a), e(c), y0, y1, n, 40); }
    for (let f = 0; f < FLOORS; f++) {
      const y = SIDEWALK_Y + BASE + f * FH + 0.95, put = (l, t, w, h) => { const [x, z] = at(t); l.push([x + n[0] * 0.02, y + h / 2, z + n[2] * 0.02, yaw, w, h, hash2(x * 3.3 + f, z * 1.7 - f)]); };
      if (wide) { put(logs, 1.95, 3.1, 1.65); put(logs, L - 1.95, 3.1, 1.65); const m = L - 7.8, k = Math.max(1, Math.round(m / 2.6)); for (let j = 0; j < k; j++) put(wins, 3.9 + (j + 0.5) * m / k, 1.25, 1.5); } else if (L > 2.4) { const k = Math.max(1, Math.floor(L / 3)); for (let j = 0; j < k; j++) put(wins, (j + 0.5) * L / k, L > 5 && j === 0 ? 1.8 : 1.25, 1.5); }
      const h = hash2(i * 5.1 + f * 2.3, f * 1.9); if (h > 0.55 && L > 4) { const [x, z] = at(L * (0.5 + (h - 0.75) * 0.5)); acs.push([x + n[0] * 0.2, y - 0.35, z + n[2] * 0.2, yaw, 1, 1, h]); }
    }
  });
  const dbl = (m) => { m.side = THREE.DoubleSide; return m; };
  for (const [buf, m] of [[sand, dbl(mat(0xc6bba4))], [rust, dbl(mat(0xa67c58))], [pale, dbl(new THREE.MeshStandardMaterial({ color: 0xc9c5bb, roughness: 0.9 }))]]) { const g = new THREE.Mesh(buf.toGeometry(), m); g.castShadow = g.receiveShadow = true; root.add(g); }
  const sh = new THREE.Shape(q.map((p) => new THREE.Vector2(p[0], -p[1]))), roof = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b6862, roughness: 0.95, side: THREE.DoubleSide }));
  roof.position.y = top + 0.3; roof.castShadow = true; root.add(roof);
  const cx = q.reduce((s, p) => s + p[0], 0) / q.length, cz = q.reduce((s, p) => s + p[1], 0) / q.length, box = (w, h, d, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; root.add(m); };
  box(11, 3.4, 9, cx, top + 2.0, cz, 0xd3cdbf); box(4, 5.2, 5, cx + 1, top + 2.9, cz + 1, 0xd9d5cb); box(2.6, 1.6, 2.6, cx + 5, top + 4.4, cz - 1, 0x4a4540);
  // window = white frame + bars in front of dark glass; one instanced mesh per part
  const inst = (geo, m, list, fz, sx = 1, sy = 1) => { const I = new THREE.InstancedMesh(geo, m, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); list.forEach(([x, y, z, yaw, w, h], i) => I.setMatrixAt(i, M.compose(new THREE.Vector3(x + Math.sin(yaw) * fz, y, z + Math.cos(yaw) * fz), Q.setFromAxisAngle(Y, yaw), new THREE.Vector3(w * sx, h * sy, 1)))); I.castShadow = false; I.receiveShadow = true; root.add(I); return I; };
  const frame = (bars) => { const g = []; const add = (w, h, x, y) => g.push(new THREE.BoxGeometry(w, h, 0.10).translate(x, y, 0)); add(1.06, 0.05, 0, 0.5); add(1.06, 0.07, 0, -0.5); add(0.05, 1, -0.5, 0); add(0.05, 1, 0.5, 0); for (let i = 1; i < bars; i++) add(0.03, 1, i / bars - 0.5, 0); add(1, 0.03, 0, 0.2);
    const pos = [], nor = [], idx = []; for (const p of g) { const o = pos.length / 3; pos.push(...p.attributes.position.array); nor.push(...p.attributes.normal.array); idx.push(...[...p.index.array].map((v) => v + o)); } const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); r.setIndex(idx); return r; };
  const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.3, emissive: 0xffc27a, emissiveIntensity: 0 }), white = new THREE.MeshStandardMaterial({ color: 0xe9e7e0, roughness: 0.6 }), c = new THREE.Color();
  // a third of the flats are at home in the evening
  glass.onBeforeCompile = (s) => { s.uniforms.uNight = night; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vec3(1.0, 0.62, 0.30) * uNight * step(0.17, vColor.r) * 0.9;'); };
  for (const [list, bars] of [[wins, 2], [logs, 5]]) { const g = inst(new THREE.PlaneGeometry(1, 1), glass, list, 0.03); list.forEach((w, i) => g.setColorAt(i, w[6] > 0.66 ? c.setRGB(0.18, 0.17, 0.15) : c.setRGB(0.035 + w[6] * 0.05, 0.045 + w[6] * 0.05, 0.06 + w[6] * 0.05))); inst(frame(bars), white, list, 0.05); }
  inst(new THREE.BoxGeometry(1.02, 0.62, 0.16).translate(0, -0.82, 0), white, logs, 0.06);     // loggia parapets
  inst(new THREE.BoxGeometry(0.82, 0.56, 0.32), white, acs, 0);
  const xs = q.map((p) => p[0]), zs = q.map((p) => p[1]); up.b.physics.addBox((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 0, top);
}
