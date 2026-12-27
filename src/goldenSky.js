import * as THREE from 'three';

// Winter sunset in the smog of Bishkek: grey-blue above, a thick yellow haze round a low sun. One formula colours the sky
// and the distance fog, so far houses melt into the sky without an edge.
const f3 = (v) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`;
export const HAZE = { base: [0.285, 0.292, 0.290], zenith: [0.110, 0.190, 0.300], wide: [0.42, 0.235, 0.070], near: [0.66, 0.38, 0.13] };

// s: cosine to the sun, h: height of the ray (0 at the horizon). GLSL twin below
function haze(s, h, o) {
  const t = 1 - Math.exp(-h * 2.6), p = Math.max(0, s), low = Math.exp(-h * 4.2), w = p ** 5 * low, n = p ** 70 * 0.75;
  for (let i = 0; i < 3; i++) o[i] = HAZE.base[i] + (HAZE.zenith[i] - HAZE.base[i]) * t + HAZE.wide[i] * w + HAZE.near[i] * n;
}
export const HAZE_GLSL = /* glsl */ `
vec3 hazeGlow(vec3 ray, vec3 sun) {
  float p = max(dot(ray, sun), 0.0), h = max(ray.y, 0.0);
  return ${f3(HAZE.wide)} * pow(p, 5.0) * exp(-h * 4.2) + ${f3(HAZE.near)} * pow(p, 70.0) * 0.75;
}
`;

// disc: the sun itself (background only, the light and the reflections get it from the directional light); snow: ground below the horizon
export function goldenSky(sun, disc, snow, W = disc ? 2048 : 512) {
  const H = W / 2, a = new Uint16Array(W * H * 4), hf = THREE.DataUtils.toHalfFloat, o = [0, 0, 0], g = snow > 0.3 ? [0.30, 0.29, 0.30] : [0.13, 0.115, 0.10];
  for (let j = 0; j < H; j++) {
    const v = ((j + 0.5) / H - 0.5) * Math.PI, y = Math.sin(v), c = Math.cos(v), t = Math.min(1, Math.max(0, -y / 0.12));
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W - 0.5) * Math.PI * 2, s = Math.cos(u) * c * sun.x + y * sun.y + Math.sin(u) * c * sun.z, q = (j * W + i) * 4;
      haze(s, Math.max(0, y), o);
      const e = disc ? 26 / (1 + Math.exp((Math.acos(Math.min(1, s)) - 0.0125) * 900)) : 0;
      a[q] = hf(o[0] + (g[0] - o[0]) * t + e); a[q + 1] = hf(o[1] + (g[1] - o[1]) * t + e * 0.72); a[q + 2] = hf(o[2] + (g[2] - o[2]) * t + e * 0.36); a[q + 3] = hf(1);
    }
  }
  const t = new THREE.DataTexture(a, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true;
  return t;
}
