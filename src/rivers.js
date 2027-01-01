import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from './shaders.js';
import { SIDEWALK_Y, hash2, makeRng, pointInPolygon } from './config.js';
import { MeshBuf } from './meshBuf.js';
import { Field, putXf } from './field.js';

// The Alamedin inside the city (scripts/build_uptown.py cuts the channel out of the ground): fast grey-green water over concrete
// steps, stony banks, railings on the bridges, and what belongs to single streets: buses at a terminus, names over the cafes.
const WATER_Y = -1.05, STEP = 58;

export function buildRivers(up) {
  const { root, d, b, fields } = up, ph = b.physics, uTime = b.shared.uTime, uSnow = b.shared.uSnow;
  const strip = { w: [[], [], []], s: [[], [], []] }, sills = [], stones = [], rng = makeRng(4027), segs = [];
  const add = (o, P, along) => {          // P = [[x, y, z, across] x 2], appended as one more cross-section
    for (const [x, y, z, a] of P) { o[0].push(x, y, z); o[1].push(a, along); }
    const n = o[0].length / 3;
    if (along > 0) o[2].push(n - 4, n - 2, n - 3, n - 3, n - 2, n - 1);
  };
  for (const r of d.rivers || []) {
    const p = r.pts, half = r.hw, all = half + r.bank;
    const nor = p.map((_, i) => { const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; });
    const at = (i, o, y) => [p[i][0] + nor[i][0] * o, y, p[i][1] + nor[i][1] * o, o];
    const sides = [[[], [], []], [[], [], []], [[], [], []]];
    let s = 0;
    p.forEach((q, i) => {
      if (i) {
        const L = Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]);
        segs.push([p[i - 1][0], p[i - 1][1], q[0], q[1], half, all]);
        if (Math.floor((s + L) / STEP) > Math.floor(s / STEP)) sills.push([(q[0] + p[i - 1][0]) / 2, (q[1] + p[i - 1][1]) / 2, -Math.atan2(nor[i][1], nor[i][0]), half * 2 + 1]);
        for (let k = 0; k < L * 1.5; k++) {
          const sd = rng.next() < 0.5 ? -1 : 1, bed = rng.next() < 0.14, o = sd * (bed ? rng.range(0, half) : rng.range(half - 0.7, all - 0.5)), t = rng.next();
          const y = bed ? WATER_Y - 0.1 : WATER_Y + (-0.04 - WATER_Y) * Math.max(0, (Math.abs(o) - half) / r.bank);
          stones.push([p[i - 1][0] + (q[0] - p[i - 1][0]) * t + nor[i][0] * o, y, p[i - 1][1] + (q[1] - p[i - 1][1]) * t + nor[i][1] * o, 0.18 + 0.5 * rng.next() ** 2]);
        }
        s += L;
      }
      const e = i ? s : 0;
      add(sides[0], [at(i, -half - 0.3, WATER_Y), at(i, half + 0.3, WATER_Y)], e);
      add(sides[1], [at(i, -all - 0.1, -0.04), at(i, -half + 0.4, WATER_Y - 0.25)], e);
      add(sides[2], [at(i, half - 0.4, WATER_Y - 0.25), at(i, all + 0.1, -0.04)], e);
    });
    sides.forEach((o, k) => {
      const t = k ? strip.s : strip.w, base = t[0].length / 3;
      t[0].push(...o[0]); t[1].push(...o[1]); t[2].push(...o[2].map((v) => v + base));
    });
  }
  const mesh = ([pos, uv, idx], mat, name) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.name = name; m.receiveShadow = true;
    root.add(m);
  };
  const patched = (key, opts, frag) => {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...opts });
    m.customProgramCacheKey = () => key;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime; sh.uniforms.uSnow = uSnow;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vR;\nuniform float uTime, uSnow;\n${NOISE_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`);
    };
    return m;
  };
  if (strip.w[0].length) {
    mesh(strip.w, patched('city-river', { roughness: 0.16 }, `float st = mod(vR.y, ${STEP}.0), fall = smoothstep(9.0, 0.0, st) + smoothstep(${STEP - 1}.0, ${STEP}.0, st);
vec2 fl = vec2(vR.x * 0.6, vR.y * 0.17 - uTime * 0.7);
float foam = smoothstep(0.62, 0.86, fbm(fl * 1.7) * 0.7 + 0.42 * vnoise(vec2(vR.x * 1.9, vR.y * 0.8 - uTime * 2.6)) + 0.32 * fall);
diffuseColor.rgb = mix(vec3(0.105, 0.135, 0.105), vec3(0.50, 0.54, 0.51), foam * 0.7);`), 'CityRiver');
    mesh(strip.s, patched('city-river-bank', { roughness: 0.96 }, `float g = vnoise(vR * 2.7) * 0.5 + vnoise(vR * 7.3) * 0.5;
diffuseColor.rgb = mix(vec3(0.13, 0.125, 0.11), vec3(0.36, 0.35, 0.32), g);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.64, 0.70), uSnow * smoothstep(0.3, 0.6, g) * 0.8);`), 'CityRiverBank');
  }

  // concrete steps across the bed
  const box = (sx, sy, sz, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  const conc = new THREE.MeshStandardMaterial({ color: 0x8b8a84, roughness: 0.92 });
  const M = new Float32Array(sills.length * 16);
  sills.forEach(([x, z, yaw, w], i) => putXf(M, i, x, WATER_Y, z, yaw, w, 1, 1));
  if (sills.length) fields.push(new Field(root, 'RiverStep', M, [{ parts: [{ geometry: box(1, 0.5, 0.7, 0, -0.17, 0), material: conc }], maxDist: 420 }], { step: 10 }));
  const open = (d.channel || []).map((r) => [r, Math.min(...r.map((q) => q[0])), Math.max(...r.map((q) => q[0])), Math.min(...r.map((q) => q[1])), Math.max(...r.map((q) => q[1]))]);
  const wet = stones.filter(([x, , z, s]) => open.some(([r, x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1 && pointInPolygon(x, z, r) && !r.some((q, i) => segDist(x, z, [...q, ...r[(i + 1) % r.length]]) < s)));
  stones.length = 0; stones.push(...wet);       // none under the bridges
  const rock = new THREE.IcosahedronGeometry(1, 0), S = new Float32Array(stones.length * 16);
  stones.forEach(([x, y, z, s], i) => putXf(S, i, x, y, z, hash2(x, z) * 6.28, s * 1.3, s * 0.75, s));
  if (stones.length) {
    const stone = new THREE.MeshStandardMaterial({ color: 0x86847c, roughness: 0.94, flatShading: true });
    fields.push(new Field(root, 'RiverStone', S, [{ parts: [{ geometry: rock, material: stone }], maxDist: 90 }], { step: 8 }));
  }

  // bridge faces, and railings where the channel meets a road
  const rim = new MeshBuf(), rails = [];
  for (const ring of d.channel || []) {
    rim.ringWalls(ring, -1.6, SIDEWALK_Y, true, [0, 0], [1, 1, 1, 1], [0, 0, 0, 0], 0, false, false);
    ring.forEach((q, i) => {
      const n = ring[(i + 1) % ring.length], L = Math.hypot(n[0] - q[0], n[1] - q[1]), x = (q[0] + n[0]) / 2, z = (q[1] + n[1]) / 2;
      let best = 1e9, all = 0;
      for (const s of segs) { const e = segDist(x, z, s); if (e < best) { best = e; all = s[5]; } }
      if (L > 1.5 && best < all - 0.4) for (let k = 0, m = Math.max(1, Math.round(L / 2)); k < m; k++) rails.push([q[0] + (n[0] - q[0]) * (k + 0.5) / m, q[1] + (n[1] - q[1]) * (k + 0.5) / m, -Math.atan2(n[1] - q[1], n[0] - q[0]), L / m]);
    });
  }
  if (!rim.isEmpty()) b._addMeshBuf(rim, b.mats.concrete, 'CityRiverWalls', root, false);
  if (rails.length) {
    const g = mergeGeometries([box(1, 0.06, 0.06, 0, 1.0), box(1, 0.04, 0.04, 0, 0.18), box(0.04, 1.0, 0.06, -0.48, 0.5), ...[-0.3, -0.1, 0.1, 0.3].map((x) => box(0.012, 0.8, 0.025, x, 0.58))]);
    const R = new Float32Array(rails.length * 16);
    rails.forEach(([x, z, yaw, L], i) => { putXf(R, i, x, SIDEWALK_Y, z, yaw, L, 1, 1); ph.addBox(x, z, L, 0.12, yaw, 1.0); });
    fields.push(new Field(root, 'BridgeRail', R, [{ parts: [{ geometry: g, material: new THREE.MeshStandardMaterial({ color: 0x3f6f63, roughness: 0.6 }) }], maxDist: 260, castShadow: false }], { step: 8 }));
  }
  ph.loadChannel(d.channel || [], segs, WATER_Y - 0.15);
}

export function segDist(x, z, [ax, az, bx, bz]) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

// what one street has and the others have not
export function buildStreetThings(up) {
  const { root, d, b, fields } = up, bus = b.carLib.find((c) => c.fleet && c.isBus) || b.carLib.find((c) => c.name.includes('bus') && c.name !== 'shuttle_bus' && c.farParts?.length) || b.carLib.find((c) => c.isBus && c.farParts?.length);
  if (bus && d.buses?.length) {
    const M = new Float32Array(d.buses.length * 16);
    d.buses.forEach(([x, z, yaw], i) => { putXf(M, i, x, 0, z, yaw); b.physics.addBox(x, z, bus.width, bus.length, yaw, bus.height); });
    if (bus.fleet) {      // the city bus of the fleet: green, all its levels
      const C = new Float32Array(d.buses.length * 3), col = new THREE.Color().setRGB(0.05, 0.42, 0.16, THREE.SRGBColorSpace); d.buses.forEach((_, i) => col.toArray(C, i * 3));
      fields.push(new Field(root, 'TerminusBus', M, [...bus.levels, { parts: bus.farParts, maxDist: 260 }], { colors: C, step: 8 }));
    } else fields.push(new Field(root, 'TerminusBus', M, [{ parts: bus.farParts.map((p) => ({ geometry: p.geometry, material: p.material })), maxDist: 260, castShadow: true }], { step: 8 }));
  }
  const B = d.boards || [];
  if (!B.length) return;
  const H = 128, cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = 1024; cv.height = 2 ** Math.ceil(Math.log2(B.length * H));
  const pos = [], nor = [], uv = [], idx = [], BG = ['#5b1f1a', '#f4efe2', '#23303c', '#0f5a3c', '#a51f22', '#2a2320'];
  B.forEach(([x, z, nx, nz, w, text], i) => {
    const bg = BG[i % BG.length];
    g.fillStyle = bg; g.fillRect(0, i * H, 1024, H);
    g.fillStyle = i % BG.length === 1 ? '#8c1c1c' : '#ffe9b8';
    g.font = '700 92px Oswald, "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 512, i * H + H / 2 + 5, 940);
    const h = w / 8, y = 2.95, rx = nz * w / 2, rz = -nx * w / 2, X = x + nx * 0.25, Z = z + nz * 0.25, n = pos.length / 3, v1 = 1 - (i * H) / cv.height, v0 = 1 - ((i + 1) * H) / cv.height;
    pos.push(X - rx, y, Z - rz, X + rx, y, Z + rz, X + rx, y + h, Z + rz, X - rx, y + h, Z - rz);
    for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
    uv.push(0, v0, 1, v0, 1, v1, 0, v1);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 });
  mat.onBeforeRender = () => { mat.emissiveIntensity = b.shared.uNight.value * 0.9; };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, mat);
  m.name = 'StreetBoards';
  root.add(m);
}
