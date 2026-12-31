import * as THREE from 'three';
import { reach, spin } from './poses.js';
import { ragBones } from './ragdoll.js';

// Arms, legs and back bent on top of whatever clip is playing: fists up, a blow, a blow taken, a hand waving, a medic on his knees.
// Metres from the ground under the person: l to his left, u up, f ahead.
const KEYS = ['spine', 'neck', 'lArm', 'lFore', 'rArm', 'rFore', 'lUpLeg', 'lLeg', 'lFoot', 'rUpLeg', 'rLeg', 'rFoot'];
const V = () => new THREE.Vector3(), a = V(), b = V(), t = V(), pole = V(), ax = V(), q = new THREE.Quaternion(), q1 = new THREE.Quaternion();
const mix = (x, y, k) => x + (y - x) * k, ease = (k) => k * k * (3 - 2 * k);
// how far out the fist is, 0..1, for the share k of the blow: out fast, back slowly
export const swing = (k) => (k < 0.3 ? 1 - (1 - k / 0.3) ** 3 : k < 0.42 ? 1 : 1 - ease(Math.min(1, (k - 0.42) / 0.58)));

export class Limbs {
  constructor(bones) {
    this.b = bones; this.on = false; this.p0 = V(); this.p1 = V();
    this.grip = { 1: this._grip(bones.lHand, 1), '-1': this._grip(bones.rHand, -1) };
    this.rec = [...KEYS.filter((k) => bones[k]).map((k) => bones[k]), bones.lHand, bones.rHand, ...this.grip[1].map((f) => f.o), ...this.grip[-1].map((f) => f.o)].map((o) => ({ o, was: new THREE.Quaternion(), set: new THREE.Quaternion() }));
  }

  // how every finger is turned in a closed fist: found once, the bones are left as they were
  _grip(hand, side) {
    const F = hand.children.filter((c) => /Finger[1-4]$/.test(c.name)), T = hand.children.find((c) => /Finger0$/.test(c.name)), out = []; if (F.length < 2) return out; hand.updateWorldMatrix(true, true);
    const line = F[F.length - 1].getWorldPosition(V()).sub(F[0].getWorldPosition(V())).normalize().multiplyScalar(side), all = [...F, ...(T ? [T] : [])], was = []; for (const f of all) f.traverse((o) => was.push([o, o.quaternion.clone()]));
    for (const f of F) for (let o = f, i = 0; o && i < 3; o = o.children[0], i++) { spin(o, q.setFromAxisAngle(line, [1.3, 1.6, 1.0][i])); out.push({ o, q: o.quaternion.clone() }); }
    if (T) { const pad = F[1].getWorldPosition(V()), up = V().subVectors(pad, hand.getWorldPosition(V())).normalize(), tip = T.children[0] || T; const d0 = tip.getWorldPosition(V()).sub(T.getWorldPosition(V())).normalize(), d1 = d0.clone().addScaledVector(line, 0.7).addScaledVector(up, 0.3).normalize(); spin(T, q.setFromUnitVectors(d0, d1)); out.push({ o: T, q: T.quaternion.clone() }); }
    for (const [o, w] of was) o.quaternion.copy(w); hand.updateMatrixWorld(true); return out;
  }
  // a closed fist in line with the forearm, the palm turned to (l, u, f)
  fist(side, g, l, u, f) {
    const B = this.b, H = side > 0 ? B.lHand : B.rHand, E = side > 0 ? B.lFore : B.rFore, G = this.grip[side]; if (g < 0.01 || !G.length) return; const idx = G[0].o, mid = G[3].o, pin = G[G.length - 4]?.o || mid;
    H.getWorldPosition(a); E.getWorldPosition(b); const arm = t.subVectors(a, b).normalize(), fin = mid.getWorldPosition(b).sub(a).normalize(); q.setFromUnitVectors(fin, arm); if (g < 1) q.slerp(q1.identity(), 1 - g); spin(H, q);
    idx.getWorldPosition(a); pin.getWorldPosition(b); b.sub(a).multiplyScalar(side).cross(arm).normalize(); this.dir(pole, l, u, f).addScaledVector(arm, -pole.dot(arm)).normalize();      // where the palm looks, and where it has to
    let r = Math.atan2(ax.crossVectors(b, pole).dot(arm), b.dot(pole)) * g; r = Math.max(-1.5, Math.min(1.5, r)); a.copy(arm); spin(E, q.setFromAxisAngle(a, r * 0.45)); spin(H, q.setFromAxisAngle(a, r * 0.55)); for (const k of G) k.o.quaternion.slerp(k.q, g);
  }

  // the mixer writes only what has changed since its last time: what it did not write is put back here
  undo() {
    if (!this.on) return; this.on = false; const H = this.b.hips;
    for (const r of this.rec) if (r.o.quaternion.equals(r.set)) r.o.quaternion.copy(r.was);
    if (H.position.equals(this.p1)) H.position.copy(this.p0);
  }
  begin(x, y, z, yaw) { this.undo(); this.x = x; this.y = y; this.z = z; this.s = Math.sin(yaw); this.c = Math.cos(yaw); for (const r of this.rec) r.was.copy(r.o.quaternion); this.p0.copy(this.b.hips.position); return this; }
  end() { this.on = true; for (const r of this.rec) r.set.copy(r.o.quaternion); this.p1.copy(this.b.hips.position); }

  dir(v, l, u, f) { return v.set(this.c * l + this.s * f, u, -this.s * l + this.c * f); }
  at(v, l, u, f) { this.dir(v, l, u, f); v.x += this.x; v.y += this.y; v.z += this.z; return v; }
  turn(bone, l, u, f, k) { if (bone && k) spin(bone, q.setFromAxisAngle(this.dir(ax, l, u, f), k)); }
  // side: 1 the left hand, -1 the right one; g: how much of it
  arm(side, l, u, f, g = 1, out = 0.8, down = -0.7, back = -0.35) {
    if (g < 0.01) return; const B = this.b, H = side > 0 ? B.lHand : B.rHand; this.at(t, l, u, f); if (g < 1) { H.getWorldPosition(b); t.lerpVectors(b, t, g); }
    reach(side > 0 ? B.lArm : B.rArm, side > 0 ? B.lFore : B.rFore, H, t, this.dir(pole, side * out, down, back).normalize());
  }
  leg(side, l, u, f, g = 1, knee = [0.15, 0.3, 1]) {
    const B = this.b, F = side > 0 ? B.lFoot : B.rFoot; this.at(t, l, u, f); if (g < 1) { F.getWorldPosition(b); t.lerpVectors(b, t, g); }
    reach(side > 0 ? B.lUpLeg : B.rUpLeg, side > 0 ? B.lLeg : B.rLeg, F, t, this.dir(pole, side * knee[0], knee[1], knee[2]).normalize());
  }
  get neck() { return this.b.neck.getWorldPosition(a).y - this.y; }

  // g: fists up 0..1; S: { side, k 0..1, up: from below }; hurt: 1 at the moment he is hit, then less
  box(g, S, hurt = 0) {
    const n = this.neck, k = S ? swing(S.k) : 0, d = S?.side || 1, B = this.b;
    this.turn(B.spine, 0, 1, 0, -d * 0.62 * k); this.turn(B.spine, 1, 0, 0, 0.10 * g + 0.16 * k - 0.42 * hurt); this.turn(B.neck, 1, 0, 0, -0.5 * hurt + 0.10 * g);
    for (const s of [1, -1]) {
      const my = S && s === d ? k : 0, low = S?.up ? Math.max(0, 1 - Math.abs(S.k - 0.12) / 0.16) * 0.42 : 0;
      this.arm(s, s * mix(0.155, 0.02, my), n + mix(-0.10 - (s > 0 ? 0 : 0.03), S?.up ? 0.14 : 0.05, my) - low, mix(s > 0 ? 0.32 : 0.26, 0.70, my), Math.max(g, my), 0.7, -0.85, -0.2);
      this.fist(s, Math.max(g, my), S?.up && s === d ? 0 : -s * (1 - my), S?.up && s === d ? 0.2 : -0.35 - my, S?.up && s === d ? -1 : -0.2 * (1 - my));
    }
  }
  // sits with a cup: the hand rests before the chest and comes up to the mouth every nine seconds or so
  sip(time) { const u = (time % 9) / 9, k = u < 0.07 ? ease(u / 0.07) : u < 0.20 ? 1 : u < 0.27 ? 1 - ease((u - 0.20) / 0.07) : 0, n = this.neck; this.arm(-1, mix(-0.2, -0.09, k), mix(n - 0.3, n - 0.05, k), mix(0.37, 0.19, k), 1, 0.75, -0.6, -0.3); this.turn(this.b.neck, 1, 0, 0, -0.10 * k); }
  // calls for help with one arm over the head
  wave(time, g = 1) { const n = this.neck; this.arm(-1, -0.30 + 0.14 * Math.sin(time * 7), n + 0.46, 0.12, g, 0.9, -0.1, -0.2); this.arm(1, 0.20, n - 0.18, 0.28, g * 0.7); }
  // on both knees, the hands press on a chest before him
  kneel(k, beat = 0) {
    const B = this.b, H = B.hips; H.getWorldPosition(b); const y = b.y - this.y; k = ease(Math.min(1, k));
    H.position.copy(H.parent.worldToLocal(this.at(t, 0, mix(y, 0.50, k), mix(0, -0.16, k)))); H.updateMatrixWorld(true);
    for (const s of [1, -1]) this.leg(s, s * 0.12, mix(0.08, 0.09, k), mix(0, -0.56, k), 1, [0.12, -0.45, 1]);
    this.turn(B.spine, 1, 0, 0, (0.62 + 0.07 * beat) * k); this.turn(B.neck, 1, 0, 0, 0.12 * k);
    for (const s of [1, -1]) this.arm(s, s * 0.035, 0.30 - 0.05 * beat, 0.47, k, 0.5, 0.1, -0.2);
  }
}

// the ones of a near skeleton of the crowd, null for a model that has no such bones
export const limbsOf = (s) => { if (s.limbs !== undefined) return s.limbs; const r = (s.rag ??= ragBones(s.holder, 'rb') || 'no'); return (s.limbs = r === 'no' ? null : new Limbs(r)); };
export const bend = (s, p, f) => { const L = limbsOf(s); if (!L) return; L.begin(p.x, p.y, p.z, p.yaw); f(L); L.end(); };
