import { CAR_CFG, clamp, lerp } from './config.js';

// How the player's car moves: four tyres with their own grip and spin, weight that shifts, an engine with a torque converter
// and an 8-speed automatic, ABS, traction and stability control. Flat world: x left, z ahead in the car's frame, SI units.
const G = 9.81, R = CAR_CFG.wheelRadius, M = CAR_CFG.mass, L = CAR_CFG.wheelbase, RPM = 60 / (2 * Math.PI);
const CG = 0.24;                 // centre of mass ahead of the middle: 58.5 % on the front wheels
const HC = 0.55;                 // and above the road
const IZ = M * 1.75;             // yaw inertia
const IW = 1.3;                  // a wheel
const IE = 0.17;                 // engine and converter
const GEARS = [5.25, 3.03, 1.95, 1.457, 1.22, 1.0, 0.808, 0.673], REV = 4.01, FINAL = 2.8, ETA = 0.9;
const TORQUE = [[700, 130], [1200, 170], [2000, 205], [3000, 225], [4200, 243], [5000, 245], [6000, 232], [6600, 215], [6900, 0]];
const VMAX = 59.4;               // the limiter of the real one, 214 km/h

function torque(rpm) {
  for (let i = 1; i < TORQUE.length; i++) if (rpm < TORQUE[i][0]) {
    const [a, b] = TORQUE[i - 1], [c, d] = TORQUE[i];
    return lerp(b, d, clamp((rpm - a) / (c - a), 0, 1));
  }
  return 0;
}

// Rolled ice on a winter road. The road shader paints it with the same formula, so it can be seen in time.
export const ICE_GLSL = /* glsl */ `
float iceAt(vec2 p) {
  float a = sin(p.x * 0.19 + 1.7 * sin(p.y * 0.13)) * sin(p.y * 0.17 + 1.3 * sin(p.x * 0.11 + 2.0));
  float b = sin(p.x * 0.83 + 2.1 * sin(p.y * 0.61)) * sin(p.y * 0.97 + 1.9 * sin(p.x * 0.47)) + 0.5 * sin(p.x * 2.3 + 1.5 * sin(p.y * 1.9)) * sin(p.y * 2.7);
  return smoothstep(0.52, 0.86, a + 0.24 * b);
}
`;
export function iceAt(x, z) {
  const S = Math.sin, a = S(x * 0.19 + 1.7 * S(z * 0.13)) * S(z * 0.17 + 1.3 * S(x * 0.11 + 2));
  const b = S(x * 0.83 + 2.1 * S(z * 0.61)) * S(z * 0.97 + 1.9 * S(x * 0.47)) + 0.5 * S(x * 2.3 + 1.5 * S(z * 1.9)) * S(z * 2.7);
  const t = clamp((a + 0.24 * b - 0.52) / 0.34, 0, 1);
  return t * t * (3 - 2 * t);
}

const soft = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// what one tyre stands on -> grip, slip at the peak, rolling resistance
function ground(o, h, snow, wet, ice) {
  const off = h > 0.05, w = soft(0.2, 0.85, wet), s = soft(0.05, 0.8, snow);
  o.mu = lerp(off ? lerp(0.78, 0.6, w) : lerp(1.03, 0.74, w), lerp(off ? 0.27 : 0.34, 0.12, ice), s);
  o.kp = lerp(0.1, 0.2, s); o.ap = lerp(0.135, 0.2, s);
  o.rr = CAR_CFG.crr + (off ? 0.03 : 0) + s * (off ? 0.03 : 0.008);
}

export class Drive {
  constructor() { this.reset(); }

  // set down at a speed (m/s) with the wheels already rolling
  reset(v = 0) {
    this.gear = 1; this.ratio = GEARS[0]; this.rpm = 750; this.shift = 0; this.hold = 0;
    this.pedal = 0; this.brake = 0; this.demand = 0; this.trc = 1; this.ax = 0; this.ay = 0; this.handT = 0; this.skid = 0; this.torque = 0;
    this.w = [0, 1, 2, 3].map((k) => ({ om: v / R, abs: 1, mu: 1, kp: 0.1, ap: 0.135, rr: 0.013, n: 0, slide: 0, front: k < 2 }));
    if (v > 3) { while (this.gear < 8 && (v / R) * GEARS[this.gear - 1] * FINAL * RPM > 2600) this.gear++; this.ratio = GEARS[this.gear - 1]; this.rpm = Math.max(750, (v / R) * this.ratio * FINAL * RPM); }
  }

  // car: vx, vz, angVel, yaw, steer, wheels[{basePos, gy}], snow, wet. inp: thr, brk 0..1, hand, dir (1 or -1), steer -1..1
  step(car, dt, inp, slope, iceOk) {
    const N = 8, h = dt / N, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), W = this.w, wh = car.wheels;
    let vf = car.vx * fx + car.vz * fz, vl = car.vx * fz - car.vz * fx + car.angVel * CG, w = car.angVel;   // at the centre of mass
    const v0 = Math.hypot(vf, vl);

    for (let k = 0; k < 4; k++) {
      const { x: a, z: b } = wh[k].basePos, X = car.root.position.x + fz * a + fx * b, Z = car.root.position.z - fx * a + fz * b;
      ground(W[k], wh[k].gy || 0, car.snow, car.wet, iceOk && car.snow > 0.3 ? iceAt(X, Z) : 0);
      W[k].slide = 0;
    }
    const mu = (W[0].mu + W[1].mu) / 2;

    // a foot is not a switch
    const go = (p, t, up, dn) => p + clamp(t - p, -dn * dt, up * dt);
    this.pedal = go(this.pedal, inp.thr, 3.5, 8); this.brake = go(this.brake, inp.brk, 7, 14);
    this.handT = inp.hand ? 1.2 : Math.max(0, this.handT - dt);

    // Steering. The hands turn the front wheels as far as the tyres can use at this speed, and in a slide the wheel runs
    // back by itself towards where the car is going.
    const lim = Math.min(CAR_CFG.steerLowRad, Math.atan((L * mu * G) / Math.max(v0 * v0, 1)) + W[0].ap * 0.62);
    const beta = vf > 2.5 ? Math.atan2(vl - w * (CAR_CFG.wheelbase / 2 + CG), vf) : 0, own = Math.sign(beta) * Math.max(0, Math.abs(beta) - 0.09) * 0.85;
    const want = clamp(inp.steer * lim + own, -CAR_CFG.steerLowRad, CAR_CFG.steerLowRad);
    car.steer += clamp(want - car.steer, -(Math.abs(want) > Math.abs(car.steer) ? 2.4 : 3.4) * dt, (Math.abs(want) > Math.abs(car.steer) ? 2.4 : 3.4) * dt);
    const cs = Math.cos(car.steer), sn = Math.sin(car.steer);

    // Automatic: high revs under load, 1500 when cruising
    this.demand += (this.pedal - this.demand) * (1 - Math.exp(-(this.pedal > this.demand ? 2.2 : 0.8) * dt));
    this.hold -= dt; this.shift = Math.max(0, this.shift - dt);
    const at = (g) => (Math.abs(vf) / R) * GEARS[g - 1] * FINAL * RPM;       // by road speed, so that spinning wheels do not confuse it
    if (inp.dir < 0) { if (this.gear !== -1) { this.gear = -1; this.shift = 0.2; } } else {
      if (this.gear < 1) { this.gear = 1; this.shift = 0.2; }
      const up = lerp(1900, 6350, this.demand ** 1.4), down = lerp(1150, 4300, this.demand ** 2);
      if (this.hold <= 0) {
        let g = this.gear;
        if (g < 8 && at(g) > up && this.handT <= 0) g++;
        else while (g > 1 && at(g) < down && at(g - 1) < up * 0.93) g--;
        if (g !== this.gear) { this.gear = g; this.shift = 0.28; this.hold = 0.55; }
      }
    }
    const goal = this.gear < 0 ? -REV : GEARS[this.gear - 1];
    this.ratio = Math.sign(this.ratio) !== Math.sign(goal) ? goal : lerp(this.ratio, goal, 1 - Math.exp(-14 * dt));
    const gr = this.ratio * FINAL, lock = this.gear > 1 && this.shift <= 0 && !this.handT ? 6 : 1;

    let ax = 0, ay = 0;
    for (let i = 0; i < N; i++) {
      // engine -> converter -> front axle
      const nt = Math.abs((W[0].om + W[1].om) * 0.5 * gr) * RPM * ((W[0].om + W[1].om) * gr >= 0 ? 1 : -1);
      const cut = this.shift > 0 ? 0.55 : 1, over = vf > VMAX || (this.gear < 0 && vf < -CAR_CFG.vReverseMax) ? 0 : 1;
      let thr = this.pedal * this.trc * cut * over;
      if (this.rpm < 760) thr = Math.max(thr, (760 - this.rpm) / 160);
      const Te = torque(this.rpm) * Math.min(1, thr) - (1 - Math.min(1, thr)) * (this.rpm > 760 ? 12 + this.rpm * 0.0065 : 0);
      const sr = clamp(nt / Math.max(this.rpm, 300), -1, 1.6), q = 4.3e-5 * lock * this.rpm * this.rpm;
      const Tp = sr < 1 ? q * (1 - Math.max(0, sr) ** 4) : -q * Math.min(0.6, (sr - 1) * 2);
      const Tt = Tp * (lock === 1 && sr < 0.88 && Tp > 0 ? 1.85 - 0.966 * Math.max(0, sr) : 1);
      this.rpm = clamp(this.rpm + ((Te - Tp) / IE) * h * RPM, 500, 6950);
      const hold = !inp.thr && Math.abs(vf) < 1.6 ? 0 : 1;                   // auto hold: it does not creep at the lights
      const Td = Tt * gr * ETA * 0.5 * hold;
      this.torque = Te;

      // weight: under brakes on the nose, in a bend on the outer wheels
      const dz = (M * this.ax * HC) / L, dx = (M * this.ay * HC) / (2 * CAR_CFG.halfTrack), A = (M * G * (L / 2 + CG)) / (2 * L), B = (M * G * (L / 2 - CG)) / (2 * L);
      let Fx = 0, Fy = 0, Mz = 0, kap = 0;
      for (let k = 0; k < 4; k++) {
        const t = W[k], { x: a, z: b0 } = wh[k].basePos, b = b0 - CG, f = b0 > 0;
        t.n = Math.max(60, (f ? A - dz / 2 : B + dz / 2) - Math.sign(a) * dx * (f ? 0.58 : 0.42));
        const pf = vf - w * a, pl = vl + w * b, u = f ? pf * cs + pl * sn : pf, s = f ? pl * cs - pf * sn : pl;
        const m = t.mu * (1.03 - 0.075 * (t.n / (M * G / 4) - 1)), d = Math.max(Math.abs(u), 1.6);
        const sx = (t.om * R - u) / d, sy = -s / d, r = Math.max(1e-3, Math.hypot(sx / t.kp, sy / t.ap));
        const F = m * t.n * Math.sin(1.5 * Math.atan(1.732 * r));
        const Kx = F / r / t.kp / d;                                         // force per m/s of slip: the implicit step below stays calm
        let Tb = this.brake * (f ? 2150 : 850) * t.abs;
        if (inp.hand && !f) Tb = Math.max(Tb, 1900);
        Tb += t.rr * t.n * R;
        const I = f ? IW + 0.35 : IW;
        let om = (t.om + (h / I) * ((f ? Td : 0) + R * Kx * u)) / (1 + (h / I) * R * R * Kx);
        const db = ((h / I) * Tb) / (1 + (h / I) * R * R * Kx); om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db;
        t.om = om;
        const lx = clamp(Kx * (om * R - u), -m * t.n, m * t.n), cap = Math.sqrt(Math.max(0, (m * t.n) ** 2 - lx * lx));
        const ly = clamp((F / r) * (sy / t.ap) * 0.93, -cap, cap), k1 = (om * R - u) / Math.max(Math.abs(u), 1.6);
        const lock1 = !(inp.hand && !f) && this.brake > 0.05 && Math.abs(vf) > 1.8 && k1 * Math.sign(vf) < -1.25 * t.kp;
        t.abs = clamp(t.abs + (lock1 ? -22 : 9) * h, 0.12, 1);
        if (f) kap = Math.max(kap, Math.abs(k1) / t.kp);
        t.slide = Math.max(t.slide, r > 1.15 ? Math.hypot(om * R - u, s) * Math.min(1, (r - 1.15) * 2) : 0);
        const X = f ? lx * cs - ly * sn : lx, Y = f ? lx * sn + ly * cs : ly;
        Fx += X; Fy += Y; Mz += b * Y - a * X;
      }
      // traction control lets the tyres work a little past the peak, no more
      this.trc = clamp(this.trc + (this.pedal > 0.05 && kap > 1.5 ? -9 : 3.5) * h, 0.04, 1);
      // stability control brakes single wheels when the tail runs away; the handbrake is a clear wish, so then it waits
      if (!this.handT && vf > 5) {
        const ref = clamp((vf * Math.tan(car.steer)) / (L + 0.0028 * L * vf * vf), -(mu * G) / vf, (mu * G) / vf), e = w - ref;
        if (Math.abs(e) > 0.07 && w * e > 0) { const T = clamp(-(e - Math.sign(e) * 0.07) * M * 9, -0.45 * mu * M * G, 0.45 * mu * M * G); Mz += T; Fx -= Math.abs(T) * 0.5; }
      }
      Fx -= vf * Math.abs(vf) * CAR_CFG.cda + M * G * slope;
      ax = Fx / M; ay = Fy / M;
      const f1 = 1 - Math.exp(-13 * h); this.ax += (ax - this.ax) * f1; this.ay += (ay - this.ay) * f1;
      // the frame turns with the car
      const dw = (Mz / IZ) * h, nf = vf + (ax + w * vl) * h, nl = vl + (ay - w * vf) * h;
      vf = nf; vl = nl; w = clamp(w + dw, -3.5, 3.5); car.yaw += w * h;
    }
    // standing still means standing still
    if (Math.hypot(vf, vl) < 0.22 && Math.abs(w) < 0.12 && (!inp.thr || (inp.brk && inp.dir > 0) || inp.hand)) { vf = vl = w = 0; for (const t of W) t.om = 0; this.ax *= 0.8; this.ay *= 0.8; }
    vl -= w * CG;
    const nx = Math.sin(car.yaw), nz = Math.cos(car.yaw);
    car.vx = nx * vf + nz * vl; car.vz = nz * vf - nx * vl; car.angVel = w;
    this.skid = Math.max(...W.map((t) => t.slide));
    return vf;
  }
}
