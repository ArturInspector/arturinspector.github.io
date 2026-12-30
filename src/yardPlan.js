// What kind of yard is it, and where do its cars stand. The searching (planYards) is done ahead by tools/yard_plan.mjs, the game
// only reads the result and puts it into the city data before the ground and the cars are built (applyPlan): so the added cars get
// their driven aprons, ruts and puddles from the relief (yardFields.js) like all the others.
export const YARD = { green: 0, cars: 1, fresh: 2, wild: 3, old: 4 };

const CELL = 24;
class Near {
  constructor() { this.m = new Map(); }
  put(x, z, r, v) { const k = Math.floor(x / CELL) * 10007 + Math.floor(z / CELL), a = this.m.get(k), o = [x, z, r, v]; if (a) a.push(o); else this.m.set(k, [o]); return this; }
  line(p, r, v, step = 3) { for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step)); for (let k = 0; k <= n; k++) this.put(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r, v); } return this; }
  // anything nearer than its own radius + r; except: this owner does not count
  hit(x, z, r, except) {
    const i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const p of this.m.get(i * 10007 + j) || []) if (p[3] !== except && (p[0] - x) ** 2 + (p[1] - z) ** 2 < (p[2] + r) ** 2) return true;
    return false;
  }
  within(x, z, R) { const o = [], n = Math.ceil(R / CELL), i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL); for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) for (const p of this.m.get(i * 10007 + j) || []) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < R) o.push([d, p]); } return o.sort((a, b) => a[0] - b[0]); }
}
const hash = (...a) => { let h = 2166136261; for (const v of a) { h ^= Math.floor(v * 16) | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } h = Math.imul(h ^ (h >>> 16), 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const FLATS = new Set(['khrushchevka', 'panel', 'modern']);
const RY = [8, 13.5, 4.8, 3.2, 3.6];          // room a piece of equipment takes, by kind

// one type for everything round one playground: the houses decide first, then chance, so neighbours differ
function typesOf(d, homes) {
  const mid = new Near(), all = d.yards || [];
  for (const y of all) if (y[3] === 0) mid.put(y[0], y[1], 0, y);
  const of = (x, z) => {
    const c = mid.within(x, z, 70)[0]?.[1][3], [cx, cz] = c ? c : [Math.round(x / 90) * 90, Math.round(z / 90) * 90];
    const lv = homes.within(cx, cz, 75).slice(0, 5).map((h) => h[1][3]), h = hash(cx, cz, 71);
    if (!lv.length) return YARD.green;
    const m = lv.map((b) => Number(b.levels)).sort((a, b) => a - b)[lv.length >> 1], fresh = lv.filter((b) => b.type === 'modern').length;
    if (fresh * 2 >= lv.length) return YARD.fresh;
    if (m <= 4) return h < 0.58 ? YARD.old : h < 0.80 ? YARD.wild : YARD.green;
    if (m >= 8) return h < 0.40 ? YARD.cars : h < 0.66 ? YARD.fresh : h < 0.88 ? YARD.green : YARD.wild;
    return h < 0.34 ? YARD.green : h < 0.56 ? YARD.cars : h < 0.72 ? YARD.fresh : h < 0.88 ? YARD.wild : YARD.old;
  };
  for (const y of all) y[4] = of(y[0], y[1]);
  return of;
}

// rect: the hand-made yard by the shop, x z size
export function planYards(d, roads, W) {
  const homes = new Near(), walls = new Near(), busy = new Near(), cars = new Near(), ways = new Near();
  for (const b of d.buildings) {
    const o = b.outer; if (b.type !== 'low') walls.line([...o, o[0]], 0, b, 2.5); else walls.line([...o, o[0]], 0, b, 3);
    if (FLATS.has(b.type) && Number(b.levels) >= 2) homes.put(o.reduce((s, p) => s + p[0], 0) / o.length, o.reduce((s, p) => s + p[1], 0) / o.length, 0, b);
  }
  const typeAt = typesOf(d, homes), lots = d.lots = [];
  for (const y of d.yards || []) busy.put(y[0], y[1], RY[y[3]]);
  for (const t of d.trees) busy.put(t[0], t[1], 0.7);
  for (const l of d.lamps) busy.put(l[0], l[1], 0.5);
  for (const p of d.ped_paths) busy.line(p.pts || p, 1.1, 1, 2.2);
  for (const f of d.fences) busy.line([[f[0], f[1]], [f[2], f[3]]], 0.5, 1, 2);
  for (const f of d.hedges) busy.line([[f[0], f[1]], [f[2], f[3]]], 0.7, 1, 2);
  for (const l of d.lanes) busy.line(l.pts, 4.2, 1, 5);
  for (const p of d.parked) cars.put(p[0], p[1], 1.2);
  roads.yard.forEach(([w, p], i) => ways.line(p, 2.2, i, 2.5));
  const PITCH = 2.65, OFF = 5.0;            // nose to the driveway, its edge is some 2.4 m from the middle
  const inside = (x, z) => { for (const [, h] of walls.within(x, z, 16)) { const r = h[3].outer; let c = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) if ((r[a][1] > z) !== (r[b][1] > z) && x < ((r[b][0] - r[a][0]) * (z - r[a][1])) / (r[b][1] - r[a][1]) + r[a][0]) c = !c; if (c) return true; } return false; };
  const fits = (x, z, sn, cs, me, room) => {
    if (x > W[0] - 6 && x < W[0] + W[2] + 6 && z > W[1] - 6 && z < W[1] + W[2] + 6) return false;
    for (const v of [-1.7, 0, 1.7]) { const a = x + sn * v, b = z + cs * v; if (busy.hit(a, b, 1.0) || cars.hit(a, b, 1.25) || walls.hit(a, b, room) || (v && ways.hit(a, b, v < 0 ? 1.1 : 0.2, me))) return false; }
    return !inside(x, z);
  };
  let n0 = d.parked.length;
  roads.yard.forEach(([, p], ri) => {
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      if (L < 12) continue;
      for (const s of [-1, 1]) {
        // the car looks at the driveway: nose = towards the line
        const nx = -uz * s, nz = ux * s, sn = -nx, cs = -nz, yaw = Math.atan2(sn, cs);
        let run = [], left = 0;
        const flush = () => {
          if (run.length >= 3) {
            const [t0, t1] = [run[0], run.at(-1)], type = typeAt(ax + ux * (t0 + t1) / 2 + nx * OFF, az + uz * (t0 + t1) / 2 + nz * OFF), R = hash(ax, az, t0, s), cx = ax + ux * (t0 + t1) / 2 + nx * OFF, cz = az + uz * (t0 + t1) / 2 + nz * OFF;
            const roof = R < [0.08, 0.30, 0.16, 0.04, 0.05][type] && run.length >= 4, lot = { x: cx, z: cz, yaw, w: t1 - t0 + PITCH, type, roof, bays: [] };
            for (const t of run) {
              const x = ax + ux * t + nx * OFF, z = az + uz * t + nz * OFF, h = hash(x, z, 72);
              cars.put(x, z, 1.2);
              const box = !roof && h < [0.03, 0.14, 0, 0.10, 0.16][type];                         // a tin garage on the bay
              const full = !box && hash(x, z, 73) < [0.62, 0.86, 0.66, 0.42, 0.55][type];
              const rug = full && !roof && hash(x, z, 80) < [0.06, 0.08, 0.02, 0.12, 0.14][type];        // under a cover: 3
              lot.bays.push([-s * (t - (t0 + t1) / 2), box ? 2 : rug ? 3 : full ? 1 : 0]);
              if (full && !rug) d.parked.push([x + nx * (hash(x, 74) - 0.5) * 0.7, z + nz * (hash(x, 74) - 0.5) * 0.7, yaw + (hash(z, 75) - 0.5) * 0.10 + (hash(z, 76) < 0.3 ? Math.PI : 0)]);
            }
            lots.push(lot);
          }
          run = [];
        };
        for (let t = 3.5; t < L - 3.5; t += PITCH) {
          const x = ax + ux * t + nx * OFF, z = az + uz * t + nz * OFF;
          if (left > 0) { left--; continue; }
          const type = run.length ? run.type : typeAt(x, z);
          if (!run.length) { if (!homes.within(x, z, 62).length || hash(x, z, 77) > [0.30, 0.75, 0.42, 0.26, 0.30][type]) { left = 2; continue; } run.type = type; run.max = 3 + Math.floor(hash(x, z, 78) * [4, 8, 6, 3, 4][type]); }
          if (fits(x, z, sn, cs, ri, 3.9)) run.push(t); else { flush(); continue; }
          if (run.length >= run.max) { flush(); left = 2 + Math.floor(hash(x, z, 79) * 5); }
        }
        flush();
      }
    }
  });
  d.parkedOwn = n0;
  return { lots: lots.length, cars: d.parked.length - n0, bays: lots.reduce((a, l) => a + l.bays.length, 0), types: (d.yards || []).reduce((a, y) => { a[y[4]] = (a[y[4]] || 0) + 1; return a; }, {}) };
}

const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
export const packPlan = (d) => ({
  n: [d.yards.length, d.parkedOwn], types: d.yards.map((y) => y[4]).join(''), cars: d.parked.slice(d.parkedOwn).map((p) => [r2(p[0]), r2(p[1]), r3(p[2])]),
  lots: d.lots.map((l) => [r2(l.x), r2(l.z), r3(l.yaw), r2(l.w), l.type, l.roof ? 1 : 0, l.bays.map((b) => [r2(b[0]), b[1]])]),
});
export function applyPlan(d, p, roads) {
  d.ways = roads?.yard.map((r) => r[1]) || [];        // driveways: nothing may stand there
  if (!p || p.n[0] !== d.yards.length || p.n[1] !== d.parked.length) { console.warn('yard plan is out of date: node web-three/tools/yard_plan.mjs'); return; }
  d.yards.forEach((y, i) => { y[4] = Number(p.types[i]); });
  for (const c of p.cars) d.parked.push(c);
  d.lots = p.lots.map(([x, z, yaw, w, type, roof, bays]) => ({ x, z, yaw, w, type, roof, bays }));
}
