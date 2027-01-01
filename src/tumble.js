import { clamp } from './config.js';

// The car on its side and on its roof. One degree of freedom: the cross-section of the body (the track below, the narrower roof
// above) rolls over the ground about the long axis. Its weight pulls it back onto the wheels until the centre of gravity is over
// the corner it stands on; past that it falls on its side, and with enough spin on over the roof. What starts it is what starts
// it in life: sliding sideways into a kerb, or landing sideways from a jump. Tyres alone never turn a car over on a flat road.
//   phi > 0: the left side goes up. car.tumble.on: the wheels hold nothing, the body slides on its metal.
const G = 9.81, MU = 0.52, TAU = Math.PI * 2;
export const TUMBLE = new URLSearchParams(location.search).get('tumble') !== '0';      // ?tumble=0: the car never turns over
const wrap = (a) => a - TAU * Math.round(a / TAU);

export class Tumble {
  constructor(car) { this.car = car; this.reset(); car.tumble = this; }

  reset() { this.phi = 0; this.w = 0; this.on = false; this.rest = 0; this.right = null; this.face = 0; this.cd = 0; this.lift = 0; this.scr = 0; this.sum = 0; }

  _shape() {
    const C = this.car; if (this._s?.of === C.hero) return this._s;
    const a = (C.size?.W || 0.9) * 0.9, H = (C.hero?.info?.height || 1.45) * 0.97, h = clamp(C.spec?.cg || 0.55, 0.35, H * 0.55), top = a * 0.7;
    return (this._s = { of: C.hero, x: [a, -a, top, -top], y: [0, 0, H, H], h, k2: (a * a + h * h) * 1.25 });
  }

  // how far the body has to be lifted for its lowest corner to stand on the ground; this._k: that corner
  _low(phi) { const S = this._s, s = Math.sin(phi), c = Math.cos(phi); let m = 1e9, k = 0; for (let i = 0; i < 4; i++) { const y = S.x[i] * s + S.y[i] * c; if (y < m - 1e-6) { m = y; k = i; } } this._k = k; return -m; }
  _cg(phi) { return this._low(phi) + this._s.h * Math.cos(phi); }

  // a kerb caught the wheels of a car sliding sideways. v: how fast, m/s; dir: +1 it was sliding to its left
  trip(v, dir) {
    if (!TUMBLE || this.right || this.cd > 0 || this.car.air) return;
    const k = clamp((v - 4) * 0.7, 0, 5.5); if (k <= 0) return;      // from about 28 km/h sideways it goes over; below that it lifts two wheels and drops back
    this.cd = 0.6; this.w -= dir * k; this.car.onTumble?.('trip', k);
  }

  // one side rode up something low at `v` m/s. side: +1 the left wheels
  ramp(v, side) { if (!TUMBLE || this.right || this.cd > 0 || this.car.air || v < 9) return; this.cd = 0.8; this.w += side * clamp((v - 7) * 0.13, 0, 2.9); }

  // back on the ground after `T` seconds in the air, coming down at `v`
  land(v, T) {
    if (!TUMBLE || this.right) return; const C = this.car, vl = C.vx * Math.cos(C.yaw) - C.vz * Math.sin(C.yaw);
    if (Math.abs(wrap(this.phi)) > 0.5) C.onTumble?.('slam', Math.max(2, v * 0.6), 'side');
    else if (T > 0.45 && Math.abs(vl) > 5.5 && this.cd <= 0) { this.cd = 0.6; this.w -= Math.sign(vl) * clamp((Math.abs(vl) - 4) * 0.7, 0, 5); }
  }

  step(dt) {
    const C = this.car; this.cd -= dt;
    if (this.right) return this._righting(dt);
    if (!this.on && this.phi === 0 && this.w === 0) { this.lift = 0; return; }
    this._shape(); const rx = Math.cos(C.yaw), rz = -Math.sin(C.yaw), n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n, S = this._s;
    if (this.phi === 0) this.face = this.w > 0 ? 1 : 0;      // from rest it goes straight onto the wheels of one side
    for (let i = 0; i < n; i++) {
      let a = 0;
      if (!C.air) {
        a = -G * (this._cg(this.phi + 0.002) - this._cg(this.phi - 0.002)) / 0.004 / S.k2;
        // the ground holds the corner it slides on: what is left of the sideways speed turns the body over it
        if (this.on) { const vl = C.vx * rx + C.vz * rz; if (Math.abs(vl) > 0.6) a -= Math.sign(vl) * MU * G * this._cg(this.phi) * 0.8 / S.k2; }
      }
      this.w = clamp((this.w + a * h) * Math.exp(-0.35 * h), -11, 11); this.phi += this.w * h;
      this._low(this.phi);
      if (this._k !== this.face) {      // a face came down flat: the wheels, a side, the roof
        const was = this.face, now = this._k, hit = Math.abs(this.w); this.face = now; this.w *= 0.6;
        if (hit > 0.7 && !C.air) { const kind = was + now === 1 ? 'wheels' : was + now === 5 ? 'roof' : 'side'; this.sum += kind === 'wheels' ? 0 : 1; C.onTumble?.('slam', hit, kind); C.jolt = Math.max(C.jolt || 0, hit * 0.09); }
      }
    }
    const f = wrap(this.phi), was = this.on;
    this.on = Math.abs(f) > 0.24;
    if (this.on && !was) C.onTumble?.('tip', Math.abs(this.w));
    if (!this.on && was) { C.onTumble?.('done', this.sum); this.sum = 0; this.phi = f; C.jarred?.(0, -this.w * 1.2); }
    if (this.on && !C.air) {
      // metal on asphalt
      const v = Math.hypot(C.vx, C.vz), k = Math.max(0, 1 - (MU * G * dt) / Math.max(v, 1e-3)); C.vx *= k; C.vz *= k; C.angVel *= Math.exp(-1.3 * dt);
      if (v > 3 && (this.scr -= dt) <= 0) { this.scr = 0.035; C.onTumble?.('scrape', v); }
      if (Math.abs(this.w) < 0.35 && v < 1.2) { if ((this.rest += dt) > 1.25) this.right = { from: this.phi, to: TAU * Math.round(this.phi / TAU), t: 0 }; } else this.rest = 0;
    } else this.rest = 0;
    if (!this.on && Math.abs(this.phi) < 0.004 && Math.abs(this.w) < 0.06) { this.phi = 0; this.w = 0; }
    this.lift = this._low(this.phi);
  }

  // nobody leaves a car on its roof: a shove, a hop, and it is on its wheels again
  _righting(dt) {
    const R = this.right, C = this.car, d = Math.abs(R.to - R.from), T = 0.75 + 0.35 * d / Math.PI; R.t += dt;
    const u = Math.min(1, R.t / T), e = u * u * (3 - 2 * u);
    this._shape(); this.phi = R.from + (R.to - R.from) * e; this.w = 0; this.lift = this._low(this.phi) + Math.sin(Math.PI * u) * 0.22 * d / Math.PI;
    if (u < 1) return;
    this.right = null; this.phi = 0; this.on = false; this.rest = 0; this.sum = 0; this.lift = 0; this._low(0); this.face = this._k;
    C.jarred?.(0, Math.sign(R.from - R.to) * 4); C.onTumble?.('up', d);
  }
}
