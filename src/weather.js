import * as THREE from 'three';
import { loadLayers } from './pbr.js';

// What walls and snow are made of: four tiling layers baked with Mapsynth (scripts/mapsynth_bake.rs), shared by every wall shader.
//   r = colour ratio / 2, g b = normal; 0 concrete (2.4 m), 1 brick (8 x 28 bricks), 2 snow (2.4 m), 3 masks (brick, snow height, noise)
// Age (rain streaks, grime, damp, peeling paint) is a function of the world position, so far and near models of a house agree.
const blank = new THREE.DataArrayTexture(new Uint8Array(16).fill(128), 1, 1, 4);
blank.needsUpdate = true;
const blankN = new THREE.DataTexture(new Uint8Array(4).fill(128), 1, 1);
blankN.needsUpdate = true;
// tMsN = the masks once more without anisotropic filtering: the noise of the streaks is stretched 40 : 1, which costs 8 probes a read
export const MS = { tMs: { value: blank }, tMsN: { value: blankN } };
export const msUniforms = (u) => { u.tMs = MS.tMs; u.tMsN = MS.tMsN; };

export async function loadMs(aniso = 4) {
  const t = await loadLayers(['concrete', 'brick', 'snow', 'masks'].map((n) => `mapsynth/${n}`), aniso);
  if (!t) return;
  const { width: w, height: h, data } = t.image, n = new THREE.DataTexture(data.slice(w * h * 12, w * h * 16), w, h);
  n.wrapS = n.wrapT = THREE.RepeatWrapping; n.minFilter = THREE.LinearMipmapLinearFilter; n.magFilter = THREE.LinearFilter;
  n.generateMipmaps = true; n.needsUpdate = true;
  MS.tMs.value = t; MS.tMsN.value = n;
}

export const MS_PARS = /* glsl */ `
#ifndef MS_PARS
#define MS_PARS
uniform sampler2DArray tMs;
uniform sampler2D tMsN;
float msNoise(vec2 p) { return texture(tMsN, p).b; }
// bare or painted concrete; k = strength of the detail
void msConcrete(inout vec3 alb, inout vec3 tn, vec2 p, float k) {
  vec3 t = texture(tMs, vec3(p / 2.4, 0.0)).rgb;
  alb *= mix(1.0, t.r * 2.0, k);
  tn.xy += (t.gb * 2.0 - 1.0) * k;
}
// brick 250 x 65 with real joints; bands of 28 rows are shifted against each other so that the tile does not show
void msBrick(inout vec3 alb, inout vec3 tn, vec2 p) {
  vec2 q = p / vec2(2.096, 2.156), dx = dFdx(q), dy = dFdy(q);
  float band = floor(q.y);
  q.x += floor(fract(sin(band * 78.233) * 43758.5453) * 8.0) * 0.125;
  vec3 t = textureGrad(tMs, vec3(q, 1.0), dx, dy).rgb;
  float on = textureGrad(tMs, vec3(q, 3.0), dx, dy).r;
  alb = mix(vec3(0.40, 0.385, 0.36), alb * 1.04, on) * t.r * 2.0 * (0.86 + 0.28 * msNoise(p * 0.13));
  tn.xy += (t.gb * 2.0 - 1.0) * 1.3;
}
// paint that has let go: patches of the concrete under it, only where there is a colour to lose
void msPeel(inout vec3 alb, inout vec3 tn, vec2 p, float dirt) {
  float hi = max(alb.r, max(alb.g, alb.b)), lo = min(alb.r, min(alb.g, alb.b));
  float f = msNoise(p * 0.11 + 0.21) * 0.55 + msNoise(p * 0.62) * 0.45;
  float gone = smoothstep(0.715, 0.735, f + 0.05 * dirt) * smoothstep(0.14, 0.32, (hi - lo) / max(hi, 0.02));
  vec3 under = vec3(0.34, 0.33, 0.31) * (0.75 + 0.5 * msNoise(p * 0.9 + 0.4));
  alb = mix(alb, under, gone * 0.9);
}
// rain streaks, soot, damp and salt from the ground; p = metres along and up the wall, gy = height over the ground
void msAge(inout vec3 alb, vec2 p, float gy, float dirt) {
  float s = msNoise(vec2(p.x * 0.23, p.y * 0.0062 + 0.37)) * 0.55 + msNoise(vec2(p.x * 0.71 + 0.31, p.y * 0.0135)) * 0.45;
  alb *= mix(vec3(1.03), vec3(0.70, 0.67, 0.63), smoothstep(0.52, 0.84, s) * dirt * 0.8);
  alb *= mix(vec3(1.05, 1.045, 1.03), vec3(0.82, 0.80, 0.77), smoothstep(0.34, 0.78, msNoise(p * vec2(0.047, 0.031) + 0.13)) * dirt);
  float d = smoothstep(1.35, 0.1, gy - 0.9 * (msNoise(vec2(p.x * 0.13, 0.5)) - 0.4)) * step(-3.0, gy);
  alb *= mix(vec3(1.0), vec3(0.62, 0.585, 0.54), d * 0.9);
  alb = mix(alb, vec3(0.50, 0.505, 0.51), d * 0.30 * smoothstep(0.55, 0.78, msNoise(p * 0.55 + 0.7)));
}
#endif
`;

// Window panes: two sheets of glass throw back three or four times what one bare surface does, and what they show is the house
// across the street. The shader sets gMir (1 on glass) and gFace (outward normal of the facade); needs vWPos-like position W.
export const MIRROR_PARS = 'float gMir = 0.0;\nvec3 gFace = vec3(0.0, 0.0, 1.0);\n';
export function mirrorGlass(fragmentShader, W, N) {
  return fragmentShader
    .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
if (gMir > 0.5) { material.specularColor = vec3(0.165, 0.17, 0.175); material.specularColorBlended = material.specularColor; }`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
if (gMir > 0.5) {
  vec3 mR = reflect(normalize(${W} - cameraPosition), ${N});
  float mD = 24.0 / max(dot(mR, gFace), 0.05);
  vec3 mH = ${W} + mR * mD;
  float mA = dot(mH, vec3(-gFace.z, 0.0, gFace.x)), mC = floor(mA / 37.0), mF = fract(mA / 37.0) * 37.0;
  float mRnd = fract(sin(mC * 91.7 + floor(gFace.x * 3.0)) * 43758.5453);
  float mTop = mF < 6.0 ? 4.5 : 9.0 + 7.0 * floor(mRnd * 3.0) * 0.5;
  mTop = max(mTop, 5.0 + 3.0 * sin(mA * 0.21) + 1.2 * sin(mA * 0.93));            // crowns of the trees between
  // old float glass is never flat: the picture in it is soft and swims a little from pane to pane
  float mSky = smoothstep(-1.5, 1.5, mH.y - mTop + 0.7 * sin(mA * 1.9 + mH.y * 0.7)), mAa = clamp(1.3 - fwidth(mA) * 0.6, 0.0, 1.0);
  float mCrown = smoothstep(1.6, -1.6, mH.y - 5.0 - 2.4 * sin(mA * 0.21) - 1.1 * sin(mA * 0.93));
  float mRows = (0.5 + 0.5 * cos(mH.y * 2.244)) * (0.62 + 0.38 * cos(mA * 1.963));
  vec3 mWall = mix(vec3(0.40, 0.37, 0.32), vec3(0.36, 0.28, 0.21), smoothstep(0.35, 0.75, mRnd)) * (0.86 - 0.22 * mRows * mAa);
  mWall = mix(mWall, vec3(0.085, 0.115, 0.050), mCrown * 0.85);
  vec3 mL = iblIrradiance * RECIPROCAL_PI;
#if NUM_DIR_LIGHTS > 0
  mL += directionalLights[0].color * RECIPROCAL_PI * 0.7 * max(dot(-gFace, normalize(directionalLights[0].direction * mat3(viewMatrix))), 0.0);
#endif
  radiance = mix(mWall * mL, radiance, mSky);
}
#endif`);
}
