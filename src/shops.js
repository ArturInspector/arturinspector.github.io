import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SIDEWALK_Y } from './config.js';

// SHOPS_NOTES. Supermarkets of the upper city: Globus, Asia, Narodny, Spar, others (models and plan: tools/blender/shops.py).
//   1. `await prepareShops(uptown.d)` right after Uptown.load(), before mergeBuildings(): takes the shops' own footprints
//      (placements.json "skip_buildings") out of d.buildings, so that no other generator draws them or adds a collider, and
//      clears trees, lamps, parked cars, fences and small wall signs from the entrances. Order points and doors that a
//      storefront would cover move to the foot of its steps.
//      By hand instead: skip those ids wherever d.buildings is read (mergeBuildings and Uptown.build).
//   2. `await buildShops(this)` inside Uptown.build(), any time after this.root, this.fields and this.b exist
//      and after _ground() (it wraps physics.groundHeight, so that steps and ramps can be climbed).
//   Buildings that only get a storefront (kind "front") stay as they are: do NOT skip them.

const URL_ROOT = '/web-assets/shops/';
const FAR = 700;
let plan = null;

function loadPlan() {
  plan ??= fetch(`${URL_ROOT}placements.json`).then((r) => {
    if (!r.ok) throw new Error(`shops: HTTP ${r.status}`);
    return r.json();
  });
  return plan;
}

function inRing(x, z, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c;
  }
  return c;
}

function ringDist(x, z, ring) {
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], ux = bx - ax, uz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
    d = Math.min(d, Math.hypot(ax + ux * t - x, az + uz * t - z));
  }
  return d;
}

export async function prepareShops(d, brands) {
  const P = await loadPlan(), skip = new Set(P.skip_buildings);
  d.buildings = d.buildings.filter((b) => !skip.has(Number(b.id)));
  const free = (x, z) => !P.shops.some((s) => Math.abs(s.clear[0][0] - x) < 60 && Math.abs(s.clear[0][1] - z) < 60 && inRing(x, z, s.clear));
  for (const k of ['trees', 'lamps', 'parked']) d[k] = d[k].filter((p) => free(p[0], p[1]));
  d.fences = d.fences.filter((f) => free(f[0], f[1]) && free(f[2], f[3]) && free((f[0] + f[2]) / 2, (f[1] + f[3]) / 2));
  for (const k of ['pickups', 'doors']) {
    for (const p of d[k]) {
      for (const s of P.shops) {
        for (const [x, z, w, l, yaw] of s.boxes) {
          const dx = p.x - x, dz = p.z - z, c = Math.cos(yaw), q = Math.sin(yaw);
          if (Math.abs(dx * c - dz * q) < w / 2 + 0.4 && Math.abs(dx * q + dz * c) < l / 2 + 0.4) [p.x, p.z] = s.door;
        }
      }
    }
  }
  const walls = P.shops.filter((s) => s.wall);
  const bare = (x, z) => free(x, z) && !walls.some((s) => Math.abs(s.x - x) < 90 && Math.abs(s.z - z) < 90 && ringDist(x, z, s.wall) < 0.8);
  for (const t of Object.values(d.tiles)) {
    t.signs = t.signs.filter(([x, z]) => bare(x, z));
  }
  if (brands) {
    for (const s of brands.signs) s.off = !bare(s[1], s[2]);          // stays in the list: projecting signs point at it by index
    for (const k of ['boards', 'fuel', 'posters']) brands[k] = brands[k].filter((b) => free(b[1], b[2]));
  }
}

// snow on what faces up; at night the letters glow in their own colour and the sales floor lights up behind the glass
function dress(mat, shared) {
  const sign = mat.name === 'ShopSign', glass = mat.name === 'ShopGlass', glow = sign || glass;
  if (mat.map) mat.map.anisotropy = 8;
  if (glow) { mat.emissive.set(0xffffff); mat.emissiveIntensity = sign ? 1.1 : 1.0; }
  if (glass) mat.emissiveMap = mat.map;
  mat.customProgramCacheKey = () => `shop-${glow ? mat.name : 'plain'}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow;
    sh.uniforms.uNight = shared.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = objectNormal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform float uNight;\nvarying float vUp;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), uSnow * smoothstep(0.3, 0.6, vUp));');
    if (glow) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb * uNight;');
  };
  return mat;
}

// steps, landings and ramps on top of the flat ground
function addWalks(physics, shops) {
  const C = 8, grid = new Map(), key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C);
  for (const s of shops) {
    for (const [x, z, hx, hz, h0, h1, yaw] of s.walk) {
      const w = { x, z, hx, hz, h0, h1, c: Math.cos(yaw), s: Math.sin(yaw) }, r = Math.hypot(hx, hz), seen = new Set();
      for (let ix = Math.floor((x - r) / C); ix <= Math.floor((x + r) / C); ix++) {
        for (let iz = Math.floor((z - r) / C); iz <= Math.floor((z + r) / C); iz++) {
          const k = ix * 100003 + iz;
          if (seen.has(k)) continue;
          seen.add(k);
          if (grid.has(k)) grid.get(k).push(w); else grid.set(k, [w]);
        }
      }
    }
  }
  const flat = physics.groundHeight.bind(physics);
  physics.groundHeight = (x, z, y) => {
    let h = flat(x, z, y);
    const a = grid.get(key(x, z));
    if (a) {
      for (const w of a) {
        const dx = x - w.x, dz = z - w.z, lx = dx * w.c - dz * w.s, lz = dx * w.s + dz * w.c;
        if (Math.abs(lx) <= w.hx && Math.abs(lz) <= w.hz) h = Math.max(h, SIDEWALK_Y + w.h0 + (w.h1 - w.h0) * (lz + w.hz) / (2 * w.hz));
      }
    }
    return h;
  };
}

export async function buildShops(up) {
  const P = await loadPlan(), { physics, shared } = up.b;
  const loader = new GLTFLoader(), holder = new THREE.Group(), kits = {};
  holder.name = 'Shops';
  await Promise.all(Object.entries(P.models).map(async ([brand, file]) => {
    const { scene } = await loader.loadAsync(URL_ROOT + file), mats = new Map(), kit = kits[brand] = new Map();
    for (const node of [...scene.children]) {
      const parts = [];
      node.updateMatrixWorld(true);
      node.traverse((o) => {
        if (!o.isMesh) return;
        if (!mats.has(o.material.name)) mats.set(o.material.name, dress(o.material, shared));
        o.geometry.computeBoundingSphere();
        parts.push([o.geometry, mats.get(o.material.name)]);
      });
      kit.set(node.name, parts);
    }
  }));
  const groups = [];
  for (const s of P.shops) {
    const g = new THREE.Group();
    g.name = `Shop_${s.brand}_${s.id}`;
    g.position.set(s.x, P.y, s.z);
    g.rotation.y = s.yaw;
    for (const n of [s.node, s.sign]) {
      if (!n) continue;
      const parts = kits[s.brand].get(n);
      if (!parts) { console.warn(`shops: no node ${n} in ${s.brand}`); continue; }
      for (const [geo, mat] of parts) {
        const m = new THREE.Mesh(geo, mat);
        m.name = g.name;
        m.castShadow = mat.name === 'ShopBody';
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        g.add(m);
      }
    }
    g.updateMatrix();
    g.matrixAutoUpdate = false;
    g.visible = false;
    holder.add(g);
    groups.push({ g, x: s.x, z: s.z, far: FAR });
    if (s.wall) physics.addBuildingPoly(s.wall, 0, P.y + s.h);
    for (const [x, z, w, l, yaw, h] of s.boxes) physics.addBox(x, z, w, l, yaw, P.y + h);
  }
  addWalks(physics, P.shops);
  up.root.add(holder);
  up.fields.push({ update(x, z) { for (const q of groups) q.g.visible = Math.hypot(q.x - x, q.z - z) < q.far; } });
  if (up.b.stats) up.b.stats.shops = groups.length;
  return holder;
}
