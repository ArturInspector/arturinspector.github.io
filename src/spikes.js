import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// From three stars on, the militia lays a strip of spikes across the lane the car is coming down. It is seen from far (a word on
// the screen, a point on the map, yellow ends), it covers two lanes and not the whole street, so it can be driven round. A wheel
// that goes over it is cut (carWear.js: the corner sinks, the car pulls to that side).
const HALF = 3.8, DEEP = 0.3, LIFE = 50, FAR = 280;

function strip() {
  const parts = [new THREE.BoxGeometry(HALF * 2, 0.03, DEEP * 2).translate(0, 0.02, 0)], n = 46, col = [];
  for (let i = 0; i < n; i++) parts.push(new THREE.ConeGeometry(0.028, 0.1, 4).translate(-HALF + 0.12 + (i / (n - 1)) * (HALF * 2 - 0.24), 0.085, (i % 2 ? 0.11 : -0.11)));
  for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(0.34, 0.07, DEEP * 2 + 0.1).translate(s * (HALF + 0.12), 0.04, 0));
  parts.forEach((g, i) => { const c = i === 0 ? [0.03, 0.032, 0.035] : i > n ? [0.9, 0.62, 0.02] : [0.62, 0.65, 0.68], a = new Float32Array(g.attributes.position.count * 3); for (let k = 0; k < a.length; k += 3) a.set(c, k); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); col.push(g.index ? g.toNonIndexed() : g); });
  return mergeGeometries(col);
}

export class Spikes {
  constructor(o) {
    Object.assign(this, o);                              // scene police player car roads physics hud
    this.list = []; this.cool = 12; this.geo = null; this.mat = null; this.v = new THREE.Vector3();
  }

  _lay(me, yaw, v) {
    const dist = 70 + v * 2.4, n = this.roads.spot(me.x, me.z, yaw, dist); if (!n) return false;
    const dx = n.x - me.x, dz = n.z - me.z, d = Math.hypot(dx, dz), fx = Math.sin(yaw), fz = Math.cos(yaw);
    if (d < 55 || (dx * fx + dz * fz) / d < 0.8 || Math.abs(Math.sin(n.yaw - yaw)) > 0.45) return false;      // ahead, on a road that runs the way the car goes
    this.geo ??= strip(); this.mat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 });
    const m = new THREE.Mesh(this.geo, this.mat), y = this.physics.groundHeight(n.x, n.z, n.y ?? me.y);
    m.name = 'Spikes'; m.position.set(n.x, y, n.z); m.rotation.y = n.yaw; m.receiveShadow = true; this.scene.add(m);
    this.list.push({ m, x: n.x, z: n.z, s: Math.sin(n.yaw), c: Math.cos(n.yaw), t: 0, was: [] });
    this.hud.showToast('Впереди шипы', 2.6);
    return true;
  }

  _drop(i) { this.scene.remove(this.list[i].m); this.list.splice(i, 1); }
  clear() { while (this.list.length) this._drop(0); }

  update(dt) {
    const P = this.player, C = this.car, stars = this.police.stars, me = P.getFocusPosition();
    if (stars >= 3 && P.driving && !C.dead) {
      const v = Math.hypot(C.vx, C.vz);
      if ((this.cool -= dt) <= 0 && v > 9 && this.list.length < 2) this.cool = this._lay(me, Math.atan2(C.vx, C.vz), v) ? (stars > 3 ? 11 : 17) + Math.random() * 7 : 2.5;
    } else if (stars < 3) this.cool = Math.max(this.cool, 6);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const S = this.list[i], d = Math.hypot(S.x - me.x, S.z - me.z); S.t += dt;
      if (S.t > LIFE || d > FAR || (stars < 1 && S.t > 8)) { this._drop(i); continue; }
      if (d > 12 || !P.driving || !C.wheels?.length) { S.was.length = 0; continue; }
      C.root.updateWorldMatrix(true, false);
      C.wheels.forEach((w, k) => {
        const p = this.v.set(w.basePos.x, 0, w.basePos.z).applyMatrix4(C.root.matrixWorld), rx = p.x - S.x, rz = p.z - S.z, along = rx * S.s + rz * S.c, across = rx * S.c - rz * S.s, was = S.was[k];
        S.was[k] = along;
        // two tyres to a strip and no more: the car pulls and drags, but it still goes, and the chase goes on
        if ((S.cut || 0) < 2 && Math.abs(across) < HALF && (Math.abs(along) < DEEP || (was !== undefined && was * along < 0)) && C.wear?.pop(k)) { S.cut = (S.cut || 0) + 1; S.t = Math.max(S.t, LIFE - 6); this.cool = Math.max(this.cool, 20); }
      });
    }
  }
}
