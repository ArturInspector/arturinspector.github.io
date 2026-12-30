import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { NOISE_GLSL } from './shaders.js';
import { msUniforms, MS_PARS } from './weather.js';

// Panel houses close by: cells modelled and baked in Blender (scripts/blender/flats/kit.py) in place of the boxes that
// sovietHouses.js puts together. A cell is 3.2 x 2.8 m with its origin in the lower left corner on the face of the wall;
// one picture for all of them; the colour of the house comes with the instance and lies only where the bake left paint.
// The first set is the series 464; the second (walls.py) has b_ brick, i_ series 104 to 106 and s_ the stalinkas, and borrows balconies,
// plinth and door from the first.
export const KIT = { ready: false, walls: false, geo: {}, set: {}, tA: { value: null }, tB: { value: null }, wA: { value: null }, wB: { value: null }, door: { value: new THREE.Vector4() } };      // door: which street door stands open (middle of its cell), angle, podezd.js
export const KIT_W = 3.2;
// balconies shut up as a box: the window in it (x0, x1, y0, y1), where its glass is, how far the box stands out
export const KIT_BOX = { bal_box1: [0.55, 2.65, 0.92, 2.28, 1.31, 1.35], bal_box2: [0.40, 2.95, 0.98, 2.32, 1.06, 1.10], bal_box3: [0.95, 2.20, 1.05, 2.20, 1.18, 1.22] };
export const KIT_ATTR = ['aTint', 'aMisc', 'aAcc', 'aFrm'];

const picture = (url, aniso, srgb) => new THREE.TextureLoader().loadAsync(url).then((t) => {
  t.flipY = false; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
});

async function loadSet(name, k, aniso) {
  const at = `/web-assets/flats/${name}`;
  const [g, a, b] = await Promise.all([new GLTFLoader().loadAsync(`${at}.glb`), picture(`${at}_a.webp`, aniso, true), picture(`${at}_b.webp`, aniso, false)]);
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const q = o.geometry;
    q.setAttribute('aKit', q.attributes.color); q.deleteAttribute('color');
    KIT.geo[o.name] = q; KIT.set[o.name] = k;
  });
  return [a, b];
}

export async function loadPanelKit(aniso = 8) {
  const [p, w] = await Promise.all([loadSet('flats', 0, aniso), loadSet('walls', 1, aniso).catch((e) => console.warn('house cells', e))]);
  [KIT.tA.value, KIT.tB.value] = p;
  if (w) { [KIT.wA.value, KIT.wB.value] = w; KIT.walls = true; }
  KIT.ready = true;
}

const VERT_PARS = /* glsl */ `
attribute vec4 aKit;            // which paint (0 none, 1 wall, 2 balcony or rail, 3 frame or door) / 3, roughness, bare: 1 concrete or plaster, 0.5 brick
attribute vec4 aTint;           // colour of the wall, dirt
attribute vec4 aMisc;           // street door, -, random, height of the ground
attribute vec4 aAcc;
attribute vec4 aFrm;
uniform vec4 uDoor;
varying vec2 vKUv;
varying vec4 vKit;
varying vec4 vTintV;
varying vec4 vMiscV;
varying vec3 vPaint;
varying vec3 vWPos;
varying vec3 vWN;
`;
const VERT = /* glsl */ `
  vec3 transformed = vec3(position), kn = normal;
  if (aMisc.x > 0.5 && distance((instanceMatrix * vec4(1.6, 0.0, 0.0, 1.0)).xz, uDoor.xy) < 0.4) {      // on its hinges
    float c = cos(uDoor.z), s = sin(uDoor.z); mat2 r = mat2(c, -s, s, c); vec2 hinge = vec2(1.08, -0.195);
    transformed.xz = hinge + r * (transformed.xz - hinge); kn.xz = r * kn.xz;
  }
  vKUv = uv; vKit = aKit; vTintV = aTint; vMiscV = aMisc;
  int part = int(aKit.r * 3.0 + 0.5);
  vPaint = part == 1 ? aTint.rgb : part == 2 ? aAcc.rgb : part == 3 ? aFrm.rgb : vec3(1.0);
  vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  {
    mat3 im = mat3(instanceMatrix);
    vWN = normalize(mat3(modelMatrix) * (im * (kn / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])))));
  }
`;
const FRAG = /* glsl */ `
float gUp = 1.0;
${NOISE_GLSL}
${MS_PARS}
uniform sampler2D tKitA;
uniform sampler2D tKitB;
uniform float uSnow;
varying vec2 vKUv;
varying vec4 vKit;
varying vec4 vTintV;
varying vec4 vMiscV;
varying vec3 vPaint;
varying vec3 vWPos;
varying vec3 vWN;

void panelKit(out vec3 alb, out float rough, out vec3 nW) {
  vec3 N = normalize(vWN), b = texture2D(tKitB, vKUv).rgb;
  float part = vKit.r * 3.0, seed = vMiscV.z, paint = b.z;
  bool wall = part > 0.5 && part < 1.5, bare = vKit.b > 0.25, brick = bare && vKit.b < 0.75;
  alb = texture2D(tKitA, vKUv).rgb * mix(vec3(1.0), vPaint, paint) * 0.98;
  rough = part > 0.5 && !wall ? mix(max(vKit.g, 0.8), vKit.g, paint) : vKit.g;
  // the frame of the picture on the surface, from how it changes across the screen; v runs downwards in a glTF
  vec3 q0 = dFdx(vWPos), q1 = dFdy(vWPos);
  vec2 s0 = dFdx(vKUv), s1 = dFdy(vKUv);
  vec3 c1 = cross(q1, N), c0 = cross(N, q0), T = c1 * s0.x + c0 * s1.x, B = c1 * s0.y + c0 * s1.y;
  float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det);
  vec2 m = b.xy * 2.0 - 1.0;
  nW = T * (m.x * k) - B * (m.y * k) + N * sqrt(max(0.0, 1.0 - dot(m, m)));
  if (bare) {
    vec3 U = abs(N.y) < 0.6 ? normalize(cross(vec3(0.0, 1.0, 0.0), N)) : vec3(1.0, 0.0, 0.0), V = abs(N.y) < 0.6 ? vec3(0.0, 1.0, 0.0) : normalize(cross(N, U));
    vec2 fuv = vec2(dot(vWPos, U), dot(vWPos, V));
    vec3 tn = vec3(0.0, 0.0, 1.0);
    if (brick) { vec3 c0 = alb; msBrick(alb, tn, fuv); alb = mix(c0 * 0.92, alb, 0.62); } else msConcrete(alb, tn, fuv, 0.55);
    float nearK = brick ? 0.0 : 1.0 - smoothstep(7.0, 26.0, distance(cameraPosition, vWPos));
    if (nearK > 0.0) {
      vec3 g1 = texture(tMs, vec3(fuv * mat2(0.8, 0.6, -0.6, 0.8) / 0.62, 0.0)).rgb, g2 = texture(tMs, vec3(fuv / 0.19 + 0.37, 0.0)).rgb;
      float gr = (g1.r - 0.5) * 1.1 + (g2.r - 0.5) * 0.8;
      alb *= 1.0 + gr * nearK * 0.7;
      tn.xy += ((g1.gb * 2.0 - 1.0) * 1.1 + (g2.gb * 2.0 - 1.0) * 0.7) * nearK;
      rough = clamp(rough - gr * 0.25 * nearK, 0.3, 1.0);
    }
    nW += (U * tn.x + V * tn.y) * 0.6;
    // the same cell stands on the house a hundred times: what the rain and the years did runs over all of them
    if (wall) {
      alb *= (0.90 + 0.14 * seed) * (0.90 + 0.18 * vnoise(fuv * vec2(0.21, 0.33) + seed * 0.3));
      msAge(alb, fuv, vWPos.y - vMiscV.w, 0.16 + 0.50 * vTintV.a);
    }
  }
  nW = normalize(nW);
  if (N.y > 0.5) { alb = mix(alb, vec3(0.50, 0.54, 0.60), uSnow * 0.95); rough = mix(rough, 0.9, uSnow); }
}
`;

export function makeKitMaterial(shared, bounce, second = false) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.customProgramCacheKey = () => 'sov-kit';
  mat.onBeforeCompile = (sh) => {
    msUniforms(sh.uniforms);
    Object.assign(sh.uniforms, { tKitA: second ? KIT.wA : KIT.tA, tKitB: second ? KIT.wB : KIT.tB, uDoor: KIT.door, uSnow: shared.uSnow });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', 'vec3 kAlb, kN; float kRough;\npanelKit(kAlb, kRough, kN);\ndiffuseColor.rgb = kAlb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(kN, 0.0)).xyz);')
      .replace('#include <lights_fragment_maps>', bounce);
  };
  return mat;
}
