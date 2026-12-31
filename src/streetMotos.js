import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MOTOS } from './motoSpecs.js';
import { motoParts } from './fleet.js';
import { getCarShadowParts } from './cars.js';
import { seat } from './chassis.js';

// Motorcycles left at the ends of the parking rows, on their side stands with the bars turned to the lock. The same three models the player
// rides, their light versions. Each is a body of its own weight for impact.js: a car that clips one throws it over and it stays lying there.
const NEAR = 85, PLACES = 24, KINDS = ['ybr', 'fz09', 'ybr', 'panigale', 'ybr', 'fz09'];
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _e = new THREE.Euler(), _s = new THREE.Vector3(0.36, 1, 0.42);
const rnd = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export class StreetMotos {
  constructor(root, physics, lanes) { this.root = new THREE.Group(); this.root.name = 'StreetMotos'; root.add(this.root); this.physics = physics; this.lanes = lanes; this.kinds = []; this.t = 0; }

  // the free slot next to the last car of a row: not on a lane, nothing standing there
  _find() {
    const ph = this.physics, road = new Set(), ends = [], key = (x, z) => `${Math.round(x / 2)},${Math.round(z / 2)}`;
    for (const { pts: l = [] } of this.lanes) { if (l.length > 1) ends.push(l[0], l.at(-1)); for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
      for (let k = 0; k <= n; k++) road.add(key(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n));
    } }
    const clear = (x, z, s, c) => [-0.75, 0, 0.75].every((q) => { const X = x + s * q, Z = z + c * q; if (ph.resolveCircle(X, Z, 0.5, 0).hit) return false; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (road.has(key(X + i * 1.6, Z + j * 1.6))) return false; return true; });
    const cars = ph.boxes.filter((b) => b.pk).map((b, i) => [rnd(i + 3) + (Math.abs(b.cx - 200) < 950 && Math.abs(b.cz) < 700 ? 0 : 1), b]).sort((a, b) => a[0] - b[0]), out = [], taken = [];
    let far = 0;
    for (const [h, b] of cars) {
      if (far >= PLACES / 3) break;
      if (ends.some(([x, z]) => (x - b.cx) ** 2 + (z - b.cz) ** 2 < 17 * 17)) continue;      // a junction: cars turn there
      if ((h < 1 && taken.length >= PLACES) || taken.some(([x, z]) => (x - b.cx) ** 2 + (z - b.cz) ** 2 < 38 * 38)) continue;
      // beside it, or behind it where cars stand one after another: then across the row
      for (const [ux, uz, half, gap, turn] of [[b.cos, -b.sin, b.hx, 2.7, 0], [-b.cos, b.sin, b.hx, 2.7, 0], [b.sin, b.cos, b.hz, 5.6, 1], [-b.sin, -b.cos, b.hz, 5.6, 1]]) {
        if (!ph.resolveCircle(b.cx - ux * gap, b.cz - uz * gap, 0.7, 0).hit) continue;                 // the car has a neighbour: it is a row
        const s = turn ? b.cos : b.sin, c = turn ? -b.sin : b.cos, row = [];
        for (const d of [0.85, 1.75, 2.65]) { const x = b.cx + ux * (half + d), z = b.cz + uz * (half + d); if (!clear(x, z, s, c)) break; row.push([x, z]); }
        if (row.length < 2) continue;
        taken.push([b.cx, b.cz]); if (h >= 1) far++; const n = Math.min(row.length, 1 + Math.floor(rnd(h * 991) * 3));
        for (let k = 0; k < n; k++) { const q = rnd(h * 577 + k * 3.1); out.push({ x: row[k][0], z: row[k][1], yaw: Math.atan2(s, c) + (q - 0.5) * 0.24 + (q > 0.7 ? Math.PI : 0), id: KINDS[Math.floor(rnd(h * 313 + k * 7.7) * KINDS.length)], q }); }
        break;
      }
    }
    return out;
  }

  async build(loader, shared) {
    const all = this._find(), sh = getCarShadowParts();
    for (const id of new Set(all.map((a) => a.id))) {
      const list = all.filter((a) => a.id === id), { info, parts, mats } = await motoParts(loader, shared, id, mergeGeometries), S = MOTOS[id], N = list.length;
      const car = { name: id, hubs: [[0.12, 0, info.front[1]], [-0.12, 0, info.front[1]], [0.12, 0, info.rear[1]], [-0.12, 0, info.rear[1]]], width: 0.7, length: info.size[2], fleet: { info: { kg: S.m - 78 } } };
      const K = { list, meshes: [], shadow: null, n: -1 }, coat = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), lit = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
      const mesh = (g, m, name) => { const o = new THREE.InstancedMesh(g, m, N); o.count = 0; o.visible = false; o.frustumCulled = false; o.name = name; this.root.add(o); return o; };
      for (const [k, g] of Object.entries(parts)) {
        g.setAttribute('aCar', coat); g.setAttribute('aLit', lit);
        const o = mesh(g, mats[k], `StreetMoto_${id}_${k}`); o.castShadow = k !== 'glass'; o.receiveShadow = true; if (k === 'paint') o.setColorAt(0, new THREE.Color(1, 1, 1)); K.meshes.push(o);
      }
      K.shadow = mesh(sh.geo, sh.mat, `StreetMotoShadow_${id}`); K.coat = coat;
      list.forEach((a, i) => {
        a.m = new THREE.Matrix4(); a.flat = new THREE.Matrix4(); a.fall = 0; a.look = [0.2 + a.q * 0.6, 0, i, 0]; a.k = Math.floor(rnd(i * 5.3 + N) * S.colors.length); a.color = new THREE.Color().setRGB(...S.colors[a.k][1], THREE.SRGBColorSpace);
        const b = a.box = this.physics.addBox(a.x, a.z, 0.62, info.size[2] - 0.1, a.yaw, info.size[1]);
        const put = (_, m) => { a.flat.copy(m); if (b.body && !a.down && Math.hypot(b.body.vx, b.body.vz) > 1.1) { a.down = Math.sign(b.body.vx * Math.cos(b.body.yaw) - b.body.vz * Math.sin(b.body.yaw)) || 1; } this._set(a); K.n = -1; };
        b.pk = { car, put, shade: (j) => list[j].k }; b.pi = i; seat(this.physics, car, a.x, a.z, a.yaw, _m); put(i, _m);
      });
      this.kinds.push(K);
    }
    return this;
  }

  // standing: leant on the stand to the left; thrown over: down on its side, a little above the ground for the bars and the pegs
  _set(a) { const k = a.fall, lean = -0.17 * (1 - k) - (a.down || 1) * 1.36 * k * k; _r.makeRotationFromEuler(_e.set(0, 0, lean)); _r.elements[13] = 0.24 * k; a.m.copy(a.flat).multiply(_r); }

  update(dt, eye) {
    let turn = false;
    for (const K of this.kinds) for (const a of K.list) if (a.down && a.fall < 1) { a.fall = Math.min(1, a.fall + dt * 2.4); this._set(a); turn = true; K.n = -1; }
    this.t -= dt; if (this.t > 0 && !turn) return; this.t = 0.35;
    for (const K of this.kinds) {
      const near = K.list.filter((a) => (a.box.cx - eye.x) ** 2 + (a.box.cz - eye.z) ** 2 < NEAR * NEAR), n = near.length, sum = near.reduce((s, a) => s + a.look[2] + 1, 0);
      if (K.n === n && K.sum === sum) continue; K.n = n; K.sum = sum;
      near.forEach((a, i) => { for (const o of K.meshes) { o.setMatrixAt(i, a.m); if (o.instanceColor) o.setColorAt(i, a.color); } K.coat.set(a.look, i * 4); _m.copy(a.flat).scale(_s); K.shadow.setMatrixAt(i, _m); });
      K.coat.needsUpdate = true; for (const o of [...K.meshes, K.shadow]) { o.count = n; o.visible = n > 0; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
    }
  }
}
