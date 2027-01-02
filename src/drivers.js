import * as THREE from 'three';
import { clamp, lerp } from './config.js';
import { shunt, weigh } from './impact.js';

// How a driver of life.js minds everybody who is not traffic: the player (car, moped, on foot) and people on a crossing.
// Follows a moving one, stops for a standing one, loses patience, honks, goes round; reacts to being hit. Mixed into StreetLife.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const PEOPLE_R = 90;      // m from the player: further away nobody sees who yields

export const Drivers = {
  // everybody a driver may meet this frame: { x, z, vx, vz, len, wid, yaw, foot }
  _roadUsers(dt, fp, pc) {
    const out = [], car = this.playerCarRef;
    if (car?.position) out.push({ id: 'car', x: pc.x, y: pc.y, z: pc.z, vx: car.vx || 0, vz: car.vz || 0, len: 4.9, wid: 1.85, yaw: car.yaw || 0 });
    const was = this._fpWas ??= { x: fp.x, z: fp.z, vx: 0, vz: 0 };
    const k = dt > 0 ? 1 / dt : 0, d = Math.hypot(fp.x - was.x, fp.z - was.z);
    was.vx = d < 5 ? lerp(was.vx, (fp.x - was.x) * k, 0.2) : 0; was.vz = d < 5 ? lerp(was.vz, (fp.z - was.z) * k, 0.2) : 0;
    was.x = fp.x; was.z = fp.z;
    if (Math.hypot(fp.x - pc.x, fp.z - pc.z) > 1) out.push({ id: 'me', x: fp.x, y: fp.y, z: fp.z, vx: was.vx, vz: was.vz, len: 0.9, wid: 0.9, yaw: 0, foot: true });
    // parked cars that were knocked onto the road
    for (const o of this.loose?.moved || []) if ((o.x - fp.x) ** 2 + (o.z - fp.z) ** 2 < 14400) out.push({ id: o, x: o.x, y: 0, z: o.z, vx: o.vx, vz: o.vz, len: o.hl * 2, wid: o.hw * 2, yaw: o.yaw });
    for (const p of this.crowd?.peds || []) {
      if (!p.e?.road || p.mode !== 'walk' || (p.x - fp.x) ** 2 + (p.z - fp.z) ** 2 > PEOPLE_R * PEOPLE_R) continue;
      const go = p.pauseT > 0 ? 0 : p.speed * (p.fwd ? 1 : -1);
      out.push({ id: p, x: p.x, y: p.y, z: p.z, vx: p.e.ux * go, vz: p.e.uz * go, len: 0.6, wid: 0.6, yaw: 0, foot: true, ped: true });
    }
    return out;
  },

  // the nearest of them in the way of c: [gap, speed along my way, who]
  _userAhead(c, px, pz, fx, fz, users) {
    let gap = Infinity, v = 0, who = null;
    const p = c.pass;
    for (const u of users) {
      const dx = u.x - px, dz = u.z - pz, ah = dx * fx + dz * fz;
      if (ah < -1 || ah > 45 || Math.abs((u.y || 0) - c.y) > 3.3 || dx * dx + dz * dz > 2025) continue;
      const co = u.foot ? 1 : Math.abs(Math.cos(u.yaw - c.yaw)), si = u.foot ? 0 : Math.abs(Math.sin(u.yaw - c.yaw));
      const w = 0.5 * (c.width + co * u.wid + si * u.len) + (u.foot ? 0.45 : 0.2);
      let la = dx * fz - dz * fx;                       // to my left
      const vl = u.vx * fz - u.vz * fx, vf = u.vx * fx + u.vz * fz;
      const g = ah - 0.5 * (c.len + co * u.len + si * u.wid);
      if (g < -0.5 * c.len) continue;                   // beside me, not ahead
      if (p?.id === u.id) la -= p.side * Math.max(0, Math.abs(c.latT) - Math.abs(c.lat));   // where I shall be when I get there
      // someone who walks or drives across: where will they be when I arrive?
      const t = clamp(g / Math.max(c.v, 2.5), 0, u.ped ? 3 : 1.2), lt = la + vl * t;
      const now = Math.abs(la) < w, then = Math.abs(lt) < w + (u.ped ? 1.1 : 0) || (la * lt < 0);
      if (!now && !(then && Math.abs(vl) > 0.4)) continue;
      if (now && Math.abs(vl) > 0.8 && Math.abs(lt) > w + 0.6 && la * vl > 0 && g > 4) continue;            // will be gone
      const keep = Math.abs(vf) > 0.5 ? 0.3 : (u.foot ? 0.6 : 2.2);                          // room to steer round it later
      const q = Math.max(0.05, g - keep);
      if (q < gap) { gap = q; v = Math.max(0, vf); who = u; }
    }
    return [gap, v, who];
  },

  // Patience: a horn first, then round it if there is room
  _temper(c, who, gap, dt) {
    if (c.pass) {
      const p = c.pass;
      p.t += dt;
      const gone = c.s - p.s;
      if (gone > p.len || p.t > 14 || c.lane !== p.lane) { c.latT = 0; c.pass = null; c.calm = 1.5; }
      return;
    }
    if (!who || c.v > 0.7 || gap > 5) { c.anger = Math.max(0, (c.anger || 0) - dt); return; }
    c.anger = (c.anger || 0) + dt;
    const T = c.nerve;                                   // 1.5 s for the hot ones, 5 s for the calm
    if (!who.ped && c.anger > T && this._now > (c.hornAt || 0)) {
      this.onHorn?.(c, c.anger > T * 3);
      c.hornAt = this._now + lerp(3, 8, this.rng.next());
    }
    if (!who.ped && !c.bez && !c.res && c.anger > T + 1.2 && (c.tryAt || 0) < this._now) {
      c.tryAt = this._now + 0.7;
      this._goRound(c, who);
    }
  },

  _goRound(c, u) {
    const [x0, z0, dx, dz] = this._lanePoint(c.lane, c.s), total = this.laneLen[c.lane].at(-1);
    const co = u.foot ? 1 : Math.abs(Math.cos(u.yaw - c.yaw)), si = u.foot ? 0 : Math.abs(Math.sin(u.yaw - c.yaw));
    const uw = co * u.wid + si * u.len, ul = co * u.len + si * u.wid;
    const ah = (u.x - x0) * dx + (u.z - z0) * dz, la = (u.x - x0) * dz - (u.z - z0) * dx, len = ah + 0.5 * (ul + c.len) + 1.5;
    if (c.s + len + 6 > total) return;                   // too close to the junction
    for (const side of [1, -1]) {                        // left first
      const off = la + side * (0.5 * (uw + c.width) + 0.55);
      if (off * side < 0 || Math.abs(off) > 4.2) continue;
      if (side < 0 && !(this.lanes[c.lane].nbr || []).some((n) => { const q = this._lanePoint(n, this._project(n, x0, z0)); return (q[0] - x0) * dz - (q[1] - z0) * dx < -1.5; }) && off < -1.2) continue;   // to the right is the kerb
      let ok = true;
      for (let s = 3; s < len + 3 && ok; s += 2) {
        const [x, z, ax, az] = this._lanePoint(c.lane, c.s + s), X = x + az * off, Z = z - ax * off;
        const e = side * c.width * 0.5;
        if (this.physics && (this.physics.groundHeight(X + az * e, Z - ax * e, c.y) - this.physics.groundHeight(x, z, c.y) > 0.05 || this.physics.isInsideBuilding(X, Z, 1.0))) ok = false;
      }
      for (const o of this._nb || this.cars) {
        if (!ok) break;
        if (o === c || o.lane < 0 || Math.abs(o.y - c.y) > 3.3) continue;
        const rx = o.node.position.x - x0, rz = o.node.position.z - z0, a = rx * dx + rz * dz, l = rx * dz - rz * dx;
        if (Math.abs(l - off) > 0.5 * (o.width + c.width) + 0.5) continue;
        const same = Math.cos(o.yaw - Math.atan2(dx, dz));
        // nobody there now, nobody coming from ahead, nobody faster from behind
        if (a > -c.len && a < len + o.len || (same < 0 && a > 0 && a < len + 8 + o.v * 6) || (same > 0 && a < 0 && a > -(6 + o.v * 2.5))) ok = false;
      }
      if (!ok) continue;
      c.latT = off;
      c.pass = { id: u.id, side, s: c.s, len, lane: c.lane, t: 0 };
      c.wait = 0; c.anger = 0;
      return;
    }
  },

  // The marshrutka: somebody waves by the kerb or wants out, so it pulls over wherever it happens to be, stands there with the
  // hazards on and pushes back in. Returns { off, v }: how far aside and how fast at most, or null while it just drives.
  _fare(c, px, pz, fx, fz, dt) {
    const f = c.fare;
    if (f) {
      if (c.bez || c.pass || c.lane !== f.lane) { c.fare = null; c.fareT = 8; return null; }
      const left = f.s - c.s;
      f.t += dt;
      if (!f.stand) {
        if (left < 0.7 || (c.v < 0.3 && left < 3)) { f.stand = true; c.wait = f.wait; c.hazard = this._now + f.wait + 0.8; }
        else if (f.t > 20) { c.fare = null; c.fareT = 6; return null; }
      } else if (!(c.wait > 0)) {
        // lets the nearest one from behind go by, but not for long
        const [x, z] = this._lanePoint(c.lane, c.s), [g, o] = this._follower(c, x, z, fx, fz, 1.4);
        if (o && g < 3 + o.v * 1.5 && o.v > 1 && f.t < 22) c.wait = 0.4;
        else { c.fare = null; c.fareT = 15 + 30 * this.rng.next(); return null; }
      }
      return { off: left < 24 ? f.off : 0, v: Math.max(0.8, Math.sqrt(3 * Math.max(0, left))) };
    }
    c.fareT -= dt;
    if (c.bez || c.res || c.pass || c.kick || c.v < 4 || (c.fareTry || 0) > this._now) return null;
    c.fareTry = this._now + 0.6;
    const brake = Math.max(12, (c.v * c.v) / 3 + 5);
    let ahead = c.fareT <= 0 ? brake : 0;
    if (!ahead && c.fareT < 25) for (const [bx, bz] of this.busStops) {      // a bus stop is worth a look earlier
      const dx = bx - px, dz = bz - pz, ah = dx * fx + dz * fz, right = dz * fx - dx * fz;
      if (ah > brake && ah < 38 && right > 1.5 && right < 9.5) { ahead = ah; break; }
    }
    const total = this.laneLen[c.lane].at(-1), s = c.s + ahead;
    if (!ahead || s + 25 > total || this.signals?.stopDistance(px, pz, fx, fz) < 45) return null;
    if (this.signals?.boxAhead(px, pz, fx, fz, ahead + 10) || this._boxAhead(px, pz, fx, fz, ahead + 10)) return null;
    const near = (this.lanes[c.lane].nbr || []).map((n) => { const q = this._lanePoint(n, this._project(n, px, pz)), p = this._lanePoint(c.lane, c.s); return (q[0] - p[0]) * p[3] - (q[1] - p[1]) * p[2]; });
    if (near.some((l) => l < -1.5)) return null;                              // not from the second row
    const off = this._kerbRoom(c, s);
    if (off > -0.9 && !near.some((l) => l > 1.5)) return null;               // nobody could get past
    c.fare = { lane: c.lane, s, off, t: 0, stand: false, wait: 3 + 3.5 * this.rng.next() };
    return null;
  },

  // how far to the right of its lane c can stand around s: up to the kerb, a parked car or a post (0 .. -3.4)
  _kerbRoom(c, s) {
    const h = c.width * 0.5;
    let best = 0;
    for (let off = -0.2; off >= -3.4; off -= 0.2) {
      for (let k = -9; k <= c.len * 0.5 + 1; k += 1.5) {
        const [x, z, dx, dz] = this._lanePoint(c.lane, s + k), o = off * Math.min(1, (k + 10) / 6), X = x + dz * o, Z = z - dx * o;   // coming in at a slant
        const e = h + 0.2, up = this.physics ? this.physics.groundHeight(X - dz * e, Z + dx * e, c.y) - this.physics.groundHeight(x, z, c.y) : 0;
        if (Math.abs(up) > 0.05 || this.physics?.resolveCircle(X, Z, h + 0.1, c.y).hit) return best;
      }
      best = off;
    }
    return best;
  },

  // Nose to side, each waiting for the other: the one with less right to go reverses a couple of metres
  _backOff(c, fx, fz, dt) {
    if (!(c.back > 0)) {
      const o = c.by;
      if (!o || c.stuck < 3 || c.res || c.kick || c.s < 5 || this._now - c.byAt > 1 || o.stuck < 2 || o.lane < 0 || (o.back || 0) > 0 || (c.backAt || 0) > this._now) return false;
      if (!(o.res || o.bez) && this.cars.indexOf(o) > this.cars.indexOf(c)) return false;
      c.backAt = this._now + 6; c.back = 2.6;
    }
    const p = c.node.position;
    for (const o of this._nb || this.cars) {
      if (o === c || o.lane < 0 || Math.abs(o.y - c.y) > 3.3) continue;
      const dx = o.node.position.x - p.x, dz = o.node.position.z - p.z, a = -(dx * fx + dz * fz);
      if (a > 0 && a < 0.5 * (c.len + o.len) + 0.6 && Math.abs(dx * fz - dz * fx) < 0.5 * (c.width + o.width)) { c.back = 0; return false; }
    }
    const d = Math.min(c.back, 1.3 * dt);
    c.back -= d; c.s = Math.max(0, c.s - d); c.v = 0;
    const [x, z, dx, dz] = this._lanePoint(c.lane, c.s);
    this._pose(c, x + dz * c.lat, z - dx * c.lat, dx, dz, true);
    if (c.back <= 0) c.wait = Math.max(c.wait, 1.2);
    return true;
  },

  // The cars of the traffic as bodies for impact.js: near (x, z) on the same level
  bodies(x, z, R, y, out = []) {
    for (const c of this.cars) {
      if (c.lane < 0 || !c.node.visible || Math.abs(c.y - y) > 3.3) continue;
      const p = c.node.position, r = R + c.len / 2; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) out.push(this._body(c));
    }
    return out;
  },

  _body(c) {
    const p = c.node.position, s = Math.sin(c.yaw), z = Math.cos(c.yaw), k = c.kick; let b = c.body;
    if (!b) {
      const m = weigh(c.fleet?.info?.kg, c.len, c.width, c.fleet?.info?.height, c.bus);
      b = c.body = { c, m, i: (m * (c.len ** 2 + c.width ** 2)) / 12, hw: c.width / 2 - 0.04, hl: c.len / 2 - 0.02 };
      b.shift = (dx, dz) => { const q = this._kick(c); q.x += dx; q.z += dz; c.node.position.x += dx; c.node.position.z += dz; b.x += dx; b.z += dz; };
      b.struck = (jx, jz, x0, z0, v, quiet) => this._struck(c, b, jx, jz, x0, z0, v, quiet);
    }
    b.x = p.x; b.z = p.z; b.yaw = c.yaw; b.vx = s * c.v + (k?.vx || 0); b.vz = z * c.v + (k?.vz || 0); b.va = k?.va || 0;
    return b;
  },

  _kick(c) { return (c.kick ??= { x: 0, z: 0, a: 0, vx: 0, vz: 0, va: 0 }); },

  // An impulse (N·s) at a point: a light touch only changes the speed, a blow tears the car off its lane and it slides where it was thrown.
  // Then the driver stands with the hazards on, honks, and drives back onto the lane.
  _struck(c, b, jx, jz, x, z, v, quiet) {
    const dx = jx / b.m, dz = jz / b.m, dv = Math.hypot(dx, dz), s = Math.sin(c.yaw), n = Math.cos(c.yaw), along = dx * s + dz * n;
    if (dv < 0.8 && !c.kick) c.v = Math.max(0, c.v + along);
    else {
      const k = this._kick(c), f = dv > 1.6 || k.off ? 1 : 0;              // the wheels have lost the road: all of its speed is a slide now
      if (f) { k.vx += s * c.v; k.vz += n * c.v; c.v = 0; k.off = true; }
      k.vx += dx; k.vz += dz; k.va = clamp(k.va + ((z - b.z) * jx - (x - b.x) * jz) / b.i, -5, 5);
      const q = Math.hypot(k.vx, k.vz); if (q > 24) { k.vx *= 24 / q; k.vz *= 24 / q; }
      b.vx = s * c.v + k.vx; b.vz = n * c.v + k.vz; b.va = k.va;
    }
    if (c.sus) { c.sus.vp -= along * 0.10; c.sus.vr += (dx * n - dz * s) * 0.13; }     // rocks on its springs
    if (!(c.touchT > this._now)) c.wait = Math.max(c.wait, 0.8);          // one pause per touch, or it would stand there for ever
    c.touchT = this._now + 6;
    if (v > 11 && (x - b.x) * s + (z - b.z) * n > c.len * 0.2) c.steam = this._now + 16 + 12 * this.rng.next();      // a real blow: the radiator is gone, it stands there steaming (main.js)
    if (v > 2.2 && this._now > (c.hurtAt || 0)) {
      c.hurtAt = this._now + 6;
      c.hazard = this._now + 6 + 4 * this.rng.next();
      c.wait = Math.max(c.wait, 3 + 3 * this.rng.next());
      if (!quiet || this.rng.next() < 0.4) this.onHorn?.(c, true);
    }
  },

  _kickStep(c, dt) {
    const k = c.kick;
    if (!k) return;
    const v = Math.hypot(k.vx, k.vz), ice = 1 - 0.6 * (this.shared?.uSnow?.value || 0) * (1 - 0.3 * (this.shared?.uWetness?.value || 0));
    if (v > 0.8) {      // on its way it meets others
      const b = this._body(c), O = this._others ??= []; O.length = 0;
      shunt(b, this.physics, c.y, this.bodies(b.x, b.z, 3, c.y, O), c.y > -1 ? this.loose : null, this.onKnock);
    }
    const w = Math.hypot(k.vx, k.vz), f = Math.max(0, 1 - ((c.bus ? 5.5 : 6.6) * ice * dt) / Math.max(w, 1e-3)), g = Math.max(0, 1 - (4.2 * ice * dt) / Math.max(Math.abs(k.va), 1e-3));
    k.x += k.vx * dt; k.z += k.vz * dt; k.a += k.va * dt; k.vx *= f; k.vz *= f; k.va *= g;
    // what it slid along the lane is simply way made
    if (!c.bez && c.tail && Math.abs(k.a) < 2) {
      const s = Math.sin(c.tail.yaw), n = Math.cos(c.tail.yaw), a = k.x * s + k.z * n, to = clamp(c.s + a, 0.5, Math.max(0.5, this.laneLen[c.lane].at(-1) - 0.4)), d = to - c.s;
      c.s = to; k.x -= s * d; k.z -= n * d;
    }
    const d = Math.hypot(k.x, k.z);
    if (d > 8) { k.x *= 8 / d; k.z *= 8 / d; }
    k.a = clamp(wrap(k.a), -2.6, 2.6);
    if (w < 0.3) k.off = false;
    // the way back to the lane is driven, not slid
    const b = Math.exp(-c.v * dt * 0.22);
    k.x *= b; k.z *= b; k.a *= Math.exp(-c.v * dt * 0.35);
    if (w < 0.05 && d < 0.02 && Math.abs(k.a) < 0.01) c.kick = null;
  },

  // Position from the lane; the rear axle is dragged behind it like a real one, so the tail follows and never slides
  _pose(c, x, z, dx, dz, jump) {
    const L = Math.max(1, c.len * 0.29), t = c.tail;
    if (jump || !t || Math.hypot(x - t.x, z - t.z) > L * 2.5) c.tail = { x: x - dx * L, z: z - dz * L, yaw: Math.atan2(dx, dz) };
    else {
      const ex = x - t.x, ez = z - t.z, d = Math.hypot(ex, ez) || 1;
      if (Math.abs(d - L) > 1e-5) { t.x = x - (ex / d) * L; t.z = z - (ez / d) * L; }
      t.yaw = Math.atan2(ex, ez);
    }
    const k = c.kick;
    c.yaw = c.tail.yaw + (k?.a || 0);
    // the level it drives on; _ride() then puts the wheels on the exact surface
    const X = x + (k?.x || 0), Z = z + (k?.z || 0), low = this.lanes[c.lane]?.low && this.physics?.under;
    c.y = low && low.inside(X, Z) ? low.bottom(X, Z) : 0;
    c.node.position.set(X, c.y + c.ground, Z);
    c.node.rotation.y = c.yaw;
  },

  // Slow down in time: the end of the lane with a turn behind it, and bends on the way
  _aheadLimit(c) {
    const total = this.laneLen[c.lane].at(-1), left = total - c.s;
    let v = Infinity;
    for (const a of [0, 9, 20, 34]) if (a < left) v = Math.min(v, Math.sqrt(this._curveLimit(c.lane, c.s + a) ** 2 + 2 * 1.9 * a));
    if (left < 45) {
      if (c.nextOf !== c.lane) { c.nextOf = c.lane; c.next = this._pickNext(c.lane); }
      if (c.next >= 0) {
        const k = `${c.lane}>${c.next}`, t = this._turnV.get(k) ?? this._turnInfo(c.lane, c.next, k);
        v = Math.min(v, Math.sqrt(t.v * t.v + 2 * 1.9 * left));
        c.sig = left < 32 ? t.side : 0;
      }
    } else c.sig = 0;
    return v;
  },

  _turnInfo(li, nl, key) {
    const a = this._lanePoint(li, 1e9), t = this._turn(li, nl), b = this._lanePoint(nl, t.at + 2);
    const ang = Math.acos(clamp(a[2] * b[2] + a[3] * b[3], -1, 1)), left = a[3] * b[2] - a[2] * b[3];
    const r = ang > 0.12 ? t.g / (2 * Math.sin(ang / 2)) : 1e3;
    const out = { v: clamp(Math.sqrt(2.6 * r), 3.4, 20), side: ang > 0.5 ? Math.sign(left) : 0 };
    this._turnV.set(key, out);
    return out;
  },

  // Indicators and brake lights: one instanced sheet of soft glows for all cars near the camera. Each glow lies on the
  // body of its model, found once per model with a ray; where a ray misses there is no lamp.
  _lampSpots(c) {
    const ray = new THREE.Raycaster(), inv = new THREE.Matrix4(), out = [];
    c.node.updateMatrixWorld(true);
    inv.copy(c.node.matrixWorld).invert();
    const y = c.bus ? 0.95 : c.exotic ? 0.62 : 0.78, w = c.width * 0.5, up = new THREE.Vector3(0, 1, 0);
    const spot = (l, h, back, kind) => {
      for (const k of [1, 0.93, 0.86, 0.78]) {
        const o = new THREE.Vector3(l * k, h, back ? -c.len : c.len), d = new THREE.Vector3(0, 0, back ? 1 : -1);
        ray.set(o.applyMatrix4(c.node.matrixWorld), d.transformDirection(c.node.matrixWorld));
        const hit = ray.intersectObject(c.vis, true)[0];
        if (!hit?.face) continue;
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(inv), p = hit.point.clone().applyMatrix4(inv);
        if ((back ? -n.z : n.z) < 0.35 || Math.abs(p.z) < c.len * 0.36) continue;       // grazing, or through a gap in the body
        const m = new THREE.Matrix4().lookAt(n, new THREE.Vector3(), up);
        m.setPosition(p.addScaledVector(n, 0.02));
        out.push({ m, kind, side: Math.sign(l) });
        return;
      }
    };
    for (const e of [1, -1]) {
      spot(e * (w - 0.24), y - 0.04, false, 0);
      spot(e * (w - 0.2), y + 0.08, true, 0);
      spot(e * (w - 0.34), y + 0.1, true, 1);
    }
    return out;
  },

  _lampSetup() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff'); r.addColorStop(0.28, 'rgba(255,255,255,0.75)'); r.addColorStop(0.6, 'rgba(255,255,255,0.16)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const im = this.lampIm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.18), mat, this.cars.length * 6);
    im.name = 'TrafficLamps'; im.frustumCulled = false; im.count = 0; im.renderOrder = 6;
    im.setColorAt(0, new THREE.Color());
    this.group.add(im);
    this._lm = new THREE.Matrix4(); this._lampOf = new Map();
    this._lc = [new THREE.Color(2.4, 0.95, 0.05), new THREE.Color(2.2, 0.06, 0.03)];
  },

  _lampStep() {
    const im = this.lampIm;
    if (!im) return;
    let n = 0;
    for (const c of this.cars) {
      if (c.lane < 0 || c.far || !c.node.visible) continue;
      const hz = c.hazard > this._now, on = (this._now * 1.5 + c.vmax) % 1 < 0.5;
      const side = c.side = c.pass ? Math.sign(c.latT) : c.fare ? -1 : Math.abs(c.lat) > 0.8 ? -Math.sign(c.lat) : (c.sig || 0);
      const blink = on && (hz || (side && c.style > 0.12));
      if (!blink && !c.braking) continue;
      c.node.updateMatrix();
      for (const q of this._lampOf.get(c.model)) {
        if (q.kind ? !c.braking : !(blink && (hz || q.side === side))) continue;
        im.setMatrixAt(n, this._lm.multiplyMatrices(c.node.matrix, q.m)); im.setColorAt(n++, this._lc[q.kind]);
      }
    }
    im.count = n;
    if (n) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
  },
};
