// The ground floor of a department store: a row of boutiques behind clean glass. Every bay has its own walls and light, dressed
// dummies on a plinth by the pane, a rail of clothes and a lit picture further in. All of it is worked out behind a flat pane.
import { SIDEWALK_Y } from './config.js';
import { worldMat } from './alatoo.js';
import { MIRROR_GLSL } from './mirror.js';

const HEAD = `${MIRROR_GLSL}
float seg(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
vec3 dye(float k) { return k < 0.16 ? vec3(0.62, 0.55, 0.44) : k < 0.32 ? vec3(0.030, 0.032, 0.040) : k < 0.46 ? vec3(0.45, 0.050, 0.060) : k < 0.60 ? vec3(0.72, 0.71, 0.68) : k < 0.74 ? vec3(0.060, 0.11, 0.21) : k < 0.88 ? vec3(0.24, 0.13, 0.070) : vec3(0.12, 0.19, 0.12); }
// a dressed dummy 1.8 m tall, feet at 0: colour, cover
vec4 dummy(vec2 p, float k, float aa) {
  p.x *= step(0.5, k) * 2.0 - 1.0; float skirt = step(0.5, h21(vec2(k, 3.0))), s = 1e3; vec3 c = vec3(0.0), body = mix(vec3(0.60, 0.58, 0.55), vec3(0.05), step(0.6, h21(vec2(k, 4.0)))), top = dye(h21(vec2(k, 5.0))), low = dye(h21(vec2(k, 8.0)));
  float legs = min(seg(p, vec2(-0.07, 0.06), vec2(-0.08, 0.85), 0.055), seg(p, vec2(0.10, 0.06), vec2(0.07, 0.85), 0.055)), head = length((p - vec2(0.0, 1.70)) * vec2(1.32, 1.0)) - 0.098, neck = seg(p, vec2(0.0, 1.48), vec2(0.0, 1.62), 0.040);
  float y = clamp((p.y - 0.92) / 0.56, 0.0, 1.0), wide = mix(0.142, 0.185, smoothstep(0.25, 0.95, y)) - 0.026 * exp(-pow((y - 0.30) * 5.0, 2.0)), torso = length(max(vec2(abs(p.x) - wide, abs(p.y - 1.19) - 0.29) + 0.07, 0.0)) - 0.07;
  float arm = min(seg(p, vec2(-0.175, 1.42), vec2(-0.235, 1.14), 0.040), min(seg(p, vec2(-0.235, 1.14), h21(vec2(k, 2.0)) < 0.35 ? vec2(-0.13, 0.98) : vec2(-0.215, 0.90), 0.033), seg(p, vec2(0.175, 1.42), vec2(0.225, 0.90), 0.038)));
  float cloth = skirt > 0.5 ? max(abs(p.x) - mix(0.24, 0.135, clamp((p.y - 0.50) / 0.45, 0.0, 1.0)), abs(p.y - 0.72) - 0.24) : min(seg(p, vec2(-0.09, 0.14), vec2(-0.08, 0.88), 0.085), seg(p, vec2(0.11, 0.14), vec2(0.07, 0.88), 0.085));
  float a = 0.0, m; m = 1.0 - smoothstep(-aa, aa, min(min(legs, head), neck)); c = mix(c, body, m); a = max(a, m);
  m = 1.0 - smoothstep(-aa, aa, cloth); c = mix(c, low, m); a = max(a, m); m = 1.0 - smoothstep(-aa, aa, min(torso, arm)); c = mix(c, top, m); a = max(a, m);
  c *= 0.62 + 0.55 * smoothstep(-0.25, 0.22, p.x) + 0.10 * sin(p.x * 55.0 + sin(p.y * 9.0) * 2.0) * (1.0 - smoothstep(0.004, 0.02, aa)); return vec4(c * (0.55 + 0.40 * p.y), a);
}`;

let made = null;
export function mallGlass(shared) {
  return (made ??= worldMat(shared, 'mall', { color: 0x07090b, metalness: 0, roughness: 0.05, envMapIntensity: 0.5 }, `
vec3 _hn = normalize(vWN), _in = vec3(0.0), _mi = vec3(0.0); float _fr = 0.0;
if (abs(_hn.y) < 0.5) {
  vec3 v = normalize(vW - cameraPosition), t = normalize(vec3(-_hn.z, 0.0, _hn.x)); if (dot(v, _hn) > 0.0) { _hn = -_hn; t = -t; } float far = distance(vW, cameraPosition), aa = max(far * 0.0009, 0.002);
  vec3 d = vec3(dot(v, t), v.y, max(-dot(v, _hn), 0.04)); d.x = d.x < 0.0 ? min(d.x, -1e-4) : max(d.x, 1e-4); d.y = d.y < 0.0 ? min(d.y, -1e-4) : max(d.y, 1e-4); vec2 p = vec2(dot(vW, t), vW.y - ${SIDEWALK_Y.toFixed(3)});
  const float BW = 6.0, H = 4.0, D = 5.2; float hall = step(p.y, 4.3), bay = floor(p.x / BW), k = h21(vec2(bay, 3.0)), k2 = h21(vec2(bay, 8.0)); vec3 q = vec3(p.x - bay * BW, p.y, 0.0);
  if (hall < 0.5) { float ty = 2.4 / d.z; vec2 o = p + d.xy * ty; float st = fract(p.y / 3.6); _in = vec3(0.30, 0.28, 0.25) * (0.35 + 0.65 * smoothstep(0.2, 1.0, st)) * (0.8 + 0.4 * vnoise(o * 0.7)) * mix(0.16, 0.42, uNight); }
  else {
    vec3 wall = k < 0.25 ? vec3(0.74, 0.70, 0.63) : k < 0.5 ? vec3(0.075, 0.075, 0.082) : k < 0.75 ? vec3(0.34, 0.20, 0.115) : vec3(0.62, 0.55, 0.52), lampC = k < 0.5 ? vec3(1.0, 0.90, 0.76) : vec3(1.0, 0.80, 0.58);
    vec3 e = vec3((d.x > 0.0 ? BW - q.x : -q.x) / d.x, (d.y > 0.0 ? H - q.y : -q.y) / d.y, D / d.z); float s = min(e.x, min(e.y, e.z)); vec3 h = q + d * s, c;
    if (s == e.y) {
      if (d.y > 0.0) { vec2 g = abs(fract(vec2(h.x / 1.5, h.z / 1.3)) - 0.5); c = vec3(0.30) + lampC * 6.0 * (1.0 - smoothstep(0.05, 0.06 + aa, length(g))); }
      else { c = mix(vec3(0.42, 0.38, 0.33), vec3(0.20, 0.12, 0.07), step(0.5, k2)) * (0.88 + 0.18 * h21(floor(vec2(h.x / 0.9, h.z / 0.45)))); c += lampC * 0.30 * exp(-6.0 * dot(fract(h.xz / 1.5) - 0.5, fract(h.xz / 1.5) - 0.5)); }
    } else {
      float al = s == e.z ? h.x : h.z + 0.4, L = s == e.z ? BW : D; c = wall * (0.75 + 0.35 * exp(-pow((fract(al / 1.5) - 0.5) * 3.0, 2.0)) * smoothstep(0.6, 3.6, h.y));
      if (s == e.z) { vec2 b = abs(vec2(al - BW * 0.5, h.y - 2.25)) - vec2(1.15, 0.80); float m = max(b.x, b.y); vec2 o = vec2(al - BW * 0.5, h.y - 2.25);   // the lit picture
        vec3 art = mix(dye(k2), dye(fract(k2 * 7.3)), smoothstep(-0.8, 0.8, o.y + 0.5 * sin(o.x * 2.2 + k * 9.0))) * 1.5 + 0.22; if (m < 0.0) { vec4 w = dummy((o + vec2(0.9 * (k2 - 0.5), 1.02)) / 1.05, h21(vec2(bay, 21.0)), aa); art = mix(art, w.rgb * 1.6 + 0.04, w.a); } c = mix(c, art * 1.25, 1.0 - smoothstep(-aa, aa, m)); }
      float rail = step(abs(h.y - 1.15), 0.52) * step(s == e.z ? 1.65 : 0.0, s == e.z ? abs(al - BW * 0.5) : 1.0) * step(0.25, al) * step(al, L - 0.25), ci = floor(al / 0.085); float cl = fract(al / 0.085);
      if (rail > 0.5) { vec3 g = dye(h21(vec2(floor(ci / 5.0), bay + 2.0))) * (0.75 + 0.5 * h21(vec2(ci, 6.0))); c = mix(c * 0.45, g * (0.55 + 0.75 * sin(cl * 3.14)), step(0.63 + 0.30 * h21(vec2(ci, 1.0)), h.y) * (1.0 - smoothstep(0.02, 0.06, aa * 4.0) * 0.4)); }
    }
    c *= 0.60 + 0.40 * exp(-0.18 * h.z); c *= smoothstep(0.0, 0.10, min(h.x, BW - h.x) + step(h.z, 0.05)) * 0.4 + 0.6;
    float s2 = 1.05 / d.z; vec3 f = q + d * s2;                                             // the plinth and the dummies behind the glass
    if (s2 < s) { float n = 3.0 + floor(k2 * 1.99), w = (BW - 1.0) / n, i = floor((f.x - 0.5) / w), cx = 0.5 + (i + 0.5) * w; if (f.x > 0.5 && f.x < BW - 0.5) { vec4 m = dummy(vec2(f.x - cx, f.y - 0.34), h21(vec2(i + bay * 5.0, 12.0)), aa); c = mix(c, m.rgb * lampC * 1.25, m.a); } }
    float zt = (0.34 - q.y) / d.y; vec3 g = q + d * zt;
    if (q.y < 0.34 && (q + d * (0.45 / d.z)).y < 0.34) c = mix(wall, vec3(0.5), 0.3) * 0.55;
    else if (d.y < 0.0 && zt > 0.0 && zt < min(s, s2) && g.z > 0.45) c = mix(wall, vec3(0.62), 0.4) * lampC * 0.8;
    float sill = smoothstep(3.55 - aa, 3.55 + aa, p.y); c = mix(c, vec3(0.05), sill); _in = c * lampC * mix(0.42, 0.66, uNight);
    float bx = min(q.x, BW - q.x), mx = abs(fract(q.x / 2.0) - 0.5) * 2.0; _fr = max(1.0 - smoothstep(0.07 - aa, 0.07 + aa, bx), (1.0 - smoothstep(0.012, 0.012 + aa * 1.5, 1.0 - mx)) * 0.7); _fr = max(_fr, 1.0 - smoothstep(0.07 - aa, 0.07 + aa, p.y));
  }
  vec2 pc = floor(vec2(p.x / 2.0, p.y / 3.6)); vec3 rn = normalize(_hn + t * (h21(pc + 2.0) - 0.5) * 0.02 + vec3(0.0, (h21(pc + 5.0) - 0.5) * 0.02, 0.0)); float F = 0.05 + 0.95 * pow(1.0 - abs(dot(v, _hn)), 5.0);
  _mi = cityMirror(reflect(v, rn), vW) * (F * 1.0 + 0.055); _in *= 1.0 - F;
}
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.105, 0.11), _fr);`, { dry: true, head: HEAD, emissive: 'totalEmissiveRadiance += (_in + _mi) * (1.0 - _fr);' }));
}
