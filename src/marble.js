// Marble facades of the square: sawn slabs of many tones laid in courses, open seams between the panels, rain streaks, a dirty foot.
// Everything comes from the position in the world, so a wall needs no texture and stays sharp close up; far away the slabs melt
// into their mean tone. Curved undersides (arches) are smooth white render, as in life.
import { worldMat } from './alatoo.js';
import { wash } from './heroes.js';

const glossy = (m) => { const b = m.onBeforeCompile; m.onBeforeCompile = (s) => { b(s); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(mRough, 0.1, 1.0);'); }; return m; };

// the marble of the museum: every slab a cloudy picture of its own, from ash grey to white, joints you see only close by
const CLOUDS = `vec2 cu = vec2(wu, wv) + vec2(h21(wi + 2.0), h21(wi + 8.0)) * 37.0; float cs = 1.0 - smoothstep(0.05, 0.30, waa), c1 = cs > 0.0 ? fbm3(cu * 1.7 + 1.4 * vnoise(cu * 1.3)) : 0.45, c2 = wfine > 0.0 ? fbm3(cu * 7.0 + 5.0) : 0.45;
float ce = smoothstep(0.20, 0.62, c1 * 0.72 + c2 * 0.28 + 0.08 * (wk - 0.5)), cr = 1.0 - smoothstep(0.0, 0.045, abs(fbm3(cu * 1.1 + 9.0) - 0.45));
vec3 cw = mix(vec3(0.52, 0.522, 0.522), vec3(0.79, 0.783, 0.762), ce); cw *= 1.0 - 0.13 * cr * cs; wc = mix(vec3(0.655, 0.652, 0.640), cw, max(wnear, cs)); wc *= 0.92 + 0.14 * fbm3(vec2(wu * 0.21, wv * 0.16) + 3.0);`;
const COURSE = (seam, tone, sw = '0.62', sh = '0.31', clouds = false) => `
vec3 wN = normalize(vWN); float wS = 1.0 - smoothstep(0.45, 0.8, abs(wN.y)), wA = smoothstep(0.03, 0.16, -wN.y);
vec2 wT = normalize(vec2(-wN.z, wN.x) + 1e-5); float wu = dot(vW.xz, wT), wv = vW.y, waa = fwidth(wu) + fwidth(wv);
vec2 wq = vec2(wu / ${sw}, wv / ${sh}); float wr = floor(wq.y); wq.x += h21(vec2(wr, 5.0)); vec2 wi = floor(wq), wf = fract(wq); float ww = ${sw};
if (h21(wi + 3.3) < 0.42) { wi.x += 0.5 * step(0.5, wf.x); wf.x = fract(wf.x * 2.0); ww *= 0.5; }
float wk = h21(wi * 1.7 + 11.0), we = min(min(wf.x, 1.0 - wf.x) * ww, min(wf.y, 1.0 - wf.y) * ${sh}), wnear = 1.0 - smoothstep(0.10, 0.42, waa), wfine = 1.0 - smoothstep(0.02, 0.09, waa);
vec3 wc = mix(vec3(0.655, 0.655, 0.645), vec3(0.80, 0.79, 0.765), smoothstep(0.02, 0.55, wk)); wc = mix(wc, vec3(0.53, 0.53, 0.525), step(wk, 0.045));
wc = mix(vec3(0.735, 0.728, 0.708), wc, wnear);
float wn1 = vnoise(vec2(wu, wv) * 4.0 + 3.0 * vnoise(vec2(wu * 1.9, wv * 2.3) + wk * 20.0));
wc *= 1.0 - wfine * (0.10 * wn1 + 0.13 * (1.0 - smoothstep(0.0, 0.05, abs(wn1 - 0.5))));
${clouds ? CLOUDS : 'wc *= 0.90 + 0.17 * fbm3(vec2(wu * 0.33, wv * 0.13) + 3.0);'}
wc *= 1.0 - 0.15 * smoothstep(0.55, 0.85, vnoise(vec2(wu * 1.9, wv * 0.17 + 7.0))) * (0.55 + 0.45 * vnoise(vec2(wu * 9.0, wv * 0.6)));
wc = mix(wc, wc * ${clouds ? '0.82' : '0.60'}, (1.0 - smoothstep(0.002, 0.005 + waa, we)) * (1.0 - smoothstep(0.03, 0.14, waa)));
float wsm = abs(fract(wv / ${seam} + 0.5) - 0.5) * ${seam}; wc *= 1.0 - ${clouds ? '0.0' : '0.42'} * (1.0 - smoothstep(0.006, 0.012 + waa, wsm)) * (1.0 - smoothstep(0.12, 0.6, waa));
wc = mix(wc, vec3(0.80, 0.79, 0.77) * (0.92 + 0.12 * fbm3(vW.xz * 0.9 + vW.y)), max(wA, 1.0 - wS));
wc *= mix(vec3(0.70, 0.67, 0.62), vec3(1.0), smoothstep(0.15, 1.5, wv + 0.5 * vnoise(vec2(wu * 2.6, 1.0))));
diffuseColor.rgb *= wc * ${tone};
mRough = mix(0.30, 0.60, wk * wnear + 0.5 * (1.0 - wnear)) + 0.22 * (1.0 - wS) + 0.14 * wfine * (wn1 - 0.5);
vec2 wsz = vec2(ww, ${sh}), wed = min(wf, 1.0 - wf) * wsz, wbw = max(vec2(0.008), 1.4 * vec2(waa)); mBev = (1.0 - smoothstep(vec2(0.0), wbw, wed)) * sign(wf - 0.5) * min(vec2(1.0), 0.020 / wbw) * wS * (1.0 - wA);`;

export const marble = (shared, { seam = 1.55, tone = 1.0, key = 'arc', params = {}, slab = ['0.62', '0.31'], bounce = 1, clouds = false, light = { per: 5, power: 0.42, col: [1, 0.82, 0.58] } } = {}) => glossy(worldMat(shared, `marble-${key}`, { color: 0xffffff, roughness: 0.6, ...params }, COURSE(seam.toFixed(3), tone.toFixed(3), ...slab, clouds), {
  head: 'float mRough = 0.6; vec2 mBev = vec2(0.0);',
  normal: `#include <normal_fragment_maps>
normal = normalize(normal + (viewMatrix * vec4(vec3(wT.x, 0.0, wT.y) * (h21(wi + 1.0) - 0.5) + vec3(0.0, h21(wi + 2.0) - 0.5, 0.0), 0.0)).xyz * 0.05 * wfine * wS * (1.0 - wA) + (viewMatrix * vec4(vec3(wT.x, 0.0, wT.y) * mBev.x + vec3(0.0, mBev.y, 0.0), 0.0)).xyz * 0.5);`,
  // light thrown back by the pale paving in front
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.120, 0.108, 0.094) * ' + bounce.toFixed(2) + ' * (1.0 - uNight) * (1.0 - uSnow * 0.4) * (1.0 - smoothstep(0.2, 0.7, vWN.y)) * (0.55 + 0.45 * exp(-max(vW.y, 0.0) * 0.06));\n' + (light ? `if (uNight > 0.01) { vec3 gl = vec3(0.0), n = wN; float a = wu, h = vW.y - 0.3; ${wash(light)} totalEmissiveRadiance += diffuseColor.rgb * gl * uNight; }` : ''),
}));
