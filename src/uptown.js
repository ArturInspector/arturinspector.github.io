import { ALATOO } from './alatoo.js';
import { skylineData } from './skyline.js';
import { uploadPictures } from './pictures.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, hash2, makeRng, FX_CFG } from './config.js';
import { MeshBuf } from './meshBuf.js';
import { createGroundMaterial, createAsphaltMaterial, NOISE_GLSL } from './shaders.js';
import { footprintObb } from './typicalHouses.js';
import { makeCarProxy } from './instanceLod.js';
import { randomPaint, getCarShadowParts } from './cars.js';
import { seat } from './chassis.js';
import { Field, putXf } from './field.js';
import { buildPolytech } from './polytech.js';
import { buildPrivateHouses } from './privateHouses.js';
import { buildPublicHouses } from './publicHouses.js';
import { buildYards } from './yards.js';
import { subdivide, densify, height } from './terrain.js';
import { AlaArcha, inGorge } from './alaarcha.js';
import { loadSmall, applySmall, buildSmallHouses } from './smallHouses.js';
import { buildOutskirts, loadOutskirts, plantGaps } from './outskirts.js';
import { dropTwins, prepareTown, uptownOwner } from './uptownOwner.js';
import { buildRivers, buildStreetThings } from './rivers.js';
import { buildMagistral } from './magistral.js';
import { clearParked } from './parking.js';
import { thinZebrasFlat } from './streetPaint.js';
import { kickScooter } from './overhead.js';
import { applyPlan } from './yardPlan.js';
import { buildLots } from './yardParking.js';
import { detailMaterial } from './detailKit.js';
import { YARD_TREES, WINTER, WINTER_GLSL, winterUniforms } from './lawn.js';
import { bareTrees } from './bareTrees.js';
import { buildShops } from './shops.js';
import { WinterYard } from './winterYard.js';
import { SnowBanks } from './snowBanks.js';
import { CHAIKHANA, buildChaikhana } from './chaikhana.js';
import { ASIA_TOWER, buildAsiaTower } from './asiaTower.js';
import { VEFA, prepareVefa, buildVefa } from './vefa.js';
import { DK, prepareDk, buildDk } from './dk.js';
import { loadBrands, prepareBrands, buildBrands } from './brands.js';
import { openFences, dropSigns } from './shopFronts.js';
import { Underpass } from './underpass.js';
import { ERK_ON, STATION_ID, prepareErkindik, buildErkindik } from './erkindik.js';
import { installRealYard, treeShade } from './realYard.js';

// The city "above" the Chuy strip, up to the microdistricts (data: scripts/build_uptown.py).
//   mergeBuildings()  before CityBuilder.build: footprints join ctx_buildings, so flats become sovietHouses
//   build()           after it: ground tiles, private houses, trees, lamps, parked cars, fences, railway, Polytech
//   mergeGraph()      before traffic / navigator / orders: lanes, sidewalks, signals, stops, pickups, doors, names
const URL_ROOT = '/web-assets/uptown/';
const TREE_NEAR = 140;      // m: real trees inside, impostors outside (cut in the impostor's vertex shader)

// kerbs of the old strip as open runs, without the frame of its map: there the blocks are cut off, no street runs along it
function stripKerbs(rings) {
  const all = rings.flatMap((g) => g.outer), out = [], lim = [0, 1].map((k) => [Math.min(...all.map((p) => p[k])), Math.max(...all.map((p) => p[k]))]);
  const frame = (a, b) => [0, 1].some((k) => lim[k].some((v) => Math.abs(a[k] - v) < 0.1 && Math.abs(b[k] - v) < 0.1));
  for (const g of rings) for (const r of [g.outer, ...(g.holes || [])]) {
    let run = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      if (frame(a, b)) { if (run.length) out.push({ p: run, flip: true }); run = []; continue; }
      if (!run.length) run.push(...a);
      run.push(...b);
    }
    if (run.length) out.push({ p: run, flip: true });
  }
  return out;
}

export const PLACES = {
  vokzal: { label: 'Вокзал', x: 176, z: 1190, cam: [[178, 7, 1262], [172, 9, 1380]] },
  politech: { label: 'Политех', x: -1428, z: 3487, cam: [[-1398, 3.2, 3490], [-1341, 8.5, 3486.6]] },
  vefa: { label: 'Вефа', x: 560, z: 2090, cam: [[556, 6, 2176], [512, 13, 2126]] },
  mkr12: { label: '12-й микрорайон', x: 2596, z: 7087, cam: [[2560, 4, 7150], [2650, 9, 7030]] },
  alaarcha: { label: 'Ала-Арча', x: -1601, z: 7600, cam: [[-1692, 3, 9600], [-1653, 14, 9760]] },
  mkr: { label: '7-й микрорайон', x: 1080, z: 5060, cam: [[1010, 26, 4850], [1230, 6, 5140]] },
  podezd: { label: 'Подъезд', x: 2184, z: 6647, cam: [[2184, 4, 6660], [2184, 6, 6640]] },      // ?at=podezd: on foot before a street door (podezd.js)
};

async function fetchData(name = 'uptown.json.gz') {
  const res = await fetch(`${URL_ROOT}${name}`);
  if (!res.ok) throw new Error(`uptown data: HTTP ${res.status}`);
  // some hosts serve .gz with Content-Encoding: gzip, then the browser has already unpacked it
  const buf = await res.arrayBuffer();
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] !== 0x1f || h[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(buf));
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

const CAM_SHOT = new URLSearchParams(globalThis.location?.search).has('cam');
const NEAR_ZONE = 700;   // m from the start: ground maps of the zones nearer than this are there before the start button
const BLANK = { splat: 'rgb(0,127,0)', aux: 'rgb(255,255,5)' };   // the commonest pixel of the maps

function flatGeo(v0, idx0, y) {
  const [v, idx] = subdivide(v0, idx0);
  const n = v.length / 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(v);
  for (let i = 0; i < n; i++) { pos[i * 3] = v[i * 2]; pos[i * 3 + 1] = y; pos[i * 3 + 2] = v[i * 2 + 1]; nor[i * 3 + 1] = 1; }
  // face up whatever the winding of the source polygon
  for (let k = 0; k < idx.length; k += 3) {
    const [a, b, c] = [idx[k] * 2, idx[k + 1] * 2, idx[k + 2] * 2];
    if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]) > 0) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// snow on up-facing sides + optional corrugated-sheet ribs along instance x
function tin(mat, shared, ribs = false) {
  mat.customProgramCacheKey = () => `uptown-tin-${ribs}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUp;\nvarying float vRib;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vUp = objectNormal.y;
vRib = ${ribs ? 'position.x * length(instanceMatrix[0].xyz)' : 'uv.x'};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vUp;\nvarying float vRib;')
      .replace('#include <color_fragment>', `#include <color_fragment>
float _rw = fwidth(vRib);
diffuseColor.rgb *= 1.0 - ${ribs ? '0.34' : '0.22'} * smoothstep(0.35, 0.05, abs(fract(vRib / ${ribs ? '0.2' : '0.45'}) - 0.5)) * smoothstep(0.12, 0.03, _rw);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.54, 0.60), uSnow * smoothstep(0.3, 0.6, vUp));`);
  };
  return mat;
}

// one paint quad, cut along its long side so that it follows the relief like the road under it
function paint(mb, q, i, y) {
  const P = [0, 2, 4, 6].map((k) => [q[i + k], q[i + k + 1]]);
  if (Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) < Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1])) P.push(P.shift());
  const [A, B, C, D] = P, n = Math.ceil(Math.max(Math.hypot(B[0] - A[0], B[1] - A[1]), Math.hypot(C[0] - D[0], C[1] - D[1])) / 30) || 1;
  const at = (p, r, t) => [p[0] + (r[0] - p[0]) * t, y, p[1] + (r[1] - p[1]) * t];
  for (let k = 0; k < n; k++) mb.quad(at(A, B, k / n), at(A, B, (k + 1) / n), at(D, C, (k + 1) / n), at(D, C, k / n), [0, 1, 0], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
}

export class Uptown {
  static async load() {
    const u = new Uptown();
    const plan = FX_CFG.details ? Promise.all(['yard_plan', 'yard_roads'].map((n) => fetch(`${URL_ROOT}${n}.json`).then((r) => (r.ok ? r.json() : null), () => null))) : null;
    let kerb;
    [u.d, u.brands, u.small, kerb] = await Promise.all([fetchData(), loadBrands(), loadSmall(), fetchData('kerb.json.gz').catch(() => ({ cars: [], scooters: [] }))]);
    u.d.scooters = kerb.scooters;
    clearParked(u.d);
    if (plan) applyPlan(u.d, ...await plan);          // parkings and kinds of the yards; it counts the cars of the city data, so before the kerb rows
    for (const p of kerb.cars) u.d.parked.push(p);     // rows of cars along the streets, see scripts/kerb_parking.py
    thinZebrasFlat(u.d);
    u.under = new Underpass(u.d.underpass);
    for (const p of u.under.ped) u.d.ped_paths.push(Object.assign(p, { low: true }));
    u.gorge = new AlaArcha();
    u.d.lanes.push(...u.gorge.lanes);
    u.d.street_pts.push(...u.gorge.streetPts);
    return u;
  }

  inRect(x, z) { const [x0, z0, x1, z1] = this.d.rect; return x > x0 && x < x1 && z > z0 && z < z1; }

  mergeBuildings(data) {
    if (ALATOO) { const all = this.d.buildings; this.d.buildings = skylineData(all); const left = new Set(this.d.buildings); dropSigns(this.d, all.filter((b) => !left.has(b))); }
    // a 14-storey block that OSM knows only as an outline (the generator guessed two floors)
    // and the teahouse across the street from the shop
    if (FX_CFG.yard) { const find = (id) => this.d.buildings.find((b) => Number(b.id) === id); this.tower = find(ASIA_TOWER); this.teahouse = find(CHAIKHANA); this.vefa = find(VEFA); if (this.vefa) prepareVefa(this.d); this.dk = find(DK); if (this.dk) prepareDk(this.d, this.brands); this.d.handmade = [this.tower, this.teahouse, this.vefa, this.dk, ERK_ON && find(STATION_ID)].filter(Boolean); this.d.buildings = this.d.buildings.filter((b) => !this.d.handmade.includes(b)); data.ctx_buildings = (data.ctx_buildings || []).filter((b) => Number(b.id) !== ASIA_TOWER && Number(b.id) !== CHAIKHANA && Number(b.id) !== VEFA && Number(b.id) !== DK && !(ERK_ON && Number(b.id) === STATION_ID)); }
    applySmall(this.d, this.small);
    prepareBrands(this.d, this.brands); openFences(this.d, this.brands?.gaps);
    prepareErkindik(data, this.d);
    for (const b of this.d.buildings) b.up = 1;
    const ids = new Set(this.d.buildings.map((b) => Number(b.id)));
    data.ctx_buildings = (data.ctx_buildings || []).filter((b) => !ids.has(Number(b.id)) && !this.inRect(b.outer[0][0], b.outer[0][1])).concat(this.d.buildings);
    data.ctx_trees = (data.ctx_trees || []).filter((t) => !this.inRect(t[0], t[1]));
    if (new URLSearchParams(location.search).get('town') === '0') return;       // ?town=0: the old houses of the centre
    { const twins = new Set(dropTwins(data)); if (twins.size) this.d.buildings = this.d.buildings.filter((b) => !twins.has(b)); }
    prepareTown(data);
  }

  mergeGraph(data) {
    const u = this.d;
    for (const [i, next] of u.lane_links) data.lanes[i].next = [...(data.lanes[i].next || []), ...next];
    for (const k of ['lanes', 'ped_paths', 'junctions', 'crossings', 'bus_stops', 'pickups', 'doors', 'street_pts']) {
      data[k] ??= [];
      for (const v of u[k]) data[k].push(v);
    }
    this.gorge.link(data.lanes);
    data.uptown_map = { url: `${URL_ROOT}map.png`, rect: u.rect, road: this.gorge.streetPts };
  }

  // ?at=politech: start there (car in the kerb lane, player beside it)
  spawnAt(data, id) {
    const p = PLACES[id];
    if (!p) return;
    let best = null, bd = Infinity;
    for (const l of this.d.lanes) {
      for (let i = 1; i < l.pts.length; i++) {
        const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / L2));
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t, d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d < bd) { bd = d; best = { x, z, yaw: Math.atan2(bx - ax, bz - az) }; }
      }
    }
    // right-hand side of the heading (x east, z south)
    const rx = -Math.cos(best.yaw), rz = Math.sin(best.yaw);
    Object.assign(data.spawn, { x: best.x + rx * 5, z: best.z + rz * 5, car_x: best.x, car_z: best.z, yaw: best.yaw });
  }

  // seasons change while the camera stands still
  // after the start button: ground maps of the far zones, one by one
  async loadLate(renderer) {
    const L = new THREE.TextureLoader();
    for (const [t, name] of this.late.splice(0)) {
      try {
        const img = (await L.loadAsync(URL_ROOT + name)).image;
        t.dispose();   // the blank one had another size
        t.source = new THREE.Source(img); t.needsUpdate = true;
        await uploadPictures(renderer, [t]);
      } catch (e) { console.warn('ground map', name, e); }
    }
  }

  seasonChanged(p) {
    if (!this.treeField) return;
    this._season();
    this.update(p.x, p.z);
  }

  _season() {
    if (!this.bare) return;
    const w = this.b.shared.uSnow.value > 0.5;
    this.bare.holder.visible = w; this.leafy.visible = !w; if (this.b.leafyTown) this.b.leafyTown.visible = !w;
  }

  async build(builder, data) {
    this.b = builder;
    this.start = CAM_SHOT ? null : data.start; this.late = [];
    if (FX_CFG.yard) this.d.parked = this.d.parked.filter((p) => Math.hypot(p[0] - WINTER.drain[0], p[1] - WINTER.drain[1]) > 6 && !WINTER.cars.some((c) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 4.5)).concat(WINTER.cars);
    this.root = new THREE.Group();
    this.root.name = 'Uptown';
    builder.root.add(this.root);
    this.fields = [];
    this.tiles = [];
    this.rng = makeRng(52703994);
    const outer = loadOutskirts();
    await this._ground();
    buildRivers(this);
    const own = { private: [], public: [], small: [] };
    for (const h of this.d.buildings) {
      const o = builder.typicalIds.has(Number(h.id)) || builder.replacedCtx?.has(Number(h.id)) ? null : uptownOwner(h);
      if (o) own[o].push(h);
    }
    for (const h of builder.town) own[uptownOwner(h)].push(h);
    this._roofs(new Set(own.private));
    await buildPrivateHouses(this, own.private);
    await buildPublicHouses(this, own.public);
    if (this.tower) buildAsiaTower(this, this.tower);
    if (this.vefa) buildVefa(this);
    if (this.dk) await buildDk(this);
    await buildErkindik(this);
    if (this.teahouse) buildChaikhana(this, this.teahouse);
    if (FX_CFG.yard) await buildShops(this);
    this.signTex = await buildBrands(this, this.brands);   // small shops: shopFronts.js, after build()
    buildSmallHouses(this, own.small, this.signTex);
    const around = { root: this.root, shared: builder.shared, physics: builder.physics, buildings: builder.data?.ctx_buildings ?? [], city: this.d, rect: this.d.rect, osm: await outer, streetPts: data.street_pts };
    plantGaps(around);
    builder.stats.outskirts = this.outskirts = buildOutskirts(around);
    this._trees();
    this._lamps();
    this._scooters();
    this._cars();
    this._fences();
    this._hedges();
    buildYards(this);
    if (this.d.lots) builder.stats.lots = buildLots(this, detailMaterial(builder.shared));
    await this._stops();
    buildStreetThings(this);
    buildMagistral(this);
    this._rails();
    this._far();
    await this.gorge.build(this);
    buildPolytech(this.root, builder);
    const runs = this.tiles.flatMap((t) => t.src.kerb.map((p) => ({ p })));
    runs.push(...stripKerbs(data.block_rings || []));
    this.banks = new SnowBanks(this.root, builder.shared, runs, [...(data.crossings || []), ...(this.d.crossings || [])], this.d.parked);
    builder.lodSets.push(this);
    builder.stats.uptown = { buildings: this.d.buildings.length, trees: this.d.trees.length, parked: this.d.parked.length };
  }

  // After the last consumer has run: drop the source data and the CPU copies of static geometry (the GPU has its own).
  release(data) {
    this.d = { rect: this.d.rect, lanes: this.d.lanes };
    for (const t of this.tiles) t.src = null;
    data.ctx_buildings = [];
    const drop = function () { this.array = null; };
    for (const root of [this.root, ...['ContextBuildings', 'Buildings', 'Landmarks', 'AlaTooRange'].map((n) => this.b.root.getObjectByName(n))]) {
      root?.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.geometry.isInstancedBufferGeometry) return;
        const g = o.geometry;
        if (Object.values(g.attributes).some((at) => at.usage === THREE.DynamicDrawUsage)) return;      // written every frame (the flag): it needs its arrays
        if (!g.boundingSphere) g.computeBoundingSphere();
        for (const at of [...Object.values(g.attributes), g.index]) if (at?.isBufferAttribute && at.usage === THREE.StaticDrawUsage) at.onUpload(drop);
      });
    }
  }

  update(x, z, _step, y = 0) {
    for (const f of this.fields) f.update(x, z);
    this.banks?.update(x, z);
    const low = y < 30;   // from the street the ground over 1.4 km away is behind the houses
    if (low === this._low && Math.abs(x - this._tx) < 20 && Math.abs(z - this._tz) < 20) return;
    this._tx = x; this._tz = z; this._low = low;
    this.b.streamLandmarks(x, z);
    this.outskirts?.update(x, z, low);
    // street furniture of the Chuy strip is whole-map instancing: off when the strip is out of sight
    this._strip ??= ['StreetFurniture', 'RoadHardware', 'FacadeDetails', 'EdgeDressing', 'SegmentLayouts', 'Fences'].map((n) => this.b.scene.getObjectByName(n)).filter(Boolean);
    const near = z < this.d.rect[1] + 420;
    for (const g of this._strip) g.visible = near;
    for (const t of this.townTiles ? [...this.tiles, ...this.townTiles.values()] : this.tiles) {
      const d = Math.hypot(Math.max(0, Math.abs(x - t.cx) - t.hx), Math.max(0, Math.abs(z - t.cz) - t.hz));
      const hill = t.cz + t.hz > 320;   // raised ground (terrain.js) shows over the roofs
      for (const [m, far] of t.meshes) m.visible = d < (low && !hill && far > 1e8 ? 1400 : far);
    }
  }

  async _ground() {
    const b = this.b, u = this.d;
    const [nx, nz, zw, zh] = u.zones, [x0, z0] = u.rect;
    const L = new THREE.TextureLoader();
    const load = async (n) => {
      const t = await L.loadAsync(URL_ROOT + n);
      t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
      return t;
    };
    const lane = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    lane.needsUpdate = true;
    const zone = {};
    await Promise.all(Array.from({ length: nx * nz }, async (_, k) => {
      const i = k % nx, j = Math.floor(k / nx), key = `${i}${j}`;
      const s = this.start, away = s ? Math.hypot(Math.max(x0 + i * zw - s.x, 0, s.x - x0 - (i + 1) * zw), Math.max(z0 + j * zh - s.z, 0, s.z - z0 - (j + 1) * zh)) : 0;
      let splat, aux;
      if (away < NEAR_ZONE) [splat, aux] = await Promise.all([load(`splat_${key}.png`), load(`aux_${key}.png`)]);
      else {   // kilometres from the start: plain until late() brings the pictures, right after the start button
        [splat, aux] = [BLANK.splat, BLANK.aux].map((px) => {
          const t = new THREE.Texture(Object.assign(document.createElement('canvas'), { width: 1, height: 1 })), c = t.image.getContext('2d');
          c.fillStyle = px; c.fillRect(0, 0, 1, 1);
          t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true;
          return t;
        });
        this.late.push([splat, `splat_${key}.png`], [aux, `aux_${key}.png`]);
      }
      const pack = { ...b.groundTex, splat, aux, lane, real: FX_CFG.yard }, rect = [x0 + i * zw, z0 + j * zh, zw, zh];
      zone[key] = { splat, aux, rect, ground: createGroundMaterial(pack, rect, b.shared, false), road: createAsphaltMaterial(pack, rect, b.shared) };
    }));
    const [, , x1, z1] = u.rect, tx = (x1 - x0) / (nx * 3), tz = (z1 - z0) / (nz * 4);
    for (const [key, t] of Object.entries(u.tiles)) {
      const [ix, iz] = key.split('_').map(Number);
      const m = zone[`${Math.floor(ix / 3)}${Math.floor(iz / 4)}`];
      const tile = { cx: x0 + (ix + 0.5) * tx, cz: z0 + (iz + 0.5) * tz, hx: tx / 2, hz: tz / 2, meshes: [], src: t };
      const add = (geo, mat, name, far) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = name; mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        this.root.add(mesh);
        tile.meshes.push([mesh, far]);
      };
      tile.add = add;
      if (t.bi.length) add(flatGeo(t.bv, t.bi, SIDEWALK_Y), m.ground, 'UpBlocks', 1e9);
      if (t.ri.length) add(flatGeo(t.rv, t.ri, 0), m.road, 'UpRoads', 1e9);
      const kerb = new MeshBuf();
      for (const run0 of t.kerb) {
        const run = densify(run0);
        for (let i = 0, acc = 0; i + 3 < run.length; i += 2) {
          const ax = run[i], az = run[i + 1], bx = run[i + 2], bz = run[i + 3], len = Math.hypot(bx - ax, bz - az);
          if (len < 0.02) continue;
          kerb.quad([ax, 0, az], [bx, 0, bz], [bx, SIDEWALK_Y, bz], [ax, SIDEWALK_Y, az], [-(bz - az) / len, 0, (bx - ax) / len], [(bx - ax) / len, 0, (bz - az) / len],
            [acc, 0], [acc + len, 0], [acc + len, SIDEWALK_Y], [acc, SIDEWALK_Y]);
          acc += len;
        }
      }
      if (!kerb.isEmpty()) add(kerb.toGeometry(), this._kerbMat(), 'UpKerbs', 260);
      for (const [q, mat, name] of [[t.marks, b.mats.marking, 'UpPaint'], [t.marks_y, b.mats.markingYellow, 'UpPaintY']]) {
        const mb = new MeshBuf(), y = 0.025;
        for (let i = 0; i < q.length; i += 8) {
          paint(mb, q, i, y);
        }
        if (!mb.isEmpty()) add(mb.toGeometry(), mat, name, 420);
      }
      this.tiles.push(tile);
    }
    for (const [q, mat] of [[u.marks_e?.w, b.mats.marking], [u.marks_e?.y, b.mats.markingYellow]]) {     // streets east of the old strip
      const mb = new MeshBuf();
      for (let i = 0; i < (q?.length || 0); i += 8) paint(mb, q, i, 0.01);
      if (mb.isEmpty()) continue;
      const m = new THREE.Mesh(mb.toGeometry(), mat);
      m.name = 'UpPaintEast';
      this.root.add(m);
    }
    const rim = new MeshBuf();
    for (const w of u.water) {
      const m = new THREE.Mesh(flatGeo(w.v, w.i, -0.22), b.mats.water);
      m.name = 'UpWater';
      this.root.add(m);
      rim.ringWalls(w.outer, -0.6, SIDEWALK_Y, true, [0, 0], [1, 1, 1, 1], [0, 0, 0, 0], 0, false, false);
    }
    b._addMeshBuf(rim, b.mats.concrete, 'UpWaterRims', this.root, false);
    b.physics.loadGround({ block_rings: u.block_rings, water_rings: u.water });
    this.under.install(b.physics);
    const uz = Object.values(zone).find(({ rect: [a, c, w, h] }) => { const x = this.under.X(1450); return x > a && x < a + w && 1450 > c && 1450 < c + h; });
    this.under.build(this, uz);
    if (FX_CFG.yard) { installRealYard(this, zone); this.fields.push(new WinterYard(this, zone)); }
  }

  // the kerb is a single sheet: under the winter yard's relief it would stick out like a blade
  _kerbMat() {
    const src = this.b.mats.curb;
    if (!FX_CFG.yard) return src;
    if (this._kerb) return this._kerb;
    const m = this._kerb = src.clone();
    m.customProgramCacheKey = () => `uptown-kerb-${src.customProgramCacheKey?.() ?? ''}`;
    m.onBeforeCompile = (sh, r) => {
      src.onBeforeCompile?.call(src, sh, r);
      winterUniforms(sh.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vKerb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKerb = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${WINTER_GLSL}\nvarying vec2 vKerb;`).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (winterCut(vKerb)) discard;');
    };
    return m;
  }

  _tileAt(x, z) { return this.tiles.find((t) => Math.abs(x - t.cx) <= t.hx && Math.abs(z - t.cz) <= t.hz); }

  // the centre has no ground tiles here: its cottages are grouped by squares of 400 m
  _townTile(x, z) {
    const H = 200, i = Math.floor(x / 400), j = Math.floor(z / 400), k = `${i},${j}`, M = this.townTiles ??= new Map();
    let t = M.get(k);
    if (!t) M.set(k, t = { cx: (i + 0.5) * 400, cz: (j + 0.5) * 400, hx: H, hz: H, meshes: [], add: (geo, mat, name, far) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; this.root.add(m); t.meshes.push([m, far]); } });
    return t;
  }

  // pitched sheet-metal roofs of the private houses, one mesh per tile
  _roofs(skip) {
    const bufs = new Map();
    for (const h of this.d.buildings) {
      if (h.roof !== 'hip' || skip.has(h)) continue;
      const o = footprintObb(h.outer), t = this._tileAt(o.cx, o.cz);
      if (!t) continue;
      let a = bufs.get(t);
      if (!a) bufs.set(t, a = { pos: [], nor: [], uv: [], col: [] });
      const L = o.L / 2 + 0.45, D = o.D / 2 + 0.45, y = h.top - 0.1, H = Math.min(3.2, D * (0.42 + 0.25 * h.seed));
      const hip = h.id % 3 === 0 ? Math.min(D, L * 0.9) : 0;       // every third is hipped, the rest are gables
      const c = Math.cos(o.ang), s = Math.sin(o.ang), P = (u, v, w) => [o.cx + u * c - v * s, y + w, o.cz + u * s + v * c];
      const tri = (p, q, r, u0, u1, u2, col) => {
        let nx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), nz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        a.pos.push(...p, ...q, ...r);
        for (let k = 0; k < 3; k++) { a.nor.push(nx, ny, nz); a.col.push(...col); }
        a.uv.push(u0, 0, u1, 0, u2, 0);
      };
      const roof = h.roof_col.map((v) => v ** 2.2), wall = h.col.map((v) => (v * 0.92) ** 2.2);
      const r0 = P(-L + hip, 0, H), r1 = P(L - hip, 0, H), A = P(-L, -D, 0), B = P(L, -D, 0), C = P(L, D, 0), E = P(-L, D, 0);
      tri(A, r0, r1, -L, -L + hip, L - hip, roof); tri(A, r1, B, -L, L - hip, L, roof);
      tri(C, r1, r0, L, L - hip, -L + hip, roof); tri(C, r0, E, L, -L + hip, -L, roof);
      tri(E, r0, A, D, 0, -D, hip ? roof : wall); tri(B, r1, C, -D, 0, D, hip ? roof : wall);
    }
    const mat = tin(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide }), this.b.shared);
    for (const [t, a] of bufs) {
      const g = new THREE.BufferGeometry();
      for (const [k, n] of [['pos', 3], ['nor', 3], ['col', 3], ['uv', 2]]) g.setAttribute({ pos: 'position', nor: 'normal', col: 'color', uv: 'uv' }[k], new THREE.Float32BufferAttribute(a[k], n));
      t.add(g, mat, 'UpRoofs', 1800);
    }
  }

  // tex: 4 x 8 shop signs in the upper two thirds of the sheet (tools/brands/)
  _signs(tex) {
    if (!tex) return;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    mat.emissiveMap = mat.map;
    mat.emissive = new THREE.Color(1, 1, 1);
    mat.emissiveIntensity = 0;
    mat.onBeforeRender = () => { mat.emissiveIntensity = this.b.shared.uNight.value * 0.9; };
    for (const t of this.tiles) {
      const pos = [], nor = [], uv = [], idx = [];
      for (const [x, z, nx, nz, w, c] of t.src.signs) {
        if (c >= 100) continue;      // a brand: brands.js
        const h = w / 4.6, y = SIDEWALK_Y + 3.1, rx = nz * w / 2, rz = -nx * w / 2, n = pos.length / 3;    // r = viewer's right
        pos.push(x - rx, y, z - rz, x + rx, y, z + rz, x + rx, y + h, z + rz, x - rx, y + h, z - rz);
        for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
        const u0 = (c % 4) / 4, v1 = 1 - Math.floor(c / 4) / 12, dv = 1 / 12;
        uv.push(u0, v1 - dv, u0 + 0.25, v1 - dv, u0 + 0.25, v1, u0, v1);
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      t.add(g, mat, 'UpSigns', 260);
    }
  }

  _trees() {
    const P = this.b.treeProtos;   // [{ near, mid, far, h, r }] per kind, kept by CityBuilder._buildTrees
    const by = P.map(() => []), [cx0, , cx1, cz1] = this.d.rect;
    for (const t of FX_CFG.yard ? this.d.trees.filter(([x, z]) => { const a = x - WINTER.view[0], c = z - WINTER.view[1]; return !(a > 0 && a < 95 && c > -a * 0.27 - 2 && c < (a < 62 ? a * 0.42 + 3 : a * 0.10)); }).concat(YARD_TREES, WINTER.trees) : this.d.trees) {
      const [x, z, h, needle] = t, run = hash2(Math.floor(x / 90) * 1.7, Math.floor(z / 90) * 2.3), hh = hash2(x * 0.13, z * 0.11);
      let k = Math.min(2, Math.floor(hh * 3));
      if (needle === 1 || (!needle && run < 0.22)) k = 3 + Math.floor(hh * 1.99);          // poplar rows; they stand in for conifers too
      else if (h > 13.5 && hh > 0.82) k = 5;
      if (needle === 2 && FX_CFG.trees) k = 1;                         // old spreading ones are karagach
      if (t.length > 4) k = t[4];
      by[P[k] ? k : P.findIndex(Boolean)].push([x, z, k >= 3 && k < 5 ? h * 1.2 : h, needle === 2, t[5]]);
      this.b.physics.addCircle(x, z, 0.12 + h * 0.014, 5.0);
    }
    this.treeCut = { value: new THREE.Vector2(1e9, 1e9) };
    const farMats = new Map();
    const farMat = (src) => {
      if (farMats.has(src)) return farMats.get(src);
      const m = src.clone();
      m.customProgramCacheKey = () => `uptown-far-tree-${src.customProgramCacheKey?.() ?? ''}`;
      m.onBeforeCompile = (sh, r) => {
        src.onBeforeCompile?.call(src, sh, r);
        sh.uniforms.uCut = this.treeCut;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uCut;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
float _cd = distance(instanceMatrix[3].xz, uCut);
if (_cd <= ${TREE_NEAR.toFixed(1)} || _cd > 1100.0) transformed = vec3(0.0);`);
      };
      farMats.set(src, m);
      return m;
    };
    // near trees of every kind move together: one shared centre keeps the impostor cut exact
    const near = [], bare = [], leafy = this.leafy = new THREE.Group();
    leafy.name = 'LeafyTrees'; this.root.add(leafy);
    by.forEach((list, k) => {
      if (!list.length) return;
      const p = P[k], M = new Float32Array(list.length * 16);
      list.forEach(([x, z, h, wide, slim], i) => {
        const s = h / p.h, w = s * (0.88 + 0.3 * hash2(x, z)) * (slim || (wide ? 1.35 : 1));
        putXf(M, i, x, x > cx0 && x < cx1 && z < cz1 ? SIDEWALK_Y - 0.05 : -0.2, z, hash2(z, x) * 6.28, w, s, w);
      });
      const town = (this.b.townTrees || []).filter((t) => t.k === k), all = town.length ? new Float32Array(M.length + town.reduce((s, t) => s + t.M.length, 0)) : M;
      if (town.length) { all.set(M); let o = M.length; for (const t of town) { all.set(t.M, o); o += t.M.length; } }
      bare.push({ M: all, h: p.h, poplar: k >= 3 && k < 5 });
      near.push(new Field(leafy, `UpTree${k}`, M, [{ parts: p.near, maxDist: 45, castShadow: true }, { parts: p.mid, maxDist: TREE_NEAR }]));
      if (FX_CFG.yard) this.fields.push(treeShade(this, `UpTreeShade${k}`, M, this.b.shared, p.h, k >= 3 && k < 5 ? 1.7 : 5.2));
      // impostors: the ring 200-1100 m, the inner edge is cut exactly by the shader
      if (p.far) this.fields.push(new Field(leafy, `UpTreeFar${k}`, M, [{ parts: [{ geometry: p.far.geometry, material: farMat(p.far.material) }], maxDist: 1100 }], { step: 40 }));
    });
    this.treeField = { _x: 1e9, _z: 1e9, update: (x, z) => {
      const f = this.treeField;
      if (Math.hypot(x - f._x, z - f._z) < 5) return;
      f._x = x; f._z = z;
      for (const n of near) { n._x = 1e9; n.update(x, z); }
      this.treeCut.value.set(x, z);
    } };
    this.fields.push(this.treeField);
    if (FX_CFG.yard && this.b.renderer) { this.bare = bareTrees(this.root, this.b, bare); this.fields.push(this.bare); this._season(); }
  }

  _lamps() {
    const L = this.d.lamps, M = new Float32Array(L.length * 16);
    L.forEach(([x, z, yaw, big], i) => {
      putXf(M, i, x, SIDEWALK_Y, z, yaw);
      this.b.physics.addCircle(x, z, 0.18, 8.0);
      this.b.lampSpots.push({ x: x + Math.sin(yaw) * 1.9, y: SIDEWALK_Y + 7.2, z: z + Math.cos(yaw) * 1.9, color: big ? 0xf2ebdb : 0xffa84d, intensity: 28 });
    });
    this.fields.push(new Field(this.root, 'UpLamps', M, [{ parts: [this.b.lampProto], maxDist: 45, castShadow: true }, { parts: [this.b.lampProto], maxDist: 340 }], { step: 8 }));
  }

  // rental kick scooters, yellow and green, on their stands by the crossings
  _scooters() {
    const L = this.d.scooters || []; if (!L.length) return;
    const M = new Float32Array(L.length * 16), C = new Float32Array(L.length * 3), geometry = kickScooter(), material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 });
    L.forEach(([x, z, yaw, c], i) => { putXf(M, i, x, SIDEWALK_Y, z, yaw); C.set(c ? [0.40, 0.85, 0.06] : [1.0, 0.62, 0.03], i * 3); this.b.physics.addCircle(x, z, 0.22, 1.1); });
    this.fields.push(new Field(this.root, 'UpScooters', M, [{ parts: [{ geometry, material }], maxDist: 130, castShadow: true }], { step: 8, colors: C, tintAll: true }));
  }

  _cars() {
    const pool = this.b.carLib.filter((c) => !c.isBus && !c.isExotic && c.farParts?.length);
    if (!pool.length) return;
    const bag = pool.flatMap((c, k) => Array(c.share || 1).fill(k));
    const N = this.d.parked.length, all = new Float32Array(N * 16), col = new Float32Array(N * 3), by = pool.map(() => []), c = new THREE.Color();
    this.d.parked.forEach(([x, z, yaw0, hex, model], i) => {
      const r = bag[this.rng.int(0, bag.length - 1)], m = model ? pool.findIndex((q) => q.name === model) : -1, k = m < 0 ? r : m, yaw = yaw0 + (this.rng.next() < 0.15 && hex === undefined ? Math.PI : 0), p = randomPaint(this.rng), car = pool[k];
      seat(this.b.physics, car, x, z, yaw).toArray(all, i * 16);
      (hex === undefined ? c.setRGB(p[0], p[1], p[2], THREE.SRGBColorSpace) : c.setHex(hex)).toArray(col, i * 3);
      by[k].push(i);
      this.b.physics.addBox(x, z, car.width || 1.85, car.length || 4.5, yaw, car.height || 1.5);
    });
    const sh = getCarShadowParts(), own = [];
    pool.forEach((car, k) => {
      const M = new Float32Array(by[k].length * 16), C = new Float32Array(by[k].length * 3);
      by[k].forEach((i, j) => { M.set(all.subarray(i * 16, i * 16 + 16), j * 16); C.set(col.subarray(i * 3, i * 3 + 3), j * 3); });
      this.fields.push(new Field(this.root, `UpCar_${car.name}`, M, car.levels || [...(car.heroParts ? [{ parts: car.heroParts, maxDist: 24, castShadow: true }] : []), { parts: car.farParts.map((p) => ({ geometry: p.geometry, material: p.material })), maxDist: 60, castShadow: FX_CFG.yard }], { colors: C, step: 4, view: true }));
      own.push(this.fields.at(-1));
    });
    this.fields.push(new Field(this.root, 'UpCarShadow', all, [{ parts: [{ geometry: sh.geo, material: sh.mat }], maxDist: 140 }], { step: 8 }));
    // the fields above and this one must switch at the same place: same step, both start from the same first position
    this.fields.push(new Field(this.root, 'UpCarFar', all, [{ parts: [], maxDist: 60 }, { parts: [makeCarProxy()], maxDist: 260 }], { colors: col, step: 4, view: true }));
    // the ruts and drifts of a yard come later than its cars: put those on their wheels again
    const both = this.fields.slice(-2), ph = this.b.physics, m4 = new THREE.Matrix4();
    this.reseat = () => {
      let any = false;
      pool.forEach((car, k) => by[k].forEach((i, j) => {
        const [x, z] = [all[i * 16 + 12], all[i * 16 + 14]];
        if (ph.relief(x, z) === null) return;
        seat(ph, car, x, z, Math.atan2(all[i * 16 + 8], all[i * 16 + 10]), m4).toArray(all, i * 16);
        m4.toArray(own[k].mats, j * 16); any = true;
      }));
      if (any) for (const f of [...own, ...both]) f._x = 1e9;
    };
  }

  // sheet-metal fences with brick pillars along the private plots
  _fences() {
    const PAL = [0x2f4a3a, 0x4a2420, 0x55585a, 0x274060, 0x6d5a40, 0x7d7a70, 0x3a2a20, 0x8a8c88];
    const F = this.d.fences, M = new Float32Array(F.length * 16), K = new Float32Array(F.length * 16), C = new Float32Array(F.length * 3), c = new THREE.Color();
    F.forEach(([ax, az, bx, bz, k, h], i) => {
      const len = Math.hypot(bx - ax, bz - az), yaw = -Math.atan2(bz - az, bx - ax);
      putXf(M, i, (ax + bx) / 2, SIDEWALK_Y, (az + bz) / 2, yaw, len, h, 1);
      putXf(K, i, ax, SIDEWALK_Y, az, yaw, 1, h + 0.25, 1);
      c.setHex(PAL[k]).toArray(C, i * 3);
      this.b.physics.addBox((ax + bx) / 2, (az + bz) / 2, len, 0.15, yaw, h);
    });
    const sheet = new THREE.BoxGeometry(1, 1, 0.05).translate(0, 0.5, 0), pillar = new THREE.BoxGeometry(0.42, 1, 0.42).translate(0, 0.5, 0);
    const mat = tin(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 }), this.b.shared, true);
    this.fields.push(new Field(this.root, 'UpFences', M, [{ parts: [{ geometry: sheet, material: mat }], maxDist: 70, castShadow: true }, { parts: [{ geometry: sheet, material: mat }], maxDist: 420 }], { colors: C, tintAll: true, step: 10 }));
    this.fields.push(new Field(this.root, 'UpPillars', K, [{ parts: [{ geometry: pillar, material: new THREE.MeshStandardMaterial({ color: 0xb09a78, roughness: 0.9 }) }], maxDist: 220 }], { step: 10 }));
  }

  // clipped hedges and low green railings, see hedges in build_uptown.py
  _hedges() {
    const by = [[], []];
    for (const h of this.d.hedges || []) by[h[4]].push(h);
    const box = (w, h, y) => new THREE.BoxGeometry(1, h, w).translate(0, y, 0);
    // clipped by hand: bulging sides, an uneven top, leaves in light and shade
    const bush = new THREE.BoxGeometry(1, 0.8, 0.8, 24, 3, 3).translate(0, 0.4, 0), P = bush.attributes.position, C = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), end = Math.abs(x) > 0.49, n = hash2(Math.round(x * 24) * 1.3 + y * 9.1, z * 7.7 + y * 3.1);
      if (!end && y > 0.05) P.setXYZ(i, x + (n - 0.5) * 0.02, y * (0.94 + 0.12 * n) - 0.1 * (y > 0.7) * Math.abs(z) / 0.4, z * (0.86 + 0.24 * n));
      const s = (0.45 + 0.55 * y / 0.8) * (0.6 + 0.8 * hash2(n * 31.7, x * 19.3));
      C.set([0.075 * s, 0.115 * s, 0.035 * s], i * 3);
    }
    bush.setAttribute('color', new THREE.BufferAttribute(C, 3));
    bush.computeVertexNormals();
    const green = new THREE.MeshLambertMaterial({ vertexColors: true });
    green.customProgramCacheKey = () => 'hedge-leaves';
    green.onBeforeCompile = (sh) => {      // small leaves in light and shade, gaps between them, dust on top
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHw = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nvarying vec3 vHw;`).replace('#include <color_fragment>', `#include <color_fragment>
vec2 _h = vec2(vHw.x * 0.8 + vHw.z * 0.6, vHw.y * 1.3 + vHw.z * 0.8 - vHw.x * 0.6);
float _nr = 1.0 - smoothstep(8.0, 34.0, length(vHw - cameraPosition));
vec4 _lf = voronoi(_h * 31.0); float _one = h21(_lf.zw), _gap = smoothstep(0.62, 0.30, _lf.x);
diffuseColor.rgb *= mix(0.95, (0.34 + 0.9 * _gap) * (0.6 + 1.1 * _one), _nr) * (0.7 + 0.6 * vnoise(_h * 2.1));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.6, 1.25, 0.7), step(0.82, _one) * _nr * 0.8);`);
    };
    const paint = new THREE.MeshLambertMaterial({ color: 0x2f7a4a });
    const shapes = [
      ['UpHedges', [{ geometry: bush, material: green }], 260],
      ['UpRails', [{ geometry: mergeGeometries([box(0.05, 0.05, 0.85), box(0.05, 0.05, 0.25), ...[-0.5, -0.25, 0, 0.25].map((x) => new THREE.BoxGeometry(0.009, 0.9, 0.06).translate(x, 0.45, 0))]), material: paint }], 160],
    ];
    shapes.forEach(([name, parts, far], k) => {
      const M = new Float32Array(by[k].length * 16);
      by[k].forEach(([ax, az, bx, bz], i) => {
        const len = Math.hypot(bx - ax, bz - az), yaw = -Math.atan2(bz - az, bx - ax);
        putXf(M, i, (ax + bx) / 2, SIDEWALK_Y, (az + bz) / 2, yaw, len, 1, 1);
        if (k === 1) this.b.physics.addBox((ax + bx) / 2, (az + bz) / 2, len, 0.1, yaw, 0.9);
      });
      if (by[k].length) this.fields.push(new Field(this.root, name, M, [{ parts, maxDist: far }], { step: 10 }));
    });
  }

  // bus shelters with a kiosk or a stall next to them
  async _stops() {
    const one = async (url) => {
      const g = await this.b.gltfLoader.loadAsync(url), parts = [];
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene);
      g.scene.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld).translate(0, -box.min.y, 0), material: o.material }); });
      return parts;
    };
    const place = async (name, url, list, far = 240) => {
      if (!list.length) return;
      try {
        const parts = await one(url), M = new Float32Array(list.length * 16);
        list.forEach(([x, z, yaw, s], i) => putXf(M, i, x, SIDEWALK_Y, z, yaw, s[0], s[1], s[2]));
        this.fields.push(new Field(this.root, name, M, [{ parts, maxDist: 60, castShadow: true }, { parts, maxDist: far }], { step: 8 }));
      } catch (e) { console.warn('uptown prop', name, e); }
    };
    const stops = this.d.bus_stops, kiosks = [[], [], []], ph = this.b.physics;
    stops.forEach((s, i) => {
      const k = s.bay ? 12.5 : 6.5, x = s.x + Math.cos(s.yaw) * k, z = s.z - Math.sin(s.yaw) * k;
      if (ph.resolveCircle(x, z, 1.5).hit || ph.groundHeight(x, z) < 0.1) return;
      kiosks[i % 3].push([x, z, s.yaw, [1, 1, 1]]);
      ph.addCircle(x, z, 1.1, 2.4);
    });
    const R = '/assets/ready/';
    await Promise.all([
      place('UpStops', `${R}bishkek_soviet_bus_stop_hq/bishkek_soviet_bus_stop_hq_lod2.glb`, stops.filter((s) => !s.bay).map((s) => [s.x, s.z, s.yaw, [1.26, 1.18, 1.22]]), 320),
      place('UpKiosk0', `${R}bishkek_samsa_kiosk_hq/bishkek_samsa_kiosk_hq_lod2.glb`, kiosks[0]),
      place('UpKiosk1', `${R}bishkek_local_fruit_stall/bishkek_local_fruit_stall_lod2.glb`, kiosks[1]),
      place('UpKiosk2', `${R}bishkek_w3_shawarma_kiosk/bishkek_w3_shawarma_kiosk_lod2.glb`, kiosks[2]),
    ]);
  }

  _rails() {
    const bed = new MeshBuf(), rail = new MeshBuf();
    for (const pts0 of this.d.rails) {
      const flat = densify(pts0.flat()), pts = [];
      for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az);
        if (L < 0.1) continue;
        const tx = (bx - ax) / L, tz = (bz - az) / L;
        const strip = (mb, off, hw, y) => {
          const p = (x, z, o) => [x - tz * o, y, z + tx * o];
          mb.quad(p(ax, az, off - hw), p(bx, bz, off - hw), p(bx, bz, off + hw), p(ax, az, off + hw), [0, 1, 0], [tx, 0, tz], [0, 0], [L, 0], [L, 1], [0, 1]);
        };
        strip(bed, 0, 1.7, 0.19);
        for (const s of [-0.76, 0.76]) strip(rail, s, 0.045, 0.3);
      }
    }
    const bedMat = new THREE.MeshStandardMaterial({ color: 0x5b534a, roughness: 1 });
    bedMat.customProgramCacheKey = () => 'uptown-ballast';
    bedMat.onBeforeCompile = (sh) => {      // concrete sleepers every 0.6 m
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat _sl = step(abs(fract(vB.x / 0.6) - 0.5), 0.2) * step(abs(vB.y - 0.5), 0.38) * smoothstep(0.5, 0.15, fwidth(vB.x));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.34, 0.31), _sl);');
    };
    this.b._addMeshBuf(bed, bedMat, 'UpBallast', this.root, false);
    this.b._addMeshBuf(rail, new THREE.MeshStandardMaterial({ color: 0x6e6a66, metalness: 0.8, roughness: 0.4 }), 'UpRailSteel', this.root, false);
  }

  // the plain and the foothills used to start where the city now stands
  _far() {
    const plain = this.b.root.getObjectByName('ContextGround');
    if (plain) {
      const [cx0, cz0, cx1, cz1] = this.d.rect, zs = [-13400, -4000, -1200, 0, 300, cz0 + 36, cz0 + 38, cz1 - 2, cz1], xs = [cx0, cx0 + 2, cx1 - 2, cx1];
      for (let i = 0; i <= 180; i++) xs.push(-13300 + (27200 * i) / 180);
      xs.sort((a, b) => a - b);
      const NX = xs.length - 1, under = (x, z) => x > cx0 + 1 && x < cx1 - 1 && z > cz0 + 37 && z < cz1 - 1;     // below the river bed
      for (let z = 375; z <= 9450; z += 75) zs.push(z);
      zs.sort((a, b) => a - b);
      const pos = [], nor = [], uv = [], idx = [];
      zs.forEach((z, j) => {
        for (let i = 0; i <= NX; i++) {
          const x = xs[i];
          pos.push(x, inGorge(x, z, 350) || (Math.abs(x - 600) < 230 && z > 1070 && z < 1830) ? -60 : under(x, z) ? -3 : z > 300 ? -0.15 : -0.08, z); nor.push(0, 1, 0); uv.push(x / 27000, z / 27000);
          if (i && j) { const a = j * (NX + 1) + i, b = a - NX - 1; idx.push(b - 1, a - 1, a, b - 1, a, b); }
        }
      });
      const g = new THREE.BufferGeometry();
      for (const [n, v, k] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(v, k));
      g.setIndex(idx);
      plain.geometry.dispose();
      plain.geometry = g; plain.position.set(0, 0, 0); plain.scale.set(1, 1, 1);
    }
    // the range is a ShaderMaterial in real heights: bring its near edge down to the relief of the plain
    this.b.root.getObjectByName('AlaTooRange')?.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position, v = new THREE.Vector3(), inv = new THREE.Matrix4();
      o.updateWorldMatrix(true, false);
      inv.copy(o.matrixWorld).invert();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        if (v.z > 24000) continue;
        const h = height(v.x, v.z), k = THREE.MathUtils.smoothstep(v.z, 8000, 9400);
        v.y = inGorge(v.x, v.z, 350) ? h - 90 : THREE.MathUtils.lerp(h - 8, Math.max(v.y, h + 5), k);
        v.applyMatrix4(inv);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      p.needsUpdate = true;
    });
  }
}
