import * as THREE from 'three';
import { clamp } from './config.js';

// What a crash does to the player's car besides the dents (dents.js): the glass goes white and then falls out, a bumper stays
// on the road, a tyre is cut and the car pulls to that side. Everything comes back when the car is mended (car.mend).
//   glass: the panes of the model that are meshes of their own; a model with the glass painted into its skin only throws shards
//   tyres: car.flat[k] = 1, read by drive.js (less grip, it drags) and here (the corner sinks, the rim throws sparks)
const SHARD = [0xbfe0e0, 0x9fc8cc, 0xe6f2f2], NAMES = ['левое переднее', 'правое переднее', 'левое заднее', 'правое заднее'];
const v = new THREE.Vector3(), inv = new THREE.Matrix4();

export class CarWear {
  constructor({ car, chaos, fx, hud }) { Object.assign(this, { car, chaos, fx, hud }); this.panes = null; this.of = null; this.gone = {}; this.t = 0; car.wear = this; }

  // the panes of this very model, with the place of each in the car
  _panes() {
    const C = this.car; if (this.of === C.hero) return this.panes;
    this.of = C.hero; this.panes = []; this.gone = {}; const body = C.hero?.body; if (!body) return this.panes;
    C.root.updateWorldMatrix(true, true); inv.copy(C.root.matrixWorld).invert();
    body.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material) || !/glass|window|windshield/i.test(`${o.material?.name || ''} ${o.name || ''}`) || /light|lamp|mirror/i.test(`${o.material?.name || ''} ${o.name || ''}`)) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      v.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      this.panes.push({ o, x: v.x, y: v.y, z: v.z, r: o.geometry.boundingSphere.radius, was: o.material, st: 0 });
    });
    return this.panes;
  }

  _crazed(m) {
    const c = (this._mats ??= new Map()); let g = c.get(m);
    if (!g) { g = m.clone(); g.color = new THREE.Color(0.80, 0.86, 0.88); g.map = null; g.transparent = true; g.opacity = 0.86; g.roughness = 0.92; g.metalness = 0; g.envMapIntensity = 0.3; g.depthWrite = true; c.set(m, g); }
    return g;
  }

  _shards(x, y, z, n, loud = 1) {
    const C = this.car;
    this.chaos.debris.spray('box', n, { x, y, z }, { x: C.vx * 0.5, z: C.vz * 0.5 }, 1.6, 2.2, (i) => [0.018 + (i % 3) * 0.01, 0.004, 0.02 + (i % 4) * 0.01, SHARD[i % 3]]);
    this.chaos.sfx.crack('glass', x, z, loud);
  }

  // car.onDent: d = { x, y, z (world), left, ahead (in the car, m), hard }, took m/s
  dent(d, took) {
    const C = this.car, { W, END } = C.size, panes = this._panes();
    // ---- glass
    if (took > 6.5) {
      if (panes.length) {
        const reach = 0.9 + took * 0.06; let any = false;
        for (const p of panes) {
          if (p.st > 1 || Math.hypot(p.x - d.left, p.z - d.ahead) > reach + p.r * 0.6) continue;
          p.st = took > 12 || p.st === 1 ? 2 : 1; any = true;
          if (p.st === 2) p.o.visible = false; else p.o.material = this._crazed(p.was);
        }
        if (any) this._shards(d.x, d.y + 0.55, d.z, Math.min(40, Math.round(took * 2.5)));
      } else if (took > 9) {
        const side = Math.abs(d.ahead) > END - 0.7 ? (d.ahead > 0 ? 'f' : 'b') : d.left > 0 ? 'l' : 'r';
        if (!this.gone[side]) { this.gone[side] = 1; this._shards(d.x, d.y + 0.55, d.z, 30); }
      }
    }
    // ---- a bumper stays on the road
    if (took > 10.5 && Math.abs(d.ahead) > END - 0.6) {
      const end = d.ahead > 0 ? 'bf' : 'bb';
      if (!this.gone[end]) {
        this.gone[end] = 1;
        const paint = C.paint, col = Array.isArray(paint) ? new THREE.Color(paint[0], paint[1], paint[2]) : new THREE.Color(0.2, 0.21, 0.22);
        const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.3 }), half = new THREE.Vector3(W * 0.92, 0.11, 0.16);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2), mat); bar.castShadow = true; g.add(bar);
        const lip = new THREE.Mesh(new THREE.BoxGeometry(half.x * 1.7, 0.07, 0.2), new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.8 })); lip.position.set(0, -0.12, 0.02); g.add(lip);
        const q = new THREE.Quaternion().setFromAxisAngle(v.set(0, 1, 0), C.yaw), side = Math.random() < 0.5 ? 1 : -1;
        this.chaos.debris.body(g, half, new THREE.Vector3(d.x, d.y, d.z), q, new THREE.Vector3(C.vx * 0.45 + Math.cos(C.yaw) * side * 1.5, 1.4, C.vz * 0.45 - Math.sin(C.yaw) * side * 1.5), new THREE.Vector3((Math.random() - 0.5) * 3, side * (2 + Math.random() * 2), (Math.random() - 0.5) * 3), 90);
        this.chaos.sfx.crack('metal', d.x, d.z, 1);
      }
    }
    // ---- a blow right on a wheel cuts the tyre
    if (took > 8.5) {
      let k = -1, best = 0.8; C.wheels.forEach((w, i) => { const dd = Math.hypot(w.basePos.x - d.left, w.basePos.z - d.ahead); if (dd < best) { best = dd; k = i; } });
      if (k >= 0 && Math.random() < 0.45 + (took - 8.5) * 0.08) this.pop(k);
    }
  }

  // k: the wheel (as car.wheels), or none: any that is still whole
  pop(k) {
    const C = this.car, F = (C.flat ??= [0, 0, 0, 0]);
    if (k === undefined) { const ok = [0, 1, 2, 3].filter((i) => !F[i]); if (!ok.length) return false; k = ok[Math.floor(Math.random() * ok.length)]; }
    if (F[k] || !C.wheels[k]) return false;
    F[k] = 1; const w = C.wheels[k], b = (C.bent ??= { p: 0, r: 0 });
    b.r = clamp(b.r + Math.sign(w.basePos.x) * 0.02, -0.06, 0.06); b.p = clamp(b.p + Math.sign(w.basePos.z) * 0.011, -0.045, 0.045);
    const p = w.pivot.getWorldPosition(v); this.chaos.sfx.shot?.(p.x, p.z); this.fx?.puff?.('dust', p.x, p.y, p.z, 0, 0.6, 0, 1, 0.5);
    const left = w.basePos.x > 0, front = w.basePos.z > 0;
    this.hud?.showToast(`Прокол: ${NAMES[(front ? 0 : 2) + (left ? 0 : 1)]} колесо`, 3);
    return true;
  }

  step(dt) {
    const C = this.car; if (this.of && this.of !== C.hero) { for (const p of this.panes || []) { p.o.visible = true; p.o.material = p.was; } this.of = null; this.panes = null; this.gone = {}; C.flat = null; }      // another car: this one is whole
    const F = C.flat; if (!F || !C.wheels?.length) return;
    const spd = Math.abs(C.speed); this.t -= dt * Math.max(0.4, spd * 0.16);
    F.forEach((f, k) => {
      if (!f) return; const w = C.wheels[k]; if (!w) return;
      C.angVel += Math.sign(w.basePos.x) * (w.basePos.z > 0 ? 0.5 : 0.22) * clamp(spd / 16, 0, 1) * dt;      // it drags that corner back: the car pulls to its side
      if (spd > 9 && Math.random() < dt * 22) { const p = w.pivot.getWorldPosition(v); this.fx?.sparks(p.x, C.root.position.y + 0.06, p.z, -C.vx * 0.4, -C.vz * 0.4, 2, 0.7); }
    });
    if (this.t <= 0 && spd > 1.5 && F.some(Boolean)) { this.t = 1; this.chaos.sfx.punch?.(C.root.position.x, C.root.position.z, 0.28); }      // the torn tyre slaps the arch
  }

  mend() {
    for (const p of this.panes || []) { p.o.visible = true; p.o.material = p.was; p.st = 0; }
    this.gone = {}; this.car.flat = null;
  }
}
