import * as THREE from 'three';
import { clamp } from './config.js';
import { seat } from './chassis.js';

// Crashes. Every car is a body with its own outline, weight and moment of inertia: a blow is an impulse at the place of the touch,
// it slows one, throws the other and turns both. A bus hardly notices a Camry, a Camry is thrown about by a G-class, a parked
// car gives way with its handbrake on. Flat world: x, z in metres, yaw = 0 looks along +z, SI units.
const MU = 0.38;                                     // metal along metal
const bounce = (v) => clamp(0.26 - v * 0.018, 0.05, 0.26);      // a parking bump springs back, a real crash is swallowed by the bodywork

// what a car weighs: known for those of the fleet, by its size for the rest
export const weigh = (kg, len, wid, hgt, bus) => kg || (bus ? 1150 * len : clamp(118 * len * wid * Math.min(hgt || 1.5, 1.9), 750, 3500));

// The outline at the height of the bumpers, read off the model itself: half width without the mirrors, both ends, how much the
// nose and the tail narrow towards the corners.
export function outline(info, geos) {
  const L = info.length / 2, S = { w: 0, f: -9, b: 9, wf: 0, wb: 0 }, each = (fn) => { for (const g of geos) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.22 && y < 0.82) fn(Math.abs(p.getX(i)), p.getZ(i)); } } };
  each((x, z) => { S.w = Math.max(S.w, x); S.f = Math.max(S.f, z); S.b = Math.min(S.b, z); });
  if (S.w < 0.5) return { w: info.width / 2 - 0.05, f: L - 0.02, b: -L + 0.02, wf: info.width / 2 - 0.15, wb: info.width / 2 - 0.1 };
  each((x, z) => { if (z > S.f - 0.3) S.wf = Math.max(S.wf, x); if (z < S.b + 0.3) S.wb = Math.max(S.wb, x); });
  S.wf = clamp(S.wf, S.w * 0.66, S.w); S.wb = clamp(S.wb, S.w * 0.66, S.w);
  return S;
}

// the outline as circles: wide ones along the middle, a small one in every corner
export function hull(o) {
  const C = [], r = 0.28, a = o.f - o.w, b = o.b + o.w, n = Math.max(1, Math.ceil((a - b) / 0.72));
  for (let i = 0; i <= n; i++) C.push([0, a + ((b - a) * i) / n, o.w]);
  for (const s of [-1, 1]) C.push([s * (o.wf - r), o.f - r, r], [s * (o.wb - r), o.b + r, r]);
  return { ...o, C, R: Math.max(o.f, -o.b) + 0.25 };
}

// a circle against a box with rounded corners. out: way out, depth, the point of the touch
function touch(x, z, r, B, out) {
  const s = Math.sin(B.yaw), c = Math.cos(B.yaw), dx = x - B.x, dz = z - B.z, lx = dx * c - dz * s, lz = dx * s + dz * c, k = 0.26, hx = B.hw - k, hz = B.hl - k;
  if (Math.abs(lx) > B.hw + r || Math.abs(lz) > B.hl + r) return false;
  const px = clamp(lx, -hx, hx), pz = clamp(lz, -hz, hz); let nx = lx - px, nz = lz - pz; const d = Math.hypot(nx, nz);
  if (d >= r + k) return false;
  let pen;
  if (d > 1e-4) { nx /= d; nz /= d; pen = r + k - d; } else if (hx - Math.abs(lx) < hz - Math.abs(lz)) { nx = Math.sign(lx) || 1; nz = 0; pen = hx - Math.abs(lx) + r + k; } else { nx = 0; nz = Math.sign(lz) || 1; pen = hz - Math.abs(lz) + r + k; }
  out.nx = nx * c + nz * s; out.nz = -nx * s + nz * c; out.pen = pen; out.x = x - out.nx * (r - pen / 2); out.z = z - out.nz * (r - pen / 2);
  return true;
}

// The blow itself: A at (ax, az) with speed and turn, B the same or null for a wall. n points from B to A. Returns the impulse along n (N·s).
const J = { x: 0, z: 0, n: 0, v: 0, rub: 0 };
function blow(A, B, x, z, nx, nz, soft = 1) {
  const rx = x - A.x, rz = z - A.z, qx = B ? x - B.x : 0, qz = B ? z - B.z : 0;
  const vx = A.vx + A.va * rz - (B ? B.vx + B.va * qz : 0), vz = A.vz - A.va * rx - (B ? B.vz - B.va * qx : 0);
  const vn = vx * nx + vz * nz, vt = -vx * nz + vz * nx;
  J.x = J.z = J.n = 0; J.v = -vn; J.rub = Math.abs(vt);
  if (vn >= 0) return J;
  const inv = (ux, uz) => { const a = rz * ux - rx * uz, b = B ? qz * ux - qx * uz : 0; return 1 / A.m + (a * a) / A.i + (B ? 1 / B.m + (b * b) / B.i : 0); };
  const n = (-(1 + bounce(-vn)) * vn) / inv(nx, nz) * soft, t = clamp(-vt / inv(-nz, nx), -MU * n, MU * n);
  J.n = n; J.x = n * nx - t * nz; J.z = n * nz + t * nx;
  return J;
}
const give = (B, jx, jz, x, z) => { B.vx += jx / B.m; B.vz += jz / B.m; B.va += ((z - B.z) * jx - (x - B.x) * jz) / B.i; };

const T = {}, H = [], pool = [];
// touches of one body on one side count as one, in the middle of them: a flat wall across the nose stops the car and does not spin it
function gather(who, x, z, nx, nz, pen) {
  for (const h of H) if (h.who === who && h.nx * nx + h.nz * nz > 0.93) { const w = Math.max(pen, 0.002), s = h.w + w; h.x = (h.x * h.w + x * w) / s; h.z = (h.z * h.w + z * w) / s; h.w = s; h.nx += nx * 0.5; h.nz += nz * 0.5; const l = Math.hypot(h.nx, h.nz); h.nx /= l; h.nz /= l; h.pen = Math.max(h.pen, pen); return; }
  const h = pool[H.length] ??= {}; H.push(Object.assign(h, { who, x, z, nx, nz, pen, w: Math.max(pen, 0.002) }));
}

export class Impact {
  constructor(car) { this.car = car; this.me = { x: 0, z: 0, vx: 0, vz: 0, va: 0, m: 1500, i: 2500 }; this.near = []; }
  use(info, geos, m, i) { this.hull = hull(outline(info, geos)); this.me.m = m; this.me.i = i; }

  // Everything the body touches where it stands now. Returns the hardest blow: how much speed it took, m/s
  solve(physics, life, loose) {
    const c = this.car, P = c.root.position, h = this.hull, A = this.me, N = this.near; let hard = 0;
    if (!h) return 0;
    N.length = 0; if (P.y > -1.6) loose?.around(P.x, P.z, h.R, N);
    for (const b of N) b.box.off = true;                                   // they give way: no walls here
    const over = c.high > 1.15 ? N.splice(0) : null;                       // in the air: above their roofs (stunts)
    if (!over) life?.bodies(P.x, P.z, h.R, P.y, N);
    const wall = physics.resolveCircle(P.x, P.z, h.R, P.y, STEP).hit;
    if (wall || N.length) for (let turn = 0; turn < 2; turn++) {
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw); H.length = 0;
      for (const [a, b, r] of h.C) {
        const x = P.x + k * a + s * b, z = P.z - s * a + k * b;
        if (wall) { const w = physics.resolveCircle(x, z, r, P.y, STEP), dx = w.x - x, dz = w.z - z, d = Math.hypot(dx, dz); if (w.hit && d > 1e-5) gather(null, x + dx - (dx / d) * r, z + dz - (dz / d) * r, dx / d, dz / d, d); }
        for (const B of N) if (touch(x, z, r, B, T)) gather(B, T.x, T.z, T.nx, T.nz, T.pen);
      }
      if (!H.length) break;
      for (const t of H) hard = Math.max(hard, this._hit(t, physics));
    }
    for (const b of over || N) if (b.box) b.box.off = false;
    return hard;
  }

  _hit({ who: B, x, z, nx, nz, pen }, physics) {
    const c = this.car, P = c.root.position, A = this.me, CG = c.drive.CG, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
    // out of each other, the lighter one further
    const mine = B ? B.m / (A.m + B.m) : 1;
    P.x += nx * pen * mine; P.z += nz * pen * mine; if (B) B.shift?.(-nx * pen * (1 - mine), -nz * pen * (1 - mine));
    // the speeds in drive.js are those of the middle of the body, a blow acts about the centre of mass
    A.x = P.x + s * CG; A.z = P.z + k * CG; A.va = c.angVel; A.vx = c.vx + c.angVel * k * CG; A.vz = c.vz - c.angVel * s * CG;
    { const arm = (z - A.z) * nx - (x - A.x) * nz; c.yaw += clamp((pen * mine * arm) / (A.i / A.m + arm * arm), -0.03, 0.03); }
    const j = blow(A, B, x, z, nx, nz);
    if (!j.n) return 0;
    const { x: jx, z: jz, v, rub } = j, took = Math.hypot(jx, jz) / A.m;
    give(A, jx, jz, x, z);
    A.va = clamp(A.va, -5.5, 5.5);
    c.angVel = A.va; c.vx = A.vx - A.va * k * CG; c.vz = A.vz + A.va * s * CG;
    B?.struck?.(-jx, -jz, x, z, v);
    c.jarred?.((jx * s + jz * k) / A.m, (jx * k - jz * s) / A.m);          // ahead, to the left
    const lx = (x - P.x) * k - (z - P.z) * s, lz = (x - P.x) * s + (z - P.z) * k;
    if (v > 0.4) c.hurt(lx, lz, nx, nz, x, z, v, took * 0.92, rub);
    return took * 0.92;
  }
}

// Parked cars that were hit. They stand in the city as instances of a field; one that is pushed gets a body, slides on its locked
// wheels, may push the next one, and stays where it stopped.
const m4 = new THREE.Matrix4(), rock = new THREE.Matrix4(), e = new THREE.Euler();
export const STEP = 0.62;      // what is lower than this, a car rolls over: a kerb stone, a border of a flower bed (chaos.js gives the jolt)
export class Loose {
  constructor(physics) { this.physics = physics; this.live = []; this.moved = []; }

  // parked cars within r of (x, z), as bodies
  around(x, z, r, out) {
    const ph = this.physics;
    for (const i of ph._queryGrid(ph._boxGrid, x - r, z - r, x + r, z + r)) {
      const b = ph.boxes[i]; if (!b.pk || out.some((o) => o.box === b)) continue;
      const R = r + b.hz + 0.1; if ((b.cx - x) ** 2 + (b.cz - z) ** 2 > R * R) continue;
      out.push(b.body || this._body(b, i));
    }
    return out;
  }

  _body(b, i) {
    const car = b.pk.car, m = weigh(car.fleet?.info?.kg, b.hz * 2, b.hx * 2, b.top), o = { box: b, id: i, car, x: b.cx, z: b.cz, yaw: Math.atan2(b.sin, b.cos), hw: b.hx - 0.04, hl: b.hz - 0.02, m, i: m * (b.hx ** 2 + b.hz ** 2) * 0.36, vx: 0, vz: 0, va: 0, p: 0, r: 0, vp: 0, vr: 0 };
    o.shift = (dx, dz) => { if (dx * dx + dz * dz < 1e-7) return; o.x += dx; o.z += dz; this._wake(o); };
    o.struck = (jx, jz, x, z, v) => {
      const dv = Math.hypot(jx, jz) / m, s = Math.sin(o.yaw), c = Math.cos(o.yaw);
      o.vp -= ((jx * s + jz * c) / m) * 0.30; o.vr += ((jx * c - jz * s) / m) * 0.42;
      if (dv > 0.3) give(o, jx, jz, x, z);                                 // less than that only rocks it on its springs
      this._wake(o); if (v > 3 && !o.cry) { o.cry = true; this.onAlarm?.(o); }
    };
    return o;                                                              // kept by the box once it has moved: most are only looked at
  }

  _wake(o) { if (o.box.body !== o) { o.box.body = o; this.moved.push(o); } if (!o.on) { o.on = true; this.live.push(o); } }

  step(dt, snow = 0) {
    const ph = this.physics;
    for (let n = this.live.length - 1; n >= 0; n--) {
      const o = this.live[n], b = o.box, s = Math.sin(o.yaw), c = Math.cos(o.yaw), v = Math.hypot(o.vx, o.vz), hold = 1 - 0.62 * snow;
      // in gear with the handbrake on: rolls a little easier along than across
      const f = Math.abs(o.vx * s + o.vz * c) / (v || 1), stop = (7.4 - 2.6 * f * f) * hold * dt, k = Math.max(0, 1 - stop / Math.max(v, 1e-3)), g = Math.max(0, 1 - (5.2 * hold * dt) / Math.max(Math.abs(o.va), 1e-3));
      o.vx *= k; o.vz *= k; o.va *= g; o.x += o.vx * dt; o.z += o.vz * dt; o.yaw += o.va * dt;
      if (v > 0.4) {
        b.off = true;
        for (const q of [o.hl - o.hw, o.hw - o.hl]) {
          const x = o.x + Math.sin(o.yaw) * q, z = o.z + Math.cos(o.yaw) * q, w = ph.resolveCircle(x, z, o.hw, 0); if (!w.hit) continue;
          const dx = w.x - x, dz = w.z - z, d = Math.hypot(dx, dz); if (d < 1e-5) continue;
          o.x += dx; o.z += dz; const nx = dx / d, nz = dz / d, px = w.x - nx * o.hw, pz = w.z - nz * o.hw, B = w.ref?.pk ? w.ref.body || this._body(w.ref, 0) : null, j = blow(o, B, px, pz, nx, nz);
          if (j.n) { const { x: jx, z: jz, v: vn } = j; give(o, jx, jz, px, pz); B?.struck(-jx, -jz, px, pz, vn); if (vn > 1.5) this.onKnock?.(px, pz, vn); }
        }
        b.off = false;
      }
      o.vp += (-o.p * 130 - o.vp * 7) * dt; o.p += o.vp * dt; o.vr += (-o.r * 110 - o.vr * 6) * dt; o.r += o.vr * dt;
      this._put(o);
      if (v < 0.03 && Math.abs(o.va) < 0.03 && Math.abs(o.p) + Math.abs(o.r) + Math.abs(o.vp) + Math.abs(o.vr) < 0.004) { o.on = false; o.vx = o.vz = o.va = o.p = o.r = o.vp = o.vr = 0; this._put(o); this.live.splice(n, 1); }
    }
  }

  _put(o) {
    const b = o.box, ph = this.physics;
    seat(ph, o.car, o.x, o.z, o.yaw, m4); if (o.p || o.r) m4.multiply(rock.makeRotationFromEuler(e.set(clamp(o.p, -0.09, 0.09), 0, clamp(o.r, -0.12, 0.12))));
    b.pk.put(b.pi, m4);
    b.cx = o.x; b.cz = o.z; b.cos = Math.cos(o.yaw); b.sin = Math.sin(o.yaw);
    const q = `${Math.round(o.x / 2)},${Math.round(o.z / 2)}`;             // where it may be found from now on
    if (q !== o.q) { o.q = q; const R = Math.hypot(b.hx, b.hz); ph._addToGrid(ph._boxGrid, o.x - R, o.z - R, o.x + R, o.z + R, o.id ||= ph.boxes.indexOf(b)); }
  }
}

// A car of the traffic or of the police that was thrown against others or a wall. b: a body with struck() and shift()
export function shunt(b, physics, y, others, loose, onKnock) {
  for (const q of [b.hl - b.hw, b.hw - b.hl]) {
    const x = b.x + Math.sin(b.yaw) * q, z = b.z + Math.cos(b.yaw) * q, w = physics.resolveCircle(x, z, b.hw, y);
    if (w.hit) {
      const dx = w.x - x, dz = w.z - z, d = Math.hypot(dx, dz);
      if (d > 1e-5) {
        const nx = dx / d, nz = dz / d, px = w.x - nx * b.hw, pz = w.z - nz * b.hw, B = w.ref?.pk && loose ? w.ref.body || loose._body(w.ref, 0) : null, j = blow(b, B, px, pz, nx, nz);
        b.shift(dx, dz); if (j.n) { const { x: jx, z: jz, v } = j; b.struck(jx, jz, px, pz, v, true); B?.struck(-jx, -jz, px, pz, v); if (v > 1.5) onKnock?.(px, pz, v); }
      }
    }
    for (const B of others) {
      if (B === b || !touch(x, z, b.hw, B, T)) continue;
      const { nx, nz, pen, x: px, z: pz } = T, j = blow(b, B, px, pz, nx, nz), k = B.m / (B.m + b.m);
      b.shift(nx * pen * k, nz * pen * k); B.shift(-nx * pen * (1 - k), -nz * pen * (1 - k));
      if (j.n) { const { x: jx, z: jz, v } = j; b.struck(jx, jz, px, pz, v, true); B.struck(-jx, -jz, px, pz, v, true); if (v > 1.5) onKnock?.(px, pz, v); }
    }
  }
}
