import { room, own, discard, trim } from './phoneMem.js';
import { kerbRun } from './kerb.js';
import { tick } from './fade.js';
import { lighter, shade } from './lod.js';
import { buildArcade } from './arcade.js';
import { AGROPROM_ID, buildAgroprom } from './agroprom.js';
import { buildSquare, isSquareLamp, lanternLamp } from './square.js';
import { buildRazzakova, onRazzakovaRoad } from './razzakova.js';
import { ALATOO, buildAlaToo, worldMat } from './alatoo.js';
import { SKYLINE, buildFoothills, buildSites } from './skyline.js';
import { buildMuseum } from './museum.js';
import { buildSights } from './sights.js';
import { buildCircus } from './circus.js';
import { buildVictory } from './victory.js';
import { ringZone } from './ringGround.js';
import { heroSkin, heroWash, heroRooms, heroSign } from './heroes.js';
import { whiteHouseYard, operaGroup, sinkBlock } from './whitehouse.js';
import { NightLamps } from './nightLamps.js';
import * as THREE from 'three';
import { treePits, rootFlare, rightSide } from './treePits.js';
import { wallBands, WallKits, acGeometry, paintedMaterial } from './facadeRelief.js';
import { hedgeField } from './hedge.js';
import { buildMountains } from './mountains.js';
import { uptownOwner } from './uptownOwner.js';
import { onErkindik } from './erkindik.js';
import { FX_CFG } from './config.js';
import { BARE } from './phone.js';
import { steadyLamps } from './cheapPixel.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { draco } from './draco.js';
import {
  TYPE_ID, BAY, WIN_SIZE, REVEAL_DEPTH, MARGIN, SIDEWALK_Y, ARYK_DEPTH,
  MANAS_POS, HARDCODED_LANDMARK_IDS, makeRng, hash2, pointInPolygon,
} from './config.js';
import { MeshBuf } from './meshBuf.js';
import {
  createGroundMaterial, createAsphaltMaterial, matte, createFacadeMaterial, createRoofMaterial,
  createCurbMaterial, createMarkingMaterial, createArykMaterial, createWaterMaterial,
  createFoliageMaterial, createLeafDepthMaterial, createBarkMaterial, createBalconyMaterial,
  createLedScreenMaterial, createRoadIronMaterial, createKyrgyzFlagMaterial,
} from './shaders.js';
import { randomPaint, getCarShadowParts, byShare } from './cars.js';
import { seat } from './chassis.js';
import { lampPole } from './overhead.js';
import { InstanceLodSet, makeImpostor, makeCarProxy } from './instanceLod.js';
import { Field, fieldEye } from './field.js';
import { buildTypicalHouses } from './typicalHouses.js';
import { loadPbrPack } from './pbr.js';
import { shopInterior, windowRooms, windowGlass, weathered } from './shopGlass.js';
import { loadMs } from './weather.js';
import { buildSovietHouses } from './sovietHouses.js';
import { hidesDoor } from './shopFronts.js';

const HEROES = !BARE && !/[?&]heroskin=0/.test(globalThis.location?.search || '');   // src/heroes.js
const LITE_GLASS = BARE || /[?&]rooms=0/.test(globalThis.location?.search || '');

// Boxes [[size], [centre], [r, g, b]] merged into one vertex-coloured geometry (far-LOD proxies).
function colouredBoxes(boxes) {
  const pos = [], nor = [], col = [];
  for (const [sz, c, rgb] of boxes) {
    const g = new THREE.BoxGeometry(sz[0], sz[1], sz[2]).toNonIndexed();
    g.translate(c[0], c[1], c[2]);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(rgb[0], rgb[1], rgb[2]);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

// The ground reads fifteen pictures besides two shadow maps, and a card gives sixteen: the gravel, grey as it is, moves into the alpha of the leaves
function gravelInLeaves(gravel, leaves) {
  const N = Math.min(1024, leaves.image?.width || 1024), read = (t) => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t.image, 0, 0, N, N); return g.getImageData(0, 0, N, N).data; };
  try {
    const L = read(leaves), G = read(gravel), lin = new Float32Array(256).map((_, i) => ((i / 255 + 0.055) / 1.055) ** 2.4), sum = [0, 0, 0], n = N * N; let top = 0.05;
    for (let i = 0; i < n; i++) { const o = i * 4, y = lin[G[o]] * 0.3 + lin[G[o + 1]] * 0.6 + lin[G[o + 2]] * 0.1; for (let k = 0; k < 3; k++) sum[k] += lin[G[o + k]]; if (y > top) top = y; }
    const mean = sum[0] * 0.3 + sum[1] * 0.6 + sum[2] * 0.1;
    for (let i = 0; i < n; i++) { const o = i * 4; L[o + 3] = 255 * Math.sqrt((lin[G[o]] * 0.3 + lin[G[o + 1]] * 0.6 + lin[G[o + 2]] * 0.1) / top); }
    const t = new THREE.DataTexture(new Uint8Array(L.buffer), N, N); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = leaves.anisotropy; t.needsUpdate = true;
    leaves.dispose(); gravel.dispose();
    return { leavesAlbedo: t, gravelTint: new THREE.Vector3(...sum.map((v) => (v / mean) * top)) };
  } catch (e) { console.warn('gravel', e); return { leavesAlbedo: leaves, gravelTint: new THREE.Vector3(0.3, 0.28, 0.25) }; }
}
function loadTex(loader, url, { srgb = true, flipY = true, repeat = false, maxAniso = 16 } = {}) {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.flipY = flipY;
        tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        tex.anisotropy = maxAniso;
        resolve(tex);
      },
      undefined,
      () => resolve(null),
    );
  });
}

function boostTexAniso(root, maxAniso) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
        const t = m[k];
        if (t && t.isTexture) {
          t.anisotropy = maxAniso;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.needsUpdate = true;
        }
      }
    }
  });
}

function windowSlots(L, fh, plinth, tid, shops, H) {
  const out = [];
  const usable = L - 2.0 * MARGIN;
  if (usable <= 1.2) return out;
  const levels = Math.max(1, Math.floor((H - plinth) / fh + 0.05));
  const n = Math.max(1, Math.floor(usable / BAY[tid] + 0.5));
  const bw = usable / n;
  for (let i = 0; i < n; i++) {
    for (let f = 0; f < levels; f++) {
      if (shops && f === 0) continue;
      out.push([MARGIN + (i + 0.5) * bw, f, plinth + f * fh, bw, i]);
    }
  }
  return out;
}

function mergeSimpleBoxes(parts) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;
  const tmpBox = new THREE.BoxGeometry(1, 1, 1);
  for (const [size, pos] of parts) {
    const g = tmpBox.clone();
    g.scale(size[0], size[1], size[2]);
    g.translate(pos[0], pos[1], pos[2]);
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const u = g.attributes.uv.array;
    const idx = g.index.array;
    for (let i = 0; i < p.length; i++) positions.push(p[i]);
    for (let i = 0; i < n.length; i++) normals.push(n[i]);
    for (let i = 0; i < u.length; i++) uvs.push(u[i]);
    for (let i = 0; i < idx.length; i++) indices.push(idx[i] + offset);
    offset += p.length / 3;
    g.dispose();
  }
  tmpBox.dispose();
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

function mergeGeos(list) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;
  for (const g of list) {
    const gg = g.index ? g : g.clone();
    const p = gg.attributes.position.array;
    const n = gg.attributes.normal.array;
    const u = gg.attributes.uv ? gg.attributes.uv.array : null;
    for (let i = 0; i < p.length; i++) positions.push(p[i]);
    for (let i = 0; i < n.length; i++) normals.push(n[i]);
    if (u) {
      for (let i = 0; i < u.length; i++) uvs.push(u[i]);
    } else {
      for (let i = 0; i < (p.length / 3) * 2; i++) uvs.push(0);
    }
    if (gg.index) {
      const idx = gg.index.array;
      for (let i = 0; i < idx.length; i++) indices.push(idx[i] + offset);
    } else {
      for (let i = 0; i < p.length / 3; i++) indices.push(i + offset);
    }
    offset += p.length / 3;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

const NEW_TREES = FX_CFG.trees && FX_CFG.yard;
const TREE_MID = 140;        // m: leaf-card trees inside, impostors outside (a card is smaller than a pixel there)
const LANDMARK_R = 1300;     // m
const CAM_SHOT = new URLSearchParams(globalThis.location?.search).has('cam');
const PHONE = new URLSearchParams(globalThis.location?.search).get('lite') === '1' && !CAM_SHOT && new URLSearchParams(globalThis.location?.search).get('early') !== '0';   // ?early=0: everything before the start button, as before
const START_R = 450;         // m: models without a light far version: the near ones are there before the start button, the others come one by one right after

const LITE_TREES = new URLSearchParams(location.search).get('lite') === '1';
const RELIEF = new URLSearchParams(location.search).get('relief') !== '0';   // cornices, sills, pipes: facadeRelief.js

export class CityBuilder {
  constructor(scene, physics, sharedUniforms, carLib, maxAniso = 16, renderer = null) {
    this.scene = scene;
    this.renderer = renderer;   // for one-off impostor bakes
    this.pendingLandmarks = []; this.landHere = [];
    this.lodSets = [];          // InstanceLodSet[], re-bucketed around the camera
    this.physics = physics;
    this.shared = sharedUniforms;
    this.carLib = carLib;
    this.maxAniso = maxAniso;
    this.root = new THREE.Group();
    this.root.name = 'ChuyBlock';
    scene.add(this.root);

    this.rng = makeRng(20261223);
    this.mats = {};
    this.lampSpots = [];      // positions + color for clustered night lights
    this.lampPool = [];       // reusable PointLights following player at night
    this.signMat = null;
    this.squareGlobeMat = null;
    this.landmarkRects = [];  // bboxes of hand-built replaced landmarks
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(draco());
    this.texLoader = new THREE.TextureLoader();
    this.roofDishXf = [];
    this.roofMastXf = [];
    this.stats = { buildings: 0, trees: 0, parked: 0, landmarks: 0, landmarksList: [] };
  }

  async build(data, onProgress = () => {}) {
    this.data = data;
    const b = data.block;
    this.blockRect = [b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0];

    onProgress(0.18, 'Загружаем PBR-текстуры и карты…');
    await this._makeMaterials();

    onProgress(0.32, 'Строим дороги, тротуары и арыки…');
    this._buildGround();
    this.physics.loadGround(data);

    onProgress(0.42, 'Загружаем ориентиры и кинотеатр «Ала-Тоо»…');
    const lmList = await this._fetchLandmarks();
    const lmById = new Map();
    // ?city=0: without the photo-modelled city buildings (landmark.json "group": "city") and typical houses
    const noCity = new URLSearchParams(window.location.search).get('city') === '0';
    for (const lm of lmList) if (!(noCity && lm.group === 'city')) lmById.set(Number(lm.osm_id), lm);
    // «Агропром» closes the square from the south; the older model of it stood on the ministry of culture (Pushkina 78)
    if (new URLSearchParams(window.location.search).get('agroprom') !== '0') {
      for (const [id, lm] of [...lmById]) if (lm.name === 'agroprom_ala_too') lmById.delete(id);
      lmById.set(AGROPROM_ID, { name: 'agroprom' });
    }

    this.replacedCtx = lmById;
    const plainBuildings = [];
    this.replacedIds = new Set();
    // "hide_osm": other OSM footprints a landmark covers (duplicate outlines, building parts)
    const hidden = new Set();
    for (const lm of lmById.values()) for (const h of lm.hide_osm || []) if (!lmById.has(Number(h))) hidden.add(Number(h));
    for (const hb of [...data.buildings, ...(data.ctx_buildings || [])]) {
      // the model stands there; low parts (terraces, podiums < 6 m) stay walkable
      if (hidden.has(Number(hb.id)) && Number(hb.top) - Number(hb.base) >= 6) this.physics.addBuildingPoly(hb.outer, Number(hb.base), Number(hb.top));
    }
    for (const bb of data.buildings) {
      const id = Number(bb.id);
      if (HARDCODED_LANDMARK_IDS.has(id) || lmById.has(id) || hidden.has(id)) {
        this.replacedIds.add(id);
        // Record footprint bbox so we skip auto signs/doors/drainpipes near replaced buildings
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of bb.outer) {
          minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
          minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
        }
        this.landmarkRects.push({ minX: minX - 8.5, maxX: maxX + 8.5, minZ: minZ - 8.5, maxZ: maxZ + 8.5 });
      } else {
        plainBuildings.push(bb);
      }
    }

    onProgress(0.52, 'Строим фасады с интерьерами…');
    // typical Soviet houses: the ready image-to-3D meshes are not good enough (founder), off unless ?typical=ai; procedural ones replace them
    let typicalIds = new Set();
    const typicalMode = new URLSearchParams(window.location.search).get('typical');   // ai: old meshes, 0: none, else procedural
    if (!noCity && typicalMode !== '0') {
      const tHolder = new THREE.Group();
      tHolder.name = 'TypicalHouses';
      this.root.add(tHolder);
      const chuyPts = (data.street_pts || []).filter((p) => p[2] === 'Чуй проспект');
      const onChuy = (b) => b.outer.some((q) => chuyPts.some((p) => Math.abs(p[0] - q[0]) < 40 && Math.abs(p[1] - q[1]) < 40));
      typicalIds = await (typicalMode === 'ai' ? buildTypicalHouses : buildSovietHouses)(this, [
        { buildings: plainBuildings, ctx: false, skip: (b) => b.shops || onChuy(b) },
        { buildings: data.ctx_buildings || [], ctx: true, skip: (b) => lmById.has(Number(b.id)) || hidden.has(Number(b.id)) },
      ], tHolder);
    }
    this.typicalIds = typicalIds;
    const keep = (b) => !(data.uptown && uptownOwner(b)) && !typicalIds.has(Number(b.id)) && !lmById.has(Number(b.id)) && !hidden.has(Number(b.id));   // ctx footprints can carry a landmark too
    // houses of the centre that the generators of the upper city draw later (uptown.js); their walls are solid at once
    this.town = new Set(data.uptown ? [...plainBuildings, ...(data.ctx_buildings || [])].filter((b) => b.town && uptownOwner(b) && !typicalIds.has(Number(b.id)) && !lmById.has(Number(b.id)) && !hidden.has(Number(b.id))) : []);
    for (const b of this.town) this.physics.addBuildingPoly(b.outer, Number(b.base), Number(b.top));
    this._buildBuildings(plainBuildings.filter(keep), 220.0, false);
    this._buildBuildings((data.ctx_buildings || []).filter(keep), 600.0, true);
    this.stats.buildings = plainBuildings.length + (data.ctx_buildings || []).length;

    await this._buildLandmarks(lmById);

    onProgress(0.66, 'Сажаем карагачи, тополя и ели…');
    await this._buildTrees();

    onProgress(0.75, 'Расставляем фонари, остановки и вывески…');
    this._buildRoadHardware();
    this._buildBarriers();
    this._buildFacadeDetails();
    await this._buildStreetFurniture();
    this._buildFences();

    onProgress(0.84, 'Ставим припаркованные машины и горы Ала-Тоо…');
    this._buildParkedCars();
    buildSquare(this);
    await buildRazzakova(this);
    await this._buildMountains();

    // Create clustered dynamic PointLight pool (10 warm/cool street lights following player at night)
    for (let i = 0; i < 10; i++) {
      const pl = new THREE.PointLight(0xffb45c, 0, 42, 1.1);
      pl.visible = steadyLamps.on;
      this.scene.add(pl);
      this.lampPool.push(pl);
    }
  }

  async _fetchLandmarks() {
    try {
      const res = await fetch('/api/landmarks');
      if (res.ok) return await res.json();
    } catch { /* ignore */ }
    return [];
  }

  _wallNear(x, z, r) {
    for (const b of this.data.buildings) {
      const o = b.outer;
      for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
        const ax = o[j][0], az = o[j][1], dx = o[i][0] - ax, dz = o[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  _nearLandmark(x, z) {
    for (const r of this.landmarkRects) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return true;
    }
    return false;
  }

  async _makeMaterials() {
    const L = this.texLoader;
    const A = this.maxAniso;
    const [
      splat, aux, lane,
      paveAlbedo, paveNormal, paveArm,
      asphOldAlbedo,
      dirtAlbedo, gravelAlbedo, leavesAlbedo,
      asphAlbedo, asphNormal, asphRough,
      asph2Albedo, asph2Normal,
      concTex, elmLeaves, barkDiff, shopSigns,
      plazaAlbedo, plazaNormal, pbr,
    ] = await Promise.all([
      loadTex(L, '/assets/chuy/ground_splat.png', { srgb: false, flipY: false, repeat: false, maxAniso: A }),
      loadTex(L, '/assets/chuy/ground_aux.png', { srgb: false, flipY: false, repeat: false, maxAniso: A }),
      loadTex(L, '/assets/chuy/road_lane.png', { srgb: false, flipY: false, repeat: false, maxAniso: A }),
      loadTex(L, '/web-assets/textures/paving/bishkek_brick_color.webp', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/web-assets/textures/paving/bishkek_brick_normal.webp', { srgb: false, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/concrete_pavers_arm.jpg', { srgb: false, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/asphalt_02_diff.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Ground109_Color.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Gravel043_Color.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/ScatteredLeaves009_Color.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Asphalt031_Color.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Asphalt031_NormalGL.jpg', { srgb: false, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Asphalt031_Roughness.jpg', { srgb: false, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Asphalt025C_Color.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Asphalt025C_NormalGL.jpg', { srgb: false, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/assets/chuy/tex/acg/Concrete034_Color.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, NEW_TREES ? '/web-assets/trees/v2/tree_leaf_atlas.webp' : FX_CFG.yard ? '/web-assets/trees/tree_leaf_atlas_fine.webp' : '/web-assets/trees/tree_leaf_atlas.webp', { srgb: true, flipY: false, repeat: false, maxAniso: A }),
      loadTex(L, '/assets/blender/game_elm_tree_jacaranda_tree_trunk_diff_1k.jpg', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/web-assets/uptown/centre_signs.webp', { srgb: true, flipY: false, repeat: false, maxAniso: A }),
      loadTex(L, '/web-assets/textures/paving/plaza_slab_color.webp', { srgb: true, flipY: true, repeat: true, maxAniso: A }),
      loadTex(L, '/web-assets/textures/paving/plaza_slab_normal.webp', { srgb: false, flipY: true, repeat: true, maxAniso: A }),
      loadPbrPack(A),
      loadMs(Math.min(A, 4)),
    ]);

    if (lane) lane.format = THREE.RedFormat;   // a distance to the lane, the same in all channels: a quarter of the memory (shaders.js reads .r)
    const texPack = {
      splat, aux, lane, paveAlbedo, paveNormal, paveArm,
      asphOldAlbedo, dirtAlbedo, ...gravelInLeaves(gravelAlbedo, leavesAlbedo),
      asphAlbedo, asphNormal, asphRough, asph2Albedo, asph2Normal,
      plazaAlbedo, plazaNormal, grassPbr: pbr?.grass, asphPbr: pbr?.asphalt,
    };
    this.groundTex = texPack;   // uptown.js reuses the shared ground textures
    this.texPack = { concTex, elmLeaves, barkDiff, shopSigns };

    if (FX_CFG.yard && !LITE_GLASS && new URLSearchParams(window.location.search).get('ring') !== '0') texPack.ring = this.ring = ringZone(this.data, this.blockRect);   // ?ring=0: a bald field round the strip
    this.mats.ground = createGroundMaterial(texPack, this.blockRect, this.shared, false);
    this.mats.groundCtx = createGroundMaterial(texPack, this.blockRect, this.shared, true);
    this.mats.road = createAsphaltMaterial(texPack, this.blockRect, this.shared);
    this.mats.facade = createFacadeMaterial(this.shared, pbr?.facade);
    this.mats.roof = createRoofMaterial(this.shared);
    this.mats.curb = createCurbMaterial(concTex, this.shared, pbr?.curb);
    this.mats.kerb = createCurbMaterial(concTex, this.shared, pbr?.curb, true);
    this.mats.marking = createMarkingMaterial(this.shared, [0.80, 0.80, 0.76]);
    this.mats.markingYellow = createMarkingMaterial(this.shared, [0.78, 0.56, 0.14]);
    this.mats.aryk = createArykMaterial(this.shared);
    this.mats.water = createWaterMaterial(this.shared);
    this.mats.balcony = createBalconyMaterial(this.shared);
    this.mats.leaf = createFoliageMaterial(elmLeaves, this.shared);
    if (FX_CFG.yard) this.mats.leafDepth = createLeafDepthMaterial(elmLeaves, this.shared);
    if (barkDiff) barkDiff.repeat.set(2, 3);
    this.mats.bark = createBarkMaterial(barkDiff, this.shared);
    this.mats.concrete = new THREE.MeshStandardMaterial({ color: 0x8c8a85, roughness: 0.9 });
    this.mats.clutter = new THREE.MeshStandardMaterial({ color: 0x7a7873, roughness: 0.85 });
    this.mats.iron = new THREE.MeshStandardMaterial({ color: 0x1a1c1a, metalness: 0.6, roughness: 0.5 });
    this.mats.hedge = new THREE.MeshStandardMaterial({ color: 0x293d17, roughness: 0.95 });
  }

  _addMeshBuf(mb, mat, name, parent = null, shadow = true) {
    if (mb.isEmpty()) return null;
    const mesh = new THREE.Mesh(mb.toGeometry(), mat);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    (parent || this.root).add(mesh);
    return mesh;
  }

  // ------------------------------------------------------------------ ground
  _buildGround() {
    const d = this.data;
    const top = new MeshBuf();
    for (const m of d.block_mesh) top.flatPoly(m.v, m.i, SIDEWALK_Y);
    this._addMeshBuf(top, this.mats.ground, 'BlockSurface', null, false);

    const kerb = new MeshBuf();
    for (const rg of d.block_rings) {
      kerbRun(kerb, rg.outer.flat(), 1, true);
      for (const h of rg.holes || []) kerbRun(kerb, h.flat(), 1, true);
    }
    this._addMeshBuf(kerb, this.mats.kerb, 'Kerbs', null, false);

    const road = new MeshBuf();
    for (const m of d.road_mesh) road.flatPoly(m.v, m.i, 0.0);
    this._addMeshBuf(road, this.mats.road, 'Roads', null, false);

    const paint = new MeshBuf();
    const paintY = new MeshBuf();
    for (const mk of d.marks || []) {
      const q = mk.q;
      const y = 0.025;
      const target = mk.k === 'zebra_y' ? paintY : paint;
      target.quad(
        [q[0], y, q[1]], [q[2], y, q[3]], [q[4], y, q[5]], [q[6], y, q[7]],
        [0, 1, 0], [1, 0, 0],
        [0, 0], [1, 0], [1, 1], [0, 1],
      );
    }
    this._addMeshBuf(paint, this.mats.marking, 'RoadPaint', null, false);
    this._addMeshBuf(paintY, this.mats.markingYellow, 'RoadPaintYellow', null, false);

    const bed = new MeshBuf();
    for (const m of d.aryk_mesh || []) bed.flatPoly(m.v, m.i, ARYK_DEPTH);
    this._addMeshBuf(bed, this.mats.aryk, 'ArykBed', null, false);
    const aw = new MeshBuf();
    for (const rg of d.aryk_rings || []) {
      aw.ringWalls(rg.outer, ARYK_DEPTH, 0.0, true, [0, 0], [1, 1, 1, 1], [0, 0, 0, 0], 0, false, false);
    }
    this._addMeshBuf(aw, this.mats.curb, 'ArykWalls', null, false);

    const wsurf = new MeshBuf();
    for (const m of d.water_mesh || []) wsurf.flatPoly(m.v, m.i, -0.22);
    this._addMeshBuf(wsurf, this.mats.water, 'Water', null, false);
    const ww = new MeshBuf();
    for (const rg of d.water_rings || []) {
      ww.ringWalls(rg.outer, -0.6, 0.0, true, [0, 0], [1, 1, 1, 1], [0, 0, 0, 0], 0, false, false);
    }
    this._addMeshBuf(ww, this.mats.concrete, 'WaterRims', null, false);

    const croad = new MeshBuf();
    for (const m of d.ctx_road_mesh || []) croad.flatPoly(m.v, m.i, -0.012);
    this._addMeshBuf(croad, this.mats.road, 'ContextRoads', null, false);

    const plane = new THREE.PlaneGeometry(9000, 9000, 4, 4);
    plane.rotateX(-Math.PI * 0.5);
    const pm = new THREE.Mesh(plane, this.mats.groundCtx);
    pm.position.set(this.blockRect[0] + this.blockRect[2] * 0.5, -0.03, this.blockRect[1] + this.blockRect[3] * 0.5);
    pm.material.polygonOffset = true; pm.material.polygonOffsetFactor = 2; pm.material.polygonOffsetUnits = 60;   // level with the wheels, yet never in front of a road
    pm.receiveShadow = true;
    pm.name = 'ContextGround';
    pm.renderOrder = 4;   // under everything: drawn after it, or most of the screen is shaded twice
    this.root.add(pm);
  }

  // --------------------------------------------------------------- buildings
  _buildBuildings(list, cell, context) {
    const cells = new Map();
    for (const b of list) {
      if (!b.outer || b.outer.length === 0) continue;
      const p0 = b.outer[0];
      const key = `${Math.floor(p0[0] / cell)},${Math.floor(p0[1] / cell)}`;
      let arr = cells.get(key);
      if (!arr) { arr = []; cells.set(key, arr); }
      arr.push(b);
    }
    const holder = new THREE.Group();
    holder.name = context ? 'ContextBuildings' : 'Buildings';
    this.root.add(holder);

    const balXf = [];
    const balSeed = [];
    const acXf = [];
    const clutterXf = [];
    const kits = context ? null : new WallKits();

    const mixPalette = [
      [0.72, 0.64, 0.50], [0.70, 0.58, 0.44], [0.66, 0.60, 0.56],
      [0.58, 0.58, 0.56], [0.74, 0.68, 0.58], [0.68, 0.52, 0.46],
    ];
    if (ALATOO) mixPalette.splice(0, 6, [0.86, 0.82, 0.74], [0.84, 0.77, 0.66], [0.80, 0.78, 0.74], [0.76, 0.76, 0.75], [0.90, 0.87, 0.81], [0.78, 0.68, 0.60]);   // as seen from above the square: a pale city

    for (const [key, blds] of cells.entries()) {
      const walls = new MeshBuf(true);
      const inner = new MeshBuf(false);
      const roofs = new MeshBuf(true);
      for (const b of blds) {
        const typ = String(b.type);
        const tid = TYPE_ID[typ] ?? 1;
        const base = Number(b.base);
        const top = Number(b.top);
        const fh = Number(b.floor_h);
        const plinth = Number(b.plinth);
        const shops = Boolean(b.shops);
        const seed = Number(b.seed);
        const H = top - base;
        const hb = hash2(seed * 13.0, 5.0);
        let r = b.col[0], g = b.col[1], bl = b.col[2];
        const classicVal = Number(b.classic || 0);
        if (context && classicVal === 0) {
          const mc = mixPalette[Math.floor(hb * 5.99)];
          r = r + (mc[0] - r) * 0.85;
          g = g + (mc[1] - g) * 0.85;
          bl = bl + (mc[2] - bl) * 0.85;
        }
        const f = 0.92 + 0.08 * hb;
        const col = [r * f, g * f, bl * f, H / 100.0];
        const cu = [fh, plinth, tid, classicVal >= 2 ? classicVal : (shops ? 1.0 : 0.0)];
        const flatRoof = String(b.roof) === 'flat';
        const parapet = flatRoof ? (['admin', 'glass', 'modern', 'panel'].includes(typ) ? 0.9 : 0.5) : 0.0;

        this.physics.addBuildingPoly(b.outer, base, top);
        const rings = [b.outer, ...(b.holes || [])];
        for (const ring of rings) {
          if (context || tid === 5 || classicVal >= 4) {
            walls.ringWalls(ring, base, top, false, [0, seed], col, cu, base);
          } else {
            this._wallsWithOpenings(walls, ring, base, top, fh, plinth, tid, shops, seed, col, cu);
            if (RELIEF) wallBands(walls, ring, base, top, fh, plinth, tid, shops, seed, col, cu);
          }
          if (parapet > 0) {
            inner.ringWalls(ring, top - parapet, top, true, [0, 0], [1, 1, 1, 1], [0, 0, 0, 0]);
          }
          if (!context) {
            this._decorateWalls(ring, b, tid, base, top, fh, plinth, shops, seed, balXf, balSeed, acXf);
            // the same draw as in _decorateWalls: no sill where a balcony hangs
            if (RELIEF && kits && tid !== 5 && classicVal < 2) kits.add(ring, base, top, fh, plinth, tid, shops, seed, [r * f, g * f, bl * f], (k, i, fl, L) => (tid === 2 || tid === 3) && L >= 6 && fl >= 1 && hash2(i + seed * 31.0, k) < 0.42);
          }
        }
        if (b.roof_v && b.roof_i) {
          roofs.flatPoly(b.roof_v, b.roof_i, top - parapet, true, [b.roof_col[0], b.roof_col[1], b.roof_col[2], flatRoof ? 0 : 1]);
        }
        if (!context && flatRoof) this._roofClutter(b, top - parapet, clutterXf);
      }
      this._addMeshBuf(walls, this.mats.facade, `Walls_${key}`, holder, !context);
      const im = this._addMeshBuf(inner, this.mats.concrete, `Inner_${key}`, holder, false);
      if (context && im) { im.geometry.computeBoundingSphere(); (this.inner ??= []).push(im); }   // parapet backs: under a pixel far away
      this._addMeshBuf(roofs, this.mats.roof, `Roofs_${key}`, holder, false);
    }

    if (!context) {
      this._spawnBalconies(holder, balXf, balSeed);
      if (RELIEF) kits.build(holder, this.lodSets);
      const acGeo = RELIEF ? acGeometry() : new THREE.BoxGeometry(0.80, 0.56, 0.30);
      const acMat = RELIEF ? paintedMaterial({ roughness: 0.55 }) : new THREE.MeshStandardMaterial({ color: 0xdbdbd4, roughness: 0.55 });
      this.lodSets.push(new InstanceLodSet(holder, 'ACUnits', acXf, [{ parts: [{ geometry: acGeo, material: acMat }], maxDist: 170 }], { cell: 220 }));
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      this._spawnInstanced(holder, 'RoofClutter', boxGeo, this.mats.clutter, clutterXf, false);
      const dish = this._dishGeo();
      this._spawnInstanced(holder, 'RoofDishes', dish, new THREE.MeshStandardMaterial({ color: 0xd6d6d1, roughness: 0.5, metalness: 0.2 }), this.roofDishXf, false);
      const mast = this._mastGeo();
      this._spawnInstanced(holder, 'RoofMasts', mast, new THREE.MeshStandardMaterial({ color: 0x4d4a47, roughness: 0.7, metalness: 0.6 }), this.roofMastXf, false);
    }
  }

  _wallsWithOpenings(mb, ring, base, top, fh, plinth, tid, shops, seed, col, cu) {
    const H = top - base;
    const ws = WIN_SIZE[tid];
    const sill = (1.0 - ws[1]) * 0.55;
    const depth = REVEAL_DEPTH[tid];
    const levels = Math.max(1, Math.floor((H - plinth) / fh + 0.05));
    const snap = (v) => Math.round(v * 10000);

    for (let k = 0; k < ring.length; k++) {
      const p0 = ring[k];
      const p1 = ring[(k + 1) % ring.length];
      const ax = p0[0], az = p0[1];
      const dx = p1[0] - ax, dz = p1[1] - az;
      const L = Math.hypot(dx, dz);
      if (L < 0.05) continue;
      const t = [dx / L, 0, dz / L];
      const n = [dz / L, 0, -dx / L];
      const uv2 = [L, seed];
      const usable = L - 2.0 * MARGIN;
      if (usable <= 1.2) {
        mb.quad(
          [ax, base, az], [ax + t[0] * L, base, az + t[2] * L],
          [ax + t[0] * L, base + H, az + t[2] * L], [ax, base + H, az],
          n, t, [0, 0], [L, 0], [L, H], [0, H], uv2, col, cu,
        );
        continue;
      }
      const nb = Math.max(1, Math.floor(usable / BAY[tid] + 0.5));
      const bw = usable / nb;
      const xs = [0.0];
      const winX = new Set();
      for (let i = 0; i < nb; i++) {
        const cxu = MARGIN + (i + 0.5) * bw;
        const x0 = cxu - ws[0] * bw * 0.5;
        const x1 = cxu + ws[0] * bw * 0.5;
        xs.push(x0, x1);
        winX.add(snap(x0));
      }
      xs.push(L);
      const ys = [0.0];
      const winY = new Set();
      for (let f = 0; f < levels; f++) {
        if (shops && f === 0) continue;
        const y0 = plinth + f * fh + sill * fh;
        const y1 = y0 + ws[1] * fh;
        if (y1 > H - 0.2) continue;
        ys.push(y0, y1);
        winY.add(snap(y0));
      }
      ys.push(H);
      for (let yi = 0; yi < ys.length - 1; yi++) {
        const ya = ys[yi], yb = ys[yi + 1];
        if (yb - ya < 0.0005) continue;
        const rowWin = winY.has(snap(ya));
        for (let xi = 0; xi < xs.length - 1; xi++) {
          const xa = xs[xi], xb = xs[xi + 1];
          if (xb - xa < 0.0005) continue;
          const pa = [ax + t[0] * xa, base + ya, az + t[2] * xa];
          const pb = [ax + t[0] * xb, base + ya, az + t[2] * xb];
          const pc = [ax + t[0] * xb, base + yb, az + t[2] * xb];
          const pd = [ax + t[0] * xa, base + yb, az + t[2] * xa];
          if (rowWin && winX.has(snap(xa))) {
            const bkx = -n[0] * depth, bkz = -n[2] * depth;
            const paa = [pa[0] + bkx, pa[1], pa[2] + bkz];
            const pba = [pb[0] + bkx, pb[1], pb[2] + bkz];
            const pca = [pc[0] + bkx, pc[1], pc[2] + bkz];
            const pda = [pd[0] + bkx, pd[1], pd[2] + bkz];
            mb.quad(paa, pba, pca, pda, n, t, [xa, ya], [xb, ya], [xb, yb], [xa, yb], uv2, col, cu);
            let pu = [xa - 0.08, ya + 0.1];
            mb.quad(pa, paa, pda, pd, t, [-n[0], 0, -n[2]], pu, pu, pu, pu, uv2, col, cu);
            pu = [xb + 0.08, ya + 0.1];
            mb.quad(pba, pb, pc, pca, [-t[0], 0, -t[2]], n, pu, pu, pu, pu, uv2, col, cu);
            pu = [(xa + xb) * 0.5, yb + 0.06];
            mb.quad(pd, pda, pca, pc, [0, -1, 0], t, pu, pu, pu, pu, uv2, col, cu);
            pu = [(xa + xb) * 0.5, ya - 0.05];
            mb.quad(paa, pa, pb, pba, [0, 1, 0], t, pu, pu, pu, pu, uv2, col, cu);
          } else {
            mb.quad(pa, pb, pc, pd, n, t, [xa, ya], [xb, ya], [xb, yb], [xa, yb], uv2, col, cu);
          }
        }
      }
    }
  }

  _decorateWalls(ring, b, tid, base, top, fh, plinth, shops, seed, balXf, balSeed, acXf) {
    const tmpM = new THREE.Matrix4();
    const xV = new THREE.Vector3(), yV = new THREE.Vector3(0, 1, 0), zV = new THREE.Vector3();
    for (let k = 0; k < ring.length; k++) {
      const p0 = ring[k];
      const p1 = ring[(k + 1) % ring.length];
      const ex = p1[0] - p0[0], ez = p1[1] - p0[1];
      const L = Math.hypot(ex, ez);
      if (L < 3.0) continue;
      const tx = ex / L, tz = ez / L;
      const nx = ez / L, nz = -ex / L;
      const slots = windowSlots(L, fh, plinth, tid, shops, top - base);
      const balOk = (tid === 2 || tid === 3) && L >= 6.0;
      for (const [u, f, v0, bw, bi] of slots) {
        const h = hash2(bi + seed * 31.0, k);
        const wx = p0[0] + tx * u, wz = p0[1] + tz * u;
        if (balOk && f >= 1 && h < 0.42) {
          const w = Math.min(bw * 0.86, 3.0);
          xV.set(-tx * w, 0, -tz * w);
          yV.set(0, fh * 0.93, 0);
          zV.set(nx * 1.05, 0, nz * 1.05);
          tmpM.makeBasis(xV, yV, zV).setPosition(wx, base + v0 + fh * 0.02, wz);
          balXf.push(tmpM.clone());
          balSeed.push(hash2(bi * 3.1 + f, seed * 17.0));
          continue;
        }
        const h2 = hash2(bi * 7.7 + f * 3.3, seed * 51.0 + k);
        if (h2 < (tid !== 5 ? 0.28 : 0.0) && f >= 0) {
          const side = h2 < 0.14 ? 0.32 : -0.32;
          xV.set(-tx, 0, -tz);
          yV.set(0, 1, 0);
          zV.set(nx, 0, nz);
          tmpM.makeBasis(xV, yV, zV).setPosition(wx + tx * bw * side + nx * 0.22, base + v0 + fh * 0.12, wz + tz * bw * side + nz * 0.22);
          acXf.push(tmpM.clone());
        }
      }
    }
  }

  _roofClutter(b, y, out) {
    const poly = b.outer;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of poly) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
    }
    const area = (maxX - minX) * (maxZ - minZ);
    const n = Math.max(1, Math.min(14, Math.floor(area / 140)));
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let placed = 0, tries = 0;
    while (placed < n && tries < n * 8) {
      tries++;
      const x = this.rng.range(minX, maxX);
      const z = this.rng.range(minZ, maxZ);
      if (!pointInPolygon(x, z, poly)) continue;
      const kind = this.rng.next();
      if (kind < 0.18) sc.set(this.rng.range(2.5, 4.0), this.rng.range(2.2, 3.0), this.rng.range(2.5, 4.0));
      else if (kind < 0.6) sc.set(this.rng.range(0.6, 1.2), this.rng.range(0.5, 1.2), this.rng.range(0.6, 1.2));
      else sc.set(this.rng.range(0.8, 1.0), 0.6, this.rng.range(0.4, 0.5));
      q.setFromAxisAngle(up, this.rng.range(0, Math.PI * 2));
      pos.set(x, y + sc.y * 0.5, z);
      out.push(new THREE.Matrix4().compose(pos, q, sc));
      placed++;
    }
    const typ = String(b.type || '');
    if (['panel', 'khrushchevka', 'stalinka', 'brick', 'residential', 'tower'].includes(typ) || Number(b.levels || 0) >= 5) {
      let nd = Math.max(1, Math.min(9, Math.floor(area / 260)));
      for (let k = 0; k < nd * 3 && nd > 0; k++) {
        const x = this.rng.range(minX, maxX);
        const z = this.rng.range(minZ, maxZ);
        if (!pointInPolygon(x, z, poly)) continue;
        if (this.rng.next() < 0.7) {
          const s = this.rng.range(0.8, 1.2);
          q.setFromAxisAngle(up, ((160 + this.rng.range(-25, 25)) * Math.PI) / 180);
          this.roofDishXf.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)));
        } else {
          const s = this.rng.range(0.8, 1.3);
          q.setFromAxisAngle(up, this.rng.range(0, Math.PI * 2));
          this.roofMastXf.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)));
        }
        nd--;
      }
    }
  }

  _spawnBalconies(holder, xfs, seeds) {
    if (!xfs.length) return;
    const mb = new MeshBuf();
    mb.quad([-0.5, 0, 1], [0.5, 0, 1], [0.5, 1, 1], [-0.5, 1, 1], [0, 0, 1], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
    for (const sx of [-0.5, 0.5]) {
      mb.quad([sx, 0, 0], [sx, 0, 1], [sx, 1, 1], [sx, 1, 0], [Math.sign(sx), 0, 0], [0, 0, 1], [0, 0], [0.35, 0], [0.35, 1], [0, 1]);
    }
    mb.quad([-0.5, 1, 0], [0.5, 1, 0], [0.5, 1, 1], [-0.5, 1, 1], [0, 1, 0], [1, 0, 0], [0, 0.97], [1, 0.97], [1, 0.99], [0, 0.99]);
    mb.quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 0, 1], [-0.5, 0, 1], [0, -1, 0], [1, 0, 0], [0, 0.1], [1, 0.1], [1, 0.1], [0, 0.1]);
    const geo = mb.toGeometry();
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 1));
    const im = new THREE.InstancedMesh(geo, this.mats.balcony, xfs.length);
    im.name = 'GlazedBalconies';
    im.castShadow = true;
    im.receiveShadow = true;
    for (let i = 0; i < xfs.length; i++) im.setMatrixAt(i, xfs[i]);
    im.instanceMatrix.needsUpdate = true;
    holder.add(im);
  }

  _spawnInstanced(holder, name, geo, mat, xfs, shadow = false, colors = null) {
    if (!geo || !xfs.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, xfs.length);
    im.name = name;
    im.castShadow = shadow;
    im.receiveShadow = true;
    for (let i = 0; i < xfs.length; i++) {
      im.setMatrixAt(i, xfs[i]);
      if (colors) im.setColorAt(i, colors[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    holder.add(im);
    return im;
  }

  // ------------------------------------------------------------------ trees
  _makeTreeGeos(kind, cards, cardScale, seed) {
    const r = makeRng(seed);
    let centre, radii;
    const limbs = [];
    const pushLimb = (ax, ay, az, bx, by, bz, r0, r1, sides) => {
      const a = new THREE.Vector3(ax, ay, az);
      const b = new THREE.Vector3(bx, by, bz);
      const dir = b.clone().sub(a);
      const len = dir.length();
      const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      limbs.push(g);
    };
    if (kind === 0) {
      centre = new THREE.Vector3(0, 6.0, 0);
      radii = new THREE.Vector3(3.6, 3.3, 3.6);
      pushLimb(0, 0, 0, 0.1, 3.2, 0, 0.24, 0.18, 7);
      for (let i = 0; i < 5; i++) {
        const ang = (Math.PI * 2 * i) / 5 + r.range(0, 0.6);
        pushLimb(0.1, 3.0, 0, Math.cos(ang) * 2.3, 6.5 + r.range(0, 1.5), Math.sin(ang) * 2.3, 0.13, 0.04, 5);
      }
    } else {
      centre = new THREE.Vector3(0, 9.0, 0);
      radii = new THREE.Vector3(1.7, 7.0, 1.7);
      pushLimb(0, 0, 0, 0, 13.0, 0, 0.26, 0.06, 7);
    }
    const trunkGeo = cards > 60 ? mergeGeos(limbs) : null;
    if (cards <= 60) limbs.forEach((g) => g.dispose());

    const pos = [], nrm = [], uv = [], idx = [];
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3(1, 0, 0);
    const q = new THREE.Quaternion();
    const qr = new THREE.Quaternion();
    const dir = new THREE.Vector3();
    for (let i = 0; i < cards; i++) {
      dir.set(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1));
      if (dir.lengthSq() < 0.0025) dir.set(0, 1, 0);
      dir.normalize();
      const rad = 0.45 + 0.55 * Math.sqrt(r.next());
      const p = new THREE.Vector3(
        centre.x + dir.x * radii.x * rad,
        centre.y + dir.y * radii.y * rad,
        centre.z + dir.z * radii.z * rad,
      );
      const w = (kind === 0 ? 1.9 : 1.3) * cardScale * r.range(0.85, 1.2);
      const h = w * 2.0;
      q.setFromAxisAngle(up, r.range(0, Math.PI * 2));
      qr.setFromAxisAngle(right, r.range(-0.5, 0.5));
      q.multiply(qr);
      const ux = new THREE.Vector3(w * 0.5, 0, 0).applyQuaternion(q);
      const uy = new THREE.Vector3(0, h * 0.5, 0).applyQuaternion(q);
      const cell = kind === 1 || r.next() < 0.6 ? 0.0 : 0.5;
      const verts = [
        p.clone().sub(ux).sub(uy),
        p.clone().add(ux).sub(uy),
        p.clone().add(ux).add(uy),
        p.clone().sub(ux).add(uy),
      ];
      const uvs = [[cell, 1], [cell + 0.5, 1], [cell + 0.5, 0], [cell, 0]];
      const base = pos.length / 3;
      for (let k = 0; k < 4; k++) {
        const v = verts[k];
        pos.push(v.x, v.y, v.z);
        const sn = new THREE.Vector3(
          (v.x - centre.x) / radii.x,
          (v.y - centre.y) / radii.y + 0.35,
          (v.z - centre.z) / radii.z,
        ).normalize();
        nrm.push(sn.x, sn.y, sn.z);
        uv.push(uvs[k][0], uvs[k][1]);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const leafGeo = new THREE.BufferGeometry();
    leafGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    leafGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    leafGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    leafGeo.setIndex(idx);
    return { trunkGeo, leafGeo };
  }

  async _buildTrees() {
    const holder = new THREE.Group();
    holder.name = 'Trees';
    this.root.add(holder);

    // Real commit 192438e Godot street trees: karagach x3, Lombardy poplar x2, oak (bark + leaf atlas GLBs!)
    const kinds = NEW_TREES ? ['oak_101', 'elm_202', 'oak_303', 'poplar_404', 'poplar_505', 'oak_606'] : ['elm_101', 'elm_202', 'elm_303', 'poplar_404', 'poplar_505', 'oak_606'];
    const modelH = [16.0, 16.0, 16.0, 22.0, 22.0, 17.0];
    const trunkR = [0.32, 0.32, 0.32, 0.28, 0.28, 0.42];

    const extractTreePrim = (scene) => {
      const meshes = [];
      scene.traverse((o) => { if (o.isMesh && o.geometry) meshes.push(o); });
      if (!meshes.length) return null;
      // Primitive 0 = bark (starts near y = -0.1), Primitive 1 = leaf cards (starts near y = 2.7+)
      const prep = (m) => {
        const g = m.geometry.clone();
        if (g.attributes.color) {
          const c = g.attributes.color;
          const arr = new Float32Array(c.count * 4);
          for (let i = 0; i < c.count; i++) {
            arr[i * 4] = c.getX(i);
            arr[i * 4 + 1] = c.getY(i);
            arr[i * 4 + 2] = c.getZ(i);
            arr[i * 4 + 3] = c.itemSize >= 4 ? c.getW(i) : 0.6;
          }
          g.setAttribute('aLeafMeta', new THREE.BufferAttribute(arr, 4));
          g.deleteAttribute('color');
        } else {
          const cnt = g.attributes.position.count;
          const arr = new Float32Array(cnt * 4);
          for (let i = 0; i < cnt; i++) { arr[i * 4] = 0.85; arr[i * 4 + 1] = 0.5; arr[i * 4 + 2] = 0.0; arr[i * 4 + 3] = 0.5; }
          g.setAttribute('aLeafMeta', new THREE.BufferAttribute(arr, 4));
        }
        return g;
      };
      // Determine bark vs leaf reliably by minY
      const sorted = meshes.map((m) => {
        m.geometry.computeBoundingBox();
        return { m, minY: m.geometry.boundingBox?.min.y ?? 0 };
      }).sort((a, b) => a.minY - b.minY);
      return {
        barkGeo: rightSide(prep(sorted[0].m)),
        leafGeo: sorted[1] ? prep(sorted[1].m) : null,
      };
    };

    const lod1Models = [];
    const lod2Models = [], lod0Models = [];   // lod0: a few paces round the camera
    await Promise.all(kinds.map(async (kname, idx) => {
      try {
        const [g1, g2, g0] = await Promise.all([
          this.gltfLoader.loadAsync(`/web-assets/trees/${NEW_TREES ? 'v2/' : ''}${kname}_lod1.glb`),
          this.gltfLoader.loadAsync(`/web-assets/trees/${NEW_TREES ? 'v2/' : ''}${kname}_lod2.glb`),
          RELIEF && !LITE_TREES && !NEW_TREES ? this.gltfLoader.loadAsync(`/web-assets/trees/${kname}_lod0.glb`) : null,   // the near models go with the old leaf picture
        ]);
        lod1Models[idx] = extractTreePrim(g1.scene);
        lod2Models[idx] = extractTreePrim(g2.scene);
        if (g0) lod0Models[idx] = extractTreePrim(g0.scene);
        if (RELIEF) for (const q of [lod0Models[idx], lod1Models[idx]]) if (q) q.barkGeo = rootFlare(q.barkGeo, trunkR[idx]);
      } catch (e) {
        console.warn('Tree GLB load failed', kname, e);
      }
    }));

    // Spatial chunking (440m cells -> ~60% fewer draw calls while keeping off-screen culling clean)
    const CELL = 440;
    const cellMap = new Map();
    const getCell = (x, z) => {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      const key = `${cx},${cz}`;
      let c = cellMap.get(key);
      if (!c) { c = { cx: (cx + 0.5) * CELL, cz: (cz + 0.5) * CELL, groups: [[], [], [], [], [], [], []] }; cellMap.set(key, c); }
      return c;
    };

    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const t of this.data.trees || []) {
      const [x, z, h0, flag] = t;
      let h = h0;
      if (flag === 1) {
        const s1 = h / 10.7;
        q.setFromAxisAngle(up, this.rng.range(0, Math.PI * 2));
        getCell(x, z).groups[6].push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y - 0.05, z), q, new THREE.Vector3(s1, s1, s1)));
        this.physics.addCircle(x, z, 0.25 * s1, 5.0);
        continue;
      }
      // Exact ChuyBuilder.gd placement: poplars in rows, oaks among tall old trees, karagach elsewhere
      const run = hash2(Math.floor(x / 45.0) * 1.7, Math.floor(z / 45.0) * 2.3);
      const hh = hash2(x * 0.13, z * 0.11);
      let k = Math.min(2, Math.floor(hh * 2.999));
      if (run < 0.2) {
        k = 3 + Math.min(1, Math.floor(hh * 1.999));
        h = Math.max(h * 1.25, 17.0);
      } else if (h > 13.5 && hh > 0.82) {
        k = 5;
      }
      if (t[4] !== undefined) { k = t[4]; h = h0; }   // placed by hand (razzakova.js)
      const s = h / modelH[k];
      const wide = this.rng.range(0.88, 1.18);
      const sx = s * wide;
      const sz = s * wide * this.rng.range(0.92, 1.08);
      q.setFromAxisAngle(up, this.rng.range(0, Math.PI * 2));
      getCell(x, z).groups[k].push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y - 0.05, z), q, new THREE.Vector3(sx, s, sz)));
      this.physics.addCircle(x, z, trunkR[k] * s + 0.04, 5.0);
    }

    const addSnowCap = (mat, key, strength = 0.85) => {
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uSnow = this.shared.uSnow;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vSnNorm;\nvarying vec3 vSnPos;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vec4 _swp = vec4(transformed, 1.0);
vec3 _snn = objectNormal;
#ifdef USE_INSTANCING
_swp = instanceMatrix * _swp;
_snn = mat3(instanceMatrix) * _snn;
#endif
vSnPos = (modelMatrix * _swp).xyz;
vSnNorm = normalize(mat3(modelMatrix) * _snn);`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying vec3 vSnNorm;\nvarying vec3 vSnPos;')
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
if (uSnow > 0.01) {
  float _ssn = smoothstep(0.35, 0.80, vSnNorm.y) * uSnow * ${strength.toFixed(2)};
  float _pat = 0.72 + 0.28 * sin(vSnPos.x * 2.1 + vSnPos.z * 1.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), clamp(_ssn * _pat, 0.0, 0.90));
}`,
          );
      };
      return mat;
    };

    let spruceParts = [];
    try {
      const gltf = await this.gltfLoader.loadAsync('/assets/blender/conical_blue_spruce.glb');
      gltf.scene.updateMatrixWorld(true);
      const trunkGeos = [];
      const needleGeos = [];
      let trunkMat = null;
      let needleMat = null;
      gltf.scene.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        const nm = o.name || o.parent?.name || '';
        // Skip ugly flat concrete pit cross-brace pads (PitX/PitY/PitSoil)
        if (/^Pit/i.test(nm) || /^Cube/i.test(o.geometry.name || '')) return;
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        if (/trunk/i.test(nm)) {
          trunkGeos.push(g);
          if (!trunkMat) {
            trunkMat = o.material.clone();
            trunkMat.roughness = 0.92;
          }
        } else {
          needleGeos.push(g);
          if (!needleMat) {
            needleMat = o.material.clone();
            needleMat.color.multiply(new THREE.Color(0.42, 0.55, 0.45));
            needleMat.roughness = 0.90;
            addSnowCap(needleMat, 'chuy-spruce-snow', 0.90);
          }
        }
      });
      if (trunkGeos.length && trunkMat) spruceParts.push({ geo: mergeGeos(trunkGeos), mat: trunkMat, tag: 'SpruceTrunk' });
      if (needleGeos.length && needleMat) spruceParts.push({ geo: mergeGeos(needleGeos), mat: needleMat, tag: 'SpruceNeedles' });
    } catch { /* fallback if missing */ }

    // Per-instance LOD: lod1 near (casts shadow), lod2 to 260 m, a baked cross-quad impostor beyond.
    // Was: whole 440 m cells at lod1/lod2 by distance from the map origin (1.5 M tris in view).
    const all = kinds.map(() => []);
    all.push([]);
    // in winter uptown.js hides these and shows bare trees on the same spots
    const leafy = this.leafyTown = new THREE.Group(); leafy.name = 'TownTrees'; holder.add(leafy); this.townTrees = [];
    for (const cell of cellMap.values()) for (let k = 0; k < 7; k++) for (const m of cell.groups[k]) all[k].push(m);
    const impostors = [];
    const imp = (k) => {
      if (impostors[k] !== undefined) return impostors[k];
      const m = lod2Models[k] || lod1Models[k];
      impostors[k] = (m && this.renderer)
        ? makeImpostor(this.renderer, [{ geometry: m.barkGeo, material: this.mats.bark }, ...(m.leafGeo ? [{ geometry: m.leafGeo, material: this.mats.leaf }] : [])], { size: 256, tint: 0.9, shared: this.shared })
        : null;
      return impostors[k];
    };
    const treeParts = (m) => (m ? [{ geometry: m.barkGeo, material: this.mats.bark }, ...(m.leafGeo ? [{ geometry: m.leafGeo, material: this.mats.leaf, depth: this.mats.leafDepth }] : [])] : []);
    for (let k = 0; k < 7; k++) {
      if (!all[k].length) continue;
      const kk = k === 6 ? 5 : k;   // spruce slots use the oak
      const near = treeParts(lod1Models[kk] || lod2Models[kk]);
      const mid = treeParts(lod2Models[kk] || lod1Models[kk]);
      if (!near.length) continue;
      const far = imp(kk);
      const levels = [
        ...(lod0Models[kk] ? [{ parts: treeParts(lod0Models[kk]), maxDist: 20, castShadow: true, cell: 120 }] : []),
        { parts: near, maxDist: 45, castShadow: true, cell: 120 },
        { parts: mid, maxDist: TREE_MID, castShadow: false, cell: 120 },
      ];
      if (far) levels.push({ parts: [far], maxDist: 1400, castShadow: false, cell: 0 });
      this.lodSets.push(new InstanceLodSet(leafy, `Tree${k}`, all[k], levels));
      this.townTrees.push({ k: kk, h: modelH[kk], M: this.lodSets.at(-1).mats });
    }

    // tree models per kind for uptown.js, which places its own instances round the camera
    if (this.data.uptown) {
      this.treeProtos = modelH.map((h, k) => {
        const near = treeParts(lod1Models[k] || lod2Models[k]), mid = treeParts(lod2Models[k] || lod1Models[k]);
        return near.length ? { near, mid, far: imp(k), h } : null;
      });
    }

    if (RELIEF && this.renderer) treePits(this.renderer, holder, this.data.trees || [], this.groundTex.splat, this.blockRect, this.groundTex.dirtAlbedo, SIDEWALK_Y, this.lodSets);
    const ctx = [];
    for (const t of this.data.ctx_trees || []) {
      const s2 = t[2] / 16.0;
      q.setFromAxisAngle(up, this.rng.range(0, Math.PI * 2));
      ctx.push(new THREE.Matrix4().compose(new THREE.Vector3(t[0], 0, t[1]), q, new THREE.Vector3(s2, s2, s2)));
    }
    // Context ring (2000 trees, 300-1200 m out): impostors only, lod2 inside 260 m of the camera.
    const farTree = imp(0);
    if (farTree && ctx.length) {
      this.lodSets.push(new InstanceLodSet(leafy, 'ContextTrees', ctx, [
        { parts: treeParts(lod2Models[0]), maxDist: TREE_MID, cell: 300 },
        { parts: [farTree], maxDist: 1600, cell: 0 },
      ]));
      this.townTrees.push({ k: 0, h: 16, M: this.lodSets.at(-1).mats });
    } else if (lod2Models[0]?.leafGeo) {
      this._spawnInstanced(holder, 'ContextTrees', lod2Models[0].leafGeo, this.mats.leaf, ctx, false);
    }
    this.stats.trees = (this.data.trees || []).length + ctx.length;
  }

  // --------------------------------------------------------------- hardware
  _buildRoadHardware() {
    const holder = new THREE.Group();
    holder.name = 'RoadHardware';
    this.root.add(holder);
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);

    const mhGeo = new THREE.CylinderGeometry(0.34, 0.36, 0.04, 18, 1);
    const mhMat = createRoadIronMaterial(0, [0.34, 0.34], this.shared);
    const mxf = (this.data.manholes || []).map((m) => {
      q.setFromAxisAngle(up, m[2]);
      return new THREE.Matrix4().compose(new THREE.Vector3(m[0], -0.008, m[1]), q, one);
    });
    this._spawnInstanced(holder, 'Manholes', mhGeo, mhMat, mxf, false);

    const drGeo = new THREE.BoxGeometry(0.45, 0.04, 0.85);
    const drMat = createRoadIronMaterial(1, [0.225, 0.425], this.shared);
    const dxf = (this.data.drains || []).map((d) => {
      q.setFromAxisAngle(up, d[2]);
      return new THREE.Matrix4().compose(new THREE.Vector3(d[0], -0.012, d[1]), q, one);
    });
    this._spawnInstanced(holder, 'Drains', drGeo, drMat, dxf, false);
  }

  _buildBarriers() {
    const bars = this.data.barriers || [];
    if (!bars.length) return;
    const holder = new THREE.Group();
    holder.name = 'Barriers';
    this.root.add(holder);
    const parts = [
      [[0.05, 1.0, 0.05], [-0.98, 0.5, 0]],
      [[0.05, 1.0, 0.05], [0.98, 0.5, 0]],
      [[2.0, 0.045, 0.045], [0, 0.97, 0]],
      [[2.0, 0.035, 0.035], [0, 0.12, 0]],
    ];
    const farGeo = mergeSimpleBoxes(parts);   // posts + rails: balusters are sub-pixel past ~45 m
    for (let x = -0.90; x < 0.92; x += 0.12) parts.push([[0.016, 0.85, 0.016], [x, 0.545, 0]]);
    const geo = mergeSimpleBoxes(parts);
    const mat = new THREE.MeshStandardMaterial({ color: 0xdbdedb, roughness: 0.45, metalness: 0.25 });
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const xfs = bars.map((b) => {
      const yaw = b[2] + Math.PI * 0.5;
      q.setFromAxisAngle(up, yaw);
      this.physics.addBox(b[0], b[1], 2.0, 0.08, yaw, 1.15);
      return new THREE.Matrix4().compose(new THREE.Vector3(b[0], SIDEWALK_Y - 0.02, b[1]), q, new THREE.Vector3(1, 1, 1));
    });
    this.lodSets.push(new InstanceLodSet(holder, 'Railings', xfs, [
      { parts: [{ geometry: geo, material: mat }], maxDist: 45, castShadow: true, cell: 120 },
      { parts: [{ geometry: farGeo, material: mat }], maxDist: 320, cell: 400 },
    ]));
  }

  // --------------------------------------------------------------- furniture
  async _buildStreetFurniture() {
    const holder = new THREE.Group();
    holder.name = 'StreetFurniture';
    this.root.add(holder);
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);

    // Lamps (cobra pole + Ala-Too ornate double-globe lamps)
    const lampXf = [];
    const ornXf = [], lanXf = [];
    for (const l of this.data.lamps || []) {
      const [x, z, yaw, typ] = l;
      q.setFromAxisAngle(up, yaw);
      this.physics.addCircle(x, z, 0.18, 8.0);
      if (typ === 2) {
        const lan = isSquareLamp(x, z);
        (lan ? lanXf : ornXf).push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y, z), q, one));
        this.lampSpots.push({ x, y: SIDEWALK_Y + (lan ? 5.7 : 4.6), z, color: 0xffcc85, intensity: 14 });
      } else {
        lampXf.push(new THREE.Matrix4().compose(new THREE.Vector3(x, SIDEWALK_Y, z), q, one));
        this.lampSpots.push({
          x: x + Math.sin(yaw) * 1.9,
          y: SIDEWALK_Y + 7.2,
          z: z + Math.cos(yaw) * 1.9,
          color: typ === 1 ? 0xf2ebdb : 0xffa84d,
          intensity: 28,
        });
      }
    }

      this.lampProto = lampPole();
      this._spawnInstanced(holder, 'Lamps', this.lampProto.geometry, this.lampProto.material, lampXf, true);

      // Overhead Bishkek power wires (sagging catenary curves connecting neighboring cobra poles in 1 draw call!)
      const wirePts = [];
      const lampsOnly = (this.data.lamps || []).filter((l) => l[3] !== 2);
      const usedPairs = new Set();
      for (let i = 0; i < lampsOnly.length; i++) {
        const [x0, z0] = lampsOnly[i];
        let best = -1, bd = 44 * 44;
        for (let j = i + 1; j < lampsOnly.length; j++) {
          const [x1, z1] = lampsOnly[j];
          const dx = x1 - x0, dz = z1 - z0;
          const d2 = dx * dx + dz * dz;
          if (d2 > 14 * 14 && d2 < bd && Math.abs(dz) < 8.5) { bd = d2; best = j; }
        }
        if (best >= 0) {
          const pk = `${i}-${best}`;
          if (usedPairs.has(pk)) continue;
          usedPairs.add(pk);
          const [x1, z1] = lampsOnly[best];
          const yTop = SIDEWALK_Y + 7.25;
          const segs = 6;
          for (const sag of [0.55, 0.95]) {
            for (let s = 0; s < segs; s++) {
              const t0 = s / segs, t1 = (s + 1) / segs;
              const p0y = yTop - sag * 4 * t0 * (1 - t0);
              const p1y = yTop - sag * 4 * t1 * (1 - t1);
              wirePts.push(
                x0 + (x1 - x0) * t0, p0y, z0 + (z1 - z0) * t0,
                x0 + (x1 - x0) * t1, p1y, z0 + (z1 - z0) * t1,
              );
            }
          }
        }
      }
      if (wirePts.length && !FX_CFG.yard) {      // the big city hangs its cables itself: overhead.js
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
        const wires = new THREE.LineSegments(wGeo, new THREE.LineBasicMaterial({ color: 0x1e2024, transparent: true, opacity: 0.72 }));
        wires.name = 'OverheadWires';
        holder.add(wires);
      }

    if (ornXf.length) {
      const ironParts = [];
      const b0 = new THREE.CylinderGeometry(0.16, 0.24, 0.9, 10); b0.translate(0, 0.45, 0); ironParts.push(b0);
      const b1 = new THREE.CylinderGeometry(0.065, 0.09, 3.5, 8); b1.translate(0, 2.6, 0); ironParts.push(b1);
      const armO = new THREE.BoxGeometry(1.45, 0.06, 0.06); armO.translate(0, 4.25, 0); ironParts.push(armO);
      for (const sx of [-0.62, 0.62]) {
        const cup = new THREE.CylinderGeometry(0.12, 0.05, 0.14, 8); cup.translate(sx, 4.3, 0); ironParts.push(cup);
        const cap = new THREE.CylinderGeometry(0.03, 0.14, 0.12, 8); cap.translate(sx, 4.86, 0); ironParts.push(cap);
      }
      this._spawnInstanced(holder, 'SquareLamps', mergeGeos(ironParts), new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.42, metalness: 0.6 }), ornXf, true);

      const gParts = [];
      for (const sx of [-0.62, 0.62]) {
        const sp = new THREE.SphereGeometry(0.21, 12, 8); sp.translate(sx, 4.58, 0); gParts.push(sp);
      }
      this.squareGlobeMat = new THREE.MeshStandardMaterial({
        color: 0xebe8e0, roughness: 0.25, emissive: 0xffd18c, emissiveIntensity: 0.0,
      });
      this._spawnInstanced(holder, 'SquareLampGlobes', mergeGeos(gParts), this.squareGlobeMat, ornXf, false);
      if (lanXf.length) {
        const [iron, glass] = lanternLamp();
        this._spawnInstanced(holder, 'SquareLanterns', mergeGeos(iron), new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.42, metalness: 0.6 }), lanXf, true);
        this._spawnInstanced(holder, 'SquareLanternGlass', mergeGeos(glass), this.squareGlobeMat, lanXf, false);
      }
    }

    // Authentic Bishkek weathered Soviet corrugated bus shelters (replaces flat procedural boxes!)
    const bsXf = (this.data.bus_stops || []).map((bs) => {
      q.setFromAxisAngle(up, bs.yaw || 0);   // the open side to the road
      return new THREE.Matrix4().compose(new THREE.Vector3(bs.x, SIDEWALK_Y, bs.z), q, new THREE.Vector3(1.26, 1.18, 1.22));
    });
    if (bsXf.length) {
      try {
        const bsGltf = await this.gltfLoader.loadAsync('/assets/ready/bishkek_soviet_bus_stop_hq/bishkek_soviet_bus_stop_hq_lod2.glb');
        let bsGeo = null, bsMat = null;
        bsGltf.scene.updateMatrixWorld(true);
        bsGltf.scene.traverse((o) => {
          if (o.isMesh && !bsGeo) {
            bsGeo = o.geometry.clone();
            bsGeo.applyMatrix4(o.matrixWorld);
            bsGeo.computeBoundingBox();
            if (bsGeo.boundingBox) bsGeo.translate(0, -bsGeo.boundingBox.min.y, 0);
            bsMat = o.material.clone();
            bsMat.roughness = 0.78;
            bsMat.metalness = 0.14;
            bsMat.envMapIntensity = 0.9;
          }
        });
        if (bsGeo && bsMat) {
          this._spawnInstanced(holder, 'SovietBusStops', bsGeo, bsMat, bsXf, true);
          const bsAoGeo = new THREE.PlaneGeometry(4.4, 2.7);
          bsAoGeo.rotateX(-Math.PI * 0.5);
          bsAoGeo.translate(0, 0.02, 0);
          this._spawnInstanced(holder, 'SovietBusStopAO', bsAoGeo, getCarShadowParts().mat, bsXf, false);
        }
      } catch (e) {
        console.warn('Soviet bus stop GLB failed', e);
      }
    }

    // TSUM animated LED billboard (skipped when S5 tsum_aichurek already owns both LED panels!)
    if (!this._hasTsumHero) {
      this._scrMat ||= createLedScreenMaterial(this.shared);
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x141417, roughness: 0.5, metalness: 0.5 });
      for (const sc of this.data.screens || []) {
        const [sx, sz, syaw, w, h, sy] = sc;
        const g = new THREE.Group();
        g.position.set(sx, sy, sz);
        g.rotation.y = syaw;
        const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, h + 0.4, 0.3), frameMat);
        fr.position.z = 0.15;
        const qm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this._scrMat);
        qm.position.z = 0.31;
        g.add(fr, qm);
        holder.add(g);
      }
    }

    // Real weathered concrete civic flower planters (incl. 8 landscaped Ala-Too fountain corners!)
    const plXf = (this.data.planters || []).map((p) => {
      q.setFromAxisAngle(up, p[2]);
      this.physics.addBox(p[0], p[1], 1.25, 1.05, p[2], SIDEWALK_Y + 0.9);
      return new THREE.Matrix4().compose(new THREE.Vector3(p[0], SIDEWALK_Y, p[1]), q, one);
    });
    if (this._fountainBowlXf?.length) {
      for (const b of this._fountainBowlXf) plXf.push(b);
    }
    if (plXf.length) {
      try {
        const plGltf = await this.gltfLoader.loadAsync('/assets/ready/bishkek_w3_flower_planter/bishkek_w3_flower_planter_lod2.glb');
        let plGeo = null, plMat = null;
        plGltf.scene.updateMatrixWorld(true);
        plGltf.scene.traverse((o) => {
          if (o.isMesh && !plGeo) {
            plGeo = o.geometry.clone();
            plGeo.applyMatrix4(o.matrixWorld);
            plGeo.computeBoundingBox();
            if (plGeo.boundingBox) plGeo.translate(0, -plGeo.boundingBox.min.y, 0);
            plMat = o.material.clone();
            plMat.roughness = 0.84;
            plMat.metalness = 0.0;
          }
        });
        if (plGeo && plMat) {
          // 4.5 k tris each: full mesh to 14 m (the shadow is that of the proxy), a light one to 45 m,
          // a two-box concrete-and-flowers proxy to 240 m
          const plFar = colouredBoxes([
            [[1.22, 0.55, 0.99], [0, 0.275, 0], [0.60, 0.58, 0.54]],
            [[1.10, 0.26, 0.88], [0, 0.68, 0], [0.33, 0.30, 0.13]],
          ]);
          const plFarMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
          const plM = new Float32Array(plXf.length * 16); plXf.forEach((m, i) => m.toArray(plM, i * 16));
          this.lodSets.push(new Field(holder, 'CivicPlanters', plM, [
            { parts: [{ geometry: plGeo, material: plMat, cast: false }], shade: shade([{ geometry: plFar }], plFarMat), maxDist: 14, castShadow: true, cell: 150 },
            { parts: [{ geometry: lighter(plGeo, 0.25, 0.02, 0.1, true), material: plMat }], maxDist: 45, cell: 150 },
            { parts: [{ geometry: plFar, material: plFarMat }], maxDist: 240, cell: 400 },
          ], { step: 3, view: true }));
          const aoGeo = new THREE.PlaneGeometry(1.42, 1.18);
          aoGeo.rotateX(-Math.PI * 0.5);
          aoGeo.translate(0, 0.02, 0);
          this._spawnInstanced(holder, 'CivicPlanterAO', aoGeo, getCarShadowParts().mat, plXf, false);
        }
      } catch (e) {
        console.warn('Planter GLB failed', e);
      }
    }

    // Authentic Bishkek Shoro stand + local street kiosks/stalls/terminals along Chuy
    try {
      const loadProp = async (url, list, radius = 0.9, rough = 0.76) => {
        const g = await this.gltfLoader.loadAsync(url);
        for (const [px, pz, pyaw, sc = 1.0] of list) {
          const m = g.scene.clone(true);
          m.userData.prop = url;
          m.position.set(px, SIDEWALK_Y, pz);
          m.rotation.y = pyaw;
          if (sc !== 1.0) m.scale.setScalar(sc);
          m.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              if (o.material) o.material.roughness = rough;
            }
          });
          holder.add(m);
          if (radius > 0) this.physics.addCircle(px, pz, radius * sc, 2.2);
        }
      };
      await Promise.allSettled([
        loadProp('/assets/ready/bishkek_shoro_stand_hq/bishkek_shoro_stand_hq_lod2.glb', [[62, -16, 0.3], [190, 26, -Math.PI * 0.5]], 0.95, 0.72),
        loadProp('/assets/ready/bishkek_local_tandyr_samsa/bishkek_local_tandyr_samsa_lod2.glb', [[196, 26, -Math.PI * 0.5], [142, 67.5, Math.PI]], 0.85, 0.78),
        loadProp('/assets/ready/bishkek_local_fruit_stall/bishkek_local_fruit_stall_lod2.glb', [[54, -18, 0.25], [204, 26, -Math.PI * 0.5]], 1.0, 0.80),
        loadProp('/assets/ready/bishkek_local_kiosk_mbank_o/bishkek_local_kiosk_mbank_o_lod2.glb', [[174, 25.5, 0.0], [116, 67.5, Math.PI]], 1.15, 0.62),
        loadProp('/assets/ready/bishkek_local_payment_terminal/bishkek_local_payment_terminal_lod2.glb', [[170, 26.5, Math.PI], [120, 68.5, Math.PI], [66, -15, 0.2]], 0.35, 0.48),
      ]);
      // Curated Poly Haven CC0 studio urban props along Chuy & Erkindik sidewalks (Draco+WebP, zero road intrusion!)
      const phLoader = new GLTFLoader();
      phLoader.setDRACOLoader(draco());
      const loadPh = async (slug, list, radius = 0.45, yOff = SIDEWALK_Y) => {
        const g = await phLoader.loadAsync(`/web-assets/props_ph/${slug}.glb?v=1`);
        for (const [px, pz, pyaw, sc = 1.0] of list) {
          const m = g.scene.clone(true);
          if (yOff > 0) m.userData.prop = slug;
          m.position.set(px, yOff, pz);
          m.rotation.y = pyaw;
          if (sc !== 1.0) m.scale.setScalar(sc);
          m.traverse((o) => { if (o.isMesh) { o.castShadow = yOff > 0.05; o.receiveShadow = true; } });
          holder.add(m);
          if (radius > 0) this.physics.addCircle(px, pz, radius * sc, 1.4);
        }
      };
      await Promise.allSettled([
        loadPh('CoffeeCart_01', [[130, 67.2, Math.PI * 0.5], [182, 26.8, 0.0], [58, -14.5, 0.4]], 0.75),
        loadPh('standing_chalkboard_01', [[132.2, 67.0, 2.8], [184.2, 27.0, -0.35], [60.2, -14.2, 0.25]], 0.28),
        loadPh('metal_trash_can', [[126, 68.2, 0], [150, 68.0, 0.4], [176, 26.8, 1.1], [200, 26.8, 0.7], [82, 67.8, 0.2], [68, -16.5, 0]], 0.28),
        loadPh('utility_box_01', [[110, 69.2, Math.PI], [160, 69.4, Math.PI], [212, 26.2, 0], [88, 26.0, 0]], 0.42),
        loadPh('planter_box_01', [[136, 67.4, 0], [188, 26.8, 0], [104, 67.6, Math.PI * 0.5], [50, -17.0, 0.2]], 0.55),
        loadPh('plastic_monobloc_chair_01', [[128.4, 68.6, 0.8], [129.6, 68.5, -0.6], [131.0, 68.7, 2.1], [193.5, 27.6, 0.3], [195.0, 27.4, -0.8]], 0.24),
        loadPh('painted_wooden_bench', [[114, 68.6, Math.PI], [154, 68.4, Math.PI], [166, 26.8, 0], [208, 26.9, 0]], 0.55),
        loadPh('water_manhole_cover', [[140, 44.5, 0.2, 1.0], [185, 49.0, 0.8, 1.0], [95, 43.2, 1.4, 1.0], [230, 46.5, 0.5, 1.0]], 0, -0.025),
      ]);
    } catch { /* optional */ }

    // Benches & urns along park walkways (skipping crossings and junctions)
    const benchXf = [];
    const urnXf = [];
    let k = 0;
    for (const path of this.data.ped_paths || []) {
      for (let i = 0; i < path.length - 1; i++) {
        const ax = path[i][0], az = path[i][1];
        const bx = path[i + 1][0], bz = path[i + 1][1];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 14.0) continue;
        k++;
        if (k % 4 !== 0) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L;
        const nx = dz, nz = -dx;
        const mx = ax + dx * L * 0.5 + nx * 1.9;
        const mz = az + dz * L * 0.5 + nz * 1.9;
        if (onErkindik(mx, mz) || onRazzakovaRoad(mx, mz)) continue;
        let bad = false;
        for (const c of this.data.crossings || []) {
          if (Math.hypot(mx - c[0], mz - c[1]) < 9.0) { bad = true; break; }
        }
        if (!bad) {
          for (const j of this.data.junctions || []) {
            if (Math.hypot(mx - j.c[0], mz - j.c[1]) < 24.0) { bad = true; break; }
          }
        }
        if (bad) continue;
        q.setFromAxisAngle(up, Math.atan2(-nx, -nz));
        benchXf.push(new THREE.Matrix4().compose(new THREE.Vector3(mx, SIDEWALK_Y, mz), q, one));
        urnXf.push(new THREE.Matrix4().compose(new THREE.Vector3(mx + dx * 1.6, SIDEWALK_Y, mz + dz * 1.6), q, one));
      }
    }
    // Use lightweight aged_park_bench (1080 tris vs 3600) + crisp 84-tri cast-iron park urn (vs 4499 tris!)
    try {
      const bg = await this.gltfLoader.loadAsync('/assets/blender/aged_park_bench.glb');
      bg.scene.traverse((o) => {
        if (o.isMesh && o.geometry) this.lodSets.push(new InstanceLodSet(holder, 'Benches', benchXf, [{ parts: [{ geometry: o.geometry, material: o.material }], maxDist: 110 }], { cell: 200 }));
      });
    } catch { /* optional */ }
    if (urnXf.length) {
      const urnParts = [];
      const base = new THREE.CylinderGeometry(0.18, 0.21, 0.14, 10); base.translate(0, 0.07, 0); urnParts.push(base);
      const body = new THREE.CylinderGeometry(0.19, 0.15, 0.56, 10); body.translate(0, 0.42, 0); urnParts.push(body);
      const rim = new THREE.TorusGeometry(0.18, 0.025, 6, 12); rim.rotateX(Math.PI * 0.5); rim.translate(0, 0.70, 0); urnParts.push(rim);
      this.lodSets.push(new InstanceLodSet(holder, 'Urns', urnXf, [{ parts: [{ geometry: mergeGeos(urnParts), material: new THREE.MeshStandardMaterial({ color: 0x222624, metalness: 0.55, roughness: 0.48 }) }], maxDist: 90 }], { cell: 200 }));
    }
  }

  // A parked car that leaves no way past on either side (yard drives between a wall and a fence)
  _plugsPassage(x, z, yaw, car) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), off = (car.width || 1.85) / 2 + 1.5, half = (car.length || 4.5) / 2;
    return [-1, 1].every((side) => [-half, 0, half].some((t) => {
      const px = x + fz * side * off + fx * t, pz = z - fx * side * off + fz * t;
      const c = this.physics.resolveCircle(px, pz, 1.4);
      return Math.hypot(c.x - px, c.z - pz) > 0.1;
    }));
  }

  // OSM draws a fence straight across drives and footpaths: cut a gate where a lane or a path crosses it
  _gates(ax, az, bx, bz) {
    const L = Math.hypot(bx - ax, bz - az), dx = bx - ax, dz = bz - az, cuts = [];
    const scan = (lines, half) => {
      for (const p of lines) {
        for (let i = 1; i < p.length; i++) {
          const ex = p[i][0] - p[i - 1][0], ez = p[i][1] - p[i - 1][1], den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-6) continue;
          const wx = p[i - 1][0] - ax, wz = p[i - 1][1] - az;
          const t = (wx * ez - wz * ex) / den, u = (wx * dz - wz * dx) / den;
          if (t > -half / L && t < 1 + half / L && u >= 0 && u <= 1) cuts.push([t * L - half, t * L + half]);
        }
      }
    };
    scan((this.data.lanes || []).map((l) => l.pts || []), 2.8);
    scan(this.data.ped_paths || [], 1.4);
    cuts.sort((a, b) => a[0] - b[0]);
    const out = [];
    let s = 0;
    for (const [a, b] of cuts) { if (a > s) out.push([s, a]); s = Math.max(s, b); }
    if (s < L) out.push([s, L]);
    return out.filter(([a, b]) => b - a > 0.3).map(([a, b]) => [ax + (dx * a) / L, az + (dz * a) / L, ax + (dx * b) / L, az + (dz * b) / L]);
  }

  // --------------------------------------------------------------- parked cars
  _buildParkedCars() {
    const holder = new THREE.Group();
    holder.name = 'ParkedCars';
    this.root.add(holder);
    const parked = this.data.parked || [];
    if (!parked.length || !this.carLib.length) return;

    const nonBus = this.carLib.filter((c) => !c.isBus && !c.isExotic && !c.sign && c.farParts?.length);
    const pool = byShare(nonBus.length ? nonBus : this.carLib);
    // Spatial chunking (380m cells) cuts draw calls while culling distant parked cars cleanly
    const CELL = 380;
    const chunks = new Map();

    for (const p of parked) {
      const car = pool[this.rng.int(0, pool.length - 1)];
      const yaw = p[2] + (this.rng.next() < 0.15 ? Math.PI : 0);
      const paint = randomPaint(this.rng);
      // the player's bike starts at its yard spot (163, 38): room to get on and roll out
      if (Math.abs(p[0] - 163.2) < 2.6 && Math.abs(p[1] - 38.5) < 3) continue;
      if (this._plugsPassage(p[0], p[1], yaw, car)) { this.stats.parkedOnLane = (this.stats.parkedOnLane || 0) + 1; continue; }
      const cx = Math.floor(p[0] / CELL), cz = Math.floor(p[1] / CELL);
      const ck = `${cx},${cz}`;
      let ch = chunks.get(ck);
      if (!ch) {
        ch = { groups: new Map() };
        chunks.set(ck, ch);
      }
      if (!ch.groups.has(car.name)) ch.groups.set(car.name, { car, xfs: [], cols: [] });
      const grp = ch.groups.get(car.name);
      grp.xfs.push(seat(this.physics, car, p[0], p[1], yaw));
      grp.cols.push(new THREE.Color().setRGB(paint[0], paint[1], paint[2], THREE.SRGBColorSpace));
      (grp.boxes ??= []).push(this.physics.addBox(p[0], p[1], car.width || 1.85, car.length || 4.5, yaw, car.height || 1.5));
    }

    // Full model to 70 m, a 72-triangle painted silhouette to 300 m, nothing beyond (fog).
    const sh = getCarShadowParts();
    const shadowPart = { geometry: sh.geo, material: sh.mat };
    const byCar = new Map();
    for (const ch of chunks.values()) {
      for (const { car, xfs, cols, boxes } of ch.groups.values()) {
        let g = byCar.get(car.name);
        if (!g) { g = { car, xfs: [], cols: [], boxes: [] }; byCar.set(car.name, g); }
        g.xfs.push(...xfs); g.cols.push(...cols); g.boxes.push(...boxes);
      }
    }
    for (const { car, xfs, cols, boxes } of byCar.values()) {
      const proxy = makeCarProxy(car.length || 4.6, car.width || 1.82, car.height || 1.46), M = new Float32Array(xfs.length * 16), C = new Float32Array(xfs.length * 3);
      xfs.forEach((m, i) => { m.toArray(M, i * 16); cols[i].toArray(C, i * 3); });
      this.lodSets.push(new Field(holder, `Parked_${car.name}`, M, [
        ...(car.levels || [{ parts: car.farParts, maxDist: 70 }]).map((l) => ({ ...l, parts: [...l.parts, { ...shadowPart, cast: false }] })),
        { parts: [proxy, shadowPart], maxDist: 300 },
      ], { colors: C, step: 3, view: true }));
      // one that is hit moves (impact.js): its place in the field
      const field = this.lodSets.at(-1), pk = { car, tint: (i, c) => c.fromArray(C, i * 3), dye: (i, c) => { c.toArray(C, i * 3); field._x = 1e9; }, put: (i, m) => { m.toArray(M, i * 16); field._x = 1e9; } };
      boxes.forEach((b, i) => { b.pk = pk; b.pi = i; });
    }
    this.stats.parked = parked.length;
  }

  // ------------------------------------------------------------------ fences
  _buildFences() {
    const holder = new THREE.Group();
    holder.name = 'Fences';
    this.root.add(holder);
    const posts = [];
    const rails = [];
    const hedges = [];
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const sc = new THREE.Vector3();

    for (const f of this.data.fences || []) {
      const pts = f.pts || [];
      const kind = String(f.k);
      for (let i = 0; i < pts.length - 1; i++) {
        for (const [ax, az, bx, bz] of this._gates(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])) {
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 0.2) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L;
        const yaw = Math.atan2(dx, dz);
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        q.setFromAxisAngle(up, yaw);
        if (kind === 'hedge') {
          hedges.push([ax, az, bx, bz]);
          continue;
        }
        const h = kind === 'fence' ? 1.6 : 2.2;
        const n = Math.ceil(L / 0.35);
        for (let k = 0; k < n; k++) {
          const px = ax + dx * ((k * L) / n);
          const pz = az + dz * ((k * L) / n);
          const w = k % 5 === 0 ? 1.8 : 1.0;
          posts.push(new THREE.Matrix4().compose(pos.set(px, SIDEWALK_Y + h * 0.5, pz), new THREE.Quaternion(), sc.set(w, h, w)));
        }
        for (const ry of [0.12, h - 0.1]) {
          rails.push(new THREE.Matrix4().compose(pos.set(mx, SIDEWALK_Y + ry, mz), q, sc.set(1, 1, L)));
        }
        this.physics.addBox(mx, mz, 0.12, L, yaw, h);
        }
      }
    }
    this.lodSets.push(new InstanceLodSet(holder, 'FencePosts', posts, [{ parts: [{ geometry: new THREE.BoxGeometry(0.06, 1, 0.06), material: this.mats.iron }], maxDist: 150 }], { cell: 200 }));
    this._spawnInstanced(holder, 'FenceRails', new THREE.BoxGeometry(0.04, 0.04, 1), this.mats.iron, rails, false);
    this.hedgeRuns = hedges;
    if (hedges.length) this.lodSets.push(hedgeField(holder, 'Hedges', hedges, SIDEWALK_Y, LITE_GLASS));
  }

  // --------------------------------------------------------------- landmarks
  // landmark.json "lods" + "lod_dist_m" -> THREE.LOD (files next to the model), else the model alone
  // away: distance to the start. Levels that only show nearer than that are left for later: node.userData.later()
  async _loadLandmarkNode(lm, away = 0) {
    const lods = Array.isArray(lm.lods) ? lm.lods : [];
    if (lods.length < 2) { const { scene } = await this.gltfLoader.loadAsync(lm.url); return PHONE ? own(scene) : scene; }
    const dir = lm.url.slice(0, lm.url.lastIndexOf('/') + 1);
    const dist = Array.isArray(lm.lod_dist_m) ? lm.lod_dist_m : [0, 220, 600];
    const from = (i) => Number(dist[i] ?? i * 300), one = (i) => this.gltfLoader.loadAsync(dir + lods[i]).then((g) => (PHONE ? own(g.scene) : g.scene));
    const all = lods.map((_, i) => i), seen = all.findLast((i) => from(i) <= away) ?? 0;
    // a phone starts with the one model that is seen from the start; the finer and the lighter ones come when the player is on the way to them
    const later = all.filter((i) => (PHONE ? i !== seen : i + 1 < lods.length && from(i + 1) < away - 150)), now = all.filter((i) => !later.includes(i));
    const scenes = await Promise.all(now.map(one));
    const lod = new THREE.LOD();
    scenes.forEach((sc, i) => lod.addLevel(sc, from(now[i])));
    lod.name = `LM_${lm.name}`;
    const add = async (i, dress) => { const sc = await one(i); dress(sc); if (PHONE) trim(sc); await this.prime?.(sc); lod.addLevel(sc, from(i)); return sc; };
    // on a phone a level lives only in its own ring (150 m wider on each side) and is given back outside: streamLandmarks
    const lead = (m) => Math.min(150, 40 + m / 2);          // a level shown only within 30 m is not worth fetching from 180
    const ring = (i) => ({ min: i ? from(i) - lead(from(i)) : 0, r: i + 1 < lods.length ? from(i + 1) + lead(from(i + 1)) : LANDMARK_R, near: from(i), load: (dress) => add(i, dress), drop: (sc) => { const k = lod.levels.findIndex((l) => l.object === sc); if (k < 0 || lod.levels.length < 2) return false; lod.levels.splice(k, 1); discard(sc); if (lod.levels.length === 1) lod.levels[0].object.visible = true; return true; } });
    if (PHONE) lod.userData.later = all.map((i) => ({ ...ring(i), sc: i === seen ? scenes[0] : null }));
    else if (later.length) lod.userData.later =
      [{ load: async (dress) => { for (const i of later.reverse()) await add(i, dress); } }];
    return lod;
  }

  // one landmark at a time, nearest first. On a phone the levels that are not seen from here are given back, and finer ones come only while there is room
  streamLandmarks(x, z) {
    for (let i = this.landHere.length; i--;) {
      const { p, drop } = this.landHere[i], d = Math.hypot(p.x - x, p.z - z);
      if ((d > p.r + 150 || d < p.min - 150) && drop()) { this.landHere.splice(i, 1); this.pendingLandmarks.push(p); }
    }
    if (this._streaming || !this.pendingLandmarks.length) return;
    const full = !room(0.95), over = !room(1.1);      // what stands right here comes even when it is tight
    let best = -1, bd = Infinity;
    this.pendingLandmarks.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z), k = d + (d < p.near ? 500 : 0); if (d < (p.r ?? LANDMARK_R) && d >= (p.min ?? 0) && k < bd && !(p.min !== undefined && full && (over || d > 250))) { bd = k; best = i; } });
    if (best < 0) return;
    this._streaming = true;
    this.pendingLandmarks.splice(best, 1)[0].put().finally(() => { this._streaming = false; this.streamLandmarks(x, z); });   // then the next one: somebody who stands still must not look at stand-ins
  }

  async _buildLandmarks(lmById) {
    const holder = new THREE.Group();
    holder.name = 'Landmarks';
    this.root.add(holder);

    if (new URLSearchParams(window.location.search).get('heroes') !== 's5') {
      for (const [id, lm] of [...lmById]) {
        if (['history_museum', 'manas_monument', 'state_flagpole'].includes(lm.name)) lmById.delete(id);
      }
    }
    const now = [];
    // 1. Drop-in hand-built landmarks (Ala-Too cinema, Artists' House, ..., the city group); context ring included
    for (const b of [...this.data.buildings, ...(this.data.ctx_buildings || [])]) {
      const id = Number(b.id);
      if (!lmById.has(id)) continue;
      const lm = lmById.get(id);
      if (/^chuy_arcade_/.test(lm.name) && new URLSearchParams(window.location.search).get('arcade') !== '0') {   // built from code (src/arcade.js)
        holder.add(buildArcade(b.outer, lm.name.endsWith('west'), this.shared, this.physics));
        this.stats.landmarks++; this.stats.landmarksList.push(lm.name);
        continue;
      }
      const place = { circus: buildCircus, victory_memorial: buildVictory }[lm.name];   // built from code with the ground round them
      if (place && new URLSearchParams(window.location.search).get('places') !== '0') { place(this, holder); continue; }
      if (lm.name === 'agroprom') {
        holder.add(buildAgroprom(this.shared, this.physics));
        this.stats.landmarks++; this.stats.landmarksList.push(lm.name);
        continue;
      }
      if (HEROES && lm.name === 'white_house') whiteHouseYard(this, holder);
      if (HEROES && lm.name === 'opera_ballet') operaGroup(this, holder, heroWash(lm.name));
      if (lm.name === 'tsum_aichurek') this._hasTsumHero = true;
      const [lx, lz] = b.outer[0], st = (this.data.uptown || PHONE) && this.data.start, away = st ? Math.hypot(lx - st.x, lz - st.z) : 0;
      const put = async () => {
      try {
        const node = await this._loadLandmarkNode(lm, away);
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of b.outer) {
          minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
          minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
        }
        const ab = new THREE.Box3().setFromObject(node);
        const size = new THREE.Vector3();
        ab.getSize(size);
        let sc = 1.0;
        if (lm.fit !== false) {
          sc = (maxX - minX + (maxZ - minZ)) / Math.max(0.1, size.x + size.z);
        }
        node.scale.setScalar(sc);
        node.rotation.y = ((lm.yaw_deg || 0) * Math.PI) / 180;
        node.position.set((minX + maxX) * 0.5, Number(b.base) + SIDEWALK_Y, (minZ + maxZ) * 0.5);
        const dress = (root) => {
          boostTexAniso(root, this.maxAniso);
          root.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            for (const m of [o.material].flat()) if (/^shop_interior/.test(m?.name || '')) shopInterior(m, this.shared);
            if (HEROES && lm.name === 'opera_ballet' && o.material?.name === 'opera_trim') { node.updateMatrixWorld(true); root.updateMatrixWorld(true); sinkBlock(o, root === node || root.parent ? o.matrixWorld : node.matrixWorld.clone().multiply(o.matrixWorld)); }
            if (HEROES) heroSign(o, this.shared);
            if (HEROES && heroSkin(lm.name, o, this.shared, node.position.y)) return;
            const pane = HEROES && !LITE_GLASS && o.material?.name ? heroRooms(lm.name, o.material) : null;
            if (/glass/.test(o.material?.name || '') && !/stained|panel/.test(o.material.name) && !o.material.map && !LITE_GLASS) {
              const own = root === node || root.parent;   // a detailed copy that comes later is not in the scene yet
              o.updateWorldMatrix(true, false); if (windowRooms(o, own ? 1 : sc, own ? node.position.y : 0)) windowGlass(o.material, this.shared, pane ? pane.trade : !/opera|drama|krsu|museum|white_house|cinema/.test(lm.name));
            }
            if (!LITE_GLASS) for (const m of [o.material].flat()) if (m && !/glass|screen|sign|shop_interior/i.test(m.name || '')) weathered(m, node.position.y, HEROES ? heroWash(lm.name) : '', this.shared);
            if (lm.name === 'tsum_aichurek') {
              this._hasTsumHero = true;
              this._scrMat ||= createLedScreenMaterial(this.shared);
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              if (mats.some((m) => /led_screen/i.test(m?.name || ''))) {
                o.material = this._scrMat;
              }
            }
          });
        };
        dress(node); if (PHONE) trim(node);
        for (const { r, min, near, load, drop, sc } of node.userData.later || []) {
          const here = (was) => { if (drop) this.landHere.push({ p, drop: () => drop(was) }); };
          const p = { x: lx, z: lz, r, min, near, put: () => load(dress).then(here).catch((e) => console.warn('Landmark detail failed', lm.name, e)) };
          if (sc) here(sc); else this.pendingLandmarks.push(p);
        }
        if (lm.name === 'tsum_aichurek' && this._screenMeshes) {
          for (const sm of this._screenMeshes) sm.visible = false;
        }
        holder.add(node);
        this.stats.landmarks++;
        this.stats.landmarksList.push(lm.name);
      } catch (err) {
        console.warn('Landmark load failed', lm.name, err);
      }
      };
      this.physics.addBuildingPoly(b.outer, Number(b.base), Number(b.top));
      // big city: models near the start now, the others when the player comes within LANDMARK_R
      if (away < (CAM_SHOT || PHONE || lm.lods?.length > 1 ? LANDMARK_R : START_R)) now.push(put());
      else this.pendingLandmarks.push({ x: lx, z: lz, put });
    }
    await Promise.all(now);
    await buildSights(this, holder);

    const granite = new THREE.MeshStandardMaterial({ color: 0x4d1c17, roughness: 0.35, metalness: 0.1 });
    const greyGranite = new THREE.MeshStandardMaterial({ color: 0x6b6663, roughness: 0.45 });
    this._buildDomes(holder);
    this._buildRoofExtras(holder);
    if (ALATOO) await buildAlaToo(this, holder); else this._buildSouthFountain(holder, greyGranite);

    // 1b. Point landmarks (OSM nodes with "pos": Manas, state flagpole) from web-three/assets/landmarks
    // Founder: the square keeps the old museum, flag and Manas; the S5 square heroes only with ?heroes=s5
    const OLD_HEROES = new URLSearchParams(window.location.search).get('heroes') !== 's5';
    for (const lm of lmById.values()) {
      if (!Array.isArray(lm.pos) || OLD_HEROES) continue;
      try {
        const gltf = await this.gltfLoader.loadAsync(lm.url);
        const node = gltf.scene;
        node.rotation.y = ((lm.yaw_deg || 0) * Math.PI) / 180;
        node.position.set(Number(lm.pos[0]), SIDEWALK_Y, Number(lm.pos[1]));
        boostTexAniso(node, this.maxAniso);
        node.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          if (lm.name === 'tsum_aichurek') {
            this._hasTsumHero = true;
            this._scrMat ||= createLedScreenMaterial(this.shared);
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            if (mats.some((m) => /led_screen/i.test(m?.name || ''))) {
              o.material = this._scrMat;
            }
          }
        });
        if (lm.name === 'tsum_aichurek' && this._screenMeshes) {
          for (const sm of this._screenMeshes) sm.visible = false;
        }
        holder.add(node);
        this.stats.landmarks++;
        this.stats.landmarksList.push(lm.name);
      } catch (err) {
        console.warn('Point landmark load failed', lm.name, err);
      }
    }
    // the S5 heroes replace the procedural museum+flag (2) and Manas (3); ?heroes=old brings those back
    const s5Museum = !OLD_HEROES && lmById.has(36823758);
    const s5Manas = !OLD_HEROES && lmById.has(283552642);

    // 2. State History Museum + 45m Kyrgyz Flag + honour-guard booths
    for (const lb of this.data.buildings) {
      if (s5Museum || Number(lb.id) !== 36823758) continue;
      if (ALATOO) { holder.add(buildMuseum(lb.outer, this.shared, this.physics)); this.stats.landmarks++; continue; }
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of lb.outer) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
      }
      const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
      const sc = (maxX - minX + (maxZ - minZ)) * 0.5 / 51.7;
      try {
        const gltf = await this.gltfLoader.loadAsync('/assets/ready/bishkek_hero_history_museum/bishkek_hero_history_museum_lod0.glb');
        const mus = gltf.scene;
        boostTexAniso(mus, this.maxAniso);
        mus.position.set(cx, SIDEWALK_Y, cz);
        mus.scale.setScalar(sc);
        mus.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            if (o.material && o.material.color) {
              o.material = o.material.clone();
              o.material.color.multiply(new THREE.Color(0.97, 0.96, 0.93));
              o.material.roughness = Math.max(o.material.roughness ?? 0.5, 0.55);
            }
          }
        });
        holder.add(mus);
        this.physics.addBuildingPoly(lb.outer, Number(lb.base), Number(lb.top));
        this.stats.landmarks++;
      } catch (e) { console.warn('Museum load failed', e); }

      const fp = new THREE.Vector3(cx, SIDEWALK_Y, maxZ + 20.0);
      this._box(holder, [9, 0.45, 9], [fp.x, fp.y + 0.22, fp.z], greyGranite, true);
      this._box(holder, [5.6, 0.6, 5.6], [fp.x, fp.y + 0.75, fp.z], granite, true);
      const chrome = new THREE.MeshStandardMaterial({ color: 0xd6dbe6, metalness: 0.9, roughness: 0.18 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.24, 45.0, 14), chrome);
      pole.position.set(fp.x, fp.y + 23.5, fp.z);
      pole.castShadow = true;
      holder.add(pole);
      this.physics.addCircle(fp.x, fp.z, 0.5, 8.0);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(12.0, 7.2, 24, 14), createKyrgyzFlagMaterial(this.shared));
      flag.position.set(fp.x + 6.1, fp.y + 41.5, fp.z);
      holder.add(flag);

      const glass = new THREE.MeshStandardMaterial({ color: 0xa6cce8, transparent: true, opacity: 0.4, roughness: 0.08 });
      for (const gx of [-3.8, 3.8]) {
        this._box(holder, [1.5, 0.18, 1.5], [fp.x + gx, fp.y + 0.45, fp.z + 3.4], granite, false);
        this._box(holder, [1.3, 2.35, 1.3], [fp.x + gx, fp.y + 1.71, fp.z + 3.4], glass, true);
      }
    }

    if (s5Manas || ALATOO) return;  // S5 Manas monument placed in 1b
    // 3. Manas equestrian bronze on red-granite stepped stele
    const mbase = new THREE.Vector3(MANAS_POS[0], SIDEWALK_Y, MANAS_POS[2]);
    const steleMat = granite.clone();
    steleMat.color.setRGB(0.22, 0.10, 0.085);
    let y = 0;
    for (const [s, h] of [[20, 0.3], [17, 0.3], [14, 0.3]]) {
      this._box(holder, [s, h, s], [mbase.x, mbase.y + y + h * 0.5, mbase.z], greyGranite, true);
      y += h;
    }
    // one tapered granite block: upright on the statue side, the long slope in front (it was nine stacked steps)
    const H = 13.95, stele = new THREE.BoxGeometry(8.5, H, 5.2, 1, 9, 1).toNonIndexed();
    const sp = stele.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const k = sp.getY(i) / H + 0.5, w = 1 + (3.4 / 5.2 - 1) * k;
      sp.setXYZ(i, sp.getX(i) > 0 ? 4.25 - 4.9 * k : -4.25, sp.getY(i), sp.getZ(i) * w);
    }
    stele.computeVertexNormals();
    const sm = new THREE.Mesh(stele, steleMat);
    sm.position.set(mbase.x, mbase.y + y + H * 0.5, mbase.z);
    sm.castShadow = sm.receiveShadow = true;
    holder.add(sm);
    this.physics.addBox(mbase.x, mbase.z, 8.5, 5.2, 0, mbase.y + y + H);
    y += H;
    this._box(holder, [4.2, 0.35, 3.8], [mbase.x - 2.4, mbase.y + y + 0.17, mbase.z], greyGranite, true);
    y += 0.35;
    try {
      const gltf = await this.gltfLoader.loadAsync('/assets/ready/bishkek_manas_equestrian_hero/bishkek_manas_equestrian_hero_lod0.glb');
      const m = gltf.scene;
      m.position.set(mbase.x - 2.4, mbase.y + y, mbase.z);
      m.rotation.y = Math.PI * 0.5;
      m.scale.setScalar(1.1);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      holder.add(m);
      this.stats.landmarks++;
    } catch { /* ignore */ }
  }

  _box(parent, size, pos, mat, collide, yaw = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.y = yaw;
    m.castShadow = collide;
    m.receiveShadow = true;
    parent.add(m);
    if (collide) this.physics.addBox(pos[0], pos[2], size[0], size[2], yaw, pos[1] + size[1] * 0.5);
    return m;
  }

  _buildDomes(holder) {
    const gold = new THREE.MeshStandardMaterial({ color: 0xdca347, metalness: 0.9, roughness: 0.28 });
    const white = new THREE.MeshStandardMaterial({ color: 0xebe8e0, roughness: 0.8 });
    const whiteGeos = [];
    const goldGeos = [];
    const pushGeo = (list, geo, pos, scale = null) => {
      if (scale) geo.scale(scale[0], scale[1], scale[2]);
      geo.translate(pos[0], pos[1], pos[2]);
      list.push(geo);
    };
    for (const lst of [this.data.buildings, this.data.ctx_buildings || []]) {
      for (const b of lst) {
        if (!b.dome || this.replacedIds?.has(Number(b.id))) continue;   // a hand-built model brings its own dome
        const [dx, dz, r] = b.dome;
        const top = Number(b.top);
        pushGeo(whiteGeos, new THREE.CylinderGeometry(r * 0.95, r, r * 0.9, 20), [dx, top + r * 0.45, dz]);
        pushGeo(goldGeos, new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), [dx, top + r * 0.9, dz], [1, 1.05, 1]);
        pushGeo(goldGeos, new THREE.CylinderGeometry(0.03, 0.12, r * 0.7, 8), [dx, top + r * 0.9 + r * 1.05 + r * 0.35, dz]);
      }
    }
    if (whiteGeos.length) {
      const m = new THREE.Mesh(mergeGeos(whiteGeos), white);
      m.receiveShadow = true;
      holder.add(m);
    }
    if (goldGeos.length) {
      const m = new THREE.Mesh(mergeGeos(goldGeos), gold);
      m.receiveShadow = true;
      holder.add(m);
    }
  }

  _buildRoofExtras(holder) {
    const mats = {
      metal: new THREE.MeshStandardMaterial({ color: 0x9ea3a8, roughness: 0.4, metalness: 0.8 }),
      ribM: new THREE.MeshStandardMaterial({ color: 0x80858a, roughness: 0.45, metalness: 0.8 }),
      white: new THREE.MeshStandardMaterial({ color: 0xe0e0db, roughness: 0.6 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x141a1f, roughness: 0.08, metalness: 0.6 }),
      solar: new THREE.MeshStandardMaterial({ color: 0x121a33, roughness: 0.15, metalness: 0.5 }),
      hvac: new THREE.MeshStandardMaterial({ color: 0xbdbfbd, roughness: 0.5, metalness: 0.4 }),
    };
    const buckets = { metal: [], ribM: [], white: [], glass: [], solar: [], hvac: [] };
    const _eul = new THREE.Euler(0, 0, 0, 'YXZ');
    const _mat = new THREE.Matrix4();
    const _q = new THREE.Quaternion();
    const _one = new THREE.Vector3(1, 1, 1);

    for (const b of this.data.buildings) {
      if (!b.roof_extra) continue;
      const kind = String(b.roof_extra);
      const o = b.outer;
      let best = 0, ux = 1, uz = 0;
      for (let i = 0; i < o.length; i++) {
        const a = o[i], c = o[(i + 1) % o.length];
        const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (l > best) { best = l; ux = (c[0] - a[0]) / l; uz = (c[1] - a[1]) / l; }
      }
      const zx = -uz, zz = ux;
      let lx0 = Infinity, lx1 = -Infinity, lz0 = Infinity, lz1 = -Infinity;
      for (const p of o) {
        const lx = p[0] * ux + p[1] * uz;
        const lz = p[0] * zx + p[1] * zz;
        lx0 = Math.min(lx0, lx); lx1 = Math.max(lx1, lx);
        lz0 = Math.min(lz0, lz); lz1 = Math.max(lz1, lz);
      }
      const L = lx1 - lx0, W = lz1 - lz0;
      const top = Number(b.top) - 0.9;
      const yaw = Math.atan2(-uz, ux);
      const at = (fx, fz, y) => {
        const wx = ux * (lx0 + fx * L) + zx * (lz0 + fz * W);
        const wz = uz * (lx0 + fx * L) + zz * (lz0 + fz * W);
        return [wx, top + y, wz];
      };
      const add = (geo, key, pos, rotX = 0, rotZ = 0) => {
        _eul.set(rotX, yaw, rotZ);
        _q.setFromEuler(_eul);
        _mat.compose(new THREE.Vector3(pos[0], pos[1], pos[2]), _q, _one);
        geo.applyMatrix4(_mat);
        buckets[key].push(geo);
      };
      if (kind === 'tsum') {
        const vr = Math.min(W * 0.22, 9.0);
        const vl = L * 0.55;
        add(new THREE.CylinderGeometry(vr, vr, vl, 24), 'metal', at(0.55, 0.5, 0), 0, Math.PI * 0.5);
        const nRib = Math.floor(vl / 3.0);
        for (let k = 0; k <= nRib; k++) {
          const lx = 0.55 + (k / nRib - 0.5) * (vl / L);
          add(new THREE.TorusGeometry(vr + 0.09, 0.09, 6, 24), 'ribM', at(lx, 0.5, 0), 0, Math.PI * 0.5);
        }
        add(new THREE.BoxGeometry(vl, 0.35, 1.6), 'glass', at(0.55, 0.5, vr + 0.05));
        for (const e of [-1, 1]) {
          add(new THREE.CylinderGeometry(vr, vr, 0.3, 24), 'white', at(0.55 + (e * vl * 0.5) / L, 0.5, 0), 0, Math.PI * 0.5);
        }
        const pw = L * 0.18, pd = W * 0.55, ph = 4.2;
        const pc = at(0.12, 0.45, ph * 0.5);
        add(new THREE.BoxGeometry(pw - 0.6, ph - 0.4, pd - 0.6), 'glass', pc);
        add(new THREE.BoxGeometry(pw, 0.5, pd), 'white', at(0.12, 0.45, ph - 0.25));
        for (let r = 0; r < 4; r++) {
          for (let k = 0; k < 6; k++) {
            add(new THREE.BoxGeometry(1.7, 0.06, 1.1), 'solar', at(0.86 + (k - 2.5) * 0.022, 0.2 + r * 0.18, 0.7), Math.PI / 6, 0);
          }
        }
      } else {
        for (let k = 0; k < 6; k++) {
          const hp = at(0.2 + k * 0.12, 0.25 + (k % 2) * 0.45, 1.0);
          add(new THREE.BoxGeometry(4.0, 2.0, 2.4), 'hvac', hp);
          add(new THREE.CylinderGeometry(0.7, 0.7, 0.1, 12), 'glass', at(0.2 + k * 0.12, 0.25 + (k % 2) * 0.45, 2.02));
        }
        add(new THREE.BoxGeometry(9.0, 3.6, 6.0), 'white', at(0.55, 0.75, 1.8));
        add(new THREE.BoxGeometry(9.1, 1.2, 6.1), 'glass', at(0.55, 0.75, 2.4));
      }
    }
    for (const [k, list] of Object.entries(buckets)) {
      if (!list.length) continue;
      const m = new THREE.Mesh(mergeGeos(list), mats[k]);
      m.receiveShadow = true;
      holder.add(m);
    }
  }

  _buildSouthFountain(holder, stone) {
    const cx = 1.0, cy = SIDEWALK_Y, cz = 118.0, R = 10.0;
    const waterMat = this.mats.water;
    const soil = new THREE.MeshStandardMaterial({ color: 0x2b211a, roughness: 1.0 });
    const kerb = new THREE.MeshStandardMaterial({ color: 0x736d64, roughness: 0.78 });
    const green = new THREE.MeshStandardMaterial({ color: 0x2f431e, roughness: 0.94 });
    const pot = new THREE.MeshStandardMaterial({ color: 0x7c756b, roughness: 0.82 }); // muted travertine stone (kills neon orange cylinders!)
    const bronze = new THREE.MeshStandardMaterial({ color: 0x6e5435, metalness: 0.72, roughness: 0.38 });
    const mats = { stone, waterMat, soil, kerb, green, pot, bronze };
    const buckets = { stone: [], waterMat: [], soil: [], kerb: [], green: [], pot: [], bronze: [] };
    const _up = new THREE.Vector3(0, 1, 0);
    const _q = new THREE.Quaternion();
    const _one = new THREE.Vector3(1, 1, 1);
    const _mat = new THREE.Matrix4();
    const pushGeo = (key, geo, pos, yaw = 0, rotX = 0) => {
      if (rotX) geo.rotateX(rotX);
      _q.setFromAxisAngle(_up, yaw);
      _mat.compose(new THREE.Vector3(pos[0], pos[1], pos[2]), _q, _one);
      geo.applyMatrix4(_mat);
      buckets[key].push(geo);
    };
    const pushBox = (key, size, pos, collide = false, yaw = 0) => {
      pushGeo(key, new THREE.BoxGeometry(size[0], size[1], size[2]), pos, yaw);
      if (collide) this.physics.addBox(pos[0], pos[2], size[0], size[2], yaw, pos[1] + size[1] * 0.5);
    };

    pushGeo('stone', new THREE.CylinderGeometry(R, R + 0.15, 0.42, 40), [cx, cy + 0.21, cz]);
    pushGeo('waterMat', new THREE.CylinderGeometry(R - 0.52, R - 0.52, 0.04, 40), [cx, cy + 0.435, cz]);
    for (const rr of [6.5, 3.5]) {
      pushGeo('stone', new THREE.TorusGeometry(rr - 0.09, 0.09, 6, 40), [cx, cy + 0.46, cz], 0, Math.PI * 0.5);
    }
    // Solid pedestal seated flush above water plane (fixes black center triangle artifact!)
    pushGeo('stone', new THREE.CylinderGeometry(1.15, 0.85, 0.55, 20), [cx, cy + 0.68, cz]);
    pushGeo('stone', new THREE.CylinderGeometry(1.6, 0.7, 0.42, 20), [cx, cy + 1.12, cz]);
    this.physics.addCircle(cx, cz, R, 0.7);

    // 8 Kyrgyz-horn ornament flowerbeds with muted stone curbs (no safety-orange lollipop spheres!)
    const bedPiece = (ang, lx, lz, sx, sz) => {
      const px = cx + Math.sin(ang) * lz + Math.cos(ang) * lx;
      const pz = cz + Math.cos(ang) * lz - Math.sin(ang) * lx;
      pushBox('kerb', [sx, 0.24, sz], [px, cy + 0.12, pz], false, ang);
      pushBox('soil', [sx - 0.4, 0.06, sz - 0.4], [px, cy + 0.25, pz], false, ang);
      pushBox('green', [Math.max(sx - 1.8, 0.4), 0.30, Math.max(sz - 1.8, 0.4)], [px, cy + 0.39, pz], false, ang);
    };
    for (let i = 0; i < 8; i++) {
      const ang = i * Math.PI * 0.25 + Math.PI * 0.125;
      const r0 = i % 2 === 1 ? 15.0 : 17.0;
      bedPiece(ang, 0, r0 + 4.0, 2.6, 9.0);
      bedPiece(ang, 3.0, r0 + 7.2, 6.0, 2.6);
      bedPiece(ang, 4.7, r0 + 5.2, 2.6, 3.2);
      const px = cx + Math.sin(ang) * (r0 - 1.2);
      const pz = cz + Math.cos(ang) * (r0 - 1.2);
      // Save real civic flower planter transform instead of empty bare dirt drum
      if (!this._fountainBowlXf) this._fountainBowlXf = [];
      _q.setFromAxisAngle(_up, ang);
      this._fountainBowlXf.push(new THREE.Matrix4().compose(new THREE.Vector3(px, cy, pz), _q, new THREE.Vector3(1.55, 1.2, 1.55)));
    }

    // Side bronze-umbrella fountains
    for (const sx of [-45, 45]) {
      const fx = cx + sx;
      pushBox('stone', [16, 0.4, 46], [fx, cy + 0.2, cz], true);
      for (const k of [-1, 0, 1]) {
        const bc = cz + k * 15;
        pushBox('waterMat', [13, 0.04, 12.6], [fx, cy + 0.42, bc], false);
        for (const [jx, jz] of [[-3.4, -3.3], [3.4, -3.3], [-3.4, 3.3], [3.4, 3.3]]) {
          pushGeo('bronze', new THREE.CylinderGeometry(0.06, 0.09, 1.1, 8), [fx + jx, cy + 0.95, bc + jz]);
          pushGeo('bronze', new THREE.CylinderGeometry(1.1, 0.15, 0.35, 14), [fx + jx, cy + 1.6, bc + jz]);
        }
      }
    }
    for (const [k, list] of Object.entries(buckets)) {
      if (!list.length) continue;
      const m = new THREE.Mesh(mergeGeos(list), mats[k]);
      m.castShadow = k === 'stone' || k === 'bronze';
      m.receiveShadow = true;
      holder.add(m);
    }

    // GPU-animated Ala-Too fountain upward water spray jets (1 draw call, 0 CPU!)
    const jetOrigin = [];
    const jetPhase = [];
    const jetHeight = [];
    const pushJet = (ox, oy, oz, h, count) => {
      for (let i = 0; i < count; i++) {
        jetOrigin.push(ox + (Math.random() - 0.5) * 0.25, oy, oz + (Math.random() - 0.5) * 0.25);
        jetPhase.push(Math.random(), (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.4);
        jetHeight.push(h * (0.75 + Math.random() * 0.45));
      }
    };
    pushJet(cx, cy + 1.32, cz, 3.8, 120);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pushJet(cx + Math.cos(a) * 5.0, cy + 0.48, cz + Math.sin(a) * 5.0, 2.1, 18);
    }
    for (const sx of [-45, 45]) {
      for (const k of [-1, 0, 1]) {
        for (const [jx, jz] of [[-3.4, -3.3], [3.4, -3.3], [-3.4, 3.3], [3.4, 3.3]]) {
          pushJet(cx + sx + jx, cy + 1.75, cz + k * 15 + jz, 1.35, 10);
        }
      }
    }
    const jetGeo = new THREE.BufferGeometry();
    jetGeo.setAttribute('position', new THREE.Float32BufferAttribute(jetOrigin, 3));
    jetGeo.setAttribute('aJet', new THREE.Float32BufferAttribute(jetPhase, 3));
    jetGeo.setAttribute('aH', new THREE.Float32BufferAttribute(jetHeight, 1));
    const jetMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.shared.uTime },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uTime;
        attribute vec3 aJet;
        attribute float aH;
        varying float vA;
        void main() {
          float t = fract(uTime * 0.85 + aJet.x);
          vec3 p = position;
          p.y += aH * (4.0 * t * (1.0 - t));
          p.xz += aJet.yz * t * 1.15;
          vA = (1.0 - t) * 0.72;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 1.5, 5.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          gl_FragColor = vec4(0.86, 0.94, 1.0, vA * smoothstep(0.5, 0.1, r));
        }
      `,
    });
    const jets = new THREE.Points(jetGeo, jetMat);
    jets.frustumCulled = false;
    holder.add(jets);
  }

  // ----------------------------------------------------------- facade details
  _buildFacadeDetails() {
    const holder = new THREE.Group();
    holder.name = 'FacadeDetails';
    this.root.add(holder);

    // Shop signs atlas (filtered away from replaced landmarks!)
    const rows = Number(this.data.sign_rows || 0);
    const tex = this.texPack.shopSigns;
    if (rows > 0 && tex) {
      this.signMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.0,
        roughness: 0.35,
      });
      const sideMat = new THREE.MeshStandardMaterial({ color: 0x2e2e30, metalness: 0.6, roughness: 0.45 });
      const frontBuf = new MeshBuf();
      const sideBuf = new MeshBuf();
      const grid = this.data.sign_grid || [1, rows];
      const cols = grid[0], per = grid[1];
      for (const sg of this.data.shop_signs || []) {
        const [px, pz, yaw, w, py, h, row] = sg;
        if (this._nearLandmark(px, pz)) continue;
        const bx = Math.cos(yaw), bz = -Math.sin(yaw);
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const ex = bx * w * 0.5, ez = bz * w * 0.5;
        const ey = h * 0.5;
        const cx = px + fx * 0.16, cz = pz + fz * 0.16;
        const gc = Math.floor(row / per);
        const gr = row % per;
        const u0 = gc / cols, u1 = (gc + 1) / cols;
        const v0 = gr / per, v1 = (gr + 1) / per;
        frontBuf.quad(
          [cx - ex, py - ey, cz - ez], [cx + ex, py - ey, cz + ez],
          [cx + ex, py + ey, cz + ez], [cx - ex, py + ey, cz - ez],
          [fx, 0, fz], [bx, 0, bz],
          [u0, v1], [u1, v1], [u1, v0], [u0, v0],
        );
        sideBuf.quad(
          [cx + ex, py - ey, cz + ez], [px + ex, py - ey, pz + ez],
          [px + ex, py + ey, pz + ez], [cx + ex, py + ey, cz + ez],
          [bx, 0, bz], [fx, 0, fz], [0, 0], [1, 0], [1, 1], [0, 1],
        );
        sideBuf.quad(
          [px - ex, py - ey, pz - ez], [cx - ex, py - ey, cz - ez],
          [cx - ex, py + ey, cz - ez], [px - ex, py + ey, pz - ez],
          [-bx, 0, -bz], [fx, 0, fz], [0, 0], [1, 0], [1, 1], [0, 1],
        );
        sideBuf.quad(
          [cx - ex, py + ey, cz - ez], [cx + ex, py + ey, cz + ez],
          [px + ex, py + ey, pz + ez], [px - ex, py + ey, pz - ez],
          [0, 1, 0], [bx, 0, bz], [0, 0], [1, 0], [1, 1], [0, 1],
        );
      }
      this._addMeshBuf(frontBuf, this.signMat, 'ShopSigns', holder, false);
      this._addMeshBuf(sideBuf, sideMat, 'ShopSignBoxes', holder, true);
    }

    // Entrances (steps, steel door, intercom, concrete canopy, lamp)
    const conc = new THREE.MeshStandardMaterial({ color: 0xb8b3a8, roughness: 0.9 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x382417, metalness: 0.55, roughness: 0.45 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0d0d0e });
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffe6b3, emissive: 0xffd18c, emissiveIntensity: 1.5 });
    const stepXfs = [], step2Xfs = [], doorXfs = [], canopyXfs = [], lampXfs = [], interXfs = [];
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);

    for (const d of this.data.doors || []) {
      if (this.town?.has(d.house) || this._nearLandmark(d.x, d.z) || hidesDoor(this.data, d)) continue;
      const ox = -Math.sin(d.yaw), oz = -Math.cos(d.yaw);
      const wx = d.x - ox * 1.6, wz = d.z - oz * 1.6;
      if (!this._wallNear(wx, wz, 0.9)) continue;   // the house of this door is not on the map: no porch in the middle of the pavement
      const yaw = Math.atan2(ox, oz);
      const bx = Math.cos(yaw), bz = -Math.sin(yaw);
      q.setFromAxisAngle(up, yaw);
      stepXfs.push(new THREE.Matrix4().compose(new THREE.Vector3(wx + ox * 0.75, SIDEWALK_Y + 0.08, wz + oz * 0.75), q, one));
      step2Xfs.push(new THREE.Matrix4().compose(new THREE.Vector3(wx + ox * 0.5, SIDEWALK_Y + 0.24, wz + oz * 0.5), q, one));
      doorXfs.push(new THREE.Matrix4().compose(new THREE.Vector3(wx + ox * 0.04, SIDEWALK_Y + 1.37, wz + oz * 0.04), q, one));
      interXfs.push(new THREE.Matrix4().compose(new THREE.Vector3(wx + ox * 0.04 + bx * 0.75, SIDEWALK_Y + 1.55, wz + oz * 0.04 + bz * 0.75), q, one));
      canopyXfs.push(new THREE.Matrix4().compose(new THREE.Vector3(wx + ox * 0.7, SIDEWALK_Y + 2.95, wz + oz * 0.7), q, one));
      lampXfs.push(new THREE.Matrix4().compose(new THREE.Vector3(wx + ox * 0.12, SIDEWALK_Y + 2.75, wz + oz * 0.12), q, one));
    }
    this._spawnInstanced(holder, 'DoorSteps1', new THREE.BoxGeometry(2.2, 0.16, 1.5), conc, stepXfs, false);
    this._spawnInstanced(holder, 'DoorSteps2', new THREE.BoxGeometry(2.0, 0.16, 1.0), conc, step2Xfs, false);
    this._spawnInstanced(holder, 'Doors', new THREE.BoxGeometry(1.05, 2.1, 0.07), doorMat, doorXfs, false);
    this._spawnInstanced(holder, 'DoorIntercoms', new THREE.BoxGeometry(0.14, 0.24, 0.05), dark, interXfs, false);
    this._spawnInstanced(holder, 'DoorCanopies', new THREE.BoxGeometry(2.4, 0.12, 1.4), conc, canopyXfs, true);
    this._spawnInstanced(holder, 'DoorLamps', new THREE.BoxGeometry(0.22, 0.08, 0.12), lampM, lampXfs, false);

    // Drainpipes at convex corners
    const pipeXfs = [];
    for (const bld of this.data.buildings) {
      const H = bld.top - bld.base;
      if (H > 35 || H < 4 || this.town?.has(bld) || HARDCODED_LANDMARK_IDS.has(Number(bld.id)) || bld.type === 'glass') continue;
      const o = bld.outer;
      for (let i = 0; i < o.length; i++) {
        const p0 = o[(i - 1 + o.length) % o.length];
        const p1 = o[i];
        const p2 = o[(i + 1) % o.length];
        if (this._nearLandmark(p1[0], p1[1])) continue;
        const l1 = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]);
        const l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        if (l1 < 5 || l2 < 5) continue;
        const bx = -((p0[0] - p1[0]) / l1 + (p2[0] - p1[0]) / l2);
        const bz = -((p0[1] - p1[1]) / l1 + (p2[1] - p1[1]) / l2);
        const bl = Math.hypot(bx, bz) || 1;
        const px = p1[0] + (bx / bl) * 0.22;
        const pz = p1[1] + (bz / bl) * 0.22;
        const top = bld.top - 0.3;
        pipeXfs.push(new THREE.Matrix4().compose(new THREE.Vector3(px, (top + SIDEWALK_Y) * 0.5, pz), new THREE.Quaternion(), new THREE.Vector3(1, top - SIDEWALK_Y, 1)));
      }
    }
    this._spawnInstanced(holder, 'Drainpipes', new THREE.CylinderGeometry(0.055, 0.055, 1, 6), new THREE.MeshStandardMaterial({ color: 0x858787, metalness: 0.7, roughness: 0.5 }), pipeXfs, false);
  }

  _dishGeo() {
    const parts = [];
    const sph = new THREE.SphereGeometry(0.45, 12, 4, 0, Math.PI * 2, 0, Math.PI * 0.5);
    sph.scale(1, 0.45, 1);
    sph.rotateX((-55 * Math.PI) / 180);
    sph.translate(0, 1.0, 0);
    parts.push(sph);
    const p1 = new THREE.BoxGeometry(0.05, 1.0, 0.05); p1.translate(0, 0.5, 0.08); parts.push(p1);
    const p2 = new THREE.BoxGeometry(0.03, 0.03, 0.55); p2.translate(0, 1.05, -0.3); parts.push(p2);
    const p3 = new THREE.BoxGeometry(0.08, 0.1, 0.08); p3.translate(0, 1.1, -0.55); parts.push(p3);
    return mergeGeos(parts);
  }

  _mastGeo() {
    const parts = [[[0.05, 3.6, 0.05], [0, 1.8, 0]]];
    for (let k = 0; k < 5; k++) parts.push([[1.6 - k * 0.22, 0.025, 0.025], [0, 2.4 + k * 0.28, 0]]);
    parts.push([[0.02, 0.02, 1.4], [0, 2.95, 0]]);
    return mergeSimpleBoxes(parts);
  }

  // --------------------------------------------------------------- mountains
  async _buildMountains() {
    try {
      this.root.add(await buildMountains((u, o) => loadTex(this.texLoader, u, o), this.shared, this.scene));
    } catch (err) {
      console.warn('Ala-Too range missing', err);
    }
    if (ALATOO && SKYLINE) { this.root.add(buildFoothills(this.shared)); buildSites(this, worldMat(this.shared, 'site', { vertexColors: true, roughness: 0.8 }, 'diffuseColor.rgb *= 0.88 + 0.2 * vnoise(vW.xz * 0.7 + vW.y * 0.9);')); }
  }

  // --------------------------------------------------------- dynamic updates
  setNight(f) {
    this.shared.uNight.value = f;
    if (this.signMat) this.signMat.emissiveIntensity = f * 1.6;
    if (this.squareGlobeMat) this.squareGlobeMat.emissiveIntensity = f * 4.0;
    for (const pl of this.lampPool) { pl.visible = steadyLamps.on || f > 0.5; if (f <= 0.5) pl.intensity = 0; }
    (this.nightLamps ??= new NightLamps(this.scene)).update(this.lampSpots, f);
  }

  setWetness(w) {
    this.shared.uWetness.value = w;
    this.matteGround();
  }

  // Puddles need the full material; dry or snowy ground does not
  matteGround() {
    const snow = this.shared.uSnow.value > 0.5, dry = this.shared.uWetness.value < 0.2 || snow, thaw = snow && this.shared.uThaw.value > 0.5;   // a thawed road shines
    if (!this.groundMeshes) {
      this.groundMeshes = [];
      this.scene.traverse((o) => { if (o.isMesh && /^chuy-(ground|asphalt)/.test(o.material.customProgramCacheKey?.() || '')) this.groundMeshes.push([o, o.material]); });
    }
    if (dry === this._dry && thaw === this._thaw) return;
    this._dry = dry; this._thaw = thaw;
    const twins = this.matteTwins ??= new Map();
    for (const [o, full] of this.groundMeshes) {
      if (!twins.has(full)) twins.set(full, matte(full, /asphalt/.test(full.customProgramCacheKey()) ? 0.11 : 0.07));
      o.material = dry && !(thaw && /asphalt/.test(full.customProgramCacheKey())) ? twins.get(full) : full;
    }
  }

  // Position the 10 nearest street-lamp PointLights around the player at night + distance-gate tree shadows & parked cars
  // Re-bucket every distance-LOD set around (x, z): the camera, or the player focus in play.
  updateLod(p) {
    if (this.eye) fieldEye(this.eye);
    tick(performance.now());
    for (const set of this.lodSets) set.update(p.x, p.z, undefined, p.y);
    if (PHONE && this.live) this.streamLandmarks(p.x, p.z);   // on the big map uptown.js asks for them
    if (!this.inner) return;
    for (const m of this.inner) m.visible = Math.hypot(p.x - m.geometry.boundingSphere.center.x, p.z - m.geometry.boundingSphere.center.z) < 700 + m.geometry.boundingSphere.radius;
  }

  updateNightLights(focusPos) {
    if (this.shared.uNight.value < 0.45) return;
    this.nightLamps?.update(this.lampSpots, 1);   // districts load on approach and bring their lamps
    const near = [];
    for (const s of this.lampSpots) {
      const dx = s.x - focusPos.x;
      const dz = s.z - focusPos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 85 * 85 && !s.off) near.push({ d2, s });
    }
    near.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < this.lampPool.length; i++) {
      const pl = this.lampPool[i];
      if (i < near.length) {
        const s = near[i].s;
        pl.position.set(s.x, s.y, s.z);
        pl.color.setHex(s.color);
        pl.intensity = s.intensity * 0.8 * this.shared.uNight.value;
      } else {
        pl.intensity = 0;   // stays visible: a changed light count makes three.js rebuild every material
      }
    }
  }
}
