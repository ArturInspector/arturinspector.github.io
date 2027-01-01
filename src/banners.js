// The cloths hung in the arches round the square in September 2024: snowy range on blue over a red field with a white horn
// ornament; on the towers the emblem and the Day of the Kyrgyz language. Drawn here, no photo is used and nobody is portrayed.
import { fit } from './phoneMem.js';
import * as THREE from 'three';
import { makeRng } from './config.js';

const CW = 512, CH = 680, COLS = 4;
// mountains that run on from one cloth to the next: a little ridged height field lit from the left, snow on what is high and flat
let pano = null;
function panorama() {
  if (pano) return pano;
  const W = 1024, H = 150, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), im = g.createImageData(W, H), h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h2(i, j) * (1 - a) + h2(i + 1, j) * a) * (1 - b) + (h2(i, j + 1) * (1 - a) + h2(i + 1, j + 1) * a) * b; };
  const ridged = (x, y) => { let v = 0, a = 0.55, f = 1; for (let k = 0; k < 5; k++) { v += a * (1 - Math.abs(2 * n2(x * f + k * 9, y * f + k * 5) - 1)); a *= 0.5; f *= 2.1; } return v; };
  for (let x = 0; x < W; x++) {
    const top = H * (0.92 - 0.80 * Math.pow(ridged(x / 150, 3.3), 1.5));
    for (let y = 0; y < H; y++) { const i = (y * W + x) * 4; if (y < top) continue; const d = (y - top) / H, r = ridged(x / 58 + d * 1.2, y / 40), l = ridged((x - 1.6) / 58 + d * 1.2, y / 40), li = Math.max(0, Math.min(1, 0.55 + (l - r) * 7)), snow = d < 0.10 + 0.55 * r * r * (1 - y / H) + 0.05 * n2(x / 5, y / 5) ? 1 : 0;
      const s = snow ? [168 + 84 * li, 188 + 64 * li, 222 + 33 * li] : [38 + 52 * li, 66 + 62 * li, 112 + 66 * li]; im.data[i] = s[0]; im.data[i + 1] = s[1]; im.data[i + 2] = s[2]; im.data[i + 3] = 255; }
  }
  g.putImageData(im, 0, 0); return (pano = c);
}
const peaks = (g, n, y, h) => g.drawImage(panorama(), (n % 4) * 256, 0, 256, 150, 0, y, CW, h);
// a ram's horn: two curls on a stem, mirrored and stacked
export function horns(g, cx, cy, s, col) {
  g.save(); g.translate(cx, cy); g.scale(s, s); g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = 9;
  const curl = (x, y, r, a0, dir) => { g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40, a = a0 + dir * t * 5.0, q = r * (1 - 0.72 * t); const X = x + Math.cos(a) * q, Y = y + Math.sin(a) * q; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke(); };
  for (const m of [-1, 1]) { g.save(); g.scale(m, 1);
    g.beginPath(); g.moveTo(0, -86); g.lineTo(0, 86); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(74, 0); g.stroke();
    for (const v of [-1, 1]) { g.save(); g.scale(1, v); curl(26, 52, 24, Math.PI, 1); curl(22, 14, 19, Math.PI * 0.9, 1); curl(72, 22, 21, -Math.PI / 2, -1); g.beginPath(); g.moveTo(0, 92); g.lineTo(12, 78); g.stroke(); g.restore(); } g.restore(); }
  g.restore();
}
function sun(g, cx, cy, r) {
  g.save(); g.translate(cx, cy); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.fillStyle = '#1d4f9f'; g.beginPath(); g.arc(0, 0, r * 0.94, 0, 7); g.fill(); g.fillStyle = '#f3f6fb'; g.beginPath(); g.arc(0, 0, r * 0.72, 0, 7); g.fill();
  g.fillStyle = '#2f6fc0'; g.beginPath(); g.arc(0, 0, r * 0.66, 0, 7); g.fill(); g.fillStyle = '#ffffff';
  for (let i = 0; i < 24; i++) { g.save(); g.rotate(i * Math.PI / 12); g.fillRect(-2, -r * 0.62, 4, r * 0.18); g.restore(); }
  g.beginPath(); g.moveTo(-r * 0.5, r * 0.2); g.lineTo(-r * 0.2, -r * 0.12); g.lineTo(0, r * 0.05); g.lineTo(r * 0.22, -r * 0.18); g.lineTo(r * 0.5, r * 0.2); g.closePath(); g.fill();
  g.strokeStyle = '#e9b93a'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, r * 0.83, 0.5, 2.64); g.stroke(); g.restore();
}
function sky(g, a = '#0f63c4', b = '#5fb2ec') { const q = g.createLinearGradient(0, 0, 0, CH * 0.62); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, CW, CH); }
const RED = '#c8102e';

export function bannerTexture() {
  const c = document.createElement('canvas'); c.width = CW * COLS; c.height = CH * 2; const g = c.getContext('2d');
  const cell = (n, f) => { g.save(); g.translate((n % COLS) * CW, Math.floor(n / COLS) * CH); g.beginPath(); g.rect(0, 0, CW, CH); g.clip(); f(); g.restore(); };
  const range = (n) => { sky(g); peaks(g, n, 190, 290); g.fillStyle = RED; g.fillRect(0, 462, CW, CH); };
  for (const n of [0, 1, 2]) cell(n, () => { range(n); horns(g, CW * [0.5, 0.42, 0.6][n], 572, 1.02, 'rgba(255,255,255,0.92)'); });
  cell(3, () => { range(3); g.fillStyle = RED; g.beginPath(); g.moveTo(0, 250); g.lineTo(CW, 520); g.lineTo(CW, CH); g.lineTo(0, CH); g.closePath(); g.fill(); horns(g, 170, 520, 1.15, 'rgba(255,255,255,0.92)'); });
  cell(4, () => { g.fillStyle = '#c1121f'; g.fillRect(0, 0, CW, CH); for (const y of [150, 340, 530]) for (const x of [130, 382]) horns(g, x, y, 0.92, 'rgba(255,255,255,0.88)'); });
  cell(5, () => { sky(g, '#2f86d8', '#9bd3f5'); peaks(g, 1, 230, 330); horns(g, 390, 130, 0.8, 'rgba(255,255,255,0.55)'); g.fillStyle = RED; g.beginPath(); g.moveTo(CW, 330); g.lineTo(0, 560); g.lineTo(0, CH); g.lineTo(CW, CH); g.closePath(); g.fill(); horns(g, 350, 560, 1.0, 'rgba(255,255,255,0.92)'); });
  cell(6, () => { sky(g, '#0e58b4', '#4ba4e6'); horns(g, 90, 80, 0.55, 'rgba(255,255,255,0.35)'); horns(g, 425, 80, 0.55, 'rgba(255,255,255,0.35)'); sun(g, 256, 205, 128); g.fillStyle = RED; g.fillRect(0, 392, CW, CH);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = 'bold 50px sans-serif'; g.fillText('23-СЕНТЯБРЬ', 256, 470); g.font = 'bold 34px sans-serif'; ['КЫРГЫЗ', 'ТИЛИНИН КҮНҮ'].forEach((t, i) => g.fillText(t, 256, 522 + i * 44)); g.fillStyle = '#ffd35a'; g.fillRect(156, 600, 200, 5); });
  cell(7, () => { g.fillStyle = '#e3051b'; g.fillRect(0, 0, CW, CH); g.fillStyle = g.strokeStyle = '#ffc400'; g.save(); g.translate(256, 300); for (let i = 0; i < 40; i++) { g.save(); g.rotate(i * Math.PI / 20); g.beginPath(); g.moveTo(-7, -124); g.lineTo(0, -178); g.lineTo(7, -124); g.fill(); g.restore(); } g.beginPath(); g.arc(0, 0, 116, 0, 7); g.fill(); g.strokeStyle = '#e3051b'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 90, 0, 7); g.stroke(); g.restore(); });
  const t = new THREE.CanvasTexture(fit(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// one cloth, w x h, its top left corner at (x, y): hangs from a bar, bellies a little, rucks at the ropes
export function bannerGeometry(x, y, w, h, z, cell, seed) {
  const g = new THREE.PlaneGeometry(w, h, 10, 12).translate(x + w / 2, y - h / 2, 0), p = g.attributes.position, uv = g.attributes.uv, u0 = (cell % COLS) / COLS, v0 = 1 - (Math.floor(cell / COLS) + 1) / 2;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    p.setZ(i, z + 0.13 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + 0.028 * Math.sin(u * 21 + seed + v * 5) * (1 - v * 0.6) + 0.02 * Math.sin(v * 17 + seed * 2 + u * 6));
    uv.setXY(i, u0 + (0.004 + 0.992 * u) / COLS, v0 + (0.004 + 0.992 * v) / 2);
  }
  g.computeVertexNormals(); return g.toNonIndexed();
}
