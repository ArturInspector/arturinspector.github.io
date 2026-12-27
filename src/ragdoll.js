import * as THREE from 'three';
import { PlayerController } from './player.js';

// A body thrown about: 15 points held together by sticks (Verlet), the bones of a skinned person follow them.
const KEYS = ['hips', 'neck', 'head', 'lArm', 'lFore', 'lHand', 'rArm', 'rFore', 'rHand', 'lUpLeg', 'lLeg', 'lFoot', 'rUpLeg', 'rLeg', 'rFoot'];
const N = KEYS.length, H = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const R = [0.13, 0.12, 0.12, 0.09, 0.06, 0.05, 0.09, 0.06, 0.05, 0.1, 0.08, 0.07, 0.1, 0.08, 0.07];
const TORSO = [0, 1, 3, 6, 9, 12];
const LIMBS = [[3, 4], [4, 5], [6, 7], [7, 8], [9, 10], [10, 11], [12, 13], [13, 14], [1, 2]];
const AIM = [['neck', 1, 2], ['lArm', 3, 4], ['lFore', 4, 5], ['rArm', 6, 7], ['rFore', 7, 8], ['lUpLeg', 9, 10], ['lLeg', 10, 11], ['rUpLeg', 12, 13], ['rLeg', 13, 14]];
const STEP = 1 / 60;
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m0 = new THREE.Matrix4();

export function ragBones(root, rig = 'rb') {
  const b = PlayerController.prototype._collectBones.call(null, root, rig);
  root.traverse((o) => { if (o.isBone && !b.head && /Head$/i.test(o.name)) b.head = o; });
  return KEYS.every((k) => b[k]) ? b : null;
}

export class Ragdoll {
  constructor(root, bones, physics) {
    Object.assign(this, { root, bones, physics });
    this.p = new Float32Array(N * 3); this.o = new Float32Array(N * 3);
    this.sticks = []; this.acc = 0; this.t = 0; this.still = 0; this.hitGround = 0;
    root.updateWorldMatrix(true, true);
    this.rest = KEYS.map((k) => ({ q: bones[k].quaternion.clone(), p: bones[k].position.clone() }));
    KEYS.forEach((k, i) => { bones[k].getWorldPosition(v0).toArray(this.p, i * 3); });
    const d = (a, b) => Math.hypot(this.p[a * 3] - this.p[b * 3], this.p[a * 3 + 1] - this.p[b * 3 + 1], this.p[a * 3 + 2] - this.p[b * 3 + 2]);
    for (let i = 0; i < TORSO.length; i++) for (let j = i + 1; j < TORSO.length; j++) this.sticks.push([TORSO[i], TORSO[j], d(TORSO[i], TORSO[j]), 0]);
    for (const [a, b] of LIMBS) this.sticks.push([a, b, d(a, b), 0]);
    // last number 1: only keeps the two apart (joints do not fold shut, legs do not pass through each other)
    const leg = d(9, 10) + d(10, 11), arm = d(3, 4) + d(4, 5), tor = d(0, 1);
    this.sticks.push([9, 11, leg * 0.6, 1], [12, 14, leg * 0.6, 1], [3, 5, arm * 0.45, 1], [6, 8, arm * 0.45, 1], [2, 0, tor + d(1, 2) * 0.7, 1],
      [2, 3, d(2, 3) * 0.85, 1], [2, 6, d(2, 6) * 0.85, 1], [10, 13, 0.16, 1], [11, 14, 0.14, 1], [10, 1, tor * 0.75, 1], [13, 1, tor * 0.75, 1], [5, 0, 0.2, 1], [8, 0, 0.2, 1]);
    this.o.set(this.p);
    this._basis(q0);
    this.rel = q0.invert().multiply(bones.hips.getWorldQuaternion(q1)).clone();
  }

  // speed of the whole body (m/s); up the legs or the head get more of it, so it turns over
  throw(vx, vy, vz, { legs = 1, head = 1, mess = 1 } = {}) {
    for (let i = 0; i < N; i++) {
      const k = i >= 9 ? legs : i <= 2 ? head : 1, r = () => (Math.random() - 0.5) * mess;
      this.o[i * 3] = this.p[i * 3] - (vx * k + r()) * STEP;
      this.o[i * 3 + 1] = this.p[i * 3 + 1] - (vy * (i >= 9 ? 1 + (legs - 1) * 0.6 : 1) + r()) * STEP;
      this.o[i * 3 + 2] = this.p[i * 3 + 2] - (vz * k + r()) * STEP;
    }
    this.still = 0;
  }

  get x() { return this.p[0]; }
  get y() { return this.p[1]; }
  get z() { return this.p[2]; }
  speed() { return Math.hypot(this.p[0] - this.o[0], this.p[1] - this.o[1], this.p[2] - this.o[2]) / STEP; }

  _basis(out) {
    const P = this.p, at = (i, v) => v.fromArray(P, i * 3);
    at(1, v1).sub(at(0, v0)).normalize();                                                        // up the back
    at(3, v2).sub(at(6, v3)); v3.fromArray(P, 27); v0.fromArray(P, 36); v2.add(v3.sub(v0));      // right to left
    v2.addScaledVector(v1, -v2.dot(v1)).normalize();
    v3.crossVectors(v2, v1);
    return out.setFromRotationMatrix(m0.makeBasis(v2, v1, v3));
  }

  _step() {
    const { p, o, physics } = this, g = 9.81 * STEP * STEP;
    for (let i = 0; i < N * 3; i++) { const v = (p[i] - o[i]) * 0.996; o[i] = p[i]; p[i] += v; }
    for (let i = 0; i < N; i++) p[i * 3 + 1] -= g;
    for (let it = 0; it < 7; it++) {
      for (const [a, b, L, far] of this.sticks) {
        const ax = a * 3, bx = b * 3, dx = p[bx] - p[ax], dy = p[bx + 1] - p[ax + 1], dz = p[bx + 2] - p[ax + 2], l = Math.hypot(dx, dy, dz) || 1e-5;
        if (far && l > L) continue;
        const k = ((l - L) / l) * 0.5;
        p[ax] += dx * k; p[ax + 1] += dy * k; p[ax + 2] += dz * k; p[bx] -= dx * k; p[bx + 1] -= dy * k; p[bx + 2] -= dz * k;
      }
      for (let i = 0; i < N; i++) {
        const y = this.floor + R[i];
        if (p[i * 3 + 1] < y) p[i * 3 + 1] = y;
      }
    }
    this.touch = 0;
    for (let i = 0; i < N; i++) {
      if (p[i * 3 + 1] > this.floor + R[i] + 0.004) continue;
      this.touch++;                          // on the ground: rubs, and gives back a little of the fall
      const vy = p[i * 3 + 1] - o[i * 3 + 1];
      if (vy < 0) o[i * 3 + 1] = p[i * 3 + 1] + vy * 0.25;
      o[i * 3] += (p[i * 3] - o[i * 3]) * 0.16; o[i * 3 + 2] += (p[i * 3 + 2] - o[i * 3 + 2]) * 0.16;
    }
    for (const i of [0, 1, 2, 11, 14]) {     // walls, cars, trees: the body bumps against them, or flies over the low ones
      const x = p[i * 3], z = p[i * 3 + 2], c = physics.resolveCircle(x, z, i < 3 ? 0.2 : 0.1, this.floor);
      if (!c.hit || (c.ref && c.ref.top < p[i * 3 + 1])) continue;
      const vn = ((x - o[i * 3]) * c.nx + (z - o[i * 3 + 2]) * c.nz);
      p[i * 3] = c.x; p[i * 3 + 2] = c.z;
      if (vn < 0) { o[i * 3] = c.x - (x - o[i * 3]) + vn * 1.25 * c.nx; o[i * 3 + 2] = c.z - (z - o[i * 3 + 2]) + vn * 1.25 * c.nz; if (vn / STEP < -4) this.slam = -vn / STEP; }
    }
  }

  update(dt) {
    this.t += dt; this.acc = Math.min(this.acc + dt, 0.1); this.slam = 0;
    const f = this.physics.surface(this.p[0], this.p[2], Math.max(0, this.p[1] - 0.6));
    this.floor = f < -0.6 && f > -9 && this.p[1] < 0.5 ? f : Math.max(f, -0.3);
    while (this.acc >= STEP) { this._step(); this.acc -= STEP; }
    this.still = this.speed() < 0.5 && this.touch > 3 ? this.still + dt : 0;
    this.pose();
  }

  pose() {
    const { bones: B, p } = this;
    const put = B.hips.parent;
    put.updateWorldMatrix(true, false);
    B.hips.position.copy(put.worldToLocal(v0.fromArray(p, 0)));
    this._basis(q0).multiply(this.rel);
    B.hips.quaternion.copy(put.getWorldQuaternion(q1).invert().multiply(q0));
    B.hips.updateMatrixWorld(true);
    for (const [k, a, b] of AIM) {
      const bone = B[k], tip = B[KEYS[b]];
      bone.getWorldPosition(v0); tip.getWorldPosition(v1).sub(v0).normalize();
      v2.fromArray(p, b * 3).sub(v3.fromArray(p, a * 3)).normalize();
      q0.setFromUnitVectors(v1, v2).multiply(bone.getWorldQuaternion(q1));
      bone.quaternion.copy(bone.parent.getWorldQuaternion(q2).invert().multiply(q0));
      bone.updateMatrixWorld(true);
    }
  }

  // getting up: `place()` moves the person's own node to where the body lies, then the bones ease back
  rise(place) {
    const h = this.bones.hips;
    h.updateWorldMatrix(true, false);
    const wp = h.getWorldPosition(new THREE.Vector3()), wq = h.getWorldQuaternion(new THREE.Quaternion());
    place();
    this.root.updateWorldMatrix(true, true);
    h.position.copy(h.parent.worldToLocal(wp));
    h.quaternion.copy(h.parent.getWorldQuaternion(q1).invert().multiply(wq));
    this.from = KEYS.map((k) => this.bones[k].quaternion.clone()); this.fromP = h.position.clone(); this.up = 0;
  }

  risen(dt, time) {
    this.up = Math.min(1, this.up + dt / time);
    const k = this.up * this.up * (3 - 2 * this.up);
    KEYS.forEach((n, i) => this.bones[n].quaternion.slerpQuaternions(this.from[i], this.rest[i].q, k));
    this.bones.hips.position.lerpVectors(this.fromP, this.rest[0].p, k);
    return this.up >= 1;
  }

  restore() { KEYS.forEach((n, i) => { this.bones[n].quaternion.copy(this.rest[i].q); this.bones[n].position.copy(this.rest[i].p); }); }
}
export { H as RAG };
