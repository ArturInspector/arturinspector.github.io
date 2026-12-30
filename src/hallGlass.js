// Big shop and museum windows. Behind the pane is a hall worked out in the shader: a floor, a ceiling with rows of lamps, columns,
// lit pictures on the far wall, all with true parallax and not a single triangle. The pane itself mirrors the sky, every sheet
// a little out of line with the next one. By day the sky wins, in the evening the hall glows through.
import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { worldMat } from './alatoo.js';
import { MIRROR_GLSL } from './mirror.js';

const f = (v) => v.toFixed(3);
// base = height of the lowest floor, storey, depth of the hall, pane = size of one sheet of glass
export function hallGlass(shared, key, { base = 0, storey = 4.8, depth = 11, pane = [1.4, 1.49], warm = [1.0, 0.80, 0.56], day = 0.20, night = 0.62, shows = 3.4, tint = [0.80, 0.86, 0.90], drape = 0 } = {}) {
  return worldMat(shared, `hall-${key}`, { color: 0x14181a, metalness: 0.2, roughness: 0.05, envMapIntensity: 0.45 }, `
vec3 _hn = normalize(vWN), _hall = vec3(0.0), _mi = vec3(0.0); vec2 _pc = vec2(0.0);
if (abs(_hn.y) < 0.5) {
  vec3 v = normalize(vW - cameraPosition), t = normalize(vec3(-_hn.z, 0.0, _hn.x)); float far = distance(vW, cameraPosition);
  vec3 d = vec3(dot(v, t), v.y, max(-dot(v, _hn), 0.03)); vec2 p = vec2(dot(vW, t), vW.y - ${f(base + SIDEWALK_Y)}); _pc = floor(p / vec2(${f(pane[0])}, ${f(pane[1])}));
  float fl = floor(p.y / ${f(storey)}); vec2 q = vec2(p.x, p.y - fl * ${f(storey)});
  float tz = ${f(depth)} / d.z, ty = (d.y > 0.0 ? ${f(storey)} - q.y : q.y) / max(abs(d.y), 1e-4), s = min(tz, ty); vec3 h = vec3(q + d.xy * s, d.z * s), c;
  if (tz < ty) {
    vec2 k = vec2(h.x / ${f(shows)}, h.y / ${f(storey)}); float i = floor(k.x), r = h21(vec2(i, fl + 3.0)), r2 = h21(vec2(i + 9.0, fl)); k.x = fract(k.x); vec2 e = abs(k - vec2(0.5, 0.5)) - vec2(0.24 + 0.10 * r, 0.16 + 0.10 * r2);
    c = vec3(0.60, 0.52, 0.41); float in1 = 1.0 - smoothstep(-0.01, 0.01, max(e.x, e.y)), fr = 1.0 - smoothstep(0.0, 0.03, abs(max(e.x, e.y)));
    vec3 art = mix(mix(vec3(0.42, 0.07, 0.05), vec3(0.06, 0.13, 0.24), step(0.5, r)), vec3(0.50, 0.33, 0.12), step(0.72, r2)); art *= 0.55 + 0.9 * vnoise(vec2(k.x * 9.0 + r * 40.0, k.y * 7.0)) ;
    c = mix(c, art, in1); c = mix(c, vec3(0.10, 0.07, 0.04), fr * 0.8);
    c *= 0.34 + 1.25 * exp(-pow((k.x - 0.5) * 2.6, 2.0)) * smoothstep(0.02, 0.7, k.y) * smoothstep(1.05, 0.75, k.y);
  } else if (d.y > 0.0) {
    c = vec3(0.50); vec2 g = abs(fract(vec2(h.x / 2.3, h.z / 2.3)) - 0.5); float w = 0.02 + 0.0016 * far; c += mix(0.55, 5.0, uNight) * (1.0 - smoothstep(0.05, 0.05 + w, max(g.x, g.y)));
  } else {
    c = vec3(0.36, 0.31, 0.26) * (0.85 + 0.2 * step(0.5, fract((floor(h.x / 0.9) + floor(h.z / 0.9)) * 0.5))); vec2 g = abs(fract(vec2(h.x / 2.3, (h.z + 2.0 * ${f(storey)} * d.z) / 2.3)) - 0.5); c += 0.8 * exp(-dot(g, g) * 26.0);
  }
  float zc = 3.2 / d.z, xc = abs(fract((q.x + d.x * zc) / 6.4) - 0.5) * 6.4; if (zc < s && xc < 0.32) { c = vec3(0.62, 0.57, 0.49) * (1.05 - 1.9 * xc); h.z = 3.2; }
  c *= 0.35 + 0.65 * exp(-0.09 * h.z); c *= smoothstep(0.0, 0.16, q.y) * smoothstep(0.0, 0.20, ${f(storey)} - q.y);
  _hall = c * mix(vec3(${f(day)}) * vec3(0.92, 0.97, 1.0), vec3(${warm.map((w) => f(w * night)).join(', ')}), uNight) * (0.88 + 0.24 * h21(_pc + 3.0));
  ${drape ? `{ vec2 z = p + d.xy * (0.35 / d.z); float x = z.x * 5.2 + 0.6 * sin(z.x * 1.9), fo = 0.5 + 0.5 * sin(x * 2.0) * cos(x * 0.7), op = mix(0.80, 0.42, uNight) * (1.0 - smoothstep(${f(drape - 0.05)}, ${f(drape + 0.05)}, z.y)), gap = smoothstep(0.42, 0.47, abs(fract(z.x / ${f(pane[0] * 4)} + 0.5) - 0.5)); op *= 1.0 - gap;
    _hall = mix(_hall, vec3(0.50, 0.42, 0.22) * (0.45 + 0.75 * fo) * mix(vec3(0.46), vec3(0.66, 0.52, 0.34), uNight), op); }` : ''}
  vec3 rn = normalize(_hn + t * ((h21(_pc + 11.0) - 0.5) * 0.030 + (vnoise(vW.xy * 0.7 + vW.z) - 0.5) * 0.030) + vec3(0.0, (h21(_pc + 27.0) - 0.5) * 0.030 + (vnoise(vec2(dot(vW, t), vW.y) * 0.9) - 0.5) * 0.026, 0.0));
  float F = 0.24 + 0.76 * pow(1.0 - abs(dot(v, _hn)), 4.0); _mi = cityMirror(reflect(v, rn), vW) * vec3(${tint.map(f).join(', ')}) * F * mix(1.15, 0.8, uNight); _hall *= 1.0 - 0.8 * F * (1.0 - uNight);
}
diffuseColor.rgb *= 0.86 + 0.2 * h21(_pc);`, {
    dry: true, head: MIRROR_GLSL,
    normal: `#include <normal_fragment_maps>
if (abs(_hn.y) < 0.5) { vec2 _tl = (vec2(h21(_pc + 11.0), h21(_pc + 27.0)) - 0.5) * 0.022 + (vec2(vnoise(vW.xy * 0.9 + vW.z), vnoise(vW.zy * 0.8 + vW.x)) - 0.5) * 0.012; normal = normalize(normal + vec3(_tl, 0.0)); }`,
    emissive: 'totalEmissiveRadiance += _hall * (1.0 - 0.75 * pow(1.0 - abs(dot(normalize(vW - cameraPosition), _hn)), 4.0)) + _mi;',
  });
}
