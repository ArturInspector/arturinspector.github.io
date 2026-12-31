// The map generator placed the parked cars before the plot fences existed, so some stand in a fence or a wall. Each of those moves
// sideways to the nearest free place, at most 1.5 m; where there is none the car goes. Changes d.parked in place of the data file, so
// everything that reads it (cars, colliders, tyre tracks of the yards) agrees.
const HW = 1.05, HL = 2.5, CELL = 12, FENCE = 0.21;    // half width and length of a big car with the mirrors; half a fence pillar

// Fewer cars at the kerb: the same ones every time, picked by the place they stand on
export const SHARE = new URLSearchParams(globalThis.location?.search || '').get('parked') === '1' ? 1 : 0.6;      // ?parked=1: all of them, as before
export const thin = (list, share = SHARE) => (share >= 1 ? list : list.filter(([x, z]) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h) < share; }));

export function clearParked(d) {
  const grid = new Map(), key = (i, j) => i * 100003 + j;
  const add = (ax, az, bx, bz, r) => {
    const s = [ax, az, bx, bz, r];
    for (let i = Math.floor((Math.min(ax, bx) - 4) / CELL); i <= Math.floor((Math.max(ax, bx) + 4) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - 4) / CELL); j <= Math.floor((Math.max(az, bz) + 4) / CELL); j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
  };
  for (const [ax, az, bx, bz] of d.fences) add(ax, az, bx, bz, FENCE);
  for (const { outer: o } of d.buildings) for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; add(a[0], a[1], b[0], b[1], 0.1); }
  // does the segment cross the car's rectangle
  const hits = (x, z, sn, cs) => (grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []).some(([ax, az, bx, bz, r]) => {
    const u0 = (ax - x) * cs - (az - z) * sn, v0 = (ax - x) * sn + (az - z) * cs, u1 = (bx - x) * cs - (bz - z) * sn, v1 = (bx - x) * sn + (bz - z) * cs;
    let lo = 0, hi = 1;
    for (const [p, q, h] of [[u0, u1 - u0, HW + r], [v0, v1 - v0, HL + r]]) {
      if (Math.abs(q) < 1e-9) { if (Math.abs(p) > h) return false; continue; }
      const a = (-h - p) / q, b = (h - p) / q; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    }
    return lo <= hi;
  });
  const cars = new Map(), at = (x, z) => key(Math.floor(x / CELL), Math.floor(z / CELL));
  const put = (c) => { const k = at(c[0], c[1]); if (!cars.has(k)) cars.set(k, []); cars.get(k).push(c); };
  const taken = (x, z, sn, cs) => { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const c of cars.get(at(x + i * CELL, z + j * CELL)) || []) { const e = c[0] - x, f = c[1] - z; if (Math.abs(e * cs - f * sn) < 2.1 && Math.abs(e * sn + f * cs) < 4.9) return true; } return false; };
  const bad = [], keep = [];
  for (const p of d.parked) (hits(p[0], p[1], Math.sin(p[2]), Math.cos(p[2])) ? bad : keep).push(p);
  keep.forEach(put);
  let moved = 0;
  for (const p of bad) {
    const sn = Math.sin(p[2]), cs = Math.cos(p[2]);
    for (let k = 1; k <= 20; k++) {
      const o = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.15, x = p[0] + cs * o, z = p[1] - sn * o;
      if (hits(x, z, sn, cs) || taken(x, z, sn, cs)) continue;
      const q = [x, z, ...p.slice(2)]; keep.push(q); put(q); moved++; break;
    }
  }
  d.parked = keep;
  return { bad: bad.length, moved, dropped: bad.length - moved };
}
