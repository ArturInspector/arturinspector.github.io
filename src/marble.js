// Marble facades of the square: sawn slabs of many tones laid in courses, open seams between the panels, rain streaks, a dirty foot.
// Everything comes from the position in the world, so a wall needs no texture and stays sharp close up; far away the slabs melt
// into their mean tone. Curved undersides (arches) are smooth white render, as in life.
import { worldMat } from './alatoo.js';
import * as THREE from 'three';
import { WASH, WASH_PARS, washUniforms } from './wallWash.js';

const glossy = (m) => { const b = m.onBeforeCompile; m.onBeforeCompile = (s) => { b(s); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(mRough, 0.1, 1.0);'); }; return m; };

// uMar: the open seam every .. m, slab width, slab height, tone. Uniforms, so that all marble walls share a shader
const COURSE = `
vec3 wN = normalize(vWN); float wS = 1.0 - smoothstep(0.45, 0.8, abs(wN.y)), wA = smoothstep(0.03, 0.16, -wN.y);
vec2 wT = normalize(vec2(-wN.z, wN.x) + 1e-5); float wu = dot(vW.xz, wT), wv = vW.y, waa = fwidth(wu) + fwidth(wv);
vec2 wq = vec2(wu / uMar.y, wv / uMar.z); float wr = floor(wq.y); wq.x += h21(vec2(wr, 5.0)); vec2 wi = floor(wq), wf = fract(wq); float ww = uMar.y;
if (h21(wi + 3.3) < 0.42) { wi.x += 0.5 * step(0.5, wf.x); wf.x = fract(wf.x * 2.0); ww *= 0.5; }
float wk = h21(wi * 1.7 + 11.0), we = min(min(wf.x, 1.0 - wf.x) * ww, min(wf.y, 1.0 - wf.y) * uMar.z), wnear = 1.0 - smoothstep(0.10, 0.42, waa), wfine = 1.0 - smoothstep(0.02, 0.09, waa);
vec3 wc = mix(vec3(0.655, 0.655, 0.645), vec3(0.80, 0.79, 0.765), smoothstep(0.02, 0.55, wk)); wc = mix(wc, vec3(0.53, 0.53, 0.525), step(wk, 0.045));
wc = mix(vec3(0.735, 0.728, 0.708), wc, wnear);
float wn1 = vnoise(vec2(wu, wv) * 4.0 + 3.0 * vnoise(vec2(wu * 1.9, wv * 2.3) + wk * 20.0));
wc *= 1.0 - wfine * (0.10 * wn1 + 0.13 * (1.0 - smoothstep(0.0, 0.05, abs(wn1 - 0.5))));
wc *= 0.90 + 0.17 * fbm3(vec2(wu * 0.33, wv * 0.13) + 3.0);
wc *= 1.0 - 0.15 * smoothstep(0.55, 0.85, vnoise(vec2(wu * 1.9, wv * 0.17 + 7.0))) * (0.55 + 0.45 * vnoise(vec2(wu * 9.0, wv * 0.6)));
wc = mix(wc, wc * 0.60, (1.0 - smoothstep(0.002, 0.005 + waa, we)) * (1.0 - smoothstep(0.03, 0.14, waa)));
float wsm = abs(fract(wv / uMar.x + 0.5) - 0.5) * uMar.x; wc *= 1.0 - 0.42 * (1.0 - smoothstep(0.006, 0.012 + waa, wsm)) * (1.0 - smoothstep(0.12, 0.6, waa));
wc = mix(wc, vec3(0.80, 0.79, 0.77) * (0.92 + 0.12 * fbm3(vW.xz * 0.9 + vW.y)), max(wA, 1.0 - wS));
wc *= mix(vec3(0.70, 0.67, 0.62), vec3(1.0), smoothstep(0.15, 1.5, wv + 0.5 * vnoise(vec2(wu * 2.6, 1.0))));
diffuseColor.rgb *= wc * uMar.w;
mRough = mix(0.30, 0.60, wk * wnear + 0.5 * (1.0 - wnear)) + 0.22 * (1.0 - wS) + 0.14 * wfine * (wn1 - 0.5);
vec2 wsz = vec2(ww, uMar.z), wed = min(wf, 1.0 - wf) * wsz, wbw = max(vec2(0.008), 1.4 * vec2(waa)); mBev = (1.0 - smoothstep(vec2(0.0), wbw, wed)) * sign(wf - 0.5) * min(vec2(1.0), 0.020 / wbw) * wS * (1.0 - wA);`;

export const marble = (shared, { seam = 1.55, tone = 1.0, params = {}, slab = [0.62, 0.31], bounce = 1, light = { per: 5, power: 0.42, col: [1, 0.82, 0.58] } } = {}) => glossy(worldMat(shared, 'marble', { color: 0xffffff, roughness: 0.6, ...params }, COURSE, {
  uniforms: { uMar: { value: new THREE.Vector4(seam, ...slab, tone) }, uMarB: { value: bounce }, ...washUniforms(light) },
  head: `uniform vec4 uMar; uniform float uMarB; ${WASH_PARS} float mRough = 0.6; vec2 mBev = vec2(0.0);`,
  normal: `#include <normal_fragment_maps>
normal = normalize(normal + (viewMatrix * vec4(vec3(wT.x, 0.0, wT.y) * (h21(wi + 1.0) - 0.5) + vec3(0.0, h21(wi + 2.0) - 0.5, 0.0), 0.0)).xyz * 0.05 * wfine * wS * (1.0 - wA) + (viewMatrix * vec4(vec3(wT.x, 0.0, wT.y) * mBev.x + vec3(0.0, mBev.y, 0.0), 0.0)).xyz * 0.5);`,
  // light thrown back by the pale paving in front
  emissive: `totalEmissiveRadiance += diffuseColor.rgb * vec3(0.120, 0.108, 0.094) * uMarB * (1.0 - uNight) * (1.0 - uSnow * 0.4) * (1.0 - smoothstep(0.2, 0.7, vWN.y)) * (0.55 + 0.45 * exp(-max(vW.y, 0.0) * 0.06));
if (uNight > 0.01) { vec3 gl = vec3(0.0), n = wN; float a = wu, h = vW.y - 0.3; ${WASH} totalEmissiveRadiance += diffuseColor.rgb * gl * uNight; }`,
}));
