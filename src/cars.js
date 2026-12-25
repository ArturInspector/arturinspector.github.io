import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { CAR_PALETTE } from './config.js';
import { createCarpaintMaterial, createCarShadowMaterial } from './shaders.js';

export function randomPaint(rng) {
  let r = rng.next();
  for (const [cr, cg, cb, m, w] of CAR_PALETTE) {
    r -= w;
    if (r <= 0) return [cr, cg, cb, m];
  }
  const p = CAR_PALETTE[0];
  return [p[0], p[1], p[2], p[3]];
}

let _shadowGeo = null;
let _shadowMat = null;
export function getCarShadowParts() {
  if (!_shadowGeo) {
    _shadowGeo = new THREE.PlaneGeometry(2.18, 4.92);
    _shadowGeo.rotateX(-Math.PI * 0.5);
    _shadowMat = createCarShadowMaterial(0.76);
  }
  return { geo: _shadowGeo, mat: _shadowMat };
}

function isBodyPaintMat(m) {
  if (!m || !m.name) return false;
  return m.name === 'CarPaint' || m.name === 'mat_0003_body' || /_body$/i.test(m.name);
}

const _glassCache = new WeakMap();
function getSharedGlass(m) {
  let g = _glassCache.get(m);
  if (!g) {
    g = m.clone();
    g.roughness = 0.05;
    g.metalness = 0.2;
    g.envMapIntensity = 1.35;
    _glassCache.set(m, g);
  }
  return g;
}

function processCarScene(root, fixedPaint = null, useInstancingColor = false, isBus = false, shared = null) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = mats.map((m) => {
      if (!m) return m;
      const name = (m.name || '').toLowerCase();
      if (!isBus && isBodyPaintMat(m)) {
        return createCarpaintMaterial(m.map || null, fixedPaint, useInstancingColor, shared);
      }
      if (name.includes('glass')) {
        return getSharedGlass(m);
      }
      if (m.isMeshStandardMaterial) {
        m.roughness = Math.max(m.roughness ?? 0.5, 0.28);
        return m;
      }
      return m;
    });
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });
}

// Extract flat mesh parts [{ geometry, material }] in root-local space for InstancedMesh rendering.
function extractParts(root) {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parts = [];
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const geo = obj.geometry.clone();
    const rel = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    geo.applyMatrix4(rel);
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    parts.push({ geometry: geo, material: mat });
  });
  return parts;
}

// Verified 1-primitive ready GLBs (lod1 smoother bumpers for active traffic, lod2 lightweight for parked rows!)
const READY_CAR_OVERRIDES = {
  camry70: '/assets/ready/bishkek_hero_camry_01kg/bishkek_hero_camry_01kg_lod2.glb',
  fit2009: '/assets/ready/bishkek_honda_fit_sedan/bishkek_honda_fit_sedan_lod2.glb',
  bus_zhongtong: '/assets/ready/bishkek_hero_zhongtong_bus/bishkek_hero_zhongtong_bus_lod2.glb',
};
const READY_TRAFFIC_OVERRIDES = {
  camry70: '/assets/ready/bishkek_hero_camry_01kg/bishkek_hero_camry_01kg_lod1.glb',
  fit2009: '/assets/ready/bishkek_honda_fit_sedan/bishkek_honda_fit_sedan_lod1.glb',
  bus_zhongtong: '/assets/ready/bishkek_hero_zhongtong_bus/bishkek_hero_zhongtong_bus_lod2.glb',
};

const EXTRA_BISHKEK_FLEET = [
  {
    name: 'lc200',
    kind: 'suv',
    length: 4.79,
    width: 2.25,
    height: 1.93,
    isBus: false,
    trafficUrl: '/assets/ready/bishkek_hero_land_cruiser_200/bishkek_hero_land_cruiser_200_lod1.glb',
  },
  {
    name: 'yutong_cng',
    kind: 'bus',
    length: 7.13,
    width: 2.54,
    height: 2.54,
    isBus: true,
    trafficUrl: '/assets/ready/bishkek_yutong_cng_bus/bishkek_yutong_cng_bus_lod2.glb',
  },
  // Curated CC0 1.0 modern + 90s Bishkek street fleet (mintdotgg/free-3d-models, FULL un-decimated ~19.5k tris, edge-split autosmooth, real proportions, Draco+WebP q90)
  { name: 'silver_sedan', kind: 'sedan', length: 4.70, width: 1.89, height: 1.49, isBus: false, trafficUrl: '/web-assets/cars_extra/silver-sedan-car.glb?v=2' },
  { name: 'black_sedan', kind: 'sedan', length: 4.72, width: 1.87, height: 1.47, isBus: false, trafficUrl: '/web-assets/cars_extra/black-sedan-car.glb?v=2' },
  { name: 'blue_sedan', kind: 'sedan', length: 4.68, width: 1.87, height: 1.45, isBus: false, trafficUrl: '/web-assets/cars_extra/blue-sedan-car.glb?v=2' },
  { name: 'beige_sedan', kind: 'sedan', length: 4.68, width: 1.91, height: 1.47, isBus: false, trafficUrl: '/web-assets/cars_extra/beige-sedan-car.glb?v=2' },
  { name: 'black_crossover', kind: 'suv', length: 4.48, width: 1.93, height: 1.58, isBus: false, trafficUrl: '/web-assets/cars_extra/black-crossover-suv.glb?v=2' },
  { name: 'black_suv', kind: 'suv', length: 4.86, width: 2.03, height: 1.91, isBus: false, trafficUrl: '/web-assets/cars_extra/black-suv.glb?v=2' },
  { name: 'blue_suv', kind: 'suv', length: 4.78, width: 2.03, height: 1.89, isBus: false, trafficUrl: '/web-assets/cars_extra/blue-suv.glb?v=2' },
  { name: 'blue_minivan', kind: 'van', length: 4.82, width: 1.99, height: 1.73, isBus: false, trafficUrl: '/web-assets/cars_extra/blue-minivan.glb?v=2' },
  { name: 'minivan_90s', kind: 'van', length: 4.64, width: 1.99, height: 1.72, isBus: false, trafficUrl: '/web-assets/cars_extra/1990s-minivan.glb?v=2' },
  { name: 'suv_90s', kind: 'suv', length: 4.62, width: 1.96, height: 1.86, isBus: false, trafficUrl: '/web-assets/cars_extra/1990s-boxy-suv.glb?v=2' },
  { name: 'blue_hatch', kind: 'hatch', length: 4.08, width: 1.83, height: 1.50, isBus: false, trafficUrl: '/web-assets/cars_extra/blue-hatchback-car.glb?v=2' },
  { name: 'beige_hatch', kind: 'hatch', length: 4.08, width: 1.81, height: 1.46, isBus: false, trafficUrl: '/web-assets/cars_extra/beige-hatchback-car.glb?v=2' },
  { name: 'cargo_van', kind: 'van', length: 4.50, width: 2.04, height: 1.96, isBus: true, trafficUrl: '/web-assets/cars_extra/compact-cargo-van.glb?v=2' },
  { name: 'shuttle_bus', kind: 'bus', length: 6.35, width: 2.25, height: 2.59, isBus: true, trafficUrl: '/web-assets/cars_extra/airport-shuttle-bus.glb?v=2' },
  // Rare exotic showcase vehicles with native separated spinning wheels & clearcoat PBR!
  { name: 'ferrari_458', kind: 'exotic', length: 4.54, width: 2.26, height: 1.24, isBus: false, isExotic: true, wheelMode: 'ferrari', trafficUrl: '/web-assets/cars_exotic/ferrari_458.glb?v=1' },
  { name: 'hypercar', kind: 'exotic', length: 4.65, width: 2.02, height: 1.24, isBus: false, isExotic: true, wheelMode: 'prefix', wheelPrefix: 'Hypercar_Wheel_', trafficUrl: '/web-assets/cars_exotic/hypercar.glb?v=1' },
  { name: 'endurance', kind: 'exotic', length: 4.78, width: 1.92, height: 1.28, isBus: false, isExotic: true, wheelMode: 'prefix', wheelPrefix: 'Endurance_Wheel_', trafficUrl: '/web-assets/cars_exotic/endurance.glb?v=1' },
  { name: 'rally_raid', kind: 'exotic', length: 4.58, width: 2.07, height: 1.77, isBus: false, isExotic: true, wheelMode: 'prefix', wheelPrefix: 'Rally_Wheel_', trafficUrl: '/web-assets/cars_exotic/rally_raid.glb?v=1' },
];

export async function loadCarLibrary(loader = new GLTFLoader(), shared = null) {
  loader.setDRACOLoader(new DRACOLoader().setDecoderPath('/three/examples/jsm/libs/draco/gltf/'));
  let metas = [];
  try {
    const res = await fetch('/api/cars');
    if (res.ok) metas = await res.json();
  } catch {
    return [];
  }
  const lib = [];
  for (const meta of metas) {
    try {
      const lodUrls = meta.lods || [];
      const isBus = meta.kind === 'bus' || meta.kind === 'van';
      const trafficUrl = READY_CAR_OVERRIDES[meta.name] || lodUrls[2] || lodUrls[1] || lodUrls[0];
      const midGltf = await loader.loadAsync(trafficUrl);
      const midScene = midGltf.scene;
      // Preserve single-atlas baked PBR textures on ready vehicles with realistic automotive clearcoat-like response
      midScene.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const m = obj.material;
        if (m.name === 'Material_0') {
          m.roughness = 0.28;
          m.metalness = 0.24;
          m.envMapIntensity = 1.40;
          if (shared?.uSnow) {
            m.customProgramCacheKey = () => 'chuy-ready-veh-v3';
            m.onBeforeCompile = (shader) => {
              shader.uniforms.uSnow = shared.uSnow;
              shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vVn;\nvarying vec3 vVp;')
                .replace(
                  '#include <begin_vertex>',
                  `#include <begin_vertex>
vec4 _vw = vec4(transformed, 1.0);
vec3 _vn = objectNormal;
#ifdef USE_INSTANCING
_vw = instanceMatrix * _vw;
_vn = mat3(instanceMatrix) * _vn;
#endif
vVp = (modelMatrix * _vw).xyz;
vVn = normalize(mat3(modelMatrix) * _vn);`,
                );
              shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying vec3 vVn;\nvarying vec3 vVp;')
                .replace(
                  '#include <map_fragment>',
                  `#include <map_fragment>
// Darken flat pale-teal baked windshields into deep automotive tinted glass (leaves white paint/chrome untouched)
// V-7: the camry atlas glass is ~(0.21, 0.27, 0.25) linear, white paint ~(0.55, 0.58, 0.55): split by r/g, not brightness
float _isGlass = step(0.09, diffuseColor.g) * step(abs(diffuseColor.b - diffuseColor.g), 0.07) * step(diffuseColor.r, diffuseColor.g * 0.86) * step(0.75, vVp.y);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.09, 0.12), _isGlass * 0.78);
if (uSnow > 0.01) {
  float _sn = smoothstep(0.45, 0.85, vVn.y) * smoothstep(0.35, 0.72, vVp.y) * uSnow * 0.82;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.90), _sn);
}`,
                );
            };
          }
        }
      });
      const parts = extractParts(midScene);
      const tUrl = READY_TRAFFIC_OVERRIDES[meta.name] || trafficUrl;
      const realLen = meta.name === 'camry70' ? 4.61 : (meta.name === 'fit2009' ? 3.39 : meta.length);
      const realW = meta.name === 'camry70' ? 1.92 : (meta.name === 'fit2009' ? 1.72 : meta.width);
      lib.push({ ...meta, length: realLen, width: realW, isBus, trafficUrl: tUrl, midParts: parts, farParts: parts });
    } catch (err) {
      console.warn('Skipping car', meta.name, err);
    }
  }
  for (const extra of EXTRA_BISHKEK_FLEET) {
    if (extra.isExotic) {
      // Exotics stay as full articulated multi-mesh traffic prototypes (with native spinning wheels + clearcoat PBR!)
      lib.push({ ...extra, midParts: [], farParts: [] });
      continue;
    }
    try {
      const gltf = await loader.loadAsync(extra.trafficUrl);
      gltf.scene.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.material.roughness = 0.25;
        obj.material.metalness = 0.24;
        obj.material.envMapIntensity = 1.38;
      });
      const parts = extractParts(gltf.scene);
      lib.push({ ...extra, midParts: parts, farParts: parts });
    } catch (err) {
      console.warn('Skipping extra vehicle', extra.name, err);
    }
  }
  console.log(`Cars library loaded: ${lib.map((c) => c.name).join(', ')}`);
  return lib;
}

export { isBodyPaintMat, getSharedGlass };

export function cloneTrafficCar(entry, paint, loaderSceneCache) {
  const src = loaderSceneCache.get(entry.name);
  if (!src) return null;
  const clone = src.clone(true);
  clone.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const m = obj.material;
    if (!entry.isBus && isBodyPaintMat(m)) {
      obj.material = createCarpaintMaterial(m.map || null, paint, false);
    } else if (m && (m.name || '').toLowerCase().includes('glass')) {
      obj.material = getSharedGlass(m);
    }
  });
  return clone;
}
