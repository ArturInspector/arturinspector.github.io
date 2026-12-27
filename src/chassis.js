import * as THREE from 'three';
import { clamp, lerp } from './config.js';

// Cars against the real surface: kerbs, ramps, ruts. A wheel stands on what is under it, the body hangs on springs over the wheels.
const KERB = 0.05;                       // a step a tyre feels as a wall, lower ones it just rolls over

// the plane through the four wheels: mean height, pitch (nose up < 0), roll. hubs: [x left, y, z ahead]
export function plane(hubs, h, out) {
  let m = 0, P = 0, R = 0, L = 0, T = 0;
  for (let k = 0; k < 4; k++) m += h[k] / 4;
  for (let k = 0; k < 4; k++) { const [x, , z] = hubs[k], d = h[k] - m; P -= d * z; L += z * z; R += d * x; T += x * x; }
  out.y = m; out.p = P / L; out.r = R / T;
  return out;
}

export const hubsOf = (car) => car.hubs || [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => [a * car.width * 0.42, 0.33, b * car.length * 0.29]);

// a parked car as its driver left it: maybe with two wheels on the pavement
const _pl = {}, _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _1 = new THREE.Vector3(1, 1, 1);
export function seat(ph, car, x, z, yaw, out = new THREE.Matrix4()) {
  const s = Math.sin(yaw), c = Math.cos(yaw), hubs = hubsOf(car);
  const h = hubs.map(([a, , b]) => ph.surface(x + c * a + s * b, z - s * a + c * b));
  plane(hubs, h, _pl);
  // one body, wheels do not move: on uneven ground it rests on the high spots
  _pl.y += Math.max(0, ...h.map((v, k) => v - (_pl.y - _pl.p * hubs[k][2] + _pl.r * hubs[k][0]) - 0.02));
  return out.compose(_p.set(x, _pl.y, z), _q.setFromEuler(_e.set(Math.atan(_pl.p), yaw, Math.atan(_pl.r))), _1);
}

// one wheel at (x, z) moving with (vx, vz) into a step: how high it is and which way the kerb faces. null = nothing in the way
const _k = { step: 0, nx: 0, nz: 0, vn: 0 };
export function kerb(ph, x, z, vx, vz, y) {
  const v = Math.hypot(vx, vz);
  if (v < 1e-3) return null;
  const ux = vx / v, uz = vz / v, step = ph.surface(x + ux * 0.27, z + uz * 0.27, y) - ph.surface(x, z, y);
  if (step < KERB || step > 0.4) return null;
  // slope of the ground round the edge; the kerb faces downhill
  const X = x + ux * 0.14, Z = z + uz * 0.14; let nx = 0, nz = 0;
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, h = ph.surface(X + Math.cos(a) * 0.22, Z + Math.sin(a) * 0.22, y); nx -= Math.cos(a) * h; nz -= Math.sin(a) * h; }
  const l = Math.hypot(nx, nz);
  if (l < 1e-4) { nx = -ux; nz = -uz; } else { nx /= l; nz /= l; }
  const vn = vx * nx + vz * nz;
  if (vn >= 0) return null;
  _k.step = step; _k.nx = nx; _k.nz = nz; _k.vn = -vn;
  return _k;
}

const _pp = {};
export const Chassis = {
  // traffic: called once a frame for every car near enough to be a model
  _ride(c, dt, d2) {
    const ph = this.physics, N = c.node, hubs = c.hubs, x = N.position.x, z = N.position.z, s = Math.sin(c.yaw), co = Math.cos(c.yaw);
    const jump = !c.sus || Math.hypot(x - c.sus.x, z - c.sus.z) > 4, S = c.sus ||= { raw: [0, 0, 0, 0], vy: 0, vp: 0, vr: 0, y: 0, p: 0, r: 0, w: 0 };
    const vx = (x - S.x) / dt, vz = (z - S.z) / dt;
    if (!jump && d2 > 2500 && (this._tick + c.id) % 3) { /* far ones look at the ground every third frame */ } else for (let k = 0; k < 4; k++) {
      const [a, , b] = hubs[k], X = x + co * a + s * b, Z = z - s * a + co * b, h = ph.surface(X, Z, c.y), up = h - S.raw[k];
      if (!jump && up > KERB && up < 0.4) {
        const v = Math.hypot(vx, vz);
        c.v *= 1 - Math.min(0.12, up * 0.6);                                          // each wheel that climbs costs speed
        S.vy += Math.min(0.5, v * up * 0.35);
        if (c.kick) { const q = c.bus ? 0.8 : 0.55; c.kick.vx *= q; c.kick.vz *= q; c.kick.va *= 0.7; }   // shoved against a kerb: it holds
      }
      S.raw[k] = h;
    }
    const e = 1 - Math.exp(-Math.min(45, 14 + 5 * c.v) * dt), g = c.gy;
    for (let k = 0; k < 4; k++) g[k] = jump ? S.raw[k] : lerp(g[k], S.raw[k], e);
    plane(hubs, g, _pp);
    const w = jump ? 0 : Math.atan2(Math.sin(c.yaw - S.yaw), Math.cos(c.yaw - S.yaw)) / dt;
    S.w = lerp(S.w, clamp(w, -1.2, 1.2), 1 - Math.exp(-6 * dt));
    const lean = clamp(c.v * S.w * (c.bus ? 0.011 : 0.008), -0.05, 0.05);               // out of the bend
    S.x = x; S.z = z; S.yaw = c.yaw;
    if (jump) { S.y = _pp.y; S.p = _pp.p; S.r = _pp.r; S.vy = S.vp = S.vr = S.w = 0; } else {
      const n = Math.max(1, Math.ceil(Math.min(dt, 0.05) / 0.012)), h = Math.min(dt, 0.05) / n, K = c.bus ? 0.6 : 1;
      for (let i = 0; i < n; i++) {
        S.vy += ((_pp.y - S.y) * 100 * K - S.vy * 6) * h; S.y += S.vy * h;
        S.vp += ((_pp.p - S.p) * 130 * K - S.vp * 6) * h; S.p += S.vp * h;
        S.vr += ((_pp.r + lean - S.r) * 130 * K - S.vr * 6) * h; S.r += S.vr * h;
      }
      S.y = _pp.y + clamp(S.y - _pp.y, -0.07, 0.09);
    }
    N.position.y = c.ground = _pp.y;
    c.vis.position.y = S.y - _pp.y;
    c.vis.rotation.x = (c.dive || 0) + S.p;
    c.vis.rotation.z = S.r;
    c.shadow.rotation.set(_pp.p, 0, _pp.r);
  },
};
