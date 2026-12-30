// The ground round a landmark: slabs, lawns with blade grass, beds, planters, a pool, firs. The ring outside the old strip is one
// plain sheet of earth, so a landmark there gets a block of its own: paving with a kerb, and a map of where grass may grow.
import * as THREE from 'three';
import { SIDEWALK_Y, FX_CFG, makeRng, pointInPolygon } from './config.js';

import { clad, Skin, flat, band } from './cladding.js';
import { createGroundMaterial } from './shaders.js';
import { squareMaterials, inset, bush, spray, tuft, tuftMaterial, worldMat, TUFT_FAR } from './alatoo.js';
import { jetLamps } from './fountains.js';
import { spruce } from './alaarcha.js';
import { InstanceLodSet } from './instanceLod.js';

const Q = new URLSearchParams(globalThis.location?.search || ''), LITE = Q.get('lite') === '1';
const PX = 4;                                    // pixels of the grass map per metre
let firMat = null;

export class Plot {
  constructor(builder, name, ring, { y = SIDEWALK_Y } = {}) {
    Object.assign(this, { b: builder, name, ring, y, lawns: [], beds: [], pools: [], firs: [], jets: [], drops: [], holes: [], tufts: {}, extra: [] });
    this.rng = makeRng(name.length * 977 + 13); this.kerb = new Skin(); this.soil = new Skin(); this.leaf = new Skin(); this.basin = new Skin(); this.water = new Skin();
  }

  edge(ring, w, h, hex = 0xffffff) {              // a line of kerb stones, w wide inwards, h high
    const y = this.y, inn = inset(ring, w); band(this.kerb, ring, y - 0.02, y + h, hex); band(this.kerb, inn, y - 0.02, y + h, hex, false);
    for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length, a = ring[i], b = ring[j], c = inn[j], d = inn[i], up = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0, p = ([x, z]) => [x, y + h, z]; this.kerb.quad(...(up ? [a, b, c, d] : [d, c, b, a]).map(p), hex); }
    return inn;
  }

  lawn(ring, h = 0.09) { this.lawns.push(ring); this.edge(ring, 0.14, h); }

  sow(ring, y, cols, step = 0.32) {
    if (LITE) return; const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), L = this.tufts[cols.join()] ??= { cols, m: [] }, r = this.rng;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += step) for (let z = Math.min(...zs); z < Math.max(...zs); z += step) { const X = x + r.range(-0.13, 0.13), Z = z + r.range(-0.13, 0.13), s = r.range(0.85, 1.35); if (pointInPolygon(X, Z, ring)) L.m.push(new THREE.Matrix4().makeRotationY(r.range(0, 6.28)).scale(new THREE.Vector3(s, s, s)).setPosition(X, y - 0.04, Z)); }
  }

  // a flower bed in a stone frame
  bed(ring, cols, { h = 0.16, w = 0.12, step } = {}) { const inn = this.edge(ring, w, h); this.beds.push(ring); flat(this.soil, inn, this.y + h - 0.05, [], cols[0]); this.sow(inn, this.y + h - 0.05, cols, step); }

  // the bed of the new lawns: a rounded figure with four horns, blossoms of two colours
  ornament(x, z, R, odd = 0) {
    const o = Array.from({ length: 72 }, (_, i) => { const a = i / 72 * Math.PI * 2, r = R * (0.60 + 0.26 * Math.cos(4 * a) + 0.10 * Math.cos(8 * a)); return [x + Math.cos(a) * r * 1.35, z + Math.sin(a) * r * 0.86]; });
    this.bed(o, odd ? [0xb3140f, 0xc7240f, 0xa81010] : [0xe0560c, 0xd8420c, 0xf0a215]); const c = Array.from({ length: 28 }, (_, i) => [x + Math.cos(i / 28 * 6.2832) * R * 0.3, z + Math.sin(i / 28 * 6.2832) * R * 0.3]); this.bed(c, [0xf0c215, 0xe6b010, 0xf4ecd8], { h: 0.26 });
  }

  planter(x, z, r = 0.62, cols = [0xb3140f, 0xf0c215, 0xd8420c]) {
    const y = this.y, g = new THREE.LatheGeometry([[0.0, 0], [0.34, 0], [0.36, 0.05], [0.27, 0.14], [0.30, 0.2], [0.62, 0.42], [0.72, 0.62], [0.76, 0.64], [0.76, 0.70], [0.68, 0.70], [0.66, 0.60], [0, 0.6]].map((p) => new THREE.Vector2(p[0] * r / 0.62, p[1])), 28);
    this.kerb.add(g.translate(x, y, z)); const o = Array.from({ length: 20 }, (_, i) => [x + Math.cos(i / 20 * 6.2832) * r * 1.04, z + Math.sin(i / 20 * 6.2832) * r * 1.04]); flat(this.soil, o, y + 0.61, [], cols[0]); this.sow(o, y + 0.61, cols, 0.26);
    this.b.physics.addCircle(x, z, r * 1.2, 0.85);
  }

  hedge(x0, z0, x1, z1, h = 0.7, w = 0.6) {      // clipped, one bush next to the other
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.55); for (let i = 0; i <= n; i++) { const s = this.rng.range(0.40, 0.48); this.leaf.add(bush(this.rng, s, h / 0.62).translate(x0 + (x1 - x0) * i / n, this.y + h * 0.42, z0 + (z1 - z0) * i / n), [0x43602a, 0x4d6c31, 0x3b5626][i % 3]); }
    this.b.physics.addBox((x0 + x1) / 2, (z0 + z1) / 2, l + 0.4, w, Math.atan2(-(z1 - z0), x1 - x0), h);
  }

  pool(ring, nx, nz, high = 3.4) {
    this.holes.push(ring); const y = this.y, rim = this.edge(ring, 0.55, 0.42); band(this.basin, rim, y - 0.5, y + 0.4, 0xffffff, false); flat(this.basin, rim, y - 0.5); flat(this.water, rim, y + 0.22); this.pools.push(ring);
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x0 = Math.min(...xs) + 3, x1 = Math.max(...xs) - 3, z0 = Math.min(...zs) + 3.5, z1 = Math.max(...zs) - 3.5;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + (x1 - x0) * i / (nx - 1), z = z0 + (z1 - z0) * j / (nz - 1), h = high * (i % 2 ? 1.25 : 0.85); this.jets.push([x, y + 0.2, z, h, 0.62]); this.drops.push([x, y + 0.3, z, h * 0.85, 1.4, 26]); }
    const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2]; this.b.physics.addBox(c[0], c[1], Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 0, y + 0.45);
  }

  fir(x, z, h) { this.firs.push([x, z, h]); this.b.physics.addCircle(x, z, 0.35, 6); }

  // the last word: meshes, grass map, floor for the feet
  finish(root, { pave = [0x9a9a96, 0xb4b3ad, 0x7e7e7b], axis = null, w = 0.6, h = 0.3, gloss = [0.5, 0.75], grain = 0.9, rose = null, glow = '', bare = false } = {}) {
    const { b, y, ring } = this, shared = b.shared, sq = squareMaterials(shared), add = (sk, mat, name, shadow = true) => { if (sk.empty) return null; const m = sk.mesh(mat, `Plot_${this.name}_${name}`, shadow); root.add(m); return m; };
    // slabs in blocks of two tones; the main walk has its own colour and dark cross lines
    const code = `{ vec2 g2 = mod(floor(vW.xz / vec2(2.4, 1.2)), 211.0); float dk = step(0.62, h21(g2 + 2.0)); c *= mix(1.0, 0.84, dk * near);
${axis ? `float ax = step(abs(vW.x - ${axis.x.toFixed(2)}), ${axis.w.toFixed(2)}) * step(${axis.z0.toFixed(1)}, vW.z) * step(vW.z, ${axis.z1.toFixed(1)}); c *= mix(vec3(1.0), ${rose ? `vec3(${rose.join(', ')})` : 'vec3(0.86, 0.88, 0.92)'}, ax);
float ln = abs(fract(vW.z / 6.0) - 0.5) * 6.0, le = abs(abs(vW.x - ${axis.x.toFixed(2)}) - ${(axis.w - 0.45).toFixed(2)}); c *= 1.0 - 0.38 * ax * max(1.0 - smoothstep(0.28, 0.30 + a, ln), 1.0 - smoothstep(0.28, 0.30 + a, le));` : ''}
c *= 0.86 + 0.2 * smoothstep(0.25, 0.7, fbm3(vW.xz * 0.12)); c = mix(c, c * vec3(0.72, 0.68, 0.62), smoothstep(0.62, 0.86, vnoise(vW.xz * 0.9)) * 0.35); }`;
    const floor = new Skin(), P = clad(shared, `plot-${this.name}`, { w, h, tones: pave, rare: 0.08, grain, gloss, tilt: 0.02, streak: 0, bounce: 0, code, glow }), K = clad(shared, 'plot-kerb', { w: 0.9, h: 0.6, tones: [0x9b9892, 0xb9b6af, 0x86837d], grain: 0.9, gloss: [0.5, 0.7], streak: 0 });
    if (!bare) { flat(floor, ring, y, [...this.lawns, ...this.holes]); add(floor, P, 'Paving', false); band(this.kerb, ring, -0.06, y + 0.004); }   // bare: beds and trees on ground that is there already
    add(this.kerb, K, 'Kerbs'); add(this.basin, K, 'Basin', false); add(this.soil, sq.flowers, 'Flowers', false); add(this.leaf, sq.leaf, 'Hedges'); add(this.water, sq.water, 'Water', false);
    if (!bare) this._lawns(add, ring, shared);
    this._tail(root, shared, ring, y, bare);
  }

  _lawns(add, ring, shared) {
    const { b, y } = this, xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), X0 = Math.floor(Math.min(...xs)) - 1, Z0 = Math.floor(Math.min(...zs)) - 1, W = Math.ceil(Math.max(...xs)) + 1 - X0, H = Math.ceil(Math.max(...zs)) + 1 - Z0;
    const splat = this._map(X0, Z0, W, H, [255, 0, 0], [[this.lawns, 'rgb(0,236,0)'], [this.beds, 'rgb(255,0,0)']]), aux = this._map(X0, Z0, W, H, [255, 255, 10], []);
    const lawn = new Skin(); for (const r of this.lawns) flat(lawn, inset(r, 0.12), y + 0.01);
    if (!lawn.empty) {
      const rect = [X0, Z0, W, H], mat = b.groundTex ? createGroundMaterial({ ...b.groundTex, splat, aux, real: FX_CFG.yard, lush: true }, rect, shared, false) : new THREE.MeshStandardMaterial({ color: 0x3c5a24, roughness: 0.95 });
      add(lawn, mat, 'Lawns', false); (b.plots ??= {})[this.name] = { splat, aux, rect, lush: true };
    }
  }

  _tail(root, shared, ring, y, bare) {
    const { b } = this;
    if (this.jets.length) b.lampSpots.push(...jetLamps(this.jets, root.position.y));
    if (this.jets.length) for (const o of spray(shared, this.jets, [], this.drops)) { o.name = `Plot_${this.name}_${o.name}`; o.frustumCulled = true; o.geometry.computeBoundingSphere(); o.geometry.boundingSphere.radius += 6; root.add(o); }
    if (!LITE) { const tm = tuftMaterial(shared); Object.values(this.tufts).forEach(({ cols, m }, i) => { if (m.length) b.lodSets.push(new InstanceLodSet(root, `Tufts_${this.name}${i}`, m, [{ parts: [{ geometry: tuft(cols), material: tm }], maxDist: TUFT_FAR, cell: 40 }], { receiveShadow: true })); }); }
    if (this.firs.length) {
      firMat ??= worldMat(shared, 'plot-fir', { vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }, 'diffuseColor.rgb *= vec3(0.95, 1.02, 1.05) * (0.62 + 0.75 * vnoise(vW.xz * 9.0 + vW.y * 7.0)) * (0.8 + 0.4 * vnoise(vW.xz * 1.3 + vW.y));');
      const M = this.firs.map(([x, z, h]) => { const k = h * this.rng.range(1.15, 1.45); return new THREE.Matrix4().makeRotationY(this.rng.range(0, 6.28)).scale(new THREE.Vector3(k, h, k)).setPosition(x, y - 0.1, z); });
      b.lodSets.push(new InstanceLodSet(root, `Firs_${this.name}`, M, [{ parts: [{ geometry: spruce(17, 13), material: firMat }], maxDist: 60, castShadow: true, cell: 60 }, { parts: [{ geometry: spruce(9, 8), material: firMat }], maxDist: 260, castShadow: false, cell: 120 }, { parts: [{ geometry: spruce(4, 4), material: firMat }], maxDist: 1200, castShadow: false, cell: 0 }]));
    }
    if (!bare) b.physics.loadGround({ block_rings: [{ outer: ring, holes: [] }] });
  }

  // a drawn picture as plain bytes: the ground shader reads data, not colour
  _map(x0, z0, w, h, back, sets) {
    const c = document.createElement('canvas'); c.width = w * PX; c.height = h * PX; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = `rgb(${back.join()})`; g.fillRect(0, 0, c.width, c.height);
    for (const [rings, col] of sets) { g.fillStyle = col; for (const r of rings) { g.beginPath(); for (const [x, z] of r) g.lineTo((x - x0) * PX, (z - z0) * PX); g.fill(); } }
    const px = new Uint8Array(g.getImageData(0, 0, c.width, c.height).data.buffer); for (let i = 3; i < px.length; i += 4) px[i] = 0;   // alpha marks granite and lanes: neither is here
    const t = new THREE.DataTexture(px, c.width, c.height); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
}
