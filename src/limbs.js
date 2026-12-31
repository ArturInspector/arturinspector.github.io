import * as THREE from 'three';
import { reach, spin } from './poses.js';
import { ragBones } from './ragdoll.js';

// Arms, legs and back bent on top of whatever clip is playing: fists up, a blow, a blow taken, a hand waving, a medic on his knees.
// Metres from the ground under the person: l to his left, u up, f ahead.
const KEYS = ['spine', 'neck', 'lArm', 'lFore', 'rArm', 'rFore', 'lUpLeg', 'lLeg', 'lFoot', 'rUpLeg', 'rLeg', 'rFoot'];
const V = () => new THREE.Vector3(), a = V(), b = V(), t = V(), pole = V(), ax = V(), q = new THREE.Quaternion(), q1 = new THREE.Quaternion(), qL = new THREE.Quaternion(), qR = new THREE.Quaternion();
const mix = (x, y, k) => x + (y - x) * k, ease = (k) => k * k * (3 - 2 * k);
// A blow, by the share k of its time. First the fist goes back and the weight onto the back foot (wind), then it is thrown: out
// fast, held for a moment where it lands, back slowly (swing).
export const wind = (k) => (k < 0.2 ? Math.sin((k / 0.2) * Math.PI) : 0);
export const swing = (k) => (k < 0.1 ? 0 : k < 0.3 ? 1 - (1 - (k - 0.1) / 0.2) ** 3 : k < 0.44 ? 1 : 1 - ease(Math.min(1, (k - 0.44) / 0.56)));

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

  // The whole body throws it: the hips go forward and down, the other foot takes a step, the chest turns behind the fist and the
  // head stays on the man. w: back before the blow 0..1, k: how far out it is 0..1, d: the hand, deep: how much of a step
  _drive(w, k, d, deep = 1) {
    const B = this.b, H = B.hips, e = k - 0.45 * w; if (Math.abs(e) < 0.01 && w < 0.01) return;
    const P = [1, -1].map((s) => { const F = s > 0 ? B.lFoot : B.rFoot; F.getWorldPosition(a); const dx = a.x - this.x, dz = a.z - this.z; return [dx * this.c - dz * this.s, a.y - this.y, dx * this.s + dz * this.c, F, F.getWorldQuaternion(s > 0 ? qL : qR)]; });
    H.getWorldPosition(b); this.dir(t, -d * 0.03 * k, -0.05 * k * deep - 0.03 * w, (0.13 * k - 0.05 * w) * deep); b.add(t); H.position.copy(H.parent.worldToLocal(b)); H.updateMatrixWorld(true);
    for (const s of [1, -1]) {
      const [l, u, f, F, was] = P[s > 0 ? 0 : 1], step = s === -d ? k * deep : 0;          // the foot under the other shoulder steps in
      this.leg(s, l + s * 0.03 * step, u + 0.05 * Math.sin(Math.min(1, step) * Math.PI) * (k < 1 ? 1 : 0), f + 0.2 * step - (s === d ? 0.04 * k : 0), 1, [0.14 * s, 0.25, 1]);
      F.getWorldQuaternion(q1); spin(F, q.copy(was).multiply(q1.invert()));
    }
  }

  // g: fists up 0..1; S: { side, k 0..1, up: from below, hook: round from the side, feet: false for one who walks }; hurt: 1 at the moment he is hit, then less
  box(g, S, hurt = 0) {
    const k = S ? swing(S.k) : 0, w = S ? wind(S.k) : 0, d = S?.side || 1, B = this.b, hook = S?.hook ? 1 : 0, up = S?.up ? 1 : 0;
    if (S && S.feet !== false) this._drive(w, k, d, up ? 0.7 : 1);
    const n = this.neck, turn = -d * ((0.74 + 0.22 * hook) * k - 0.26 * w);
    this.turn(B.spine, 0, 1, 0, turn); this.turn(B.spine, 1, 0, 0, 0.10 * g + 0.2 * k - 0.07 * w * (up ? -2 : 1) - 0.42 * hurt); this.turn(B.spine, 0, 0, 1, -d * 0.09 * k * (hook || up ? -1 : 1));
    this.turn(B.neck, 0, 1, 0, -turn * 0.6); this.turn(B.neck, 1, 0, 0, -0.5 * hurt + 0.12 * g);
    for (const s of [1, -1]) {
      const my = S && s === d ? k : 0, back = S && s === d ? w : 0, G = Math.max(g, my, back);
      // from the guard: back a little, then to where it lands
      let l = s * mix(0.155, 0.02, my) + s * 0.05 * back, u = n + mix(-0.10 - (s > 0 ? 0 : 0.03), 0.05, my) - 0.05 * back, f = mix(s > 0 ? 0.32 : 0.26, 0.74, my) - 0.12 * back, out = 0.7, down = -0.85;
      if (my + back > 0 && hook) { const arc = Math.sin(Math.min(1, my) * Math.PI); l = s * mix(0.30, -0.10, my) + s * 0.16 * back + s * 0.16 * arc; u = n + 0.02 + 0.03 * my; f = mix(0.24, 0.50, my) + 0.10 * arc - 0.08 * back; out = 1; down = -0.05; }         // the elbow high, the fist round
      if (my + back > 0 && up) { l = s * mix(0.17, 0.03, my); u = n + mix(-0.12, 0.16, my) - 0.36 * back; f = mix(0.28, 0.62, my) - 0.04 * back; }                                                                                       // down by the hip, then up under the chin
      this.arm(s, l, u, f, G, out, down, -0.2);
      this.fist(s, G, up && s === d ? 0 : hook && s === d ? 0 : -s * (1 - my), up && s === d ? 0.2 : hook && s === d ? -1 : -0.35 - my, up && s === d ? -1 : hook && s === d ? 0 : -0.2 * (1 - my));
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
