import { SIDEWALK_Y, ARYK_DEPTH, pointInPolygon } from './config.js';

// Fast, zero-WASM spatial collision + height query world built straight from chuy_block.json.
const CELL = 25.0;

const NONE = [];
export class PhysicsWorld {
  constructor() {
    this.boxes = [];      // { cx, cz, hx, hz, cos, sin, top, bottom }
    this.circles = [];    // { x, z, r, top }
    this.polys = [];      // { ring, minX, maxX, minZ, maxZ, top, isBuilding }
    this.blockRings = []; // { outer, holes, minX, maxX, minZ, maxZ }
    this.arykRings = [];
    this.waterRings = [];
    this.channel = new Map();     // river pieces by 40 m cells
    this._boxGrid = new Map();
    this._cirGrid = new Map();
    this._polyGrid = new Map();
    this._swGrid = new Map();
  }

  _key(ix, iz) {
    return ix * 100003 + iz;
  }

  _addToGrid(grid, minX, minZ, maxX, maxZ, idx) {
    const ix0 = Math.floor(minX / CELL);
    const iz0 = Math.floor(minZ / CELL);
    const ix1 = Math.floor(maxX / CELL);
    const iz1 = Math.floor(maxZ / CELL);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const k = this._key(ix, iz);
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(idx);
      }
    }
  }

  _queryGrid(grid, minX, minZ, maxX, maxZ) {
    const ix0 = Math.floor(minX / CELL);
    const iz0 = Math.floor(minZ / CELL);
    const ix1 = Math.floor(maxX / CELL);
    const iz1 = Math.floor(maxZ / CELL);
    if (ix0 === ix1 && iz0 === iz1) return grid.get(this._key(ix0, iz0)) || NONE;   // mostly one cell: no set to build, the list itself (read only)
    const out = new Set();
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const arr = grid.get(this._key(ix, iz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) out.add(arr[i]);
      }
    }
    return out;
  }

  addBox(cx, cz, sx, sz, yaw = 0, top = 4.0, bottom = 0.0) {
    const hx = sx * 0.5, hz = sz * 0.5;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const ex = Math.abs(cos) * hx + Math.abs(sin) * hz;
    const ez = Math.abs(sin) * hx + Math.abs(cos) * hz;
    const idx = this.boxes.length;
    const b = { cx, cz, hx, hz, cos, sin, top, bottom };
    this.boxes.push(b);
    this._addToGrid(this._boxGrid, cx - ex, cz - ez, cx + ex, cz + ez, idx);
    return b;
  }

  addCircle(x, z, r, top = 6.0) {
    const idx = this.circles.length;
    this.circles.push({ x, z, r, top });
    this._addToGrid(this._cirGrid, x - r, z - r, x + r, z + r, idx);
  }

  addBuildingPoly(ring, base, top) {
    if (!ring || ring.length < 3) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of ring) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    const idx = this.polys.length;
    this.polys.push({ ring, minX, maxX, minZ, maxZ, base, top });
    this._addToGrid(this._polyGrid, minX, minZ, maxX, maxZ, idx);
  }

  // a floor above the pavement: `ring` at height h, with steps `run` metres deep in front of the edge from a along u
  // base: height of the ground it stands on, the pavement if not told
  addPlatform(ring, h, a, u, L, run, base) {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const to = base === undefined ? (this.platforms ??= []) : (this.ramps ??= []);      // a ramp may stand on the carriageway: looked for first
    to.push({ ring, h, a, u, L, run, base: base ?? SIDEWALK_Y, minX: Math.min(...xs) - run, maxX: Math.max(...xs) + run, minZ: Math.min(...zs) - run, maxZ: Math.max(...zs) + run });
  }

  loadGround(data) {
    for (const rg of data.block_rings || []) {
      const o = rg.outer;
      if (!o || o.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of o) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
      const idx = this.blockRings.length;
      this.blockRings.push({ outer: o, holes: rg.holes || [], minX, maxX, minZ, maxZ });
      this._addToGrid(this._swGrid, minX, minZ, maxX, maxZ, idx);
    }
    for (const rg of data.aryk_rings || []) {
      const o = rg.outer;
      if (!o || o.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of o) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
      }
      this.arykRings.push({ outer: o, minX, maxX, minZ, maxZ });
    }
    for (const rg of data.water_rings || []) {
      const o = rg.outer;
      if (!o || o.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of o) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
      }
      this.waterRings.push({ outer: o, minX, maxX, minZ, maxZ });
    }
  }

  // river bed: the bank slopes from the street level down to the water
  loadChannel(rings, segs, bed) {
    this.bed = bed;
    this.channelRings = rings;
    for (const s of segs) {
      const r = s[5] + 1;
      for (let i = Math.floor((Math.min(s[0], s[2]) - r) / 40); i <= Math.floor((Math.max(s[0], s[2]) + r) / 40); i++) {
        for (let j = Math.floor((Math.min(s[1], s[3]) - r) / 40); j <= Math.floor((Math.max(s[1], s[3]) + r) / 40); j++) {
          const k = i * 10007 + j, a = this.channel.get(k);
          if (a) a.push(s); else this.channel.set(k, [s]);
        }
      }
    }
  }

  // 0 = not in the river (or on a bridge)
  _riverBed(x, z) {
    const near = this.channel.get(Math.floor(x / 40) * 10007 + Math.floor(z / 40));
    if (!near) return 0;
    let y = 0;
    for (const [ax, az, bx, bz, half, all] of near) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const e = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (e < all) y = Math.min(y, this.bed + (SIDEWALK_Y - this.bed) * Math.max(0, (e - half) / (all - half)));
    }
    return y && this.channelRings.some((r) => pointInPolygon(x, z, r)) ? y : 0;
  }

  // what wheels and feet really touch: ruts, potholes and drifts where the yard relief is up (winterYard.js), else the flat ground
  surface(x, z, y) {
    const g = this.groundHeight(x, z, y), r = g < 0.2 && g > -0.3 && this.relief ? this.relief(x, z) : null;   // steps and porches stand above the mud
    return r === null ? g : r;
  }

  _onTop(list, x, z) {
    for (const p of list) {
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      if (pointInPolygon(x, z, p.ring)) return p.base + p.h;
      const dx = x - p.a[0], dz = z - p.a[1], s = dx * p.u[0] + dz * p.u[1], d = -dx * p.u[1] + dz * p.u[0];
      if (s > 0 && s < p.L && d > 0 && d < p.run) return p.base + p.h * (1 - d / p.run);
    }
    return null;
  }

  groundHeight(x, z) {
    const r = this.ramps && this._onTop(this.ramps, x, z); if (r != null) return r;
    if (this.apron?.(x, z)) return 0;
    const t = this.platforms && this._onTop(this.platforms, x, z); if (t != null) return t;
    // Check raised sidewalk blocks first
    const ids = this._queryGrid(this._swGrid, x, z, x, z);
    for (const idx of ids) {
      const br = this.blockRings[idx];
      if (x < br.minX || x > br.maxX || z < br.minZ || z > br.maxZ) continue;
      if (!pointInPolygon(x, z, br.outer)) continue;
      let inHole = false;
      for (const h of br.holes) {
        if (pointInPolygon(x, z, h)) { inHole = true; break; }
      }
      if (!inHole) return SIDEWALK_Y;
    }
    // Aryks and fountains are shallow basins
    for (const ar of this.arykRings) {
      if (x >= ar.minX && x <= ar.maxX && z >= ar.minZ && z <= ar.maxZ && pointInPolygon(x, z, ar.outer)) {
        return ARYK_DEPTH;
      }
    }
    for (const wr of this.waterRings) {
      if (x >= wr.minX && x <= wr.maxX && z >= wr.minZ && z <= wr.maxZ && pointInPolygon(x, z, wr.outer)) {
        return -0.22;
      }
    }
    return this._riverBed(x, z);
  }

  // Push circle (x, z, radius) out of buildings, boxes, and tree/pole circles.
  // y: height of the feet, for the places with two levels (underpass.js)
  // Returns { x, z, hit, nx, nz }
  // Boxes and circles (never the buildings) that a circle touches: what a car may knock down or roll over (breakables.js)
  touching(x, z, radius, y, out = []) {
    out.length = 0; const low = y < -1.6;
    for (const idx of this._queryGrid(this._boxGrid, x - radius, z - radius, x + radius, z + radius)) {
      const b = this.boxes[idx];
      if (b.off || b.pk || (b.lv ? y === undefined || y > b.top - 0.25 || y + 1.5 < b.bottom : low)) continue;
      const rx = x - b.cx, rz = z - b.cz, lx = rx * b.cos - rz * b.sin, lz = rx * b.sin + rz * b.cos;
      const dx = lx - (lx < -b.hx ? -b.hx : lx > b.hx ? b.hx : lx), dz = lz - (lz < -b.hz ? -b.hz : lz > b.hz ? b.hz : lz);
      if (dx * dx + dz * dz < radius * radius) out.push(b);
    }
    for (const idx of this._queryGrid(this._cirGrid, x - radius, z - radius, x + radius, z + radius)) {
      const c = this.circles[idx];
      if (c.lv ? !(y >= c.lv[0] && y < c.lv[1]) : low) continue;
      const dx = x - c.x, dz = z - c.z, R = radius + c.r;
      if (dx * dx + dz * dz < R * R) out.push(c);
    }
    return out;
  }

  // over: how high a thing the mover rolls over without noticing (a car: a kerb stone, a low border)
  resolveCircle(x, z, radius, y, over = 0) {
    const low = y < -1.6;
    let hit = false, ref = null;   // ref: the box or circle touched last
    let hnx = 0, hnz = 0;

    // 1. Building polygon edges (exact wall sliding + inside push-out)
    const pIds = this._queryGrid(this._polyGrid, x - radius, z - radius, x + radius, z + radius);
    for (const idx of pIds) {
      const poly = this.polys[idx];
      if (low) break;
      if (x + radius < poly.minX || x - radius > poly.maxX || z + radius < poly.minZ || z - radius > poly.maxZ) continue;
      const ring = poly.ring;
      let bestDistSq = Infinity;
      let bestPx = x, bestPz = z;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const abx = b[0] - a[0], abz = b[1] - a[1];
        const lenSq = abx * abx + abz * abz;
        if (lenSq < 1e-6) continue;
        let t = ((x - a[0]) * abx + (z - a[1]) * abz) / lenSq;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = a[0] + abx * t;
        const pz = a[1] + abz * t;
        const dx = x - px, dz = z - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestPx = px; bestPz = pz;
        }
      }
      const inside = pointInPolygon(x, z, ring);
      const dist = Math.sqrt(bestDistSq);
      if (inside) {
        const dx = bestPx - x, dz = bestPz - z;
        const inv = dist > 1e-5 ? 1 / dist : 0;
        const nx = dx * inv, nz = dz * inv;
        x = bestPx + nx * radius;
        z = bestPz + nz * radius;
        hit = true; hnx = nx; hnz = nz;
      } else if (dist < radius) {
        const dx = x - bestPx, dz = z - bestPz;
        const inv = dist > 1e-5 ? 1 / dist : 1;
        const nx = dx * inv, nz = dz * inv;
        const push = radius - dist;
        x += nx * push;
        z += nz * push;
        hit = true; hnx = nx; hnz = nz;
      }
    }

    // 2. OBB boxes (parked cars, planters, barriers, fences, fountains, Manas plinth)
    const bIds = this._queryGrid(this._boxGrid, x - radius, z - radius, x + radius, z + radius);
    for (const idx of bIds) {
      const b = this.boxes[idx];
      if (b.off) continue;                                   // a car that gives way itself (impact.js)
      if (b.lv ? y === undefined || y > b.top - 0.25 || y + 1.5 < b.bottom : low) continue;
      if (over && !b.lv && b.top <= y + over) continue;
      const rx = x - b.cx, rz = z - b.cz;
      // transform into box local frame (rotate by -yaw)
      const lx = rx * b.cos - rz * b.sin;
      const lz = rx * b.sin + rz * b.cos;
      const cx = lx < -b.hx ? -b.hx : lx > b.hx ? b.hx : lx;
      const cz = lz < -b.hz ? -b.hz : lz > b.hz ? b.hz : lz;
      const dx = lx - cx, dz = lz - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        let nlx, nlz, push;
        if (dSq > 1e-7) {
          const d = Math.sqrt(dSq);
          nlx = dx / d; nlz = dz / d;
          push = radius - d;
        } else {
          const ox = b.hx - Math.abs(lx);
          const oz = b.hz - Math.abs(lz);
          if (ox < oz) { nlx = lx < 0 ? -1 : 1; nlz = 0; push = ox + radius; }
          else { nlx = 0; nlz = lz < 0 ? -1 : 1; push = oz + radius; }
        }
        // back to world frame
        const nx = nlx * b.cos + nlz * b.sin;
        const nz = -nlx * b.sin + nlz * b.cos;
        x += nx * push;
        z += nz * push;
        hit = true; hnx = nx; hnz = nz; ref = b;
      }
    }

    // 3. Circles (tree trunks, poles)
    const cIds = this._queryGrid(this._cirGrid, x - radius, z - radius, x + radius, z + radius);
    for (const idx of cIds) {
      const c = this.circles[idx];
      if (c.lv ? !(y >= c.lv[0] && y < c.lv[1]) : low) continue;
      if (over && !c.lv && c.top <= y + over) continue;
      const dx = x - c.x, dz = z - c.z;
      const minD = radius + c.r;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        const nx = d > 1e-5 ? dx / d : 1;
        const nz = d > 1e-5 ? dz / d : 0;
        const push = minD - d;
        x += nx * push;
        z += nz * push;
        hit = true; hnx = nx; hnz = nz; ref = c;
      }
    }

    return { x, z, hit, nx: hnx, nz: hnz, ref };
  }

  // Returns true if point (x, z) is inside any building footprint (for _snap_targets_outside)
  isInsideBuilding(x, z, margin = 0.6) {
    const pIds = this._queryGrid(this._polyGrid, x - margin, z - margin, x + margin, z + margin);
    for (const idx of pIds) {
      const p = this.polys[idx];
      if (x + margin < p.minX || x - margin > p.maxX || z + margin < p.minZ || z - margin > p.maxZ) continue;
      if (pointInPolygon(x, z, p.ring)) return true;
    }
    return false;
  }

  snapOutside(x, z) {
    if (!this.isInsideBuilding(x, z, 0.2)) return [x, z];
    const r = this.resolveCircle(x, z, 1.4);
    if (!this.isInsideBuilding(r.x, r.z, 0.2)) return [r.x, r.z];
    // Spiral search fallback up to 24m
    for (let rad = 2; rad <= 24; rad += 2) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const tx = x + Math.cos(a) * rad;
        const tz = z + Math.sin(a) * rad;
        if (!this.isInsideBuilding(tx, tz, 0.8)) return [tx, tz];
      }
    }
    return [x, z];
  }

  // Fast camera wall occlusion raycast (steps along 3D segment against building footprints).
  cameraClearDist(ox, oy, oz, dx, dy, dz, maxDist) {
    const step = 0.45;
    for (let t = 0.6; t <= maxDist; t += step) {
      const x = ox + dx * t;
      const y = oy + dy * t;
      const z = oz + dz * t;
      const gy = this.groundHeight(x, z, y);
      if (y < gy + 0.3) return Math.max(0.8, t - 0.35);
      const pIds = this._queryGrid(this._polyGrid, x, z, x, z);
      for (const idx of pIds) {
        const p = this.polys[idx];
        if (y > p.top + 0.3 || y < -1.2 || x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
        if (pointInPolygon(x, z, p.ring)) return Math.max(0.9, t - 0.35);
      }
    }
    return maxDist;
  }
}
