import { clamp, lerp } from './config.js';
import { MOTOS } from './motoSpecs.js';

// How anything on two wheels moves, next to drive.js for the car: an engine, two brakes, tyres that give up in the wet, on mud and
// on snow. It turns because it leans; a locked rear wheel swings the tail out, a strong engine lifts the front.
// yaw is where it points, yaw - slide where it goes. x left, z ahead, SI units.
const G = 9.81;
const soft = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Ride {
  constructor() { this.use(MOTOS.scooter); this.reset(); }

  // AF, AR: the front and the rear axle from the origin
  use(spec) { this.s = spec; this.AF = spec.AF; this.AR = spec.AR; this.L = spec.AF + spec.AR; this.gear = 1; this.rpm = 1200; }

  reset() {
    this.pedal = 0; this.brake = 0; this.rear = 0; this.slide = 0; this.slideV = 0; this.leanV = 0; this.w = 0; this.ax = 0; this.ay = 0;
    this.spin = 0; this.scrape = 0; this.skid = 0; this.backT = 0; this.sus = null; this.lift = 0; this.air = 0; this.jolt = 0;
  }

  // b: speed, steer, _lean, snow, wet, offroad. inp: thr, brk, hand, steer, full. Returns how far to turn the heading.
  step(b, dt, inp, slope) {
    const S = this.s, L = this.L, go = (p, t, up, dn) => p + clamp(t - p, -dn * dt, up * dt), snow = soft(0.05, 0.8, b.snow), wet = soft(0.2, 0.85, b.wet || 0);
    this.pedal = go(this.pedal, inp.thr, 5, 9); this.brake = go(this.brake, inp.brk, 6, 12); this.rear = go(this.rear, inp.hand ? 1 : 0, 9, 9);
    const on = b.ground, soft0 = on.loose, mu = on.mu * lerp(S.grip, 1, soft0) * (this.air > 0.02 ? 0.03 : 1);
    let v = b.speed; const a0 = Math.abs(v), top = (inp.full ? S.full : S.easy) * (1 - b.snow * 0.18) * (1 - 0.3 * soft0);

    // ---- along the road
    let ax = 0; this.spin = 0;
    if (v > -0.05 && this.pedal > 0) {
      const want = Math.min(S.launch, S.power / Math.max(a0, 1)) * this.pedal * Math.max(v > top ? -0.35 : 0, 1 - (a0 / top) ** 4);
      const hold = mu * G * 0.58 / Math.max(0.3, 1 - 0.5 * mu);          // what the rear tyre can push with
      ax += Math.min(want, hold); this.spin = clamp((want - hold) / 2.2, 0, 1);
    } else if (v < 0 && this.pedal > 0) ax += 6 * this.pedal;
    const brakes = Math.min(9.2 * this.brake, mu * G * 0.93), drag = (0.42 * mu * G) / (1 + 0.5 * mu) * this.rear;
    const stop = Math.min(brakes + drag * (1 - this.brake * 0.6), mu * G * 0.97);
    const idle = this.pedal < 0.05 ? 1.15 + a0 * 0.07 : 0, loose = Math.sin(Math.min(1, Math.abs(this.slide))) * mu * G * 0.3;
    const res = stop * (inp.brk && this.backT > 0 ? 0 : 1) + (inp.thr ? 0 : idle) + S.drag * v * v + on.rr * G * Math.min(1, a0) + loose;
    if (inp.brk && a0 < 0.35 && !inp.thr) this.backT += dt; else if (!inp.brk) this.backT = 0;
    if (this.backT > 0.12) v = Math.max(-1.9, v - 2.6 * dt);              // the feet push it back
    else {
      const dv = res * dt; v += ax * dt; v = Math.abs(v) <= dv ? 0 : v - Math.sign(v) * dv;
      if (a0 > 0.5 || inp.thr) v -= G * 0.6 * slope * dt;
    }
    const acc = (v - b.speed) / dt; this.ax += (acc - this.ax) * (1 - Math.exp(-14 * dt)); b.speed = v;

    // ---- across it: the rider asks for a turn, the scooter has to lean over first
    const s = Math.abs(v), side = Math.sqrt(Math.max(0.12, 1 - (Math.min(1, Math.abs(acc) / (mu * G)) * 0.8) ** 2));
    const amax = mu * G * 1.06 * side * (0.6 + 0.4 * Math.min(1, s / 9)), low = (s / L) * Math.tan(0.66), wT = Math.min(low, 2.7, amax / Math.max(s, 0.5)) * inp.steer * (v < 0 ? -1 : 1);
    const phi = Math.atan((s * wT) / G), k = lerp(S.lean[0], S.lean[1], clamp(s / S.full, 0, 1)) * (this.air > 0.02 ? 0.2 : 1);
    // left turn: the top goes to the left, which is a negative angle about the nose
    const now = -b._lean, foot = s < 0.8 ? 0.06 * soft(0.8, 0.1, s) : 0;
    this.leanV += (k * k * (phi + foot - now) - 1.75 * k * this.leanV) * dt;
    const lean = clamp(now + this.leanV * dt, -0.95, 0.95); if (Math.abs(lean) >= 0.95) this.leanV = 0;
    b._lean = -lean;
    const direct = soft(5, 2, s);
    this.wLow = lerp(this.wLow || 0, wT, 1 - Math.exp(-11 * dt));
    let w = lerp(clamp((G * Math.tan(lean)) / Math.max(s, 1.5), -2.7, 2.7), this.wLow, direct);

    // ---- the tail: a locked or spinning rear wheel has nothing left to hold sideways
    const lock = this.rear > 0.5 && s > 2.2 ? soft(2.2, 7, s) : 0, dir = inp.steer || Math.sign(lean) * clamp(Math.abs(lean) * 6, 0, 1);
    const out = clamp(dir * lock * (0.12 + 0.62 * Math.abs(inp.steer)) + dir * this.spin * 0.3 * soft(1, 4, s) + (Math.abs(lean) > 0.35 ? Math.sign(lean) * Math.max(snow, soft0 * 0.8) * 0.12 : 0) + soft0 * Math.sin(this.wob = (this.wob || 0) + dt * (5 + s)) * 0.035 * soft(2, 9, s), -0.85, 0.85);
    const K = lock || this.spin > 0.2 ? 16 : 58, D = lock || this.spin > 0.2 ? 6.5 : 8.5;   // the grip comes back with a shake
    this.slideV += ((out - this.slide) * K - this.slideV * D) * dt;
    const ds = this.slideV * dt; this.slide += ds;
    if (s < 0.6) { this.slide *= Math.exp(-10 * dt); this.slideV = 0; }
    // pointing across the way it goes, the tyres push it round
    w = w * (1 - lock * 0.35) + (Math.sin(this.slide) * amax * (lock ? 0.55 : 1)) / Math.max(s, 3);
    this.w = w; this.ay = w * v;
    this.skid = lock * (1 + s * 0.25) + this.spin * 3 + Math.abs(this.slide) * s * 0.7;

    // handlebar: into the turn, a touch against it while the lean builds up, against the slide when the tail is out
    const bar = Math.atan((L * w) / Math.max(s, 0.9)) * lerp(1.15, 1.6, clamp(s / 12, 0, 1)) - clamp(this.leanV * 0.05, -0.09, 0.09) * clamp(s / 8, 0, 1) - this.slide * 0.85;
    const rest = s < 0.9 ? inp.steer * 0.55 : 0;
    b.steer = lerp(b.steer, clamp(s < 0.9 ? rest : bar, -0.62, 0.62), 1 - Math.exp(-13 * dt));
    // the gearbox, for the ear: each gear ends at its share of the top speed
    if (S.tops) {
      const at = (g) => s / (S.tops[g - 1] * S.full); while (this.gear < S.tops.length && at(this.gear) > lerp(0.42, 0.97, this.pedal)) this.gear++; while (this.gear > 1 && at(this.gear - 1) < lerp(0.34, 0.72, this.pedal)) this.gear--;
      const r = Math.max(S.red * (0.13 + 0.12 * this.pedal * soft(6, 0, s)), at(this.gear) * S.red) * (1 + this.spin * 0.25); this.rpm += (Math.min(r, S.red * 1.02) - this.rpm) * (1 - Math.exp(-11 * dt));
    }
    this.scrape = snow < 0.3 && soft0 < 0.3 && s > 5 ? soft(0.72, 0.8, Math.abs(lean)) : 0;
    return w * dt + ds;
  }

  // Two wheels on the real ground, the body on its fork and shock; off a step it flies. hf, hr: the ground under the wheels.
  spring(dt, y, hf, hr, speed) {
    const { AF, AR, L } = this, M = this.s, S = (this.sus ??= { vy: 0, z: 0, vz: 0, p: 0, vp: 0, f: hf, r: hr }), e = 1 - Math.exp(-42 * dt);
    S.f = lerp(S.f, hf, e); S.r = lerp(S.r, hr, e);
    const g = (S.f * AR + S.r * AF) / L, was = S.vy;
    let ny;
    if (y > g + 0.004) {                                  // nothing under it: falls
      S.vy -= G * dt; ny = y + S.vy * dt;
      if (ny <= g) { ny = g; if (S.vy < -0.8) { S.vz += S.vy * 0.8; this.jolt = Math.max(this.jolt, -S.vy * 0.05); } S.vy = 0; }
    } else { ny = lerp(y, g, 1 - Math.exp(-24 * dt)); S.vy = clamp((ny - y) / dt, -1, 0.17 * Math.abs(speed)); }
    this.air = ny > Math.max(S.f, S.r) + 0.05 ? this.air + dt : 0;
    // a wheel that has run off an edge hangs a hand's breadth below the frame and tips nothing over (the lip of a ramp)
    const road = this.air ? S.p : -(Math.max(S.f, y - 0.2) - Math.max(S.r, y - 0.2)) / L;
    // squat, dive; with everything open the front gets light, with everything shut the rear
    const nose = clamp(-this.ax * 0.0058, -0.034, 0.055), lift = this.air ? 0 : clamp((-this.ax - 8.2) * 0.07, 0, 0.085) - clamp((this.ax - M.wheelie[0]) * M.wheelie[1], 0, M.wheelie[2]);
    this.lift = lerp(this.lift, lift, 1 - Math.exp(-7 * dt));
    S.vz += ((-0.0012 * Math.abs(this.ay) - S.z) * 210 - S.vz * 11) * dt - clamp(S.vy - was, -0.6, 0.6) * 0.35; S.z = clamp(S.z + S.vz * dt, -0.075, 0.045);
    S.vp += ((road + nose - S.p) * 190 - S.vp * 13) * dt; S.p += S.vp * dt;
    this.jolt = Math.max(this.jolt * Math.exp(-9 * dt), Math.abs(S.vp) * 0.035 + Math.abs(S.vz) * 0.05);
    // turning about the wheel that stays down
    this.pitch = S.p + this.lift; this.body = S.z + (this.lift > 0 ? this.lift * AF : -this.lift * AR);
    this.nose = -(S.f - S.r) / L;
    return ny;
  }
}
