import * as THREE from 'three';
import { clamp, lerpAngle } from './config.js';
import { getCarShadowParts } from './cars.js';
import { weigh } from './impact.js';

// Cars with a mind of their own among the traffic: police and the wedding. They follow a line of points and push through.
export class RoadCars {
  constructor({ scene, physics, nav, life, carLib }) { Object.assign(this, { scene, physics, nav, life, carLib }); this.cars = []; this.self = null; }

  // lv: 0 the finest, for cars seen from two metres
  model(names, hex, lv = 1) {
    const e = names.map((n) => this.carLib.find((c) => c.name === n)).find((c) => c?.farParts?.length) || this.carLib.find((c) => !c.isBus && !c.sign && c.farParts?.length);
    const g = new THREE.Group(), parts = (e.fleet && e.levels?.[lv]?.parts) || e.heroParts || e.farParts, col = new THREE.Color(hex), id = new THREE.Matrix4();
    for (const p of parts) {
      const m = new THREE.InstancedMesh(p.geometry, p.material, 1); m.setMatrixAt(0, id); m.setColorAt(0, col);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m);
    }
    const s = getCarShadowParts(), sh = new THREE.Mesh(s.geo, s.mat); sh.position.y = 0.02; g.add(sh);
    return { g, e, len: e.length || 4.7, wid: Math.min(2.05, e.width || 1.85), hgt: e.height || 1.5 };
  }

  add(names, hex, x, z, yaw) {
    const c = { ...this.model(names, hex), x, z, yaw, v: 0, path: [], i: 0, stuck: 0, back: 0, jams: 0 };
    this.scene.add(c.g); this.cars.push(c); this.pose(c, 1);
    return c;
  }

  // a body made elsewhere (rescue.js): { g, len, wid, hgt, kg }
  adopt(o, x, z, yaw) { const c = { ...o, e: { fleet: { info: { kg: o.kg } } }, x, z, yaw, v: 0, path: [], i: 0, stuck: 0, back: 0, jams: 0 }; this.scene.add(c.g); this.cars.push(c); this.pose(c, 1); return c; }

  remove(c) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); this.scene.remove(c.g); }

  pose(c, dt) {
    const y = this.physics.groundHeight(c.x, c.z);
    c.y = c.y === undefined ? y : c.y + (y - c.y) * Math.min(1, dt * 12);
    c.g.position.set(c.x, c.y, c.z); c.g.rotation.set(0, c.yaw, 0);
  }

  // as bodies for impact.js: a blow slows them, throws them sideways and turns them, then they catch themselves
  bodies(x, z, R, out) {
    for (const c of this.cars) {
      const r = R + c.len / 2; if (c === this.self || (c.x - x) ** 2 + (c.z - z) ** 2 > r * r) continue;
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), m = weigh(c.e.fleet?.info?.kg, c.len, c.wid, c.hgt), b = c.body ??= {
        m, i: (m * (c.len ** 2 + c.wid ** 2)) / 12, hw: c.wid / 2 - 0.04, hl: c.len / 2 - 0.02, shift: (dx, dz) => { c.x += dx; c.z += dz; b.x += dx; b.z += dz; },
        struck: (jx, jz, px, pz, v) => { const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), dx = jx / m, dz = jz / m; c.v += dx * sn + dz * cs; c.slip = clamp((c.slip || 0) + dx * cs - dz * sn, -14, 14); c.spin = clamp((c.spin || 0) + ((pz - c.z) * jx - (px - c.x) * jz) / b.i, -4, 4); c.touched = v; b.vx += dx; b.vz += dz; },
      };
      b.x = c.x; b.z = c.z; b.yaw = c.yaw; b.vx = s * c.v + k * (c.slip || 0); b.vz = k * c.v - s * (c.slip || 0); b.va = c.spin || 0; out.push(b);
    }
    return out;
  }

  // others run into them the way they run into traffic
  resolve(res, x, z, r, vx, vz) {
    for (const c of this.cars) {
      if (c === this.self || (res.x - c.x) ** 2 + (res.z - c.z) ** 2 > 30) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), cr = c.wid / 2, h = c.len / 2 - cr;
      for (const o of [-h, 0, h]) {
        const dx = res.x - c.x - fx * o, dz = res.z - c.z - fz * o, d = Math.hypot(dx, dz), R = cr + r;
        if (d >= R || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d, rel = -((vx - fx * c.v) * nx + (vz - fz * c.v) * nz);
        res.x += nx * (R - d); res.z += nz * (R - d); res.nx = nx; res.nz = nz; res.hit = true; res.impact = Math.max(res.impact || 0, rel);
        c.touched = rel; c.v *= rel > 1 ? 0.8 : 1;
      }
    }
    return res;
  }

  // through the lanes, against the traffic too when that is shorter: these drivers do not care
  route(fx, fz, tx, tz) {
    const D = this.nav.drive;
    if (!this.both || this.both.pts.length !== D.pts.length) {
      const adj = D.adj.map((a) => a.slice());
      D.adj.forEach((a, i) => { for (const e of a) if (!D.adj[e[0]].some((x) => x[0] === i)) { const r = e.slice(); r[0] = i; r[1] *= 1.25; adj[e[0]].push(r); } });
      this.both = Object.assign(Object.create(Object.getPrototypeOf(D)), D, { adj });
    }
    const mid = this.both.astar(D.closest(fx, fz), D.closest(tx, tz));
    // no turning back to the first point when the second one is as near
    while (mid.length > 2 && Math.hypot(mid[1][0] - fx, mid[1][1] - fz) < Math.hypot(mid[1][0] - mid[0][0], mid[1][1] - mid[0][1]) + 1) mid.shift();
    return [[fx, fz], ...mid, [tx, tz]];
  }

  // along c.path at up to `want` m/s; target: an own aim instead of the path
  drive(c, dt, want, target = null) {
    let aim = target;
    if (!aim) {
      const P = c.path; if (!P.length) { c.v *= Math.exp(-2 * dt); this.pose(c, dt); return; }
      const look = 4.5 + c.v * 0.45;
      while (c.i < P.length - 1 && Math.hypot(P[c.i][0] - c.x, P[c.i][1] - c.z) < look) c.i++;
      aim = P[c.i];
      c.end = c.i === P.length - 1 && Math.hypot(aim[0] - c.x, aim[1] - c.z) < 7;
    }
    let turn = Math.atan2(aim[0] - c.x, aim[1] - c.z) - c.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const back = c.back > 0; c.back -= dt; c.pass = (c.pass || 0) - dt;
    if (back) c.v = Math.max(-5, c.v - 9 * dt);
    else { const vw = Math.min(want, 5 + 13 * Math.max(0, 1 - Math.abs(turn) * 1.1)); c.v = c.v < vw ? Math.min(vw, c.v + 6.5 * dt) : Math.max(vw, c.v - 11 * dt); }
    const rate = clamp(turn * 3.2, -1, 1) * Math.min(1.7, Math.abs(c.v) * 0.24) * (back ? -1 : 1);
    c.yaw += rate * dt; c.g.rotation.z = -rate * c.v * 0.006;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), x0 = c.x, z0 = c.z, h = c.len / 2 - 0.9;
    const slip = c.slip || 0; let x = c.x + (fx * c.v + fz * slip) * dt, z = c.z + (fz * c.v - fx * slip) * dt;
    if (slip || c.spin) { c.yaw += c.spin * dt; const f = Math.max(0, 1 - (6.5 * dt) / Math.max(Math.abs(slip), 1e-3)), g = Math.max(0, 1 - (4.5 * dt) / Math.max(Math.abs(c.spin), 1e-3)); c.slip = slip * f; c.spin *= g; }
    this.self = c;
    for (const o of [h, -h]) {
      const px = x + fx * o, pz = z + fz * o;
      const w = this.physics.resolveCircle(px, pz, 0.85, 0), l = c.pass > 0 ? w : this.life.resolveDynamic(w.x, w.z, 0.9, fx * c.v, fz * c.v, o > 0 ? 'soft' : false, 0);       // 'soft': people step aside, nobody is thrown and blamed on him
      const ex = l.x - px, ez = l.z - pz;
      if (ex || ez) { x += ex * 0.8; z += ez * 0.8; const s = (Math.cos(c.yaw) * ex - Math.sin(c.yaw) * ez) * Math.sign(o); c.yaw += clamp(s * 0.12, -0.04, 0.04); }
    }
    this.self = null;
    c.x = x; c.z = z;
    const real = ((x - x0) * fx + (z - z0) * fz) / dt;
    if (Math.abs(real) < Math.abs(c.v)) c.v += (real - c.v) * Math.min(1, 9 * dt);
    c.stuck = !back && want > 3 && c.v < 1 ? c.stuck + dt : 0;
    // jammed in a queue for the second time: squeezes through
    if (c.stuck > 1.1) { c.stuck = 0; if (++c.jams % 2 === 0) c.pass = 3; c.back = 0.9 + Math.random() * 0.5; }
    this.pose(c, dt);
  }

  // exactly along a trail, `gap` metres behind its head
  follow(c, trail, gap, dt) {
    let acc = 0;
    for (let i = trail.length - 1; i > 0; i--) {
      const a = trail[i], b = trail[i - 1], l = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (acc + l >= gap) {
        const k = (gap - acc) / (l || 1), x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k;
        c.v = Math.hypot(x - c.x, z - c.z) / dt; c.x = x; c.z = z; c.yaw = lerpAngle(c.yaw, Math.atan2(a[0] - b[0], a[1] - b[1]), Math.min(1, dt * 7)); break;
      }
      acc += l;
    }
    this.pose(c, dt);
  }

  // a node of the road `dist` metres from (x, z), nearest to the direction yaw
  spot(x, z, yaw, dist) {
    let best = null, bs = -1e9;
    for (let k = 0; k < 12; k++) {
      const a = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, n = this.nav.closestDriveNode(x + Math.sin(a) * dist, z + Math.cos(a) * dist, 0), d = Math.hypot(n.x - x, n.z - z);
      const s = -Math.abs(d - dist) - k * 3;
      if (d > dist * 0.6 && s > bs) { bs = s; best = n; }
    }
    return best;
  }
}
