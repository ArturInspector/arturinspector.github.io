import * as THREE from 'three';
import { clamp, PLAYER_CFG } from './config.js';
import { ragBones } from './ragdoll.js';
import { spin } from './poses.js';

// What the clips of the hero do not have, so that he does not move like a board on wheels: the body leans into the push and
// back under the brake, banks into a turn, is squashed by a landing and springs back, the chest turns first and the head looks
// where he goes, he breathes, looks about when he stands, throws his arms up in a jump.
// The feet do not slide. His clips were made for a stroll of 1.3 m/s and a jog of 2.6, he walks at 1.9 and runs at 5.6: each
// clip is measured once (how fast its feet go over the ground), then played faster and its stride made longer by as much as is
// missing, the legs bent anew to where the feet have to be. Arms loosen in a walk and pump in a run.
// A spring: goes after its target, runs a little past it, settles.
class Spr {
  constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; }
  step(to, dt) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((to - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; }
}

const v3 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), FEET = [[1, 'lFoot'], [-1, 'rFoot']], HANDS = [[1, 'lHand'], [-1, 'rHand']];
const wrap1 = (x) => x - Math.floor(x);

export class HeroMotion {
  constructor(player) {
    this.p = player; this.pitch = new Spr(70, 11); this.roll = new Spr(85, 12); this.sq = new Spr(300, 17); this.twist = new Spr(60, 10); this.look = new Spr(26, 8); this.air = new Spr(120, 16);
    this.t = 0; this.pvx = 0; this.pvz = 0; this.pyaw = player.yaw; this.floor = true; this.vy = 0; this.turn = 0; this.spd = 0;
    this.cal = null; this.skin = null; this.ks = { walk: 1, run: 1 }; this.foot = { 1: [0, 0, 0], '-1': [0, 0, 0] };
  }

  // What the clips of this skin are: T seconds, v m/s over the ground, mid: where a foot is under him, low: how high it stands,
  // ph: the share of the clip at which the left foot passes under him going back. Played on a mixer of its own, the bones put back.
  _measure() {
    const P = this.p, e = P._skinEntry, A = P.actions; this.skin = e; this.cal = null; if (!e || !A?.walk || !A?.run) return;
    const B = (e.rag ??= ragBones(e.root, e.def.rig) || 'no'); if (B === 'no' || !B.lFoot || !B.hips) return;
    const root = A.walk.getRoot(), keep = []; root.traverse((o) => keep.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
    const mx = new THREE.AnimationMixer(root), s = Math.sin(P.yaw), c = Math.cos(P.yaw), R = P.root.position, cal = {}, N = 48;
    for (const name of ['walk', 'run']) {
      const a = mx.clipAction(A[name].getClip()), T = a.getClip().duration, f = [], y = []; a.play();
      for (let i = 0; i < N; i++) { a.time = (i / N) * T; mx.update(0); B.lFoot.getWorldPosition(v3); f.push((v3.x - R.x) * s + (v3.z - R.z) * c); y.push(v3.y - R.y); }
      a.stop();
      const lo = Math.min(...f), hi = Math.max(...f), low = Math.min(...y), mid = (lo + hi) / 2; let sum = 0, n = 0, ph = 0, best = 1e9;
      for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (y[i] < low + 0.03 && y[j] < low + 0.03) { sum += (f[i] - f[j]) / (T / N); n++; if (f[i] >= mid && f[j] < mid && Math.abs(f[i] - mid) < best) { best = Math.abs(f[i] - mid); ph = i / N; } } }
      cal[name] = { T, v: Math.max((2 * (hi - lo)) / T, n ? sum / n : 0, 0.5), mid, low, ph };
    }
    mx.stopAllAction(); mx.uncacheRoot(root); for (const [o, p, q, sc] of keep) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); } root.updateMatrixWorld(true);
    this.cal = cal;
  }
  // player.js: from a walk into a run and back the same foot goes on leading
  sync(from, to, a, b) { const C = this.cal; if (!C?.[from] || !C[to]) return false; b.time = wrap1(a.time / C[from].T - C[from].ph + C[to].ph) * C[to].T; return true; }

  // after the mixer, before the bones are touched: the whole figure
  update(dt) {
    const P = this.p, A = P.avatarYaw; if (!A || !(dt > 0)) return;
    this.t += dt;
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), fwd = ((P.vx - this.pvx) * s + (P.vz - this.pvz) * c) / dt, spd = Math.hypot(P.vx, P.vz); this.pvx = P.vx; this.pvz = P.vz; this.spd = spd;
    let dy = P.yaw - this.pyaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.pyaw = P.yaw; this.turn += (clamp(dy / dt, -9, 9) - this.turn) * Math.min(1, dt * 14);
    const run = clamp((spd - 2.4) / 3, 0, 1);
    if (this.skin !== P._skinEntry && P.onFloor && spd < 0.3) this._measure();
    A.rotation.order = 'YXZ';
    A.rotation.x = this.pitch.step(clamp(fwd * 0.017, -0.17, 0.2) + run * 0.115, dt);
    A.rotation.z = this.roll.step(clamp(-this.turn * spd * 0.013, -0.2, 0.2), dt);
    // a landing presses him down, the harder the faster he fell
    if (P.onFloor && !this.floor) this.sq.v -= clamp(-this.vy * 0.24, 0.5, 2.4);
    this.floor = P.onFloor; this.vy = P.vy;
    const q = this.sq.step(0, dt); if (Math.abs(q) < 0.002 && Math.abs(this.sq.v) < 0.02) A.scale.setScalar(1); else A.scale.set(1 - q * 0.3, 1 + q * 0.62, 1 - q * 0.3);
    this.air.step(P.onFloor ? 0 : 1, dt);
    // the feet do not slide: a clip made for one speed is played as fast as he really goes
    const W = P.actions?.walk, R = P.actions?.run;
    if (W && R) {
      const C = this.cal, rw = spd / (C ? C.walk.v : 1.3), rr = spd / (C ? C.run.v : 2.7);
      // half of what is missing comes from quicker steps, half from longer ones; without the bones of the legs all of it from the first
      W.timeScale = C ? clamp(rw ** 0.55, 0.5, 1.4) : clamp(rw, 0.6, 1.5); R.timeScale = C ? clamp(rr ** 0.45, 0.8, 1.42) : clamp(rr, 0.72, 1.5);
      this.ks.walk = C ? clamp(rw / W.timeScale, 0.7, 1.3) : 1; this.ks.run = C ? clamp(rr / R.timeScale, 0.85, 1.6) : 1;
    }
  }

  // the stride of the clip made longer (or shorter), the hips a little lower for it, the feet kept as the clip turned them
  _stride(L, arms) {
    const P = this.p, A = P.actions, C = this.cal, B = L.b; if (!C || !A?.walk || !A.run) return;
    const ww = A.walk.getEffectiveWeight(), wr = A.run.getEffectiveWeight(), w = Math.min(1, ww + wr) * (1 - clamp(this.air.x, 0, 1)); if (w < 0.02) return;
    const k = 1 + ((this.ks.walk - 1) * ww + (this.ks.run - 1) * wr) / (ww + wr), mid = (C.walk.mid * ww + C.run.mid * wr) / (ww + wr), low = (C.walk.low * ww + C.run.low * wr) / (ww + wr);
    if (Math.abs(k - 1) > 0.015) {
      for (const [s, name] of FEET) { const F = B[name], o = this.foot[s]; F.getWorldPosition(v3); const dx = v3.x - L.x, dz = v3.z - L.z; o[0] = dx * L.c - dz * L.s; o[1] = v3.y - L.y; o[2] = dx * L.s + dz * L.c; }
      const drop = clamp((k - 1) * 0.1, 0, 0.06) * w, H = B.hips; if (drop > 0.002) { H.getWorldPosition(v3); v3.y -= drop; H.position.copy(H.parent.worldToLocal(v3)); H.updateMatrixWorld(true); }
      for (const [s, name] of FEET) {
        const F = B[name], o = this.foot[s], kk = 1 + (k - 1) * w; F.getWorldQuaternion(q0);
        L.leg(s, o[0], low + (o[1] - low) * (1 + (kk - 1) * 0.7), mid + (o[2] - mid) * kk, 1, [0.1 * s, 0.25, 1]);
        F.getWorldQuaternion(q1); spin(F, q0.multiply(q1.invert()));
      }
    }
    // arms: a walk with the elbows a little bent and a shorter swing, a run that pumps
    if (!arms) return; const n = L.neck;
    for (const [s, name] of HANDS) {
      B[name].getWorldPosition(v3); const dx = v3.x - L.x, dz = v3.z - L.z, l = dx * L.c - dz * L.s, u = v3.y - L.y, f = dx * L.s + dz * L.c;
      if (ww > 0.05) L.arm(s, l * 0.94, u + 0.045, 0.05 + f * 0.78, ww * 0.9 * w, 0.3, -0.25, -1);
      if (wr > 0.05) L.arm(s, l * 0.9, Math.min(u + 0.03 + Math.max(0, f) * 0.12, n - 0.12), f * (1 + (this.ks.run - 1) * 0.5), wr * 0.85 * w, 0.45, -0.35, -1);
    }
  }

  // inside the begin and end of limbs.js; quiet: no fight goes on, the head is free to look about
  bones(L, quiet) {
    const B = L.b, t = this.t, spd = this.spd, still = spd < 0.25;
    this._stride(L, quiet);
    L.turn(B.spine, 0, 1, 0, this.twist.step(clamp(this.turn * 0.055, -0.3, 0.3), 1 / 60));
    L.turn(B.spine, 1, 0, 0, still ? 0.014 * Math.sin(t * 1.5) : 0.02 * Math.sin(t * (spd > 3 ? 5.2 : 2.6)));
    const want = !quiet ? 0 : still ? 0.34 * Math.sin(t * 0.37) + 0.2 * Math.sin(t * 0.13 + 1.3) : clamp(this.turn * 0.09, -0.45, 0.45);
    L.turn(B.neck, 0, 1, 0, this.look.step(want, 1 / 60));
    // in the air: arms out and up, one knee pulled in
    const a = clamp(this.air.x, 0, 1);
    if (a > 0.03 && quiet) { const n = L.neck; L.arm(1, 0.46, n + 0.06, 0.12, a, 0.9, 0.1, -0.2); L.arm(-1, -0.46, n + 0.02, 0.05, a, 0.9, 0.1, -0.2); L.leg(1, 0.13, 0.26, 0.2, a * 0.9); L.leg(-1, -0.13, 0.08, -0.16, a * 0.7); }
  }
}
