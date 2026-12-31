import { clamp, PLAYER_CFG } from './config.js';

// What the clips of the hero do not have, so that he does not move like a board on wheels: the body leans into the push and
// back under the brake, banks into a turn, is squashed by a landing and springs back, the chest turns first and the head looks
// where he goes, he breathes, looks about when he stands, throws his arms up in a jump. The steps keep time with the real speed.
// A spring: goes after its target, runs a little past it, settles.
class Spr {
  constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; }
  step(to, dt) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((to - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; }
}

export class HeroMotion {
  constructor(player) {
    this.p = player; this.pitch = new Spr(70, 11); this.roll = new Spr(85, 12); this.sq = new Spr(300, 17); this.twist = new Spr(60, 10); this.look = new Spr(26, 8); this.air = new Spr(120, 16);
    this.t = 0; this.pvx = 0; this.pvz = 0; this.pyaw = player.yaw; this.floor = true; this.vy = 0; this.turn = 0; this.spd = 0;
  }

  // after the mixer, before the bones are touched: the whole figure
  update(dt) {
    const P = this.p, A = P.avatarYaw; if (!A || !(dt > 0)) return;
    this.t += dt;
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), fwd = ((P.vx - this.pvx) * s + (P.vz - this.pvz) * c) / dt, spd = Math.hypot(P.vx, P.vz); this.pvx = P.vx; this.pvz = P.vz; this.spd = spd;
    let dy = P.yaw - this.pyaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.pyaw = P.yaw; this.turn += (clamp(dy / dt, -9, 9) - this.turn) * Math.min(1, dt * 14);
    const run = clamp((spd - 2.4) / 3, 0, 1);
    A.rotation.order = 'YXZ';
    A.rotation.x = this.pitch.step(clamp(fwd * 0.017, -0.17, 0.2) + run * 0.075, dt);
    A.rotation.z = this.roll.step(clamp(-this.turn * spd * 0.013, -0.2, 0.2), dt);
    // a landing presses him down, the harder the faster he fell
    if (P.onFloor && !this.floor) this.sq.v -= clamp(-this.vy * 0.24, 0.5, 2.4);
    this.floor = P.onFloor; this.vy = P.vy;
    const q = this.sq.step(0, dt); if (Math.abs(q) < 0.002 && Math.abs(this.sq.v) < 0.02) A.scale.setScalar(1); else A.scale.set(1 - q * 0.3, 1 + q * 0.62, 1 - q * 0.3);
    this.air.step(P.onFloor ? 0 : 1, dt);
    // the feet do not slide: a clip made for one speed is played as fast as he really goes
    const W = P.actions?.walk, R = P.actions?.run;
    if (W && R) { W.timeScale = clamp(spd / PLAYER_CFG.walk, 0.6, 1.5); R.timeScale = clamp(spd / PLAYER_CFG.run, 0.72, 1.2); }
  }

  // inside the begin and end of limbs.js; quiet: no fight goes on, the head is free to look about
  bones(L, quiet) {
    const B = L.b, t = this.t, spd = this.spd, still = spd < 0.25;
    L.turn(B.spine, 0, 1, 0, this.twist.step(clamp(this.turn * 0.055, -0.3, 0.3), 1 / 60));
    L.turn(B.spine, 1, 0, 0, still ? 0.014 * Math.sin(t * 1.5) : 0.02 * Math.sin(t * (spd > 3 ? 5.2 : 2.6)));
    const want = !quiet ? 0 : still ? 0.34 * Math.sin(t * 0.37) + 0.2 * Math.sin(t * 0.13 + 1.3) : clamp(this.turn * 0.09, -0.45, 0.45);
    L.turn(B.neck, 0, 1, 0, this.look.step(want, 1 / 60));
    // in the air: arms out and up, one knee pulled in
    const a = clamp(this.air.x, 0, 1);
    if (a > 0.03 && quiet) { const n = L.neck; L.arm(1, 0.46, n + 0.06, 0.12, a, 0.9, 0.1, -0.2); L.arm(-1, -0.46, n + 0.02, 0.05, a, 0.9, 0.1, -0.2); L.leg(1, 0.13, 0.26, 0.2, a * 0.9); L.leg(-1, -0.13, 0.08, -0.16, a * 0.7); }
  }
}
