// The centre beyond the measured strip had no map of its ground: every house, the museum and the opera stood on one bald field.
// The map is drawn here from what is known about the place: pavements along the roads, a strip of slabs round each house, asphalt
// yards, paths, lawns between them. The ground shader reads it like the measured one, blade grass grows by it too (src/realYard.js).
import * as THREE from 'three';
import { LITE } from './phone.js';

const STEP = LITE ? 2.5 : 1.5;                   // metres of one pixel; the shader's noise breaks the edges
const rnd = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export function ringZone(data, strip) {
  const { x0, x1, z0, z1 } = data.context, X = x0 - 60, Z = z0 - 60, W = Math.ceil((x1 + 60 - X) / STEP), H = Math.ceil((z1 + 60 - Z) / STEP);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'rgb(0,214,0)'; g.fillRect(0, 0, W, H); g.setTransform(1 / STEP, 0, 0, 1 / STEP, -X / STEP, -Z / STEP); g.lineJoin = g.lineCap = 'round';
  const path = (r, close = true) => { g.beginPath(); for (const [x, z] of r) g.lineTo(x, z); if (close) g.closePath(); }, area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const line = (r, w, col, close = true) => { path(r, close); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  const homes = [...data.ctx_buildings, ...data.buildings].filter((b) => b.outer?.length > 2);
  // yards: asphalt round half of the houses, a place for cars at one side
  for (const b of homes) { const a = area(b.outer), k = rnd(b.outer[0][0], b.outer[0][1]); if (a < 90) continue; if (k < 0.55) line(b.outer, 9 + 12 * rnd(k * 91), 'rgb(0,0,0)');
    if (a > 500 && k > 0.3) { const i = Math.floor(rnd(k, 7) * b.outer.length), p = b.outer[i], q = b.outer[(i + 1) % b.outer.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 14) line([p, q], 30, 'rgb(0,0,255)', false); } }
  for (const l of data.ped_paths || []) if (!l.quiet && l.length > 1) line(l, 3.2, 'rgb(0,0,255)', false);
  for (const b of homes) { const big = area(b.outer) > 700; line(b.outer, big ? 8 : 4.4, big && rnd(b.outer[0][0]) < 0.6 ? 'rgb(255,0,0)' : 'rgb(0,0,0)'); }
  const tri = (m, f) => { for (let i = 0; i < m.i.length; i += 3) { const p = [m.i[i], m.i[i + 1], m.i[i + 2]].map((k) => (Array.isArray(m.v[0]) ? m.v[k] : [m.v[k * 2], m.v[k * 2 + 1]])); if (p.some((q) => !q || !Number.isFinite(q[0]))) continue; path(p); f(); } };
  const roads = [].concat(data.road_mesh || [], data.ctx_road_mesh || []);
  g.strokeStyle = 'rgb(0,90,0)'; g.lineWidth = 12.5; for (const m of roads) tri(m, () => g.stroke());        // trodden grass, then the pavement
  g.strokeStyle = 'rgb(255,0,0)'; g.lineWidth = 8.5; for (const m of roads) tri(m, () => g.stroke());
  g.fillStyle = 'rgb(0,0,0)'; g.strokeStyle = 'rgb(0,0,0)'; g.lineWidth = 0.8; for (const m of roads) tri(m, () => { g.fill(); g.stroke(); });
  g.fillStyle = 'rgb(255,0,0)'; g.fillRect(strip[0], strip[1], strip[2], strip[3]); g.fillRect(X, 296, x1 - x0 + 200, z1);   // measured there
  const px = new Uint8Array(g.getImageData(0, 0, W, H).data.buffer); for (let i = 3; i < px.length; i += 4) px[i] = 0;
  const tex = (d, w, h) => { const t = new THREE.DataTexture(d, w, h); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
  return { splat: tex(px, W, H), aux: tex(new Uint8Array([255, 255, 10, 255]), 1, 1), rect: [X, Z, W * STEP, H * STEP], y: -0.08, lush: true };
}
