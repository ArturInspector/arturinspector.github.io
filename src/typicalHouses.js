import * as THREE from 'three';
import { InstanceLodSet } from './instanceLod.js';
import { SIDEWALK_Y } from './config.js';

// Typical Soviet houses (khrushchevka 5 fl., panel series 105 9 fl., stalinka 4 fl.) put into plain OSM
// footprints instead of generated boxes. The models are the ready ones from godot/assets/ready, repacked
// for the web by scripts/blender/city/pack_typical.py (web-three/assets/typical/typical.json).
// A footprint takes a house when it is a near-rectangle whose floors and depth match; long ones get
// n copies side by side, each stretched by at most -22 / +30 % along and -30 / +45 % across.

const BASE = '/web-assets/typical';

// minimum-area bounding rectangle over the ring's edge directions: centre, angle of the long side, L >= D
export function footprintObb(outer) {
  let best = null;
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const a = outer[i], b = outer[(i + 1) % n];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(ang), s = Math.sin(ang);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of outer) {
      const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
      best = { area, ang, L: u1 - u0, D: v1 - v0, cx: uc * c - vc * s, cz: uc * s + vc * c };
    }
  }
  if (best.D > best.L) best = { ...best, L: best.D, D: best.L, ang: best.ang + Math.PI / 2 };
  return best;
}

function ringArea(r) {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

function kindFor(b, ctx) {
  const lv = Number(b.levels), typ = String(b.type);
  if (lv >= 9 && lv <= 10) return { kind: 'panel_105_9f', dMin: 10, dMax: 19, sy: 1 };
  if (lv === 5 || (typ === 'khrushchevka' && lv === 4)) return { kind: 'khrushchevka_5f', dMin: 9, dMax: 16, sy: lv === 4 ? 0.84 : 1 };
  if (typ === 'stalinka' && (lv === 4 || (ctx && lv === 3))) return { kind: 'stalinka_4f', dMin: 11, dMax: 19.5, sy: lv === 3 ? 0.84 : 1 };
  return null;
}

// -> { kind, xfs: Matrix4[] } or null
export function fitTypical(b, meta, { ctx = false, y = 0 } = {}) {
  if (!b.outer || b.outer.length < 4 || (b.holes && b.holes.length) || b.name) return null;
  const k = kindFor(b, ctx);
  if (!k || !meta[k.kind]) return null;
  const o = footprintObb(b.outer);
  if (o.L < 20 || o.D < k.dMin || o.D > k.dMax || ringArea(b.outer) / o.area < 0.86) return null;
  const [mL, , mD] = meta[k.kind].size_m;
  let n = Math.max(1, Math.round(o.L / mL));
  let sx = o.L / (n * mL);
  if (sx > 1.3) { n++; sx = o.L / (n * mL); }
  if (sx < 0.78) { if (n === 1) return null; n--; sx = o.L / (n * mL); }
  const sz = o.D / mD;
  if (sx < 0.78 || sx > 1.3 || sz < 0.7 || sz > 1.45) return null;
  const flip = (Number(b.seed) || 0) > 0.5 ? Math.PI : 0;      // which long side gets the balconies
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -o.ang + flip);
  const s = new THREE.Vector3(sx, k.sy, sz);
  const ux = Math.cos(o.ang), uz = Math.sin(o.ang);
  const xfs = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * (o.L / n) - o.L / 2;
    xfs.push(new THREE.Matrix4().compose(new THREE.Vector3(o.cx + ux * t, y, o.cz + uz * t), q, s));
  }
  return { kind: k.kind, xfs, obb: o };
}

async function loadParts(loader, url) {
  const gltf = await loader.loadAsync(url);
  const parts = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    // scanned-like albedo already carries the dirt and the light: matte, no metal (the ORM's B is noise)
    const mat = m.material;
    mat.metalness = 0;
    mat.metalnessMap = null;
    mat.roughness = 1;
    mat.needsUpdate = true;
    parts.push({ geometry: g, material: mat });
  });
  return parts;
}

// lists: [{ buildings, ctx }]; returns the Set of OSM ids now carried by a typical house
export async function buildTypicalHouses(builder, lists, holder) {
  const used = new Set();
  let meta;
  try {
    const r = await fetch(`${BASE}/typical.json`);
    if (!r.ok) return used;
    meta = await r.json();
  } catch { return used; }
  const models = new Map();
  await Promise.all(Object.keys(meta).map(async (kind) => {
    try {
      models.set(kind, await Promise.all([0, 1, 2].map((i) => loadParts(builder.gltfLoader, `${BASE}/${kind}/${kind}_lod${i}.glb`))));
    } catch (err) {
      console.error('Typical house load failed', kind, err);
    }
  }));
  const usable = Object.fromEntries(Object.entries(meta).filter(([k]) => models.has(k)));
  const byKind = new Map();
  for (const { buildings, ctx, skip } of lists) {
    for (const b of buildings) {
      if (skip && skip(b)) continue;
      const fit = fitTypical(b, usable, { ctx, y: Number(b.base || 0) + SIDEWALK_Y });
      if (!fit) continue;
      used.add(Number(b.id));
      if (!byKind.has(fit.kind)) byKind.set(fit.kind, []);
      byKind.get(fit.kind).push(...fit.xfs);
      builder.physics.addBuildingPoly(b.outer, Number(b.base), Number(b.top));
      if (!ctx) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of b.outer) {
          minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
          minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
        }
        builder.landmarkRects.push({ minX: minX - 2, maxX: maxX + 2, minZ: minZ - 2, maxZ: maxZ + 2 });
      }
    }
  }
  for (const [kind, xfs] of byKind) {
    const lods = models.get(kind);
    builder.lodSets.push(new InstanceLodSet(holder, `Typical_${kind}`, xfs, [
      { parts: lods[0], maxDist: 170, castShadow: true, cell: 120 },
      { parts: lods[1], maxDist: 480, castShadow: false, cell: 400 },
      { parts: lods[2], maxDist: 2600, castShadow: false, cell: 0 },
    ]));
    builder.stats.typical = (builder.stats.typical || 0) + xfs.length;
  }
  return used;
}
