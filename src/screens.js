import * as THREE from 'three';
import { makeRng } from './config.js';

// The LED screens of TSUM: four pictures of an advertising screen of the city, drawn here point by point; no brand that exists.
const S = 640;
export const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => { const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const p = hash(a, b), q = hash(a + 1, b), r = hash(a, b + 1), s = hash(a + 1, b + 1); return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v; };
export const fbm = (x, y, n = 4) => { let s = 0, a = 0.5; for (let i = 0; i < n; i++) { s += a * noise(x, y); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; a *= 0.5; } return s; };
export const mix = (a, b, t) => a + (b - a) * t, sat = (t) => Math.min(1, Math.max(0, t)), step = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const blend = (c, d, t) => { c[0] = mix(c[0], d[0], t); c[1] = mix(c[1], d[1], t); c[2] = mix(c[2], d[2], t); };

// a picture worked out point by point takes a while: a few milliseconds of it at a time, so that the game never stops for it
export function paintSlowly(jobs, done) {   // jobs: [rows, row(y), finish()]
  let j = 0, y = 0; const tick = () => { const t = performance.now(); for (let n = 0; n < 24 && j < jobs.length && performance.now() - t < 5; n++) { const [rows, row, finish] = jobs[j]; row(y); if (++y >= rows) { finish(); j++; y = 0; } } if (j < jobs.length) setTimeout(tick, 4); else done(); }; setTimeout(tick, 0);
}

// dawn over the mountains: a low sun, ridge behind ridge in the haze, snow on the far one
function dawn() {
  const R = [[0.44, 0.24, 2.6, [126, 120, 160], 1], [0.60, 0.17, 3.4, [92, 84, 124], 0], [0.72, 0.13, 4.4, [58, 52, 86], 0], [0.85, 0.11, 5.6, [28, 26, 48], 0]].map(([y, h, f, c, snow], i) => ({ c, snow, top: Float32Array.from({ length: S }, (_, x) => y + h * (0.55 - 1.15 * (1 - Math.abs(2 * fbm(x / S * f + i * 13.7, i * 5.1, i ? 5 : 4) - 0.95)))) }));
  return (x, y, c) => {
    const u = x / S, v = y / S, d = Math.hypot(u - 0.66, (v - 0.47) * 1.1);
    c[0] = mix(34, 255, step(0, 0.62, v)); c[1] = mix(52, 158, step(0.05, 0.62, v)); c[2] = mix(112, 116, step(0, 0.62, v)); blend(c, [255, 226, 160], 0.85 * Math.exp(-d * d * 26)); if (d < 0.062) blend(c, [255, 246, 220], step(0.062, 0.056, d));
    blend(c, [255, 196, 170], 0.45 * step(0.50, 0.68, fbm(u * 3.2, v * 13)) * step(0.55, 0.2, v));
    for (const r of R) { const t = v - r.top[x]; if (t < -0.002) continue; const a = step(-0.002, 0.002, t), q = fbm(u * 7 + t * 9, v * 9 - t * 5, 5), k = [...r.c]; if (r.snow) { blend(k, [92, 84, 132], step(0.46, 0.60, q)); const n = step(0.17, 0.05, t + 0.42 * (fbm(u * 16 + 5, v * 22, 5) - 0.40)); blend(k, q > 0.5 ? [172, 160, 198] : [255, 230, 214], n * 0.95); } blend(k, [240, 168, 140], 0.55 * step(0.0, 0.26, t)); blend(c, k, a); }
  };
}
// silk: long folds with a sheen
function silk() {
  return (x, y, c) => { const u = x / S, v = y / S, w = u * 2.0 + v * 0.9 + 1.1 * fbm(u * 1.6, v * 1.1, 3), f = (q) => Math.sin(q * 9 + 2.2 * noise(q * 2, v * 1.4)), h = f(w), g = f(w + 0.012) - h, l = 0.5 + g * 4.2; c[0] = 118; c[1] = 8; c[2] = 26; blend(c, [38, 0, 10], sat(0.75 - l)); blend(c, [226, 40, 62], sat(l - 0.45) * 0.9); blend(c, [255, 176, 160], Math.pow(sat(l - 0.35), 5) * 0.8); const e = Math.hypot(u - 0.5, v - 0.5); blend(c, [20, 0, 6], step(0.45, 0.85, e) * 0.7); };
}
// a warm table in the dark, light from the left
function table() {
  return (x, y, c) => { const u = x / S, v = y / S, d = Math.hypot(u - 0.40, v - 0.42); c[0] = 22; c[1] = 13; c[2] = 9; blend(c, [142, 78, 32], Math.exp(-d * d * 7) * 0.9); if (v > 0.80) { const g = fbm(u * 5, v * 60, 3); c[0] = mix(70, 128, g); c[1] = mix(36, 72, g); c[2] = mix(18, 36, g); blend(c, [16, 9, 6], step(0.1, 0.7, Math.hypot(u - 0.45, (v - 0.86) * 2.4))); } };
}
// beams over a stage
function stage() {
  const B = [[0.12, -0.42, [70, 120, 255]], [0.3, -0.16, [190, 70, 255]], [0.5, 0.05, [90, 210, 255]], [0.7, 0.22, [255, 70, 170]], [0.88, 0.44, [90, 120, 255]]];
  return (x, y, c) => { const u = x / S, v = y / S, m = 0.55 + 0.7 * fbm(u * 4, v * 4 + 9, 3); c[0] = 6; c[1] = 6; c[2] = 20; for (const [a, s, k] of B) { const d = Math.abs(u - a + s * v * 0.9) / (0.018 + 0.10 * v), q = Math.exp(-d * d) * m * mix(1, 0.35, v); c[0] += k[0] * q; c[1] += k[1] * q; c[2] += k[2] * q; } const f = Math.exp(-Math.pow((v - 0.80) * 6, 2)) * 0.8; c[0] += 220 * f; c[1] += 110 * f; c[2] += 200 * f; };
}

let atlas = null;
export function screenAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = c.height = S * 2; const g = c.getContext('2d'), rgb = [0, 0, 0];
  const text = (s, x, y, size, col, { w = 700, f = '"Helvetica Neue", Arial, sans-serif', gap = 0, align = 'left' } = {}) => { g.font = `${w} ${size}px ${f}`; g.letterSpacing = `${gap}px`; g.textAlign = align; g.fillStyle = col; g.fillText(s, x, y); g.letterSpacing = '0px'; };
  g.fillStyle = '#0b0b10'; g.fillRect(0, 0, S * 2, S * 2);
  const jobs = [dawn, table, silk, stage].map((make, i) => {
    const f = make(), im = g.createImageData(S, S), d = im.data; return [S, (y) => { for (let x = 0, o = y * S * 4; x < S; x++, o += 4) { f(x, y, rgb); const n = (hash(x, y) - 0.5) * 5; d[o] = rgb[0] + n; d[o + 1] = rgb[1] + n; d[o + 2] = rgb[2] + n; d[o + 3] = 255; } }, () => {
    const X = (i % 2) * S, Y = Math.floor(i / 2) * S; g.putImageData(im, X, Y); g.save(); g.translate(X, Y); g.beginPath(); g.rect(0, 0, S, S); g.clip();
    if (i === 0) { text('БИШКЕК', 44, 132, 104, '#ffffff', { w: 800, gap: 4 }); text('биздин шаар', 50, 184, 40, '#ffe9d2', { w: 400, gap: 3 }); }
    if (i === 1) {   // a bowl of tea
      const q = g.createLinearGradient(150, 0, 470, 0); for (const [t, k] of [[0, '#fff6e2'], [0.3, '#f1e2c6'], [0.7, '#a98c66'], [1, '#4a3420']]) q.addColorStop(t, k); g.fillStyle = 'rgba(8,4,2,.6)'; g.beginPath(); g.ellipse(330, 556, 190, 26, 0, 0, 7); g.fill();
      g.fillStyle = q; g.beginPath(); g.moveTo(148, 356); g.bezierCurveTo(156, 470, 220, 530, 256, 540); g.lineTo(364, 540); g.bezierCurveTo(400, 530, 464, 470, 472, 356); g.fill(); g.fillStyle = '#e8d6b4'; g.beginPath(); g.ellipse(310, 356, 162, 36, 0, 0, 7); g.fill();
      const t = g.createLinearGradient(150, 0, 470, 0); t.addColorStop(0, '#d9822a'); t.addColorStop(0.5, '#a24a12'); t.addColorStop(1, '#4e1e08'); g.fillStyle = t; g.beginPath(); g.ellipse(310, 361, 150, 29, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(150,34,28,.9)'; g.lineWidth = 7; g.lineCap = 'round'; for (let k = -2; k <= 2; k++) { const x = 310 + k * 58, y = 432 - k * k * 3; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, y + 24); g.bezierCurveTo(x + s * 26, y + 18, x + s * 26, y - 20, x + s * 9, y - 14); g.stroke(); } }
      g.filter = 'blur(9px)'; g.lineWidth = 15; g.strokeStyle = 'rgba(255,236,206,.26)'; for (const [x, k] of [[250, 1], [312, -1], [368, 1]]) { g.beginPath(); g.moveTo(x, 336); g.bezierCurveTo(x + 46 * k, 286, x - 46 * k, 236, x + 18 * k, 186); g.stroke(); } g.filter = 'none';
      text('Тоо чайы', 44, 120, 92, '#fff3d6', { w: 400, f: 'Georgia, serif' }); text('ысык · даамдуу', 50, 168, 34, '#e9c48c', { w: 400, gap: 3 });
    }
    if (i === 2) { g.strokeStyle = 'rgba(255,226,178,.75)'; g.lineWidth = 2; g.strokeRect(38, 38, S - 76, S - 76); text('ЖАҢЫ', 320, 300, 128, '#fff1dc', { w: 400, f: 'Didot, Georgia, serif', gap: 14, align: 'center' }); text('КОЛЛЕКЦИЯ', 320, 366, 50, '#ffdca8', { w: 600, gap: 14, align: 'center' }); text('3-кабат', 320, 560, 32, '#ffe9d2', { w: 400, gap: 4, align: 'center' }); }
    if (i === 3) {   // heads and raised hands before the stage
      const r = makeRng(7); g.fillStyle = '#05040c'; for (const [y, k] of [[548, 0.8], [600, 1.1]]) for (let x = -10; x < S + 20; x += 34 * k) { const w = 15 * k, h = y + r.range(-16, 14); g.beginPath(); g.arc(x, h, w, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, h + 46 * k, w * 1.9, 34 * k, 0, 0, 7); g.fill(); if (r.next() < 0.45) { g.lineWidth = 9 * k; g.lineCap = 'round'; g.strokeStyle = '#05040c'; g.beginPath(); g.moveTo(x + w, h + 24); g.lineTo(x + w * 1.5, h - 20 * k); g.lineTo(x + w * 1.2, h - 58 * k); g.stroke(); } }
      text('ТҮНКҮ', 320, 226, 126, '#ffffff', { w: 800, gap: 6, align: 'center' }); text('КОНЦЕРТ', 320, 326, 100, '#ffffff', { w: 600, gap: 8, align: 'center' });
    }
    g.restore(); }];
  });
  atlas = new THREE.CanvasTexture(c); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; paintSlowly(jobs, () => { atlas.needsUpdate = true; }); return atlas;
}
