import * as THREE from 'three';
import { clamp } from './config.js';

// What a crash does to the player's car besides the dents (dents.js): the glass goes white and then falls out, a bumper stays
// on the road, a tyre is cut and the car pulls to that side. Everything comes back when the car is mended (car.mend).
//   glass: the panes of the model that are meshes of their own; a model with the glass painted into its skin only throws shards
//   tyres: car.flat[k] = 1, read by drive.js (less grip, it drags) and here (the corner sinks, the rim throws sparks)
const SHARD = [0xbfe0e0, 0x9fc8cc, 0xe6f2f2], NAMES = ['левое переднее', 'правое переднее', 'левое заднее', 'правое заднее'];
const v = new THREE.Vector3(), inv = new THREE.Matrix4(), o3 = new THREE.Vector3(), d3 = new THREE.Vector3(), nrm = new THREE.Vector3(), q4 = new THREE.Quaternion(), ray = new THREE.Raycaster();
const ZP = new THREE.Vector3(0, 0, 1), TAU = Math.PI * 2;

// A star of cracks: rays from the point of the blow, rings between them, a milky middle. Drawn once, three of them.
const TEX = [];
function crackTex(k) {
  if (TEX[k]) return TEX[k];
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); let sd = 7919 * (k + 3);
  const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  g.translate(128, 128); g.lineCap = 'round'; g.lineJoin = 'round';
  const fog = g.createRadialGradient(0, 0, 2, 0, 0, 84); fog.addColorStop(0, 'rgba(255,255,255,0.62)'); fog.addColorStop(0.16, 'rgba(236,246,246,0.24)'); fog.addColorStop(0.6, 'rgba(236,246,246,0.07)'); fog.addColorStop(1, 'rgba(236,246,246,0)');
  g.fillStyle = fog; g.fillRect(-128, -128, 256, 256);
  const N = 11 + Math.floor(R() * 6), RING = [15, 30, 48, 70, 96], rays = [];
  for (let i = 0; i < N; i++) {
    const a0 = ((i + R() * 0.7) / N) * TAU, len = 58 + R() * 64, pts = []; let a = a0;
    for (let r = 0; r <= len; r += 7) { a += (R() - 0.5) * 0.09; pts.push([Math.cos(a) * r, Math.sin(a) * r, r]); }
    rays.push(pts);
    for (let j = 1; j < pts.length; j++) { const f = pts[j][2] / len; g.strokeStyle = `rgba(255,255,255,${(0.95 - 0.5 * f).toFixed(2)})`; g.lineWidth = 2.1 - 1.4 * f; g.beginPath(); g.moveTo(pts[j - 1][0], pts[j - 1][1]); g.lineTo(pts[j][0], pts[j][1]); g.stroke(); }
    if (R() < 0.5 && pts.length > 5) { const b = pts[3 + Math.floor(R() * (pts.length - 4))], t = a0 + (R() < 0.5 ? 0.7 : -0.7), l = 12 + R() * 22; g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] + Math.cos(t) * l, b[1] + Math.sin(t) * l); g.stroke(); }
  }
  const at = (pts, r) => pts.find((p) => p[2] >= r);
  for (const r of RING) for (let i = 0; i < N; i++) {
    const p = at(rays[i], r + (R() - 0.5) * 6), n = at(rays[(i + 1) % N], r + (R() - 0.5) * 6); if (!p || !n || R() < 0.24) continue;
    g.strokeStyle = `rgba(255,255,255,${(0.8 - r / 190).toFixed(2)})`; g.lineWidth = 1.3 - r / 130; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(n[0], n[1]); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, r = 3 + R() * 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (TEX[k] = t);
}

export class CarWear {
  constructor({ car, chaos, fx, hud }) { Object.assign(this, { car, chaos, fx, hud }); this.panes = null; this.of = null; this.gone = {}; this.t = 0; this.cracks = []; this.lost = []; car.wear = this; }

  // A model built by fleet.js has all of its glass in one see-through mesh: nothing of it can fall out, but it can crack
  _glass() {
    const C = this.car; if (this._g?.of === C.hero) return this._g.mesh;
    let mesh = null; const n = (o) => o.geometry.index?.count || o.geometry.attributes.position.count;
    C.hero?.body?.traverse((o) => { if (o.isMesh && !Array.isArray(o.material) && o.material.transparent && (!mesh || n(o) > n(mesh))) mesh = o; });
    this._g = { of: C.hero, mesh }; return mesh;
  }

  // zone: 'f' the windscreen, 'b' the rear window, 'l' / 'r' the side glass; lx, lz: where on the car the blow fell
  crack(zone, lx = 0, lz = 0) {
    const C = this.car, mesh = this._glass(); if (!mesh || this.cracks.filter((c) => c.zone === zone).length >= (zone === 'f' || zone === 'b' ? 3 : 2)) return false;
    const H = C.hero.info?.height || 1.45, { W, END } = C.size, y = H * (zone === 'b' ? 0.8 : 0.78) + (Math.random() - 0.5) * 0.06, T = C.bodyTilt;
    if (zone === 'f' || zone === 'b') { o3.set(clamp(lx, -W * 0.5, W * 0.5) + (Math.random() - 0.5) * 0.3, y, zone === 'f' ? END + 1 : -END - 1); d3.set(0, 0, zone === 'f' ? -1 : 1); }
    else { o3.set(zone === 'l' ? W + 1 : -W - 1, y, clamp(lz, -END * 0.4, END * 0.16) + (Math.random() - 0.5) * 0.3); d3.set(zone === 'l' ? -1 : 1, 0, 0); }
    T.updateWorldMatrix(true, true); o3.applyMatrix4(T.matrixWorld); d3.transformDirection(T.matrixWorld);
    ray.set(o3, d3); ray.far = 2.6; const hit = ray.intersectObject(mesh, false)[0]; if (!hit?.face) return false;
    inv.copy(T.matrixWorld).invert(); nrm.copy(hit.face.normal).transformDirection(mesh.matrixWorld).transformDirection(inv); if (nrm.dot(d3.transformDirection(inv)) > 0) nrm.negate();
    const side = zone === 'l' || zone === 'r', size = side ? 0.5 : 0.66 + Math.random() * 0.2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, side ? size * 0.74 : size * 0.86), new THREE.MeshStandardMaterial({ map: crackTex(this.cracks.length % 3), transparent: true, depthWrite: false, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, emissive: 0x30383a }));
    m.position.copy(hit.point).applyMatrix4(inv).addScaledVector(nrm, 0.007); m.quaternion.setFromUnitVectors(ZP, nrm).multiply(q4.setFromAxisAngle(ZP, Math.random() * TAU)); m.renderOrder = 3;
    T.add(m); this.cracks.push({ zone, m, T }); return true;
  }

  // The car went over (tumble.js) and came down on a side or on its roof
  roll(face, a) {
    const C = this.car, p = C.root.position;
    if (face === 'roof') { for (const z of ['f', 'b', 'l', 'r']) this.crack(z, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8); } else { this.crack(Math.random() < 0.5 ? 'l' : 'r'); if (Math.random() < 0.5) this.crack(Math.random() < 0.5 ? 'f' : 'b'); }
    this._shards(p.x, p.y + 0.5, p.z, Math.min(36, 10 + Math.round(a * 5)), 0.7);
    for (const pn of this._panes()) { if (pn.st > 1 || Math.random() > 0.55) continue; pn.st = pn.st === 1 || face === 'roof' ? 2 : 1; if (pn.st === 2) pn.o.visible = false; else pn.o.material = this._crazed(pn.was); }
    if (a > 3.6 && Math.random() < 0.3) this.lose(Math.floor(Math.random() * 4));
  }

  // The hub breaks: the wheel leaves the car and the corner drags on the road
  lose(k) {
    const C = this.car, F = (C.flat ??= [0, 0, 0, 0]), w = C.wheels[k]; if (!w || F[k] === 2) return false;
    F[k] = 2; const b = (C.bent ??= { p: 0, r: 0 }), p = w.pivot.getWorldPosition(new THREE.Vector3()), r = C.hero?.info?.r || 0.33;
    b.r = clamp(b.r + Math.sign(w.basePos.x) * 0.11, -0.14, 0.14); b.p = clamp(b.p + Math.sign(w.basePos.z) * 0.05, -0.08, 0.08);      // the corner sits down on its hub
    const g = w.pivot.clone(true); g.visible = true; g.scale.copy(w.pivot.getWorldScale(v)); w.pivot.visible = false; this.lost.push(w.pivot);
    const out = Math.sign(w.basePos.x) || 1, c = Math.cos(C.yaw), s = Math.sin(C.yaw);
    this.chaos.debris.body(g, new THREE.Vector3(0.11, r, r), p, w.pivot.getWorldQuaternion(new THREE.Quaternion()), new THREE.Vector3(C.vx * 0.8 + c * out * 3.2, 2.6, C.vz * 0.8 - s * out * 3.2), new THREE.Vector3(c * 9, (Math.random() - 0.5) * 3, -s * 9), 120);
    this.chaos.sfx.crack('metal', p.x, p.z, 1); this.fx?.sparks(p.x, p.y, p.z, C.vx, C.vz, 18, 2.2);
    const left = w.basePos.x > 0, front = w.basePos.z > 0; this.hud?.showToast(`Оторвало ${NAMES[(front ? 0 : 2) + (left ? 0 : 1)]} колесо`, 3);
    return true;
  }

  _whole() {
    for (const c of this.cracks) { c.T.remove(c.m); c.m.geometry.dispose(); c.m.material.dispose(); } this.cracks = [];
    for (const w of this.lost) w.visible = true; this.lost = [];
  }

  // the panes of this very model, with the place of each in the car
  _panes() {
    const C = this.car; if (this.of === C.hero) return this.panes;
    this.of = C.hero; this.panes = []; this.gone = {}; if (this._g?.of !== C.hero) this._whole(); const body = C.hero?.body; if (!body) return this.panes;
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
    if (took > 9) {
      if (panes.length) {
        const reach = 0.9 + took * 0.06; let any = false;
        for (const p of panes) {
          if (p.st > 1 || Math.hypot(p.x - d.left, p.z - d.ahead) > reach + p.r * 0.6) continue;
          p.st = took > 16 || p.st === 1 ? 2 : 1; any = true;
          if (p.st === 2) p.o.visible = false; else p.o.material = this._crazed(p.was);
        }
        if (any) this._shards(d.x, d.y + 0.55, d.z, Math.min(40, Math.round(took * 2.5)));
      } else {
        const side = Math.abs(d.ahead) > END - 0.9 ? (d.ahead > 0 ? 'f' : 'b') : d.left > 0 ? 'l' : 'r';
        if (this.crack(side, d.left, d.ahead)) this._shards(d.x, d.y + 0.55, d.z, 8, 0.6);
        if (took > 12 && !this.gone[side]) { this.gone[side] = 1; this._shards(d.x, d.y + 0.55, d.z, 30); if (took > 15) this.crack(side, d.left + 0.3, d.ahead); }
      }
    }
    // ---- a bumper stays on the road
    if (took > 14 && Math.abs(d.ahead) > END - 0.6) {
      const end = d.ahead > 0 ? 'bf' : 'bb';
      if (!this.gone[end]) {
        this.gone[end] = 1;
        const paint = C.paint, col = paint?.isColor ? paint.clone() : Array.isArray(paint) ? new THREE.Color(paint[0], paint[1], paint[2]) : new THREE.Color(0.2, 0.21, 0.22);
        const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.3 }), half = new THREE.Vector3(W * 0.92, 0.11, 0.16);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2), mat); bar.castShadow = true; g.add(bar);
        const lip = new THREE.Mesh(new THREE.BoxGeometry(half.x * 1.7, 0.07, 0.2), new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.8 })); lip.position.set(0, -0.12, 0.02); g.add(lip);
        const q = new THREE.Quaternion().setFromAxisAngle(v.set(0, 1, 0), C.yaw), side = Math.random() < 0.5 ? 1 : -1;
        this.chaos.debris.body(g, half, new THREE.Vector3(d.x, d.y, d.z), q, new THREE.Vector3(C.vx * 0.45 + Math.cos(C.yaw) * side * 1.5, 1.4, C.vz * 0.45 - Math.sin(C.yaw) * side * 1.5), new THREE.Vector3((Math.random() - 0.5) * 3, side * (2 + Math.random() * 2), (Math.random() - 0.5) * 3), 90);
        this.chaos.sfx.crack('metal', d.x, d.z, 1);
      }
    }
    // ---- a door stays on the road after a hard blow in the side (the hole it leaves is cut in fleet.js)
    if (took > 13 && Math.abs(d.ahead) < END - 1.1 && Math.abs(d.left) > W * 0.55) {
      const k = d.left > 0 ? 'dl' : 'dr', out = Math.sign(d.left);
      if (!this.gone[k] && C.hero.doors) {
        this.gone[k] = 1;
        const paint = C.paint, col = paint?.isColor ? paint.clone() : Array.isArray(paint) ? new THREE.Color(paint[0], paint[1], paint[2]) : new THREE.Color(0.2, 0.21, 0.22);
        C.hero.doors((this.gone.dl ? 1 : 0) + (this.gone.dr ? 2 : 0));
        const half = new THREE.Vector3(0.05, 0.42, 0.5), g = this._door(out, col);
        const q = new THREE.Quaternion().setFromAxisAngle(v.set(0, 1, 0), C.yaw), cy = Math.cos(C.yaw), sy = Math.sin(C.yaw);
        this.chaos.debris.body(g, half, new THREE.Vector3(d.x + cy * out * 0.25, d.y + 0.75, d.z - sy * out * 0.25), q, new THREE.Vector3(C.vx * 0.4 + cy * out * 2.6, 2.1, C.vz * 0.4 - sy * out * 2.6), new THREE.Vector3((Math.random() - 0.5) * 2, out * (1.5 + Math.random() * 2), out * (2 + Math.random() * 2)), 90);
        this.chaos.sfx.crack('metal', d.x, d.z, 1);
      }
    }
    // ---- a blow right on a wheel cuts the tyre
    if (took > 11) {
      let k = -1, best = 0.8; C.wheels.forEach((w, i) => { const dd = Math.hypot(w.basePos.x - d.left, w.basePos.z - d.ahead); if (dd < best) { best = dd; k = i; } });
      if (k >= 0 && took > 18 && best < 0.7 && Math.random() < 0.3 + (took - 18) * 0.1) this.lose(k);
      else if (k >= 0 && Math.random() < 0.45 + (took - 8.5) * 0.08) this.pop(k);
    }
  }

  // the door itself: the triangles of the body and of the pane that lie where it was (the same box as the hole in fleet.js)
  _door(out, col) {
    const C = this.car, [, sy, sz] = C.hero.info.seat, g = new THREE.Group(), mid = [0, (0.3 + sy) / 2, sz + 0.29], skin = [[0, 0.5, new THREE.MeshStandardMaterial({ color: col, roughness: 0.4, metalness: 0.35, side: THREE.DoubleSide })], [1, 0.62, new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.8, side: THREE.DoubleSide })]];
    mid[0] = out * (C.size.wid / 2 - 0.12);
    for (const [k, x0, mat] of skin) {
      const geo = C.hero.body.children[k].geometry, p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, at = [];
      const inside = (i) => p.getX(i) * out > x0 && p.getZ(i) > sz - 0.27 && p.getZ(i) < sz + 0.85 && p.getY(i) > 0.26 && p.getY(i) < sy + 0.15;
      for (let i = 0; i < n; i += 3) { const t = [0, 1, 2].map((j) => (ix ? ix.getX(i + j) : i + j)); if (t.every(inside)) for (const j of t) at.push(p.getX(j) - mid[0], p.getY(j) - mid[1], p.getZ(j) - mid[2]); }
      if (at.length < 90) continue;
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); q.computeVertexNormals(); const o = new THREE.Mesh(q, mat); o.castShadow = k === 0; g.add(o);
    }
    if (!g.children.length) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.6, 1.0), skin[0][2]); o.castShadow = true; g.add(o); }      // a model with a coarse side
    return g;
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
    const C = this.car; if (this.of && this.of !== C.hero) { for (const p of this.panes || []) { p.o.visible = true; p.o.material = p.was; } this._whole(); this.of = null; this.panes = null; this.gone = {}; C.flat = null; }      // another car: this one is whole
    const F = C.flat; if (!F || !C.wheels?.length) return;
    const spd = Math.abs(C.speed); this.t -= dt * Math.max(0.4, spd * 0.16);
    F.forEach((f, k) => {
      if (!f) return; const w = C.wheels[k]; if (!w) return;
      C.angVel += Math.sign(w.basePos.x) * (w.basePos.z > 0 ? 0.5 : 0.22) * (f === 2 ? 1.8 : 1) * clamp(spd / 16, 0, 1) * dt;      // it drags that corner back: the car pulls to its side
      if (spd > (f === 2 ? 1.5 : 9) && Math.random() < dt * (f === 2 ? 60 : 22)) { const p = w.pivot.getWorldPosition(v); this.fx?.sparks(p.x, C.root.position.y + 0.06, p.z, -C.vx * 0.4, -C.vz * 0.4, 2, 0.7); }
    });
    if (this.t <= 0 && spd > 1.5 && F.some(Boolean)) { this.t = 1; this.chaos.sfx.punch?.(C.root.position.x, C.root.position.z, 0.28); }      // the torn tyre slaps the arch
  }

  mend() {
    for (const p of this.panes || []) { p.o.visible = true; p.o.material = p.was; p.st = 0; }
    this._whole(); this.gone = {}; this.car.flat = null; this.car.hero?.doors?.(0);
  }
}
