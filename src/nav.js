// Port of ChuyNav.gd: directed lane A* for driving, undirected sidewalk+lane A* for walking.

const CELL = 25.0;
const GLUE_WALK = 7.0;

class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(node, f) {
    this.a.push([f, node]);
    let i = this.a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.a[p][0] <= this.a[i][0]) break;
      const t = this.a[p]; this.a[p] = this.a[i]; this.a[i] = t;
      i = p;
    }
  }
  pop() {
    const top = this.a[0];
    const last = this.a.pop();
    if (this.a.length > 0) {
      this.a[0] = last;
      let i = 0;
      const n = this.a.length;
      while (true) {
        let s = i, l = i * 2 + 1, r = l + 1;
        if (l < n && this.a[l][0] < this.a[s][0]) s = l;
        if (r < n && this.a[r][0] < this.a[s][0]) s = r;
        if (s === i) break;
        const t = this.a[i]; this.a[i] = this.a[s]; this.a[s] = t;
        i = s;
      }
    }
    return top[1];
  }
}

class Graph {
  constructor() {
    this.pts = [];      // [x, z]
    this.adj = [];      // Array<Array<[to, dist]>>
    this.grid = new Map();
  }
  _k(ix, iz) { return `${ix},${iz}`; }
  addPoint(x, z) {
    const id = this.pts.length;
    this.pts.push([x, z]);
    this.adj.push([]);
    const k = this._k(Math.floor(x / CELL), Math.floor(z / CELL));
    let arr = this.grid.get(k);
    if (!arr) { arr = []; this.grid.set(k, arr); }
    arr.push(id);
    return id;
  }
  connect(a, b, bidir = true, weightMult = 1.0) {
    if (a === b || a < 0 || b < 0) return;
    const d = Math.hypot(this.pts[a][0] - this.pts[b][0], this.pts[a][1] - this.pts[b][1]) * weightMult;
    if (!this.adj[a].some((e) => e[0] === b)) this.adj[a].push([b, d]);
    if (bidir && !this.adj[b].some((e) => e[0] === a)) this.adj[b].push([a, d]);
  }
  near(x, z, radius) {
    const out = [];
    const r = Math.ceil(radius / CELL);
    const ix0 = Math.floor(x / CELL), iz0 = Math.floor(z / CELL);
    const r2 = radius * radius;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const arr = this.grid.get(this._k(ix0 + dx, iz0 + dz));
        if (!arr) continue;
        for (const id of arr) {
          const p = this.pts[id];
          if ((p[0] - x) ** 2 + (p[1] - z) ** 2 <= r2) out.push(id);
        }
      }
    }
    return out;
  }
  closest(x, z) {
    for (const r of [30, 80, 200, 600]) {
      let best = -1, bd = Infinity;
      for (const id of this.near(x, z, r)) {
        const p = this.pts[id];
        const d2 = (p[0] - x) ** 2 + (p[1] - z) ** 2;
        if (d2 < bd) { bd = d2; best = id; }
      }
      if (best >= 0) return best;
    }
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.pts.length; i++) {
      const p = this.pts[i];
      const d2 = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d2 < bd) { bd = d2; best = i; }
    }
    return best;
  }
  astar(start, goal) {
    if (start === goal) return [this.pts[start]];
    const n = this.pts.length;
    const gx = this.pts[goal][0], gz = this.pts[goal][1];
    const gScore = new Float32Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    gScore[start] = 0;
    const heap = new MinHeap();
    heap.push(start, Math.hypot(this.pts[start][0] - gx, this.pts[start][1] - gz));

    while (heap.size > 0) {
      const cur = heap.pop();
      if (cur === goal) {
        const path = [];
        let k = cur;
        while (k >= 0) { path.push(this.pts[k]); k = came[k]; }
        path.reverse();
        return path;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      for (const [nb, w] of this.adj[cur]) {
        if (closed[nb]) continue;
        const ng = gScore[cur] + w;
        if (ng < gScore[nb]) {
          gScore[nb] = ng;
          came[nb] = cur;
          heap.push(nb, ng + Math.hypot(this.pts[nb][0] - gx, this.pts[nb][1] - gz));
        }
      }
    }
    return [];
  }
}

export class NavSystem {
  constructor() {
    this.walk = new Graph();
    this.drive = new Graph();
  }

  setup(data, physics = null) {
    this.physics = physics;
    this._buildDrive(data.lanes || []);
    this._buildWalk(data.ped_paths || [], data.lanes || []);
  }

  _buildDrive(lanes) {
    const first = [], last = [];
    for (const ln of lanes) {
      const pts = ln.pts || [];
      let prev = -1;
      first.push(this.drive.pts.length);
      for (const q of pts) {
        const id = this.drive.addPoint(q[0], q[1]);
        if (prev >= 0) this.drive.connect(prev, id, false);
        prev = id;
      }
      last.push(prev);
    }
    for (let i = 0; i < lanes.length; i++) {
      for (const j of lanes[i].next || []) {
        if (j < first.length && last[i] >= 0) this.drive.connect(last[i], first[j], false);
      }
      for (const j of lanes[i].nbr || []) {
        if (j >= first.length) continue;
        const a0 = first[i], b0 = first[j];
        for (let k = a0; k <= last[i]; k += 3) {
          const pk = this.drive.pts[k];
          let best = -1, bd = 6.0;
          for (let m = b0; m <= last[j]; m++) {
            const pm = this.drive.pts[m];
            const d = Math.hypot(pm[0] - pk[0], pm[1] - pk[1]);
            if (d < bd) { bd = d; best = m; }
          }
          if (best >= 0 && best + 1 <= last[j]) this.drive.connect(k, best + 1, false);
        }
      }
    }
  }

  _segClear(ax, az, bx, bz) {
    if (!this.physics?.isInsideBuilding) return true;
    const L = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.ceil(L / 2.5));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.physics.isInsideBuilding(ax + (bx - ax) * t, az + (bz - az) * t, 0.25)) return false;
    }
    return true;
  }

  _buildWalk(paths, lanes) {
    const polys = [...paths];
    for (const ln of lanes) polys.push(ln.pts || []);
    for (const pl of polys) {
      let prev = -1;
      for (const q of pl) {
        const near = this.walk.near(q[0], q[1], 1.0);
        const cur = near.length > 0 ? near[0] : this.walk.addPoint(q[0], q[1]);
        if (prev >= 0 && prev !== cur) {
          const pp = this.walk.pts[prev], pc = this.walk.pts[cur];
          // Heavily penalize OSM footpaths that cut through solid building colliders so A* routes outside walls!
          const mult = this._segClear(pp[0], pp[1], pc[0], pc[1]) ? 1.0 : 40.0;
          this.walk.connect(prev, cur, true, mult);
        }
        prev = cur;
      }
    }
    // Glue loose sidewalk ends so disconnected islands connect cleanly!
    for (let id = 0; id < this.walk.pts.length; id++) {
      if (this.walk.adj[id].length > 1) continue;
      const p = this.walk.pts[id];
      for (const other of this.walk.near(p[0], p[1], GLUE_WALK)) {
        if (other !== id) this.walk.connect(id, other, true);
      }
    }
    // Bridge remaining disconnected courtyard stubs (e.g. Imperia Pizza) via nearest clear LOS path!
    const n = this.walk.pts.length;
    if (n > 0) {
      const findComps = () => {
        const cid = new Int32Array(n).fill(-1);
        const comps = [];
        for (let i = 0; i < n; i++) {
          if (cid[i] >= 0) continue;
          const id = comps.length;
          const list = [];
          const st = [i];
          cid[i] = id;
          while (st.length) {
            const u = st.pop();
            list.push(u);
            for (const [v] of this.walk.adj[u]) {
              if (cid[v] < 0) { cid[v] = id; st.push(v); }
            }
          }
          comps.push(list);
        }
        return { cid, comps };
      };
      for (let pass = 0; pass < 3; pass++) {
        const { cid, comps } = findComps();
        if (comps.length <= 1) break;
        let mainId = 0;
        for (let i = 1; i < comps.length; i++) if (comps[i].length > comps[mainId].length) mainId = i;
        let bridged = 0;
        for (let c = 0; c < comps.length; c++) {
          if (c === mainId) continue;
          let bestU = -1, bestV = -1, bestD = 120.0;
          for (const u of comps[c]) {
            const pu = this.walk.pts[u];
            for (const v of this.walk.near(pu[0], pu[1], Math.min(bestD, 110.0))) {
              if (cid[v] === c) continue;
              // Prefer main component first; allow chaining through other courtyards if clear!
              const pv = this.walk.pts[v];
              const d = Math.hypot(pv[0] - pu[0], pv[1] - pu[1]);
              if (d < bestD && this._segClear(pu[0], pu[1], pv[0], pv[1])) {
                bestD = d; bestU = u; bestV = v;
              }
            }
          }
          if (bestU >= 0) {
            this.walk.connect(bestU, bestV, true);
            bridged++;
          }
        }
        if (!bridged) break;
      }
    }
  }

  closestRoadDistance(x, z) {
    if (!this.drive.pts.length) return 20.0;
    const id = this.drive.closest(x, z);
    const p = this.drive.pts[id];
    return Math.hypot(p[0] - x, p[1] - z);
  }

  closestWalkDistance(x, z) {
    if (!this.walk.pts.length) return 0.0;
    const id = this.walk.closest(x, z);
    const p = this.walk.pts[id];
    return Math.hypot(p[0] - x, p[1] - z);
  }

  closestDriveNode(x, z) {
    if (!this.drive.pts.length) return { x, z, yaw: 0 };
    const id = this.drive.closest(x, z);
    const p = this.drive.pts[id];
    const adj = this.drive.adj[id];
    let yaw = 0;
    if (adj.length) {
      const q = this.drive.pts[adj[0][0]];
      yaw = Math.atan2(q[0] - p[0], q[1] - p[1]);
    }
    return { x: p[0], z: p[1], yaw };
  }

  route(fx, fz, tx, tz, driving) {
    const g = driving ? this.drive : this.walk;
    if (!g.pts.length) return [[fx, fz], [tx, tz]];
    const s = g.closest(fx, fz);
    const e = g.closest(tx, tz);
    const mid = g.astar(s, e);
    if (!mid.length && driving) return this.route(fx, fz, tx, tz, false);
    if (!mid.length) return [[fx, fz], [tx, tz]];
    const out = [[fx, fz], ...mid, [tx, tz]];
    // Skip backwards start-node detour (e.g. snapping 22m west before walking east) when LOS is clear!
    if (!driving && out.length > 3) {
      let best = 1;
      for (let i = 2; i < Math.min(out.length - 1, 5); i++) {
        if (Math.hypot(out[i][0] - fx, out[i][1] - fz) < 48 && this._segClear(fx, fz, out[i][0], out[i][1])) {
          best = i;
        }
      }
      if (best > 1) out.splice(1, best - 1);
    }
    return out;
  }

  static length(path) {
    let s = 0;
    for (let i = 1; i < path.length; i++) {
      s += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    }
    return s;
  }

  static nextTurn(path) {
    let acc = 0;
    for (let i = 1; i < path.length - 1; i++) {
      acc += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      const ax = path[i][0] - path[i - 1][0], az = path[i][1] - path[i - 1][1];
      const bx = path[i + 1][0] - path[i][0], bz = path[i + 1][1] - path[i][1];
      if (Math.hypot(ax, az) < 0.5 || Math.hypot(bx, bz) < 0.5) continue;
      const ang = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
      if (acc > 12.0 && Math.abs(ang) > (35 * Math.PI) / 180) {
        return { dist: acc, dir: ang > 0 ? 1 : -1 };
      }
    }
    return { dist: NavSystem.length(path), dir: 0 };
  }
}
