import * as THREE from 'three';

// Rules of the reference yard's lawn, shared by the ground shader (shaders.js) and the blades (realYard.js).
// Aryk between the driveway and the sidewalk: flows from b (wet) to a (dry). slab = [metres from a, half length] of a crossing.
export const ARYK = { a: [2572, 7028.8], b: [2622, 7070.7], hw: 0.36, slab: [43, 1.3] };
// Desire paths trodden across the lawn: x0, z0, x1, z1
const TRAILS = [
  [2614.5, 7060.5, 2629.5, 7037.5], [2628.5, 7034.5, 2607, 7037.6], [2607, 7037.6, 2592, 7041.5],
  [2625.5, 7070, 2632.5, 7058.5], [2633.5, 7057, 2647, 7041], [2607, 7037.6, 2601, 7013],
];
// Karagach row along the sidewalk and round the playground (invented: OSM has no species here): x, z, height, needle, kind
export const YARD_TREES = [
  [2577.6, 7027.6, 11.5, 0, 0], [2584.6, 7033.4, 13, 0, 1], [2592.6, 7040.0, 12, 0, 2], [2613.6, 7057.6, 13.5, 0, 0], [2619.8, 7062.9, 12, 0, 1],
  [2627.2, 7030.2, 12.5, 0, 2], [2636.8, 7031.4, 13, 0, 0], [2599.2, 7035.2, 12, 0, 1], [2616.6, 7040.6, 13, 0, 2],
];

// Precise hash: fract(p * 123.34) has no bits left at x, z of several thousand metres and draws stripes on the lawn.
export const preciseNoise = (src) => src.replace(/float h21\(vec2 p\) \{[\s\S]*?\n\}/, `float h21(vec2 p) {
  uvec2 q = floatBitsToUint(p + vec2(0.0)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y ^ (q.x >> 15)) * 1597334673u;
  n ^= n >> 16; n *= 2246822519u; n ^= n >> 13;
  return float(n >> 8) * (1.0 / 16777216.0);
}`);

// the yards round the player, drawn by details.js: r = trodden 0..1, g = paved; at = x, z of the corner, size
const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); none.needsUpdate = true;
export const WEAR = { map: { value: none }, at: { value: new THREE.Vector3(0, 0, 0) } };

export const LAWN_GLSL = /* glsl */ `
uniform sampler2D uWear; uniform vec3 uWearAt;
float wearAt(vec2 p) {
  if (uWearAt.z < 1.0) return 0.0;
  vec2 u = (p - uWearAt.xy) / uWearAt.z;
  return u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0 ? texture2D(uWear, u).r : 0.0;
}
// rows of yard parkings and paved walks (details.js)
float lotAt(vec2 p) {
  if (uWearAt.z < 1.0) return 0.0;
  vec2 u = (p - uWearAt.xy) / uWearAt.z;
  return u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0 ? smoothstep(0.36, 0.60, texture2D(uWear, u).g + (vnoise(p * 1.9) - 0.5) * 0.34) : 0.0;
}
uniform vec4 uAryk;
uniform vec4 uArykW;      // half width, slab position, slab half length, length (m)
uniform vec4 uTrail[${TRAILS.length}];
float segD(vec2 p, vec4 s, out float t) {
  vec2 d = s.zw - s.xy;
  t = clamp(dot(p - s.xy, d) / dot(d, d), 0.0, 1.0);
  return length(p - s.xy - d * t);
}
// > 0 inside the channel cut, metres to its edge
float arykCut(vec2 p) {
  float t; float d = uArykW.x - segD(p, uAryk, t);
  if (t <= 0.0 || t >= 1.0) d = -1.0;
  return min(d, abs(t * uArykW.w - uArykW.y) - uArykW.z);
}
// x watered 0..1, y trodden 0..1, z dry 0..1, w weeds 0..1
vec4 lawnState(vec2 p, float dWall) {
  float t; float d = segD(p, uAryk, t);
  float wet = smoothstep(0.15, 0.55, t) * exp(-pow(max(d - 0.3, 0.0) / 5.5, 2.0));
  float worn = 0.0, tt;
  float wob = (vnoise(p * 0.9) - 0.5) * 0.5;
  for (int i = 0; i < ${TRAILS.length}; i++) { float e = (segD(p, uTrail[i], tt) + wob) / 0.55; worn = max(worn, exp(-e * e)); }   // not pow(e, 2.0): see the asphalt in shaders.js
  worn = max(worn, wearAt(p + vec2(wob, vnoise(p * 1.1 + 9.0) * 0.5 - 0.25) * 1.4) * (0.72 + 0.4 * vnoise(p * 2.1)));
  worn = max(worn, lotAt(p));
  float big = fbm3(p * 0.075 + 19.0), mid = fbm3(p * 0.31 + 5.0);
  float dry = clamp(smoothstep(0.40, 0.70, big * 0.65 + mid * 0.35) * 0.85 - wet, 0.0, 1.0);
  worn = max(worn, smoothstep(0.66, 0.80, mid) * 0.75 * (1.0 - wet));
  float weed = smoothstep(1.5, 0.5, dWall) * smoothstep(0.35, 0.6, vnoise(p * 0.7));
  weed = max(weed, smoothstep(0.95, 0.45, d) * step(0.001, t) * smoothstep(0.35, 0.6, vnoise(p * 1.3 + 3.0)));
  weed = max(weed, smoothstep(0.64, 0.76, fbm3(p * 0.17 + 41.0)));
  return vec4(wet, clamp(worn, 0.0, 1.0), dry, weed * (1.0 - worn));
}
// average colour of the standing grass (linear)
vec3 lawnTint(vec2 p, vec4 s) {
  vec3 lush = vec3(0.050, 0.092, 0.022), mown = vec3(0.092, 0.115, 0.038), straw = vec3(0.235, 0.195, 0.095);
  vec3 c = mix(mown, lush, s.x);
  c = mix(c, straw, s.z * (0.55 + 0.45 * vnoise(p * 1.1)));
  return c * (0.82 + 0.36 * vnoise(p * 2.7));
}
// bare ground of the yards: grey-yellow loess, a pale crust where it is trodden, darker where water stood, dust
float bareAt(vec2 p, float g, float trod) { return clamp(trod * 0.55 + smoothstep(0.45, 0.10, g) * 0.65, 0.0, 1.0); }
float grassAt(vec2 p, float g, float trod) { return smoothstep(0.30, 0.62, g + (fbm3(p * 0.6) - 0.5) * 0.55) * (1.0 - trod * 0.92); }
vec3 loess(vec2 p, float bare) {
  float m0 = fbm3(p * 0.13 + 31.0), m1 = fbm3(p * 0.8 + 11.0);
  vec3 c = mix(vec3(0.142, 0.108, 0.073), vec3(0.212, 0.168, 0.118), bare) * (0.72 + 0.56 * m1);
  c *= 1.0 - 0.30 * smoothstep(0.50, 0.70, m0);
  c = mix(c, vec3(0.285, 0.236, 0.174), smoothstep(0.55, 0.30, m0) * smoothstep(0.42, 0.62, m1) * 0.50);
  return c * (0.92 + 0.16 * vnoise(p * 6.3));
}
`;

export function lawnUniforms(u) {
  u.uWear = WEAR.map; u.uWearAt = WEAR.at;
  const { a, b, hw, slab } = ARYK;
  u.uAryk = { value: new THREE.Vector4(a[0], a[1], b[0], b[1]) };
  u.uArykW = { value: new THREE.Vector4(hw, slab[0], slab[1], Math.hypot(b[0] - a[0], b[1] - a[1])) };
  u.uTrail = { value: TRAILS.map((t) => new THREE.Vector4(...t)) };
}

// The yard by the "Азия" shop (src/winterYard.js). The viewpoint of the reference photo was solved from the skyline: about
// (2775, 6775), by the shop porch, looking due east. rect = x, z, size. Road centre lines come from OSM; `hard` (driven aprons), the extra
// cars, the heaps, the wires and the drain are placed after the photo.
export const WINTER = {
  rect: [2750, 6728, 112], on: { value: 0 }, mask: { value: null }, org: { value: new THREE.Vector2(2750, 6728) }, drain: [2778.4, 6775.9], view: [2775, 6775],
  hard: [[[2771, 6777], [2776, 6769.5], [2803, 6749], [2816, 6752], [2842, 6757], [2838, 6768], [2812, 6778], [2790, 6781]], [[2740, 6781], [2769, 6782], [2769, 6793], [2740, 6793]], [[2797.6, 6780], [2808, 6778], [2808, 6802], [2798.6, 6802]]],
  roads: [[1.35, [[2690, 6775], [2720, 6780], [2745, 6780.4], [2790, 6779.8], [2812, 6776], [2835, 6767], [2850, 6758], [2878, 6737]]], [1.0, [[2806, 6776], [2810, 6787], [2811, 6797], [2806, 6813], [2796, 6816.5], [2720, 6816.6]]],
    [0.8, [[2772, 6780], [2790, 6774], [2812, 6764], [2834, 6761], [2850, 6757]]]],
  walks: [[14, [[2750, 6775.5], [2768, 6776.6], [2784, 6768], [2806, 6751], [2812, 6740]]], [9, [[2768, 6776], [2790, 6783], [2801, 6792], [2812, 6806], [2830, 6818]]], [8, [[2806, 6752], [2826, 6750], [2840, 6744], [2858, 6732]]], [6, [[2812, 6782], [2826, 6790], [2834, 6800], [2850, 6800]]], [5, [[2786, 6730], [2800, 6742], [2820, 6738]]]],
  // x, z, yaw (0 = nose to the south), paint, model
  cars: [[2785.6, 6772.2, -2.60, 0xb9bab6, 'fit2009'], [2788.1, 6770.3, -2.50, 0x17191c, 'lc200'], [2790.6, 6768.4, -2.46, 0x8f9396, 'w212'], [2793.1, 6766.5, -2.52, 0xe4e4e0, 'nexia'], [2795.6, 6764.6, -2.44, 0x2a2d31, 'e46'], [2793.2, 6779.6, -0.42, 0x1b1e20, 'tucson'], [2820.5, 6776.6, 1.95, 0xe8e8e4, 'q7'], [2803.4, 6795.0, 0.1, 0x7d1f1c, 'camry70'], [2826.5, 6759.5, 0.35, 0xd9d9d4, 'damas'], [2830.2, 6759.8, 0.30, 0x3a3f45, 'w124'], [2834.0, 6760.2, 0.42, 0xa9acad, 'vaz2104']],
  heaps: [[2779.0, 6773.1, 1.25, 0.44], [2780.6, 6772.9, 1.0, 0.36], [2812.5, 6771.5, 1.6, 0.55], [2796.6, 6783.6, 0.9, 0.45]],
  // bare poplars right of the tower; the made-up trees that stood between the camera and the tower go
  trees: [[2846.5, 6784.5, 19, 0, 3], [2849.5, 6787.5, 17, 0, 4], [2839, 6789, 11, 0, 1]],
  wires: [[2769, 7.6, 6786, 2834, 26.6, 6804, 1.6], [2768, 26.4, 6771, 2836, 26.8, 6803, 2.6], [2800, 26.6, 6750, 2836, 26.4, 6808, 2.2], [2802, 26.9, 6749, 2885, 20, 6715, 2.0], [2797, 7.2, 6786, 2836, 24, 6802, 1.0], [2760, 26.2, 6764, 2874, 40, 6762, 4.5], [2799, 7.7, 6773, 2840, 7.7, 6755, 0.7], [2752, 7.7, 6775, 2799, 7.7, 6773, 0.8]],
};
// inside the relief (its mesh replaces the flat ground there): a square window that travels with the player, minus the main streets
export const WINTER_GLSL = /* glsl */ `
uniform float uWinterOn; uniform vec2 uYardOrg; uniform sampler2D uYardMask;
bool winterCut(vec2 p) {
  vec2 q = p - uYardOrg;
  if (uWinterOn < 0.5 || q.x < 4.0 || q.y < 4.0 || q.x > ${112 - 4}.0 || q.y > ${112 - 4}.0) return false;
  return texture2D(uYardMask, q / 112.0).g > 0.52;
}
`;
export function winterUniforms(u) { u.uWinterOn = WINTER.on; u.uYardOrg = WINTER.org; u.uYardMask = WINTER.mask; }
