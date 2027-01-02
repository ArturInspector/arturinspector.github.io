import { CAR_CFG, clamp, lerp } from './config.js';
import { SPECS } from './carSpecs.js';
import { tyreOn } from './grip.js';

// How the player's car moves: four tyres with their own grip and spin, weight that shifts, an engine with a torque converter
// and an automatic or a quick double clutch, front, rear or all wheels that pull, ABS, traction and stability control. What differs from car to
// car is in carSpecs.js. Flat world: x left, z ahead in the car's frame, SI units.
const G = 9.81, RPM = 60 / (2 * Math.PI), ETA = 0.9;
// Tyres hold a hard road almost twice as well as real ones, the engine pulls an eighth harder, the brakes bite a third harder and the body
// is lighter to turn: a bend at city speed is taken, not ploughed through, like in the games people know.
const ROAD = 1.85, PUNCH = 1.12, BITE = 1.32, SPIN = 1.45;

function torque(curve, rpm) {
  for (let i = 1; i < curve.length; i++) if (rpm < curve[i][0]) {
    const [a, b] = curve[i - 1], [c, d] = curve[i];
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

// The faster it goes on a hard road, the more the tyres hold, up to 1.75 times from 125 km/h on: a corner of the city is taken at a speed a real car would leave it at.
// Not so in life, but a wheel that does nothing at 120 km/h is no game (nothing of it on earth, snow or ice).
const HOLD = Number(new URLSearchParams(globalThis.location?.search || '').get('hold') ?? 0.75);

// Hands on the wheel, for keys that are only ever pressed or not. Pairs of numbers: up to 30 km/h, from 135 km/h on (seconds, shares).
// A press turns the wheels in two steps: quickly to FIRST of what the tyres can use, then slowly to all of it. So a tap is a small
// correction, a short press a lane change, and only a held key is the tightest turn the car can make. Letting go is quicker than
// turning in, and a press the other way takes the wheel through the middle faster still: left and right taps of the same length
// put the car in the next lane, pointing straight again.
const T_FIRST = [0.14, 0.24], FIRST = [0.6, 0.5], T_REST = [0.36, 0.50], T_BACK = [0.24, 0.32], ACROSS = 2.5;
const FINE = 1.7;
const USE = 0.9;            // how much of the tyres' grip a held key asks for: a little below all of it, so the front does not scrub

export class Drive {
  constructor() { this.use(SPECS.camry70); this.reset(); }

  // hubs: [x, y, z, radius] of the model, front left first
  use(spec, hubs = null) {
    const f = hubs ? hubs[0][2] : CAR_CFG.wheelbase / 2, b = hubs ? hubs[2][2] : -CAR_CFG.wheelbase / 2, L = f - b;
    this.s = spec; this.L = L; this.Rf = hubs ? hubs[0][3] : CAR_CFG.wheelRadius; this.Rr = hubs ? hubs[2][3] : CAR_CFG.wheelRadius;
    this.CG = b + L * spec.front;                       // the centre of mass, ahead of the middle of the body
    this.road = ROAD * clamp((1700 / spec.m) ** 0.25, 0.85, 1.05);      // a van of three tonnes does not corner like a coupe
    this.half = hubs ? Math.abs(hubs[0][0]) : CAR_CFG.halfTrack; this.IZ = spec.m * SPIN * (L / 2.82) ** 2; this.top = spec.tq.at(-1)[0];
  }

  // set down at a speed (m/s) with the wheels already rolling
  reset(v = 0) {
    const { gears, final } = this.s, R = this.Rf;
    this.gear = 1; this.ratio = gears[0]; this.rpm = 750; this.shift = 0; this.hold = 0;
    this.pedal = 0; this.brake = 0; this.demand = 0; this.trc = 1; this.hands = 0; this.ax = 0; this.ay = 0; this.handT = 0; this.slid = false; this.skid = 0; this.torque = 0;
    this.w = [0, 1, 2, 3].map((k) => ({ om: v / R, abs: 1, mu: 1, kp: 0.1, ap: 0.135, C: 1.5, B: 1.732, loose: 0, rr: 0.013, n: 0, slide: 0, front: k < 2 }));
    if (v > 3) { while (this.gear < gears.length && (v / R) * gears[this.gear - 1] * final * RPM > 2600) this.gear++; this.ratio = gears[this.gear - 1]; this.rpm = Math.max(750, (v / R) * this.ratio * final * RPM); }
  }

  // car: vx, vz, angVel, yaw, steer, wheels[{basePos, gy}], snow, wet. inp: thr, brk 0..1, hand, dir (1 or -1), steer -1..1
  step(car, dt, inp, slope, iceOk) {
    const S = this.s, { L, CG } = this, M = S.m, GEARS = S.gears, FINAL = S.final, HC = S.cg, IZ = this.IZ, R0 = S.pull > 0.5 ? this.Rf : this.Rr, last = GEARS.length;
    const N = S.dct ? 14 : 8, h = dt / N, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), W = this.w, wh = car.wheels;
    let vf = car.vx * fx + car.vz * fz, vl = car.vx * fz - car.vz * fx + car.angVel * CG, w = car.angVel;   // at the centre of mass
    const v0 = Math.hypot(vf, vl);

    for (let k = 0; k < 4; k++) {
      const { x: a, z: b } = wh[k].basePos, X = car.root.position.x + fz * a + fx * b, Z = car.root.position.z - fx * a + fz * b;
      const h = wh[k].gy || 0; tyreOn(W[k], car.underfoot ? car.underfoot.at(X, Z, h) : null, h, car.snow, car.wet, iceOk && car.snow > 0.3 ? iceAt(X, Z) : 0, S.off || 0); W[k].mu *= lerp(S.grip * this.road, 1, W[k].loose) * (1 + HOLD * clamp((v0 - 9) / 26, 0, 1) * (1 - W[k].loose)); if (car.flat?.[k]) { const off = car.flat[k] === 2; W[k].mu *= off ? 0.34 : 0.58; W[k].rr += off ? 0.2 : 0.075; }      // a cut tyre; 2: the wheel is gone, the hub drags      // a cut tyre (carWear.js): it holds worse and drags
      W[k].slide = 0;
    }
    const mu = (W[0].mu + W[1].mu) / 2, earth = (W[0].loose + W[1].loose + W[2].loose + W[3].loose) / 4, free = S.loose * clamp((mu / (S.grip * this.road) - 0.45) / 0.55, 0.22, 1) + earth * 0.14; this.earth = earth;      // on a wet road the electronics are stricter

    // a foot is not a switch
    const go = (p, t, up, dn) => p + clamp(t - p, -dn * dt, up * dt);
    this.pedal = go(this.pedal, inp.thr, 3.5, 8); this.brake = go(this.brake, inp.brk, 7, 14);
    this.handT = inp.hand ? 1.2 : Math.max(0, this.handT - dt);

    // Steering. A key is pressed or it is not, a wheel is turned: the hands between the two take time, the longer the faster the car goes
    // (a tap at 150 km/h moves it within the lane, a held key builds up to all the tyres can take), and they let go quicker than they
    // turn in. The wheels are turned as far as the tyres can use at this speed, and in a slide they run back towards where the car is going.
    const quick = clamp((v0 - 8) / 30, 0, 1), heavy = clamp((1550 / M) ** 0.5, 0.6, 1.1), was = this.hands, first = lerp(FIRST[0], FIRST[1], quick);
    const into = Math.abs(inp.steer) > Math.abs(was) && inp.steer * was >= 0;
    const pace = heavy * dt * (!into ? (inp.steer * was < 0 ? ACROSS : 1) / lerp(T_BACK[0], T_BACK[1], quick) : Math.abs(was) < first ? first / lerp(T_FIRST[0], T_FIRST[1], quick) : (1 - first) / lerp(T_REST[0], T_REST[1], quick));
    const fine = inp.fine ? FINE : 1;      // a stick is moved by a thumb that is slow already: the hands need less time of their own
    this.hands = was + clamp(inp.steer - was, -pace * fine, pace * fine);
    const ask = this.hands, full = CAR_CFG.steerLowRad;
    const grab = Math.sqrt(Math.max(0.3, 1 - (this.ax / (mu * G)) ** 2));      // what braking or pulling away leaves of the grip for the turn
    const ack = Math.min(full, Math.atan((L * (vf < -1 ? 0.3 : USE) * grab * mu * G) / Math.max(v0 * v0, 1)));      // the arc the tyres hold at this speed; backwards a third of it, or the nose swings round
    const beta = vf > 2.5 ? Math.atan2(vl - w * L * S.front, vf) : 0, own = Math.sign(beta) * Math.max(0, Math.abs(beta) - 0.09) * 0.85;
    car.steer = clamp(ask * Math.min(full, ack + W[0].ap * 0.25) + own, -full, full);
    const turn = Math.tan(ask * ack) / L;                                 // the turn asked for, rad per metre driven
    const cs = Math.cos(car.steer), sn = Math.sin(car.steer);

    // Automatic: high revs under load, 1500 when cruising
    this.demand += (this.pedal - this.demand) * (1 - Math.exp(-(this.pedal > this.demand ? 2.2 : 0.8) * dt));
    this.hold -= dt; this.shift = Math.max(0, this.shift - dt);
    const at = (g) => (Math.abs(vf) / R0) * GEARS[g - 1] * FINAL * RPM;       // by road speed, so that spinning wheels do not confuse it
    if (inp.dir < 0) { if (this.gear !== -1) { this.gear = -1; this.shift = 0.2; } } else {
      if (this.gear < 1) { this.gear = 1; this.shift = 0.2; }
      const up = lerp(S.cruise, S.line, this.demand ** 1.4), down = lerp(S.cruise * 0.6, S.line * 0.67, this.demand ** 2);
      if (this.hold <= 0) {
        let g = this.gear;
        if (g < last && at(g) > up && this.handT <= 0) g++;
        else while (g > 1 && at(g) < down && at(g - 1) < up * 0.93) g--;
        if (g !== this.gear) { this.gear = g; this.shift = S.shift; this.hold = 0.3 + S.shift; }
      }
    }
    const goal = this.gear < 0 ? -S.rev : GEARS[this.gear - 1];
    this.ratio = Math.sign(this.ratio) !== Math.sign(goal) ? goal : lerp(this.ratio, goal, 1 - Math.exp(-(S.dct ? 30 : 14) * dt));
    const gr = this.ratio * FINAL, lock = this.gear > 1 && this.shift <= 0 && !this.handT ? 6 : 1;

    let ax = 0, ay = 0, drift = 0;
    for (let i = 0; i < N; i++) {
      // engine -> converter or clutch -> the axles that pull
      const mean = (W[0].om + W[1].om) * 0.5 * S.pull + (W[2].om + W[3].om) * 0.5 * (1 - S.pull), nt = Math.abs(mean * gr) * RPM * (mean * gr >= 0 ? 1 : -1);
      const cut = this.shift > 0 ? (S.dct ? 0.25 : 0.55) : 1, over = vf > S.vmax / 3.6 || (this.gear < 0 && vf < -CAR_CFG.vReverseMax) ? 0 : 1;
      let thr = this.pedal * this.trc * cut * over;
      if (this.rpm < 760) thr = Math.max(thr, (760 - this.rpm) / 160);
      const Te = torque(S.tq, this.rpm) * PUNCH * Math.min(1, thr) - (1 - Math.min(1, thr)) * (this.rpm > 760 ? 12 + this.rpm * 0.0065 : 0);
      const sr = clamp(nt / Math.max(this.rpm, 300), -1, 1.6), q = (S.dct ? 7.5e-5 : 4.3e-5) * lock * (S.tq[S.tq.length >> 1][1] / 243) * this.rpm * this.rpm;
      let Tp = sr < 1 ? q * (1 - Math.max(0, sr) ** 4) : -q * Math.min(0.6, (sr - 1) * 2);
      // a clutch never pulls harder than it takes to bring both sides to one speed (light wheels on a short gear would ring like a bell)
      let give = 1 / S.inertia; for (let k = 0; k < 4; k++) give += (gr * gr * 0.5 * (k < 2 ? S.pull : 1 - S.pull) ** 2) / (1.6 + h * (W[k].K || 0) * 0.11);
      const both = Math.abs((this.rpm - nt) / RPM + (Te / S.inertia) * h) / (h * give); Tp = clamp(Tp, -both, both);
      const Tt = Tp * (!S.dct && lock === 1 && sr < 0.88 && Tp > 0 ? 1.85 - 0.966 * Math.max(0, sr) : 1);
      this.rpm = clamp(this.rpm + ((Te - Tp) / S.inertia) * h * RPM, 500, this.top + 50);
      const hold = !inp.thr && Math.abs(vf) < 1.6 ? 0 : 1;                   // auto hold: it does not creep at the lights
      const Td = Tt * gr * ETA * 0.5 * hold;
      this.torque = Te;

      // weight: under brakes on the nose, in a bend on the outer wheels
      const dz = (M * this.ax * HC) / L, dx = (M * this.ay * HC) / (2 * this.half), wing = (S.df || 0) * vf * vf * 0.5, nose = S.front - 0.03, A = (M * G * S.front) / 2 + wing * nose, B = (M * G * (1 - S.front)) / 2 + wing * (1 - nose);
      let Fx = 0, Fy = 0, Mz = 0, kap = 0;
      // a locking differential pulls the two wheels of the axle together, on all-wheel drive the axles too
      const lk = (a, b, t) => clamp((b.om - a.om) * 90, -t, t), dr = lk(W[2], W[3], S.lsd), df = S.pull > 0 && S.pull < 1 ? lk(W[0], W[1], S.lsd * 0.4) : 0, dc = S.pull > 0 && S.pull < 1 ? clamp((W[2].om + W[3].om - W[0].om - W[1].om) * 25, -350, 350) : 0;
      for (let k = 0; k < 4; k++) {
        const t = W[k], { x: a0, z: b0 } = wh[k].basePos, a = Math.sign(a0) * this.half, b = b0 - CG, f = b0 > 0;
        const half = f ? A - dz / 2 : B + dz / 2, room = Math.max(0, half - 60);      // the outer wheel takes what the inner one gives up and no more: a lifted wheel adds no weight
        t.n = Math.max(60, half - Math.sign(a) * clamp(dx * (f ? 0.58 : 0.42), -room, room));
        const R = f ? this.Rf : this.Rr, Tk = f ? Td * S.pull + (k === 0 ? df : -df) + dc : Td * (1 - S.pull) + (k === 2 ? dr : -dr) - dc;
        const pf = vf - w * a, pl = vl + w * b, u = f ? pf * cs + pl * sn : pf, s = f ? pl * cs - pf * sn : pl;
        const m = t.mu * (1.03 - 0.075 * (t.n / (M * G / 4) - 1)), d = Math.max(Math.abs(u), 1.6);
        const sx = (t.om * R - u) / d, sy = -s / d, r = Math.max(1e-3, Math.hypot(sx / t.kp, sy / t.ap));
        const F = m * t.n * Math.sin(t.C * Math.atan(t.B * r));
        const Kx = F / r / t.kp / d;                                         // force per m/s of slip: the implicit step below stays calm
        let Tb = this.brake * (f ? S.brake[0] : S.brake[1]) * BITE * t.abs;
        if (inp.hand && !f) Tb = Math.max(Tb, 1900, 1.7 * m * t.n * R);      // the handbrake locks the rear wheels whatever the tyres hold: that is what starts the slide
        Tb += t.rr * (1 + t.loose * v0 * 0.025) * t.n * R;
        t.K = Kx; const I = 1.3 + 0.35 * (f ? S.pull > 0 : S.pull < 1);
        let om = (t.om + (h / I) * (Tk + R * Kx * u)) / (1 + (h / I) * R * R * Kx);
        const db = ((h / I) * Tb) / (1 + (h / I) * R * R * Kx); om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db;
        t.om = om;
        const lx = clamp(Kx * (om * R - u), -m * t.n, m * t.n), cap = Math.sqrt(Math.max(0, (m * t.n) ** 2 - (f ? 0.5 : 1) * lx * lx));   // the front keeps most of its side grip under power: the car still turns
        const ly = clamp((F / r) * (sy / t.ap) * 0.93, -cap, cap), k1 = (om * R - u) / Math.max(Math.abs(u), 1.6);
        const lock1 = !(inp.hand && !f) && this.brake > 0.05 && Math.abs(vf) > 1.8 && k1 * Math.sign(vf) < -1.25 * t.kp;
        t.abs = clamp(t.abs + (lock1 ? -22 : 9) * h, 0.12, 1);
        if (f ? S.pull > 0 : S.pull < 1) kap = Math.max(kap, (k1 * Math.sign(gr)) / t.kp);
        t.slide = Math.max(t.slide, r > 1.15 ? Math.hypot(om * R - u, s) * Math.min(1, (r - 1.15) * 2) : 0);
        const X = f ? lx * cs - ly * sn : lx, Y = f ? lx * sn + ly * cs : ly;
        Fx += X; Fy += Y; Mz += b * Y - a * X;
      }
      // traction control lets the tyres work a little past the peak, no more
      this.trc = clamp(this.trc + (this.pedal > 0.05 && kap > (1.5 + S.loose * 2.5) * (1 - 0.4 * Math.abs(this.hands) * S.pull) + earth * 1.3 + drift * (1 - S.pull) * 9 ? -9 : 3.5) * h, 0.04, 1);
      // The car is held to the turn the wheel asks for, the way a stability system does it with single brakes, only without losing speed:
      // it starts to turn at once, stops turning when the key is let go and does not swing. The handbrake is a clear wish, so then it waits.
      if (inp.hand && v0 > 5) this.slid = true;                            // it stays a slide until the car runs straight again
      if (!this.handT && !this.slid && Math.abs(vf) > 2) {
        const e = vf * turn - w, dead = free * 0.3, stop = e * w < 0, lim = (stop ? 0.6 : 0.35) * mu * M * G;      // it is quicker to stop a turn than to start one: the nose never runs ahead of the road
        Mz += clamp((e - clamp(e, -dead, dead)) * IZ * (stop ? 22 : 8), -lim, lim) * Math.min(1, (Math.abs(vf) - 2) / 4);
      }
      // A slide is asked for with the handbrake; without it the car holds its line and the wheel is for turning, not for drifting.
      // Holding a slide on three keys needs a good driver, so he is there: steering into the slide keeps it at some 40 degrees, a free wheel lets it
      // run out, steering against it ends it. Beyond the catch the car spins as it should; with the handbrake pulled nobody helps.
      if (!inp.hand && vf > 1 && vf * vf + vl * vl > 20) {
        const be = Math.atan2(vl, vf), sd = Math.sign(be), a = Math.abs(be);
        if (a < 0.1) this.slid = false; drift = this.slid ? clamp((a - 0.2) * 5, 0, 1) : 0;
        if (this.slid) { if (a > 0.08) { const into = -inp.steer * sd, most = into > 0 ? 0.60 : into < 0 ? 0.05 : 0.17, grow = sd * (this.ay / Math.max(vf, 5) - w); Mz += sd * IZ * clamp((a - most) * 11 + grow * 4.2, 0, 6.5) * Math.min(1, (a - 0.08) * 7) * Math.min(1, mu * 1.2); } }
        else {
          // the tail: how far the rear axle slides sideways (in a tight turn at walking pace the middle of the car moves sideways too, that is no slide)
          const br = Math.atan2(vl - w * L * S.front, vf), sr = Math.sign(br), ar = Math.abs(br);
          const most = 0.10 + free * 0.06; if (ar > most) Mz += sr * IZ * clamp((ar - most) * 90 + sr * (this.ay / Math.max(vf, 5) - w) * 8, 0, 16) * Math.min(1, mu * 1.2);
        }
      }
      Fx -= vf * Math.abs(vf) * S.cda + M * G * slope;
      ax = Fx / M; ay = Fy / M;
      const f1 = 1 - Math.exp(-13 * h); this.ax += (ax - this.ax) * f1; this.ay += (ay - this.ay) * f1;
      // the frame turns with the car
      const dw = (Mz / IZ) * h, nf = vf + (ax + w * vl) * h, nl = vl + (ay - w * vf) * h;
      vf = nf; vl = nl; w = clamp(w + dw, -6, 6); car.yaw += w * h;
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
