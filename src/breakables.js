import * as THREE from 'three';

// What in the city can be smashed. The list is read off the finished scene, so the builders know nothing about it.
//   cells: into how many pieces, v: the speed (m/s) that breaks it, keep: the share of speed left, hard: throws the rider off
//   in: what pours out of it, reach: how far from its middle its own colliders stand, tail: goes together with the thing it stands in
const SOIL = [0x4a3728, 0x3b2b1f], CAN = [0xc8281c, 0x2f6fc4, 0xe8e4da, 0x3f8f4a, 0xd9a441];
const KINDS = [
  [/^Railings$|^UpRails/, { name: 'Забор', cells: [6, 2, 1], v: 4.5, keep: 0.72, snd: 'metal', pts: 30 }],
  [/^CivicPlanters$/, { name: 'Клумба', cells: [3, 2, 2], v: 5, keep: 0.3, snd: 'stone', pts: 60, hard: 7, in: 'soil' }],
  [/terrace/, { name: 'Летнее кафе', cells: [3, 3, 3], v: 3, keep: 0.72, snd: 'wood', pts: 90, owner: 1 }],
  [/adlight/, { name: 'Рекламный щит', cells: [3, 4, 1], v: 5, keep: 0.5, snd: 'glass', pts: 80 }],
  [/bench/i, { name: 'Лавка', cells: [4, 2, 2], v: 3.5, keep: 0.7, snd: 'wood', pts: 40 }],
  [/^Urns$|^ErkBins/, { name: 'Урна', cells: null, v: 2.5, keep: 0.9, snd: 'metal', pts: 20, in: 'trash' }],
  [/fruit|UpKiosk1/, { name: 'Фруктовый прилавок', cells: [4, 3, 2], v: 4, keep: 0.45, snd: 'wood', pts: 120, in: 'fruit', owner: 1 }],
  [/shoro/, { name: 'Бочка «Шоро»', cells: [2, 3, 2], v: 4, keep: 0.4, snd: 'wood', pts: 150, in: 'maksym', owner: 1 }],
  [/tandyr|samsa|shawarma|UpKiosk[02]/, { name: 'Тандыр с самсой', cells: [2, 3, 2], v: 4.5, keep: 0.35, snd: 'stone', pts: 130, in: 'samsa', owner: 1, hard: 8 }],
  [/terminal|atm/, { name: 'Терминал', cells: [2, 3, 1], v: 4.5, keep: 0.5, snd: 'glass', pts: 200, in: 'money' }],
  [/[Kk]iosk|booth/, { name: 'Ларёк', cells: [4, 3, 3], v: 7, keep: 0.25, snd: 'glass', pts: 250, in: 'kiosk', owner: 1, hard: 7 }],
  [/[Cc]offee/, { name: 'Кофейня на колёсах', cells: [3, 3, 2], v: 4, keep: 0.45, snd: 'glass', pts: 140, in: 'coffee', owner: 1 }],
  [/seeds/, { name: 'Семечки и курут', cells: [3, 2, 2], v: 3, keep: 0.7, snd: 'wood', pts: 90, in: 'maksym', owner: 1 }],
  [/books/, { name: 'Книжный развал', cells: [4, 3, 2], v: 3, keep: 0.65, snd: 'wood', pts: 90, in: 'trash', owner: 1 }],
  [/clothes/, { name: 'Вешалка с одеждой', cells: [4, 2, 1], v: 3, keep: 0.75, snd: 'metal', pts: 80, owner: 1 }],
  [/SL_ice|SL_corn/, { name: 'Тележка со сладостями', cells: [3, 3, 2], v: 4, keep: 0.5, snd: 'glass', pts: 120, in: 'kiosk', owner: 1 }],
  [/balloon/, { name: 'Шары', cells: [2, 3, 2], v: 2.5, keep: 0.9, snd: 'wood', pts: 60, owner: 1 }],
  [/bouquet/, { name: 'Цветы', cells: [4, 2, 2], v: 3, keep: 0.65, snd: 'wood', pts: 90, in: 'soil', owner: 1 }],
  [/LT_stall/, { name: 'Прилавок на базаре', cells: [5, 4, 3], v: 5, keep: 0.45, snd: 'wood', pts: 160, in: 'fruit', owner: 1 }],
  [/LT_chess/, { name: 'Шахматный столик', cells: [3, 2, 4], v: 3.5, keep: 0.6, snd: 'wood', pts: 120, owner: 1, reach: 1.15 }],
  [/LT_swans/, { name: 'Лебеди из шин', cells: [5, 2, 2], v: 3.5, keep: 0.65, snd: 'wood', pts: 90, in: 'soil' }],
  [/LT_bloom/, { name: 'Цветы в шинах', tail: 1 }],
  [/LT_sweep/, { name: 'Тележка дворника', cells: [3, 2, 2], v: 3, keep: 0.75, snd: 'metal', pts: 70, in: 'trash', owner: 1, reach: 1.1 }],
  [/LT_rug(?!\dw)/, { name: 'Чужой пикник', cells: null, v: 3, keep: 0.9, snd: 'wood', pts: 60, in: 'fruit', owner: 1 }],
  [/SL_bikes/, { name: 'Велопарковка', cells: [4, 2, 1], v: 4, keep: 0.6, snd: 'metal', pts: 80 }],
  [/SL_cabinet/, { name: 'Электрощит', cells: [2, 3, 1], v: 6, keep: 0.3, snd: 'metal', pts: 110, hard: 7 }],
  [/chalkboard/, { name: 'Меню', cells: null, v: 2, keep: 0.95, snd: 'wood', pts: 10 }],
  [/trash_can/, { name: 'Урна', cells: [2, 1, 1], v: 2.5, keep: 0.9, snd: 'metal', pts: 20, in: 'trash' }],
  [/chair/, { name: 'Стул', cells: null, v: 2, keep: 0.95, snd: 'wood', pts: 10 }],
  [/scooter/, { name: 'Чужой самокат', cells: null, v: 3, keep: 0.8, snd: 'metal', pts: 40 }],
  [/planter/, { name: 'Клумба', cells: [3, 2, 2], v: 3.5, keep: 0.6, snd: 'wood', pts: 40, in: 'soil' }],
  [/^Lamps$|^Layout_lamp$/, { name: 'Фонарный столб', cells: null, v: 8, keep: 0.45, snd: 'metal', pts: 100, car: 1, thin: 0.16 }],
];
export const FILL = {
  soil: (i) => (i % 3 ? ['box', 0.06, 0.05, 0.06, SOIL[i % 2]] : ['ball', 0.08, 0.05, 0.08, [0xc8281c, 0xe8b020, 0x3f7a2f][(i / 3 | 0) % 3]]),
  trash: (i) => (i % 2 ? ['box', 0.16, 0.004, 0.11, [0xe8e4da, 0xc9bfa6][(i >> 1) % 2], 2] : ['box', 0.06, 0.06, 0.13, CAN[(i >> 1) % 5]]),
  fruit: (i) => [['ball', 0.09, 0.09, 0.09, 0xf08a1c], ['ball', 0.08, 0.08, 0.08, 0xb8201c], ['ball', 0.1, 0.07, 0.07, 0xe8c832], ['ball', 0.26, 0.26, 0.26, 0x2f6a2a], ['ball', 0.085, 0.08, 0.085, 0x86a83a]][i % 23 === 0 ? 3 : i % 5 === 3 ? 0 : i % 5],
  maksym: (i) => (i % 4 ? ['box', 0.05, 0.03, 0.05, [0xb08a58, 0xc9a572][i % 2]] : ['box', 0.07, 0.09, 0.07, 0xf2f2ee]),
  samsa: (i) => (i % 2 ? ['ball', 0.12, 0.06, 0.12, [0xc98a3c, 0xa8662a][(i >> 1) % 2]] : ['box', 0.05, 0.04, 0.05, 0x1c1a18]),
  kiosk: (i) => [['box', 0.07, 0.16, 0.07, CAN[(i >> 2) % 5]], ['box', 0.12, 0.17, 0.03, CAN[(i >> 1) % 5]], ['box', 0.05, 0.09, 0.02, 0xf2f2ee], ['box', 0.03, 0.004, 0.05, 0xbfd8dc]][i % 4],
  coffee: (i) => (i % 3 ? ['ball', 0.03, 0.02, 0.03, 0x3a2216] : ['box', 0.07, 0.1, 0.07, 0xe8e4da]),
};

const CELL = 6, key = (x, z) => Math.floor(x / CELL) * 20011 + Math.floor(z / CELL);
const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), f = new THREE.Vector3();

export class Breakables {
  constructor(builder, scene, physics) {
    this.physics = physics; this.grid = new Map(); this.all = new Map(); this.counts = {};
    const culls = builder.lodSets.filter((l) => l.constructor.name === 'SmallCull' || (l.sets && l.single));
    const again = (set) => () => { set._lastX = set._x = 1e9; if (set.pick) set.pick.fill(-2); };
    // far under the ground and of no size: every kind of set skips it by itself
    const sink = (arr, i) => { for (let k = 0; k < 11; k++) arr[i * 16 + k] = 0; arr[i * 16 + 13] = -900; };
    const lists = [...builder.lodSets, ...builder.lodSets.flatMap((l) => l.fields || [])];
    for (const set of lists) {
      const parts = set.mats && set.levels.find((l) => l.parts?.length)?.parts;
      if (!parts) continue;
      const name = set.name || (parts[0].name || '').replace(/_L\d$/, ''), kind = this._kind(name);
      if (!kind) continue;
      for (let i = 0; i < set.n; i++) this._add(name, kind, parts, set.mats, i, () => { sink(set.mats, i); again(set)(); });
    }
    const done = new Set();
    for (const c of culls) for (const st of c.sets) {
      done.add(st.o);
      const kind = this._kind(st.o.name);
      if (kind) for (let i = 0; i < st.n; i++) this._add(st.o.name, kind, [{ geometry: st.o.geometry, material: st.o.material }], st.src, i, () => { sink(st.src, i); st.at[i * 4 + 1] = 1e7; st.sig = -1; c._x = 1e9; });
    }
    for (const root of [scene.getObjectByName('EdgeDressing')]) root?.traverse((o) => {
      const kind = o.isInstancedMesh && !done.has(o) && this._kind(o.name);
      if (kind) for (let i = 0; i < o.count; i++) this._add(o.name, kind, [{ geometry: o.geometry, material: o.material }], o.instanceMatrix.array, i, () => { sink(o.instanceMatrix.array, i); o.instanceMatrix.needsUpdate = true; });
    });
    for (const g of [...(scene.getObjectByName('StreetFurniture')?.children || [])]) {
      const kind = g.userData.prop && this._kind(g.userData.prop);
      if (!kind) continue;
      g.updateMatrixWorld(true);
      const inv = g.matrixWorld.clone().invert(), parts = [];
      g.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry, material: o.material, local: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) }); });
      this._add(g.userData.prop, kind, parts, g.matrixWorld.elements, 0, () => g.parent?.remove(g));
    }
  }

  _kind(name) { return name ? KINDS.find(([re]) => re.test(name))?.[1] : null; }

  _add(name, kind, parts, arr, i, hide) {
    if (Math.hypot(arr[i * 16], arr[i * 16 + 1], arr[i * 16 + 2]) < 0.05) return;      // hidden by another layer of the city
    const x = arr[i * 16 + 12], z = arr[i * 16 + 14], id = `${name}:${x.toFixed(1)}:${z.toFixed(1)}`, old = this.all.get(id);
    if (old) { old.hides.push(hide); if (!parts.every((n) => old.parts.some((o) => o.geometry === n.geometry))) old.parts = [...old.parts, ...parts]; return; }
    const r = { name, kind, parts, hides: [hide], m: new Float32Array(arr.buffer ? arr.slice(i * 16, i * 16 + 16) : arr.slice(i * 16, i * 16 + 16)), x, z };
    this.all.set(id, r);
    const k = key(x, z), a = this.grid.get(k); if (a) a.push(r); else this.grid.set(k, [r]);
    this.counts[kind.name] = (this.counts[kind.name] || 0) + 1;
  }

  // props of the street are lists of meshes with their own transforms: bring them into one space, once per model
  _shape(r) {
    const cache = (this._shapes ??= new Map());
    const id = r.parts[0].geometry.uuid;
    let sh = cache.get(id);
    if (!sh) {
      // a part without normals is only there to cast the shadow: it never shows, so it does not fly about either
      const seen = r.parts.filter((n) => n.geometry.attributes.normal), parts = (seen.length ? seen : r.parts).map((n) => ({ material: n.material, geometry: n.local ? n.geometry.clone().applyMatrix4(n.local) : n.geometry }));
      const bb = new THREE.Box3();
      for (const n of parts) { n.geometry.computeBoundingBox(); bb.union(n.geometry.boundingBox); }
      cache.set(id, sh = { id, parts, bb });
    }
    return sh;
  }

  // the first thing the circle touches
  near(x, z, rad) {
    for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
      const a = this.grid.get(key(x + ix * CELL, z + iz * CELL));
      if (a) for (const r of a) {
        const dx = x - r.x, dz = z - r.z;
        if (r.kind.tail || dx * dx + dz * dz > 25) continue;
        const { bb } = this._shape(r);
        m.fromArray(r.m).decompose(p, q, s); f.set(0, 0, 1).applyQuaternion(q);
        const l = Math.hypot(f.x, f.z) || 1, sn = f.x / l, cs = f.z / l, lx = (dx * cs - dz * sn) / s.x, lz = (dx * sn + dz * cs) / s.z;
        const t = r.kind.thin, x0 = t ? -t : bb.min.x, x1 = t || bb.max.x, z0 = t ? -t : bb.min.z, z1 = t || bb.max.z;
        const ex = lx < x0 ? x0 - lx : lx > x1 ? lx - x1 : 0, ez = lz < z0 ? z0 - lz : lz > z1 ? lz - z1 : 0;
        if (ex * ex + ez * ez < rad * rad) return r;
      }
    }
    return null;
  }

  take(r) {
    const k = key(r.x, r.z), a = this.grid.get(k); a.splice(a.indexOf(r), 1);
    for (const h of r.hides) h();
    for (const o of a) if (o.kind.tail && Math.hypot(o.x - r.x, o.z - r.z) < 0.1) for (const h of o.hides) h();
    // its collider is found by the place it stands on
    const P = this.physics, R = (r.kind.reach || 0.45) + 0.05, off = (c, cx, cz, n) => { if (Math.hypot(c[cx] - r.x, c[cz] - r.z) < n) c[cx] = 1e7; };
    for (const i of P._queryGrid(P._boxGrid, r.x - R, r.z - R, r.x + R, r.z + R)) off(P.boxes[i], 'cx', 'cz', r.kind.reach || 0.45);
    for (const i of P._queryGrid(P._cirGrid, r.x - 0.3, r.z - 0.3, r.x + 0.3, r.z + 0.3)) off(P.circles[i], 'x', 'z', 0.2);
    return this._shape(r);
  }
}
