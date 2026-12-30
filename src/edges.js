// Edge dressing (S5): ready props from godot/assets/ready at the west edge (Panfilov park by the
// White House) and the east edge (the TSUM block), as listed in web-three/assets/landmarks/edges/placements.json
// (built by scripts/landmarks/build_edge_placements.py from OSM POIs and footpaths of chuy_block.json).
// One InstancedMesh per (zone, model, mesh part), so each edge culls on its own; a circle collider per prop.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SIDEWALK_Y } from './config.js';
import { parade } from './parade.js';

const URL_PLACEMENTS = '/web-assets/landmarks/edges/placements.json';
const RADIUS = { shoro: 0.9, coffee: 0.9, kiosk: 1.8, samsa: 1.7, shawarma: 1.4, fruit: 1.3, atm: 0.45, scooter: 0.6, booth: 1.3, planter: 0.55 };

export class EdgeDressing {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.root = new THREE.Group();
    this.root.name = 'EdgeDressing';
    this.stats = { props: 0, meshes: 0 };
  }

  async setup() {
    let P;
    try {
      const r = await fetch(URL_PLACEMENTS);
      if (!r.ok) return;
      P = await r.json();
    } catch (e) {
      console.warn('edges: no placements', e);
      return;
    }
    const groups = new Map();
    for (const it of P.items || []) {
      if (parade(it.x, it.z)) continue;
      const k = `${it.zone}|${it.m}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
    const loader = new GLTFLoader();
    const parts = {};
    await Promise.allSettled(Object.entries(P.models || {}).map(async ([key, url]) => {
      const g = await loader.loadAsync(url);
      g.scene.updateMatrixWorld(true);
      const list = [];
      g.scene.traverse((o) => { if (o.isMesh) list.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material }); });
      parts[key] = list;
    }));
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const m4 = new THREE.Matrix4();
    for (const [k, items] of groups) {
      const key = k.split('|')[1];
      const list = parts[key];
      if (!list || !list.length) continue;
      for (const { geo, mat } of list) {
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        items.forEach((it, i) => {
          q.setFromAxisAngle(up, (Number(it.yaw_deg) || 0) * Math.PI / 180);
          im.setMatrixAt(i, m4.compose(p.set(it.x, SIDEWALK_Y, it.z), q, one));
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.castShadow = true;
        im.receiveShadow = true;
        im.name = `Edge_${k}`;
        this.root.add(im);
        this.stats.meshes++;
      }
      for (const it of items) {
        if (RADIUS[key]) this.physics.addCircle(it.x, it.z, RADIUS[key], 2.4);
        this.stats.props++;
      }
    }
    this.scene.add(this.root);
  }
}
