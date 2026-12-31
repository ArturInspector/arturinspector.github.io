import { MIRROR_GLSL } from './mirror.js';

// What makes a car look like metal and glass and not like plastic: the street seen in it. The environment map is a soft sky, so lacquer,
// panes and chrome take the mirrored street worked out from the ray (src/mirror.js), sharp close by and faded into the map further off.
// Needs NOISE_GLSL, uNight and uSnow.
const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1', FAR = LITE ? [9, 16] : [38, 60];
export const CAR_GLSL = `${MIRROR_GLSL}
float carNear(vec3 w) { return 1.0 - smoothstep(${FAR[0]}.0, ${FAR[1]}.0, distance(cameraPosition, w)); }
vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// what a smooth body at w, looking n, shows of the street. ao: a sill or a wheel arch sees the dark under the car, not the sky
vec3 carMirror(vec3 w, vec3 n, float ao) {
  vec3 v = normalize(w - cameraPosition); n = dot(v, n) > 0.0 ? -n : n; vec3 r = reflect(v, n);
  vec3 c = cityMirror(r, w); float l = dot(c, vec3(0.3, 0.6, 0.1));
  c *= mix(1.0, 1.55, smoothstep(0.45, 0.85, l) * (1.0 - uNight));      // clouds are far brighter than paper white
  return c * mix(0.25, 1.0, smoothstep(0.05, 0.75, ao));
}
`;

// lacquer over the paint: replaces the clear coat's picture of the sky
export const coat = (sh, pos, nrm, ao, dirt) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( USE_CLEARCOAT ) && defined( USE_ENVMAP )
{ float _ck = carNear(${pos});
  if (_ck > 0.01) { vec3 _cn = normalize(${nrm}); float _cd = distance(cameraPosition, ${pos});
    // orange peel: the lacquer of a real car is never a perfect mirror
    if (_cd < 5.0) _cn = normalize(_cn + (vec3(vnoise(vLocal.xy * 210.0 + vLocal.z * 170.0), vnoise(vLocal.yz * 210.0 + vLocal.x * 170.0), vnoise(vLocal.zx * 210.0 + vLocal.y * 170.0)) - 0.5) * 0.012 * (1.0 - smoothstep(2.0, 5.0, _cd)));
    clearcoatRadiance = mix(clearcoatRadiance, carMirror(${pos}, _cn, ${ao}), _ck * (1.0 - ${dirt})); } }
#endif`);
};

// chrome, polished rims, mirrors: the smoother the metal, the sharper the street in it
export const chrome = (sh, pos, nrm, ao) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#ifdef USE_ENVMAP
{ float _mk = (1.0 - smoothstep(0.22, 0.42, roughnessFactor)) * mix(0.35, 1.0, metalnessFactor); if (_mk > 0.01) { _mk *= carNear(${pos}); if (_mk > 0.01) radiance = mix(radiance, carMirror(${pos}, normalize(${nrm}), ${ao}), _mk); } }
#endif`);
};
