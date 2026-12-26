import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from './shaders.js';
import { SIDEWALK_Y, hash2 } from './config.js';

// KSTU, the "Polytechnic Institute" portico, on the avenue side of the OSM footprint 52703994, and the square in front of it.
// After the Commons photo "April 2012. Kyrgyz State Technical University named after I. Razzakov":
// white temple front of five bays, two-storey arched windows, pilasters, gable with the diamond emblem,
// brick-red stairs between white parapets, flags over the doors; lawn with rose beds between two paved alleys.
// The wings (footprint edges and roofs) are drawn by publicHouses.js, kind "poly".
const FACE = [-1340.66, 3486.53];      // middle of the avenue facade of the central block
const WIDTH = 21.3, OUT = 5.0;         // m: facade width, how far the portico stands in front of it
const YAW = -Math.PI / 2 - 0.0485;     // local +z looks at the avenue (west), local +x south
const FAR = 420;

const C = {
  white: 0xe9e8e4, wall: 0xd9e4df, brick: 0x7f2f23, step: 0x9d9992, roof: 0x6b3527, dark: 0x32302e, door: 0x5c211b, blue: 0x1c3f94, frame: 0xf2f2f0,
  iron: 0x1d2322, wood: 0x7a5232, conc: 0xb9b6ae, plate: 0x6e1b18, gold: 0xb8923a, kerb: 0x9a5145, leaf: 0x2f4a22, stem: 0x4a2f22, steel: 0xb9bcbe,
};

function bagOf() {
  const list = [];
  const put = (c, geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, col = new Float32Array(n * 3), k = new THREE.Color(c);
    for (let i = 0; i < n; i++) k.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    list.push(g);
  };
  return { list, put, box: (c, sx, sy, sz, x, y, z) => put(c, new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z)), merge: () => mergeGeometries(list) };
}

// vertex-coloured solids: plaster wash, dust at the foot, snow on top
function solidMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  m.customProgramCacheKey = () => 'poly-solid';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW;\nvarying float vSU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSW = (modelMatrix * vec4(position, 1.0)).xyz; vSU = normal.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;\nvarying vec3 vSW;\nvarying float vSU;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 su = vec2(vSW.x + vSW.z, vSW.y);
  diffuseColor.rgb *= (0.9 + 0.17 * fbm(su * vec2(0.35, 0.22))) * (1.0 - 0.10 * smoothstep(0.5, 0.9, vnoise(vec2(su.x * 3.0, su.y * 0.12))));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.54, 0.60), uSnow * smoothstep(0.4, 0.7, vSU));`);
  };
  return m;
}

// ground of the square: uv = metres, color.r = 0 lawn, 1 pavers, 2 soil
function groundMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.customProgramCacheKey = () => 'poly-ground';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow; sh.uniforms.uWetness = shared.uWetness;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vKd;\nvarying vec2 vGU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKd = aKind; vGU = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;\nuniform float uWetness;\nvarying float vKd;\nvarying vec2 vGU;`)
      .replace('#include <color_fragment>', `
  float gn = fbm(vGU * 0.5), px = fwidth(vGU.x) + fwidth(vGU.y); vec3 gc;
  if (vKd < 0.5) { gc = mix(vec3(0.075, 0.135, 0.030), vec3(0.15, 0.20, 0.055), gn) * (0.75 + 0.5 * vnoise(vGU * 21.0)); gc = mix(gc, vec3(0.20, 0.17, 0.09), smoothstep(0.62, 0.8, fbm(vGU * 0.9 + 7.0)) * 0.6); }
  else if (vKd < 1.5) {                      // concrete hexagon-like pavers: staggered 0.3 m tiles
    float row = floor(vGU.y / 0.26); vec2 q = vec2(vGU.x / 0.3 + mod(row, 2.0) * 0.5, vGU.y / 0.26), f = fract(q); f.x += (abs(f.y - 0.5) - 0.25) * 0.18 * sign(f.x - 0.5);
    float j = 1.0 - smoothstep(0.03, 0.06 + px * 2.0, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    gc = mix(vec3(0.36, 0.33, 0.30), vec3(0.43, 0.36, 0.32), h21(floor(q) + 2.0)) * (0.8 + 0.35 * gn); gc *= 1.0 - 0.45 * j * clamp(1.3 - px * 9.0, 0.0, 1.0);
  } else gc = mix(vec3(0.17, 0.115, 0.07), vec3(0.26, 0.185, 0.12), vnoise(vGU * 5.0)) * (0.8 + 0.4 * vnoise(vGU * 23.0));
  gc *= 1.0 - 0.35 * uWetness; gc = mix(gc, vec3(0.50, 0.54, 0.60), uSnow * 0.92);
  diffuseColor.rgb = gc;`);
  };
  return m;
}

// cloth: uv.x from the pole to the free end; aFlag = pattern, phase. 0 state flag, 1 university blue, 2 plain colour
function flagMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, vertexColors: true });
  m.customProgramCacheKey = () => 'poly-flag';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute vec3 aFlag;\nvarying vec2 vFU;\nvarying float vFP;\nvarying float vFold;')
      .replace('#include <beginnormal_vertex>', `
  float ph = uTime * 4.2 + aFlag.y * 5.0, fx = uv.x, amp = aFlag.z * fx;
  float dz = cos(fx * 9.0 - ph + uv.y * 1.3) * 9.0;
  vec3 objectNormal = normalize(normal - vec3(normal.z, 0.0, -normal.x) * dz * 0.055);`)
      .replace('#include <begin_vertex>', `vFU = uv; vFP = aFlag.x; vFold = dz;
  vec3 transformed = position + normal * (sin(fx * 9.0 - ph + uv.y * 1.3) * 0.13 + sin(fx * 17.0 - ph * 1.7) * 0.04) * amp;
  transformed.y -= amp * (0.16 + 0.12 * fx) - 0.05 * amp * sin(ph * 0.6);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFU;\nvarying float vFP;\nvarying float vFold;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 fp = (vFU - 0.5) * vec2(1.65, 1.0); float fr = length(fp), fa = atan(fp.y, fp.x);
  if (vFP < 0.5) {                             // sun of forty rays with the tunduk inside
    float ray = 0.23 + 0.09 * cos(fa * 40.0), sun = step(fr, ray) * step(0.19, fr) + step(abs(fr - 0.165), 0.012);
    vec2 r1 = vec2(fp.x + fp.y, fp.x - fp.y) * 0.707; sun += step(fr, 0.16) * max(step(abs(fract(r1.x / 0.045) - 0.5), 0.2) * step(abs(r1.x), 0.07), step(abs(fract(r1.y / 0.045) - 0.5), 0.2) * step(abs(r1.y), 0.07));
    diffuseColor.rgb = mix(vec3(0.60, 0.018, 0.03), vec3(0.90, 0.62, 0.03), clamp(sun, 0.0, 1.0));
  } else if (vFP < 1.5) { float e = abs(fp.x) + abs(fp.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9), step(abs(e - 0.26), 0.035) + step(e, 0.11)); }
  diffuseColor.rgb *= 0.88 + 0.014 * vFold;`);
  };
  return m;
}

export function buildPolytech(parent, builder) {
  const g = new THREE.Group(), shared = builder.shared, ph = builder.physics;
  g.name = 'Polytech';
  g.position.set(FACE[0], SIDEWALK_Y, FACE[1]);
  g.rotation.y = YAW;
  g.updateMatrixWorld(true);
  const cy = Math.cos(YAW), sy = Math.sin(YAW), at = (x, z) => [FACE[0] + x * cy + z * sy, FACE[1] - x * sy + z * cy];
  const { put, box, merge } = bagOf(), glassL = [], flags = [], globes = [];
  const pane = (geo) => { const q = geo.index ? geo.toNonIndexed() : geo; q.deleteAttribute('uv'); glassL.push(q); };
  const cyl = (c, r0, r1, h, x, y, z, n = 10) => put(c, new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y + h / 2, z));
  const flag = (w, h, x, y, z, rot, kind, col) => {
    const q = new THREE.PlaneGeometry(w, h, 14, 4).translate(w / 2, 0, 0).toNonIndexed(), n = q.attributes.position.count, k = new THREE.Color(col), a = new Float32Array(n * 3), c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = kind; a[i * 3 + 1] = x * 0.37 + flags.length; a[i * 3 + 2] = w; k.toArray(c, i * 3); }
    q.setAttribute('aFlag', new THREE.BufferAttribute(a, 3)); q.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (rot.z) q.rotateZ(rot.z);
    flags.push(q.rotateY(rot.y || 0).translate(x, y, z));
  };

  // ---------------- portico
  const P = 2.2, EAVE = 14.6, Z = OUT, W = WIDTH, bay = W / 5, D = 0.42;       // plinth height, cornice, front plane, wall thickness
  box(C.wall, W, EAVE - P, OUT - D, 0, P + (EAVE - P) / 2, (Z - D) / 2);
  box(C.brick, W + 0.3, P, OUT, 0, P / 2, Z - OUT / 2 + 0.1);
  const front = new THREE.Shape([[-W / 2, P], [W / 2, P], [W / 2, EAVE], [-W / 2, EAVE]].map(([x, y]) => new THREE.Vector2(x, y)));
  const r = 0.98, y0 = P + 4.6, y1 = EAVE - 4.3;
  for (let i = 0; i < 5; i++) {
    const x = -W / 2 + (i + 0.5) * bay, mid = i > 0 && i < 4, dh = mid ? 3.4 : 3.1, db = mid ? 0.02 : 0.65, a = new THREE.Path(), d = new THREE.Path();
    a.moveTo(x - r, y0); a.lineTo(x + r, y0); a.lineTo(x + r, y1); a.absarc(x, y1, r, 0, Math.PI); a.lineTo(x - r, y0);
    d.moveTo(x - 1.05, P + db); d.lineTo(x + 1.05, P + db); d.lineTo(x + 1.05, P + dh); d.lineTo(x - 1.05, P + dh); d.lineTo(x - 1.05, P + db);
    front.holes.push(a, d);
    const zg = Z - D + 0.06, top = y1 + r;
    pane(new THREE.PlaneGeometry(2 * r, top - y0).translate(x, (top + y0) / 2, zg));
    for (const mx of [-r + 0.05, -0.34, 0.34, r - 0.05]) box(C.frame, 0.09, Math.sqrt(Math.max(0, r * r - mx * mx)) + y1 - y0, 0.1, x + mx, (y0 + y1 + Math.sqrt(Math.max(0, r * r - mx * mx))) / 2, zg + 0.05);
    for (let y = y0 + 0.05; y <= y1 + 0.1; y += (y1 - y0) / 4) box(C.frame, r * 2, 0.09, 0.09, x, y, zg + 0.05);
    put(C.frame, new THREE.TorusGeometry(r - 0.04, 0.06, 5, 16, Math.PI).translate(x, y1, zg + 0.05));
    put(C.white, new THREE.RingGeometry(r + 0.02, r + 0.26, 20, 1, 0, Math.PI).translate(x, y1, Z + 0.045));
    box(C.white, 0.34, 0.5, 0.14, x, y1 + r + 0.12, Z + 0.06);                 // keystone
    box(C.white, 2 * r + 0.5, 0.14, 0.24, x, y0 - 0.07, Z + 0.1);              // sill
    box(C.white, 2 * r + 0.3, 0.95, 0.05, x, y0 - 0.75, Z + 0.025);
    if (mid) {                                                                  // glazed transom over panelled double doors
      pane(new THREE.PlaneGeometry(2.1, 0.8).translate(x, P + 3.0, zg));
      for (const s of [-1, 1]) {
        box(C.door, 1.0, 2.55, 0.09, x + s * 0.52, P + 1.3, zg + 0.05);
        for (const [py, phh] of [[0.62, 0.75], [1.75, 1.05]]) box(0x4a1813, 0.68, phh, 0.03, x + s * 0.52, P + py, zg + 0.105);
        box(C.gold, 0.05, 0.42, 0.08, x + s * 0.13, P + 1.2, zg + 0.14);
      }
      box(C.frame, 2.1, 0.1, 0.12, x, P + 2.62, zg + 0.05); box(C.frame, 0.07, 0.75, 0.1, x, P + 3.0, zg + 0.05);
    } else {
      pane(new THREE.PlaneGeometry(2.1, 2.45).translate(x, P + 1.88, zg));
      for (const mx of [-0.98, 0, 0.98]) box(C.frame, 0.09, 2.45, 0.1, x + mx, P + 1.88, zg + 0.05);
      for (const my of [0.7, 2.35, 3.05]) box(C.frame, 2.1, 0.09, 0.1, x, P + my, zg + 0.05);
      box(C.white, 2.4, 0.12, 0.22, x, P + 0.6, Z + 0.09);
    }
    box(C.white, 2.7, 0.16, 0.34, x, P + 3.62, Z + 0.16);
    for (const s of [-1, 1]) box(C.white, 0.18, 0.4, 0.24, x + s * 1.15, P + 3.36, Z + 0.1);
  }
  put(C.wall, new THREE.ExtrudeGeometry(front, { depth: D, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, Z - D));
  for (let i = 0; i <= 5; i++) {                                               // pilasters, wide ones on the corners
    const w = i === 0 || i === 5 ? 1.5 : 1.7, x = Math.max(-W / 2 + 0.75, Math.min(W / 2 - 0.75, -W / 2 + i * bay)), h = EAVE - 2.6 - P;
    box(C.white, w, h, 0.38, x, P + h / 2, Z + 0.15);
    box(C.white, w + 0.24, 0.5, 0.52, x, P + 0.25, Z + 0.18);
    box(C.white, w + 0.18, 0.14, 0.48, x, EAVE - 3.25, Z + 0.17);
    box(C.white, w + 0.34, 0.3, 0.62, x, EAVE - 2.75, Z + 0.2);
    if (i > 0 && i < 5) { box(C.plate, 0.85, 0.62, 0.05, x, P + 2.0, Z + 0.37); box(C.gold, 0.6, 0.05, 0.02, x, P + 2.12, Z + 0.4); box(C.gold, 0.5, 0.04, 0.02, x, P + 1.98, Z + 0.4); box(C.gold, 0.55, 0.04, 0.02, x, P + 1.86, Z + 0.4); }
  }
  box(C.white, W + 0.2, 2.6, 0.5, 0, EAVE - 1.3, Z + 0.12);                 // frieze with the name
  box(C.white, W + 0.5, 0.22, 0.75, 0, EAVE - 2.4, Z + 0.12);
  box(C.white, W + 0.9, 0.2, OUT + 0.9, 0, EAVE - 0.12, Z - OUT / 2 + 0.25);
  box(C.white, W + 1.4, 0.3, OUT + 1.4, 0, EAVE + 0.17, Z - OUT / 2 + 0.35);
  for (let i = 0; i < 44; i++) box(C.white, 0.2, 0.17, 0.2, -W / 2 + 0.25 + (i * (W - 0.5)) / 43, EAVE - 0.3, Z + 0.46);
  for (const s of [-1, 1]) { cyl(C.white, 0.08, 0.08, EAVE - 0.6, s * (W / 2 + 0.12), 0.3, Z - 1.2, 7); }
  box(C.blue, 3.4, 0.35, 1.5, 2 * bay, P + 3.95, Z + 0.95);
  // gable: tympanum set back behind a raking cornice
  const H = 4.2, G = new THREE.Shape([new THREE.Vector2(-W / 2 - 0.4, 0), new THREE.Vector2(W / 2 + 0.4, 0), new THREE.Vector2(0, H)]);
  put(C.white, new THREE.ExtrudeGeometry(G, { depth: OUT + 5.8, bevelEnabled: false }).translate(0, EAVE + 0.32, -6));
  const slope = Math.atan2(H, W / 2 + 0.4), len = Math.hypot(H, W / 2 + 0.4) + 0.6;
  for (const s of [-1, 1]) {
    put(C.roof, new THREE.BoxGeometry(len, 0.12, OUT + 7.7).rotateZ(-s * slope).translate(s * (W / 4 + 0.35), EAVE + 0.60 + H / 2, -0.15));
    put(C.white, new THREE.BoxGeometry(len - 0.2, 0.34, 0.75).rotateZ(-s * slope).translate(s * (W / 4 + 0.28), EAVE + 0.36 + H / 2, Z + 0.18));
  }
  const ez = Z - 0.18;                                                          // emblem: diamond in a ring over spread wings
  put(C.dark, new THREE.OctahedronGeometry(0.62).scale(0.75, 1.25, 0.22).translate(0, EAVE + 2.45, ez + 0.05));
  put(C.white, new THREE.OctahedronGeometry(0.34).scale(0.75, 1.25, 0.3).translate(0, EAVE + 2.45, ez + 0.12));
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) put(C.brick, new THREE.BoxGeometry(1.25 - k * 0.22, 0.13, 0.12).rotateZ(s * (0.18 + k * 0.05)).translate(s * (0.72 - k * 0.06), EAVE + 1.55 - k * 0.15, ez + 0.05));
  cyl(C.dark, 0.03, 0.05, 6, 0, EAVE + H + 0.3, 1, 5);
  // stairs, parapets, handrails
  for (let i = 0; i < 9; i++) box(C.step, W - 3, (P / 9) * (9 - i), 0.42, 0, (P / 9) * (9 - i) / 2, Z + 2.2 + i * 0.4);
  box(C.step, W - 3, P, 2.2, 0, P / 2, Z + 1.05);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.8);
    box(C.brick, 1.3, P + 0.55, 2.4, x, (P + 0.55) / 2, Z + 1.2); box(C.white, 1.5, 0.18, 2.6, x, P + 0.64, Z + 1.2);
    const sl = new THREE.Shape([[0, 0], [3.8, 0], [3.8, 0.75], [0, P + 0.55]].map(([a, b]) => new THREE.Vector2(a, b)));
    put(C.brick, new THREE.ExtrudeGeometry(sl, { depth: 1.1, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x + 0.55, 0, Z + 2.4));
    const la = Math.atan2(P - 0.2, 3.8), ll = Math.hypot(P - 0.2, 3.8);
    put(C.white, new THREE.BoxGeometry(1.3, 0.16, ll + 0.1).rotateX(la).translate(x, 0.75 + (P - 0.2) / 2 + 0.06, Z + 2.4 + 1.9));
    const hx = s * 3.2;
    for (let k = 0; k < 4; k++) cyl(C.steel, 0.025, 0.025, 0.95, hx, P - (k * P) / 3.4, Z + 2.2 + (k * 3.5) / 3.4, 6);
    put(C.steel, new THREE.BoxGeometry(0.05, 0.05, Math.hypot(3.2, 1.98)).rotateX(Math.atan2(1.98, 3.2)).translate(hx, P + 0.95 - 0.97, Z + 2.2 + 1.55));
  }
  // flags on slanted brackets over the doors
  [[0, 0xc8102e], [1, 0x1f4fa8], [2, 0xe0b020], [0, 0xc8102e]].forEach(([k, c], i) => {
    const x = -W / 2 + (i + 1) * bay, bx = x, by = P + 4.55, l = 2.1, t = 0.75;
    put(C.steel, new THREE.CylinderGeometry(0.025, 0.03, l, 6).translate(0, l / 2, 0).rotateX(t).translate(bx, by, Z + 0.35));
    put(C.gold, new THREE.SphereGeometry(0.055, 6, 5).translate(bx, by + l * Math.cos(t), Z + 0.35 + l * Math.sin(t)));
    flag(1.25, 0.8, bx, by + l * Math.cos(t) - 0.45, Z + 0.3 + l * Math.sin(t), { y: 0.45 }, k, c);
  });

  // ---------------- the square: x across, z towards the avenue
  const ground = { pos: [], uv: [], kind: [], idx: [] };
  const flat = (x0, x1, z0, z1, k, y) => {
    const m = Math.ceil((z1 - z0) / 8), nx = Math.ceil((x1 - x0) / 13);      // short pieces follow the relief (terrain.js)
    if (m > 1 || nx > 1) { for (let i = 0; i < m; i++) for (let j = 0; j < nx; j++) flat(x0 + ((x1 - x0) * j) / nx, x0 + ((x1 - x0) * (j + 1)) / nx, z0 + ((z1 - z0) * i) / m, z0 + ((z1 - z0) * (i + 1)) / m, k, y); return; }
    const n = ground.kind.length;
    for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]) { ground.pos.push(x, y, z); ground.uv.push(x, z); ground.kind.push(k); }
    ground.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const kerb = (x0, x1, z0, z1, c = C.kerb, t = 0.14, h = 0.16) => {
    box(c, x1 - x0, h, t, (x0 + x1) / 2, h / 2 - 0.02, z0 + t / 2); box(c, x1 - x0, h, t, (x0 + x1) / 2, h / 2 - 0.02, z1 - t / 2);
    box(c, t, h, z1 - z0 - 2 * t, x0 + t / 2, h / 2 - 0.02, (z0 + z1) / 2); box(c, t, h, z1 - z0 - 2 * t, x1 - t / 2, h / 2 - 0.02, (z0 + z1) / 2);
  };
  const ZS = Z + 5.6, Z1 = 19.5, ZA = 29.0, ZB = 33.6, ZE = 61.5, A0 = 5.4, A1 = 9.2, SX = 25;
  flat(-SX, SX, ZS, Z1, 1, 0.035);                                              // apron before the stairs
  flat(-SX, SX, ZA, ZB, 1, 0.035);                                              // the cross path the pedestrians use
  flat(-SX, SX, ZE, ZE + 3, 1, 0.035);
  const lawns = [[-A0, A0, Z1, ZA], [-A0, A0, ZB, ZE], [-SX, -A1, Z1, ZA], [A1, SX, Z1, ZA], [-SX, -A1, ZB, ZE], [A1, SX, ZB, ZE]];
  for (const [x0, x1, z0, z1] of lawns) { flat(x0, x1, z0, z1, 0, 0.06); kerb(x0, x1, z0, z1); }
  for (const s of [-1, 1]) for (const [a, b] of [[Z1, ZA], [ZB, ZE]]) flat(Math.min(s * A0, s * A1), Math.max(s * A0, s * A1), a, b, 1, 0.035);
  const beds = [[-3.7, 3.7, ZB + 2.4, 45.5], [-3.7, 3.7, 47.6, ZE - 2.4], [-3.7, 3.7, Z1 + 2, ZA - 2]], roses = [], tufts = [];
  for (const [x0, x1, z0, z1] of beds) {
    flat(x0, x1, z0, z1, 2, 0.085);
    for (let z = z0 + 0.6; z < z1 - 0.3; z += 1.15) for (let x = x0 + 0.6; x < x1 - 0.3; x += 1.05) { const q = hash2(x * 3.1, z * 1.7); if (q > 0.1) roses.push([x + (q - 0.5) * 0.35, z + (hash2(z, x) - 0.5) * 0.35, 0.6 + 0.4 * hash2(x, z * 2.2)]); }
  }
  for (const [x0, x1, z0, z1] of lawns) {
    const n = Math.round((x1 - x0) * (z1 - z0) * 3.5);
    for (let i = 0; i < n; i++) {
      const x = x0 + 0.25 + hash2(i * 1.31, x0 + z0) * (x1 - x0 - 0.5), z = z0 + 0.25 + hash2(z1 - x1, i * 2.17) * (z1 - z0 - 0.5);
      if (!beds.some((b) => x > b[0] - 0.1 && x < b[1] + 0.1 && z > b[2] - 0.1 && z < b[3] + 0.1)) tufts.push([x, z]);
    }
  }
  // benches with iron sides, litter bins, globe lamps along the alleys
  for (const s of [-1, 1]) {
    for (const z of [24, 38.5, 46.5, 54.5]) {
      const x = s * (A1 + 0.75), [wx, wz] = at(x, z);
      if (z > 20) box(C.conc, 1.2, 0.07, 2.3, x, 0.06, z);
      for (const e of [-0.8, 0.8]) { box(C.iron, 0.46, 0.06, 0.06, x, 0.42, z + e); box(C.iron, 0.06, 0.42, 0.06, x - s * 0.2, 0.21, z + e); box(C.iron, 0.06, 0.9, 0.06, x + s * 0.24, 0.45, z + e); box(C.iron, 0.44, 0.05, 0.06, x, 0.64, z + e); }
      for (let k = 0; k < 4; k++) box(C.wood, 0.1, 0.035, 1.9, x - s * (0.2 - k * 0.125), 0.465, z);
      for (let k = 0; k < 3; k++) box(C.wood, 0.03, 0.09, 1.9, x + s * (0.2 + k * 0.015), 0.6 + k * 0.13, z);
      cyl(C.iron, 0.2, 0.15, 0.55, x, 0.1, z + 1.55, 10);
      ph.addBox(wx, wz, 0.6, 1.9, YAW, 0.9);
    }
    for (const z of [20.5, 28, 35, 42.6, 50.6, 59.5]) lamp(s * (A1 + 0.42), z);
  }
  function lamp(x, z) {
    box(C.conc, 0.5, 0.3, 0.5, x, 0.15, z);
    cyl(C.iron, 0.13, 0.19, 0.7, x, 0.3, z, 12); cyl(C.iron, 0.15, 0.15, 0.08, x, 1.0, z, 12); cyl(C.iron, 0.05, 0.075, 2.5, x, 1.05, z, 8); cyl(C.iron, 0.1, 0.1, 0.06, x, 2.4, z, 10);
    cyl(C.iron, 0.16, 0.07, 0.14, x, 3.52, z, 10);
    globes.push([x, 3.85, z]);
    const [wx, wz] = at(x, z);
    ph.addCircle(wx, wz, 0.22, 3.5);
    if (hash2(x, z) < 0.6) builder.lampSpots?.push({ x: wx, y: SIDEWALK_Y + 3.6, z: wz, color: 0xfff0d6, intensity: 10 });
  }
  // three tall flagpoles by the apron
  [[0, 0xc8102e], [1, 0x1b49a0], [2, 0xf0f0ec]].forEach(([k, c], i) => {
    const x = 12.6 + i * 2.1, z = Z1 + 1.6, h = i === 0 ? 10.5 : 9.3, [wx, wz] = at(x, z);
    cyl(C.conc, 0.4, 0.45, 0.3, x, 0, z, 12); cyl(C.steel, 0.035, 0.075, h, x, 0.3, z, 8); put(C.gold, new THREE.SphereGeometry(0.1, 8, 6).translate(x, h + 0.35, z));
    flag(2.6, 1.6, x + 0.05, h - 0.65, z, { y: 0.25 }, k, c);
    ph.addCircle(wx, wz, 0.2, 5);
  });
  // information board
  const bz = 57.5, bxx = -A1 - 2.6, [ix, iz] = at(bxx, bz);
  for (const s of [-1, 1]) cyl(C.iron, 0.045, 0.045, 2.35, bxx + s * 1.35, 0, bz, 8);
  box(C.iron, 2.8, 1.5, 0.08, bxx, 1.45, bz); box(C.roof, 3.1, 0.07, 0.6, bxx, 2.4, bz + 0.05);
  ph.addBox(ix, iz, 2.8, 0.3, YAW, 2.4);
  // clipped globes of box and juniper by the parapets
  for (const [x, z, s] of [[-12.6, 13, 1.1], [12.6, 13, 1.1], [-14.8, 15.2, 0.8], [14.8, 15.2, 0.8], [-6.6, Z1 + 0.9, 0], [6.6, Z1 + 0.9, 0]]) {
    if (!s) continue;
    const q = new THREE.IcosahedronGeometry(s, 3), p = q.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = 0.86 + 0.26 * hash2(Math.round(p.getX(i) * 40) * 0.7 + x, Math.round(p.getY(i) * 40) * 1.3 + Math.round(p.getZ(i) * 40)); p.setXYZ(i, p.getX(i) * a, p.getY(i) * a, p.getZ(i) * a); }
    q.computeVertexNormals();
    put(C.leaf, q.translate(x, s * 0.75, z));
    cyl(C.conc, s * 1.15, s * 1.15, 0.12, x, 0, z, 18);
  }

  // ---------------- meshes
  const add = (geo, mat, name, cast = true) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  add(merge(), solidMaterial(shared), 'PolySolid');
  add(mergeGeometries(glassL), new THREE.MeshStandardMaterial({ color: 0x141a20, roughness: 0.08, metalness: 0.2, envMapIntensity: 1.3 }), 'PolyGlass', false);
  add(mergeGeometries(flags), flagMaterial(shared), 'PolyFlags');
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(ground.pos, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(ground.uv, 2)); gg.setAttribute('aKind', new THREE.Float32BufferAttribute(ground.kind, 1));
  gg.setIndex(ground.idx); gg.computeVertexNormals();
  add(gg, groundMaterial(shared), 'PolySquare', false);
  const near = [];
  const inst = (geo, mat, list, name, cast, fn) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); list.forEach((q, i) => { fn(o, q, i); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.name = name; m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); g.add(m); near.push(m); return m; };
  inst(roseGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), roses, 'PolyRoses', false, (o, [x, z, s]) => { o.position.set(x, 0.08, z); o.rotation.y = x * 9 + z; o.scale.setScalar(s); });
  const blade = new THREE.BufferGeometry(), bp = [], bn = [], bc = [];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7, x = Math.cos(a) * 0.05, z = Math.sin(a) * 0.05, w = 0.016, lx = Math.cos(a * 2.3) * 0.045, lz = Math.sin(a * 2.3) * 0.045, hh = 0.09 + 0.035 * ((k * 7) % 3);
    bp.push(x - w * Math.sin(a), 0, z + w * Math.cos(a), x + w * Math.sin(a), 0, z - w * Math.cos(a), x + lx, hh, z + lz);
    for (let q = 0; q < 3; q++) { bn.push(0, 1, 0); bc.push(...(q < 2 ? [0.12, 0.18, 0.045] : [0.22, 0.30, 0.09])); }
  }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); blade.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3)); blade.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  const grass = inst(blade, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), tufts, 'PolyGrass', false, (o, [x, z], i) => { o.position.set(x, 0.055, z); o.rotation.y = i; o.scale.setScalar(0.8 + 0.6 * hash2(x, z)); });
  const gm = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.3, emissive: 0xffe2b0, emissiveIntensity: 0 });
  gm.onBeforeRender = () => { gm.emissiveIntensity = shared.uNight.value * 1.8; };
  inst(new THREE.SphereGeometry(0.24, 14, 10), gm, globes, 'PolyGlobes', false, (o, p) => { o.position.set(...p); o.rotation.y = 0; o.scale.setScalar(1); });

  // lettering and the board share one canvas
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 1024;
  const c = cv.getContext('2d');
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold 84px "DejaVu Serif", Georgia, serif';
  c.fillStyle = '#5a463c';
  c.fillText('ПОЛИТЕХНИЧЕСКИЙ ИНСТИТУТ'.split('').join('\u200a'), 1024, 68);
  c.fillStyle = '#e8e4d8'; c.fillRect(0, 160, 1536, 832);
  c.fillStyle = '#1b3f8c'; c.fillRect(0, 160, 1536, 120);
  c.fillStyle = '#fff'; c.font = 'bold 66px "DejaVu Sans", Arial, sans-serif'; c.fillText('КУЛАКТАНДЫРУУ · ОБЪЯВЛЕНИЯ', 768, 224);
  [['СХЕМА КАМПУСА', 40], ['РАСПИСАНИЕ', 540], ['ПРИЁМ 2026', 1040]].forEach(([t, x], i) => {
    c.fillStyle = ['#fffdf5', '#fff7c9', '#dcecff'][i]; c.fillRect(x, 320, 456, 630);
    c.fillStyle = '#222'; c.font = 'bold 44px "DejaVu Sans", Arial, sans-serif'; c.fillText(t, x + 228, 368);
    if (i === 0) { c.fillStyle = '#9db58a'; c.fillRect(x + 40, 420, 376, 480); c.fillStyle = '#b5532e'; for (const [a, b, w, h] of [[60, 450, 90, 260], [60, 450, 300, 70], [200, 640, 200, 70], [330, 450, 70, 420]]) c.fillRect(x + a, b, w, h); }
    else for (let k = 0; k < 13; k++) { c.fillStyle = k % 4 ? '#555' : '#a22'; c.fillRect(x + 36, 420 + k * 39, 170 + ((k * 97 + i * 50) % 200), 14); }
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const uvBox = (q, u0, v0, u1, v1) => { const a = q.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u0 + a.getX(i) * (u1 - u0), v0 + a.getY(i) * (v1 - v0)); return q; };
  add(mergeGeometries([
    uvBox(new THREE.PlaneGeometry(17.6, 1.1), 0, 1 - 128 / 1024, 1, 1).translate(0, EAVE - 1.2, Z + 0.4),
    uvBox(new THREE.PlaneGeometry(2.6, 1.36), 0, 1 - 992 / 1024, 0.75, 1 - 160 / 1024).translate(bxx, 1.45, bz + 0.05),
  ]), new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.35, roughness: 0.7 }), 'PolyText', false);

  parent.add(g);
  g.updateMatrixWorld(true);
  g.traverse((o) => { o.matrixAutoUpdate = false; });
  builder.lodSets.push({ update(x, z) {
    const d = Math.hypot(x - FACE[0] + 38, z - FACE[1]);
    for (const m of near) m.visible = d < FAR * 0.4;
    grass.visible = d < 95;
  } });
  // solid from the stairs in: orders end at the foot of the steps
  ph.addBuildingPoly([at(-W / 2, 0), at(W / 2, 0), at(W / 2, Z + 5.8), at(-W / 2, Z + 5.8)], 0, 6);
  return g;
}

// a low rose bush: thin stems, leaf cards, a few blooms
function roseGeometry() {
  const { put, merge } = bagOf(), rnd = (i) => hash2(i * 7.3, i * 1.9 + 4);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, h = 0.34 + 0.22 * rnd(i), t = 0.35 + 0.25 * rnd(i + 9), top = [Math.sin(t) * h * Math.cos(a), Math.cos(t) * h, Math.sin(t) * h * Math.sin(a)];
    put(C.stem, new THREE.CylinderGeometry(0.008, 0.012, h, 3, 1, true).translate(0, h / 2, 0).rotateZ(-t).rotateY(-a));
    for (let k = 0; k < 6; k++) { const s = 0.45 + 0.1 * k; put(k % 2 ? 0x3c5a26 : 0x55361f, new THREE.PlaneGeometry(0.13, 0.09).rotateX(-1.1 + rnd(i * 6 + k)).rotateY(rnd(k + i * 3) * 6).translate(top[0] * s + (rnd(k * 5 + i) - 0.5) * 0.14, top[1] * s + 0.02, top[2] * s + (rnd(k + i * 11) - 0.5) * 0.14)); }
    if (i % 2 === 0) put([0xb5122a, 0xd23a62, 0xc21f22][i / 2], new THREE.IcosahedronGeometry(0.055, 0).translate(...top));
  }
  return merge();
}
