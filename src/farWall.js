// Shared by the wall shaders of sovietHouses.js, publicHouses.js and shaders.js (no imports here: they import each other)
// A window grid a kilometre away is one or two pixels a cell. Averaged over the pixel (not faded into one flat tone) it still
// reads as rows of windows, columns of balconies and a pale crown.
export const FARWALL_GLSL = /* glsl */ `
#ifndef FARWALL
#define FARWALL
float ptrain(float x, float p, float a, float b, float w) {
  float k = max(w, 0.02) / p, u = x / p, l = (b - a) / p, a0 = a / p, x0 = u - 0.5 * k, x1 = u + 0.5 * k;
  return clamp((floor(x1) * l + clamp(fract(x1) - a0, 0.0, l) - floor(x0) * l - clamp(fract(x0) - a0, 0.0, l)) / k, 0.0, 1.0);
}
// q: metres along the wall and above its first floor, px: metres per pixel, wr: window in the cell; w: share of lit glass
vec3 farWall(vec2 q, vec2 px, float cw, float fh, vec4 wr, float top, vec3 wall, float seed, bool blank, out float w) {
  float m = seed < 0.4 ? 3.0 : seed < 0.75 ? 4.0 : 5.0, o = floor(m * 0.5);
  float rows = ptrain(q.y, fh, wr.y, wr.w, px.y), slab = ptrain(q.y, fh, fh - 0.22, fh, px.y);
  vec3 col = wall;
  w = 0.0;
  if (!blank) {
    float win = ptrain(q.x, cw, wr.x, wr.z, px.x) * rows, bal = ptrain(q.x, m * cw, o * cw + 0.1, (o + 1.0) * cw - 0.1, px.x), rail = ptrain(q.y, fh, 0.0, 1.05, px.y);
    col = mix(col, vec3(0.075, 0.09, 0.105), win * 0.88);
    col = mix(col, mix(mix(wall, vec3(0.085, 0.09, 0.095), 0.72), min(wall * 1.18, vec3(0.82)), rail), bal * 0.92);
    w = mix(win, 0.6 * (1.0 - rail), bal);
  }
  col *= 1.0 - 0.16 * slab;
  col = mix(col, min(wall * 1.14, vec3(0.85)), smoothstep(top - 1.5, top - 1.0, q.y) * 0.9);
  if (q.y > top - 1.0) w = 0.0;
  return col * (0.90 + 0.16 * vnoise(vec2(q.x * 0.07 + seed * 40.0, q.y * 0.03)));
}
// lit windows as seen from afar: single ones while a cell is more than a pixel, then a glow
float farLit(vec2 cell, float seed, vec2 px, float cw) { return mix(step(h21(cell + seed * 19.0), 0.3), 0.3, smoothstep(0.6, 1.4, length(px) / cw)); }
// a shaded wall of a sunlit city gets warm light back from the ground and the houses opposite
vec3 farFill(vec3 alb, float dist, float night) { return alb * vec3(0.200, 0.180, 0.150) * (1.0 - night) * smoothstep(250.0, 800.0, dist); }
#endif
`;
