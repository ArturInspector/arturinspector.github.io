import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, hash2 } from './config.js';
import { Field, putXf } from './field.js';
import { describe } from './publicHouses.js';
import { box, cyl, bar, merge } from './shapes.js';
import { buildAsman } from './asman.js';

// Tokombaev street, the Southern highway: thujas on the median, petrol stations, the observation wheel of the Asman park,
// the cathedral of St Vladimir and the building site of the west end (places: scripts/build_uptown.py). The road itself, its
// median, double lamps and tree belts come from the map.
// Bus stops of the highway: dark roofs 18 m long, as the satellite shows them; posts, glass and benches are a guess
function shelters({ d, b, fields, root }, painted) {
  const list = d.bus_stops.filter((s) => s.bay), P = [[box(18, 0.22, 3.4, 0, 2.75), 0x33373c], [box(18.2, 0.3, 0.12, 0, 2.75, 1.72), 0x1f7a5a]], ph = b.physics, meshes = [];
  for (let i = 0; i < 5; i++) P.push([box(0.12, 2.65, 0.12, -8.4 + i * 4.2, 1.32, -1.1), 0x4a4f55]);
  for (let i = 0; i < 4; i++) P.push([box(3.9, 1.7, 0.05, -6.3 + i * 4.2, 1.35, -1.1), 0x8fa6ad]);
  for (const x of [-5, 0, 5]) P.push([box(2.6, 0.08, 0.45, x, 0.5, -0.7), 0x7a5a3c], [box(0.1, 0.46, 0.4, x - 1.1, 0.23, -0.7), 0x4a4f55], [box(0.1, 0.46, 0.4, x + 1.1, 0.23, -0.7), 0x4a4f55]);
  P.push([cyl(0.22, 0.17, 0.75, 8.6, 0, 0.6, 10), 0x3f6b4a]);
  const geo = merge(P);
  for (const s of list) {
    const m = new THREE.Mesh(geo, painted);
    m.name = 'HighwayStop'; m.position.set(s.x, SIDEWALK_Y, s.z); m.rotation.y = s.yaw; m.castShadow = m.receiveShadow = true;
    root.add(m); meshes.push(m);
    ph.addBox(s.x - Math.sin(s.yaw) * 1.1, s.z - Math.cos(s.yaw) * 1.1, 17, 0.4, s.yaw, 2.6);
  }
  fields.push({ update: (x, z) => { for (const m of meshes) m.visible = Math.hypot(m.position.x - x, m.position.z - z) < 450; } });
}

export function buildMagistral(up) {
  const { root, d, b, fields } = up, ph = b.physics, painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const put = (geo, mat, name, x = 0, z = 0, yaw = 0, y = SIDEWALK_Y) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.position.set(x, y, z); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true;
    root.add(m);
    return m;
  };
  thujas(up);
  petrol(up, painted);
  shelters(up, painted);
  if (d.wheel) { wheel(up, painted, put); buildAsman(up, painted); }
  if (d.church?.length) church(d.church, painted, put, ph);
  if (d.mosque) mosque(d.mosque, painted, put, ph);
  site(d, painted, put, ph);
  boards(up);
}

// names of the well-known places, big letters over the facade that faces the highway
function boards({ d, b, root }) {
  for (const r of d.buildings) {
    if (!r.sign) continue;
    const [text, bg, fg] = r.sign, [ax, az, bx, bz] = r.sign_at, L = Math.hypot(bx - ax, bz - az), h = describe(r);
    let nx = (bz - az) / L, nz = -(bx - ax) / L;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, c = r.outer.reduce((a, p) => [a[0] + p[0] / r.outer.length, a[1] + p[1] / r.outer.length], [0, 0]);
    if (nx * (mx - c[0]) + nz * (mz - c[1]) < 0) { nx = -nx; nz = -nz; }
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), font = '800 100px "Arial Narrow", Arial, sans-serif';
    g.font = font;
    cv.width = Math.ceil(g.measureText(text).width + 70); cv.height = 140;
    g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
    g.font = font; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cv.width / 2, 74);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const H = Math.min(3.6, L * 0.6 * cv.height / cv.width), W = H * cv.width / cv.height;
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }), side = new THREE.MeshStandardMaterial({ color: 0x2a2b2d, roughness: 0.7 });
    mat.onBeforeRender = () => { mat.emissiveIntensity = b.shared.uNight.value * 0.9; };
    const m = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.3), [side, side, side, side, mat, side]);
    m.name = 'PlaceName'; m.castShadow = true;
    m.position.set(mx + nx * 0.6, h.y0 + h.wallTop + h.parapet - H * 0.35, mz + nz * 0.6);
    m.rotation.y = Math.atan2(nx, nz);
    root.add(m);
  }
}

// Aisha mosque: a grey dome on a drum and a minaret; the prayer hall itself is a normal house of the map
function mosque([x, z, yaw], painted, put, ph) {
  const T = 0xe6e0cf, D = 0x7f8a8c, y = 7.4, P = [[cyl(5.4, 5.4, 2.6, 0, y, 0, 24), T], [cyl(5.7, 5.7, 0.35, 0, y + 2.5, 0, 24), 0xf2efe6]];
  const dome = (r, u, y0, v) => [new THREE.LatheGeometry([[1, 0], [1.04, 0.2], [0.98, 0.45], [0.8, 0.72], [0.5, 0.95], [0.2, 1.1], [0.04, 1.22], [0.03, 1.5], [0, 1.51]].map(([a, e]) => new THREE.Vector2(a * r, e * r)), 24).translate(u, y0, v), D];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832; P.push([box(1.0, 1.5, 0.12).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * 5.42, y + 1.2, Math.sin(a) * 5.42), 0x243038]); }
  P.push(dome(5.4, 0, y + 2.8, 0));
  const u = 16.5, v = 11.5;
  P.push([box(3.2, 5, 3.2, u, 2.5, v), T], [cyl(1.25, 1.05, 15, u, 5, v, 14), T], [cyl(1.8, 1.8, 0.5, u, 19.5, v, 14), 0xf2efe6], [cyl(0.85, 0.85, 3.2, u, 20, v, 12), T], dome(1.05, u, 23.2, v));
  put(merge(P), painted, 'Mosque', x, z, yaw);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  ph.addBox(x + u * c + v * s, z - u * s + v * c, 3.2, 3.2, yaw, 24);
}

function thujas({ d, root, b, fields }) {
  const list = d.cones || [];
  if (!list.length) return;
  const M = new Float32Array(list.length * 16), snow = b.shared.uSnow;
  list.forEach(([x, z, h], i) => putXf(M, i, x, SIDEWALK_Y - 0.05, z, hash2(x, z) * 6.28, h * (0.85 + 0.3 * hash2(z, x)), h, h * (0.85 + 0.3 * hash2(z, x))));
  // unit height, flame-shaped, dented so that the outline is not a perfect cone
  const shape = (n, rows) => {
    const g = new THREE.LatheGeometry(Array.from({ length: rows + 1 }, (_, i) => { const t = i / rows; return new THREE.Vector2(0.26 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.8 * (1 - t * 0.35), t); }), n), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.round(Math.atan2(p.getZ(i), p.getX(i)) * 9), k = 0.84 + 0.3 * hash2(a + 40, Math.round(p.getY(i) * 31));
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  mat.customProgramCacheKey = () => 'thuja';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = snow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = position + instanceMatrix[3].xyz * 0.37;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;\nuniform float uSnow;\nfloat tH(vec3 p) { return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 4375.85); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
float tn = tH(vT * vec3(34.0, 22.0, 34.0)) * 0.6 + tH(vT * vec3(13.0, 9.0, 13.0)) * 0.4;
diffuseColor.rgb = mix(vec3(0.018, 0.045, 0.014), vec3(0.075, 0.135, 0.040), tn);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.72), uSnow * step(0.45, tn) * 0.8);`);
  };
  fields.push(new Field(root, 'Thuja', M, [{ parts: [{ geometry: shape(11, 9), material: mat }], maxDist: 60, castShadow: true }, { parts: [{ geometry: shape(6, 4), material: mat }], maxDist: 420 }], { step: 8 }));
}

// brand colours: fascia, stripe
const BRANDS = [[/газпромнефть/i, 0x1b5fae, 0xf2f4f6], [/газпром/i, 0x2a7fd0, 0xf2f4f6], [/роснефть/i, 0xf3c21a, 0x2b2b2d], [/bishkek/i, 0x1f7a46, 0xf0d24a], [/jolgo/i, 0xd9542b, 0xf4f4f2], [/./, 0xb8342c, 0xf4f4f2]];
function petrol({ d, root, b, fields }, painted) {
  const list = (d.canopies || []).filter((c) => c[3] < 45), ph = b.physics, groups = new Map();
  const glow = new THREE.MeshStandardMaterial({ color: 0xf4f6f4, emissive: 0xfff6e0, emissiveIntensity: 0.1 });
  glow.onBeforeRender = () => { glow.emissiveIntensity = 0.1 + b.shared.uNight.value * 1.4; };
  for (const [x, z, yaw, L, D, name] of list) {
    const [, main, line] = BRANDS.find(([re]) => re.test(name)), H = 5.2, P = [], G = [], c = Math.cos(yaw), s = Math.sin(yaw);
    P.push([box(L, 0.9, D, 0, H + 0.45), main], [box(L + 0.06, 0.2, D + 0.06, 0, H + 0.2), line], [box(L - 0.3, 0.06, D - 0.3, 0, H - 0.03), 0xe8eaea]);
    const n = Math.max(1, Math.round((L - 3) / 8)), rows = D > 12 ? [-D / 4, D / 4] : [0];
    for (const v of rows) for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * (L - 2);
      P.push([box(3.6, 0.16, 1.1, u, 0.08, v), 0xb9b7ae], [box(0.32, H, 0.32, u - 1.2, H / 2, v), 0xdfe2e2], [box(0.8, 1.7, 0.55, u + 0.4, 1.0, v), 0xf0f1f0], [box(0.82, 0.45, 0.57, u + 0.4, 1.6, v), main], [box(0.5, 0.25, 0.6, u + 0.4, 1.25, v), 0x1c2228]);
      G.push(box(1.1, 0.04, 1.1, u + 1.6, H - 0.08, v), box(1.1, 0.04, 1.1, u - 1.6, H - 0.08, v));
      const w = (a, e) => [x + a * c + e * s, z - a * s + e * c];
      ph.addBox(...w(u, v), 3.6, 1.0, yaw, 1.9);
    }
    // price pillar by the road
    P.push([box(1.7, 5.6, 0.35, L / 2 + 5, 2.8, D / 2 + 2), main], [box(1.4, 2.6, 0.38, L / 2 + 5, 2.6, D / 2 + 2), 0x14181c], [box(1.4, 0.7, 0.38, L / 2 + 5, 4.8, D / 2 + 2), line]);
    ph.addBox(x + (L / 2 + 5) * c + (D / 2 + 2) * s, z - (L / 2 + 5) * s + (D / 2 + 2) * c, 1.7, 0.4, yaw, 5.6);
    const g = new THREE.Group();
    for (const [geo, mat] of [[merge(P), painted], [mergeGeometries(G), glow]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = mat === painted; m.receiveShadow = true; m.name = 'Petrol'; g.add(m); }
    g.position.set(x, b.physics.groundHeight(x, z), z); g.rotation.y = yaw;
    root.add(g);
    groups.set(g, [x, z]);
  }
  fields.push({ update: (x, z) => { for (const [g, p] of groups) g.visible = Math.hypot(p[0] - x, p[1] - z) < 700; } });
}

function wheel({ d, b, fields }, painted, put) {
  const [x, z, R] = d.wheel, N = Math.round(R), hub = R + 4, yaw = -0.69, P = [], W = R / 18, M = 2 * N;
  for (const s of [-1, 1]) {
    for (let i = 0; i < M; i++) for (const r of [R, R - 2.6]) { const a = (i / M) * 6.2832, e = ((i + 1) / M) * 6.2832; P.push([bar([Math.cos(a) * r, Math.sin(a) * r, s * W], [Math.cos(e) * r, Math.sin(e) * r, s * W], 0.16), 0xf2f3f4]); }
    for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832; P.push([bar([0, 0, s * W * 0.7], [Math.cos(a) * R, Math.sin(a) * R, s * W], 0.1), 0xe4e7ea]); }
  }
  for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832; P.push([bar([Math.cos(a) * R, Math.sin(a) * R, -W], [Math.cos(a) * R, Math.sin(a) * R, W], 0.14), 0xf2f3f4]); }
  P.push([new THREE.CylinderGeometry(R / 25, R / 25, W * 2 + 3, 14).rotateX(Math.PI / 2), 0xc33a34]);
  const legs = [];
  for (const s of [-1, 1]) for (const k of [-1, 1]) { const A = [0, hub, s * (W + 1.2)], B = [k * R * 0.38, 0, s * R * 0.3]; legs.push([bar(A, B, 1.1), 0xf2f3f4]); for (const t of [0.35, 0.65]) legs.push([bar([A[0], hub * t, B[2] * (1 - t) + A[2] * t], [B[0] * (1 - t), hub * t, B[2] * (1 - t) + A[2] * t], 0.5), 0xe4e7ea]); }
  legs.push([box(R * 0.9, 0.5, R * 0.68, 0, 0.25), 0x9b9a94], [box(9, 3.2, 5, 0, 2.1, R * 0.3), 0x4a2f86]);
  put(merge(legs), painted, 'WheelLegs', x, z, yaw);
  const lit = painted.clone();          // the rim glows in the evening
  lit.emissive.set(0x7a5cff);
  lit.onBeforeRender = () => { lit.emissiveIntensity = b.shared.uNight.value * 0.9; };
  lit.emissiveIntensity = 0;
  const rim = put(merge(P), lit, 'WheelRim', x, z, yaw, SIDEWALK_Y + hub);
  const cab = merge([[cyl(0.95, 0.95, 1.5, 0, -2.3, 0, 10), 0xffffff], [cyl(1.05, 0.3, 0.5, 0, -0.8, 0, 10), 0xffffff], [cyl(0.05, 0.05, 0.5, 0, -0.35, 0, 5), 0x999999], [cyl(0.97, 0.97, 0.6, 0, -1.75, 0, 10), 0x35444f]]);
  const cabs = new THREE.InstancedMesh(cab, painted, N), m = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < N; i++) cabs.setColorAt(i, col.setHex(i % 6 ? 0xffffff : 0xe9c9d4));
  cabs.name = 'WheelCabs'; cabs.castShadow = true; cabs.frustumCulled = false;
  cabs.position.copy(rim.position); cabs.rotation.y = yaw;
  rim.parent.add(cabs);
  const turn = () => {
    const a0 = performance.now() * 5.2e-5;       // two minutes per turn
    rim.rotation.set(0, yaw, 0); rim.rotateZ(a0);
    for (let i = 0; i < N; i++) { const a = a0 + (i / N) * 6.2832; cabs.setMatrixAt(i, m.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, 0)); }
    cabs.instanceMatrix.needsUpdate = true;
  };
  turn();
  fields.push({ update: (px, pz) => { const e = Math.hypot(px - x, pz - z); cabs.visible = e < 1500; if (e < 900) turn(); } });
  for (const u of [-1, 1]) for (const v of [-1, 1]) { const p = u * R * 0.38, q = v * R * 0.3; b.physics.addBox(x + p * Math.cos(yaw) + q * Math.sin(yaw), z - p * Math.sin(yaw) + q * Math.cos(yaw), 2, 2, yaw, 6); }
  b.physics.addBox(x + R * 0.3 * Math.sin(yaw), z + R * 0.3 * Math.cos(yaw), 9, 5, yaw, 4);
}

// Byzantine cathedral, after a panorama: pale plaster, barrel gables on the four arms, gilded domes
function church(ring, painted, put, ph) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
  const W = 0xcfcabb, T = 0xe6e2d6, K = 0x23282e, L = 39.2, S = 27.6, A = 13.2, h = 13, P = [], G = [];
  const arch = (r, len, along) => { const g = new THREE.CylinderGeometry(r, r, len, 22, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(-Math.PI / 2); return along ? g : g.rotateY(Math.PI / 2); };
  for (const [len, ew] of [[L, true], [S, false]]) {
    P.push([ew ? box(len, h, A, 0, h / 2) : box(A, h, len, 0, h / 2), W], [arch(A / 2, len, ew).translate(0, h, 0), W]);
    P.push([ew ? box(len + 0.5, 1.2, A + 0.5, 0, 0.6) : box(A + 0.5, 1.2, len + 0.5, 0, 0.6), 0x8f8b80], [ew ? box(len + 0.4, 0.35, A + 0.4, 0, h) : box(A + 0.4, 0.35, len + 0.4, 0, h), T]);
    for (const s of [-1, 1]) {
      const at = (o, y, w, hh, hex, dp) => { const g = box(w, hh, dp, o, y, s * (len / 2 + dp / 2 - 0.05)); P.push([ew ? g.rotateY(Math.PI / 2) : g, hex]); };
      for (const o of [-3.6, 0, 3.6]) { at(o, 7.2, 1.7, 5.4, T, 0.18); at(o, 7.2, 1.1, 4.8, K, 0.24); }
      at(0, h + 2.6, 2.0, 2.0, K, 0.2);
      for (const o of [-6.2, 6.2]) at(o, h / 2, 0.8, h, T, 0.3);
      at(0, 1.9, 2.8, 3.6, 0x4a2f1e, 0.4);
    }
  }
  // small windows along the long walls
  for (const s of [-1, 1]) for (const o of [-16, -11.5, 11.5, 16]) P.push([box(1.1, 4.6, 0.2, o, 7.2, s * (A / 2 + 0.05)), K], [box(1.7, 5.2, 0.12, o, 7.2, s * (A / 2 + 0.05)), T]);
  P.push([box(A + 1.4, 8, A + 1.4, 0, h + 4), W], [box(A + 2, 0.4, A + 2, 0, h + 8), T]);
  const dome = (cx, y0, cz, r, dh) => {
    P.push([cyl(r, r, dh, cx, y0, cz, 20), W], [cyl(r + 0.25, r + 0.25, 0.4, cx, y0 + dh - 0.2, cz, 20), T]);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; P.push([box(r * 0.3, dh * 0.6, 0.12).rotateY(-a + Math.PI / 2).translate(cx + Math.cos(a) * r, y0 + dh * 0.5, cz + Math.sin(a) * r), K]); }
    const prof = [[1.02, 0], [1.12, 0.25], [1.1, 0.5], [0.95, 0.8], [0.68, 1.08], [0.36, 1.32], [0.12, 1.55], [0.05, 1.8], [0, 1.82]].map(([a, e]) => new THREE.Vector2(a * r, e * r));
    G.push(new THREE.LatheGeometry(prof, 24).translate(cx, y0 + dh, cz), box(0.14, r * 0.7, 0.14, cx, y0 + dh + r * 2.1, cz), box(r * 0.42, 0.13, 0.13, cx, y0 + dh + r * 2.2, cz));
  };
  dome(0, h + 8, 0, 5, 6.5);
  for (const [u, v] of [[-14.5, 0], [14.5, 0], [0, -9.6], [0, 9.6]]) dome(u, h + A / 2 - 0.8, v, 2.1, 4.2);
  put(merge(P), painted, 'Cathedral', x, z);
  put(mergeGeometries(G.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: 0xe0a83a, metalness: 0.85, roughness: 0.28 }), 'CathedralDomes', x, z);
  ph.addBuildingPoly(ring, 0, 24);
}

// concrete frames and tower cranes of the new housing complex
function site(d, painted, put, ph) {
  const C = 0xa9a69d, all = [];
  const world = (list, x, z, yaw) => { for (const [g, c] of list) all.push([g.rotateY(yaw).translate(x, 0, z), c]); };
  for (const [x, z, a, L, D, n] of d.frames || []) {
    const P = [], nx = Math.round(L / 7), nz = Math.max(2, Math.round(D / 6));
    for (let f = 0; f <= n; f++) P.push([box(L, 0.28, D, 0, f * 3.2 + 0.1), C]);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) P.push([box(0.5, n * 3.2 + (hash2(i, j) < 0.5 ? 1.2 : 0), 0.5, (i / nx - 0.5) * (L - 1), n * 1.6, (j / nz - 0.5) * (D - 1)), C]);
    // brick infill climbs from below
    for (let f = 0; f < n - 1; f++) for (let i = 0; i < nx; i++) for (const s of [-1, 1]) if (hash2(i * 3 + f * 17 + s, x) < 0.8 - f / n) P.push([box(L / nx - 0.6, 2.9, 0.25, ((i + 0.5) / nx - 0.5) * (L - 1), f * 3.2 + 1.7, s * (D / 2 - 0.4)), hash2(i, f) < 0.7 ? 0xb5714d : 0xc9c6bc]);
    world(P, x, z, -a);
    ph.addBox(x, z, L, D, -a, n * 3.2);
  }
  for (const [x, z, yaw] of d.cranes || []) {
    const Y = 0xe0a21c, P = [[box(6, 1.4, 6, 0, 0.7), 0x8e8b83]], H = 52, t = 0.9;
    for (const [u, v] of [[-t, -t], [t, -t], [t, t], [-t, t]]) P.push([box(0.2, H, 0.2, u, H / 2, v), Y]);
    for (let y = 1.5; y < H - 2; y += 2.4) P.push([bar([-t, y, -t], [t, y + 2.4, -t], 0.1), Y], [bar([-t, y, t], [t, y + 2.4, t], 0.1), Y], [bar([-t, y, -t], [-t, y + 2.4, t], 0.1), Y], [bar([t, y, -t], [t, y + 2.4, t], 0.1), Y]);
    for (const s of [-0.7, 0.7]) P.push([box(58, 0.18, 0.18, 18, H + 0.6, s), Y]);
    P.push([box(47, 0.18, 0.18, 23.5, H + 2.0), Y], [box(3.5, 2.4, 1.6, -9, H - 0.4), 0x9a978e], [box(1.6, 2, 1.6, 1.7, H - 0.8, 1.6), 0xf0f0ec], [box(0.25, 8, 0.25, 0, H + 4), Y], [bar([0, H + 8, 0], [38, H + 2, 0], 0.08), 0x333333], [bar([0, H + 8, 0], [-10, H + 0.7, 0], 0.08), 0x333333], [box(0.06, 24, 0.06, 30, H - 12), 0x333333], [box(0.6, 0.9, 0.6, 30, H - 24.4), 0x333333]);
    for (let u = 0; u < 46; u += 2.2) P.push([bar([u, H + 0.6, -0.7], [u + 1.1, H + 2, 0], 0.08), Y], [bar([u + 1.1, H + 2, 0], [u + 2.2, H + 0.6, 0.7], 0.08), Y]);
    world(P, x, z, yaw);
    ph.addBox(x, z, 6, 6, yaw, 50);
  }
  if (all.length) put(merge(all), painted, 'BuildingSite');
}
