// Port of ChuyNav.gd: directed lane A* for driving, undirected sidewalk+lane A* for walking.

const CELL = 25.0;
const GLUE_WALK = 7.0;
const GRID = 0.7;   // m, cell of the obstacle grid
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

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
    this.low = new Set();   // points under the bridges (underpass.js)
  }
  _k(ix, iz) { return (ix + 32768) * 65536 + iz + 32768; }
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
  // bike / bikeBack: extra cost of the edge for the scooter (lanes 1, against the lane 1.5, pavements 2.6)
  connect(a, b, bidir = true, weightMult = 1.0, bike = 1.0, bikeBack = bike) {
    if (a === b || a < 0 || b < 0) return;
    const d = Math.hypot(this.pts[a][0] - this.pts[b][0], this.pts[a][1] - this.pts[b][1]) * weightMult;
    const put = (u, v, k) => {
      const e = this.adj[u].find((x) => x[0] === v);
      if (!e) this.adj[u].push([v, d, k]);
      else if (k < e[2]) e[2] = k;
    };
    put(a, b, bike);
    if (bidir) put(b, a, bikeBack);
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
  closest(x, z, free = null) {
    for (const r of [30, 80, 200, 600]) {
      let best = -1, bd = Infinity;
      for (const id of this.near(x, z, r)) {
        const p = this.pts[id];
        if (free && !free(p, id)) continue;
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
  // The streets are known: 770 thousand little arrays become five long ones (60 MB less, and less for the collector to walk through)
  freeze() {
    const n = this.adj.length, from = new Uint32Array(n + 1); let m = 0;
    for (let i = 0; i < n; i++) { from[i] = m; m += this.adj[i].length; } from[n] = m;
    const to = new Uint32Array(m), len = new Float64Array(m), bike = new Float32Array(m), shut = new Float32Array(m).fill(Infinity);
    for (let i = 0, e = 0; i < n; i++) for (const a of this.adj[i]) { to[e] = a[0]; len[e] = a[1]; bike[e] = a[2]; if (a.shut !== undefined) shut[e] = a.shut; e++; }
    this.adj = null; this.edges = { from, to, len, bike, shut };
  }
  // closes the edge u -> v for widths of R and more; true when that is news
  shutEdge(u, v, R) {
    const E = this.edges;
    if (E) { for (let e = E.from[u]; e < E.from[u + 1]; e++) if (E.to[e] === v) { if (E.shut[e] <= Math.fround(R)) return false; E.shut[e] = R; return true; } return false; }
    const e = this.adj[u].find((x) => x[0] === v);
    if (!e || e.shut <= R) return false;
    e.shut = Math.min(e.shut ?? Infinity, R); return true;
  }
  astar(start, goal, bike = false, R = 0) {
    this.lastIds = [];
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
        while (k >= 0) { path.push(this.pts[k]); this.lastIds.push(k); k = came[k]; }
        path.reverse();
        this.lastIds.reverse();
        return path;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const E = this.edges;
      if (E) for (let e = E.from[cur]; e < E.from[cur + 1]; e++) {
        const nb = E.to[e]; if (closed[nb]) continue;
        const ng = gScore[cur] + (bike ? E.len[e] * E.bike[e] : E.len[e]) * (E.shut[e] > Math.fround(R) ? 1 : 40);
        if (ng < gScore[nb]) { gScore[nb] = ng; came[nb] = cur; heap.push(nb, ng + Math.hypot(this.pts[nb][0] - gx, this.pts[nb][1] - gz)); }
      }
      else for (const e of this.adj[cur]) {
        const [nb, w, k] = e;
        if (closed[nb]) continue;
        const ng = gScore[cur] + (bike ? w * k : w) * (e.shut === undefined || e.shut > R ? 1 : 40);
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
    // points every <= 7 m: the start snaps to the lane under the wheels, not to a park path that has a closer vertex
    const fine = (pts) => {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        if (i) {
          const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7);
          for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
        }
        out.push(pts[i]);
      }
      return out;
    };
    data = { lanes: (data.lanes || []).map((l) => ({ ...l, pts: fine(l.pts || []) })), ped_paths: (data.ped_paths || []).map((p) => Object.assign(fine(p), { low: p.low })) };
    this._buildDrive(data.lanes || []);
    this._buildWalk(data.ped_paths || [], data.lanes || []);
    this.walk.freeze();
  }

  _buildDrive(lanes) {
    const first = [], last = [];
    for (const ln of lanes) {
      const pts = ln.pts || [];
      let prev = -1;
      first.push(this.drive.pts.length);
      for (const q of pts) {
        const id = this.drive.addPoint(q[0], q[1]);
        if (ln.low) this.drive.low.add(id);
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
    this._laneNode = new Map();
    const polys = [...paths];
    for (const ln of lanes) polys.push(ln.pts || []);
    for (let pi = 0; pi < polys.length; pi++) {
      const pl = polys[pi], lane = pi >= paths.length, low = lane ? lanes[pi - paths.length].low : pl.low;
      let prev = -1;
      for (const q of pl) {
        const near = this.walk.near(q[0], q[1], 1.0).filter((o) => this.walk.low.has(o) === Boolean(low));
        const cur = near.length > 0 ? near[0] : this.walk.addPoint(q[0], q[1]);
        if (low) this.walk.low.add(cur);
        if (lane) this._laneNode.set(cur, pi);
        if (prev >= 0 && prev !== cur) {
          const pp = this.walk.pts[prev], pc = this.walk.pts[cur];
          // Heavily penalize OSM footpaths that cut through solid building colliders so A* routes outside walls!
          const mult = this._segClear(pp[0], pp[1], pc[0], pc[1]) ? 1.0 : 40.0;
          this.walk.connect(prev, cur, true, mult, lane ? 1.0 : 2.6, lane ? 1.5 : 2.6);
        }
        prev = cur;
      }
    }
    // Lanes and pavements only met where their points coincided. Join each pavement point to the lane beside it,
    // and lanes to the ones next to them, so a scooter can leave the kerb, cross the street and turn round.
    // down in the cutting only its two ends meet the rest
    const under = this.physics?.under, deep = (id) => this.walk.low.has(id) && under && under.depth(this.walk.pts[id][1]) > 0.3;
    const G = this.walk, isLane = this._laneNode, count = G.pts.length;
    for (let id = 0; id < count; id++) {
      const p = G.pts[id];
      if (deep(id)) continue;
      const cand = G.near(p[0], p[1], 7.5).filter((o) => o !== id && isLane.has(o) && !deep(o)
        && !(isLane.get(o) === isLane.get(id))).map((o) => [Math.hypot(G.pts[o][0] - p[0], G.pts[o][1] - p[1]), o]).sort((a, b) => a[0] - b[0]);
      if (cand.length) G.connect(id, cand[0][1], true, 1.0, 1.7);
    }
    // Glue loose sidewalk ends so disconnected islands connect cleanly!
    for (let id = 0; id < this.walk.pts.length; id++) {
      if (this.walk.adj[id].length > 1) continue;
      const p = this.walk.pts[id];
      for (const other of this.walk.near(p[0], p[1], GLUE_WALK)) {
        if (other !== id && !deep(id) && !deep(other)) this.walk.connect(id, other, true, 1.0, 1.6);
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

  closestDriveNode(x, z, y = null) {
    if (!this.drive.pts.length) return { x, z, yaw: 0 };
    const id = this.drive.closest(x, z, y === null ? null : this._level(this.drive, y));
    const p = this.drive.pts[id];
    const adj = this.drive.adj[id];
    let yaw = 0;
    if (adj.length) {
      const q = this.drive.pts[adj[0][0]];
      yaw = Math.atan2(q[0] - p[0], q[1] - p[1]);
    }
    return { x: p[0], z: p[1], yaw, y: this.drive.low.has(id) ? -9 : 0 };
  }

  // points on the level of height y
  _level(g, y) { return (p, id) => g.low.has(id) === (y < -1.2) || !this.physics?.under?.onDeck(p[0], p[1]); }

  // ---- obstacles: the OSM graph knows nothing about parked cars, planters, trees and fences.
  // Free cells of a fine grid, tested against the real colliders on demand and remembered.
  _free(ix, iz, R) {
    const memo = (this._memo ??= new Map());
    let m = memo.get(R);
    if (!m) memo.set(R, m = new Map());
    const key = ix * 100003 + iz;
    let v = m.get(key);
    if (v === undefined) {
      const x = ix * GRID, z = iz * GRID;
      const c = this.physics.resolveCircle(x, z, R);
      v = Math.hypot(c.x - x, c.z - z) < 0.12;
      m.set(key, v);
    }
    return v;
  }

  _clear(a, b, R) {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (GRID * 0.7)));
    for (let i = 0; i <= n; i++) {
      if (!this._free(Math.round((a[0] + ((b[0] - a[0]) * i) / n) / GRID), Math.round((a[1] + ((b[1] - a[1]) * i) / n) / GRID), R)) return false;
    }
    return true;
  }

  // Shortest way round between two points on the fine grid (box of `pad` metres around them), or null
  _detour(a, b, R, pad) {
    const ax = Math.round(a[0] / GRID), az = Math.round(a[1] / GRID), bx = Math.round(b[0] / GRID), bz = Math.round(b[1] / GRID);
    const p = Math.ceil(pad / GRID), x0 = Math.min(ax, bx) - p, z0 = Math.min(az, bz) - p;
    const w = Math.abs(ax - bx) + p * 2 + 1, h = Math.abs(az - bz) + p * 2 + 1;
    if (w * h > 60000) return null;
    const g = new Float32Array(w * h).fill(Infinity), came = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
    const id = (x, z) => (z - z0) * w + (x - x0), goal = id(bx, bz), heap = new MinHeap();
    g[id(ax, az)] = 0;
    heap.push(id(ax, az), 0);
    while (heap.size) {
      const c = heap.pop();
      if (c === goal) break;
      if (done[c]) continue;
      done[c] = 1;
      const cx = (c % w) + x0, cz = Math.floor(c / w) + z0;
      for (let k = 0; k < 8; k++) {
        const nx = cx + DX[k], nz = cz + DZ[k];
        if (nx < x0 || nz < z0 || nx >= x0 + w || nz >= z0 + h) continue;
        const n = id(nx, nz);
        if (done[n] || (n !== goal && !this._free(nx, nz, R))) continue;
        const ng = g[c] + (k < 4 ? 1 : 1.4142);
        if (ng < g[n]) { g[n] = ng; came[n] = c; heap.push(n, ng + Math.hypot(nx - bx, nz - bz)); }
      }
    }
    if (came[goal] < 0) return null;
    const cells = [];
    for (let c = goal; c >= 0; c = came[c]) cells.push([((c % w) + x0) * GRID, (Math.floor(c / w) + z0) * GRID]);
    cells.reverse();
    const out = [a];   // string pulling: drop every corner that is in sight of an earlier one
    for (let i = 0; i < cells.length - 1;) {
      let j = Math.min(cells.length - 1, i + 60);
      while (j > i + 1 && !this._clear(cells[i], cells[j], R)) j--;
      out.push(cells[j]);
      i = j;
    }
    out[out.length - 1] = b;
    return out;
  }

  // Leads the polyline round everything solid. Pieces with no way round stay as they were.
  // wide: the clearance to aim for; where only a narrower gap is left, or the way round it is long, R is enough
  _avoid(path, R, wide = R) {
    if (!this.physics?.resolveCircle) return path;
    const dense = [];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2));
      for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, k === 0]);
    }
    dense.push([...path[path.length - 1], true]);
    const ok = dense.map((p) => this._free(Math.round(p[0] / GRID), Math.round(p[1] / GRID), wide));
    const out = [path[0]];
    for (let i = 1; i < dense.length; i++) {
      if (ok[i] && (ok[i - 1] || i === 1) && this._clear(dense[i - 1], dense[i], wide)) { if (dense[i][2]) out.push([dense[i][0], dense[i][1]]); continue; }
      // blocked run: from ~3 m before it to ~3 m after it
      let j = i;
      while (j < dense.length - 1 && !(ok[j] && ok[Math.min(j + 1, dense.length - 1)] && ok[Math.min(j + 2, dense.length - 1)])) j++;
      const a = out[out.length - 1], from = Math.max(0, i - 3), A = ok[from] && Math.hypot(dense[from][0] - a[0], dense[from][1] - a[1]) > 0.5 && this._clear(a, dense[from], R) ? [dense[from][0], dense[from][1]] : a;
      const B = [dense[j][0], dense[j][1]];
      let d = this._detour(A, B, R, 14) || this._detour(A, B, R, 45);
      if (d && wide > R) { const e = this._detour(A, B, wide, 14); if (e && NavSystem.length(e) < NavSystem.length(d) + 3) d = e; }
      if (d) { if (A !== a) out.push(A); out.push(...d.slice(1)); } else { out.push(B); (this._shut ??= []).push(...dense.slice(from, j + 1)); }
      i = j;
    }
    return out;
  }

  // mode: true = car (directed lanes), 'bike' = scooter (lanes first), false = on foot
  route(fx, fz, tx, tz, mode) {
    const driving = mode === true;
    const R = driving ? 1.0 : mode === 'bike' ? 0.65 : 0.4;
    let out;
    for (let pass = 0; pass < 6; pass++) {
      this._shut = [];
      out = this._avoid(this._graphRoute(fx, fz, tx, tz, driving, mode === 'bike', R), R, mode === 'bike' ? 1.5 : R);
      if (!this._shut.length || !this._closeEdges(R)) break;   // clear, or only the ends are blocked
    }
    if (mode === 'bike' && this.physics?.resolveCircle && out.length > 2) {   // no zigzag round a pole: straight where it is clear
      const q = [out[0]];
      for (let i = 0; i < out.length - 1;) {
        let j = i + 1, L = Math.hypot(out[j][0] - out[i][0], out[j][1] - out[i][1]);
        for (let k = i + 2; k < out.length; k++) {
          L += Math.hypot(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1]);
          if (L > 12) break;
          if (this._clear(out[i], out[k], 1.5)) j = k;
        }
        q.push(out[j]);
        i = j;
      }
      out = q;
    }
    return out;
  }

  // A passage with no way round is closed for this width (remembered), so the next search takes another street
  _closeEdges(R) {
    const g = this._lastGraph, ids = g.lastIds;
    let n = 0;
    for (let i = 1; i < ids.length; i++) {
      const a = g.pts[ids[i - 1]], b = g.pts[ids[i]], abx = b[0] - a[0], abz = b[1] - a[1], l2 = abx * abx + abz * abz || 1;
      if (!this._shut.some((p) => {
        if (this._free(Math.round(p[0] / GRID), Math.round(p[1] / GRID), R)) return false;
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * abz) / l2));
        return Math.hypot(p[0] - a[0] - abx * t, p[1] - a[1] - abz * t) < 0.5;
      })) continue;
      for (const [u, v] of [[ids[i - 1], ids[i]], [ids[i], ids[i - 1]]]) {
        if (g.shutEdge(u, v, R)) n++;
      }
    }
    return n > 0;
  }

  _graphRoute(fx, fz, tx, tz, driving, bike = false, R = 0) {
    const g = driving ? this.drive : this.walk;
    this._lastGraph = g;
    if (!g.pts.length) return [[fx, fz], [tx, tz]];
    const free = R > 0 && this.physics?.resolveCircle ? (p) => this._free(Math.round(p[0] / GRID), Math.round(p[1] / GRID), R) : null;
    const lv = this.y === undefined ? null : this._level(g, this.y);
    const s = g.closest(fx, fz, lv && free ? (p, id) => free(p) && lv(p, id) : free);
    const e = g.closest(tx, tz, free);
    const mid = g.astar(s, e, bike, R);
    if (!mid.length && driving) return this._graphRoute(fx, fz, tx, tz, false, false, R);
    if (!mid.length) return [[fx, fz], [tx, tz]];
    const out = [[fx, fz], ...mid, [tx, tz]];
    // Skip backwards start-node detour (e.g. snapping 22m west before walking east) when LOS is clear!
    if (!driving && out.length > 3) {
      let best = 1;
      for (let i = 2; i < Math.min(out.length - 1, 5); i++) {
        if (Math.hypot(out[i][0] - fx, out[i][1] - fz) < (bike ? 16 : 48) && (bike && R ? this._clear([fx, fz], out[i], R) : this._segClear(fx, fz, out[i][0], out[i][1]))) {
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
