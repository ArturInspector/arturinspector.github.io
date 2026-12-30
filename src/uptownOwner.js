import { claimsPrivate } from './privateHouses.js';
import { claimsPublic } from './publicHouses.js';
import { claimsSmall } from './smallHouses.js';

// Who draws a footprint (record with `up`: upper city, `town`: old centre) that sovietHouses.js did not take: null = the generic builder facade.
export function uptownOwner(b) {
  if (!b.up && !b.town) return null;
  return claimsSmall(b) ? 'small' : claimsPrivate(b) ? 'private' : claimsPublic(b) ? 'public' : null;
}

const area = (r) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0)) / 2;
const inside = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

// The map holds some houses twice (a complex and its parts, an old house and the tower built in its place): the record that stands
// inside another one of the same height or taller goes. Returns the ids that were dropped.
export function dropTwins(data) {
  const C = 60, g = new Map(), box = (r) => r.reduce((a, p) => [Math.min(a[0], p[0]), Math.max(a[1], p[0]), Math.min(a[2], p[1]), Math.max(a[3], p[1])], [1e9, -1e9, 1e9, -1e9]), all = [...data.buildings, ...data.ctx_buildings], B = new Map(all.map((b) => [b, box(b.outer)])), gone = new Set();
  for (const b of all) { const q = B.get(b); for (let i = Math.floor(q[0] / C); i <= Math.floor(q[1] / C); i++) for (let j = Math.floor(q[2] / C); j <= Math.floor(q[3] / C); j++) { const k = i * 10007 + j, a = g.get(k); if (a) a.push(b); else g.set(k, [b]); } }
  for (const b of all) {
    const q = B.get(b); if (b.dome || Number(b.classic) >= 2) continue;
    const near = []; for (let i = Math.floor(q[0] / C); i <= Math.floor(q[1] / C); i++) for (let j = Math.floor(q[2] / C); j <= Math.floor(q[3] / C); j++) near.push(...(g.get(i * 10007 + j) || []));
    const big = new Set(near.filter((o) => o !== b && !gone.has(o) && o.id !== b.id && o.top >= b.top - 0.5 && !o.holes?.length && (o.top > b.top + 0.5 || area(o.outer) >= area(b.outer))));
    for (const o of big) {
      let n = 0, k = 0; for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { const x = q[0] + ((i + 0.5) * (q[1] - q[0])) / 9, z = q[2] + ((j + 0.5) * (q[3] - q[2])) / 9; if (inside(b.outer, x, z)) { n++; if (inside(o.outer, x, z)) k++; } }
      if (n && k >= 0.78 * n) { gone.add(b); if (b.shops) o.shops = true; break; }
    }
  }
  data.buildings = data.buildings.filter((b) => !gone.has(b)); data.ctx_buildings = data.ctx_buildings.filter((b) => !gone.has(b));
  return [...gone];
}

// The houses of the centre join the generators of the upper city. Domes and hand-shaded fronts (classic 2..5) stay as they are.
// trade: shops along the street although the map says nothing; doors: where the orders lead (points on the wall).
export function prepareTown(data) {
  const S = new Map(), C = 30, key = (x, z) => Math.floor(x / C) * 10007 + Math.floor(z / C);
  for (const p of data.street_pts || []) { const k = key(p[0], p[1]), a = S.get(k); if (a) a.push(p); else S.set(k, [p]); }
  // Chuy avenue and Abdrakhmanov street were repainted before the summit of 2026 (news photos)
  const avenue = (data.street_pts || []).filter((p) => /Чуй|Абдрахман/.test(p[2]));
  const street = (x, z, R) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of S.get(key(x + i * C, z + j * C)) || []) if (Math.hypot(p[0] - x, p[1] - z) < R) return true; return false; };
  const strip = new Set(data.buildings), all = [...data.buildings, ...(data.ctx_buildings || [])].filter((b) => !b.up && !b.dome && !(Number(b.classic) >= 2) && b.outer?.length > 2);
  for (const b of all) {
    b.town = 1;
    const by = b.outer.some((p, i) => { const q = b.outer[(i + 1) % b.outer.length]; return street(p[0], p[1], 30) || street((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 30); });
    if (by && b.outer.some((p) => avenue.some((a) => Math.hypot(a[0] - p[0], a[1] - p[1]) < 42))) b.ave = 1;
    if (b.type === 'low' && by && strip.has(b)) b.trade = 1;
    else if (b.type === 'low' && !b.shops && !b.name && !b.holes?.length && b.levels <= 2 && area(b.outer) < 350) b.roof = 'hip';     // old one-storey quarters
    else if (by && !b.name && b.type !== 'low' && (Number(b.id) * 7919) % 100 < 62) b.trade = 1;
  }
  for (const d of data.doors || []) {
    const sx = Math.sin(d.yaw), sz = Math.cos(d.yaw), x = d.x + sx * 1.6, z = d.z + sz * 1.6;
    d.house = all.find((b) => Math.abs(b.outer[0][0] - x) < 200 && Math.abs(b.outer[0][1] - z) < 200 && inside(b.outer, x + sx * 0.4, z + sz * 0.4)) || null;
    if (d.house) (d.house.doors ??= []).push([x, z]);
  }
}
