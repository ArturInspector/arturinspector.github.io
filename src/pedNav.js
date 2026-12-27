// Sidewalk navigation graph for the crowd (CTO rewrite of the ped movement, 2026-12-25).
// The OSM footway / sidewalk polylines are welded into one graph. Edges that run into walls,
// parked cars or props (anything in physics) are dropped, each edge knows how wide it is free
// on both sides, and edges that cross a traffic lane are flagged so people wait for cars there.

const WELD = 1.2;      // m: path ends closer than this become one node
const PIECE = 6.0;     // m: long segments are split so the checks below see every wall
const BODY_R = 0.32;   // m: an edge is walkable if a body this wide fits along its centre line
const WIDTHS = [0.4, 0.8, 1.2];

function segX(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1x = bx - ax, d1z = bz - az, d2x = dx - cx, d2z = dz - cz;
  const den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((cx - ax) * d2z - (cz - az) * d2x) / den;
  const u = ((cx - ax) * d1z - (cz - az) * d1x) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export class PedNav {
  // lazy: nothing is built yet, run `job` step by step (one path per step), the big city does it between frames
  constructor(paths, physics, lanes, weightFn, lazy = false) {
    this.job = this._build(paths, physics, lanes, weightFn);
    if (!lazy) while (!this.job.next().done);
  }

  * _build(paths, physics, lanes, weightFn) {
    this.nodes = [];
    this.edges = [];
    const grid = new Map();
    const key = (x, z) => `${Math.floor(x / WELD)},${Math.floor(z / WELD)}`;
    const node = (x, z, low = false) => {
      const gx = Math.floor(x / WELD), gz = Math.floor(z / WELD);
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          for (const n of grid.get(`${ix},${iz}`) || []) if (n.low === low && Math.hypot(n.x - x, n.z - z) < WELD) return n;
        }
      }
      const n = { x, z, low, edges: [] };
      this.nodes.push(n);
      const k = key(x, z);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(n);
      return n;
    };
    const free = (x, z, r, low) => !physics || !physics.resolveCircle(x, z, r, low ? physics.under.bottom(x, z) : 0).hit;

    // lane segments in a 40 m grid, for the road-crossing flag
    const laneGrid = new Map();
    for (const ln of lanes || []) {
      const pts = ln.pts || [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1];
        const k = `${Math.floor((a[0] + b[0]) / 80)},${Math.floor((a[1] + b[1]) / 80)}`;
        if (!laneGrid.has(k)) laneGrid.set(k, []);
        laneGrid.get(k).push([a[0], a[1], b[0], b[1]]);
      }
    }
    const crossesLane = (ax, az, bx, bz) => {
      const gx = Math.floor((ax + bx) / 80), gz = Math.floor((az + bz) / 80);
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          for (const s of laneGrid.get(`${ix},${iz}`) || []) if (segX(ax, az, bx, bz, s[0], s[1], s[2], s[3])) return true;
        }
      }
      return false;
    };

    let dropped = 0;
    for (const path of paths) {
      for (let i = 0; i + 1 < path.length; i++) {
        const [ax, az] = path[i], [bx, bz] = path[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.3) continue;
        const n = Math.max(1, Math.ceil(len / PIECE));
        let prev = node(ax, az, path.low);
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          const cur = node(ax + (bx - ax) * t, az + (bz - az) * t, path.low);
          if (cur !== prev && !prev.edges.some((e) => e.a === cur || e.b === cur)) {
            if (this._addEdge(prev, cur, free, crossesLane, weightFn)) { /* ok */ } else dropped++;
          }
          prev = cur;
        }
        yield;
      }
    }
    this._dropIslands(15);
    this.stats = { nodes: this.nodes.length, edges: this.edges.length, dropped, road: this.edges.filter((e) => e.road).length };
  }

  _addEdge(a, b, free, crossesLane, weightFn) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    const nx = -uz, nz = ux;   // the edge's "left" (+n) side
    const steps = Math.max(2, Math.ceil(len / 0.8));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (!free(a.x + dx * t, a.z + dz * t, BODY_R, a.low)) return false;   // runs into a wall / car / prop
    }
    // free width on each side, the narrowest of three cross-sections
    const side = (sg) => {
      let w = 0;
      for (const o of WIDTHS) {
        let ok = true;
        for (const t of [0.2, 0.5, 0.8]) {
          if (!free(a.x + dx * t + nx * o * sg, a.z + dz * t + nz * o * sg, BODY_R, a.low)) { ok = false; break; }
        }
        if (!ok) break;
        w = o;
      }
      return w;
    };
    const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
    const e = {
      a, b, len, ux, uz, nx, nz, mx, mz, low: a.low,
      wPos: side(1), wNeg: side(-1),
      road: !a.low && crossesLane(a.x, a.z, b.x, b.z),
      w: weightFn ? weightFn(mx, mz, len) : len,
    };
    a.edges.push(e);
    b.edges.push(e);
    this.edges.push(e);
    return true;
  }

  _dropIslands(minLen) {
    const comp = new Map();
    let id = 0;
    const total = [];
    for (const n of this.nodes) {
      if (comp.has(n)) continue;
      let sum = 0;
      const stack = [n];
      comp.set(n, id);
      while (stack.length) {
        const c = stack.pop();
        for (const e of c.edges) {
          const o = e.a === c ? e.b : e.a;
          if (e.a === c) sum += e.len;
          if (!comp.has(o)) { comp.set(o, id); stack.push(o); }
        }
      }
      total.push(sum);
      id++;
    }
    this.edges = this.edges.filter((e) => total[comp.get(e.a)] >= minLen);
    const keep = new Set(this.edges);
    for (const n of this.nodes) n.edges = n.edges.filter((e) => keep.has(e));
    this.nodes = this.nodes.filter((n) => n.edges.length);
  }

  // next edge at node n coming along edge e: mostly straight on, sometimes a turn, back only at a dead end
  next(e, n, rng) {
    const opts = n.edges.filter((o) => o !== e);
    if (!opts.length) return e;
    const inX = n === e.b ? e.ux : -e.ux, inZ = n === e.b ? e.uz : -e.uz;
    let tot = 0;
    const ws = opts.map((o) => {
      const ox = o.a === n ? o.ux : -o.ux, oz = o.a === n ? o.uz : -o.uz;
      const dot = inX * ox + inZ * oz;
      const w = (0.12 + Math.max(0, dot) ** 3) * (o.road ? 0.5 : 1) * Math.sqrt(o.w / o.len + 0.2);
      tot += w;
      return w;
    });
    let r = rng.next() * tot;
    for (let i = 0; i < opts.length; i++) { r -= ws[i]; if (r <= 0) return opts[i]; }
    return opts[opts.length - 1];
  }
}
