import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lighter } from './lod.js';
import { LITE } from './phone.js';
import { kickScooter, vertexMat } from './dressing.js';
import { bike } from './busy.js';

// Those of the crowd who are not on foot: rental scooters, bicycles and joggers go by the same walks as everybody else, only
// faster; couriers on mopeds thread their way along the edge of the traffic lanes and stop at the lights with the cars.
// They are ordinary people of peds.js with a `gear` and a pose (poses.js), so they jump aside, fall and get up like the rest.
const PI = Math.PI, MAX = 26;
//            how many round the player, in winter; metres a second; turns of the pose per second
const GEAR = {
  // nobody threads between the cars at the edge of the lane any more (it got in the way of driving): n 12 -> 0, scooters keep to the walks
  moped: { n: 0, w: 0, v: [8, 11.5], cad: 0, pose: 'moped' },
  kick: { n: 15, w: 0, v: [4.0, 5.4], cad: 0, pose: 'kick' },
  bike: { n: 9, w: 1, v: [3.8, 5.2], cad: 1.05, pose: 'pedal' },
  run: { n: 9, w: 4, v: [2.5, 3.3], cad: 1.4, pose: 'run' },
};
const EDGE = 1.4;        // metres to the right of the middle of the lane
const BOXES = [0xf2c200, 0x1f8a3c, 0xc8201c, 0x1f5fb0];

export class Riders {
  constructor({ crowd, life, signals, physics, loader }) {
    Object.assign(this, { crowd, life, signals, physics });
    this.models = crowd.models.filter((m) => m.clips.pedal); this.count = { moped: 0, kick: 0, bike: 0, run: 0 }; this.lying = [];
    if (!this.models.length) return;
    const mat = vertexMat(), mesh = (g, m, name) => { const im = new THREE.InstancedMesh(g, m, MAX); im.name = name; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = im.receiveShadow = true; im.count = 0; crowd.group.add(im); return im; };
    this.im = {
      kick: [0x7fc31c, 0xf2c200].map((c, i) => mesh(kickScooter(c), mat, `RideKick${i}`)),
      bike: [0xc8281c, 0x2a6ab0, 0x26282c].map((c, i) => mesh(mergeGeometries(bike(0, c, 0).map((g) => (g.index ? g.toNonIndexed() : g))), mat, `RideBike${i}`)),
      moped: [], run: [],
    };
    loader.loadAsync('/assets/ready/bishkek_w3_delivery_scooter/bishkek_w3_delivery_scooter_lod2.glb').then((g) => {
      let o = null; g.scene.updateMatrixWorld(true); g.scene.traverse((q) => { if (q.isMesh) o = q; }); if (!o) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld).rotateY(-PI / 2).scale(1.14, 1.14, 1.14); geo.computeBoundingBox(); geo.translate(0, -geo.boundingBox.min.y, 0);
      const m = o.material.clone(); m.roughness = Math.max(m.roughness ?? 0.55, 0.45); m.customProgramCacheKey = () => 'courier-moped';
      // the yellow of the box and its lid is repainted for every courier
      m.onBeforeCompile = (h) => { h.fragmentShader = h.fragmentShader.replace('#include <color_fragment>', `#ifdef USE_INSTANCING_COLOR
{ vec3 c = diffuseColor.rgb; float y = smoothstep(0.03, 0.12, max(min(c.r, c.g * 1.25) - c.b * 1.5, c.g - max(c.r, c.b) * 1.35)); diffuseColor.rgb = mix(c, vColor * (0.25 + 1.3 * max(c.r, c.g)), y); }
#endif`); };
      const im = mesh(lighter(geo, 0.6, 0.01, 0.3), m, 'RideMoped'); for (let i = 0; i < MAX; i++) im.setColorAt(i, new THREE.Color(BOXES[0]));
      this.im.moped = [im]; this.paint = BOXES.map((c) => new THREE.Color(c));
    }).catch((e) => console.warn('moped of the couriers failed', e));
    crowd.riders = this;
  }

  _quota(k) { return Math.ceil((this.crowd.season === 'winter' ? GEAR[k].w : GEAR[k].n) * (LITE ? 0.35 : 1)); }
  _short(k) { return this.count[k] < this._quota(k); }

  _give(p, k) {
    const C = this.crowd, G = GEAR[k], L = k === 'moped' ? this.models.filter((m) => m.def.sex === 'm') : this.models;
    C._setModel(p, L[C.rng.int(0, L.length - 1)]); C._dress(p); p.kalpak = false;
    p.gear = k; p.hue = C.rng.int(0, 11); p.pose = G.pose; p.cad = G.cad; p.speed = G.v[0] + C.rng.next() * (G.v[1] - G.v[0]); p.roll = 0; this.count[k]++;
    if (k !== 'run') p.h = 1.76 * (p.m.def.sex === 'f' ? 0.96 : 1);
  }
  drop(p) { if (!p.gear) return; this.count[p.gear]--; p.gear = p.pose = null; p.roll = 0; p.road = null; }

  // somebody has just been put on a walk: does he ride?
  mount(p) {
    if (p.e?.low || p.follow || !this.im) return;
    for (const k of ['kick', 'bike', 'run']) if (this._short(k) && this.crowd.rng.next() < 0.12) { this._give(p, k); p.mode = 'walk'; p.pauseT = 0; return; }
  }

  // a courier into the traffic, away from the eyes unless the whole city is being filled
  take(p, cx, cz, initial) {
    if (!this.im || !this._short('moped') || !this.im.moped.length) return false;
    const C = this.crowd, L = this.life, cam = { x: cx, z: cz };
    if (!this.near || Math.hypot(cx - this._cx, cz - this._cz) > 60) {
      this._cx = cx; this._cz = cz; this.near = [];
      L.lanes.forEach((l, li) => { if (l.gorge || !/primary|secondary|tertiary|residential/.test(l.hw)) return; const T = L.laneLen[li], n = l.pts.length; for (let i = 0; i < n; i++) if (Math.hypot(l.pts[i][0] - cx, l.pts[i][1] - cz) < 230) this.near.push([li, T[i], l.hw === 'residential' ? 1 : 4]); });
    }
    for (let k = 0; k < 14 && this.near.length; k++) {
      const [li, s0, w] = this.near[C.rng.int(0, this.near.length - 1)]; if (w === 1 && C.rng.next() < 0.7) continue;
      const s = s0 + C.rng.next() * 12, [x0, z0, ux, uz] = L._lanePoint(li, s), x = x0 - uz * EDGE, z = z0 + ux * EDGE, d = Math.hypot(x - cx, z - cz);
      if (d > 225 || (!initial && d < 170 && (d < 60 || C._inView(x, z, cam))) || L.cars.some((c) => c.node && Math.hypot(c.node.position.x - x, c.node.position.z - z) < 5) || this.physics.resolveCircle(x, z, 0.6, 0.1).hit) continue;
      if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
      this._give(p, 'moped'); p.mode = 'road'; p.e = null; p.fixed = true; p.sepX = p.sepZ = p.dodgeX = p.dodgeZ = 0; p.idleT = 1e9;
      p.road = { li, s: s + 6, v: p.speed * 0.8, still: 0 }; p.x = p.bx = x; p.z = p.bz = z; p.yaw = Math.atan2(ux, uz); p.y = Math.min(0.05, this.physics.groundHeight(x, z));
      return true;
    }
    return false;
  }

  // follows a point some metres ahead on his lane; the lights, the car in front and people on the crossing hold him back
  drive(p, dt) {
    const r = p.road, L = this.life, C = this.crowd; if (!r) return;
    const T = L.laneLen[r.li]; let end = T[T.length - 1];
    if (r.s > end) {
      const next = (L.lanes[r.li].next || []).filter((j) => !L.lanes[j].gorge); if (!next.length) { C._spawn(p, C._cam.x, C._cam.z, false); return; }
      const n = next[C.rng.int(0, next.length - 1)]; r.s = (L.joinS.get(`${r.li}>${n}`) || 0) + r.s - end; r.li = n; end = 0;
    }
    const [x0, z0, ux, uz] = L._lanePoint(r.li, r.s), tx = x0 - uz * EDGE, tz = z0 + ux * EDGE, gap = Math.hypot(tx - p.x, tz - p.z), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let e = Math.atan2(tx - p.x, tz - p.z) - p.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
    let want = p.speed * (Math.abs(e) > 0.25 ? 0.55 : 1);
    if ((r.look = (r.look || 0) - dt) <= 0) {
      r.look = 0.12; let lim = 99;
      const sd = this.signals.stopDistance(p.x + fx * 0.9, p.z + fz * 0.9, fx, fz); if (sd < 45) lim = Math.sqrt(5.4 * Math.max(0, sd - 0.8));
      const hold = (x, z, half, side, v) => { const dx = x - p.x, dz = z - p.z, a = dx * fx + dz * fz, b = Math.abs(dx * -fz + dz * fx); if (a > 0 && a < half + 10 && b < side) lim = Math.min(lim, v + Math.sqrt(5 * Math.max(0, a - half - 1.6))); };
      for (const c of L.cars) if (c.lane >= 0 && c.node.visible) { const q = c.node.position; if (Math.abs(q.x - p.x) < 16 && Math.abs(q.z - p.z) < 16) hold(q.x, q.z, c.len / 2, c.width / 2 + 0.38, c.v * Math.max(0, Math.sin(c.yaw) * fx + Math.cos(c.yaw) * fz)); }
      for (const q of C.peds) if (q !== p && Math.abs(q.x - p.x) < 11 && Math.abs(q.z - p.z) < 11 && (q.e?.road || q.road)) hold(q.x, q.z, 0.4, 0.8, q.road ? q.road.v : 0);
      const P = L.focusRef?.getFocusPosition?.(); if (P) hold(P.x, P.z, 1.6, 1.2, 0);
      r.lim = lim;
    }
    want = Math.min(want, r.lim); r.v += THREE.MathUtils.clamp(want - r.v, -7 * dt, 2.6 * dt); if (r.v < 0.05) r.v = 0;
    const turn = THREE.MathUtils.clamp(e, -1, 1) * Math.min(1, dt * 3.4) * Math.min(1, r.v / 2.5); p.yaw += turn;
    p.roll += (THREE.MathUtils.clamp(-turn / Math.max(dt, 1e-3) * r.v * 0.085, -0.5, 0.5) - p.roll) * Math.min(1, dt * 6);
    p.x += Math.sin(p.yaw) * r.v * dt; p.z += Math.cos(p.yaw) * r.v * dt; p.bx = p.x; p.bz = p.z; r.s += Math.max(0, r.v * dt + (6 - gap) * Math.min(1, dt * 3));
    const g = this.physics.groundHeight(p.x, p.z); p.y += ((g > -0.4 && g < 0.4 ? g : 0) - p.y) * Math.min(1, dt * 10);
    r.still = r.v < 0.3 ? r.still + dt : 0; if (r.still > 40 && !p.vis) C._spawn(p, C._cam.x, C._cam.z, false);
  }

  // on a walk: slower behind people, a little lean in the turns
  walk(p, dt) {
    if ((p.lookT = (p.lookT || 0) - dt) <= 0 && p.d < 90) {
      p.lookT = 0.25; const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); let k = 1;
      for (const q of this.crowd.peds) { const dx = q.x - p.x, dz = q.z - p.z; if (q === p || Math.abs(dx) > 5 || Math.abs(dz) > 5) continue; const a = dx * fx + dz * fz; if (a > 0.2 && a < 4.2 && Math.abs(dx * -fz + dz * fx) < 0.7) k = Math.min(k, a < 1.6 ? 0.3 : 0.55); }
      p.ease = k;
    }
    if (p.gear === 'run') return;
    let e = p.yaw - (p.yaw0 ?? p.yaw); e = Math.atan2(Math.sin(e), Math.cos(e)); p.yaw0 = p.yaw; p.roll += (THREE.MathUtils.clamp(-e / Math.max(dt, 1e-3) * p.speed * 0.05, -0.3, 0.3) - p.roll) * Math.min(1, dt * 5);
  }

  begin() { this.n = {}; for (const k in this.im || {}) this.im[k].forEach((m, i) => { this.n[k + i] = 0; }); }
  put(p, fall = 0) {
    const L = this.im?.[p.gear]; if (!L?.length) return;
    const i = p.hue % L.length, k = p.gear + i, n = this.n[k]; if (n >= MAX) return; this.n[k] = n + 1;
    const o = this.o ??= new THREE.Object3D(); o.rotation.order = 'YXZ'; o.position.set(p.x, p.y + fall * 0.12, p.z); o.rotation.set(0, p.yaw, fall ? 1.42 : p.roll || 0); o.updateMatrix();
    L[i].setMatrixAt(n, o.matrix); if (p.gear === 'moped') { L[i].setColorAt(n, this.paint[p.hue % 4]); L[i].instanceColor.needsUpdate = true; }
  }
  // knocked off: what he rode stays on the ground for a while
  fell(p) { if (p.gear && p.gear !== 'run') this.lying.push({ gear: p.gear, hue: p.hue, x: p.x + Math.cos(p.yaw) * 0.8, y: Math.max(p.y, 0), z: p.z - Math.sin(p.yaw) * 0.8, yaw: p.yaw, t: 45 }); this.drop(p); if (this.lying.length > 8) this.lying.shift(); }
  end(dt) {
    for (let i = this.lying.length - 1; i >= 0; i--) { this.put(this.lying[i], 1); if ((this.lying[i].t -= dt) < 0) this.lying.splice(i, 1); }
    for (const k in this.im || {}) this.im[k].forEach((m, i) => { m.count = this.n[k + i]; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; });
  }
}
