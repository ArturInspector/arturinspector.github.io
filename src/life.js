import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { SIDEWALK_Y, CAR_PALETTE, makeRng, lerpAngle, clamp, lerp } from './config.js';
import { createCarpaintMaterial, createCarLightMaterial, createBeamMaterial } from './shaders.js';
import { makeCarProxy } from './instanceLod.js';
import { Drivers } from './drivers.js';
import { randomPaint, getCarShadowParts, isBodyPaintMat, getSharedGlass, byShare } from './cars.js';
import { Chassis, hubsOf } from './chassis.js';
import { FleetDraw, PLATES } from './fleet.js';
import { drawPlate } from './plates.js';

// Port of ChuyLife.gd (incl. commit 48678f8 ring recycler + 1fa1009 lamp inset):
// - 60 AI cars (incl. green Zhongtong CNG buses) recycled into 80–260m ring around player
// - 70 animated pedestrians recycled into 40–130m ring; far ones freeze mixers & shadows!
const Q = new URLSearchParams(globalThis.location?.search || ''), THRIFT = Q.get('lite') === '1' && Q.get('thrift') !== '0';   // phones: a car beyond 80 m thinks every other frame, for two
const CAR_COUNT = Number(Q.get('cars')) || (Q.get('lite') === '1' ? 24 : 58);   // ?cars=N. Was 46 and 124, then 30 and 76: the avenues read as a jam
// how often a car set down on a street of this kind stays there: the avenues are full, the lanes between houses are not
const BUSY = { primary: 1, secondary: 0.8, primary_link: 0.5, secondary_link: 0.5, tertiary: 0.5, residential: 0.13, living_street: 0.08, unclassified: 0.15 };
const PED_COUNT = 70;
const CAR_RECYCLE_FAR = 330.0;
const CAR_SPAWN_MIN = 70.0;
const CAR_SPAWN_MAX = 240.0;
const PED_RECYCLE_FAR = 170.0;
const PED_SPAWN_MIN = 40.0;
const PED_SPAWN_MAX = 130.0;
const B_SAFE = 4.0;
const LC_THRESH = 0.25;
const A_LAT = 2.2;

const OUTFITS = [
  [0x1f2129, 0x403833], [0x6b1a1a, 0x1a1a1f],
  [0x4d5442, 0x292624], [0x8c8070, 0x1f1f24],
  [0x243357, 0x2e2b29], [0x9e9e99, 0x14141a],
];

export function tintXbot(root, bodyHex, jointHex) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material.clone();
    const isJoint = (m.name || '').toLowerCase().includes('joint');
    m.color.setHex(isJoint ? jointHex : bodyHex);
    m.roughness = isJoint ? 0.6 : 0.42;
    m.metalness = 0.0;
    o.material = m;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // Mixamo skinned bind-pose AABB is too small
  });
}

// The atlas of the Zhongtong model paints a second front (windscreen, headlights) on its tail, and the bus seemed to drive
// backwards. This panel covers it: a small rear window, engine louvres, red lamps, a plate.
let _tail = null;
export function busTail(len) {
  if (_tail) return _tail;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512;
  const g = cv.getContext('2d'), r = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  r('#0d7377', 0, 0, 512, 512); r('#e9ecec', 0, 0, 512, 44);
  r('#11161a', 40, 58, 432, 150); r('#27323a', 52, 70, 408, 60);
  r('#0a5c60', 96, 250, 320, 132); for (let i = 0; i < 9; i++) r('#083f42', 106, 258 + i * 14, 300, 6);
  for (const x of [18, 446]) { r('#b3130f', x, 250, 48, 66); r('#d9780f', x, 320, 48, 28); r('#d8d8d4', x, 352, 48, 24); }
  drawPlate(g, 196, 411, 120, 26, 77); r('#1a1d20', 0, 462, 512, 50);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(2.42, 2.5); geo.rotateY(Math.PI); geo.translate(0, 1.72, -len * 0.5 - 0.03);
  _tail = [geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, metalness: 0.1 })];
  return _tail;
}

// Lanes ran up to the very centre of a junction, where opposite ones share one line and cars met head on.
// They now end (and begin) at its edge; the turn between them is a curve.
function trimLanes(lanes, junctions) {
  const cut = (pts, back) => {
    const p = pts.map((q) => q.slice());
    while (p.length > 1) {
      const n = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
      if (n > back) { const t = back / n; p[0] = [p[0][0] + (p[1][0] - p[0][0]) * t, p[0][1] + (p[1][1] - p[0][1]) * t]; break; }
      back -= n; p.shift();
    }
    return p;
  };
  const len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
  const at = (q) => junctions.some((j) => j.sig && Math.hypot(j.c[0] - q[0], j.c[1] - q[1]) < 11);
  return lanes.map((ln) => {
    let pts = ln.pts || [];
    if (pts.length < 2 || ln.gorge) return { ...ln };
    if (at(pts[0]) && len(pts) > 24) pts = cut(pts, 8);
    if (at(pts[pts.length - 1]) && len(pts) > 24) pts = cut(pts.slice().reverse(), 8).reverse();
    return { ...ln, pts };
  });
}

export class StreetLife {
  constructor(scene, sharedUniforms, carLib, signals) {
    this.scene = scene;
    this.shared = sharedUniforms;
    this.carLib = carLib;
    this.signals = signals;
    this.group = new THREE.Group();
    this.group.name = 'StreetLife';
    scene.add(this.group);

    this.rng = makeRng(777);
    this.lanes = [];
    this.laneLen = [];
    this.busStops = [];
    this.pedPaths = [];
    this.cars = [];
    this.claims = new Map();
    this._now = 0;
    this._turnV = new Map();
    this.peds = [];
    this.mixers = [];
    this._recycleI = 0;
  }

  async setup(data, focusRef, playerCarRef) {
    this.focusRef = focusRef;
    this.playerCarRef = playerCarRef;
    this.lanes = trimLanes(data.lanes || [], data.junctions || []);
    this.bigMap = Boolean(data.uptown_map);
    this.pedPaths = data.ped_paths || [];
    this.busStops = (data.bus_stops || []).map((bs) => [bs.x, bs.z, bs.bay ? bs.yaw : null]);

    for (const ln of this.lanes) {
      const pts = ln.pts || [];
      const acc = [0];
      for (let i = 1; i < pts.length; i++) {
        acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      }
      this.laneLen.push(acc);
    }

    this._linkDeadEnds();
    this._findBoxes(data.junctions || []);

    const loader = new GLTFLoader();
    loader.setDRACOLoader(new DRACOLoader().setDecoderPath('/three/examples/jsm/libs/draco/gltf/'));
    const headMat = createCarLightMaterial([1.0, 0.95, 0.85], false, this.shared);
    const tailMatIdle = createCarLightMaterial([1.0, 0.06, 0.03], true, this.shared);
    const tailMatBrake = createCarLightMaterial([1.0, 0.06, 0.03], true, this.shared);
    tailMatBrake.uniforms.uBrake.value = 1.0;
    const beamMat = createBeamMaterial(), beamGeo = new THREE.PlaneGeometry(7, 15, 1, 8).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.03, 7.5);
    const sh = getCarShadowParts();
    // Shared paint palette pool (8 materials instead of 44 unique clones!)
    const paintPool = new Map();
    const getSharedPaint = (tex, paint) => {
      const key = `${tex?.uuid || 'none'}_${paint[0].toFixed(2)}_${paint[1].toFixed(2)}_${paint[2].toFixed(2)}`;
      let mat = paintPool.get(key);
      if (!mat) { mat = createCarpaintMaterial(tex || null, paint, false, this.shared); paintPool.set(key, mat); }
      return mat;
    };

    // Load verified 1-primitive ready Bishkek vehicle prototypes (NO primitive grey marshrutka box!)
    const protos = new Map();
    const files = this.carLib.map((e) => { if (e.fleet) return { scene: new THREE.Group() }; const p = loader.loadAsync(e.trafficUrl); p.catch(() => {}); return p; });
    for (const [i, entry] of this.carLib.entries()) {
      try {
        const gltf = await files[i];
        protos.set(entry.name, { entry, scene: gltf.scene });
      } catch (e) {
        console.warn('Traffic proto load failed', entry.name, e);
      }
    }

    const sedans = byShare(this.carLib.filter((c) => !c.isBus && !c.isExotic && !c.sign && protos.has(c.name))), mix = makeRng(4242);
    for (let i = sedans.length - 1; i > 0; i--) { const j = mix.int(0, i); [sedans[i], sedans[j]] = [sedans[j], sedans[i]]; }
    const buses = this.carLib.filter((c) => c.isBus && protos.has(c.name));
    const van = this.carLib.find((c) => c.sign && protos.has(c.name));       // the marshrutka
    const exotics = this.carLib.filter((c) => c.isExotic && protos.has(c.name));

    // Exact Blender-measured wheel hubs for all 19 fused vehicles (camry70/fit2009/lc200/buses + 14 cars_extra)
    let wheelsDb = {};
    try {
      const wr = await fetch('/web-assets/cars_extra/wheels.json?v=1');
      if (wr.ok) wheelsDb = await wr.json();
    } catch { /* fallback below */ }

    // Shared crisp 3D spinning wheel InstancedMeshes (3 draw calls TOTAL for ALL 60 cars instead of 720!!)
    const wheelTireMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.86, metalness: 0.04 });
    const wheelBarrelMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.72, metalness: 0.20 });
    const wheelAlloyMat = new THREE.MeshStandardMaterial({ color: 0xc2c8d2, roughness: 0.22, metalness: 0.86, envMapIntensity: 1.35 });
    const makeUnitWheelGeos = () => {
      const halfW = 0.22; // at r=0.34 -> 0.075m; at r=0.48 (bus) -> 0.105m
      const tire = new THREE.CylinderGeometry(1.0, 1.0, halfW * 2, 18, 1);
      tire.rotateZ(Math.PI * 0.5);
      const barrel = new THREE.CylinderGeometry(0.68, 0.68, 0.055, 16, 1);
      barrel.rotateZ(Math.PI * 0.5);
      barrel.translate(halfW - 0.012, 0, 0);
      const alloyParts = [];
      const rim = new THREE.TorusGeometry(0.67, 0.048, 6, 18);
      rim.rotateY(Math.PI * 0.5);
      rim.translate(halfW + 0.018, 0, 0);
      alloyParts.push(rim);
      const hub = new THREE.CylinderGeometry(0.16, 0.18, 0.078, 10);
      hub.rotateZ(Math.PI * 0.5);
      hub.translate(halfW + 0.022, 0, 0);
      alloyParts.push(hub);
      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        for (const off of [-0.07, 0.07]) {
          const sp = new THREE.BoxGeometry(0.054, 0.56, 0.068);
          sp.translate(halfW + 0.018, 0.37, 0);
          sp.rotateX(ang + off);
          alloyParts.push(sp);
        }
      }
      let vCount = 0;
      for (const g of alloyParts) vCount += (g.index ? g.toNonIndexed() : g).attributes.position.count;
      const posArr = new Float32Array(vCount * 3);
      const nrmArr = new Float32Array(vCount * 3);
      let cur = 0;
      for (const g of alloyParts) {
        const ng = g.index ? g.toNonIndexed() : g;
        ng.computeVertexNormals();
        posArr.set(ng.attributes.position.array, cur * 3);
        nrmArr.set(ng.attributes.normal.array, cur * 3);
        cur += ng.attributes.position.count;
      }
      const alloy = new THREE.BufferGeometry();
      alloy.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      alloy.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
      return { tire, barrel, alloy, halfW };
    };
    const uw = makeUnitWheelGeos();
    const maxW = CAR_COUNT * 4;
    this.wTireIm = new THREE.InstancedMesh(uw.tire, wheelTireMat, maxW);
    this.wBarrelIm = new THREE.InstancedMesh(uw.barrel, wheelBarrelMat, maxW);
    this.wAlloyIm = new THREE.InstancedMesh(uw.alloy, wheelAlloyMat, maxW);
    for (const im of [this.wTireIm, this.wBarrelIm, this.wAlloyIm]) {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = true;
      im.count = 0;
      this.group.add(im);
    }
    const px = makeCarProxy();
    this.farIm = new THREE.InstancedMesh(px.geometry, px.material, CAR_COUNT);
    this.farIm.name = 'TrafficFar';
    this.farIm.frustumCulled = false;
    this.farIm.count = 0;
    this.group.add(this.farIm);
    this._wCarM = new THREE.Matrix4();
    this._wSteerM = new THREE.Matrix4();
    this._wOutM = new THREE.Matrix4();
    this._wQ = new THREE.Quaternion();
    this._wEul = new THREE.Euler(0, 0, 0, 'YXZ');
    this._wPos = new THREE.Vector3();
    this._wScl = new THREE.Vector3();

    const EXOTIC_PAINTS = [0xcc1111, 0x16191e, 0x0f3b32, 0xe8ebf0, 0xc8581a, 0x183c78];
    const ferrariPaint = new THREE.MeshPhysicalMaterial({
      color: 0xcc1212, metalness: 0.36, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.55,
    });
    const exoticGlass = new THREE.MeshPhysicalMaterial({
      color: 0x080c12, metalness: 0.18, roughness: 0.05, clearcoat: 0.9, envMapIntensity: 1.5, transparent: true, opacity: 0.88,
    });

    // Helper: wrap separate exotic wheel meshes around their exact bounding-box center so they spin concentrically!
    const attachExoticWheels = (vis, entry) => {
      const steerPivots = [];
      const spinPivots = [];
      let wheelR = entry.name === 'rally_raid' ? 0.44 : 0.34;
      vis.updateMatrixWorld(true);
      if (entry.wheelMode === 'ferrari') {
        for (const nm of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
          const wObj = vis.getObjectByName(nm);
          if (!wObj || !wObj.parent) continue;
          const box = new THREE.Box3().setFromObject(wObj);
          const sz = box.getSize(new THREE.Vector3());
          wheelR = Math.max(0.28, sz.y * 0.5);
          const ctr = box.getCenter(new THREE.Vector3());
          vis.worldToLocal(ctr);
          const steer = new THREE.Group();
          steer.position.copy(wObj.position);
          const parent = wObj.parent;
          parent.add(steer);
          wObj.position.set(0, 0, 0);
          steer.add(wObj);
          if (nm.endsWith('_fl') || nm.endsWith('_fr')) steerPivots.push(steer);
          spinPivots.push(wObj);
        }
      } else if (entry.wheelPrefix) {
        const buckets = { FL: [], FR: [], RL: [], RR: [] };
        vis.traverse((o) => {
          if (!o.isMesh || !o.name) return;
          for (const k of ['FL', 'FR', 'RL', 'RR']) {
            if (o.name.startsWith(`${entry.wheelPrefix}${k}`)) buckets[k].push(o);
          }
        });
        for (const [k, list] of Object.entries(buckets)) {
          if (!list.length) continue;
          const box = new THREE.Box3();
          for (const m of list) box.expandByObject(m);
          const sz = box.getSize(new THREE.Vector3());
          wheelR = Math.max(0.28, sz.y * 0.5);
          const ctrWorld = box.getCenter(new THREE.Vector3());
          const ctrLocal = vis.worldToLocal(ctrWorld.clone());
          const steer = new THREE.Group();
          steer.position.copy(ctrLocal);
          const spin = new THREE.Group();
          steer.add(spin);
          vis.add(steer);
          for (const m of list) {
            m.updateMatrixWorld(true);
            spin.attach(m);
          }
          if (k === 'FL' || k === 'FR') steerPivots.push(steer);
          spinPivots.push(spin);
        }
      }
      return { steerPivots, spinPivots, wheelR };
    };

    // Helper: tiny recessed night-only lamp strips (never giant orange rectangles floating in daylight!)
    const makePairQuad = (hx, hy, hz, front) => {
      const hw = 0.075, hh = 0.032;
      const z = front ? hz : -hz;
      const pos = [];
      for (const sx of [-1, 1]) {
        const cx = sx * hx;
        if (front) {
          pos.push(cx - hw, hy - hh, z, cx + hw, hy - hh, z, cx + hw, hy + hh, z);
          pos.push(cx - hw, hy - hh, z, cx + hw, hy + hh, z, cx - hw, hy + hh, z);
        } else {
          pos.push(cx + hw, hy - hh, z, cx - hw, hy - hh, z, cx - hw, hy + hh, z);
          pos.push(cx + hw, hy - hh, z, cx - hw, hy + hh, z, cx + hw, hy + hh, z);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      return g;
    };
    const lampGeoCache = new Map();
    const getLampGeos = (hx, hy, hz) => {
      const k = `${hx.toFixed(2)}_${hy.toFixed(2)}_${hz.toFixed(2)}`;
      let v = lampGeoCache.get(k);
      if (!v) {
        v = { head: makePairQuad(hx, hy, hz, true), tail: makePairQuad(hx, hy + 0.12, hz, false) };
        lampGeoCache.set(k, v);
      }
      return v;
    };

    for (let i = 0; i < CAR_COUNT && (sedans.length || buses.length || exotics.length); i++) {
      // Grounded Bishkek mix: green CNG buses (1/7) + rare exotics (Ferrari 458 / Hypercar / Endurance / Rally Raid ~1/9) + real everyday fleet!
      const wantBus = buses.length > 0 && i % (i < 84 ? 7 : 14) === 0;
      const wantExotic = !wantBus && exotics.length > 0 && i < 84 && (i === 1 || i % 9 === 3);
      const marsh = Boolean(van) && !wantBus && !wantExotic && i % 7 === 4;
      const entry = marsh ? van : wantBus
        ? buses[i % buses.length]
        : (wantExotic ? exotics[i === 1 ? 0 : (Math.floor(i / 9) % exotics.length)] : sedans[i % sedans.length]);
      const proto = protos.get(entry.name);
      const isBus = Boolean(entry.isBus);
      const isExotic = Boolean(entry.isExotic);
      const node = new THREE.Group();
      const vis = proto.scene.clone(true);
      let paint = randomPaint(this.rng);
      if (isBus && entry.fleet) { const q = mix.next(); paint = q < 0.7 ? [0.05, 0.42, 0.16] : q < 0.86 ? [0.86, 0.62, 0.04] : [0.04, 0.24, 0.58]; }      // the city buses are green, a few yellow and blue
      if (marsh) { const q = mix.next(); paint = q < 0.85 ? [0.86, 0.86, 0.84] : q < 0.93 ? [0.62, 0.64, 0.66] : [0.30, 0.05, 0.07]; }   // nearly all of them are white
      const exColor = EXOTIC_PAINTS[i % EXOTIC_PAINTS.length];
      let exMat = null;
      vis.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = false;
        obj.receiveShadow = true;
        const m = obj.material;
        const mn = (m?.name || '').toLowerCase();
        if (isExotic) {
          if (entry.name === 'ferrari_458' && mn === 'body_color') {
            obj.material = ferrariPaint;
          } else if (mn.includes('paint_satin') || mn.includes('wedge_paint')) {
            if (!exMat) {
              exMat = new THREE.MeshPhysicalMaterial({
                color: exColor, metalness: 0.42, roughness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.08, envMapIntensity: 1.45,
              });
            }
            obj.material = exMat;
          } else if (mn.includes('glass')) {
            obj.material = exoticGlass;
          }
          return;
        }
        if (m && m.name === 'Material_0') {
          m.roughness = 0.27;
          m.metalness = 0.24;
          m.envMapIntensity = 1.35;
        } else if (!isBus && isBodyPaintMat(m)) {
          obj.material = getSharedPaint(m.map, paint);
        } else if (m && mn.includes('glass')) {
          obj.material = getSharedGlass(m);
        }
      });
      node.add(vis);
      if (entry.name === 'bus_zhongtong') vis.add(new THREE.Mesh(...busTail(entry.length || 10.5)));

      // Attach or wire spinning + steering wheels for ALL 23 vehicle models!
      const steerPivots = [];
      const spinPivots = [];
      const wheelSpecs = [];
      let wheelR = isBus ? 0.46 : 0.34;
      if (entry.fleet) {
        wheelR = entry.r;
      } else if (isExotic) {
        const ew = attachExoticWheels(vis, entry);
        steerPivots.push(...ew.steerPivots);
        spinPivots.push(...ew.spinPivots);
        wheelR = ew.wheelR;
      } else {
        const wi = wheelsDb[entry.name];
        const wRef = entry.width || 1.85;
        const lRef = entry.length || 4.5;
        const r = wi?.r || (isBus ? 0.45 : 0.335);
        const fz = wi?.fz ?? (lRef * 0.30);
        const rz = wi?.rz ?? (-lRef * 0.28);
        const ox = wi?.ox ?? (wRef * 0.45);
        wheelR = r;
        const mountX = Math.max(0.55, ox - r * uw.halfW + 0.012);
        wheelSpecs.push(
          [true, mountX, r, fz, 1],
          [true, -mountX, r, fz, -1],
          [false, mountX, r, rz, 1],
          [false, -mountX, r, rz, -1],
        );
      }

      const shadowMesh = new THREE.Mesh(sh.geo, sh.mat);
      shadowMesh.position.y = 0.03;
      if (isBus) shadowMesh.scale.set(entry.fleet ? 1.4 : 1.15, 1, entry.fleet ? (entry.length || 12) / 4.7 : 1.95);
      if (marsh) shadowMesh.scale.set(1.05, 1, 1.16);
      node.add(shadowMesh);

      const w = entry.width || 1.85;
      const len = entry.length || 4.5;
      const hz = Math.max(1.2, len * 0.5 - 0.22);
      const hx = Math.max(0.36, w * 0.5 - 0.44);
      const hy = isBus ? 0.9 : (entry.lamp || (isExotic ? 0.62 : 0.72));
      const lg = getLampGeos(hx, hy, hz);
      const headMesh = new THREE.Mesh(lg.head, headMat);
      const tailMesh = new THREE.Mesh(lg.tail, tailMatIdle);
      headMesh.visible = false;
      tailMesh.visible = false;
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.z = hz; beam.visible = false;
      node.add(headMesh, tailMesh, beam);

      this.group.add(node);
      const aggr = marsh ? 0.7 + 0.3 * this.rng.next() : this.rng.next();
      const c = {
        node, vis, model: entry.name, fleet: entry.fleet, look: [mix.next(), mix.next(), mix.int(0, PLATES - 1), 0], lit: [0, 0, 0, 0], side: 0, id: i, shadow: shadowMesh, gy: [0, 0, 0, 0], ground: 0,
        hubs: wheelSpecs.length ? wheelSpecs.map(([, x, r, z]) => [x, r, z]) : hubsOf(entry), far: false, paint: isExotic ? new THREE.Color(exColor) : new THREE.Color().setRGB(paint[0], paint[1], paint[2], THREE.SRGBColorSpace),
        yaw: 0,
        prevYaw: 0,
        lane: -1,
        s: 0,
        v: 0,
        vmax: this.rng.range(10.0, 15.0) * (isBus ? 0.75 : (isExotic ? 1.06 : marsh ? 1.1 : 1.0)),
        len,
        width: w,
        bus: isBus,
        marsh, fare: null, fareT: mix.next() * 25,
        exotic: isExotic,
        steerPivots,
        spinPivots,
        wheelSpecs,
        wheelR,
        wheelSpin: 0,
        steer: 0,
        headMesh,
        tailMesh,
        beam,
        tailMatIdle,
        tailMatBrake,
        wait: 0,
        stoppedAt: -1,
        bez: null,
        bt: 0,
        T: lerp(1.8, 1.0, aggr),
        acc: lerp(1.3, 2.4, aggr) * (isBus ? 0.7 : (isExotic ? 1.15 : 1.0)),
        dec: 2.8,
        s0: lerp(3.2, 2.1, aggr),
        polite: lerp(0.5, 0.0, aggr),
        v0k: lerp(0.9, 1.15, aggr),
        lat: 0,
        lcCd: this.rng.range(0, 2),
        braking: false,
        style: this.rng.next(),                       // some never use the indicator
        nerve: lerp(5, 1.5, aggr), react: lerp(1.1, 0.3, aggr), latT: 0, sig: 0, aSm: 0, hazard: 0,
      };
      this.cars.push(c);
      this._respawnCar(c, true);
    }

    this.fleetDraw = new FleetDraw(this.group, this.cars);
    this._lampSetup();
    for (const c of this.cars) if (!this._lampOf.has(c.model)) this._lampOf.set(c.model, c.fleet ? c.fleet.glows : this._lampSpots(c));

    // Load lightweight clothed Bishkek pedestrians (~5k tris vs Xbot's 49k tris = 9.5x lighter!!)
    try {
      const [p1Gltf, p3Gltf] = await Promise.all([
        loader.loadAsync('/web-assets/characters/ped_civic_1.glb'),
        loader.loadAsync('/web-assets/characters/ped_civic_2.glb'),
      ]);
      const p1Walk = p1Gltf.animations.find((a) => /walk/i.test(a.name)) || p1Gltf.animations[0];
      const p3Walk = p3Gltf.animations.find((a) => /walk/i.test(a.name)) || p3Gltf.animations[0];

      for (let i = 0; i < PED_COUNT && this.pedPaths.length; i++) {
        const useP3 = i % 2 === 1;
        const src = useP3 ? p3Gltf.scene : p1Gltf.scene;
        const clip = useP3 ? p3Walk : p1Walk;
        const n = SkeletonUtils.clone(src);
        // Subtle outfit jacket/pants variation across Bishkek crowd
        const [bodyC, jointC] = OUTFITS[i % OUTFITS.length];
        n.traverse((o) => {
          if (!o.isMesh) return;
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            const cloned = mats.map((m) => {
              const nm = (m?.name || '').toLowerCase();
              if (nm.includes('jacket')) { const cm = m.clone(); cm.color.setHex(bodyC); return cm; }
              if (nm.includes('pants')) { const cm = m.clone(); cm.color.setHex(jointC); return cm; }
              return m;
            });
            o.material = Array.isArray(o.material) ? cloned : cloned[0];
          }
          o.castShadow = false;
          o.receiveShadow = true;
          o.frustumCulled = false;
        });
        const sc = this.rng.range(0.93, 1.05);
        // Soldier.glb rigs face -Z in glTF; wrap inside a forward-facing (+Z) holder so peds never moonwalk!
        n.rotation.y = Math.PI;
        const holder = new THREE.Group();
        holder.scale.setScalar(sc);
        holder.add(n);
        this.group.add(holder);

        let speedScale = 1.0;
        let mixer = null;
        if (clip) {
          mixer = new THREE.AnimationMixer(n);
          const act = mixer.clipAction(clip);
          speedScale = this.rng.range(0.9, 1.1);
          act.timeScale = speedScale;
          act.time = this.rng.range(0, clip.duration || 1.0);
          act.play();
          this.mixers.push(mixer);
        }

        const path = this.pedPaths[this.rng.int(0, this.pedPaths.length - 1)];
        n.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; } });
        const pedMeshes = [];
        n.traverse((o) => { if (o.isMesh) pedMeshes.push(o); });
        this.peds.push({
          node: holder,
          mixer,
          meshes: pedMeshes,
          path,
          i: this.rng.int(0, Math.max(0, path.length - 2)),
          t: this.rng.next(),
          dir: this.rng.next() < 0.5 ? 1 : -1,
          speed: this.rng.range(1.05, 1.45) * speedScale,
          side: this.rng.range(-0.7, 0.7),
          yaw: 0,
          _cast: false,
        });
      }
    } catch (e) {
      console.warn('Pedestrians load failed', e);
    }
  }

  // A side street that meets a long street half-way along it had no way out: cars vanished on the junction.
  // Such a lane gets links into the middle of the lanes that pass its end.
  _linkDeadEnds() {
    this.joinS = new Map();   // "from>to" -> metres along the new lane
    const cell = new Map(), key = (x, z) => `${Math.floor(x / 30)},${Math.floor(z / 30)}`;
    this.lanes.forEach((ln, li) => {
      const total = this.laneLen[li][this.laneLen[li].length - 1];
      for (let s = 0; s < total; s += 12) {
        const [x, z] = this._lanePoint(li, s), k = key(x, z);
        if (!cell.has(k)) cell.set(k, new Set());
        cell.get(k).add(li);
      }
    });
    // straight on: a car keeps its row, it does not slide across the others on the junction
    this.lanes.forEach((ln, li) => {
      if (!(ln.next?.length > 1)) return;
      const [x, z, dx, dz] = this._lanePoint(li, 1e9);
      const on = ln.next.map((j) => { const [a, b, ex, ez] = this._lanePoint(j, 0); return [dx * ex + dz * ez > 0.9, Math.abs((a - x) * dz - (b - z) * dx), j]; });
      const best = on.filter((q) => q[0]).sort((p, q) => p[1] - q[1])[0];
      if (best) ln.next = on.filter((q) => !q[0] || q === best).map((q) => q[2]);
    });
    this.lanes.forEach((ln, li) => {
      if (ln.next?.length || ln.gorge) return;
      const [x, z, dx, dz] = this._lanePoint(li, 1e9), near = new Set();
      for (const a of [-30, 0, 30]) for (const b of [-30, 0, 30]) for (const j of cell.get(key(x + a, z + b)) || []) near.add(j);
      const out = [];
      for (const j of near) {
        if (j === li || this.lanes[j].gorge) continue;
        const s = this._project(j, x, z), [px, pz, ex, ez] = this._lanePoint(j, s), gap = Math.hypot(px - x, pz - z);
        const total = this.laneLen[j][this.laneLen[j].length - 1], to = s + Math.max(7, gap * 0.8);
        const dot = dx * ex + dz * ez, ahead = (px - x) * dx + (pz - z) * dz;
        if (gap > 20 || gap < 1 || ahead < 0 || Math.abs(dot) > 0.8 || to > total - 15) continue;
        out.push([gap, j, to, Math.sign(dx * ez - dz * ex)]);
      }
      // the nearest lane of each direction, so nobody cuts across a row of cars to the far lane
      const done = new Set();
      ln.next = [];
      for (const [, j, to, side] of out.sort((p, q) => p[0] - q[0])) {
        if (done.has(side)) continue;
        done.add(side);
        ln.next.push(j);
        this.joinS.set(`${li}>${j}`, to);
      }
    });
  }

  _lanePoint(li, s) {
    const pts = this.lanes[li].pts;
    const acc = this.laneLen[li];
    const n = pts.length;
    s = clamp(s, 0, acc[n - 1]);
    let k = 1;
    while (k < n - 1 && acc[k] < s) k++;
    const a = pts[k - 1], b = pts[k];
    const seg = Math.max(0.001, acc[k] - acc[k - 1]);
    const t = (s - acc[k - 1]) / seg;
    const px = lerp(a[0], b[0], t), pz = lerp(a[1], b[1], t);
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const dl = Math.hypot(dx, dz) || 1;
    return [px, pz, dx / dl, dz / dl];
  }

  // lane samples every 25 m in 60 m cells: a car is put on a street near the player, however big the map is
  _ringLane(fp, rMin, rMax) {
    if (!this._laneCells) {
      this._laneCells = new Map();
      for (let li = 0; li < this.lanes.length; li++) {
        const total = this.laneLen[li][this.laneLen[li].length - 1];
        if (total < 20) continue;
        for (let s = 0; s < total * 0.9; s += 25) {
          const [x, z] = this._lanePoint(li, s), k = `${Math.floor(x / 60)},${Math.floor(z / 60)}`;
          if (!this._laneCells.has(k)) this._laneCells.set(k, []);
          this._laneCells.get(k).push([li, s]);
        }
      }
    }
    for (let i = 0; i < 30; i++) {
      const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(rMin, rMax);
      const list = this._laneCells.get(`${Math.floor((fp.x + Math.sin(a) * r) / 60)},${Math.floor((fp.z + Math.cos(a) * r) / 60)}`);
      if (!list) continue;
      const q = list[this.rng.int(0, list.length - 1)];
      if (i > 24 || this.rng.next() < (BUSY[this.lanes[q[0]].hw] ?? 0.3)) return q;
    }
    return null;
  }

  _respawnCar(c, initial) {
    const fp = this.focusRef?.getFocusPosition?.() || { x: 0, z: 0 };
    const wantNear = initial && c.exotic && c === this.cars[1];
    for (let t = 0; t < (wantNear ? 80 : 40); t++) {
      const ring = this.bigMap && !wantNear ? this._ringLane(fp, initial || this._fresh > 0 ? 25 : (t < 25 ? 150 : 100), CAR_SPAWN_MAX) : null;
      if (this.bigMap && !wantNear && !ring) continue;
      const li = ring ? ring[0] : this.rng.int(0, this.lanes.length - 1);
      const total = this.laneLen[li][this.laneLen[li].length - 1];
      if (total < 20) continue;
      if (this.lanes[li].gorge && this.cars.reduce((n, o) => n + (o.lane >= 0 && this.lanes[o.lane].gorge ? 1 : 0), 0) >= 9) continue;   // a mountain road, not Chuy
      const s = ring ? ring[1] : wantNear ? this.rng.range(0, total * 0.9) : (initial ? this.rng.range(0, total * 0.6) : 0);
      const [px, pz, dx, dz] = this._lanePoint(li, s);
      if (wantNear) {
        const dd = Math.hypot(fp.x - px, fp.z - pz);
        if (t < 65 && (dd < 14 || dd > 48)) continue;
      } else if (!initial) {
        const dd = Math.hypot(fp.x - px, fp.z - pz);
        if (dd < (this._fresh > 0 ? 25 : CAR_SPAWN_MIN) || (t < 30 && dd > CAR_SPAWN_MAX)) continue;
        // out of the 170 cars most should pass by the player: one that would only drive away is a waste of a place
        if (t < 28 && !(this._fresh > 0) && (fp.x - px) * dx + (fp.z - pz) * dz < dd * 0.25 && this.rng.next() < 0.8) continue;
      }
      let clear = true;
      const pc = this.playerCarRef?.position;
      if (pc && Math.hypot(pc.x - px, pc.z - pz) < 12) continue;
      for (const o of this.cars) {
        if (o === c || o.lane < 0) continue;
        if (Math.hypot(o.node.position.x - px, o.node.position.z - pz) < 18) { clear = false; break; }
      }
      if (!clear) continue;
      c.lane = li;
      c.s = s;
      c.v = c.vmax * 0.6;
      c.stuck = 0; c.bez = null; c.res = null; c.nextOf = -1;
      c.lat = c.latT = c.sig = c.anger = c.wait = c.aSm = c.hazard = 0; c.pass = c.kick = c.fare = null; c.steam = 0;
      c.yaw = Math.atan2(dx, dz);
      this._pose(c, px, pz, dx, dz, true);
      return;
    }
  }

  _place(c) {
    const [px, pz, dx, dz] = this._lanePoint(c.lane, c.s);
    this._pose(c, px + dz * c.lat, pz - dx * c.lat, dx, dz);
  }

  _idm(c, v, gap, dv, v0) {
    const a = c.acc;
    const ss = c.s0 + Math.max(0, v * c.T + (v * dv) / (2 * Math.sqrt(a * c.dec)));
    const free = 1 - Math.pow(v / Math.max(0.5, v0), 4);
    if (!Number.isFinite(gap)) return a * free;
    return a * (free - Math.pow(ss / Math.max(0.2, gap), 2));
  }

  // Two cars across each other in a junction, both standing: the one already inside goes first, then the one
  // that has waited longer
  _goesFirst(me, o) {
    if (!(me.stuck > 1.5) || o.v > 1.5 || Math.cos(o.yaw - me.yaw) > (me.bez || o.bez || me.s < 10 || o.s < 10 ? 0.95 : 0.7)) return false;
    const mi = !!me.bez || me.s < 10, oi = !!o.bez || o.s < 10;   // the first metres after a turn are still the junction
    if (mi !== oi) return mi;
    if (mi && me.stuck > 12) return true;   // a ring of cars, each waiting for the next: a short overlap beats a jam for ever
    const d = me.stuck - (o.stuck || 0);
    return Math.abs(d) > 0.01 ? d > 0 : this.cars.indexOf(me) < this.cars.indexOf(o);
  }

  // Would car c, moved to (x, z), run into o? Real outlines: a circle of a car's length also caught the oncoming lane
  // 3.5 m away, and two cars that merely passed each other stopped for good, with the street behind them
  _hits(c, o, x, z, fx, fz) {
    if (o === c || o.lane < 0 || Math.abs(o.y - c.y) > 3.3) return false;
    const dx = o.node.position.x - x, dz = o.node.position.z - z;
    if (dx * dx + dz * dz > 170) return false;   // two buses nose to nose
    const co = Math.abs(Math.cos(o.yaw - c.yaw)), si = Math.abs(Math.sin(o.yaw - c.yaw));
    const ah = dx * fx + dz * fz, la = Math.abs(dz * fx - dx * fz);
    if (la > 0.5 * (c.width + co * o.width + si * o.len) + 0.1 || Math.abs(ah) > 0.5 * (c.len + co * o.len + si * o.width)) return false;
    if (ah <= 0.1 && o.v <= c.v) return false;
    return !(c.stuck > 16 && this._goesFirst(c, o));   // the last resort: squeeze past instead of standing for good
  }

  // Junctions without traffic lights: where lanes cross, or end and turn. { x, z, r } in 60 m cells
  _findBoxes(junctions) {
    const C = 30, cells = new Map(), pts = [], sig = junctions.filter((j) => j.sig);
    // next to a light only a true crossing counts: the second carriageway of a divided street
    const add = (x, z, cross) => { if (!sig.some((j) => { const d = (j.c[0] - x) ** 2 + (j.c[1] - z) ** 2; return d < (cross ? 144 : 900); })) pts.push([x, z]); };
    this.lanes.forEach((ln, li) => {
      if (ln.gorge) return;
      const p = ln.pts;
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1], [bx, bz] = p[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / C)), sg = [ax, az, bx, bz, li, Boolean(ln.low)];
        for (let k = 0; k <= n; k++) {
          const key = `${Math.floor((ax + (bx - ax) * k / n) / C)},${Math.floor((az + (bz - az) * k / n) / C)}`, l = cells.get(key);
          if (!l) cells.set(key, [sg]); else if (l[l.length - 1] !== sg) l.push(sg);
        }
      }
      const [x, z, dx, dz] = this._lanePoint(li, 1e9);
      if (ln.next?.some((j) => { const q = this._lanePoint(j, this.joinS.get(`${li}>${j}`) || 0); return dx * q[2] + dz * q[3] < 0.7; })) add(x, z);
    });
    for (const l of cells.values()) for (let i = 0; i < l.length; i++) for (let k = 0; k < i; k++) {
      const [ax, az, bx, bz, a, la] = l[i], [cx, cz, dx, dz, b, lb] = l[k];
      if (a === b || la !== lb) continue;   // one passes under the other
      const rx = bx - ax, rz = bz - az, qx = dx - cx, qz = dz - cz, den = rx * qz - rz * qx;
      if (Math.abs(den) < 0.6 * Math.hypot(rx, rz) * Math.hypot(qx, qz)) continue;
      const t = ((cx - ax) * qz - (cz - az) * qx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
      if (t > 0 && t < 1 && u > 0 && u < 1) add(ax + rx * t, az + rz * t, true);
    }
    const boxes = [];
    for (const [x, z] of pts) {
      const b = boxes.find((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 324);
      if (b) { b.p.push([x, z]); b.x += (x - b.x) / b.p.length; b.z += (z - b.z) / b.p.length; } else boxes.push({ x, z, p: [[x, z]] });
    }
    this.boxes = new Map();
    for (const { x, z, p } of boxes) {
      const twin = junctions.findIndex((j) => j.sig && Math.hypot(j.c[0] - x, j.c[1] - z) < 27 && (j.legs || []).some((g) => (x - j.c[0]) * g.u[0] + (z - j.c[1]) * g.u[1] > 11 && Math.abs((x - j.c[0]) * g.u[1] - (z - j.c[1]) * g.u[0]) < 7));
      if (twin >= 0) for (const g of junctions[twin].legs) if ((x - junctions[twin].c[0]) * g.u[0] + (z - junctions[twin].c[1]) * g.u[1] > 11) g.inner = true;
      const b = { x, z, twin, r: Math.min(20, 6.5 + Math.max(...p.map((q) => Math.hypot(q[0] - x, q[1] - z)))) }, key = `${Math.floor(x / 60)},${Math.floor(z / 60)}`;
      if (!this.boxes.has(key)) this.boxes.set(key, []);
      this.boxes.get(key).push(b);
    }
  }

  _boxAhead(px, pz, fx, fz, max) {
    const i = Math.floor(px / 60), k = Math.floor(pz / 60);
    for (let a = i - 1; a <= i + 1; a++) for (let c = k - 1; c <= k + 1; c++) for (const b of this.boxes.get(`${a},${c}`) || []) {
      const dx = b.x - px, dz = b.z - pz, ahead = dx * fx + dz * fz - b.r;
      if (ahead > -0.5 && ahead < max && Math.abs(dx * fz - dz * fx) < b.r - 1) return { x: b.x, z: b.z, r: b.r, twin: b.twin, ahead: Math.max(0, ahead) };
    }
    return null;
  }

  // The curve from the end of lane li into lane nl
  _turn(li, nl) {
    const [ax, az, adx, adz] = this._lanePoint(li, 1e9), at = this.joinS.get(`${li}>${nl}`) || 0;
    const [bx, bz, bdx, bdz] = this._lanePoint(nl, at), g = Math.hypot(bx - ax, bz - az), k = g * 0.4;
    return { at, g, bez: [[ax, az], [ax + adx * k, az + adz * k], [bx - bdx * k, bz - bdz * k], [bx, bz], g * 1.1] };
  }

  // The way of car c through junction b, a point every ~2.5 m: [x, z, dx, dz]
  _path(c, b) {
    const pts = [], far = b.r + c.len + 2;
    let li = c.lane, s = c.s, total = this.laneLen[li][this.laneLen[li].length - 1];
    for (let n = 0; n < 40; n++) {
      if (s < total) {
        const p = this._lanePoint(li, s);
        pts.push(p);
        if ((p[0] - b.x) * p[2] + (p[1] - b.z) * p[3] > 0 && Math.hypot(p[0] - b.x, p[1] - b.z) > far) break;
        s += 2.5;
        continue;
      }
      if (li !== c.lane) break;
      if (c.nextOf !== li) { c.nextOf = li; c.next = this._pickNext(li); }
      if (c.next < 0) break;
      const { at, g, bez: [p0, p1, p2, p3] } = this._turn(li, c.next), m = Math.max(1, Math.round(g / 2.5));
      for (let k = 1; k < m; k++) {
        const t = k / m, u = 1 - t, q = [0, 1].map((a) => p0[a] * u * u * u + p1[a] * 3 * u * u * t + p2[a] * 3 * u * t * t + p3[a] * t * t * t);
        const l = pts[pts.length - 1] || p0, d = Math.hypot(q[0] - l[0], q[1] - l[1]) || 1;
        pts.push([q[0], q[1], (q[0] - l[0]) / d, (q[1] - l[1]) / d]);
      }
      li = c.next; s = at; total = this.laneLen[li][this.laneLen[li].length - 1];
    }
    return pts;
  }

  // May c enter junction b now? Only if its way crosses nobody's who is inside, and there is room for it behind.
  // Who has waited long gets the junction next.
  _enter(c, b, dt) {
    if ((c.ask = (c.ask || 0) - dt) > 0) return false;
    c.ask = 0.2;
    const id = `${b.x},${b.z}`, pts = this._path(c, b), near = (x, z, w) => pts.find((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < w * w);
    const cross = (r, from, w = 2.7) => {
      for (let i = Math.max(0, from); i < r.pts.length; i++) {
        const q = r.pts[i], p = near(q[0], q[1], w);
        if (p && p[2] * q[2] + p[3] * q[3] < 0.8) return true;
      }
      return false;
    };
    const claim = this.claims.get(id);
    if (claim && claim.c !== c && claim.c.lane >= 0 && !claim.c.res && claim.c.why !== 'light' && claim.until > this._now && cross(claim, 0)) return false;
    let ok = true;
    const end = pts[pts.length - 1];
    for (const o of this._nb || this.cars) {
      if (o === c || o.lane < 0 || Math.abs(o.y - c.y) > 3.3) continue;
      const p = o.node.position, d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d > b.r + 20) continue;
      if (o.res?.id === id) { if (cross(o.res, o.res.i - Math.ceil(o.len / 5), c.bus || o.bus ? 3.7 : 2.7)) { ok = false; break; } }
      if (o.res?.id === id && o.v < 3 && end) {   // the free place behind the junction is already promised
        const e = o.res.pts[o.res.pts.length - 1];
        if (Math.hypot(e[0] - end[0], e[1] - end[1]) < o.len + 1) { ok = false; break; }
      }
      const al = Math.sin(o.yaw), az = Math.cos(o.yaw), q = near(p.x, p.z, 2.2);
      if (!q) continue;
      const same = q[2] * al + q[3] * az > 0.8;
      if (d < b.r - 2 && !same && !o.res) { ok = false; break; }        // somebody stands there without a claim
      if (o.v < 1.5 && same && end && Math.hypot(end[0] - p.x, end[1] - p.z) < c.len * 0.5 + o.len + 2 && (p.x - b.x) * q[2] + (p.z - b.z) * q[3] > 0) { ok = false; break; }   // no room behind
    }
    if (ok) {
      c.res = { id, pts, i: 0, x: b.x, z: b.z, r: b.r };
      if (claim?.c === c) this.claims.delete(id);
    } else if (c.stuck > 12 && (!claim || claim.until <= this._now || claim.c.res || claim.c.lane < 0)) this.claims.set(id, { c, pts, until: this._now + 12 });
    return ok;
  }

  // Far away or behind the camera: a car may vanish there
  _unseen(px, pz, fp) {
    const d2 = (px - fp.x) ** 2 + (pz - fp.z) ** 2;
    if (d2 > 14400) return true;
    if (!this.camera || d2 < 1600) return false;
    const e = this.camera.matrixWorld.elements;
    return -(px - e[12]) * e[8] - (pz - e[14]) * e[10] < -8;
  }

  _leader(me, px, pz, fx, fz, halfW, aheadMax) {
    let best = Infinity, bv = 0;
    const sx = -fz, sz = fx;
    for (const o of this._nb || this.cars) {
      if (o === me || o.lane < 0 || Math.abs(o.y - me.y) > 3.3) continue;
      const rx = o.node.position.x - px;
      const rz = o.node.position.z - pz;
      if (rx * rx + rz * rz > aheadMax * aheadMax) continue;
      const ah = rx * fx + rz * fz;
      const latW = Math.max(halfW, 0.5 * (me.width + o.width) + 0.35);
      if (ah > 0 && ah < aheadMax && Math.abs(rx * sx + rz * sz) < latW) {
        const g = ah - 0.5 * (me.len + o.len);
        if (this._goesFirst(me, o)) continue;
        // on a turn the way bends off: a car waiting at the other stop line is not in it
        if (me.res && !me.res.pts.some((p, i) => i >= me.res.i && (p[0] - o.node.position.x) ** 2 + (p[1] - o.node.position.z) ** 2 < (o.len * 0.5 * Math.abs(p[2] * Math.sin(o.yaw) + p[3] * Math.cos(o.yaw)) + 2.1) ** 2)) continue;
        // On a bend the oncoming lane lies straight ahead: both cars would yield to each other for ever
        if (ah > 12 && !me.bez && !o.bez && Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz < -0.5) continue;
        // Crossing/opposing vehicle right in front of our bumper: yield to 0!
        const ofx = Math.sin(o.yaw), ofz = Math.cos(o.yaw);
        const aligned = ofx * fx + ofz * fz;
        if (g < best) { best = Math.max(0.05, g); bv = aligned > 0.35 ? o.v : 0; }
      }
    }
    return [best, bv];
  }

  _follower(me, px, pz, fx, fz, halfW) {
    let best = Infinity, who = null;
    const sx = -fz, sz = fx;
    for (const o of this._nb || this.cars) {
      if (o === me || o.lane < 0 || Math.abs(o.y - me.y) > 3.3) continue;
      const rx = o.node.position.x - px;
      const rz = o.node.position.z - pz;
      if (rx * rx + rz * rz > 1600) continue;
      const bh = -(rx * fx + rz * fz);
      if (bh > 0 && bh < 40 && Math.abs(rx * sx + rz * sz) < halfW) {
        const g = bh - 0.5 * (me.len + o.len);
        if (g < best) { best = g; who = o; }
      }
    }
    return [best, who];
  }

  _project(li, px, pz) {
    const pts = this.lanes[li].pts;
    const acc = this.laneLen[li];
    let best = Infinity, bs = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const abx = b[0] - a[0], abz = b[1] - a[1];
      const l2 = Math.max(1e-4, abx * abx + abz * abz);
      const t = clamp(((px - a[0]) * abx + (pz - a[1]) * abz) / l2, 0, 1);
      const d2 = (px - (a[0] + abx * t)) ** 2 + (pz - (a[1] + abz * t)) ** 2;
      if (d2 < best) { best = d2; bs = acc[i - 1] + Math.sqrt(l2) * t; }
    }
    return bs;
  }

  _curveLimit(li, s) {
    const [, , d0x, d0z] = this._lanePoint(li, s);
    const [, , d1x, d1z] = this._lanePoint(li, s + 14.0);
    const cross = Math.abs(d0x * d1z - d0z * d1x);
    const dot = clamp(d0x * d1x + d0z * d1z, -1, 1);
    const ang = Math.atan2(cross, dot);
    if (ang < 0.05) return Infinity;
    return Math.sqrt((A_LAT * 14.0) / ang);
  }

  _pickNext(li) {
    const nxt = this.lanes[li].next || [];
    if (!nxt.length) return -1;
    const [, , d0x, d0z] = this._lanePoint(li, 1e9);
    let tot = 0;
    const ws = nxt.map((j) => {
      const [, , d1x, d1z] = this._lanePoint(j, 0);
      const w = d0x * d1x + d0z * d1z > 0.8 ? 3.0 : 1.0;
      tot += w;
      return w;
    });
    let r = this.rng.next() * tot;
    for (let k = 0; k < nxt.length; k++) {
      r -= ws[k];
      if (r <= 0) return nxt[k];
    }
    return nxt[nxt.length - 1];
  }

  _tryLaneChange(c, px, pz, fx, fz, aCur, v, v0) {
    const nb = this.lanes[c.lane].nbr || [];
    if (!nb.length) return;
    if (this.signals && this.signals.stopDistance(px + fx * 2.3, pz + fz * 2.3, fx, fz) < 40) return;
    let bestGain = LC_THRESH, pick = -1, pickS = 0;
    for (const nl of nb) {
      const ns = this._project(nl, px, pz);
      const total = this.laneLen[nl][this.laneLen[nl].length - 1];
      if (ns > total - 25) continue;
      const [tpx, tpz] = this._lanePoint(nl, ns);
      const [lg, lv] = this._leader(c, tpx, tpz, fx, fz, 1.4, 60);
      const aNew = this._idm(c, v, lg, v - lv, v0);
      const [fg, f] = this._follower(c, tpx, tpz, fx, fz, 1.4);
      let fGain = 0;
      if (f) {
        const faNew = this._idm(f, f.v, fg, f.v - v, f.vmax);
        if (faNew < -B_SAFE || fg < 2.0) continue;
        fGain = faNew - this._idm(f, f.v, Infinity, 0, f.vmax);
      }
      const gain = aNew - aCur + c.polite * fGain;
      if (gain > bestGain) { bestGain = gain; pick = nl; pickS = ns; }
    }
    if (pick >= 0) {
      const [ox, oz] = this._lanePoint(c.lane, c.s);
      const [nx, nz, ndx, ndz] = this._lanePoint(pick, pickS);
      c.lat = (ox - nx) * ndz + (oz - nz) * (-ndx);
      c.lane = pick;
      c.s = pickS;
      c.lcCd = this.rng.range(4, 8);
    }
  }

  update(step) {
    if (!this.lanes.length) return;
    let dt = step, odd = this._odd = (this._odd || 0) ^ 1;
    const fp = this.focusRef?.getFocusPosition?.() || { x: 1e6, z: 1e6 };
    const pc = this.playerCarRef?.position || { x: 1e6, z: 1e6 };
    let wCount = 0;
    this._now += dt;
    if (this.closed) for (const c of this.cars) c.lane = -1;
    const users = this._roadUsers(dt, fp, pc);

    for (const c of this.cars) {
      dt = step;
      if (THRIFT) {
        odd ^= 1;
        if (odd && !c.owed && c.lane >= 0 && c.far && !c.bus && !c.pass && !c.kick) { c.owed = step; continue; }
        dt += c.owed || 0; c.owed = 0;
      }
      // who is near enough to matter to this one
      const nb = this._nb = []; if (c.lane >= 0) { const q = c.node.position; for (const o of this.cars) if (o !== c && o.lane >= 0 && Math.abs(o.node.position.x - q.x) < 95 && Math.abs(o.node.position.z - q.z) < 95) nb.push(o); }
      if (c.lane < 0) {
        c.node.visible = false;
        if (this.closed) continue;                          // the streets are closed for a race
        if ((c.retry = (c.retry || 0) - dt) <= 0) { this._respawnCar(c, false); if (c.lane < 0) c.retry = this._fresh > 0 ? 0 : 1; }
        continue;
      }
      const px = c.node.position.x, pz = c.node.position.z;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const sx = -fz, sz = fx;
      let v0 = Math.min(c.vmax * c.v0k, (this.lanes[c.lane].speed || 13) * c.v0k);
      v0 = c.bez ? Math.min(v0, c.turnV || 6.5) : Math.min(v0, this._aheadLimit(c));
      if (c.pass) v0 = Math.min(v0, 4.5);
      const was = c.why;
      this._kickStep(c, dt);

      let [gap, lv] = this._leader(c, px, pz, fx, fz, 1.8, 75);
      c.why = gap < 20 ? 'car' : '';
      if (this.signals) {
        const nose = c.len * 0.5, sd = this.signals.stopDistance(px + fx * nose, pz + fz * nose, fx, fz);
        if (sd < Infinity && sd - 0.5 < gap) { gap = Math.max(0.05, sd - 0.5); lv = 0; c.why = 'light'; }
        if (c.res) {
          const r = c.res;
          while (r.i < r.pts.length - 1 && (r.pts[r.i + 1][0] - px) ** 2 + (r.pts[r.i + 1][1] - pz) ** 2 < (r.pts[r.i][0] - px) ** 2 + (r.pts[r.i][1] - pz) ** 2) r.i++;
          if (r.i >= r.pts.length - 1 || ((px - r.x) * fx + (pz - r.z) * fz > 0 && Math.hypot(px - r.x, pz - r.z) > r.r + nose - 2)) c.res = null;
        } else if (!c.bez && sd === Infinity) {
          const nx = px + fx * nose, nz = pz + fz * nose, m = Math.max(7, c.v * 1.8);
          const b = this.signals.boxAhead(nx, nz, fx, fz, m) || this._boxAhead(nx, nz, fx, fz, m);
          const red = b?.twin >= 0 && this.signals.twinRed(b, nx, nz, fx, fz);
          if (red && b.ahead - 0.5 < gap) { gap = Math.max(0.05, b.ahead - 0.5); lv = 0; c.why = 'light'; }
          else if (b && b.ahead - 0.5 < gap && !this._enter(c, b, dt)) { gap = Math.max(0.05, b.ahead - 0.5); lv = 0; c.why = 'enter'; }
        }
      }
      if (!c.bez && !c.res) {   // keep the junction clear: wait at the line while the way out is full
        const left = this.laneLen[c.lane][this.laneLen[c.lane].length - 1] - c.s;
        if (left < 14 && left > 0.5) {
          if (c.nextOf !== c.lane) { c.nextOf = c.lane; c.next = this._pickNext(c.lane); }
          if (c.next >= 0 && left < gap && c.stuck < 20) {
            const js = this.joinS.get(`${c.lane}>${c.next}`) || 0, [ex, ez] = this._lanePoint(c.next, js + 3);
            for (const o of nb) if (o !== c && o.v < 1 && o.lane === c.next && !o.bez && (o.node.position.x - ex) ** 2 + (o.node.position.z - ez) ** 2 < 36) { gap = Math.max(0.05, left); lv = 0; c.why = 'exit'; break; }
            // into the middle of a street: give way to whoever drives along it
            if (js > 0 && left < 8) for (const o of nb) if (o !== c && !o.bez && o.lane >= 0 && o.v > 1 && (o.lane === c.next || this.lanes[c.next].nbr?.includes(o.lane)) && o.s < js + 4 && js - o.s < 8 + o.v * 2.5) { gap = Math.max(0.05, Math.min(gap, left - 1)); lv = 0; break; }
          }
        }
      }
      const [ug, uv, who] = this._userAhead(c, px, pz, fx, fz, users);
      if (ug < gap) { gap = ug; lv = uv; c.why = 'user'; }
      this._temper(c, c.why === 'user' || c.pass ? who : null, ug, dt);
      // the hot-headed lean on the horn in a queue that does not move, near enough to be heard
      if (c.why === 'car' && c.v < 0.3 && c.stuck > 5 && c.nerve < 2.6 && this._now > (c.hornAt || 0) && Math.hypot(px - fp.x, pz - fp.z) < 90) { if (c.hornAt) this.onHorn?.(c, c.stuck > 25); c.hornAt = this._now + 9 + 22 * this.rng.next(); }
      // nobody starts in the same instant the light changes
      if (was === 'light' && c.why !== 'light' && c.v < 0.3) c.wait = Math.max(c.wait, c.react * (0.6 + 0.8 * this.rng.next()));

      const fare = c.marsh ? this._fare(c, px, pz, fx, fz, dt) : null;
      if (fare) v0 = Math.min(v0, fare.v);
      let a = this._idm(c, c.v, gap, c.v - lv, v0);
      let side = fare ? fare.off : 0;   // a pocket at the stop: the bus leaves its lane to the right
      if (c.bus) {
        for (let bi = 0; bi < this.busStops.length; bi++) {
          const [bx, bz, yaw] = this.busStops[bi];
          if (yaw !== null) {
            const rx = bx - px, rz = bz - pz;
            if (Math.abs(rx) > 45 || Math.abs(rz) > 45) continue;
            const ah = rx * fx + rz * fz, right = -rx * fz + rz * fx - c.lat;   // from the middle of its lane
            if (right < 4 || right > 9.5 || ah < -8 || ah > 32 || c.bez || (bi === c.stoppedAt && !(c.wait > 0))) continue;
            side = -3.4;
            v0 = Math.min(v0, 3 + Math.max(0, ah) * 0.22);
            if (bi !== c.stoppedAt && ah < 2.5) { c.stoppedAt = bi; c.wait = this.rng.range(5, 9); }
            continue;
          }
          if (bi !== c.stoppedAt && Math.hypot(px - this.busStops[bi][0], pz - this.busStops[bi][1]) < 9.0) {
            c.stoppedAt = bi;
            c.wait = this.rng.range(5, 9);
          }
        }
      }
      if (c.yieldT > 0) { c.yieldT -= dt; side = c.yieldTo; }      // a siren behind: to the side (rescue.js)
      if (c.wait > 0) { c.wait -= dt; a = -c.dec * 2.0; }
      a = clamp(a, -9.0, c.acc);
      a = c.aSm = clamp(a, c.aSm - 45 * dt, c.aSm + 9 * dt);   // the foot needs time too
      c.v = Math.max(0, c.v + a * dt);
      if (!c.v && a < 0) c.aSm = 0;
      c.stuck = c.v > 1 ? Math.max(0, (c.stuck || 0) - dt * 3) : (c.stuck || 0) + dt;   // fades: the turn lasts until the junction is behind
      if (c.stuck > 45 && this._unseen(px, pz, fp)) { c.lane = -1; c.stuck = 0; continue; }   // a jam out of sight dissolves

      const nightOn = (this.shared?.uNight?.value || 0) > 0.22;
      const bk = a < -1.0 || c.v < 0.3;
      if (bk !== c.braking) {
        c.braking = bk;
        c.tailMesh.material = bk ? c.tailMatBrake : c.tailMatIdle;
      }
      c.headMesh.visible = nightOn && !c.fleet;
      c.tailMesh.visible = nightOn && !c.fleet; // NO floating orange rectangles in daylight over baked real taillights!
      // Distance culling & shadow LOD for AI cars
      const cd2 = (px - fp.x) ** 2 + (pz - fp.z) ** 2;
      c.node.visible = cd2 < 210 * 210;
      c.beam.visible = nightOn && cd2 < 130 * 130;
      // cars beyond 85 m are a few pixels tall: one instanced silhouette for all instead of a 5-20k model each
      const far = !c.bus && !c.marsh && cd2 > (c.far ? 80 * 80 : 88 * 88);
      if (far !== c.far) { c.far = far; c.vis.visible = !far; }
      const castC = cd2 < 44 * 44;
      if (c._cast !== castC) {
        c._cast = castC;
        c.node.traverse((o) => {
          if (o.isMesh && o !== c.headMesh && o !== c.tailMesh && o !== c.beam) o.castShadow = castC;
        });
      }

      c.lcCd -= dt;
      if (c.lcCd <= 0 && !c.pass && !c.fare && !c.kick && !c.bez && !c.res && c.v > 2.0 && Math.abs(c.lat) < 0.1) {
        c.lcCd = 1.2;
        if (!c.bus) this._tryLaneChange(c, px, pz, fx, fz, a, c.v, v0);
      }
      const latT = side || c.latT;
      const latStep = dt * (c.pass || Math.abs(latT) > 0 ? Math.min(c.v * 0.6, 2.2) : Math.min(c.v * 0.28, 1.6));   // no sideways sliding on the spot
      const latS = c.yieldT > 0 ? Math.max(latStep, dt * 0.7) : latStep;
      if (Math.abs(c.lat - latT) <= latS) c.lat = latT;
      else c.lat -= Math.sign(c.lat - latT) * latS;
      if (!c.bus && !c.exotic && !c.far) { c.dive = lerp(c.dive || 0, clamp(-a * 0.007, -0.016, 0.034), Math.min(1, dt * 6)); }

      if (c.bez) {
        const [p0, p1, p2, p3, bLen] = c.bez;
        const nextBt = c.bt + (c.v * dt) / Math.max(1.0, bLen);
        const ev = (t) => {
          const u = 1 - t;
          return [
            p0[0] * u * u * u + p1[0] * 3 * u * u * t + p2[0] * 3 * u * t * t + p3[0] * t * t * t,
            p0[1] * u * u * u + p1[1] * 3 * u * u * t + p2[1] * 3 * u * t * t + p3[1] * t * t * t,
          ];
        };
        if (nextBt >= 1.0) {
          c.bez = null;
          c.s = c.joinAt || 0;
          this._place(c);
        } else {
          const q = ev(nextBt);
          let bezBlocked = false;
          for (const o of nb) if (this._hits(c, o, q[0], q[1], fx, fz)) { bezBlocked = true; break; }
          if (bezBlocked) {
            c.byAt = this._now;
            c.v = 0;
            c.wait = Math.max(c.wait, 0.5);
          } else {
            c.bt = nextBt;
            const q2 = ev(Math.min(1, c.bt + 0.02));
            const dd = Math.hypot(q2[0] - q[0], q2[1] - q[1]);
            if (dd > 1e-4) this._pose(c, q[0], q[1], (q2[0] - q[0]) / dd, (q2[1] - q[1]) / dd);
          }
        }
        if (c.node.visible && !c.far) {
          c.wheelSpin = (c.wheelSpin + (c.v / Math.max(0.25, c.wheelR)) * dt) % (Math.PI * 200);
          let dy = c.yaw - c.prevYaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          c.steer = lerp(c.steer, c.v > 0.2 ? clamp((dy / Math.max(0.01, dt)) * 0.65, -0.4, 0.4) : 0, Math.min(1, dt * 8));
          for (const p of c.spinPivots) p.rotation.x = c.wheelSpin;
          for (const s of c.steerPivots) s.rotation.y = c.steer;
          if (c.wheelSpecs?.length && this.wTireIm) {
            this._wQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw);
            this._wCarM.compose(c.node.position, this._wQ, this._wScl.set(1, 1, 1));
            for (const [k, [isFront, lx, r, lz, sx]] of c.wheelSpecs.entries()) {
              this._wEul.set(c.wheelSpin * sx, (isFront ? c.steer : 0) + (sx < 0 ? Math.PI : 0), 0, 'YXZ');
              this._wQ.setFromEuler(this._wEul);
              this._wSteerM.compose(this._wPos.set(lx, r + c.gy[k] - c.ground, lz), this._wQ, this._wScl.set(r, r, r));
              this._wOutM.multiplyMatrices(this._wCarM, this._wSteerM);
              this.wTireIm.setMatrixAt(wCount, this._wOutM);
              this.wBarrelIm.setMatrixAt(wCount, this._wOutM);
              this.wAlloyIm.setMatrixAt(wCount, this._wOutM);
              wCount++;
            }
          }
        }
        c.prevYaw = c.yaw;
        continue;
      }

      if (this._backOff(c, fx, fz, dt)) { c.prevYaw = c.yaw; continue; }
      const prevS = c.s;
      const nextS = c.s + c.v * dt;
      // Hard anti-overlap guard: NEVER allow two AI cars to merge nose-to-nose or side-by-side!
      let blocked = false, by = null;
      const npt = this._lanePoint(c.lane, Math.min(nextS, this.laneLen[c.lane][this.laneLen[c.lane].length - 1]));
      npt[0] += npt[3] * c.lat; npt[1] -= npt[2] * c.lat;   // half-way through a lane change the car is not on its lane yet
      for (const o of nb) if (this._hits(c, o, npt[0], npt[1], fx, fz)) { blocked = true; by = o; break; }
      if (blocked) {
        c.v = 0;
        c.wait = Math.max(c.wait, 0.7); c.by = by; c.byAt = this._now;
        c.s = prevS;
      } else {
        c.s = nextS;
      }
      const total = this.laneLen[c.lane][this.laneLen[c.lane].length - 1];
      if (c.s >= total) {
        const nl = c.nextOf === c.lane ? c.next : this._pickNext(c.lane);
        c.nextOf = -1;
        if (nl < 0) { c.lane = -1; continue; }
        const turn = this._turn(c.lane, nl), info = this._turnV.get(`${c.lane}>${nl}`) ?? this._turnInfo(c.lane, nl, `${c.lane}>${nl}`);
        const [ex, ez, edx, edz] = this._lanePoint(c.lane, 1e9), sx0 = ex + edz * c.lat, sz0 = ez - edx * c.lat;
        c.turnV = info.v;
        c.joinAt = turn.at;
        c.lane = nl;
        c.s = c.joinAt;
        c.latT = 0; c.pass = null;
        if (turn.g > 1.5) {
          c.lat = 0;
          c.bez = turn.bez;
          c.bez[0] = [sx0, sz0];          // from where the car really is
          c.bt = 0;
          continue;
        }
      }
      this._place(c);
      // Spin ALL 4 wheels proportional to forward velocity + steer front knuckles into turns!
      if (c.node.visible && !c.far) {
        c.wheelSpin = (c.wheelSpin + (c.v / Math.max(0.25, c.wheelR)) * dt) % (Math.PI * 200);
        let dy = c.yaw - c.prevYaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        const steerTgt = c.v > 0.3 ? clamp((dy / Math.max(0.01, dt)) * 0.55, -0.36, 0.36) : 0;
        c.steer = lerp(c.steer, steerTgt, Math.min(1, dt * 8));
        for (const p of c.spinPivots) p.rotation.x = c.wheelSpin;
        for (const s of c.steerPivots) s.rotation.y = c.steer;
        if (c.wheelSpecs?.length && this.wTireIm) {
          this._wQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw);
          this._wCarM.compose(c.node.position, this._wQ, this._wScl.set(1, 1, 1));
          for (const [k, [isFront, lx, r, lz, sx]] of c.wheelSpecs.entries()) {
            this._wEul.set(c.wheelSpin * sx, (isFront ? c.steer : 0) + (sx < 0 ? Math.PI : 0), 0, 'YXZ');
            this._wQ.setFromEuler(this._wEul);
            this._wSteerM.compose(this._wPos.set(lx, r + c.gy[k] - c.ground, lz), this._wQ, this._wScl.set(r, r, r));
            this._wOutM.multiplyMatrices(this._wCarM, this._wSteerM);
            this.wTireIm.setMatrixAt(wCount, this._wOutM);
            this.wBarrelIm.setMatrixAt(wCount, this._wOutM);
            this.wAlloyIm.setMatrixAt(wCount, this._wOutM);
            wCount++;
          }
        }
      }
      c.prevYaw = c.yaw;
    }
    this._nb = null;
    dt = step; this._tick = (this._tick || 0) + 1;
    for (const c of this.cars) if (c.lane >= 0 && c.node.visible) this._ride(c, dt, (c.node.position.x - fp.x) ** 2 + (c.node.position.z - fp.z) ** 2);
    this.fleetDraw?.step(fp, (this.shared?.uNight?.value || 0) > 0.22, this._now);
    if (this.farIm) {
      let n = 0;
      for (const c of this.cars) {
        if (c.lane < 0 || !c.far || !c.node.visible) continue;
        c.node.updateMatrix();
        this.farIm.setMatrixAt(n, c.node.matrix);
        this.farIm.setColorAt(n++, c.paint);
      }
      this.farIm.count = n;
      this.farIm.instanceMatrix.needsUpdate = true;
      if (this.farIm.instanceColor) this.farIm.instanceColor.needsUpdate = true;
    }
    if (this.wTireIm) {
      this.wTireIm.count = wCount;
      this.wBarrelIm.count = wCount;
      this.wAlloyIm.count = wCount;
      if (wCount > 0) {
        this.wTireIm.instanceMatrix.needsUpdate = true;
        this.wBarrelIm.instanceMatrix.needsUpdate = true;
        this.wAlloyIm.instanceMatrix.needsUpdate = true;
      }
    }

    // Update pedestrians (distance-culled visibility, shadows, and AnimationMixer!)
    for (const p of this.peds) {
      const path = p.path;
      if (path.length < 2) continue;
      let i = p.i;
      let a = path[i], b = path[i + 1];
      const L = Math.max(0.1, Math.hypot(b[0] - a[0], b[1] - a[1]));
      let t = p.t + (p.dir * p.speed * dt) / L;
      if (t > 1) {
        if (i + 1 < path.length - 1) { i++; t = 0; }
        else { p.dir = -1; t = 1; }
      } else if (t < 0) {
        if (i > 0) { i--; t = 1; }
        else { p.dir = 1; t = 0; }
      }
      if (p.pauseT > 0) {
        p.pauseT -= dt;
      } else {
        p.i = i; p.t = t;
      }
      a = path[p.i]; b = path[p.i + 1];
      const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const dx = ((b[0] - a[0]) / dl) * p.dir;
      const dz = ((b[1] - a[1]) / dl) * p.dir;
      const px = lerp(a[0], b[0], p.t) - dz * p.side + (p.dodgeX || 0);
      const pz = lerp(a[1], b[1], p.t) + dx * p.side + (p.dodgeZ || 0);
      if (p.dodgeT > 0) {
        p.dodgeT -= dt;
        const dec = Math.exp(-2.2 * dt);
        p.dodgeX *= dec;
        p.dodgeZ *= dec;
      }
      p.node.position.set(px, SIDEWALK_Y, pz);
      p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), 0.2);
      p.node.rotation.y = p.yaw;

      // Keep simple crosswalk awareness: slow slightly if player car approaches closely
      const d2 = (px - fp.x) ** 2 + (pz - fp.z) ** 2;
      const vis = d2 < 120 * 120;
      p.node.visible = vis;
      if (vis && d2 < 50 * 50 && p.mixer) p.mixer.update(dt);
      const cast = d2 < 24 * 24;
      if (p._cast !== cast) {
        p._cast = cast;
        for (const m of p.meshes) m.castShadow = cast;
      }
    }
    this._lampStep();
    this._recycle(fp);
  }

  // Lightweight vehicle/ped dynamic collisions (dual-circle capsule per AI car/bus + ped sidestep reaction)
  // m: what runs into them weighs, kg. The player's car does not come here, it has a body of its own (impact.js)
  resolveDynamic(x, z, r, vx = 0, vz = 0, isVehicle = false, y = 0, m = 1500) {
    let hit = false, nx = 0, nz = 0, impact = 0;
    const spd = Math.hypot(vx, vz);
    for (const c of this.cars) {
      if (c.lane < 0 || !c.node.visible || Math.abs(c.y - y) > 3.3) continue;
      const cx = c.node.position.x, cz = c.node.position.z;
      const maxD = c.len * 0.5 + c.width * 0.5 + r + 1.0;
      if ((x - cx) ** 2 + (z - cz) ** 2 > maxD * maxD) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const cr = c.width * 0.5;
      const halfSpan = Math.max(0.2, c.len * 0.5 - cr);
      for (const off of [-halfSpan, 0, halfSpan]) {
        const ax = cx + fx * off, az = cz + fz * off;
        const dx = x - ax, dz = z - az;
        const d2 = dx * dx + dz * dz;
        const minR = cr + r;
        if (d2 < minR * minR && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const unx = dx / d, unz = dz / d;
          const pen = minR - d;
          x += unx * pen;
          z += unz * pen;
          const cvx = fx * c.v, cvz = fz * c.v;
          const relVn = -((vx - cvx) * unx + (vz - cvz) * unz);
          if (relVn > impact) impact = relVn;
          nx = unx; nz = unz; hit = true;
          if (isVehicle && relVn > 0.6) { const b = this._body(c), J = (1.1 * relVn) / (1 / m + 1 / b.m); b.struck(-unx * J, -unz * J, ax + unx * cr, az + unz * cr, relVn); }
          else { if (!(c.touchT > this._now)) { c.wait = Math.max(c.wait, 0.8); c.v *= 0.2; } c.touchT = this._now + 6; }      // one pause per touch: renewed every frame it kept the car, and the one wedged behind it, standing for ever
        }
      }
    }
    const res = { hit, x, z, nx, nz, impact };
    return isVehicle ? this._people(res, x, z, r, spd) : res;
  }

  // only the people: for a car, which meets the others by its outline
  walkers(x, z, r, vx, vz) { return this._people({ hit: false, x, z, nx: 0, nz: 0, impact: 0 }, x, z, r, Math.hypot(vx, vz)); }

  _people(res, x, z, r, spd) {
    if (spd > 2.2) {
      for (const p of this.peds) {
        if (!p.node.visible) continue;
        const dx = p.node.position.x - x, dz = p.node.position.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 3.4 * 3.4 && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const sidePush = d < 1.3 ? 1.8 : 0.85;
          p.dodgeX = (p.dodgeX || 0) + (dx / d) * sidePush;
          p.dodgeZ = (p.dodgeZ || 0) + (dz / d) * sidePush;
          p.dodgeT = 1.6;
          p.pauseT = 0.9;
          if (d < r + 0.55) {
            res.impact = Math.max(res.impact, Math.min(8, spd * 0.45));
            res.hit = true;
          }
        }
      }
    }
    return res;
  }

  // Port of 48678f8 _recycle(): keep traffic & crowd dense in an active ring around the player
  _recycle(fp) {
    // the player was carried to another district: the streets there are full at once, not in a minute
    const jump = this._fp ? Math.hypot(fp.x - this._fp.x, fp.z - this._fp.z) : 0; this._fp = { x: fp.x, z: fp.z };
    if (jump > 60) { this._fresh = 20; for (const c of this.cars) if (c.retry = 0, c.lane >= 0 && Math.hypot(c.node.position.x - fp.x, c.node.position.z - fp.z) > CAR_SPAWN_MAX) c.lane = -1; } else if (this._fresh > 0) this._fresh--;
    for (let k = 0; k < 3; k++) {
      this._recycleI++;
      if (this.cars.length) {
        const c = this.cars[this._recycleI % this.cars.length];
        if (c.lane >= 0) {
          const d = Math.hypot(c.node.position.x - fp.x, c.node.position.z - fp.z);
          const away = (c.node.position.x - fp.x) * Math.sin(c.yaw) + (c.node.position.z - fp.z) * Math.cos(c.yaw) > 0;
          if (d > CAR_RECYCLE_FAR || (d > CAR_SPAWN_MAX + 15 && away)) c.lane = -1;
        }
      }
      if (this.peds.length && this.pedPaths.length) {
        const p = this.peds[this._recycleI % this.peds.length];
        const d = Math.hypot(p.node.position.x - fp.x, p.node.position.z - fp.z);
        if (d > PED_RECYCLE_FAR) {
          for (let t = 0; t < 16; t++) {
            const path = this.pedPaths[this.rng.int(0, this.pedPaths.length - 1)];
            if (path.length < 2) continue;
            const i = this.rng.int(0, path.length - 2);
            const dd = Math.hypot(path[i][0] - fp.x, path[i][1] - fp.z);
            if (dd > PED_SPAWN_MIN && dd < PED_SPAWN_MAX) {
              p.path = path;
              p.i = i;
              p.t = this.rng.next();
              break;
            }
          }
        }
      }
    }
  }
}

Object.assign(StreetLife.prototype, Chassis, Drivers);
