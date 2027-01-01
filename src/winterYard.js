import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SIDEWALK_Y, LOOK_CFG, makeRng } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { ARYK, WINTER, LAWN_GLSL, lawnUniforms, preciseNoise } from './lawn.js';

// Yards of the microdistricts: real relief instead of flat paint. Winter = slush, ruts, snowbanks; the rest of the year = wet mud,
// broken asphalt, puddles. One square window travels with the player: a worker (yardFields.js) prepares distances, tyre tracks and
// footprints, the GPU bakes height -> normals, sun shadow of every lump -> colour in strips, a few milliseconds a frame, and the
// finished window replaces the old one. All patterns are functions of the world position, so nothing moves at the swap.
// At run time it is one displaced mesh with two texture reads. Heights are metres over the flat ground the physics uses.
const [RX, RZ, RS] = WINTER.rect, N = 3072, M = 896, H0 = -0.25, HR = 1.0;
const SNAP = 3.5;           // m, whole texels of the bake and of its mip levels
const DRIFT = 15;           // m the player may leave the middle before a new window is prepared
const FAST = 13;            // m/s: above it no new windows, the ground streaks by anyway
const NOISE = preciseNoise(NOISE_GLSL);
const OX = RX - 549, OZ = RZ + 412;     // origin of the patterns: chosen so that the road by the shop gets its puddles

const dirOf = (az, el) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

const COMMON = /* glsl */ `
${NOISE}
${LAWN_GLSL}
uniform float uWin; uniform vec2 uOrg;      // window corner, metres from the origin of the patterns
varying vec2 vUv;
uniform sampler2D tDist, tTrack, tSplat; uniform sampler2D uYardMask; uniform vec4 uSplatR; uniform vec4 uHeap[${WINTER.heaps.length}];
const float S = ${RS.toFixed(1)};
float lump(vec2 p) { vec2 v = voronoiFast(p); return max(0.0, 1.0 - v.x * 1.9) * (0.35 + 0.65 * v.y); }
`;

// height (m), snow cover 0..1, water 0..1, dirt 0..1
const HEIGHT = /* glsl */ `${COMMON}
void main() {
  vec2 l = vUv * S, p = l + uOrg, w = p + ${`vec2(${OX.toFixed(1)}, ${OZ.toFixed(1)})`};
  vec2 wob = vec2(vnoise(p * 1.7), vnoise(p * 1.7 + 31.0)) - 0.5;
  vec4 D = texture2D(tDist, vUv + wob * 0.35 / S);
  float s = D.r, wall = D.g, car = D.b, dr = D.a;                       // dr > 0 where cars drive
  vec3 T = texture2D(tTrack, vUv + (vec2(vnoise(p * 6.0), vnoise(p * 6.0 + 9.0)) - 0.5) * 0.05 / S).rgb, T2 = textureLod(tTrack, vUv, 3.2).rgb, T3 = textureLod(tTrack, vUv, 5.0).rgb;
  float n1 = fbm(p * 0.33), n2 = fbm(p * 1.3 + 5.0), n3 = fbm(p * 5.0 + 2.0), n4 = vnoise(p * 23.0);
  float base = ${SIDEWALK_Y.toFixed(3)} * smoothstep(0.55, 0.04, s), road = smoothstep(-0.25, 0.35, dr + (n3 - 0.5) * 0.7);
  // --- driven ground: frozen mash 0-9 cm, ruts cut to the asphalt, squeezed ridges beside them, potholes
  float rut = smoothstep(0.12, 0.75, T.r), rutW = smoothstep(0.05, 0.6, T2.r), trod = smoothstep(0.02, 0.32, T3.r);
  float pot = smoothstep(0.64, 0.74, fbm3(p * 0.42 + 13.0)) * 0.060 + smoothstep(0.70, 0.76, fbm3(p * 1.1 + 40.0)) * 0.035;
  float sway = (fbm3(p * 0.21 + 3.0) - 0.45) * 0.08 + 0.022;
  float pack = (0.03 + 0.085 * smoothstep(0.32, 0.72, n2)) * mix(1.25, 0.72, trod);
  float ridge = max(0.0, T2.r - T.r * 0.85) * 0.075 * (0.5 + n3);
  float clod = lump(p * 5.5 + wob) * 0.045 * smoothstep(0.42, 0.62, n2) + lump(p * 14.0) * 0.016 + (n4 - 0.5) * 0.010;
  float hr = sway - pot + pack * (1.0 - rut * 0.92) + ridge + clod * (1.0 - rut * 0.8);
  // --- lawns: drifts, footprints, wells round the trunks
  vec2 suv = (w - uSplatR.xy) / uSplatR.zw; float pave = smoothstep(0.35, 0.65, texture2D(tSplat, suv).r) * (1.0 - road);
  float foot = T.g, footW = T2.g;
  vec4 K = texture2D(uYardMask, vUv); float well = K.b * 1.6;
  float drift = 0.17 + 0.20 * (n1 - 0.5) + 0.10 * (n2 - 0.5) + 0.030 * (n3 - 0.5) + lump(p * 3.3 + wob) * 0.035 * smoothstep(0.45, 0.7, vnoise(p * 0.4 + 3.0));
  drift *= mix(1.0, 0.30, pave) * mix(0.55, 1.0, smoothstep(0.1, 1.2, wall)) * mix(1.0, 0.45, smoothstep(0.15, 0.6, T3.g));
  drift -= 0.13 * exp(-well * well / 0.22) * (0.6 + n3);
  float hs = drift - foot * min(0.085, drift * 0.6) + max(0.0, footW - foot) * 0.022 + lump(p * 7.0) * 0.012 * smoothstep(0.1, 0.5, footW + pave);
  // --- banks the shovels and the plough left along the edge
  float gap = smoothstep(0.5, 1.4, car) * (1.0 - smoothstep(0.10, 0.45, T3.r)) * smoothstep(0.6, 1.6, wall);
  float amp = smoothstep(0.36, 0.66, vnoise(p * 0.21 + 60.0)) * (0.55 + 0.9 * vnoise(p * 0.9 + 7.0));
  float bank = exp(-((dr + 0.55) / 0.62) * ((dr + 0.55) / 0.62)) * amp * gap;   // not pow(x, 2.0): see the asphalt in shaders.js
  float hb = bank * (0.50 + 0.34 * (n2 - 0.4) + lump(p * 2.6 + wob * 2.0) * 0.20 + lump(p * 6.5) * 0.08);
  float h = mix(hs, hr, road) + hb;
  float wet = road * smoothstep(0.085, 0.0, h + 0.012 - hb) * smoothstep(0.35, 0.65, vnoise(p * 0.35 + 20.0) * 0.6 + pot * 5.0 + rut * 0.18);
  float lvl = -0.012 + 0.02 * vnoise(p * 0.12);                          // melt water lies level in the deepest places
  float pool = road * smoothstep(0.012, -0.004, h - lvl) * smoothstep(0.35, 0.8, car);
  h = mix(h, max(h, lvl), pool);
  float under = smoothstep(0.35, 0.0, car);                              // parked on bare ground, the tyres stay visible
  h = mix(h, min(h, 0.015), under);
  for (int i = 0; i < ${WINTER.heaps.length}; i++) {                       // shovelled heaps (summer: low mounds of dug earth)
    vec4 k = uHeap[i]; float r = length(w - k.xy + wob * 0.5) / k.z, m = smoothstep(1.25, 0.1, r) * k.w * (0.72 + 0.35 * n2 + lump(p * 2.4) * 0.35 + lump(p * 6.0) * 0.12); hb = max(hb, m); h = max(h, m);
  }
  float outMud = 0.0;
  if (uWin < 0.5) {
    float mz = smoothstep(-0.3, 0.5, min(dr, 0.45 - s)); mz = max(mz, step(0.0, s) * smoothstep(1.5, 0.1, s + (n2 - 0.5) * 1.6)); mz = max(mz, road * smoothstep(0.50, 0.66, fbm3(p * 0.17 + 70.0)) * 0.95);
    outMud = clamp(mz * (0.5 + n1) + pot * 6.0, 0.0, 1.0) * smoothstep(-0.55, 0.1, dr + (n3 - 0.5) * 0.9);
    float ha = sway * 0.9 - pot * 1.15 + (n4 - 0.5) * 0.004, hm = sway * 1.15 + 0.05 * (n2 - 0.5) - rut * 0.105 + ridge * 2.0 + (clod - 0.01) * 0.75 * (1.0 - rut * 0.7) - foot * 0.022;
    float hl = 0.05 * (n1 - 0.5) + 0.03 * (n2 - 0.5) - 0.022 * smoothstep(0.1, 0.6, T3.g) - foot * 0.010;
    vec4 yS = texture2D(tSplat, suv); float soil = 1.0 - smoothstep(0.30, 0.62, yS.g + (fbm3(w * 0.6) - 0.5) * 0.55);      // bare earth: dents, clods, stones, broken asphalt lies higher
    float slab = smoothstep(0.35, 0.60, yS.b + (vnoise(w * 2.3) - 0.5) * 0.2) * (1.0 - smoothstep(0.60, 0.66, fbm3(w * 0.42 + 21.0)));
    vec2 sv = voronoiFast(w * 3.1 + 7.0); float stn = smoothstep(0.17, 0.06, sv.x + (n4 - 0.5) * 0.10) * step(0.80, sv.y);
    hl += soil * (1.0 - slab) * (0.030 * (n3 - 0.5) + 0.014 * (vnoise(p * 9.0) - 0.5) + (n4 - 0.5) * 0.005 + lump(p * 12.0) * 0.007 + stn * 0.020 - 0.05 * smoothstep(0.58, 0.72, fbm3(w * 0.21 + 77.0))) + slab * (0.030 + n4 * 0.004);
    h = mix(hl, mix(ha, hm, outMud), road);
    lvl = -0.036 + 0.050 * vnoise(p * 0.15 + 3.0); pool = road * smoothstep(0.010, -0.004, h - lvl) * smoothstep(0.35, 0.8, car);
    h = mix(h, max(h, lvl), pool); h = mix(h, min(h, 0.015), under);
    wet = road * outMud * smoothstep(0.045, -0.015, h - lvl);
  }
  // storm drain
  vec2 q = w - vec2(${WINTER.drain.map((v) => v.toFixed(2)).join(', ')}); float bx = max(abs(q.x) - 0.42, abs(q.y) - 0.30);
  h = mix(h, base < 0.05 ? 0.0 : h, smoothstep(0.35, 0.0, bx)); h -= 0.16 * step(bx, 0.0);
  float cover = mix(1.0, clamp(pack * 9.0 * (1.0 - rut) + clod * 9.0 + ridge * 7.0 - pot * 5.0, 0.0, 1.0), road); cover = max(cover, smoothstep(0.02, 0.12, hb)) * (1.0 - pool) * (1.0 - under * road) * step(0.0, bx);
  float dirt = clamp(road * (0.80 + 0.3 * trod - 0.30 * n2) + (1.0 - road) * (0.75 * exp(-max(-dr, 0.0) / 0.55) + 0.28 * smoothstep(0.1, 0.6, T3.g) + pave * 0.30) + foot * 0.16 + (1.0 - road) * 0.26 * smoothstep(0.42, 0.7, n1), 0.0, 1.0);
  dirt = mix(dirt, 0.10 + 0.34 * n3, smoothstep(0.02, 0.15, hb) * 0.9);
  float edge = smoothstep(0.0, 3.0, min(min(l.x, l.y), min(S - l.x, S - l.y))) * smoothstep(0.50, 0.95, K.g);
  if (uWin < 0.5) { cover = outMud * step(0.0, bx); dirt = road; }
  gl_FragColor = vec4(base + h * mix(0.35, 1.0, edge), cover, max(pool, wet * 0.6), dirt);
}`;

// rg normal, b sun visibility, a height
const NORMAL = /* glsl */ `varying vec2 vUv; uniform sampler2D tH; uniform vec3 uSun;
const float S = ${RS.toFixed(1)}, E = 1.0 / ${N.toFixed(1)};
float h(vec2 u) { return texture2D(tH, u).r; }
void main() {
  float c = h(vUv), dx = (h(vUv + vec2(E, 0.0)) - h(vUv - vec2(E, 0.0))) / (2.0 * E * S), dz = (h(vUv + vec2(0.0, E)) - h(vUv - vec2(0.0, E))) / (2.0 * E * S);
  vec3 n = normalize(vec3(-dx, 1.0, -dz));
  vec2 d = normalize(uSun.xz); float tn = uSun.y / length(uSun.xz), vis = 1.0, t = 0.045;
  for (int i = 0; i < 26; i++) { vis = min(vis, (c + 0.004 + t * tn - h(vUv + d * t / S)) / (t * 0.10) + 0.5); t *= 1.17; if (vis < 0.0) break; }
  gl_FragColor = vec4(n.xz * 0.5 + 0.5, clamp(vis, 0.0, 1.0), clamp((c - ${H0.toFixed(2)}) / ${HR.toFixed(2)}, 0.0, 1.0));
}`;

// rgb albedo (sqrt), a roughness
const COLOR = /* glsl */ `${COMMON} uniform sampler2D tH, tAsph;
void main() {
  vec2 p = vUv * S + uOrg; vec4 H = texture2D(tH, vUv); float cover = H.g, wat = H.b, dirt = H.a;
  float a = 0.0; for (int i = 0; i < 8; i++) { float k = float(i) * 0.785; a += texture2D(tH, vUv + vec2(cos(k), sin(k)) * 0.11 / S).r; }
  float cav = clamp((H.r - a / 8.0) * 22.0, -1.0, 1.0);                  // lumps are cleaner, hollows hold the dirt
  float n = fbm(p * 3.1 + 8.0), f = vnoise(p * 8.0) * 0.55 + vnoise(p * 15.0) * 0.45, sp = smoothstep(0.50, 0.72, f * 0.55 + n * 0.42 + cav * 0.24 - smoothstep(0.1, 0.7, texture2D(tTrack, vUv).r) * 0.16);
  vec3 asph = texture2D(tAsph, p / 3.7).rgb * vec3(0.42, 0.40, 0.38) + 0.012; asph = mix(asph, vec3(0.120, 0.096, 0.072), smoothstep(0.30, 0.70, n) * 0.70);
  vec3 clean = vec3(0.90, 0.905, 0.90) * (0.95 + 0.07 * f), mash = mix(vec3(0.125, 0.096, 0.070), vec3(0.37, 0.335, 0.30), smoothstep(0.2, 0.85, n + cav * 0.45)); mash = mix(mash, vec3(0.80, 0.79, 0.77), sp * 0.9);
  vec3 grey = mix(clean, vec3(0.50, 0.475, 0.445) * (0.75 + 0.5 * n), smoothstep(0.08, 0.5, dirt - cav * 0.10));
  vec3 snow = mix(grey, mash, smoothstep(0.42, 0.78, dirt + (n - 0.5) * 0.35 - cav * 0.12));
  snow = mix(snow, vec3(0.07, 0.055, 0.045), step(0.990, h21(floor(p * 27.0))) * smoothstep(0.2, 0.6, dirt));      // grit, twigs, seeds
  vec3 c = mix(asph, snow, smoothstep(0.12, 0.62, cover + (f - 0.5) * 0.5));
  float ro = mix(0.72, 0.92, cover);
  float ice = smoothstep(0.55, 0.70, vnoise(p * 0.8 + 90.0)) * smoothstep(0.35, 0.6, dirt) * (1.0 - smoothstep(0.55, 0.9, cover));
  c = mix(c, vec3(0.20, 0.205, 0.21), ice * 0.45); ro = mix(ro, 0.22, ice * 0.8);
  c = mix(c, c * 0.38, smoothstep(0.1, 0.5, wat)); ro = mix(ro, 0.30, smoothstep(0.1, 0.5, wat));
  c = mix(c, vec3(0.022, 0.020, 0.018), smoothstep(0.62, 0.9, wat)); ro = mix(ro, 0.045, smoothstep(0.62, 0.9, wat));
  if (uWin < 0.5) {
    vec4 D = texture2D(tDist, vUv); vec2 w = p + vec2(${OX.toFixed(1)}, ${OZ.toFixed(1)});
    float rel = H.r - ${SIDEWALK_Y.toFixed(3)} * smoothstep(0.55, 0.04, D.r), rt = smoothstep(0.1, 0.6, textureLod(tTrack, vUv, 1.5).r);
    float dry = smoothstep(0.47, 0.74, fbm3(p * 0.8 + 8.0) * 0.55 + vnoise(p * 0.19 + 4.0) * 0.35 + rel * 2.4 + cav * 0.16 - rt * 0.20) * (1.0 - smoothstep(0.02, 0.35, wat));
    vec3 mud = mix(vec3(0.078, 0.054, 0.036), vec3(0.225, 0.172, 0.118), dry) * (0.90 + 0.20 * f);
    float stone = smoothstep(0.30, 0.16, voronoiFast(p * 11.0).x) * step(0.80, voronoiFast(p * 11.0).y); mud = mix(mud, vec3(0.27, 0.25, 0.22), stone * 0.7);
    vec3 road = texture2D(tAsph, p / 3.7).rgb * 0.62; road = mix(vec3(dot(road, vec3(0.33))) * vec3(1.03, 1.0, 0.95), road, 0.5); road = mix(road, vec3(0.20, 0.158, 0.112), 0.22 + 0.38 * smoothstep(0.4, 0.75, n));
    float m = smoothstep(0.22, 0.60, cover + (f - 0.5) * 0.35 + (n - 0.5) * 0.3);
    c = mix(road, mud, m); ro = mix(0.84, mix(0.31, 0.92, dry), m);
    vec4 ls = lawnState(w, D.g); vec3 lawn = lawnTint(w, ls) * (0.86 + 0.28 * vnoise(p * 7.0)); 
    vec4 yS = texture2D(tSplat, (w - uSplatR.xy) / uSplatR.zw); float shoulder = smoothstep(-1.1, -0.15, D.a + (n - 0.5) * 1.4), bare = bareAt(w, yS.g, max(ls.y, shoulder));
    vec3 earth = loess(w, bare) * (0.90 + 0.20 * f) * (1.0 + 0.22 * cav);
    float crackle = smoothstep(0.055, 0.012, voronoi(p * 3.4 + (vnoise(p * 5.0) - 0.5) * 0.7).y) * smoothstep(0.46, 0.60, fbm3(w * 0.24 + 51.0)) * bare; earth *= 1.0 - 0.38 * crackle;
    vec2 sv = voronoiFast(w * 3.1 + 7.0); float stn = smoothstep(0.17, 0.09, sv.x + (vnoise(p * 23.0) - 0.5) * 0.10) * step(0.80, sv.y); earth = mix(earth, mix(vec3(0.17, 0.158, 0.14), vec3(0.29, 0.268, 0.232), fract(sv.y * 29.0)), stn * 0.8);
    earth = mix(earth, vec3(0.105, 0.072, 0.040) * (0.6 + 0.8 * f), step(0.975, h21(floor(p * 19.0))) * 0.55);            // husks, twigs, last year's leaves
    float slab = smoothstep(0.35, 0.60, yS.b + (vnoise(w * 2.3) - 0.5) * 0.2) * (1.0 - smoothstep(0.60, 0.66, fbm3(w * 0.42 + 21.0)));      // what is left of the asphalt walk
    vec3 old = texture2D(tAsph, p / 2.9).rgb * vec3(0.60, 0.575, 0.54); old = mix(old, earth, 0.25 + 0.45 * smoothstep(0.45, 0.70, n)); old *= 1.0 - 0.55 * smoothstep(0.045, 0.010, voronoi(w * 0.75).y);
    lawn = mix(earth, lawn, grassAt(w, yS.g, max(ls.y, shoulder)) * (1.0 - slab)); lawn = mix(lawn, old, slab);
    c = mix(lawn, c, dirt); ro = mix(0.99, min(ro, 0.94), smoothstep(0.02, 0.2, dirt));
    c = mix(c, c * 0.55, smoothstep(0.08, 0.5, wat)); ro = mix(ro, 0.24, smoothstep(0.1, 0.5, wat));
    c = mix(c, vec3(0.046, 0.034, 0.023), smoothstep(0.62, 0.9, wat)); ro = mix(ro, 0.035, smoothstep(0.62, 0.9, wat));
  }
  c *= 1.0 + 0.38 * min(cav, 0.0);
  c *= mix(0.30, 1.0, smoothstep(-0.05, 0.75, texture2D(tDist, vUv).b));      // under a parked car
  gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), ro);
}`;

// near-field crystal / grit normal, tileable
function grain() {
  const n = 256, h = new Float32Array(n * n), r = makeRng(77), o = new Uint8Array(n * n * 4);
  for (const [c, a] of [[16, 1], [32, 0.8], [64, 0.7], [128, 0.5]]) {
    const v = Float32Array.from({ length: c * c }, () => r.next()), k = n / c;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const fx = x / k, fy = y / k, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j, g = (q, s) => v[(q % c) + (s % c) * c]; h[y * n + x] += a * ((g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - w) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * w); }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = (a, b) => h[((b + n) % n) * n + ((a + n) % n)], i = (y * n + x) * 4; o[i] = 128 + (q(x - 1, y) - q(x + 1, y)) * 75; o[i + 1] = 128 + (q(x, y - 1) - q(x, y + 1)) * 75; o[i + 2] = Math.min(255, h[y * n + x] * 85); o[i + 3] = 255; }
  const t = new THREE.DataTexture(o, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// the same heights for the wheels: r, g = 16 bits of the height, b = inside the relief
const P = 1024;
const PICK = /* glsl */ `varying vec2 vUv; uniform sampler2D tH, uYardMask;
void main() { float v = clamp((texture2D(tH, vUv).r - ${H0.toFixed(2)}) / ${HR.toFixed(2)}, 0.0, 1.0) * 65535.0, a = floor(v / 256.0); gl_FragColor = vec4(a / 255.0, floor(v - a * 256.0) / 255.0, texture2D(uYardMask, vUv).g, 1.0); }`;

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const target = (type) => { const t = new THREE.WebGLRenderTarget(N, N, { type, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); t.scissorTest = true; return t; };

// one window on its way: prepare() in the worker, then step() once a frame until done
class Bake {
  constructor(yard, org, win) { this.y = yard; this.org = org; this.win = win; this.stage = -1; this.strip = 0; this.gpu = 0; }

  receive(o) {
    const t = this.tex = {};
    t.dist = new THREE.DataTexture(o.dist, M, M, THREE.RGBAFormat, THREE.HalfFloatType); t.mask = new THREE.DataTexture(o.mask, M, M);
    for (const q of [t.dist, t.mask]) { q.minFilter = q.magFilter = THREE.LinearFilter; q.needsUpdate = true; }
    t.track = new THREE.DataTexture(o.tracks, N, N, THREE.RGFormat); t.track.magFilter = THREE.LinearFilter; t.track.generateMipmaps = true; t.track.minFilter = THREE.LinearMipmapLinearFilter; t.track.needsUpdate = true;
    this.ms = o.ms; this.stage = 0;
  }

  // true when the window is ready to be shown; `n` strips at most
  step(n) {
    const { y, tex } = this, r = y.b.renderer;
    if (this.stage < 0) return false;
    const t0 = performance.now();
    if (this.stage === 0) {                              // uploads and allocations, a frame for each
      const make = (k, type) => { this[k] = target(type); r.initRenderTarget(this[k]); };
      [() => r.initTexture(tex.track), () => { r.initTexture(tex.dist); r.initTexture(tex.mask); }, () => make('H', THREE.HalfFloatType), () => make('nrm', THREE.UnsignedByteType), () => { make('col', THREE.UnsignedByteType); this._uniforms(); }][this.strip++](); (this.up ??= []).push(Math.round(performance.now() - t0));
      if (this.strip === 5) { this.stage = 1; this.strip = 0; }
      return false;
    }
    const old = r.getRenderTarget(), tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    for (; n > 0 && this.stage < 4; n--) {
      const [mat, to, K] = [null, [y.mH, this.H, 32], [y.mN, this.nrm, 12], [y.mC, this.col, 24]][this.stage], h = N / K, last = this.strip === K - 1;
      to.scissor.set(0, this.strip * h, N, h);
      if (last && this.stage > 1) { to.texture.generateMipmaps = true; to.texture.minFilter = THREE.LinearMipmapLinearFilter; to.texture.anisotropy = 8; }
      y.quad.material = mat; r.setRenderTarget(to); y.quad.render(r);
      if (last) { this.stage++; this.strip = 0; } else this.strip++;
    }
    if (this.stage === 4) {
      const to = new THREE.WebGLRenderTarget(P, P, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), buf = new Uint8Array(P * P * 4);
      y.quad.material = y.mP; r.setRenderTarget(to); y.quad.render(r);
      r.readRenderTargetPixelsAsync(to, 0, 0, P, P, buf).then(() => { this.ground = buf; }, (e) => console.warn('yard heights:', e)).finally(() => to.dispose());
    }
    r.setRenderTarget(old); r.toneMapping = tm;
    if (this.stage < 4) return false;
    this.H.dispose(); tex.dist.dispose(); tex.track.dispose();
    return true;
  }

  _uniforms() {
    const { y, org, win, tex } = this, w = win ? LOOK_CFG.winter : LOOK_CFG.day, U = y.U, x = org.x + RS / 2, z = org.y + RS / 2;
    const sp = y.zones.find(({ rect: [a, b, c, d] }) => x >= a && z >= b && x < a + c && z < b + d) || y.zones[0];
    U.tDist.value = tex.dist; U.tTrack.value = tex.track; U.uYardMask.value = tex.mask; U.tSplat.value = sp.splat; U.uSplatR.value.set(...sp.rect);
    U.uWin.value = win ? 1 : 0; U.uOrg.value.set(org.x - OX, org.y - OZ); U.tH.value = this.H.texture; U.uSun.value.copy(dirOf(w.sunAzDeg * Math.PI / 180, w.sunElDeg * Math.PI / 180));
    WINTER.heaps.forEach((h, i) => U.uHeap.value[i].set(h[0], h[1], h[2], win ? h[3] : 0));
  }

  dispose() { this.H?.dispose(); this.nrm?.dispose(); this.col?.dispose(); for (const t of Object.values(this.tex || {})) t.dispose(); }
}

export class WinterYard {
  constructor(up, zones) {
    const d = up.d, xy = (p) => p.map((q) => [q[0], q[1]]);
    this.b = up.b; this.mesh = null; this.cur = null; this.job = null; this.id = 0; this.zones = Object.values(zones);
    this.tN = { value: null }; this.tC = { value: null }; this.uWin = { value: 0 }; this.uOrg = { value: new THREE.Vector2() };
    this.quarters = d.quarters.map((q) => q.ring);
    const bb = this.quarters.map((r) => [Math.min(...r.map((q) => q[0])) - 130, Math.min(...r.map((q) => q[1])) - 130, Math.max(...r.map((q) => q[0])) + 130, Math.max(...r.map((q) => q[1])) + 130]);
    const inQ = (q) => bb.some((b) => q[0] > b[0] && q[1] > b[1] && q[0] < b[2] && q[1] < b[3]), some = (r) => r.some(inQ);
    // only what the worker needs: uptown data is released after loading
    const buildings = [...d.buildings, ...(d.handmade || [])].filter((b) => some(b.outer));
    this.worker = new Worker(new URL('./yardFields.js', import.meta.url), { type: 'module' });
    this.worker.onerror = (e) => { console.error('yard relief worker:', e.message); this.dead = true; };
    this.worker.onmessage = ({ data }) => {
      if (data.error) { console.error('yard relief:', data.error); this.dead = true; return; }
      if (this.job && data.id === this.job.id) this.job.receive(data);
    };
    this.worker.postMessage({ src: {
      asia: { rect: WINTER.rect, hard: WINTER.hard, flat: WINTER.flat || [], roads: WINTER.roads, walks: WINTER.walks }, aryk: [ARYK.a, ARYK.b], quarters: this.quarters, lots: (d.lots || []).filter((l) => inQ([l.x, l.z])).map((l) => [l.x, l.z, l.yaw, l.w]),
      blocks: d.block_rings.filter((b) => some(b.outer)).map((b) => ({ outer: b.outer, holes: b.holes })), walls: buildings.map((b) => ({ outer: xy(b.outer) })),
      parked: d.parked.filter(inQ).map((p) => p.slice(0, 3)), trees: xy(d.trees.filter(inQ)), peds: d.ped_paths.map((l) => l.pts || l).filter((p) => p.length > 1 && some(p)).map(xy),
    } });
    const V2 = () => ({ value: new THREE.Vector2() }), U = this.U = { tDist: { value: null }, tTrack: { value: null }, tSplat: { value: null }, uYardMask: { value: null }, uSplatR: { value: new THREE.Vector4() }, uWin: { value: 0 }, uOrg: V2(), uHeap: { value: WINTER.heaps.map(() => new THREE.Vector4()) }, tH: { value: null }, uSun: { value: new THREE.Vector3() }, tAsph: { value: this.b.groundTex.asphAlbedo } };
    lawnUniforms(U);
    [this.mH, this.mN, this.mC] = [HEIGHT, NORMAL, COLOR].map((fragmentShader) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));
    this.mP = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: PICK, depthTest: false, depthWrite: false, toneMapped: false });
    this.quad = new FullScreenQuad();
    this.host = up;
    this.b.physics.relief = (x, z) => this.height(x, z);
    this.root = new THREE.Group(); this.root.name = 'WinterYard'; this.root.userData.y = this; up.root.add(this.root);
    this.local = new THREE.Group(); this.root.add(this.local);      // what stands only by the shop
    this._wires(buildings.filter((b) => b.top > 12 && b.outer.some((q) => q[0] > RX - 40 && q[0] < RX + RS + 40 && q[1] > RZ - 40 && q[1] < RZ + RS + 40))); this._drain();
  }

  _near(x, z) {
    if (x > RX - 40 && x < RX + RS + 40 && z > RZ - 40 && z < RZ + RS + 40) return true;
    return this.quarters.some((r) => {
      let c = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [ax, az] = r[i], [bx, bz] = r[j], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(ax + dx * t - x, az + dz * t - z) < 45) return true;
        if ((az > z) !== (bz > z) && x < dx * (z - az) / dz + ax) c = !c;
      }
      return c;
    });
  }

  // world height of the relief, bilinear; null where the ground is flat
  height(x, z) {
    const c = this.cur, d = c?.ground;
    if (!d || !WINTER.on.value) return null;
    const u = (x - c.org.x) / RS * P - 0.5, v = (z - c.org.y) / RS * P - 0.5, m = 4 / RS * P;
    if (u < m || v < m || u > P - m - 1 || v > P - m - 1) return null;
    const i = Math.floor(u), j = Math.floor(v), o = (j * P + i) * 4, fu = u - i, fv = v - j, w = P * 4;
    if (d[o + 2] < 133) return null;
    const h = (q) => d[q] * 256 + d[q + 1];
    return H0 + HR / 65535 * ((h(o) * (1 - fu) + h(o + 4) * fu) * (1 - fv) + (h(o + w) * (1 - fu) + h(o + w + 4) * fu) * fv);
  }

  update(x, z) {
    if (!this.b.renderer || this.dead) return;
    if (this.cur?.ground && this.cur.ground !== this._seated) { this._seated = this.cur.ground; this.host.reseat?.(); }
    const now = performance.now(), dt = Math.max(0.001, (now - (this.t ?? now)) / 1000); this.t = now;
    // speed for looking ahead; a cut of the camera is not speed
    const jump = Math.hypot(x - (this.px ?? x), z - (this.pz ?? z)) > 12, f = Math.min(1, dt * 3);
    this.vx = jump ? 0 : (this.vx ?? 0) * (1 - f) + (x - this.px) / dt * f || 0; this.vz = jump ? 0 : (this.vz ?? 0) * (1 - f) + (z - this.pz) / dt * f || 0; this.px = x; this.pz = z;
    this.local.visible = Math.hypot(x - RX - RS / 2, z - RZ - RS / 2) < 420;
    if (jump || this.near === undefined || Math.hypot(x - this.nx, z - this.nz) > 4) { this.near = this._near(x, z); this.nx = x; this.nz = z; }
    const win = this.b.shared.uSnow.value > 0.5, off = (o) => Math.max(Math.abs(x - o.x - RS / 2), Math.abs(z - o.y - RS / 2)), c = this.cur, shown = Boolean(this.near && c && c.win === win && off(c.org) < RS / 2 - 6);
    if (this.job && (this.job.win !== win || off(this.job.org) > RS / 2 - 12 || !this.near)) { this.job.dispose(); this.job = null; }
    if (!this.job && this.near && (!shown || (off(c.org) > DRIFT && Math.hypot(this.vx, this.vz) < FAST))) {
      const lead = (v) => Math.max(-14, Math.min(14, v * 1.6)), snap = (v) => Math.round((v - RS / 2) / SNAP) * SNAP;
      this.job = new Bake(this, new THREE.Vector2(snap(x + lead(this.vx)), snap(z + lead(this.vz))), win);
      this.job.id = ++this.id; this.job.t0 = now;
      this.worker.postMessage({ id: this.id, x: this.job.org.x, z: this.job.org.y, S: RS, M, N });
    }
    if (this.job?.step(!shown ? 6 : off(c.org) > 30 ? 3 : 1)) this._swap();
    const on = Boolean(this.near && this.cur && this.cur.win === win && off(this.cur.org) < RS / 2 - 6);
    if (this.mesh) this.mesh.visible = on;
    WINTER.on.value = on ? 1 : 0;
  }

  _swap() {
    const j = this.job, old = this.cur; this.job = null; this.cur = j;
    this.tN.value = j.nrm.texture; this.tC.value = j.col.texture; this.uWin.value = j.win ? 1 : 0; this.uOrg.value.set(j.org.x - OX, j.org.y - OZ);
    WINTER.mask.value = j.tex.mask; WINTER.org.value.copy(j.org);
    if (!this.mesh) this._build();
    this.mesh.position.set(j.org.x, 0, j.org.y); this.mesh.updateMatrixWorld();
    old?.dispose();
    this.stats = { bakes: (this.stats?.bakes ?? 0) + 1, worker: j.ms, total: Math.round(performance.now() - j.t0), uploads: j.up, win: j.win, org: j.org.toArray() };
  }

  _build() {
    // Nested square grids around the eye, each twice as coarse as the one inside. Every vertex stands on a fixed spot of the ground and
    // jumps by whole cells as the eye moves: a mesh that slides along with the camera makes the lumps swim and shiver. Towards its rim a
    // grid folds into the coarser one, so there is neither a seam nor a pop.
    const K = 56, HOLE = 26, LV = 6, pos = [], lv = [], idx = [];
    for (let l = 0; l < LV; l++) {
      const base = pos.length / 3, W = 2 * K + 1;
      for (let i = -K; i <= K; i++) for (let j = -K; j <= K; j++) { pos.push(j, 0, i); lv.push(l); }
      for (let i = -K; i < K; i++) for (let j = -K; j < K; j++) {
        if (l && i >= -HOLE && i < HOLE && j >= -HOLE && j < HOLE) continue;
        const a = base + (i + K) * W + j + K; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('lv', new THREE.Float32BufferAttribute(lv, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }), sh = this.b.shared;
    mat.customProgramCacheKey = () => 'winter-yard';
    this.eye = { value: new THREE.Vector2() };
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tN: this.tN, tC: this.tC, uWin: this.uWin, uOrg: this.uOrg, tK: WINTER.mask, tG: { value: grain() }, uEye: this.eye, uSunDir: sh.uSunDir, uNight: sh.uNight });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D tN; uniform vec2 uEye; attribute float lv; varying vec2 vP;')
        .replace('#include <begin_vertex>', `float _c = ${(2 * RS / N).toFixed(8)} * exp2(lv); vec2 _gw = (floor(uEye / (2.0 * _c) + 0.5) * 2.0 + position.xz) * _c, _ge = abs(_gw - uEye) / _c;
float _m = smoothstep(${(K - 22).toFixed(1)}, ${(K - 6).toFixed(1)}, max(_ge.x, _ge.y));
_gw -= mod(floor(_gw / _c + 0.5), 2.0) * _c * _m;
vec2 _w = clamp(_gw, vec2(0.0), vec2(${RS.toFixed(1)})); vP = _w;
vec3 transformed = vec3(_w.x, textureLod(tN, _w / ${RS.toFixed(1)}, lv + _m).a * ${HR.toFixed(2)} + ${H0.toFixed(2)}, _w.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nuniform sampler2D tN, tC, tG, tK; uniform vec2 uOrg; uniform vec3 uSunDir; uniform float uNight, uWin; varying vec2 vP;`)
        .replace('#include <map_fragment>', `vec2 _u = vP / ${RS.toFixed(1)}; float _e = min(min(vP.x, vP.y), min(${RS.toFixed(1)} - vP.x, ${RS.toFixed(1)} - vP.y));
vec2 _q = vP + uOrg;
if (_e < vnoise(_q * 1.3) * 3.2 - 0.2 || texture2D(tK, _u).g < 0.47) discard;
vec4 _N = texture2D(tN, _u), _C = texture2D(tC, _u); float _dst = length(vViewPosition), _nf = 1.0 - smoothstep(5.0, 22.0, _dst);
vec3 _g = texture2D(tG, _q * 1.9).rgb, _g2 = texture2D(tG, _q.yx * 0.63).rgb; float _dry = smoothstep(0.12, 0.5, _C.a);
float _g3 = texture2D(tG, _q * 0.31 + 0.4).b, _nn = 1.0 - smoothstep(2.5, 11.0, _dst);
vec3 _alb = _C.rgb * _C.rgb; float _lm = dot(_alb, vec3(0.33)), _mash = smoothstep(0.62, 0.30, _lm) * _dry;
// wet crumbs and ice grit of the mash, below the texel size of the bake
float _cr = _g.b * 0.55 + _g2.b * 0.45; _alb = mix(_alb, _alb * mix(mix(0.80, 0.45, uWin), mix(1.22, 1.75, uWin), smoothstep(0.30, 0.72, _cr)), _nf * _mash);
_alb = mix(_alb, vec3(0.60, 0.62, 0.65), smoothstep(0.60, 0.70, _cr) * _mash * _nf * 0.55 * uWin * smoothstep(0.35, 0.6, _g3));
if (uWin < 0.5) _alb *= mix(1.0, mix(0.62, 1.0, smoothstep(9.0, 23.0, _dst)), smoothstep(0.95, 0.98, _C.a));   // soil between the blades
diffuseColor.rgb = _alb * mix(1.0, 0.80 + 0.32 * _g.b, _nf * _dry);
vec2 _nx = _N.rg * 2.0 - 1.0 + ((_g.rg - 0.5) * (0.55 * _nf + 0.75 * _nn * _mash) + (_g2.rg - 0.5) * (0.25 + 0.75 * _mash * _nf)) * _dry;
vec3 _wn = normalize(vec3(_nx.x, sqrt(max(0.05, 1.0 - dot(_nx, _nx))), _nx.y));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = _C.a;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(_wn, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= mix(_N.b, 1.0, uNight);'))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>');
    };
    const m = this.mesh = new THREE.Mesh(g, mat);
    m.name = 'WinterGround'; m.frustumCulled = false; m.receiveShadow = true;
    m.onBeforeRender = (r, s, cam) => { if (cam.isPerspectiveCamera) this.eye.value.set(cam.position.x - m.position.x, cam.position.z - m.position.z); };
    this.root.add(m);
  }

  _drain() {
    const [x, z] = WINTER.drain, geo = [], mat = new THREE.MeshStandardMaterial({ color: 0x3a3029, roughness: 0.75, metalness: 0.5 }), g = new THREE.Group();
    for (let i = 0; i < 8; i++) geo.push([0.035, 0.05, 0.56, -0.38 + i * 0.1086, 0]);
    geo.push([0.88, 0.06, 0.06, 0, -0.31], [0.88, 0.06, 0.06, 0, 0.31], [0.05, 0.06, 0.6, -0.43, 0], [0.05, 0.06, 0.6, 0.43, 0]);
    for (const [w, h, d, px, pz] of geo) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x + px, 0.0, z + pz); m.receiveShadow = true; g.add(m); }
    this.local.add(g);
  }

  // sagging wires from roof to roof and pole to roof, aerials on the parapets; always there, summer too
  _wires(roofs) {
    const p = [], r = makeRng(5);
    for (const [ax, ay, az, bx, by, bz, sag] of WINTER.wires) for (let i = 0; i < 28; i++) for (const t of [i / 28, (i + 1) / 28]) p.push(ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t), az + (bz - az) * t);
    for (const b of roofs) for (let i = 0; i < b.outer.length; i++) {
      const a = b.outer[i], c = b.outer[(i + 1) % b.outer.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      for (let t = 3 + r.next() * 6; t < l - 1; t += 6 + r.next() * 11) {
        const x = a[0] + (c[0] - a[0]) * t / l, z = a[1] + (c[1] - a[1]) * t / l, y = b.top + 1.2, h = 1.8 + r.next() * 2.2, an = r.next() * 3.14, cx = Math.cos(an), cz = Math.sin(an);
        p.push(x, y - 1.2, z, x, y + h, z);
        for (let k = 0; k < 4; k++) { const w = 0.55 - k * 0.1, yy = y + h - 0.1 - k * 0.22; p.push(x - cx * w, yy, z - cz * w, x + cx * w, yy, z + cz * w); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1b1d20, transparent: true, opacity: 0.75 })); m.name = 'WinterWires'; this.local.add(m);
  }
}
