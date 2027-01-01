import * as THREE from 'three';

// Evening lamps in the ground in front of a landmark, one every `per` metres: cones of light on the wall, worked out in the wall itself.
// The numbers are uniforms and not part of the text, so all landmarks share a shader. power 0: no lamps.
export const WASH_PARS = 'uniform vec4 uWashA; uniform vec3 uWashC;';
/** needs a (metres along the wall), h (metres up), n (world normal), out gl */
export const WASH = `if (uWashA.y > 0.0) { float wy = max(h, 0.0), ws = abs(fract(a / uWashA.x) - 0.5) * uWashA.x, wr = 0.40 + wy * uWashA.z, up = 1.0 - smoothstep(0.35, 0.75, abs(n.y));
  gl += uWashC * uWashA.y * up * (exp(-ws * ws / (wr * wr)) * 1.7 / (0.7 + wy * uWashA.z * 1.25) * smoothstep(-0.2, 0.35, wy) + 0.10);
  gl += uWashC * uWashA.y * max(-n.y, 0.0) * 0.55 * exp(-wy * 0.05); if (uWashA.w > 0.0) gl += uWashC * uWashA.y * 0.9 * up * exp(-max(uWashA.w - wy, 0.0) / 2.2); }`;
export const washUniforms = (o) => { const { per = 6, power = o ? 1 : 0, col = [1, 0.80, 0.56], reach = 0.2, top = 0 } = o || {}; return { uWashA: { value: new THREE.Vector4(per, power, reach, top) }, uWashC: { value: new THREE.Vector3(...col) } }; };
