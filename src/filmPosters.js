// The eight films of the Ala-Too cinema. Names and lines are those of the model; the pictures are drawn here at start, each about
// its own film: headlights in the fog, tail lights, a lake, a mountain of kurut, a feast, spices, a dish, a tandoor.
import * as THREE from 'three';
import { makeRng } from './config.js';
import { blend, fbm, hash, mix, paintSlowly, step } from './screens.js';

const W = 512, H = 683, A = 584;      // one poster; the picture is A high, below it the strip with the dates
const glow = (c, u, v, x, y, r, k, a = 1) => { const d = Math.hypot(u - x, (v - y) * 1.14) / r, q = a * Math.exp(-d * d); c[0] += k[0] * q; c[1] += k[1] * q; c[2] += k[2] * q; };
const set = (c, r, g, b) => { c[0] = r; c[1] = g; c[2] = b; };
// a ball lit from a side: true where it covers
const ball = (c, u, v, x, y, r, base, lx = -0.5, ly = -0.6, rough = 0) => { let dx = (u - x) / r, dy = (v - y) * 1.14 / r; const d = dx * dx + dy * dy; if (d > 1) return false; const z = Math.sqrt(1 - d), n = rough ? (fbm(u * 26 + x * 9, v * 30, 4) - 0.47) * rough : 0, l = Math.max(0, (dx * lx + dy * ly + z * 0.55) * 1.15 + n), e = step(1, 0.93, d); blend(c, [base[0] * (0.05 + l), base[1] * (0.05 + l), base[2] * (0.06 + l)], e); return true; };

const ART = [
  (u, v, c) => {   // МАРШРУТКА 110: a minibus comes out of the fog
    const f = fbm(u * 3 + 2, v * 5, 5); set(c, 26 + 40 * f, 24 + 34 * f, 20 + 22 * f); blend(c, [150, 118, 44], step(0.9, 0.35, Math.hypot(u - 0.5, (v - 0.60) * 1.2)) * (0.35 + 0.55 * f)); blend(c, [14, 13, 14], step(0.80, 0.86, v)); if (v > 0.83) { glow(c, u, v, 0.5 + Math.sign(u - 0.5) * 0.17, 0.9, 0.12, [190, 150, 70], 0.55 + 0.4 * fbm(u * 60, v * 8, 2)); }
    const bx = Math.abs(u - 0.5), top = 0.40 + bx * bx * 0.35; if (bx < 0.235 && v > top && v < 0.845) { const e = step(0.235, 0.226, bx) * step(top, top + 0.006, v); blend(c, [30, 28, 28], e); if (v > top + 0.055 && v < 0.60 && bx < 0.20 - (0.60 - v) * 0.12) { blend(c, [70 + 60 * (0.6 - v) * 5, 64 + 44 * (0.6 - v) * 5, 48], 0.75); if (v < top + 0.10 && bx < 0.085) set(c, 255, 196, 60); } if (v > 0.70 && v < 0.725 && bx < 0.11) blend(c, [80, 74, 64], 0.8); if (v > 0.79) blend(c, [12, 12, 13], 0.8); }
    for (const s of [-1, 1]) { glow(c, u, v, 0.5 + s * 0.172, 0.685, 0.034, [255, 250, 220], 1.6); glow(c, u, v, 0.5 + s * 0.172, 0.685, 0.15, [210, 170, 90], 0.75); glow(c, u, v, 0.5 + s * 0.172, 0.685, 0.36, [120, 90, 36], 0.6 * (0.5 + f)); }
  },
  (() => { const r = makeRng(12), L = []; for (let k = 0; k < 9; k++) { const z = 1 / (1 + k * 0.62), y = 0.47 + 0.45 * z; for (let j = -5; j <= 5; j++) for (const s of [-1, 1]) { const x = 0.5 + (j * 0.52 + s * 0.17 + r.range(-0.03, 0.03)) * z; if (x > -0.15 && x < 1.15) L.push([x, y + r.range(-0.006, 0.006), 0.006 + 0.046 * z, j < -1 ? [255, 214, 150] : [255, 34, 16]]); } } return (u, v, c) => {   // ПРОБКА НА ЧУЙ: tail lights to the horizon
    set(c, mix(16, 126, step(0, 0.5, v)), mix(10, 34, step(0, 0.5, v)), mix(26, 26, v)); if (v > 0.5) set(c, 26, 9, 10); const b = Math.floor(u * 14), h = 0.50 - 0.20 * hash(b, 3) * Math.abs(u - 0.5) * 2.2; if (v > h && v < 0.52) { set(c, 14, 7, 12); if (hash(Math.floor(u * 90), Math.floor(v * 110)) > 0.80) set(c, 210, 130, 54); }
    for (const [x, y, q, k] of L) { const d = Math.hypot(u - x, (v - y) * 1.14) / q; if (d < 3.2) { const e = d < 1 ? 0.75 : 0.42 * Math.exp(-(d - 1) * 1.5); c[0] += k[0] * e; c[1] += k[1] * e; c[2] += k[2] * e; } } }; })(),
  (u, v, c) => {   // ИССЫК-КУЛЬ: noon over the lake
    set(c, mix(20, 170, v * 1.7), mix(96, 208, v * 1.7), mix(170, 226, v * 1.7)); glow(c, u, v, 0.72, 0.375, 0.075, [255, 240, 190], 1.1); glow(c, u, v, 0.72, 0.375, 0.30, [120, 90, 40], 0.6);
    const r = 0.53 - 0.13 * fbm(u * 4.2, 3, 5); if (v > r && v < 0.565) { const q = fbm(u * 18 + v * 9, v * 34, 4); set(c, 82, 112, 150); if (v < r + 0.055 * q * 2) blend(c, [246, 250, 255], 0.9 * step(0.36, 0.5, q + 0.12)); blend(c, [150, 190, 214], step(0.45, 0.565, v) * 0.6); }
    if (v >= 0.565) { const w = fbm(u * 7 / (v - 0.44), 26 / (v - 0.47), 3), s = Math.exp(-Math.pow((u - 0.72) / (0.05 + (v - 0.56) * 0.6), 2)); set(c, mix(20, 8, v), mix(150, 112, v), mix(176, 150, v)); blend(c, [8, 60, 104], step(0.46, 0.6, w) * 0.7); if (w > 0.50) blend(c, [255, 248, 220], s * 0.95); }
    if (v > 0.90 + 0.02 * Math.sin(u * 7)) { const g = hash(u * 512, v * 583); set(c, 214 + 24 * g, 188 + 22 * g, 140 + 20 * g); }
  },
  (u, v, c) => {   // КУРУТ: a pile of white balls in a hard light
    const f = fbm(u * 2, v * 3, 4); set(c, 22 + 26 * f, 24 + 28 * f, 30 + 34 * f); glow(c, u, v, 0.15, 0.3, 0.5, [70, 78, 96], 0.8); if (v > 0.84) set(c, 12, 12, 14);
    for (const [x, y, r] of [[0.36, 0.66, 0.10], [0.62, 0.65, 0.10], [0.22, 0.79, 0.12], [0.48, 0.80, 0.13], [0.76, 0.79, 0.12], [0.49, 0.53, 0.165]]) ball(c, u, v, x, y, r, [232, 224, 204], -0.75, -0.55, 1.3);
  },
  (() => { const r = makeRng(5), B = Array.from({ length: 70 }, () => [r.next(), r.range(0.0, 0.72), r.range(0.012, 0.05), r.range(0.15, 0.6)]); return (u, v, c) => {   // ТОЙ 500 ГОСТЕЙ: lamps of a banquet hall over an endless table
    set(c, 40, 10, 38); glow(c, u, v, 0.5, 0.40, 0.42, [170, 74, 60], 0.9); for (const [x, y, q, a] of B) { const d = Math.hypot(u - x, (v - y) * 1.14) / q; if (d < 1) { const e = a * (0.55 + 0.45 * step(0.75, 0.96, d)) * step(1, 0.93, d); c[0] += 255 * e; c[1] += 178 * e; c[2] += 82 * e; } }
    const w = (v - 0.55) * 0.95; if (v > 0.55 && Math.abs(u - 0.5) < w) { const z = 1 / (v - 0.50), q = (u - 0.5) / w; set(c, 226, 206, 190); blend(c, [120, 74, 92], step(0.6, 1, Math.abs(q)) * 0.7); const t = z * 1.6 + 2, i = Math.floor(t), d = Math.hypot((q - (hash(i, 1) - 0.5) * 0.9) * 2.4, (t - i - 0.5) * 1.6); if (d < 0.62) set(c, ...[[190, 44, 34], [230, 150, 40], [80, 120, 48], [246, 238, 224]][i % 4 & 3]); if (d < 0.62) blend(c, [40, 12, 20], step(0.1, 0.62, d) * 0.5); if (Math.abs(Math.abs(q) - 0.78) < 0.07 && t - i < 0.5) set(c, 250, 244, 230); } }; })(),
  (u, v, c) => {   // ОШСКИЙ БАЗАР: hills of spices under an awning
    set(c, 30, 34, 26); const s = Math.floor(u * 9 + v * 1.4); if (v < 0.30 + 0.025 * Math.sin(u * 28)) set(c, ...(s % 2 ? [198, 62, 34] : [238, 222, 190])); else glow(c, u, v, 0.62, 0.42, 0.34, [250, 186, 90], 0.8); if (v < 0.33) blend(c, [30, 14, 10], 0.25 + step(0.18, 0, v) * 0.4);
    const K = [[0.20, 0.56, [206, 60, 22]], [0.52, 0.53, [236, 164, 26]], [0.83, 0.57, [122, 62, 26]], [0.02, 0.70, [92, 116, 40]], [0.36, 0.69, [172, 22, 26]], [0.69, 0.70, [226, 118, 26]], [1.0, 0.71, [214, 190, 130]], [0.20, 0.86, [240, 188, 48]], [0.54, 0.86, [84, 48, 34]], [0.87, 0.87, [196, 44, 26]]];
    for (const [x, y, k] of K) { const t = v - y + 0.012 * fbm(u * 22, v * 22, 2), w = t * 1.25; if (t > 0 && Math.abs(u - x) < w && t < 0.24) { const n = hash(u * 512, v * 583) * 0.22 + fbm(u * 40, v * 40, 2) * 0.3, l = 0.55 + 0.55 * (0.5 - (u - x) / (2 * w)) + n - 0.2; set(c, k[0] * l, k[1] * l, k[2] * l); } }
  },
  (u, v, c) => {   // БЕШБАРМАК 2: the dish, from above, lit low
    const g = fbm(u * 4, v * 44, 4); set(c, 34 + 30 * g, 20 + 16 * g, 12 + 8 * g); const x = (u - 0.5) / 0.43, y = (v - 0.64) * 1.14 / 0.27, d = Math.hypot(x, y); if (Math.hypot(x + 0.02, y - 0.12) < 1.05) blend(c, [6, 4, 3], 0.75);
    if (d < 1) { const l = 0.62 - 0.42 * x * 0.8 - 0.2 * y; set(c, 214 * l, 200 * l, 176 * l); if (d > 0.90 && Math.sin(Math.atan2(y, x) * 26) > 0) blend(c, [150, 40, 30], 0.6); if (d < 0.80) { const w = Math.sin((x * 1.3 + 0.8 * fbm(u * 7, v * 8, 3)) * 34 + 9 * fbm(u * 5 + 3, v * 5, 3)); set(c, 206 + 36 * w, 166 + 34 * w, 96 + 24 * w); const m = fbm(u * 11 + 7, v * 13, 4); if (d < 0.56 && m > 0.44) { const q = 0.55 + (m - 0.44) * 4; set(c, 132 * q, 70 * q, 40 * q); } const o = fbm(u * 30, v * 34, 2); if (o > 0.60 && d < 0.7) blend(c, [96, 150, 50], 0.85); blend(c, [30, 14, 8], step(0.55, 0.8, d) * 0.4); const li = 1.12 - 0.35 * x; c[0] *= li; c[1] *= li; c[2] *= li; } }
    glow(c, u, v, 0.5 + 0.09 * Math.sin(v * 17), 0.36, 0.17, [120, 100, 80], fbm(u * 6, v * 5 + 4, 4)); 
  },
  (u, v, c) => {   // САМСА ИЗ ТАНДЫРА: into the oven
    const x = u - 0.5, y = (v - 0.62) * 1.14, d = Math.hypot(x, y * 1.12), n = fbm(u * 9, v * 9, 4); set(c, 60 + 50 * n, 34 + 28 * n, 20 + 14 * n); blend(c, [16, 8, 5], step(0.42, 0.75, d) * 0.8);
    if (d < 0.36) { const e = step(0.36, 0.345, d); blend(c, [150 + 60 * n, 58 + 40 * n, 18], e); blend(c, [255, 150, 40], step(0.30, 0.05, d)); blend(c, [255, 232, 150], step(0.17, 0.0, d)); for (let k = 0; k < 9; k++) { const t = k / 9 * 6.283 + 0.3, X = Math.cos(t) * 0.262, Y = Math.sin(t) * 0.262, p = x - X, q = y * 1.12 - Y, m = p * Math.cos(t) + q * Math.sin(t), s = -p * Math.sin(t) + q * Math.cos(t); if (m > -0.058 && m < 0.052 && Math.abs(s) < 0.066 * (1 - (m + 0.058) / 0.15)) { const l = 0.7 + 0.5 * fbm(u * 34, v * 34, 3) - m * 4; set(c, 214 * l, 130 * l, 48 * l); if (hash(Math.floor(u * 170), Math.floor(v * 190)) > 0.94) set(c, 246, 226, 180); } } }
    else if (d < 0.41) { const l = 0.7 + 0.5 * n - y * 0.8; set(c, 176 * l, 128 * l, 86 * l); } glow(c, u, v, 0.5, 0.60, 0.44, [120, 50, 12], 0.5);
  },
];
const FILMS = [
  [['МАРШРУТКА', '110'], 'остановите на углу!', '03.11', '08.12'], [['ПРОБКА', 'НА ЧУЙ'], 'вечность длится 40 минут', '05.11', '10.12'], [['ИССЫК-КУЛЬ', 'НА ВЫХОДНЫХ'], 'трасса. жара. 6 часов', '23.11', '03.12'], [['КУРУТ'], 'он твёрже, чем кажется', '03.11', '19.12'],
  [['ТОЙ', '500 ГОСТЕЙ'], 'тамада уже в пути', '22.11', '03.12'], [['ОШСКИЙ', 'БАЗАР'], 'ты зашёл за хлебом', '24.11', '23.12'], [['БЕШБАРМАК 2'], 'теперь с добавкой', '24.11', '08.12'], [['САМСА', 'ИЗ ТАНДЫРА'], 'горячо. осторожно', '08.11', '05.12'],
];

let map = null, asks = [];
function sheet(ready) {
  if (map) return ready(map); asks.push(ready); if (asks.length > 1) return;
  const cv = document.createElement('canvas'); cv.width = W * 4; cv.height = H * 2; const g = cv.getContext('2d'), c = [0, 0, 0];
  const text = (s, x, y, size, col, w, gap, most, align = 'center') => { g.font = `${w} ${size}px "Helvetica Neue", Arial, sans-serif`; g.letterSpacing = `${gap}px`; g.textAlign = align; g.fillStyle = col; const k = Math.min(1, most / g.measureText(s).width); g.save(); g.translate(x, y); g.scale(k, k); g.fillText(s, 0, 0); g.restore(); };
  const jobs = FILMS.map(([name, line, from, to], i) => {
    const im = g.createImageData(W, A), d = im.data; return [A, (y) => { for (let x = 0, o = y * W * 4; x < W; x++, o += 4) { const u = x / W, v = y / A; ART[i](u, v, c); const n = (hash(x, y + i * 700) - 0.5) * 12, q = 1 - 0.55 * step(0.30, 0, v) - 0.45 * step(0.84, 1, v); d[o] = c[0] * q + n; d[o + 1] = c[1] * q + n; d[o + 2] = c[2] * q + n; d[o + 3] = 255; } }, () => {
    g.putImageData(im, (i % 4) * W, Math.floor(i / 4) * H); g.save(); g.translate((i % 4) * W, Math.floor(i / 4) * H);
    name.forEach((s, k) => text(s, W / 2, 92 + k * 74, name.length > 1 && k ? 66 : 76, '#fbf6ea', 800, 3, W - 64)); text(line, W / 2, A - 26, 27, '#f3e6cc', 400, 2, W - 60);
    g.fillStyle = '#0d0d0f'; g.fillRect(0, A, W, H - A); text(from, 30, A + 62, 40, '#ffffff', 700, 1, 140, 'left'); text(to, W - 30, A + 62, 40, '#ffffff', 700, 1, 140, 'right'); text('В КИНО', W / 2, A + 60, 25, '#e2b65a', 500, 7, 180); g.restore(); }];
  });
  paintSlowly(jobs, () => { map = new THREE.CanvasTexture(cv); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; asks.forEach((f) => f(map)); });
}

/** new pictures for the poster cases; at night they are lit from behind */
export function filmPosters(o, shared) {
  const m = o.material; if (m?.name !== 'posters' || m.userData.film) return; m.userData.film = true;   // the pictures of the model hang there until the new ones are ready
  sheet((t) => { m.map = m.emissiveMap = t; m.emissive.set(0xffffff); m.roughness = 0.22; m.needsUpdate = true; o.onBeforeRender = () => { m.emissiveIntensity = 0.03 + shared.uNight.value * 0.62; }; });
}
