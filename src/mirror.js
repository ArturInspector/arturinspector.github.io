// What a pane of a big facade mirrors: the sky with clouds, the roofs across the street, the crowns of the trees and the pavement.
// The environment map holds only a soft sky, so large sheets of glass looked like blue paint. Worked out from the mirrored ray,
// no texture and no second picture of the scene. Needs NOISE_GLSL, uNight and uSnow of worldMat.
export const MIRROR_GLSL = `
vec3 cityMirror(vec3 r, vec3 w) {
  float l = max(length(r.xz), 1e-3), el = r.y / l, u = atan(r.z, r.x) * 11.0 + (w.x + w.z) * 0.035, up = clamp(el, 0.0, 3.0);
  vec3 day = mix(vec3(0.60, 0.70, 0.82), vec3(0.11, 0.25, 0.52), smoothstep(0.0, 1.0, up)), dusk = mix(vec3(0.30, 0.17, 0.20), vec3(0.020, 0.032, 0.095), smoothstep(0.0, 0.55, up));
  if (el > 0.02) { vec2 cp = r.xz / max(r.y, 0.10) * 1.1 + w.xz * 0.004; float cl = smoothstep(0.36, 0.58, fbm3(cp + 3.0)); day = mix(day, vec3(0.90, 0.91, 0.93), cl * 0.9 * smoothstep(0.04, 0.30, el)); }
  vec3 c = mix(day, dusk, uNight);
  float b = floor(u * 0.55), bx = fract(u * 0.55), bh = 0.10 + 0.26 * h21(vec2(b, 4.0)) * h21(vec2(b, 9.0));
  if (el < bh) { vec2 q = vec2(bx * 9.0, el * 46.0), f = fract(q); float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.8), on = step(0.55, h21(floor(q) + b * 7.0));
    vec3 wall = mix(vec3(0.42, 0.38, 0.32), vec3(0.52, 0.51, 0.48), h21(vec2(b, 2.0))); c = mix(mix(wall, vec3(0.13, 0.16, 0.19), win * 0.8), vec3(0.030, 0.032, 0.045) + win * on * vec3(0.95, 0.62, 0.28), uNight); }
  float th = 0.05 + 0.17 * vnoise(vec2(u * 1.15, 1.0)) + 0.07 * vnoise(vec2(u * 4.6, 5.0)) + 0.030 * vnoise(vec2(u * 17.0, el * 40.0));
  float leaf = vnoise(vec2(u * 15.0, el * 60.0)), tr = 1.0 - smoothstep(th - 0.012, th + 0.012, el);
  c = mix(c, mix(mix(vec3(0.045, 0.075, 0.025), vec3(0.15, 0.20, 0.07), leaf), vec3(0.26, 0.26, 0.27), uSnow * 0.7) * mix(1.0, 0.13, uNight), tr);
  vec3 floorC = mix(vec3(0.36, 0.35, 0.33), vec3(0.085, 0.062, 0.042), uNight); return mix(c, floorC, 1.0 - smoothstep(-0.05, 0.0, el));
}`;
