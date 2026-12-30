import * as THREE from 'three';

// Kyrgyz number plates of the 2016 series, 520 x 112 mm: a window with the region, the flag and KG, a bar, three tall digits and
// three lower letters. The signs are drawn as strokes, so that no font has to load and a phone shows the same plate.
const S = {
  0: 'M1.4 5Q1.4 1.4 5 1.4Q8.6 1.4 8.6 5V15Q8.6 18.6 5 18.6Q1.4 18.6 1.4 15Z', 1: 'M2.4 5.2L6 1.8V18.6M2.6 18.6H9.2',
  2: 'M1.6 5.6Q1.6 1.4 5.1 1.4Q8.6 1.4 8.6 5.2Q8.6 7.4 7.2 9.6L1.8 18.6H8.9', 3: 'M1.5 1.4H8.1L4.9 7.8Q8.6 8.2 8.6 12V14.6Q8.6 18.6 5 18.6Q1.4 18.6 1.4 14.8',
  4: 'M5.4 1.4L1.5 13.8H9.2M6.9 9V18.6', 5: 'M8.2 1.4H2.3L1.9 8.8Q3 7.4 5 7.4Q8.6 7.4 8.6 11.4V14.6Q8.6 18.6 5 18.6Q1.6 18.6 1.4 15.2',
  6: 'M6.8 1.4L2.2 9.6Q1.4 11.2 1.4 13V14.8Q1.4 18.6 5 18.6Q8.6 18.6 8.6 14.8V13Q8.6 9.4 5 9.4Q3 9.4 1.9 10.8', 7: 'M1.3 1.4H8.5L4 18.6',
  8: 'M5 1.4Q8.2 1.4 8.2 4.6V6.2Q8.2 9.4 5 9.4Q1.8 9.4 1.8 6.2V4.6Q1.8 1.4 5 1.4ZM5 9.4Q8.6 9.4 8.6 13V15Q8.6 18.6 5 18.6Q1.4 18.6 1.4 15V13Q1.4 9.4 5 9.4Z',
  9: 'M3.2 18.6L7.8 10.4Q8.6 8.8 8.6 7V5.2Q8.6 1.4 5 1.4Q1.4 1.4 1.4 5.2V7Q1.4 10.6 5 10.6Q7 10.6 8.1 9.2',
  A: 'M1 18.6L5 1.6L9 18.6M2.4 13.4H7.6', B: 'M1.6 1.4H5Q8.2 1.4 8.2 4.8V6Q8.2 9.4 5 9.4H1.6M5 9.4Q8.6 9.4 8.6 13V15Q8.6 18.6 5 18.6H1.6M1.6 0V20',
  C: 'M8.6 6.4V5Q8.6 1.4 5 1.4Q1.4 1.4 1.4 5V15Q1.4 18.6 5 18.6Q8.6 18.6 8.6 15V13.6', D: 'M1.6 1.4H4.8Q8.6 1.4 8.6 5.4V14.6Q8.6 18.6 4.8 18.6H1.6Z',
  E: 'M8.4 1.4H1.6V18.6H8.4M1.6 9.8H7.4', G: 'M8.6 6.4V5Q8.6 1.4 5 1.4Q1.4 1.4 1.4 5V15Q1.4 18.6 5 18.6Q8.6 18.6 8.6 15V10.8H5.4',
  H: 'M1.5 0V20M8.5 0V20M1.5 9.8H8.5', K: 'M1.6 0V20M8.7 0L1.8 11.6M4 8L9 20', M: 'M1.4 20V1.4L5 11L8.6 1.4V20', N: 'M1.5 20V1.4L8.5 18.6V0',
  L: 'M1.6 0V18.6H8.8', '.': 'M4 17H6', P: 'M1.6 20V1.4H5Q8.6 1.4 8.6 5.2V7Q8.6 10.8 5 10.8H1.6', R: 'M1.6 20V1.4H5Q8.6 1.4 8.6 5.2V7Q8.6 10.8 5 10.8H1.6M5.2 10.8L9 20',
  S: 'M8.4 5.2Q8.4 1.4 5 1.4Q1.6 1.4 1.6 5Q1.6 8 5 9.6Q8.6 11.2 8.6 14.8Q8.6 18.6 5 18.6Q1.4 18.6 1.4 14.8', T: 'M0.8 1.4H9.2M5 1.4V20', X: 'M1.2 0L8.8 20M8.8 0L1.2 20',
};
const LETTERS = 'ABCDEHKMNPRSTX', INK = '#1d1f21', FACE = '#c3c4bf';   // not paper white: a used plate throws back about half of the light

// most cars in the streets are of the city (01) and of Chuy province (08); a few came from elsewhere
export function plateNumber(i) {
  const h = (n) => { const s = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return s - Math.floor(s); }, r = h(1);
  const region = r < 0.7 ? '01' : r < 0.9 ? '08' : `0${2 + Math.floor(h(2) * 6)}`, q = (n) => LETTERS[Math.floor(h(n) * LETTERS.length)];
  return { region, digits: String(100 + Math.floor(h(3) * 900)), letters: q(4) + q(5) + q(6) };
}

// One cell of the picture is the whole holder, 536 x 132 mm: the plate under a black plastic frame with a lip and a name on it
const OUT = [268, 60, 72], IN = [256, 52];   // half width, up and down from the middle of the plate; the opening of the frame
export function drawPlate(g, x, y, w, h, i) {
  const { region, digits, letters } = plateNumber(i), k = w / (2 * OUT[0]), q = h / (OUT[1] + OUT[2]);
  // text: left edge, top, height, width of a sign, step, thickness; all in millimetres
  const text = (s, X, Y, H, W, step, t, ink = INK) => { const p = new Path2D(); [...s].forEach((c, n) => p.addPath(new Path2D(S[c]), new DOMMatrix([W / 10, 0, 0, H / 20, X + n * step, Y]))); g.strokeStyle = ink; g.lineWidth = t; g.stroke(p); };
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.setTransform(k, 0, 0, q, x + 8 * k, y + 4 * q);   // 0, 0 = the corner of the plate
  g.fillStyle = '#121314'; g.fillRect(-8, -4, 536, 132);
  g.fillStyle = FACE; g.beginPath(); g.roundRect(4, 4, 512, 104, 5); g.fill();
  g.strokeStyle = INK; g.lineWidth = 3.6; g.beginPath(); g.roundRect(9.5, 9.5, 501, 93, 7); g.moveTo(131, 9.5); g.lineTo(131, 102.5); g.stroke();
  g.lineJoin = 'round'; g.lineCap = 'butt';
  text(region, 35, 17, 45, 29, 35, 7.5); text('KG', 72, 71, 26, 17, 21, 4.4);
  text(digits, 176, 18, 76, 45, 54, 11); text(letters, 352, 34, 60, 38, 47, 9);
  g.fillStyle = '#a81a2c'; g.fillRect(20, 71, 44, 26); g.fillStyle = '#d9b23a'; g.beginPath(); g.arc(42, 84, 7.2, 0, 7); g.fill();
  g.fillStyle = '#6c6e6d'; for (const X of [19, 501]) { g.beginPath(); g.arc(X, 53, 3.4, 0, 7); g.fill(); }
  text('CARPAL.KG', 205, 112.5, 9, 7, 12, 1.7, '#85888a');
  g.restore();
}

// The holder as a body: sides that go into the bumper, a bevel, a rim and the plate sunk in it. Metres, the middle of the plate at 0
function holder() {
  const loop = (l, r, b, t, c, z) => { const o = []; for (const [cx, cy, a] of [[r - c, t - c, 0], [l + c, t - c, 1], [l + c, b + c, 2], [r - c, b + c, 3]]) for (let k = 0; k < 4; k++) { const u = (a + k / 3) * Math.PI / 2; o.push([cx + c * Math.cos(u), cy + c * Math.sin(u), z]); } return o; };
  const [W, U, D] = OUT, [w, h] = IN, L = [loop(-W, W, -D, U, 9, -55), loop(-W, W, -D, U, 9, 8), loop(-W + 3, W - 3, -D + 3, U - 3, 7, 11), loop(-w - 1.5, w + 1.5, -h - 1.5, h + 1.5, 4, 11), loop(-w, w, -h, h, 3, 5)], pos = [], uv = [];
  const put = (p, dark) => { pos.push(p[0] / 1000, p[1] / 1000, p[2] / 1000); uv.push(...(dark ? [0.004, 0.5] : [(p[0] + W) / (2 * W), (p[1] + D) / (U + D)])); };
  for (let k = 0; k < 4; k++) { const a = L[k], b = L[k + 1], n = a.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (const p of [a[i], a[j], b[j], a[i], b[j], b[i]]) put(p, k !== 2); } }
  const f = L[4]; for (let i = 1; i + 1 < f.length; i++) for (const p of [f[0], f[i], f[i + 1]]) put(p, false);
  return { pos, uv };
}

// Where the body is behind the plate: the outermost surface on a grid of points, from it the tilt and how far out the holder has to be
function seat(geos, s, y) {
  const P = []; for (let dy = -0.072; dy < 0.061; dy += 0.011) for (const x of [-0.262, -0.17, -0.085, 0, 0.085, 0.17, 0.262]) P.push([x, y + dy, -1e9]);
  for (const g of geos) {
    const a = g.attributes.position, ix = g.index, n = ix ? ix.count : a.count, at = (k) => { const i = ix ? ix.getX(k) : k; return [a.getX(i), a.getY(i), a.getZ(i) * s]; };
    for (let k = 0; k < n; k += 3) {
      const A = at(k), B = at(k + 1), C = at(k + 2); if (A[2] < 0.8 || Math.max(A[1], B[1], C[1]) < y - 0.073 || Math.min(A[1], B[1], C[1]) > y + 0.062 || Math.max(A[0], B[0], C[0]) < -0.262 || Math.min(A[0], B[0], C[0]) > 0.262) continue;
      const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(d) < 1e-10) continue;
      for (const p of P) { const u = ((B[1] - C[1]) * (p[0] - C[0]) + (C[0] - B[0]) * (p[1] - C[1])) / d, v = ((C[1] - A[1]) * (p[0] - C[0]) + (A[0] - C[0]) * (p[1] - C[1])) / d; if (u >= 0 && v >= 0 && u + v <= 1) p[2] = Math.max(p[2], u * A[2] + v * B[2] + (1 - u - v) * C[2]); }
    }
  }
  const top = Math.max(...P.map((p) => p[2])); if (top < 0) return null;
  const near = P.filter((p) => p[2] > top - 0.07), my = near.reduce((q, p) => q + p[1], 0) / near.length, mz = near.reduce((q, p) => q + p[2], 0) / near.length;   // not the holes of the grille
  const v = near.reduce((q, p) => q + (p[1] - my) ** 2, 0), k = v > 1e-5 ? Math.max(-0.4, Math.min(0.4, near.reduce((q, p) => q + (p[1] - my) * (p[2] - mz), 0) / v)) : 0;
  return { k, z: Math.max(...near.map((p) => p[2] - k * (p[1] - y))) };
}

// Both plates of a car. geos: its body; ends: [[1, height of the front one, z], [-1, height of the rear one, z]]; cell(u, v) -> uv in the picture
export function plateParts(geos, ends, cell = (u, v) => [u, v]) {
  const H = holder(), pos = [], nor = [], uv = [];
  for (const [s, y0, z0] of ends) {
    const y = y0 + 0.006, q = seat(geos, s, y) || { k: 0, z: z0 }, l = Math.hypot(1, q.k), t = [1 / l, (s * q.k) / l], n = [-q.k / l, s / l], P = [];   // t: up along the body, n: out of it, both [y, z]
    for (let i = 0; i < H.pos.length; i += 3) { const [a, b, c] = H.pos.slice(i, i + 3); P.push([a * s, y + b * t[0] + c * n[0], s * q.z + b * t[1] + c * n[1]]); }
    for (let i = 0; i < P.length; i += 3) {
      const [A, B, C] = P.slice(i, i + 3), e = [0, 1, 2].map((k) => B[k] - A[k]), f = [0, 1, 2].map((k) => C[k] - A[k]), m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], r = Math.hypot(...m) || 1;
      for (const p of [A, B, C]) { pos.push(...p); nor.push(m[0] / r, m[1] / r, m[2] / r); }
    }
    for (let i = 0; i < H.uv.length; i += 2) uv.push(...cell(H.uv[i], H.uv[i + 1]));
  }
  const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  return g;
}
