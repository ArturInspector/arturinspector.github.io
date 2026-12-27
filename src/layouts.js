// T-034 street-segment layouts (S2): trees, park lamps and benches from
// godot/assets/chuy/props/<segment>/layout.json (built by scripts/blender/landmarks/build_erkindik_kit.py).
// Runs after CityBuilder.build(): inside each segment's bbox_xz (minus keep_out_xz) the generator's
// trees are hidden (their InstanceLodSet matrices -> 0, trunk colliders moved away) and replaced by
// the layout's. The layout trees are InstanceLodSets with the builder's own tree levels (lod1 near
// with shadows, lod2, impostor far), so they look and cost like the rest of the city.
// Species from the layout: oak, elm (3 builder variants), poplar (2); undergrowth bushes reuse the
// lod2 leaf crowns, scaled to 1.2-2.6 m and set on the ground.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SIDEWALK_Y } from './config.js';
import { InstanceLodSet } from './instanceLod.js';

export const LAYOUT_SEGMENTS = ['erkindik', 'abdrakhmanova', 'chuy', 'panfilov', 'tsum'];
const BASE = '/assets/chuy/props';
// builder tree kinds (builder._buildTrees): elm_101, elm_202, elm_303, poplar_404, poplar_505, oak_606
const MODEL_H = [16.0, 16.0, 16.0, 22.0, 22.0, 17.0];
const TRUNK_R = [0.32, 0.32, 0.32, 0.28, 0.28, 0.42];
const SPECIES = { elm: [0, 1, 2], poplar: [3, 4], oak: [5] };

function inside(x, z, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[j];
    if ((z0 > z) !== (z1 > z) && x < ((x1 - x0) * (z - z0)) / (z1 - z0) + x0) c = !c;
  }
  return c;
}

// Fast 20m-grid point-in-road_mesh filter so layout trees/shrubs/lamps never spawn on asphalt lanes!
function makeRoadChecker(roadMesh) {
  const tris = [];
  const grid = new Map();
  for (const m of roadMesh || []) {
    const vv = m.v, ii = m.i;
    if (!vv || !ii) continue;
    for (let i = 0; i < ii.length; i += 3) {
      const a = ii[i] * 2, b = ii[i + 1] * 2, c = ii[i + 2] * 2;
      const t = [vv[a], vv[a + 1], vv[b], vv[b + 1], vv[c], vv[c + 1]];
      const id = tris.length;
      tris.push(t);
      const x0 = Math.floor(Math.min(t[0], t[2], t[4]) / 20);
      const x1 = Math.floor(Math.max(t[0], t[2], t[4]) / 20);
      const z0 = Math.floor(Math.min(t[1], t[3], t[5]) / 20);
      const z1 = Math.floor(Math.max(t[1], t[3], t[5]) / 20);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = `${gx},${gz}`;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(id);
        }
      }
    }
  }
  const hit = (px, pz) => {
    const b = grid.get(`${Math.floor(px / 20)},${Math.floor(pz / 20)}`);
    if (!b) return false;
    for (let k = 0; k < b.length; k++) {
      const [ax, az, bx, bz, cx, cz] = tris[b[k]];
      const v0x = cx - ax, v0z = cz - az, v1x = bx - ax, v1z = bz - az, v2x = px - ax, v2z = pz - az;
      const d00 = v0x * v0x + v0z * v0z, d01 = v0x * v1x + v0z * v1z, d02 = v0x * v2x + v0z * v2z;
      const d11 = v1x * v1x + v1z * v1z, d12 = v1x * v2x + v1z * v2z;
      const denom = d00 * d11 - d01 * d01;
      if (Math.abs(denom) < 1e-8) continue;
      const inv = 1 / denom;
      const u = (d11 * d02 - d01 * d12) * inv, v = (d00 * d12 - d01 * d02) * inv;
      if (u >= 0 && v >= 0 && u + v <= 1) return true;
    }
    return false;
  };
  return (x, z, pad = 0) => hit(x, z) || (pad > 0 && (hit(x + pad, z) || hit(x - pad, z) || hit(x, z + pad) || hit(x, z - pad)));
}

function hash(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// glb -> [{ geo, mat }] with node transforms baked in
async function loadParts(loader, url) {
  const g = await loader.loadAsync(url);
  g.scene.updateMatrixWorld(true);
  const parts = [];
  g.scene.traverse((o) => {
    if (o.isMesh) parts.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material });
  });
  return parts;
}

export class SegmentLayouts {
  constructor(scene, physics, builder) {
    this.scene = scene;
    this.physics = physics;
    this.builder = builder;
    this.root = new THREE.Group();
    this.root.name = 'SegmentLayouts';
    this.stats = { segments: 0, hiddenTrees: 0, trees: 0, shrubs: 0, lamps: 0, benches: 0 };
  }

  async setup(data, segments = LAYOUT_SEGMENTS) {
    const layouts = [];
    for (const seg of segments) {
      try {
        const r = await fetch(`${BASE}/${seg}/layout.json`);
        if (r.ok) layouts.push({ seg, L: await r.json() });
      } catch (e) {
        console.warn('layout missing', seg, e);
      }
    }
    if (!layouts.length) return;
    this.scene.add(this.root);
    const zones = layouts.map(({ L }) => ({ box: L.bbox_xz, keep: L.keep_out_xz || [] }));
    const inZone = (x, z) => zones.some(({ box: [x0, x1, z0, z1], keep }) =>
      x > x0 && x < x1 && z > z0 && z < z1 && !keep.some((r) => inside(x, z, r)));

    this._hideGeneratorTrees(data, inZone);

    const loader = new GLTFLoader();
    const models = {};
    for (const key of ['lamp', 'bench']) {
      const rel = layouts[0].L.models?.[key];
      if (!rel) continue;
      try {
        models[key] = await loadParts(loader, new URL(rel, `http://x${BASE}/${layouts[0].seg}/`).pathname);
      } catch (e) {
        console.warn('layout model failed', key, e);
      }
    }

    const sets = this._treeSets();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const groups = { lamp: [], bench: [] };
    const road = makeRoadChecker(data.road_mesh);
    const onRoad = (x, z, pad) => road(x, z, pad) || (data.lots || []).some((r) => inside(x, z, r));      // parking lots count as road
    const byKind = [[], [], [], [], [], []];
    const shrubXf = [[], []];
    for (const { L } of layouts) {
      this.stats.segments++;
      // whitewash: the builder's bark material already limes every trunk, so trunk_whitewash.glb is not used here
      for (const [x, z, h, , sp] of L.trees?.items || []) {
        if (onRoad(x, z, 0.55) || (data.treeless || []).some((r) => inside(x, z, r))) continue;
        const opts = (SPECIES[sp] || (hash(x, z) < 0.6 ? SPECIES.oak : SPECIES.elm)).filter((k) => sets[k]);
        const k = opts.length ? opts[Math.floor(hash(x + 7, z) * opts.length)] : [5, 0, 1, 2, 3, 4].find((j) => sets[j]);
        if (k === undefined) continue;
        const s = h / MODEL_H[k];
        q.setFromAxisAngle(up, hash(z, x) * Math.PI * 2);
        const w = 0.85 + 0.35 * hash(x + 3, z);                 // crown width varies on its own
        byKind[k].push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y - 0.05, z), q, new THREE.Vector3(s * w, s, s * w * (0.92 + 0.16 * hash(x, z + 5)))));
        this.physics.addCircle(x, z, TRUNK_R[k] * s + 0.04, 5.0);
      }
      for (const [x, z, h] of L.shrubs?.items || []) {
        if (onRoad(x, z, 0.45)) continue;
        q.setFromAxisAngle(up, hash(x + 1, z) * Math.PI * 2);
        const w = 0.9 + 0.6 * hash(x, z + 2);                   // bushes are wider than tall
        shrubXf[hash(z, x + 9) < 0.5 ? 0 : 1].push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y - 0.05, z), q, new THREE.Vector3(h * w, h, h * w)));
      }
      for (const [x, z, yaw] of L.lamps?.items || []) {
        if (onRoad(x, z, 0.35)) continue;
        q.setFromAxisAngle(up, THREE.MathUtils.degToRad(yaw || 0));
        groups.lamp.push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y, z), q, new THREE.Vector3(1, 1, 1)));
        if (!models.lamp) continue;   // glb not built: no invisible poles or lights
        this.physics.addCircle(x, z, 0.2, 4.0);
        this.builder.lampSpots?.push({ x, y: SIDEWALK_Y + 4.0, z, color: 0xffe2b0, intensity: 10 });
      }
      for (const [x, z, yaw] of L.benches?.items || []) {
        if (onRoad(x, z, 0.4)) continue;
        q.setFromAxisAngle(up, THREE.MathUtils.degToRad(yaw || 0));
        groups.bench.push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y, z), q, new THREE.Vector3(1, 1, 1)));
      }
    }

    let nTrees = 0;
    for (let k = 0; k < 6; k++) {
      if (!byKind[k].length) continue;
      this.builder.lodSets.push(new InstanceLodSet(this.root, `LayoutTree${k}`, byKind[k], sets[k].levels));
      nTrees += byKind[k].length;
    }
    const bushes = [this._bushPart(sets, [0, 1, 2]), this._bushPart(sets, [5, 0])];
    for (let v = 0; v < 2; v++) {
      if (!bushes[v] || !shrubXf[v].length) continue;
      this.builder.lodSets.push(new InstanceLodSet(this.root, `LayoutShrub${v}`, shrubXf[v],
        [{ parts: [bushes[v]], maxDist: 120, castShadow: false, cell: 120 }]));
    }
    this.stats.shrubs = shrubXf[0].length + shrubXf[1].length;
    for (const [key, name, shadow] of [['lamp', 'lamp', true], ['bench', 'bench', true]]) {
      for (const p of models[key] || []) this._spawn(`Layout_${name}`, p.geo, p.mat, groups[name], shadow);
    }
    this.stats.trees = nTrees;
    this.stats.lamps = groups.lamp.length;
    this.stats.benches = groups.bench.length;
  }

  // builder tree LOD sets by kind index (Tree0..Tree5; Tree6 = spruce slot, not used here)
  _treeSets() {
    const sets = [];
    for (const set of this.builder.lodSets || []) {
      const m = /^Tree(\d)$/.exec(set.name);
      if (m && +m[1] < 6) sets[+m[1]] = set;
    }
    return sets;
  }

  // a leaf crown (lod2 if there is one) normalised to 1 m tall, base on the ground
  _bushPart(sets, kinds) {
    for (const k of kinds) {
      const lv = sets[k]?.levels;
      const part = (lv?.[1] || lv?.[0])?.parts?.find((p) => p.material === this.builder.mats?.leaf) || (lv?.[1] || lv?.[0])?.parts?.[1];
      if (!part) continue;
      const g = part.geometry.clone();
      g.computeBoundingBox();
      const bb = g.boundingBox, hgt = bb.max.y - bb.min.y;
      if (!(hgt > 0)) continue;
      g.translate(0, -bb.min.y - hgt * 0.12, 0);              // sink the crown a little into the lawn
      g.scale(1 / hgt, 1 / hgt, 1 / hgt);
      g.computeBoundingSphere();
      return { geometry: g, material: part.material };
    }
    return null;
  }

  _hideGeneratorTrees(data, inZone) {
    for (const set of this.builder.lodSets || []) {
      if (!/^Tree\d$/.test(set.name)) continue;
      let changed = false;
      for (let i = 0; i < set.n; i++) {
        if (set.mats[i * 16 + 15] !== 0 && inZone(set.pos[i * 2], set.pos[i * 2 + 1])) {
          set.mats.fill(0, i * 16, i * 16 + 16);             // degenerate: nothing drawn
          changed = true;
          this.stats.hiddenTrees++;
        }
      }
      if (changed) { set._lastX = 1e9; set._lastZ = 1e9; set.pick.fill(-2); }   // re-upload on next update
    }
    // their trunk colliders: same x, z as data.trees
    const hidden = new Set((data.trees || []).filter((t) => inZone(t[0], t[1])).map((t) => `${t[0]},${t[1]}`));
    for (const c of this.physics.circles || []) {
      if (hidden.has(`${c.x},${c.z}`)) { c.x = 1e9; c.z = 1e9; }
    }
  }

  _spawn(name, geo, mat, xfs, shadow) {
    if (!geo || !xfs.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, xfs.length);
    im.name = name;
    im.castShadow = shadow;
    im.receiveShadow = true;
    xfs.forEach((x, i) => im.setMatrixAt(i, x));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.root.add(im);
    return im;
  }
}
