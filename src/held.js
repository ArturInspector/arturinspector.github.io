import * as THREE from 'three';
import { broomAt, PHONE } from './poses.js';
import { paint, box, rod, rnd, vertexMat } from './dressing.js';
import { cyl, join } from './busy.js';

// What people of the crowd hold: a broom that follows the hands of the pose `sweep`, a telephone whose screen lights the evening
const MAX = 48, TALL = 1.76;   // metres the poses are made for
function broom() {   // along -y from the top of the handle
  const out = [rod([0, 0, 0], [0, -1.08, 0], 0.0125, 0xa8854e, 0.8, 0, 7), cyl(0.032, 0.02, 0.12, 0, -1.09, 0, 0x2a5a9a, 0.8, 0, 8)];
  for (let i = 0; i < 46; i++) { const a = i * 2.4, q = Math.sqrt(rnd(i, 1)), x = Math.cos(a) * q, z = Math.sin(a) * q; out.push(rod([x * 0.028, -1.10, z * 0.028], [x * 0.17, -1.45 - 0.05 * rnd(i, 3), z * 0.07], 0.0042, i % 3 ? 0xb89a54 : 0x8f7436, 0.95, 0, 3)); }
  return join(out);
}
const cup = () => join([cyl(0.036, 0.027, 0.095, 0, 0.012, 0, 0xf4f1ea, 0.6, 0, 10), cyl(0.038, 0.038, 0.012, 0, 0.064, 0, 0x4a2f1c, 0.5, 0, 10), cyl(0.0375, 0.0335, 0.04, 0, 0.012, 0, 0x8a5a2e, 0.8, 0, 10)]);
// a service pistol, the barrel along +z, held by the grip
const gun = () => join([box(0.026, 0.034, 0.165, 0, 0.012, 0.045, 0x15171a, 0.35, 0.5), box(0.024, 0.105, 0.042, 0, -0.05, -0.018, 0x1c1d20, 0.6, 0.2), box(0.01, 0.03, 0.05, 0, -0.018, 0.03, 0x15171a, 0.4, 0.4)]);
const phone = () => join([box(0.074, 0.152, 0.009, 0, 0, 0, 0x15171a, 0.3, 0.3), paint(new THREE.PlaneGeometry(0.067, 0.142).rotateY(Math.PI).translate(0, 0, -0.0052), 0xa8c4e8, 0.1, 1.6), box(0.022, 0.03, 0.004, 0.02, 0.055, 0.006, 0x0a0b0c, 0.2)]);

export class Held {
  constructor(parent) {
    const mat = vertexMat(); this.kinds = { sweep: broom(), phone: phone(), cup: cup(), gun: gun() }; this.o = new THREE.Object3D(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.y = new THREE.Vector3(0, -1, 0); this.n = {}; this.im = {}; this.q = new THREE.Quaternion();
    for (const k in this.kinds) { const m = this.im[k] = new THREE.InstancedMesh(this.kinds[k], mat, MAX); m.name = `Held_${k}`; m.frustumCulled = false; m.castShadow = k === 'sweep'; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(m); this.n[k] = 0; }
  }
  begin() { for (const k in this.n) this.n[k] = 0; }
  put(p) {
    const k = p.pose; if (!this.im[k] || p.rag || this.n[k] >= MAX || p.d > (k === 'phone' ? 45 : 90)) return;
    const o = this.o, s = p.h / TALL, c = Math.cos(p.yaw), n = Math.sin(p.yaw), at = (v, [x, y, z]) => v.set(p.x + (c * x + n * z) * s, p.y + y * s, p.z + (c * z - n * x) * s);
    if (k === 'sweep') { const [T, P] = broomAt(p.phase); at(this.a, T); at(this.b, P); o.position.copy(this.a); o.quaternion.setFromUnitVectors(this.y, this.b.sub(this.a).normalize()); o.quaternion.multiply(this.q.setFromAxisAngle(this.y, -p.yaw)); }
    else { at(o.position, PHONE); o.rotation.set(-0.65, p.yaw, 0, 'YXZ'); }
    o.scale.setScalar(s); o.updateMatrix(); this.im[k].setMatrixAt(this.n[k]++, o.matrix);
  }
  // a paper cup in the right hand of somebody who sits at a table (hand: the bone)
  cup(p, hand) { if (!hand || this.n.cup >= MAX || p.d > 40) return; const o = this.o; hand.getWorldPosition(o.position); const c = Math.cos(p.yaw), n = Math.sin(p.yaw); o.position.x += n * 0.03 + c * 0.04; o.position.z += c * 0.03 - n * 0.04; o.position.y += 0.05; o.rotation.set(0, p.yaw, 0); o.scale.setScalar(p.h / TALL); o.updateMatrix(); this.im.cup.setMatrixAt(this.n.cup++, o.matrix); }
  // the pistol of a sergeant who takes aim (patrol.js): in the right fist, along where he looks
  gun(p, hand) { if (!hand || this.n.gun >= MAX || p.d > 70) return; const o = this.o, c = Math.cos(p.yaw), n = Math.sin(p.yaw); hand.getWorldPosition(o.position); o.position.x += n * 0.07; o.position.z += c * 0.07; o.position.y += 0.035; o.rotation.set(0, p.yaw, 0); o.scale.setScalar(p.h / TALL); o.updateMatrix(); this.im.gun.setMatrixAt(this.n.gun++, o.matrix); }
  end() { for (const k in this.im) { const m = this.im[k]; m.count = this.n[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } }
}
