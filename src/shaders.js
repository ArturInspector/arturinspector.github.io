import { CAR_GLSL, coat } from './carShade.js';
import { screenAtlas } from './screens.js';
import { FARWALL_GLSL } from './farWall.js';
import { ERK_GLSL, ERK_PAVE_GLSL, ERK_ON } from './erkindik.js';
import { SQUARE_GLSL, PAVE_GLSL } from './square.js';
import { LIFT_FN, lifted } from './terrain.js';
import * as THREE from 'three';
import { cityOn } from './cityLight.js';
import { FX_CFG } from './config.js';
import { ICE_GLSL } from './drive.js';
import { msUniforms, MS_PARS } from './weather.js';
import { LAWN_GLSL, lawnUniforms, preciseNoise, WINTER_GLSL, winterUniforms } from './lawn.js';

// Shared noise helpers (ported directly from godot/shaders/chuy/noise.gdshaderinc)
// crystals of fresh snow: a few pixels wide at any distance, they flash and go out as you move; the shade puts them out by itself
const SPARK_GLSL = /* glsl */ `
// slope of a value noise in one go
float drH(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 driftD(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f); float a = drH(i), b = drH(i + vec2(1.0, 0.0)), c = drH(i + vec2(0.0, 1.0)), d = drH(i + 1.0);
  return 6.0 * f * (1.0 - f) * (vec2(b - a, c - a) + (a - b - c + d) * u.yx);
}
float snowSpark(vec3 w) {
  vec3 v = cameraPosition - w; float d = length(v); if (d > 70.0) return 0.0;
  float s = exp2(floor(log2(250.0 / max(d, 2.0)))); vec2 q = w.xz * s, c = floor(q); vec3 a = fract(vec3(c.xyx) * 0.1031); a += dot(a, a.yzx + 33.33); float h = fract((a.x + a.y) * a.z);
  return step(0.90, h) * smoothstep(0.88, 1.0, fract(h * 61.0 + dot(v / d, vec3(5.3, 3.7, 4.9)) * 2.0)) * smoothstep(0.5, 0.15, length(fract(q) - 0.5)) * (1.0 - smoothstep(30.0, 70.0, d));
}`;
export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 h22(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.xx + a.yz) * a.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
    mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  int n = 5 + int(isnan(p.x));   // always 5: a count the driver does not know keeps the loop a loop, unrolled it took twice as long to build
  for (int i = 0; i < n; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}
float fbm3(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  int n = 3 + int(isnan(p.x));   // always 3: a count the driver does not know keeps the loop a loop, unrolled it took twice as long to build
  for (int i = 0; i < n; i++) {
    s += a * vnoise(p);
    p = p * 2.07 + vec2(3.1, 1.3);
    a *= 0.5;
  }
  return s;
}
// a fallen leaf in one cell out of a grid: x = how much of it is here, y = its own random number. Pointed oval, a rib, a stalk. px = size of a pixel in cells
vec2 fallenLeaf(vec2 p, float amount, float px) {
  vec2 r = vec2(0.0);
  for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) {
    vec2 c = floor(p - 0.5) + vec2(float(i), float(j)), h = h22(c + 17.3);
    float y = fract(h.x * 57.31 + h.y * 23.7); if (y < 1.0 - amount) continue;
    vec2 d = p - c - 0.5 - (h - 0.5) * 0.7; float a = h.x * 6.283, k = 0.72 + 0.5 * h.y;
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d / k; d.y += d.x * d.x * 0.5;
    float t = clamp(d.x / 0.40 * 0.5 + 0.5, 0.0, 1.0), w = 0.19 * sin(3.1416 * pow(t, 0.75)) * (1.0 + 0.12 * sin(d.x * 60.0));
    float body = smoothstep(px, -px, abs(d.y) - w) * step(0.001, t) * step(t, 0.999), stalk = smoothstep(px, -px, abs(d.y) - 0.012) * step(0.38, d.x) * step(d.x, 0.55);
    float v = max(body, stalk); if (v > r.x) r = vec2(v * (0.72 + 0.28 * smoothstep(0.0, 0.035, abs(d.y))), y);
  }
  return r;
}
vec4 voronoi(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = h22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  float border = 8.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = h22(n + g);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.00001) {
        border = min(border, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return vec4(sqrt(md), border, n + mg);
}
vec2 voronoiFast(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  vec2 mg = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = h22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) { md = d; mg = n + g; }
    }
  }
  return vec2(sqrt(md), h21(mg));
}
`;

export function createShaderUniforms() {
  return {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uWetness: { value: 0.15 },
    uAutumn: { value: 0.12 },
    uSnow: { value: 0.0 },
    uThaw: { value: 0.0 },   // winter without snowfall: roads driven wet, paths trodden
    uSmog: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(-0.62, 0.59, 0.52) },
  };
}

// Real Bishkek winter height-inversion smog (dense warm-ashy brown-grey blanket hugging the basin up to ~80-120m!)
export const HEIGHT_SMOG_GLSL = /* glsl */ `
vec3 applyHeightSmog(vec3 col, vec3 wpos, float uSmog, float uNight, vec3 uSunDir) {
  if (uSmog <= 0.001) return col;
  vec3 dvec = wpos - cameraPosition;
  float dist = length(dvec);
  vec3 dir = dvec / max(dist, 0.001);
  float avgH = max(0.0, 0.5 * (cameraPosition.y + wpos.y));
  // Flatter shelf up to ~70m then steeper decay so aerial shots keep foreground buildings legible
  float cap = exp(-pow(avgH / 76.0, 1.35));
  float f = 1.0 - exp(-dist * uSmog * 0.0080 * cap);
  vec3 smogDay = vec3(0.41, 0.38, 0.34);
  vec3 smogNight = vec3(0.14, 0.10, 0.07);
  vec3 smogBase = mix(smogDay, smogNight, uNight);
  float mie = pow(max(dot(dir, normalize(uSunDir)), 0.0), 4.0);
  vec3 smogCol = smogBase + mix(vec3(0.24, 0.19, 0.13), vec3(0.08, 0.04, 0.01), uNight) * mie;
  // Slightly deeper haze band near the very bottom of the valley
  float lowTint = smoothstep(35.0, 0.0, avgH) * 0.12 * uSmog;
  smogCol = mix(smogCol, smogCol * vec3(0.88, 0.85, 0.80), lowTint);
  return mix(col, smogCol, clamp(f, 0.0, 0.96));
}
`;

// Helper: convert tangent-space normal RGB (0..1) on a horizontal Y-up surface to view space.
const HORIZ_NORMAL_FN = /* glsl */ `
vec3 horizNormalToView(vec3 nrgb) {
  vec3 nt = normalize(nrgb * 2.0 - 1.0);
  vec3 nw = normalize(vec3(nt.x, nt.z, -nt.y));
  return normalize((viewMatrix * vec4(nw, 0.0)).xyz);
}
`;

// Ground and asphalt read so many pictures that a wet or thawed one, which needs the full gloss, came to seventeen: the table of the
// mirror light (three.js, dfgLUT) is worked out by formula there (Karis, 2014)
function formulaDfg(frag) {
  const C = THREE.ShaderChunk, fit = (t) => t.replace(/texture2D\( dfgLUT, vec2\( ([\w.]+), (\w+) \) \)\.rg/g, 'dfgFit( $1, $2 )');
  return frag.replace('#include <lights_physical_pars_fragment>', () => `vec2 dfgFit( float r, float v ) { vec4 q = r * vec4( -1.0, -0.0275, -0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, -0.04 ); float a = min( q.x * q.x, exp2( -9.28 * v ) ) * q.x + q.y; return vec2( -1.04, 1.04 ) * a + q.zw; }\n${fit(C.lights_physical_pars_fragment)}`)
    .replace('#include <lights_fragment_begin>', () => fit(C.lights_fragment_begin));
}

// The same surface without the full gloss and mirror light (9 % of the Chuy frame for ground and asphalt). What shows of
// them on dry ground is the pale sky at a grazing angle: `sheen` stands in for it. builder.matteGround() puts the full material back for rain
export function matte(m, sheen) {
  const l = new THREE.MeshLambertMaterial({ color: m.color, side: m.side });
  l.defines = { ...(m.defines || {}) };
  delete l.defines.STANDARD;
  l.onBeforeCompile = (shader, renderer) => {
    m.onBeforeCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
#ifdef USE_FOG
  outgoingLight += mix(vec3(dot(fogColor, vec3(0.333))), fogColor, 0.35) * ${sheen.toFixed(2)} * (0.35 + 0.65 * smoothstep(0.02, 0.12, diffuseColor.g)) * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
#endif
#include <opaque_fragment>`);
  };
  const key = m.customProgramCacheKey();
  l.customProgramCacheKey = () => key + `-matte${sheen}`;
  return l;
}

// 1. Ground (sidewalks, lawns, courtyards, Ala-Too granite, puddles)
export function createGroundMaterial(tex, blockRect, shared, contextMode = false) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  const real = Boolean(tex.real), cut = real || (contextMode && FX_CFG.yard);   // reference-yard look / aryk cut-out
  const grassPbr = tex.grassPbr || null;
  if (grassPbr) mat.defines = { ...(mat.defines || {}), USE_PBR_GRASS: '' };
  mat.customProgramCacheKey = () => (contextMode ? 'chuy-ground-ctx' : 'chuy-ground-sq') + (grassPbr ? '-pbr' : '') + (real ? '-real' : cut ? '-cut' : '') + (contextMode && tex.ring ? '-ring' : '');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWetness = shared.uWetness;
    shader.uniforms.uAutumn = shared.uAutumn;
    shader.uniforms.uSnow = shared.uSnow;
    shader.uniforms.uSmog = shared.uSmog;
    shader.uniforms.uNight = shared.uNight;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.splat_tex = { value: tex.splat };
    shader.uniforms.aux_tex = { value: tex.aux };
    if (contextMode && tex.ring) { shader.uniforms.ring_tex = { value: tex.ring.splat }; shader.uniforms.ring_rect = { value: new THREE.Vector4(...tex.ring.rect) }; }
    shader.uniforms.uThaw = shared.uThaw;
    shader.uniforms.pave_albedo = { value: tex.paveAlbedo };
    shader.uniforms.pave_normal = { value: tex.paveNormal };
    shader.uniforms.pave_arm = { value: tex.paveArm };
    shader.uniforms.plaza_albedo = { value: tex.plazaAlbedo || tex.paveAlbedo };
    shader.uniforms.plaza_normal = { value: tex.plazaNormal || tex.paveNormal };
    shader.uniforms.asph_albedo = { value: tex.asphOldAlbedo };
    shader.uniforms.dirt_albedo = { value: tex.dirtAlbedo };
    shader.uniforms.grav_tint = { value: tex.gravelTint };   // the gravel itself lies in the alpha of the leaves (builder.js)
    shader.uniforms.leaves_albedo = { value: tex.leavesAlbedo };
    shader.uniforms.block_rect = { value: new THREE.Vector4(...blockRect) };
    shader.uniforms.pave_scale = { value: 2.4 };
    shader.uniforms.context_mode = { value: contextMode ? 1.0 : 0.0 }; shader.uniforms.uLushLawn = { value: tex.lush ? 1 : 0 };
    if (cut) { lawnUniforms(shader.uniforms); winterUniforms(shader.uniforms); }
    if (grassPbr) {
      shader.uniforms.grass_albedo = { value: grassPbr.albedo };
      shader.uniforms.grass_mean = { value: grassPbr.mean };
      shader.uniforms.grass_size = { value: grassPbr.size };
    }

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvec4 _gwp = modelMatrix * vec4(transformed, 1.0);\nvWPos = _gwp.xyz;',
      );

    shader.fragmentShader = formulaDfg(shader.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
${(real ? preciseNoise(NOISE_GLSL) : NOISE_GLSL) + SPARK_GLSL}
${cut ? LAWN_GLSL + WINTER_GLSL : ''}
${HORIZ_NORMAL_FN}
${contextMode ? '' : SQUARE_GLSL + PAVE_GLSL + ERK_GLSL + ERK_PAVE_GLSL}
${HEIGHT_SMOG_GLSL}
uniform float uTime;
uniform float uWetness;
uniform float uAutumn;
uniform float uSnow;
uniform float uSmog;
uniform float uNight;
uniform vec3 uSunDir;
${contextMode && tex.ring ? 'uniform sampler2D ring_tex; uniform vec4 ring_rect;' : ''}
uniform sampler2D splat_tex;
uniform sampler2D aux_tex;
uniform float uThaw;
uniform sampler2D pave_albedo;
uniform sampler2D pave_normal;
uniform sampler2D pave_arm;
uniform sampler2D plaza_albedo;
uniform sampler2D plaza_normal;
uniform sampler2D asph_albedo;
uniform sampler2D dirt_albedo;
uniform vec3 grav_tint;
uniform sampler2D leaves_albedo;
uniform vec4 block_rect;
uniform float pave_scale;
uniform float context_mode; uniform float uLushLawn;
varying vec3 vWPos;
#ifdef USE_PBR_GRASS
uniform sampler2D grass_albedo;
uniform vec3 grass_mean;
uniform float grass_size;
#endif

vec3 dirt_color(vec2 p, out float rough) {
  float n = fbm3(p * 0.35);
  float m = fbm3(p * 3.1);
  vec3 dry = vec3(0.38, 0.34, 0.28);
  vec3 damp = vec3(0.27, 0.23, 0.19);
  vec3 c = mix(dry, damp, smoothstep(0.35, 0.75, n));
  c *= 0.86 + 0.28 * m;
  vec2 peb = voronoiFast(p * 9.0);
  float pebble = smoothstep(0.26, 0.14, peb.x) * step(0.82, peb.y);
  c = mix(c, vec3(0.46, 0.44, 0.41) * (0.7 + 0.5 * fract(peb.y * 7.3)), pebble * 0.55);
  c *= 1.0 - 0.18 * smoothstep(0.55, 0.8, fbm3(p * vec2(0.08, 0.6)));
  vec3 tx = texture2D(dirt_albedo, p / 3.0).rgb * 0.6 + texture2D(dirt_albedo, p / 7.7 + 0.3).rgb * 0.4;
  c = mix(c, tx * 0.85, 0.7);
  rough = 0.93 - pebble * 0.1;
  return c;
}

vec3 grass_color(vec2 p) {
  float n = fbm3(p * 0.21);
  float m = fbm3(p * 1.7);
  float blades = vnoise(p * 38.0) * 0.6 + vnoise(p * 71.0) * 0.4;
  // Grounded sun-baked Central Asian olive-green lawn (zero pastel mint!)
  vec3 lush = vec3(0.060, 0.108, 0.026);
  vec3 summer = vec3(0.102, 0.142, 0.042);
  vec3 dry = vec3(0.215, 0.190, 0.095);
  vec3 c = mix(lush, summer, smoothstep(0.3, 0.7, m));
  c = mix(c, dry, smoothstep(0.42, 0.85, n) * 0.55);
  c = mix(c, vec3(0.24, 0.20, 0.14), smoothstep(0.62, 0.8, fbm3(p * 0.6 + 3.0)) * 0.65);
#ifdef USE_PBR_GRASS
  // ambientCG Grass004 photo detail around 1.0 on top of the procedural olive palette (two rotated scales against tiling)
  vec2 _gq = vec2(p.x, -p.y) / grass_size;
  vec3 _g1 = texture2D(grass_albedo, _gq).rgb;
  vec3 _g2 = texture2D(grass_albedo, mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8)) * _gq * 0.43 + 0.31).rgb;
  vec3 _gd = clamp(mix(_g1, _g2, smoothstep(0.3, 0.7, vnoise(p * 0.35))) / grass_mean, 0.0, 2.6);
  float _gl = pow(dot(_gd, vec3(0.30, 0.59, 0.11)), 1.25);
  return c * _gl * (0.92 + 0.16 * blades);
#else
  return c * (0.74 + 0.48 * blades);
#endif
}
`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 _p = vWPos.xz;
${cut ? 'if (arykCut(_p) > 0.0 || winterCut(_p)) discard;' : ''}
${contextMode ? '' : 'if (inApron(_p)) discard;'}
vec2 _buv = (_p - block_rect.xy) / block_rect.zw;
${contextMode && tex.ring ? `_buv = (_p - ring_rect.xy) / ring_rect.zw; bool _inside = _buv.x > 0.0 && _buv.y > 0.0 && _buv.x < 1.0 && _buv.y < 1.0;   // one map: src/ringGround.js
vec4 _sp4 = _inside ? texture2D(ring_tex, _buv) : vec4(0.0, 0.45, 0.15, 0.0);` : contextMode ? `bool _inside = false;   // no maps out there: two samplers less, 16 is the limit
vec4 _sp4 = vec4(0.0, 0.45, 0.15, 0.0);` : `bool _inside = _buv.x > 0.0 && _buv.y > 0.0 && _buv.x < 1.0 && _buv.y < 1.0;
vec4 _sp4 = _inside ? texture2D(splat_tex, _buv) : vec4(0.0, 0.45, 0.15, 0.0);`}
vec3 _sp = _sp4.rgb;
${real ? '_sp.b = max(_sp.b, lotAt(_p) * 0.95);' : ''}
float _w_gran = ${real ? '0.0' : 'smoothstep(0.4, 0.6, _sp4.a)'};   // uptown keeps the lane distance there (scripts/lane_mask.py)
vec4 _ax = ${contextMode ? '' : '_inside ? texture2D(aux_tex, _buv) : '}vec4(1.0, 1.0, 0.3, 1.0);
float _d_road = _ax.r * 8.0;
float _d_wall = _ax.g * 6.0;
float _leaf_cover = _ax.b;

float _n1 = fbm3(_p * 0.6);
float _n2 = vnoise(_p * 2.3);
float _w_pave = smoothstep(0.42, 0.58, _sp.r + (_n2 - 0.5) * 0.18);
float _w_grass = smoothstep(0.30, 0.62, _sp.g + (_n1 - 0.5) * 0.55);
float _bald = smoothstep(0.50, 0.66, fbm3(_p * 0.09 + 7.0)) + smoothstep(0.55, 0.0, _d_road) * 0.5;
_w_grass *= 1.0 - clamp(_bald, 0.0, 1.0) * ${contextMode && tex.ring ? '(_inside ? 0.25 : 0.85)' : '0.85'};
${real ? `vec4 _ls = lawnState(_p, _d_wall);
if (uLushLawn > 0.5) _ls = vec4(max(_ls.x, 0.6), _ls.y * 0.4, _ls.z * 0.2, _ls.w);   // watered and mown
_w_grass = smoothstep(0.30, 0.62, _sp.g + (_n1 - 0.5) * 0.55) * (1.0 - _ls.y * 0.92);` : ''}
float _w_asph = smoothstep(0.35, 0.6, _sp.b + (_n2 - 0.5) * 0.2);
// Neither paving nor lawn on the map: in a town that is not bare earth but old asphalt or concrete slabs, laid piece by piece
float _town = 0.0, _slab = 0.0;
if (_inside && _w_pave < 1.0) {
  _town = smoothstep(0.30, 0.12, _sp.g + (_n2 - 0.5) * 0.10) * (1.0 - _w_pave);
  if (_town > 0.0) {
    vec2 _lot = floor((_p + vec2(7.0 * sin(floor(_p.y / 31.0) * 2.7), 0.0)) / vec2(23.0, 31.0));
    _slab = step(0.42, h21(_lot + 5.0)) * step(0.35, _d_road);
    _w_asph = max(_w_asph, _town);
  }
}

vec2 _puv = vec2(_p.x, -_p.y) / 2.2;
// bricks stand above their joints: the picture slides with the eye, the higher edge shades the joint behind it
float _brk = 1.0 - smoothstep(9.0, 20.0, distance(vWPos, cameraPosition)), _bsh = 0.0;
if (_brk > 0.0) {
  vec3 _ev = normalize(cameraPosition - vWPos); vec2 _es = vec2(_ev.x, -_ev.z) / max(_ev.y, 0.22) * (0.016 / 2.2) * _brk;
  float _h1 = texture2D(pave_arm, _puv).r; _puv -= _es * (1.0 - _h1);
  float _h2 = texture2D(pave_arm, _puv).r, _h3 = texture2D(pave_arm, _puv + vec2(uSunDir.x, -uSunDir.z) / max(uSunDir.y, 0.25) * (0.012 / 2.2)).r;
  _bsh = clamp((_h3 - _h2) * 2.2, 0.0, 1.0) * _brk * (1.0 - uNight);
}
vec3 _pave = texture2D(pave_albedo, _puv).rgb;
vec3 _parm = texture2D(pave_arm, _puv).rgb;
vec3 _pnrm = texture2D(pave_normal, _puv).rgb;
vec2 _tile = floor(_p / 0.5);
float _th = h21(_tile);
// Authentic warm red-brown/tan Bishkek interlocking street brick (брусчатка)
_pave = mix(vec3(dot(_pave, vec3(0.3, 0.55, 0.15))), _pave, 0.68) * vec3(0.86, 0.84, 0.80);
_pave *= 0.88 + 0.22 * h21(_tile + 11.0);
_pave *= (1.0 - 0.45 * _bsh) * mix(1.0, 0.55 + 0.45 * _parm.r, 0.8);
float _missing = 0.0;   // as on the asphalt: noise only where it shows
if (_w_pave > 0.0) {
  _pave = mix(_pave, _pave * vec3(0.92, 0.89, 0.83), smoothstep(0.4, 0.8, fbm(_p * 0.25)));
  if (_th <= 0.055) _missing = step(_th, 0.015 + 0.04 * smoothstep(0.6, 0.85, fbm(_p * 0.15 + 3.0)));
}

vec2 _sluv = vec2(_p.x, -_p.y) / 3.4;
vec3 _slTx = texture2D(plaza_albedo, _sluv).rgb;
vec3 _slNrm = texture2D(plaza_normal, _sluv).rgb;
vec2 _sl = _p / 1.7;
vec2 _sid = floor(_sl);
float _sh = h21(_sid + 41.0);
// Real AmbientCG concrete plaza slabs (Ala-Too & TSUM) with weathered variation
vec3 _gran = mix(_slTx * 0.72, vec3(0.28, 0.27, 0.25), 0.18) * (0.90 + 0.18 * _sh);
if (_w_gran > 0.0) _gran = mix(_gran, _gran * 0.84, smoothstep(0.45, 0.85, fbm(_p * 0.12 + 2.0)));
_pave = mix(_pave, _gran, _w_gran);
_parm = mix(_parm, vec3(0.95, 0.62 + 0.12 * _sh, 0.0), _w_gran);
_pnrm = mix(_pnrm, _slNrm, _w_gran);
_missing *= 1.0 - _w_gran;
float _sq = 0.0;
${contextMode ? '' : `_sq = squareKind(_p);
if (_sq < 0.5) _sq = erkKind(_p);
if (_sq > 1.5 && _sq < 2.5 && _w_gran < 0.5) _sq = 0.0;
if (squareLawn(_p)) { _sq = 0.0; _w_pave = 0.0; _w_asph = 0.0; _w_grass = 1.0; }
if (_sq > 0.5) {
  vec2 _sqn;
  if (_sq > 3.5) { _pave = erkPave(_p); _sqn = vec2(0.0); _w_pave = 1.0; _w_gran = 1.0; }
  else if (_sq > 1.5) { _pave = slabPave(_p, _sqn); if (_sq > 2.5) { _w_pave = 1.0; _w_gran = 1.0; if (_sq < 3.1) _pave *= 0.9; } }
  else { _pave = cloverPave(_p, _sqn); _w_pave = 1.0; _w_gran = 1.0; }
  _parm = vec3(0.95, _sq > 1.5 && _sq < 3.5 ? 0.66 : 0.86, 0.0);
  _pnrm = vec3(0.5 + _sqn, 1.0);
  _missing = 0.0;
}`}

vec2 _auv = vec2(_p.x, -_p.y) / 4.5;
vec3 _asph = mix(texture2D(asph_albedo, _auv).rgb, vec3(0.30), 0.35) * vec3(0.62, 0.62, 0.65);
float _grv = texture2D(leaves_albedo, _p / 2.0).a; vec3 _grav = grav_tint * _grv * _grv * 0.75;
float _asph_hole = 0.0;
if (_w_asph > 0.0) {
  _asph = mix(_asph, _grav, smoothstep(0.45, 0.7, fbm(_p * 0.14 + 8.0)));
  float _cracks = smoothstep(0.4, 0.7, fbm(_p * 0.3)); if (_cracks > 0.0) _cracks *= smoothstep(0.012 + 0.012 * _n2, 0.002, voronoi(_p * 0.45 + (vec2(vnoise(_p * 2.1), vnoise(_p * 2.1 + 17.0)) - 0.5) * 0.45 + (vec2(vnoise(_p * 9.0), vnoise(_p * 9.0 + 5.0)) - 0.5) * 0.07).y);
  _asph = mix(_asph, _asph * 0.45, _cracks);
  _asph = mix(_asph, _asph * vec3(1.15, 1.1, 1.0), smoothstep(0.55, 0.8, fbm(_p * 0.18)));
  _asph_hole = smoothstep(0.66, 0.74, fbm(_p * 0.22 + 21.0)) * (1.0 - 0.75 * _town);
${real ? '  _asph = mix(vec3(dot(_asph, vec3(0.3, 0.59, 0.11))), _asph, 0.2) * vec3(1.42, 1.44, 1.50);      // bleached grey: as brown as the pictures are, it looked like the loess round it\n' : ''}
  if (_slab > 0.0) {
    // slabs of half a metre by a metre in a running bond, some sunk, some cracked, dust and weeds in the joints
    vec2 _bq = _p / vec2(1.0, 0.5); _bq.x += 0.5 * mod(floor(_bq.y), 2.0);
    vec2 _bi = floor(_bq), _bf = fract(_bq); float _bh = h21(_bi + 3.0);
    vec2 _bd = min(_bf, 1.0 - _bf) * vec2(1.0, 0.5); float _bj = smoothstep(0.016, 0.004, min(_bd.x, _bd.y));
    vec3 _bc = mix(_slTx, vec3(dot(_slTx, vec3(0.333))), 0.4) * vec3(0.66, 0.64, 0.60) * (0.80 + 0.30 * _bh);
    _bc *= 1.0 - 0.28 * smoothstep(0.5, 0.8, fbm(_p * 0.35 + 4.0)) - 0.18 * smoothstep(0.55, 0.75, vnoise(_p * 5.3)) * step(0.7, _bh);
    _bc = mix(_bc, vec3(0.15, 0.135, 0.105) * (0.8 + 0.5 * vnoise(_p * 9.0)), _bj * 0.85);
    _asph = mix(_asph, _bc, _slab); _asph_hole *= step(0.86, _bh);
  }
}

float _r_dirt;
vec3 _dirt = dirt_color(_p, _r_dirt)${real ? '' : ' * vec3(0.78, 0.79, 0.80)'};
${real ? `// loess of the yards (lawn.js): cracks where it is trodden, small stones, dents (slope for the light)
float _eye = distance(_p, cameraPosition.xz), _soil_w = 1.0 - max(_w_pave, max(_w_grass * 0.8, _w_asph));
vec2 _slope = vec2(0.0);
if (_soil_w > 0.05) {
  float _bare = bareAt(_p, _sp.g, _ls.y), _near = smoothstep(26.0, 9.0, _eye);
  _dirt = loess(_p, _bare) * clamp(dot(_dirt, vec3(3.6)) / 1.0, 0.72, 1.35);
  if (_near > 0.0) {
    vec2 _q = _p * 2.1;
    float _h0 = vnoise(_q) + 0.45 * vnoise(_q * 3.7), _l0 = texture2D(dirt_albedo, _p / 3.0).g;
    _slope = vec2(_h0 - vnoise(_q + vec2(0.19, 0.0)) - 0.45 * vnoise((_q + vec2(0.19, 0.0)) * 3.7), _h0 - vnoise(_q + vec2(0.0, 0.19)) - 0.45 * vnoise((_q + vec2(0.0, 0.19)) * 3.7)) * 0.42;
    _slope += vec2(_l0 - texture2D(dirt_albedo, (_p + vec2(0.012, 0.0)) / 3.0).g, _l0 - texture2D(dirt_albedo, (_p + vec2(0.0, 0.012)) / 3.0).g) * 1.5;
    float _dry = smoothstep(0.46, 0.60, fbm3(_p * 0.24 + 51.0)) * _bare;
    if (_dry > 0.02) _dirt *= 1.0 - 0.42 * smoothstep(0.040, 0.010, voronoi(_p * 4.6 + (vnoise(_p * 5.0) - 0.5) * 0.7).y) * _dry * _near;
    vec2 _st = voronoiFast(_p * 6.5 + 7.0); float _sr = 0.07 + 0.09 * fract(_st.y * 17.0), _sx = _st.x + (vnoise(_p * 47.0) - 0.5) * 0.09;
    float _stone = smoothstep(_sr, _sr * 0.70, _sx) * step(0.84, _st.y) * _near;
    _dirt = mix(_dirt, mix(vec3(0.17, 0.158, 0.14), vec3(0.29, 0.268, 0.232), fract(_st.y * 29.0)) * (0.75 + 0.5 * vnoise(_p * 60.0)), _stone * 0.85);
    _slope *= _near * _soil_w;
  }
}` : ''}
${real ? `// soil and thatch between the blades near the camera, the lawn's own mean colour where blades are not drawn
float _far = smoothstep(9.0, 23.0, distance(_p, cameraPosition.xz));
vec3 _gt = texture2D(leaves_albedo, _p / 1.3).rgb;
vec3 _grass = mix(mix(_dirt * 0.42, lawnTint(_p, _ls) * 0.75, 0.55 + 0.25 * vnoise(_p * 17.0)), lawnTint(_p, _ls) * (0.86 + 0.28 * vnoise(_p * 7.0)), _far);
_grass = mix(_grass, _gt * vec3(0.55, 0.50, 0.42), 0.22 * _ls.z * (1.0 - _far));` : `vec3 _grass = grass_color(_p);
${FX_CFG.yard && !contextMode ? '_grass *= mix(mix(0.50, 0.85, vnoise(_p * 9.0)), 1.0, smoothstep(6.0, 20.0, distance(_p, cameraPosition.xz)));   // the blades of realYard.js stand here' : ''}`}
vec3 _col = _dirt;
float _rough = _r_dirt;
vec3 _nrm = vec3(${real ? '0.5 + _slope.x, 0.5 - _slope.y' : '0.5, 0.5'}, 1.0);

_col = mix(_col, _asph, _w_asph * (1.0 - _asph_hole));
_rough = mix(_rough, 0.82, _w_asph * (1.0 - _asph_hole));
_col = mix(_col, _grass, _w_grass * (1.0 - _w_pave));
_rough = mix(_rough, 0.95, _w_grass * (1.0 - _w_pave));
float _joint = clamp(1.0 - _parm.r, 0.0, 1.0);   // at its edge the paving is lost brick by brick: earth fills the joints first
float _pave_w = (_w_gran > 0.5 || _sq > 0.5 ? _w_pave : smoothstep(0.0, 0.22, _w_pave * 1.25 - _joint * 0.8 - 0.30 * h21(floor(_puv * vec2(9.0, 20.0))) * step(_w_pave, 0.98))) * (1.0 - _missing);
_col = mix(_col, _pave, _pave_w);
_rough = mix(_rough, _parm.g * 0.95, _pave_w);
_nrm = mix(_nrm, _pnrm, _pave_w);
if (_pave_w > 0.0) _col = mix(_col, _dirt * 0.8, _pave_w * smoothstep(0.65, 0.95, fbm(_p * 0.5 + 5.0)) * 0.45 * (1.0 - _w_gran * 0.8));

if (_inside) {
  float _kerb = smoothstep(0.22, 0.16, _d_road);   // under the stones of kerb.js
  vec3 _kc = vec3(0.38, 0.37, 0.35) * (_kerb > 0.0 ? 0.85 + 0.25 * fbm3(_p * 4.0) : 1.0);
  _col = mix(_col, _kc, _kerb);
  _rough = mix(_rough, 0.88, _kerb);
  ${contextMode ? '' : 'if (_sq > 0.5 && pinkKerb(_p)) { vec2 _kq = _p / 1.3; float _kj = abs(fract(_kq.x) - 0.5); _kc = pinkGranite(_p, floor(_kq.x)) * (1.0 - 0.6 * step(0.488, _kj)); _col = mix(_col, _kc, _kerb); }'}
  float _grit = smoothstep(1.2, 0.35, _d_road) * (1.0 - _kerb) * (1.0 - step(0.5, _sq));
  _col = mix(_col, _dirt * 0.9, _grit * 0.55 * (0.5 + _n2));
  float _wall = smoothstep(1.4, 0.0, _d_wall);
  _col *= 1.0 - _wall * 0.35;
  _col = mix(_col, vec3(0.20, 0.18, 0.15), _wall * 0.25 * _n2);
}

float _lf_amt = clamp(_leaf_cover * (0.08 + uAutumn * 0.22) + smoothstep(1.0, 0.4, _d_road) * 0.04 * uAutumn, 0.0, 0.6);
vec2 _lv = fallenLeaf(_p * 11.0, _lf_amt * 0.65, fwidth(_p.x) * 11.0 + 0.012);
float _leaf = _lv.x;
vec3 _leaf_col = mix(vec3(0.28, 0.16, 0.05), vec3(0.36, 0.28, 0.09), fract(_lv.y * 11.3));
_leaf_col = mix(_leaf_col, vec3(0.18, 0.10, 0.05), step(0.7, fract(_lv.y * 5.7)));
_col = mix(_col, _leaf_col, _leaf * 0.72);
vec3 _litter = texture2D(leaves_albedo, _p / 2.2).rgb;
_col = mix(_col, _litter * 0.9, smoothstep(0.35, 0.9, _lf_amt) * 0.3 * (1.0 - _pave_w * 0.8));
_rough = mix(_rough, 0.8, _leaf);

float _low = fbm3(_p * 0.075 + 13.0) + (1.0 - _w_grass) * 0.08;
float _puddle = smoothstep(0.70, 0.73, _low + uWetness * 0.12) * uWetness * (1.0 - _w_grass * 0.8) * (1.0 - uSnow);
float _damp = smoothstep(0.62, 0.70, _low + uWetness * 0.12) * uWetness * (1.0 - uSnow);
_col *= 1.0 - _damp * 0.35;
_rough = mix(_rough, _rough * 0.7, _damp);
_col = mix(_col, _col * vec3(0.38, 0.38, 0.40), _puddle);
_rough = mix(_rough, 0.03, _puddle);
if (_puddle > 0.0) _nrm = mix(_nrm, vec3(0.5 + (vnoise(_p * 6.0 + uTime * 0.3) - 0.5) * 0.04, 0.5, 1.0), _puddle);
if (uSnow > 0.01) {
  float _sn = smoothstep(0.22, 0.78, fbm3(_p * 0.16 + 3.0) * 0.65 + (1.0 - _pave_w) * 0.25 + uSnow * 0.62) * uSnow;
  vec3 _soil = vec3(0.0); float _gone = 0.0;
  if (uThaw > 0.5) {
    // trodden paving is dark and wet with crusts of old snow, lawns show earth here and there, the kerb side is dirty
    float _t0 = fbm3(_p * 0.42 + 21.0), _t1 = fbm3(_p * 2.1 + 3.0), _t2 = fbm3(_p * 7.3);
    float _walk = _w_pave * 0.92 * smoothstep(0.54, 0.40, _t0 * 0.55 + _t1 * 0.33 + _t2 * 0.12 + 0.16 * smoothstep(1.4, 0.2, min(_d_road, _d_wall)));
    float _bare = (1.0 - _w_pave) * smoothstep(0.68, 0.76, _t0 * 0.5 + _t1 * 0.35 + _t2 * 0.15 + 0.10 * smoothstep(1.6, 0.2, _d_wall)) * 0.7;
    _gone = max(_walk, _bare);
    _soil = mix(vec3(1.0), vec3(0.56, 0.50, 0.44), clamp(smoothstep(1.5, 0.1, _d_road) * 0.50 * smoothstep(0.40, 0.66, _t1 + 0.2 * _t2) + _w_pave * 0.16 * smoothstep(0.4, 0.7, _t2), 0.0, 0.7));
    _col *= mix(1.0, 0.50, _gone); _sn *= 1.0 - _gone;
  } else _soil = vec3(1.0);
  vec3 _snowCol = vec3(0.87, 0.89, 0.93) * (0.95 + 0.09 * fbm3(_p * 0.45)) * _soil + vec3(snowSpark(vWPos) * 5.0 * (1.0 - uNight));
  _col = mix(_col, _snowCol, _sn);
  _rough = mix(_rough, 0.92, _sn);
  _nrm = mix(_nrm, vec3(0.5, 0.5, 1.0), _sn * 0.8);
  // soft drifts: the low sun draws every hump
  float _dk = _sn * (1.0 - smoothstep(30.0, 90.0, distance(vWPos, cameraPosition)));
  if (_dk > 0.01) { vec2 _dg = driftD(_p * 0.9) + 1.215 * driftD(_p * 2.43); _nrm.xy += vec2(-_dg.x, _dg.y) * 0.051 * _dk; }
}
diffuseColor.rgb = _col;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(_rough, 0.02, 1.0);')
      .replace('#include <normal_fragment_maps>', '_nrm.xy = 0.5 + (_nrm.xy - 0.5) * mix(1.0, 1.35, _pave_w * (1.0 - _puddle));\nnormal = horizNormalToView(_nrm);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular *= mix(0.30, 1.0, max(max(_puddle, _damp), uSnow));')
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = applyHeightSmog(gl_FragColor.rgb, vWPos, uSmog, uNight, uSunDir);\ngl_FragColor.a = 1.0 - smoothstep(0.35, 0.6, uWetness) * (1.0 - uSnow) * mix(0.34 * (1.0 - _w_grass), 1.0, _puddle);   // for src/wet.js');
  };
  return mat;
}

// 2. Asphalt carriageway (includes commit 7cf2325 albedo * 0.8 under ChuyLook!)
export function createAsphaltMaterial(tex, blockRect, shared) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  const asphPbr = tex.asphPbr || null, real = Boolean(tex.real);
  if (asphPbr) mat.defines = { ...(mat.defines || {}), USE_PBR_ASPH: '' };
  mat.customProgramCacheKey = () => (asphPbr ? 'chuy-asphalt-pbr-sq' : 'chuy-asphalt-sq') + (real ? '-real' : '');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    if (real) winterUniforms(shader.uniforms);
    shader.uniforms.uWetness = shared.uWetness;
    shader.uniforms.uAutumn = shared.uAutumn;
    shader.uniforms.uSnow = shared.uSnow;
    shader.uniforms.uSmog = shared.uSmog;
    shader.uniforms.uNight = shared.uNight;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.asph_albedo = { value: tex.asphAlbedo };
    shader.uniforms.asph_normal = { value: tex.asphNormal };
    shader.uniforms.asph_rough = { value: tex.asphRough };
    shader.uniforms.asph2_albedo = { value: tex.asph2Albedo };
    shader.uniforms.asph2_normal = { value: tex.asph2Normal };
    shader.uniforms.lane_tex = { value: tex.lane };
    shader.uniforms.aux_tex = { value: tex.aux };
    shader.uniforms.uThaw = shared.uThaw; shader.uniforms.splat_tex = { value: tex.splat };
    shader.uniforms.block_rect = { value: new THREE.Vector4(...blockRect) };
    if (asphPbr) {
      shader.uniforms.asph3_albedo = { value: asphPbr.albedo };
      shader.uniforms.asph3_normal = { value: asphPbr.normal };
      shader.uniforms.asph3_orm = { value: asphPbr.orm || asphPbr.normal };
      shader.uniforms.asph3_mean = { value: asphPbr.mean };
      shader.uniforms.asph3_size = { value: asphPbr.size };
    }

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );

    shader.fragmentShader = formulaDfg(shader.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
${SQUARE_GLSL}
${(real ? preciseNoise(NOISE_GLSL) + WINTER_GLSL : NOISE_GLSL) + SPARK_GLSL}
${HORIZ_NORMAL_FN}
${HEIGHT_SMOG_GLSL}
uniform float uTime;
uniform float uWetness;
uniform float uAutumn;
uniform float uSnow;
uniform float uSmog;
uniform float uNight;
uniform vec3 uSunDir;
uniform sampler2D asph_albedo;
uniform sampler2D asph_normal;
uniform sampler2D asph_rough;
uniform sampler2D asph2_albedo;
uniform sampler2D asph2_normal;
${real ? 'uniform sampler2D splat_tex;' : ''}
uniform sampler2D lane_tex;
uniform sampler2D aux_tex;
uniform float uThaw;
#ifdef USE_PBR_ASPH
uniform sampler2D asph3_albedo;
uniform sampler2D asph3_normal;
uniform sampler2D asph3_orm;
uniform vec3 asph3_mean;
uniform float asph3_size;
#endif
uniform vec4 block_rect;
varying vec3 vWPos;
${ICE_GLSL}
float water_pre(vec2 p) {
  return smoothstep(0.66, 0.72, fbm3(p * 0.06 + 3.0) + uWetness * 0.1) * uWetness;
}
`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 _p = vWPos.xz;
${real ? 'if (winterCut(_p)) discard;' : ''}
vec2 _buv = (_p - block_rect.xy) / block_rect.zw;
bool _inside = _buv.x > 0.0 && _buv.y > 0.0 && _buv.x < 1.0 && _buv.y < 1.0;
float _d_in = _inside ? texture2D(aux_tex, _buv).a * 4.0 : 4.0;
float _d_lane = _inside ? texture2D(lane_tex, _buv).r * 2.5 : 2.5;
if (inApron(_p)) { _d_in = 4.0; _d_lane = 2.5; }
vec2 _uv = vec2(_p.x, -_p.y) / 4.0;
vec2 _uv_b = mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8)) * vec2(_p.x, -_p.y) / 5.3 + 0.37;
float _mixb = smoothstep(0.35, 0.65, fbm3(_p * 0.04 + 2.0));
vec3 _base = mix(texture2D(asph_albedo, _uv).rgb, texture2D(asph_albedo, _uv_b).rgb, _mixb);
float _rgh = mix(texture2D(asph_rough, _uv).r, texture2D(asph_rough, _uv_b).r, _mixb);
vec3 _nrm = mix(texture2D(asph_normal, _uv).rgb, texture2D(asph_normal, _uv_b).rgb, _mixb);
float _relaid = smoothstep(0.58, 0.62, fbm3(_p * vec2(0.012, 0.03) + 40.0));
vec3 _fresh = texture2D(asph2_albedo, _uv * 1.1).rgb * 1.05;
_base = mix(_base * 0.64, _fresh * 0.92, _relaid);
_base = mix(_base, vec3(0.30, 0.29, 0.27), 0.22);
_nrm = mix(_nrm, texture2D(asph2_normal, _uv * 1.1).rgb, _relaid);
_base *= 0.86 + 0.24 * fbm3(_p * 0.05);
#ifdef USE_PBR_ASPH
// ambientCG Asphalt026C (cracks, sealed joints): detail around 1.0, two rotated scales, macro mask = worn vs smooth stretches
vec2 _cq = vec2(_p.x, -_p.y) / asph3_size;
vec2 _cq2 = mat2(vec2(0.6, 0.8), vec2(-0.8, 0.6)) * _cq * 0.71 + 0.53;
float _cm = smoothstep(0.3, 0.7, fbm3(_p * 0.021 + 5.0));
vec3 _c3 = mix(texture2D(asph3_albedo, _cq).rgb, texture2D(asph3_albedo, _cq2).rgb, _cm);
vec3 _n3 = mix(texture2D(asph3_normal, _cq).rgb, texture2D(asph3_normal, _cq2).rgb, _cm);
float _r3 = mix(texture2D(asph3_orm, _cq).g, texture2D(asph3_orm, _cq2).g, _cm);
float _wz = smoothstep(0.36, 0.64, fbm3(_p * 0.035 + 71.0)) * (1.0 - _relaid * 0.8);
vec3 _cd = clamp(_c3 / asph3_mean, 0.0, 2.5);
_base *= mix(vec3(1.0), vec3(dot(_cd, vec3(0.33))) * 0.6 + _cd * 0.4, 0.14 + 0.36 * _wz);
_nrm = mix(_nrm, _n3, 0.12 + 0.35 * _wz);
_rgh = mix(_rgh, _r3, 0.45 * _wz);
#endif
_base = mix(_base, _base * vec3(0.80, 0.82, 0.88), smoothstep(0.4, 0.7, fbm3(_p * 0.11 + 4.0)));
_base *= mix(vec3(1.0), vec3(1.06, 0.95, 0.86), smoothstep(190.0, 110.0, abs(_p.x)) * smoothstep(120.0, 70.0, abs(_p.y - 40.0)));

float _twd = (_d_lane - 0.85) / 0.36;   // x * x, not pow(x, 2.0): with isnan() in the noise above a video card of Apple counts pow() of a negative number honestly, and the answer is no number at all: black
float _tw = exp(-_twd * _twd) * smoothstep(2.4, 1.8, _d_lane);
// noise is counted only where its mask lets it show (the same picture, a good part of the work gone); textures stay outside the branches
float _coil = exp(-(_d_lane / 0.22) * (_d_lane / 0.22)); if (_coil > 0.002) _coil *= 0.6 + 0.4 * fbm3(_p * 0.4); else _coil = 0.0;
_base = mix(_base, _base * 0.74, _tw * 0.70);
// Keep wheel tracks subtle & matte on dry roads so low evening sun never creates neon pink stripes
_rgh = mix(_rgh, max(_rgh * 0.90, 0.58), _tw);
_base = mix(_base, _base * vec3(0.58, 0.58, 0.56), _coil * 0.45);
_nrm.xy = mix(_nrm.xy, _nrm.xy + vec2(0.0, (_d_lane - 0.85) * 0.14) * _tw, 0.35);

vec2 _cell = floor(_p / vec2(7.0, 4.5));
vec2 _fc = fract(_p / vec2(7.0, 4.5));
float _ph = h21(_cell);
vec2 _lo = h22(_cell) * 0.35;
vec2 _hi = 0.5 + h22(_cell + 5.0) * 0.3;      // a patch is a couple of metres, not a whole black lane
float _pm = step(0.86, _ph) * step(_lo.x, _fc.x) * step(_fc.x, _hi.x) * step(_lo.y, _fc.y) * step(_fc.y, _hi.y);
_base = mix(_base, _base * (h21(_cell + 3.0) < 0.6 ? 0.76 : 1.2), _pm);   // new patches are black, old ones have gone grey
float _seam = _pm * (1.0 - smoothstep(0.0, 0.015, min(min(_fc.x - _lo.x, _hi.x - _fc.x), min(_fc.y - _lo.y, _hi.y - _fc.y))));
_base = mix(_base, vec3(0.06), _seam);

float _crack = smoothstep(0.56, 0.74, fbm3(_p * 0.2 + 9.0)); if (_crack > 0.0) _crack *= smoothstep(0.014, 0.0, abs(fbm3(_p * 0.65 + 4.0) - 0.5));
float _lcrack = smoothstep(0.62, 0.76, fbm3(_p * 0.07)); if (_lcrack > 0.0) _lcrack *= smoothstep(0.009, 0.0, abs(fbm3(_p * vec2(0.15, 0.8)) - 0.5));
_base = mix(_base, _base * 0.42, max(_crack, _lcrack) * 0.9 * (1.0 - _pm));

float _seal = smoothstep(0.60, 0.67, fbm3(_p * 0.09 + 55.0)); if (_seal > 0.0) _seal *= smoothstep(0.008, 0.002, abs(fbm3(_p * 0.45 + 21.0) - 0.5));
_base = mix(_base, _base * 0.42, _seal * 0.8 * (1.0 - _pm));
float _oil = smoothstep(1.2, 2.5, _d_in); if (_oil > 0.0) _oil *= smoothstep(0.72, 0.8, fbm3(_p * 0.9 + 31.0));
_base = mix(_base, _base * 0.55, _oil * 0.6);

vec3 _col = _base;
float _rough = max(_rgh * 0.98, 0.56);
_rough = mix(_rough, 0.46, _seal * 0.6);

float _gutter = smoothstep(1.35, 0.05, _d_in + (vnoise(_p * 1.2) - 0.5) * 0.7);
if (_gutter > 0.0) _col = mix(_col, vec3(0.28, 0.25, 0.20) * (0.8 + 0.4 * vnoise(_p * 9.0)), _gutter * 0.72);
float _film = (1.0 - _tw) * smoothstep(0.35, 0.75, fbm3(_p * 0.08 + 13.0)) * 0.14 + 0.03;
_col = mix(_col, vec3(0.26, 0.24, 0.21), _film * (1.0 - water_pre(_p)));
float _drag = smoothstep(3.5, 0.8, _d_in); if (_drag > 0.0) _drag *= smoothstep(0.55, 0.7, fbm3(_p * 0.03 + 7.0)); if (_drag > 0.0) _drag *= smoothstep(0.62, 0.7, fbm3(_p * vec2(0.05, 0.9) + 61.0));
_col = mix(_col, vec3(0.18, 0.15, 0.12), _drag * 0.48);
float _gritFade = 1.0 - smoothstep(14.0, 48.0, length(vWPos - cameraPosition));
float _grit = _gritFade > 0.0 ? smoothstep(0.82, 0.94, vnoise(_p * 30.0)) * (_film + _gutter) * 0.30 * _gritFade : 0.0;
_col = mix(_col, vec3(0.32, 0.30, 0.27), _grit);
_rough = mix(_rough, 0.95, _gutter);

if (_gutter * uAutumn > 0.0) {
  vec2 _lv = fallenLeaf(_p * 10.0, _gutter * uAutumn * 0.55, fwidth(_p.x) * 10.0 + 0.012);
  float _leaf = _lv.x;
  _col = mix(_col, mix(vec3(0.30, 0.17, 0.05), vec3(0.36, 0.29, 0.09), fract(_lv.y * 9.1)), _leaf);
}

float _hole = smoothstep(0.79, 0.81, fbm3(_p * 0.33 + 77.0)) * (1.0 - _pm);
_col = mix(_col, vec3(0.06, 0.055, 0.05), _hole * 0.8);
if (_hole > 0.0) _nrm = mix(_nrm, vec3(0.5 + (fbm3(_p * 8.0) - 0.5) * 0.5, 0.5, 1.0), _hole);

float _dip = fbm3(_p * 0.06 + 3.0);
float _water = clamp(smoothstep(0.68, 0.72, _dip + uWetness * 0.1) + _hole + smoothstep(0.5, 0.15, _d_in) * smoothstep(0.55, 0.62, _dip), 0.0, 1.0) * uWetness * (1.0 - uSnow * 0.7);
float _damp = smoothstep(0.55, 0.68, _dip + uWetness * 0.15) * uWetness;
_col *= 1.0 - _damp * 0.28;
_rough = mix(_rough, max(_rough * 0.72, 0.52), _damp);
_rough = max(_rough, 0.52);
_col = mix(_col, _col * 0.45, _water);
_rough = mix(_rough, 0.04, _water);
if (_water > 0.0) _nrm = mix(_nrm, vec3(0.5 + (vnoise(_p * 5.0 + uTime * 0.4) - 0.5) * 0.03, 0.5, 1.0), _water);
if (uSnow > 0.01 && uThaw > 0.5) {
  // driven winter road: wet black tyre paths, thin ice between them, dirty slush where nobody drives, heaps at the kerb
  ${real ? '_d_lane = _inside ? (1.0 - texture2D(splat_tex, _buv).a) * 2.5 : 2.5;' : ''}
  float _trkd = (_d_lane - 0.80) / 0.52, _trk = exp(-_trkd * _trkd), _off = smoothstep(1.9, 2.4, _d_lane), _edgeS = smoothstep(1.9, 0.3, _d_in);
  float _n0 = fbm3(_p * 0.31 + 5.0), _na = fbm3(_p * 1.35 + 17.0), _nb = fbm3(_p * 6.1);
  float _px = 1.0 - smoothstep(10.0, 45.0, length(vWPos - cameraPosition));
  float _fine = mix(0.5, vnoise(_p * 23.0) * 0.6 + vnoise(_p * 57.0) * 0.4, _px), _str = vnoise(vec2(_d_lane * 6.5, dot(_p, vec2(0.21, 0.17)))) - 0.5;   // tyre streaks run along the lane
  float _cv = 0.34 * smoothstep(1.10, 1.6, _d_lane) + 0.16 * smoothstep(0.45, 0.0, _d_lane) + 0.02 * _off + 0.62 * _edgeS - 0.30 * _trk * (1.0 - _edgeS)
    + (_n0 - 0.5) * 0.75 + (_na - 0.5) * 0.65 + (_nb - 0.5) * 0.45 + (_fine - 0.5) * 0.22 + _str * 0.42 * (1.0 - _off) + 0.385;
  float _slu = smoothstep(0.52, 0.62, _cv), _icy = smoothstep(0.33, 0.50, _cv) * (1.0 - _slu);
  vec3 _wet = _col * vec3(0.36, 0.35, 0.34);
  vec3 _dirt = mix(vec3(0.235, 0.215, 0.195), vec3(0.84, 0.855, 0.89), smoothstep(0.28, 0.52, _na * 0.40 + _nb * 0.32 + _fine * 0.26 + _slu * 0.08 + _off * 0.08 - _trk * 0.2));
  _col = mix(_wet, _wet * 0.8 + vec3(0.085, 0.088, 0.094) * (0.6 + 0.8 * _fine), _icy);
  _col = mix(_col, _dirt, _slu * 0.94);
  _rough = mix(mix(0.62, 0.42, smoothstep(0.45, 0.62, _n0 + 0.25 * _trk)), 0.34, _icy);
  _rough = mix(_rough, 0.78, _slu);
  // melt water standing in the dips: a dark mirror with a soft rim
  float _pud = smoothstep(0.545, 0.592, _n0 * 0.72 + _na * 0.28 + 0.035 * smoothstep(3.2, 1.0, _d_in) - 0.012 * _off) * (1.0 - smoothstep(0.0, 0.35, _slu));
  _col = mix(_col, _wet * 0.50, _pud * 0.9);
  _rough = mix(_rough, 0.055, _pud);
  vec2 _q = _p * 11.0; float _h0 = vnoise(_q) + 0.5 * vnoise(_q * 2.3);
  vec2 _bmp = vec2(vnoise(_q + vec2(0.35, 0.0)) + 0.5 * vnoise((_q + vec2(0.35, 0.0)) * 2.3) - _h0, vnoise(_q + vec2(0.0, 0.35)) + 0.5 * vnoise((_q + vec2(0.0, 0.35)) * 2.3) - _h0);
  _nrm = mix(_nrm, vec3(0.5, 0.5, 1.0), max(_icy * 0.8, _slu * 0.9));
  _nrm.xy = 0.5 + (_nrm.xy - 0.5) * mix(1.7, 1.0, max(_icy, _slu)) + vec2(-_bmp.x, _bmp.y) * (0.015 + 0.20 * _slu) * _px;
  _nrm = mix(_nrm, vec3(0.5, 0.5, 1.0), _pud * 0.97);
} else if (uSnow > 0.01) {
  float _rn = fbm3(_p * 0.55 + 17.0);
  float _rut = clamp(_tw * (0.55 + 0.75 * _rn), 0.0, 1.0);
  float _shoulder = smoothstep(2.6, 0.4, _d_in) * 0.48;
  float _sn = clamp(smoothstep(0.24, 0.80, fbm3(_p * 0.22 + 11.0) * 0.65 + _shoulder + uSnow * 0.54) * uSnow * (1.0 - _rut * 0.82), 0.0, 0.95);
  vec3 _slush = vec3(0.22, 0.21, 0.19) * (0.85 + 0.3 * _rn);
  vec3 _snowCol = vec3(0.87, 0.89, 0.93) + vec3(snowSpark(vWPos) * 4.0 * (1.0 - uNight));
  ${real ? '_snowCol = vec3(0.87, 0.89, 0.93); float _mz = fbm3(_p * 2.3); _sn *= mix(0.25, 0.95, smoothstep(0.42, 0.62, _mz + _shoulder * 0.35)); _slush *= 0.8; _snowCol = mix(vec3(0.55, 0.53, 0.51), _snowCol, smoothstep(0.35, 0.75, fbm3(_p * 5.1) + _shoulder * 0.4)); _col = mix(_col, _slush, 0.7);' : ''}
  _col = mix(_col, _slush, clamp(_rut * uSnow * 0.65, 0.0, 0.6));
  _col = mix(_col, _snowCol, _sn);
  _rough = mix(_rough, 0.90, _sn);
  _rough = mix(_rough, 0.26, _rut * uSnow * 0.55);
  ${real ? '' : `// rolled ice: grey-blue glass over the asphalt, the same patches that take the grip away (drive.js)
  float _ice = iceAt(_p) * smoothstep(0.3, 0.6, uSnow);
  _col = mix(_col, vec3(0.15, 0.195, 0.24) * (0.8 + 0.35 * _rn), _ice * 0.85);
  _col = mix(_col, vec3(0.40, 0.45, 0.50), _ice * smoothstep(0.45, 0.8, fbm3(_p * vec2(0.5, 1.6) + 5.0)) * 0.7);
  _rough = mix(_rough, 0.13, _ice);
  _nrm = mix(_nrm, vec3(0.5, 0.5, 1.0), _ice * 0.85);`}
}
// Grounded weathered Bishkek dark bitumen (#2B2E33..#3E4248 sRGB under ACES, NOT light grey primer!)
${real ? `// microdistrict driveway: sun-bleached grey, dust drifts at the kerb, square patches, drips where cars stand
vec3 _yc = mix(vec3(dot(_col, vec3(0.33))) * vec3(1.03, 1.0, 0.95), _col, 0.45) * 0.50;
float _dust = clamp(smoothstep(1.7, 0.1, _d_in + (vnoise(_p * 1.6) - 0.5) * 1.1) * 0.8 + smoothstep(0.52, 0.78, fbm3(_p * 0.23 + 9.0)) * 0.38, 0.0, 0.88);
if (uSnow < 0.87) {   // under full snow this colour is not used
_yc = mix(_yc, vec3(0.225, 0.190, 0.140) * (0.75 + 0.5 * vnoise(_p * 13.0)), _dust);
_yc = mix(_yc, vec3(0.045), smoothstep(0.75, 0.85, fbm3(_p * 1.4 + 31.0)) * 0.7 * (1.0 - _dust));
if (_dust > 0.0) { vec2 _lt = voronoiFast(_p * 9.0);
_yc = mix(_yc, mix(vec3(0.20, 0.13, 0.05), vec3(0.24, 0.21, 0.08), fract(_lt.y * 9.1)), smoothstep(0.32, 0.2, _lt.x) * step(1.0 - _dust * 0.28, _lt.y)); } }
_rough = max(_rough, 0.8 * _dust);` : 'vec3 _yc = _col * 0.66;'}
// dry asphalt is matt and a little warm: with a gloss it took on the blue of the sky (street photos, August 2025)
float _dryA = (1.0 - smoothstep(0.2, 0.5, uWetness)) * (1.0 - uSnow);
_rough = max(_rough, 0.90 * _dryA * (1.0 - _water));
_yc = mix(_yc, vec3(dot(_yc, vec3(0.333))) * vec3(${cityOn.yes && !cityOn.small ? '1.0, 0.985, 0.955' : '0.93, 0.975, 1.03'}), 0.85 * _dryA);
${'if (inApron(vWPos.xz)) _col = mix(_col, vec3(dot(_col, vec3(0.333))) * vec3(1.10, 1.02, 0.95), 0.6);'}
float _nrA = 1.0 - smoothstep(3.0, 22.0, length(vWPos - cameraPosition));
if (_nrA > 0.0 && uSnow < 0.5) {   // stones of the mix, a few paces round the camera: light chips and dark binder between them
  vec2 _ag = voronoiFast(_p * 62.0);
  float _s0 = smoothstep(0.42, 0.20, _ag.x);
  _yc *= mix(1.0, mix(0.66, 0.92 + 0.75 * _ag.y * _ag.y, _s0), _nrA * 0.75);
  _rough = mix(_rough, _rough * mix(1.1, 0.84, _s0), _nrA);
}
_yc *= vec3(1.05, 1.0, 0.94);
diffuseColor.rgb = mix(_yc, _col, clamp(uSnow * 1.15, 0.0, 1.0));
`,
      )
      .replace('#include <opaque_fragment>', `if (uThaw > 0.5) {   // the low sun in a wet road: a bright path, not a searchlight
  float _lg = max(outgoingLight.r, 1e-4), _k = 0.55; if (_lg > _k) outgoingLight *= (_k + (1.0 - exp(-(_lg - _k) * 0.45)) * 0.85) / _lg;
}
#include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(_rough, 0.02, 1.0);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.indirectSpecular *= mix(0.22, 1.0, max(max(_water, _damp), step(0.01, uSnow)));   // rough stone: at a flat angle the chips hide the sky from each other`)
      .replace('#include <normal_fragment_maps>', 'if (uSnow < 0.5) _nrm.xy = 0.5 + (_nrm.xy - 0.5) * 0.55;   // a road is rolled flat: full bumps read as creased leather in low sun\nnormal = horizNormalToView(_nrm);')
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = applyHeightSmog(gl_FragColor.rgb, vWPos, uSmog, uNight, uSunDir);\ngl_FragColor.a = 1.0 - smoothstep(0.35, 0.6, uWetness) * (1.0 - uSnow) * mix(0.55, 1.0, _water);   // for src/wet.js');
  };
  return mat;
}

// 3. Procedural facade with interior-mapped rooms, Kyrgyz carpets, peeling brick, arches, giant-order TSUM/White House
export function createFacadeMaterial(shared, pbr = null) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  if (pbr) mat.defines = { ...(mat.defines || {}), USE_PBR_FACADE: '' };
  mat.customProgramCacheKey = () => (pbr ? 'chuy-facade-pbr' : 'chuy-facade');
  mat.onBeforeCompile = (shader) => {
    if (pbr) {
      // sampler2DArray layers: 0 plaster, 1 red brick, 2 concrete panel, 3 granite plinth tile (pbr.js FACADE_LAYERS)
      shader.uniforms.fac_alb = { value: pbr.albedo };
      shader.uniforms.fac_nrm = { value: pbr.normal };
      shader.uniforms.fac_orm = { value: pbr.orm };
      shader.uniforms.fac_mean = { value: pbr.means };
      shader.uniforms.fac_size = { value: pbr.sizes };
    }
    shader.uniforms.uNight = shared.uNight;
    shader.uniforms.uSmog = shared.uSmog;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.lit_share = { value: 0.38 };
    shader.uniforms.grime = { value: 0.7 };
    msUniforms(shader.uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aUv2;
attribute vec4 aCol;
attribute vec4 aCustom0;
attribute vec4 aTan;
varying vec2 vFuv;
varying vec2 vEdge;
varying vec4 vInfo;
varying vec4 vCol;
varying vec3 vWPos;
varying vec3 vWNorm;
varying vec3 vWTan;
`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFuv = uv;
vEdge = aUv2;
vInfo = aCustom0;
vCol = aCol;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNorm = normalize(mat3(modelMatrix) * normal);
vWTan = normalize(mat3(modelMatrix) * aTan.xyz);
`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${NOISE_GLSL}
${HEIGHT_SMOG_GLSL}
uniform float uNight;
uniform float uSmog;
uniform vec3 uSunDir;
uniform float lit_share;
uniform float grime;
${MS_PARS}
varying vec2 vFuv;
varying vec2 vEdge;
varying vec4 vInfo;
varying vec4 vCol;
varying vec3 vWPos;
varying vec3 vWNorm;
varying vec3 vWTan;
const float MARGIN = 0.6;
#ifdef USE_PBR_FACADE
uniform highp sampler2DArray fac_alb;
uniform highp sampler2DArray fac_nrm;
uniform highp sampler2DArray fac_orm;
uniform vec3 fac_mean[4];
uniform vec4 fac_size;
#endif

${FARWALL_GLSL}
float bay_of(int t) {
  if (t == 0) return 3.0;
  if (t == 1) return 3.3;
  if (t == 2) return 2.9;
  if (t == 3) return 3.0;
  if (t == 4) return 3.2;
  if (t == 5) return 1.6;
  if (t == 6) return 3.4;
  if (t == 7) return 3.6;
  return 4.4;
}
vec2 win_size(int t) {
  if (t == 0) return vec2(0.82, 0.52);
  if (t == 1) return vec2(0.44, 0.60);
  if (t == 2) return vec2(0.50, 0.52);
  if (t == 3) return vec2(0.52, 0.50);
  if (t == 4) return vec2(0.62, 0.56);
  if (t == 5) return vec2(0.94, 0.86);
  if (t == 6) return vec2(0.42, 0.46);
  if (t == 7) return vec2(0.64, 0.62);
  return vec2(0.36, 0.66);
}
struct Lay {
  float bx; float fy; float bi; float fi; float bw; float in_win; vec2 wl; float levels; float zone;
};
Lay f_layout(float u, float v, float L, float fh, float plinth, int t, bool shops, float H) {
  Lay l;
  float levels = max(1.0, floor((H - plinth) / fh + 0.05));
  l.levels = levels;
  float usable = L - 2.0 * MARGIN;
  float n = max(1.0, floor(usable / bay_of(t) + 0.5));
  l.bw = usable / n;
  float bu = (u - MARGIN) / l.bw;
  l.bi = floor(bu);
  l.bx = fract(bu);
  float fv = (v - plinth) / fh;
  l.fi = floor(fv);
  l.fy = fract(fv);
  l.zone = 1.0;
  if (v < plinth) l.zone = 0.0;
  if (l.fi >= levels) l.zone = 2.0;
  if (shops && l.fi < 1.0) l.zone = 3.0;
  l.in_win = 0.0;
  l.wl = vec2(0.0);
  bool bays_ok = usable > 1.2 && u > MARGIN && u < L - MARGIN;
  if (bays_ok && l.zone == 1.0) {
    vec2 ws = win_size(t);
    float sill = (1.0 - ws.y) * 0.55;
    if (t == 5) sill = 0.06;
    float x0 = 0.5 - ws.x * 0.5;
    l.wl = vec2((l.bx - x0) / ws.x, (l.fy - sill) / ws.y);
    if (l.wl.x > 0.0 && l.wl.x < 1.0 && l.wl.y > 0.0 && l.wl.y < 1.0) l.in_win = 1.0;
  }
  if (bays_ok && l.zone == 3.0) {
    float x0 = 0.07;
    float gy = (v - 0.35) / (plinth + fh - 0.35);
    l.wl = vec2((l.bx - x0) / 0.86, gy / 0.70);
    if (l.wl.x > 0.0 && l.wl.x < 1.0 && l.wl.y > 0.0 && l.wl.y < 1.0) l.in_win = 1.0;
  }
  return l;
}
float f_relief(float u, float v, float L, float fh, float plinth, int t, bool shops, float H) {
  Lay l = f_layout(u, v, L, fh, plinth, t, shops, H);
  float h = 0.0;
  if (l.zone == 2.0) h = 0.10 + smoothstep(0.55, 0.45, H - v) * 0.12;
  if (l.zone == 0.0) h = 0.05 - step(0.96, fract(u / 0.9)) * 0.02 - step(0.9, fract(v / 0.32)) * 0.015;
  if (l.in_win > 0.5) {
    float edge = min(min(l.wl.x, 1.0 - l.wl.x), min(l.wl.y, 1.0 - l.wl.y));
    h = edge < 0.06 ? -0.04 : -0.14;
    if (t != 5 && t != 0 && abs(l.wl.x - 0.5) < 0.025) h = -0.05;
    if ((t == 1 || t == 2 || t == 6) && abs(l.wl.y - 0.72) < 0.02) h = -0.05;
  } else if (l.zone == 1.0) {
    vec2 ws = win_size(t);
    float sill = (1.0 - ws.y) * 0.55;
    float x0 = 0.5 - ws.x * 0.5;
    if (l.bx > x0 - 0.03 && l.bx < 1.0 - x0 + 0.03 && l.fy < sill && l.fy > sill - 0.035) h = 0.05;
    if (t == 0) {
      float fin = 1.0 - smoothstep(0.05, 0.07, min(l.bx, 1.0 - l.bx));
      float slab = 1.0 - smoothstep(0.07, 0.10, l.fy);
      h = max(h, max(fin, slab) * 0.28);
    }
    if (t == 3) {
      float j = max(1.0 - smoothstep(0.0, 0.012, l.fy), 1.0 - smoothstep(0.0, 0.006, min(l.bx, 1.0 - l.bx)));
      h -= j * 0.02;
    }
    if (t == 1 || t == 8) {
      if (abs(l.bx - 0.5) < ws.x * 0.5 + 0.06 && l.fy > sill + ws.y && l.fy < sill + ws.y + 0.08) h = 0.06;
      if (mod(l.bi, 3.0) < 0.5 && l.bx < 0.06) h = 0.09;
      if (l.fi < 0.5 && l.fy > 0.92) h = 0.05;
    }
  }
  return h;
}
vec3 f_brick(vec2 p, vec3 c1, vec3 mortar) {
  vec2 b = vec2(0.25, 0.065);
  float row = floor(p.y / b.y);
  vec2 g = vec2(p.x / b.x + mod(row, 2.0) * 0.5, p.y / b.y);
  vec2 f = fract(g);
  float m = step(f.x, 0.06) + step(f.y, 0.14);
  return mix(c1 * (0.82 + 0.3 * h21(floor(g))), mortar, clamp(m, 0.0, 1.0));
}
`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float _L = max(0.2, vEdge.x);
float _seed = vEdge.y;
float _fh = max(2.2, vInfo.x);
float _plinth = vInfo.y;
int _t = int(vInfo.z + 0.5);
bool _shops = vInfo.w > 0.5 && vInfo.w < 1.5;
bool _classic = vInfo.w > 1.5;
bool _arcade = vInfo.w > 2.5 && vInfo.w < 3.5;
bool _giant = vInfo.w > 3.5;
float _H = max(1.0, vCol.a * 100.0);
float _u = vFuv.x;
float _v = vFuv.y;
vec3 _plaster = pow(clamp(vCol.rgb, 0.0, 1.0), vec3(2.2));
Lay _l = f_layout(_u, _v, _L, _fh, _plinth, _t, _shops, _H);

bool _trim_px = false;
if (_classic && _l.in_win > 0.5) {
  float _a = 0.24;
  if (_l.wl.y > 1.0 - _a) {
    float _d = length(vec2((_l.wl.x - 0.5) / 0.5, (_l.wl.y - (1.0 - _a)) / _a));
    if (_d > 1.0) { _l.in_win = 0.0; _trim_px = _d < 1.22; }
  }
}
float _arc_in = 0.0, _arc_trim = 0.0;
if (_arcade) {
  float _aw = 4.6;
  float _ax = fract(_u / _aw);
  float _ah = _plinth + _fh * 2.0 - 0.4;
  float _hw = 0.36;
  float _spring = _ah - _hw * _aw;
  float _dx = abs(_ax - 0.5);
  if (_v < _ah + 0.35) {
    if (_v < _spring) {
      _arc_in = step(_dx, _hw);
      _arc_trim = step(_dx, _hw + 0.035) * (1.0 - _arc_in);
    } else {
      float _r = length(vec2(_dx * _aw, _v - _spring));
      _arc_in = step(_r, _hw * _aw);
      _arc_trim = step(_r, _hw * _aw + 0.25) * (1.0 - _arc_in);
    }
  }
  if (_v < _ah + 0.4) _l.in_win = 0.0;
  if (_v < _plinth) _arc_in = 0.0;
  if (_l.zone == 3.0 || _l.zone == 0.0) _l.zone = 1.0;
}

float _big = fbm(vec2(_u, _v) * 0.18 + _seed * 40.0);
float _fine = fbm3(vec2(_u, _v) * 2.2);
vec3 _wall = _plaster * (0.86 + 0.22 * _big) * (0.94 + 0.12 * _fine);
float _frough = 0.9;
float _fmetal = 0.0;
float _bh = h21(vec2(_seed * 91.0, 3.0));
if (_t == 3) {
  _wall = vec3(0.64, 0.64, 0.62) * (0.9 + 0.2 * _big) * (0.85 + 0.3 * vnoise(vec2(_u, _v) * 40.0));
  _wall *= 0.92 + 0.16 * h21(vec2(_l.bi, _l.fi) + _seed * 7.0);
}
if (_t == 2 && _bh > 0.45) {
  _wall = f_brick(vec2(_u, _v), vec3(0.74, 0.72, 0.68), vec3(0.62, 0.61, 0.58)) * (0.9 + 0.15 * _big);
}
if (_t == 0) {
  _wall = mix(_plaster * 0.92, vec3(0.70, 0.69, 0.66), 0.5) * (0.85 + 0.25 * _big);
}
float _peelW = 0.0;
if (_t == 1 || _t == 6 || _t == 2) {
  float _peel = smoothstep(0.68, 0.72, fbm(vec2(_u, _v) * 0.45 + _seed * 13.0));
  _peelW = _peel;
  _wall = mix(_wall, f_brick(vec2(_u, _v), vec3(0.58, 0.32, 0.24), vec3(0.6, 0.57, 0.52)), _peel * 0.9);
}
if (_v < 3.2 && h21(vec2(_seed, 1.0)) > 0.5) {
  _wall = mix(_wall, _plaster * vec3(0.9, 0.93, 0.97), 0.35);
}

vec3 _col = _wall;
vec3 _emit = vec3(0.0);

if (_l.zone == 0.0) {
  _col = vec3(0.42, 0.41, 0.40) * (0.85 + 0.3 * fbm3(vec2(_u, _v) * 1.3));
  if (_t == 1 || _t == 8 || _t == 0) _col = vec3(0.36, 0.30, 0.28) * (0.85 + 0.3 * fbm3(vec2(_u, _v) * 2.0));
  _frough = 0.7;
} else if (_l.zone == 2.0) {
  _col = mix(_plaster * 1.08, vec3(0.75, 0.74, 0.72), 0.4);
  _col *= 1.0 - smoothstep(0.05, 0.0, abs((_H - _v) - 0.62)) * 0.5;
} else if (_t == 0 && _l.zone == 1.0 && _l.in_win < 0.5) {
  float _fin = 1.0 - smoothstep(0.05, 0.07, min(_l.bx, 1.0 - _l.bx));
  float _slab = 1.0 - smoothstep(0.07, 0.10, _l.fy);
  _col = mix(_col * 0.78, vec3(0.78, 0.75, 0.70) * (0.88 + 0.16 * _big), max(_fin, _slab));
}
if (_l.zone == 1.0 && _l.in_win < 0.5 && (_t == 1 || _t == 8)) {
  vec2 _ws = win_size(_t);
  float _sill = (1.0 - _ws.y) * 0.55;
  if (abs(_l.bx - 0.5) < _ws.x * 0.5 + 0.06 && _l.fy > _sill + _ws.y && _l.fy < _sill + _ws.y + 0.08)
    _col = mix(_col, vec3(0.92, 0.90, 0.86), 0.6);
  if (mod(_l.bi, 3.0) < 0.5 && _l.bx < 0.06) _col *= 1.06;
}
if (_classic && _l.zone == 1.0 && _l.in_win < 0.5) {
  vec2 _ws = win_size(_t);
  float _sill = (1.0 - _ws.y) * 0.55;
  bool _surr = abs(_l.bx - 0.5) < _ws.x * 0.5 + 0.045 && _l.fy > _sill - 0.05 && _l.fy < _sill + _ws.y + 0.02;
  bool _corn = _l.fy < 0.055 || _l.fy > 0.955;
  bool _pila = min(_l.bx, 1.0 - _l.bx) < 0.045;
  if (_surr || _trim_px || _corn || _pila) {
    _col = vec3(0.90, 0.88, 0.83) * (0.92 + 0.12 * _big);
    _frough = 0.75;
  }
}
if (_arcade) {
  // Warm Bishkek travertine colonnade instead of chalk outlines over black void
  if (_arc_trim > 0.5) _col = vec3(0.78, 0.74, 0.67) * (0.94 + 0.08 * _big);
  if (_arc_in > 0.5) {
    float _bx = fract(_u / 4.6);
    _col = vec3(0.35, 0.32, 0.29) + vec3(0.10, 0.09, 0.08) * step(0.3, abs(_bx - 0.5) * 2.0);
    _frough = 0.70;
  }
}
if (_t == 3 && _l.zone == 1.0) {
  float _j = max(1.0 - smoothstep(0.0, 0.012, _l.fy), 1.0 - smoothstep(0.0, 0.006, min(_l.bx, 1.0 - _l.bx)));
  _col = mix(_col, vec3(0.16, 0.15, 0.14), _j * 0.9);
}

if (_l.in_win > 0.5) {
  vec2 _wid = vec2(_l.bi, _l.fi) + _seed * 113.0;
  float _wh = h21(_wid);
  float _wh2 = h21(_wid + 17.0);
  bool _shop = _l.zone == 3.0;
  float _edge = min(min(_l.wl.x, 1.0 - _l.wl.x), min(_l.wl.y, 1.0 - _l.wl.y));
  bool _pvc = _wh2 > 0.4 || _t == 4 || _t == 5;
  vec3 _fc = _pvc ? vec3(0.86, 0.86, 0.84) : (_wh2 > 0.18 ? vec3(0.38, 0.25, 0.16) : vec3(0.70, 0.68, 0.62));
  if (_t == 5 || _shop) _fc = vec3(0.24, 0.25, 0.27);
  bool _is_frame = _edge < 0.055;
  if (!_shop && _t != 5 && _t != 0 && abs(_l.wl.x - 0.5) < 0.022) _is_frame = true;
  if ((_t == 1 || _t == 2 || _t == 6) && abs(_l.wl.y - 0.72) < 0.018) _is_frame = true;
  if (_shop && abs(fract(_l.wl.x * 2.0) - 0.5) > 0.485) _is_frame = true;
  if (!_shop && _l.fi < 1.0 && (_t == 1 || _t == 2 || _t == 3) && h21(_wid + 61.0) < 0.6) {
    float _gx = abs(fract(_l.wl.x * 7.0) - 0.5);
    float _gy = abs(fract(_l.wl.y * 3.0) - 0.5);
    float _arc = abs(length(vec2(_l.wl.x - 0.5, (_l.wl.y - 0.15) * 1.3)) - 0.28);
    if (_gx > 0.44 || _gy > 0.46 || _arc < 0.02) {
      _is_frame = true;
      _fc = mix(vec3(0.10), vec3(0.85, 0.85, 0.82), step(0.5, h21(_wid + 63.0)));
    }
  }
  if (_is_frame) {
    _col = _fc;
    _frough = 0.5;
  } else {
    vec3 _vw = normalize(cameraPosition - vWPos);
    vec3 _wt = normalize(vWTan);
    vec3 _wn = normalize(vWNorm);
    vec3 _vt = vec3(dot(_vw, _wt), _vw.y, dot(_vw, _wn));
    float _rw = _l.bw, _rh = _fh - 0.25, _rd = _shop ? 6.0 : 4.2;
    vec3 _ro = vec3(_l.bx * _rw, clamp(_l.fy * _fh, 0.05, _rh - 0.05), 0.0);
    if (_shop) _ro.y = clamp(_v - 0.35, 0.05, _rh - 0.05);
    vec3 _rdir = normalize(vec3(-_vt.x, -_vt.y, max(0.08, _vt.z)));
    float _tx = _rdir.x > 0.0 ? (_rw - _ro.x) / _rdir.x : -_ro.x / min(_rdir.x, -1e-4);
    float _ty = _rdir.y > 0.0 ? (_rh - _ro.y) / _rdir.y : -_ro.y / min(_rdir.y, -1e-4);
    float _tz = _rd / _rdir.z;
    float _th = min(_tx, min(_ty, _tz));
    vec3 _hp = _ro + _rdir * _th;
    int _surf = _th == _tz ? 0 : (_th == _tx ? 1 : (_rdir.y < 0.0 ? 2 : 3));
    float _rk = h21(_wid + 3.0);
    int _kind = (_t == 0 || _t == 4 || _t == 5) ? (_rk < 0.75 ? 3 : 0) : (_rk < 0.4 ? 0 : (_rk < 0.7 ? 1 : 2));
    vec3 _wallc = _kind == 3 ? vec3(0.78, 0.78, 0.76) : mix(vec3(0.70, 0.62, 0.48), vec3(0.62, 0.66, 0.58), h21(_wid + 11.0));
    float _wu = _surf == 1 ? _hp.z : _hp.x;
    float _pat = _kind != 3 ? step(0.5, fract(_wu * 6.0)) * 0.06 : 0.0;
    vec3 _room = _wallc * (1.0 - _pat);
    if (_kind == 1 && _hp.y < 1.5) {
      vec2 _tg = fract(vec2(_wu, _hp.y) * 6.6);
      _room = mix(vec3(0.82, 0.84, 0.82), vec3(0.55, 0.57, 0.56), step(0.92, max(_tg.x, _tg.y)));
    }
    if (_surf == 2) {
      vec2 _fp = vec2(_hp.x, _hp.z);
      _room = _kind == 3 ? vec3(0.32, 0.33, 0.34) : mix(vec3(0.36, 0.22, 0.12), vec3(0.44, 0.30, 0.18), step(0.5, fract(_fp.x * 3.0 + floor(_fp.y * 1.5) * 0.5)));
    } else if (_surf == 3) {
      _room = vec3(0.86, 0.85, 0.82);
      if (_kind == 3 && fract(_hp.z * 0.5) > 0.6 && abs(_hp.x - _rw * 0.5) < 0.5) _room = vec3(1.6);
    } else if (_surf == 0) {
      float _fx = _hp.x / _rw;
      if (_kind == 0) {
        if (_hp.y > 0.9 && _hp.y < 2.2 && abs(_fx - 0.5) < 0.28) {
          vec2 _cp = vec2((_fx - 0.22) / 0.56, (_hp.y - 0.9) / 1.3);
          float _orn = step(0.5, fract(abs(_cp.x - 0.5) * 6.0 + abs(_cp.y - 0.5) * 6.0));
          _room = mix(vec3(0.42, 0.08, 0.07), vec3(0.62, 0.45, 0.20), _orn * 0.6);
          if (min(min(_cp.x, 1.0 - _cp.x), min(_cp.y, 1.0 - _cp.y)) < 0.06) _room = vec3(0.20, 0.10, 0.08);
        }
        if (_hp.y < 0.85 && abs(_fx - 0.5) < 0.36) _room = vec3(0.30, 0.24, 0.18);
      } else if (_kind == 1) {
        if (_hp.y > 1.55 && _hp.y < 2.3) _room = mix(vec3(0.80, 0.78, 0.72), vec3(0.50, 0.38, 0.26), step(0.5, h21(_wid + 21.0)));
        if (_hp.y < 0.9) _room = vec3(0.62, 0.60, 0.56);
        if (_fx > 0.72 && _hp.y < 1.85) _room = vec3(0.88, 0.88, 0.86);
      } else if (_kind == 2) {
        if (_fx < 0.4 && _hp.y < 2.1) _room = vec3(0.28, 0.19, 0.12);
        if (_fx > 0.45 && _hp.y < 0.6) _room = vec3(0.70, 0.66, 0.60);
      } else {
        if (_hp.y < 0.75 && fract(_fx * 2.0) < 0.8) _room = vec3(0.50, 0.44, 0.36);
        if (_hp.y > 0.8 && _hp.y < 1.2 && fract(_fx * 2.0) > 0.3 && fract(_fx * 2.0) < 0.55) _room = vec3(0.05);
      }
    }
    _room *= mix(1.0, 0.45, clamp(_hp.z / _rd, 0.0, 1.0)) * 0.42;
    if (_shop) {
      _room = mix(vec3(0.18, 0.17, 0.16), vec3(0.45, 0.40, 0.33), clamp(_hp.y / _rh, 0.0, 1.0)) * mix(1.0, 0.6, _hp.z / _rd);
      float _sk = h21(vec2(floor(_l.bi / 2.0), _seed * 7.0));
      if (_sk > 0.55 && (_surf == 0 || _surf == 1)) {
        _room = mix(vec3(0.55, 0.42, 0.30), vec3(0.40, 0.40, 0.38), step(0.8, _sk)) * mix(1.0, 0.6, _hp.z / _rd);
        if (_hp.y < 1.0 && _surf == 0) _room = vec3(0.22, 0.16, 0.11);
      } else if ((_surf == 0 || _surf == 1) && _hp.y < 2.0) {
        float _sy2 = fract(_hp.y / 0.45);
        vec2 _c2 = floor(vec2(_wu * 9.0, _hp.y / 0.45));
        float _hh = h21(_c2 + _wid);
        float _h3 = h21(_c2 * 1.7 + _wid + 3.0);
        vec3 _goods = mix(vec3(0.62, 0.58, 0.50), vec3(0.45, 0.20, 0.16), step(0.55, _h3));
        _goods = mix(_goods, vec3(0.20, 0.28, 0.40), step(0.75, _h3));
        _goods = mix(_goods, vec3(0.70, 0.62, 0.30), step(0.9, _h3));
        _goods *= 0.7 + 0.5 * _hh;
        float _pack = step(0.08, fract(_wu * 9.0)) * step(_sy2, 0.62 + _hh * 0.25) * step(0.12, _sy2);
        _room = mix(vec3(0.25), _goods * 0.42, _pack) * mix(1.0, 0.6, _hp.z / _rd);
      }
    }
    float _cur = 0.0;
    if (!_shop && _t != 5) {
      if (_wh < 0.35) _cur = smoothstep(0.30, 0.22, abs(_l.wl.x - 0.5)) > 0.5 ? 0.0 : 1.0;
      else if (_wh < 0.55) _cur = step(1.0 - mix(0.3, 0.9, _wh2), _l.wl.y);
      else if (_wh < 0.75) _cur = 0.45;
    }
    _room = mix(_room, mix(vec3(0.80, 0.76, 0.66), vec3(0.62, 0.52, 0.42), h21(_wid + 9.0)) * 0.55, _cur);
    bool _lit = h21(_wid + 41.0) < lit_share || _shop;
    vec3 _lamp = _shop ? vec3(1.0, 0.92, 0.80) : mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.90, 1.0), step(0.75, h21(_wid + 5.0)));
    _emit = _lit ? _room * _lamp * mix(0.0, 1.85, uNight) : vec3(0.0);
    if (_shop) _emit += _room * _lamp * 0.16 * (1.0 - uNight);
    _col = _room * (1.0 - uNight * 0.8);
    // Subtle daytime sky Fresnel reflection prevents shaded north-facing windows from reading pitch black
    float _winFres = pow(1.0 - clamp(_vt.z, 0.0, 1.0), 3.0);
    vec3 _skyRef = mix(vec3(0.28, 0.34, 0.40), vec3(0.46, 0.55, 0.64), clamp(_rdir.y * 1.4 + 0.25, 0.0, 1.0));
    _col = mix(_col, _skyRef, (_shop ? 0.14 : 0.28 + 0.30 * _winFres) * (1.0 - uNight));
    _frough = 0.06 + 0.06 * h21(_wid + 2.0);
    if (_t == 5) _col = mix(_col, vec3(0.18, 0.25, 0.32), 0.52);
  }
}

if (_l.zone == 3.0 && _l.in_win < 0.5) {
  float _gtop = 0.35 + (_plinth + _fh - 0.35) * 0.70;
  if (_v > _gtop + 0.08 && _v < _plinth + _fh - 0.12 && _l.bx > 0.04 && _l.bx < 0.96) {
    _col = mix(_col, vec3(0.34, 0.34, 0.35), 0.75);
    _frough = 0.35;
  }
}

float _sc = vnoise(vec2(_u * 2.6 + _seed * 30.0, 0.0)) * 0.6 + vnoise(vec2(_u * 9.0, 1.0)) * 0.4;
float _streaks = smoothstep(0.55, 0.85, _sc) * (1.0 - clamp((_H - _v) / 6.0, 0.0, 1.0) * 0.6) * smoothstep(0.0, 1.0, _v / max(1.0, _H));
if (_l.zone == 1.0 && _l.in_win < 0.5) {
  vec2 _ws = win_size(_t);
  float _sill = (1.0 - _ws.y) * 0.55;
  float _x0 = 0.5 - _ws.x * 0.5;
  if (_l.bx > _x0 && _l.bx < 1.0 - _x0 && _l.fy < _sill) {
    float _below = (_sill - _l.fy) / max(0.05, _sill);
    _streaks = max(_streaks, (1.0 - _below) * smoothstep(0.4, 0.75, vnoise(vec2(_u * 7.0, 3.0))) * 0.9);
  }
}
vec3 _ptn = vec3(0.5, 0.5, 1.0);
float _pbrW = 0.0;
#ifdef USE_PBR_FACADE
if (_l.in_win < 0.5 && !_giant) {
  // Photo PBR detail on the wall: plaster keeps the OSM tint (luminance detail), brick takes its own colour
  // whole-facade silicate brick only; peeled patches keep the procedural red brick (reads better at street distance)
  bool _isBrick = _t == 2 && _bh > 0.45;
  int _ly = _l.zone == 0.0 ? 3 : (_isBrick ? 1 : (_t == 3 ? 2 : 0));
  float _sz = _ly == 0 ? fac_size.x : (_ly == 1 ? fac_size.y : (_ly == 2 ? fac_size.z : fac_size.w));
  vec3 _tq = vec3(vec2(_u, _v) / _sz + vec2(fract(_seed * 7.13) * 5.0, 0.0), float(_ly));
  vec3 _ta = texture(fac_alb, _tq).rgb;
  vec3 _to = texture(fac_orm, _tq).rgb;
  _ptn = texture(fac_nrm, _tq).rgb;
  vec3 _td = clamp(_ta / fac_mean[_ly], 0.0, 2.5);
  float _tl = dot(_td, vec3(0.30, 0.59, 0.11));
  if (_ly == 1) {
    // silicate (light) brick of khrushchevkas vs red brick under peeled plaster
    vec3 _brk = vec3(0.66, 0.64, 0.60) * mix(vec3(_tl), _td, 0.15);
    _col = mix(_col, _brk * (0.9 + 0.15 * _big), 0.85 * (1.0 - _peelW));
  } else if (_ly == 0) {
    _col *= mix(1.0, _tl * _tl, 0.8 * (1.0 - _peelW));
  } else {
    _col *= mix(vec3(1.0), mix(vec3(_tl), _td, _ly == 3 ? 0.6 : 0.2), 0.9);
  }
  _col *= mix(1.0, _to.r, 0.6);
  _frough = mix(_frough, _to.g, 0.7);
  _pbrW = _ly == 0 ? 0.55 : 0.9;
}
#endif
if (_l.in_win < 0.5) {
  if (_l.zone != 0.0) msPeel(_col, _ptn, vec2(_u + _seed * 40.0, _v), grime * 0.5);
  msAge(_col, vec2(_u + _seed * 40.0, _v), vWPos.y, clamp(0.25 + 0.6 * grime, 0.0, 1.0));
  _col = mix(_col, _col * vec3(0.24, 0.22, 0.20) * 2.2, _streaks * 0.45 * grime);
  float _splash = smoothstep(1.4 + _fine * 0.5, 0.0, vWPos.y);
  _col = mix(_col, _col * vec3(0.55, 0.50, 0.44), _splash * 0.7 * grime);
  _col *= 1.0 - smoothstep(1.5, 0.0, _H - _v - 0.7) * 0.15 * float(_l.zone != 2.0);
  _col *= mix(1.0, 0.82, grime * h21(vec2(_seed, 9.0)));
}

if (_giant) {
  bool _narrow = vInfo.w > 4.5;
  float _pw = _narrow ? 3.2 : 7.2;
  float _hw2 = _narrow ? 0.55 : 0.75;
  float _px = fract(_u / _pw);
  float _pil = step(min(_px, 1.0 - _px) * _pw, _hw2);
  float _top_band = step(_H - 1.8, _v);
  float _sf = _narrow ? 0.0 : step(_v, _plinth + 4.6);
  float _can = _narrow ? step(_v, _plinth + 0.9) : step(abs(_v - (_plinth + 4.9)), 0.25);
  vec2 _mg = vec2(fract(_u / 1.8), fract(_v / 2.4));
  float _mull = step(min(min(_mg.x, 1.0 - _mg.x) * 1.8, min(_mg.y, 1.0 - _mg.y) * 2.4), 0.045);
  float _floorTone = 0.85 + 0.28 * h21(vec2(floor(_u / 3.6), floor(_v / 2.4)) + _seed * 13.0);
  // Warm sky-slate architectural glazing (kills pitch-black Tron grid on TSUM/Ilbirs wings!)
  _col = mix(vec3(0.20, 0.25, 0.30) * _floorTone, vec3(0.46, 0.45, 0.43), _mull);
  _frough = mix(0.08, 0.48, _mull);
  _fmetal = 0.35;
  _emit = vec3(0.0);
  if (_sf > 0.5) {
    vec2 _sg = vec2(fract(_u / 3.6), _v);
    float _fr = clamp(step(min(_sg.x, 1.0 - _sg.x) * 3.6, 0.08) + step(_v, _plinth + 0.2), 0.0, 1.0);
    _col = mix(vec3(0.50, 0.46, 0.39), vec3(0.26, 0.25, 0.24), _fr);
    _frough = 0.24;
    _fmetal = 0.1;
    _emit = vec3(1.0, 0.86, 0.66) * (1.0 - _fr) * (0.04 + 0.45 * uNight);
  }
  if (_can > 0.5 || _top_band > 0.5 || _pil > 0.5) {
    _col = vec3(0.74, 0.71, 0.65) * (0.90 + 0.10 * _big);
    _frough = 0.68;
    _fmetal = 0.0;
    _emit = vec3(0.0);
  }
  _l.in_win = 0.0;
}

if (_l.in_win > 0.5 && _l.zone == 1.0) {
  _col *= mix(0.55, 1.0, smoothstep(0.0, 0.12, 1.0 - _l.wl.y));
}
vec2 _fpx = fwidth(vFuv);
if (!_arcade && !_giant) {   // from afar the grid is averaged over the pixel instead of shimmering
  float _ffw = smoothstep(0.16, 0.36, length(_fpx) / max(_l.bw, 1.5)), _flw = 0.0;
  if (_ffw > 0.0) {
    vec2 _ws = win_size(_t); float _x0 = 0.5 - _ws.x * 0.5, _y0 = (1.0 - _ws.y) * 0.55;
    vec3 _fc = farWall(vec2(_u - MARGIN, _v - _plinth), _fpx, _l.bw, _fh, vec4(_x0 * _l.bw, _y0 * _fh, (1.0 - _x0) * _l.bw, (_y0 + _ws.y) * _fh), _l.levels * _fh + 1.0, _t == 3 ? vec3(0.50, 0.50, 0.48) : _t == 2 && _bh > 0.45 ? vec3(0.52, 0.50, 0.46) : _plaster, _seed - floor(_seed), _L < 2.5, _flw);
    if (_l.zone == 0.0) _fc = _col;
    _col = mix(_col, _fc, _ffw); _frough = mix(_frough, 0.8, _ffw);
    _emit = mix(_emit, _flw * farLit(vec2(_l.bi, _l.fi), _seed, _fpx, _l.bw) * uNight * vec3(1.0, 0.7, 0.4) * 0.6, _ffw);
  }
}
_emit += farFill(_col, length(vViewPosition), uNight);
diffuseColor.rgb = _col;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(_frough, 0.02, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(_fmetal, 0.0, 1.0);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = _emit;')
      .replace(
        '#include <normal_fragment_maps>',
        `if (!_giant) {
  float _e = 0.03;
  float _h0 = f_relief(_u, _v, _L, _fh, _plinth, _t, _shops, _H);
  float _hu = f_relief(_u + _e, _v, _L, _fh, _plinth, _t, _shops, _H);
  float _hv = f_relief(_u, _v + _e, _L, _fh, _plinth, _t, _shops, _H);
  vec2 _g = vec2(_hu - _h0, _hv - _h0) / _e;
  float _micro = (vnoise(vec2(_u, _v) * 22.0) - 0.5) * 0.25 * float(_l.in_win < 0.5);
  vec3 _nt = normalize(vec3(-_g.x * 0.8 + _micro, -_g.y * 0.8 + _micro, 1.0));
  _nt = normalize(vec3(_nt.xy + (_ptn.xy * 2.0 - 1.0) * _pbrW, _nt.z));
  vec3 _nw = normalize(vWTan * _nt.x + vec3(0.0, 1.0, 0.0) * _nt.y + vWNorm * _nt.z);
  normal = normalize((viewMatrix * vec4(_nw, 0.0)).xyz);
}`,
      )
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = applyHeightSmog(gl_FragColor.rgb, vWPos, uSmog, uNight, uSunDir);');
  };
  return mat;
}

// 4. Roofs (rolled bitumen strips, patches, dust, puddles / ribbed metal)
export function createRoofMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  mat.customProgramCacheKey = () => 'chuy-roof';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = shared.uWetness;
    shader.uniforms.uSnow = shared.uSnow;
    shader.uniforms.uSmog = shared.uSmog;
    shader.uniforms.uNight = shared.uNight;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCol;\nvarying vec3 vWPos;\nvarying vec4 vRCol;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRCol = aCol;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${HORIZ_NORMAL_FN}\n${HEIGHT_SMOG_GLSL}\nuniform float uWetness;\nuniform float uSnow;\nuniform float uSmog;\nuniform float uNight;\nuniform vec3 uSunDir;\nvarying vec3 vWPos;\nvarying vec4 vRCol;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 _p = vWPos.xz;
vec3 _base = vRCol.rgb;
float _n = fbm(_p * 0.4);
vec3 _col = _base * (0.75 + 0.4 * _n);
float _rough = 0.9;
vec3 _nrm = vec3(0.5, 0.5, 1.0);
if (vRCol.a > 0.5) {
  float _rib = smoothstep(0.85, 1.0, abs(sin(dot(_p, vec2(0.7, 0.7)) * 12.0)));
  _col *= 0.85 + 0.2 * _rib;
  _col = mix(_col, vec3(0.45, 0.28, 0.18), smoothstep(0.6, 0.8, fbm(_p * 0.8)) * 0.5);
  _rough = 0.55;
} else {
  float _hb = h21(floor(_p / 60.0));
  vec3 _rc = mix(vec3(0.16, 0.155, 0.15), vec3(0.40, 0.38, 0.35), 0.15 + 0.45 * _hb);
  _rc = mix(_rc, vec3(0.60, 0.61, 0.62), step(0.78, _hb) * 0.8);
  _rc = mix(_rc, _base, 0.15);
  bool _ax = h21(floor(_p / 60.0) + 7.0) > 0.5;
  float _q = _ax ? _p.y : _p.x;
  float _al = _ax ? _p.x : _p.y;
  float _sf = fract(_q);
  float _seam = smoothstep(0.06, 0.0, _sf) + smoothstep(0.94, 1.0, _sf) * 0.5;
  _col = _rc * (0.9 + 0.18 * h21(vec2(floor(_q), floor(_al / 9.0)))) * (1.0 - _seam * 0.25);
  float _fresh = smoothstep(0.62, 0.66, fbm(_p * 0.12 + vec2(_hb * 31.0)));
  _col = mix(_col, vec3(0.07), _fresh * 0.85);
  _col = mix(_col, vec3(0.52, 0.48, 0.42), smoothstep(0.45, 0.8, fbm(_p * 0.6 + 11.0)) * 0.35 * (1.0 - _fresh));
  _col *= 0.92 + 0.16 * vnoise(_p * 9.0);
  float _ls = fbm(_p * 0.15 + 3.0);
  _col = mix(_col, _col * 0.6, smoothstep(0.02, 0.0, abs(_ls - 0.62)) * 0.5);
  float _pud = smoothstep(0.66, 0.7, _ls + uWetness * 0.1) * uWetness;
  _col = mix(_col, _col * 0.45, _pud);
  _rough = mix(0.85 - 0.25 * _fresh, 0.05, _pud);
  _nrm = normalize(vec3(0.0, _ax ? _seam * 0.4 : 0.0, 1.0)) * 0.5 + 0.5;
}
if (uSnow > 0.01) {
  float _rsn = smoothstep(0.18, 0.72, fbm3(_p * 0.14) * 0.6 + uSnow * 0.68) * uSnow;
  _col = mix(_col, vec3(0.87, 0.89, 0.93), _rsn);
  _rough = mix(_rough, 0.92, _rsn);
}
diffuseColor.rgb = _col;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(_rough, 0.02, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = horizNormalToView(_nrm);')
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = applyHeightSmog(gl_FragColor.rgb, vWPos, uSmog, uNight, uSunDir);');
  };
  return mat;
}

// 5. Concrete curb (with optional snow cap on horizontal top face)
// stones: kerbs built by kerb.js (uv = metres along the road, metres up the profile): metre-long stones with joints and chips
export function createCurbMaterial(concTex, shared = null, pbr = null, stones = false) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  if (pbr) mat.defines = { ...(mat.defines || {}), USE_PBR_CURB: '' };
  mat.customProgramCacheKey = () => (pbr ? 'chuy-curb-v3-pbr' : 'chuy-curb-v3') + (stones ? '-stones' : '');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.conc_tex = { value: pbr ? pbr.albedo : concTex };
    if (pbr) {
      shader.uniforms.curb_nrm = { value: pbr.normal };
      shader.uniforms.curb_orm = { value: pbr.orm };
      shader.uniforms.curb_size = { value: pbr.size };
    }
    shader.uniforms.uSnow = shared?.uSnow || { value: 0.0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nvarying vec2 vCUv;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 _cwp = vec4(transformed, 1.0);
vec3 _cn = objectNormal;
#ifdef USE_INSTANCING
_cwp = instanceMatrix * _cwp;
_cn = mat3(instanceMatrix) * _cn;
#endif
vWPos = (modelMatrix * _cwp).xyz;
vWNorm = normalize(mat3(modelMatrix) * _cn);
vCUv = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${SQUARE_GLSL}${PAVE_GLSL}\nuniform sampler2D conc_tex;\nuniform float uSnow;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nvarying vec2 vCUv;\n#ifdef USE_PBR_CURB\nuniform sampler2D curb_nrm;\nuniform sampler2D curb_orm;\nuniform float curb_size;\n#endif`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float _u = vCUv.x;
if (vWPos.y < 0.25 && inApron(vWPos.xz)) discard;
#ifdef USE_PBR_CURB
// world triplanar (no stretching on kerb tops), whiteout normal blend
vec3 _wn = normalize(vWNorm);
vec3 _bw = pow(abs(_wn), vec3(4.0));
_bw /= dot(_bw, vec3(1.0));
vec3 _cp = vWPos / curb_size;
vec3 _conc = (texture2D(conc_tex, _cp.zy).rgb * _bw.x + texture2D(conc_tex, _cp.xz).rgb * _bw.y + texture2D(conc_tex, _cp.xy).rgb * _bw.z)
  * 0.75 * (0.85 + 0.25 * fbm3(vec2(_u, vWPos.y) * 5.0));
float _crgh = texture2D(curb_orm, _cp.zy).g * _bw.x + texture2D(curb_orm, _cp.xz).g * _bw.y + texture2D(curb_orm, _cp.xy).g * _bw.z;
vec3 _tnX = texture2D(curb_nrm, _cp.zy).rgb * 2.0 - 1.0;
vec3 _tnY = texture2D(curb_nrm, _cp.xz).rgb * 2.0 - 1.0;
vec3 _tnZ = texture2D(curb_nrm, _cp.xy).rgb * 2.0 - 1.0;
_tnX = vec3(_tnX.xy + _wn.zy, abs(_tnX.z) * _wn.x);
_tnY = vec3(_tnY.xy + _wn.xz, abs(_tnY.z) * _wn.y);
_tnZ = vec3(_tnZ.xy + _wn.xy, abs(_tnZ.z) * _wn.z);
vec3 _cnw = normalize(_tnX.zyx * _bw.x + _tnY.xzy * _bw.y + _tnZ.xyz * _bw.z);
#else
vec3 _conc = texture2D(conc_tex, vec2(_u, vWPos.y) / 1.5).rgb * 0.75 * (0.85 + 0.25 * fbm3(vec2(_u, vWPos.y) * 5.0));
float _crgh = 0.85;
#endif
${stones ? `float _sx = vCUv.x + 0.35 * vnoise(vec2(floor(vCUv.x / 90.0), 3.0)), _sid = floor(_sx), _sf = fract(_sx), _aa = max(fwidth(vCUv.x), 1e-4);
float _st = h21(vec2(_sid, 17.0)), _near = 1.0 - smoothstep(0.03, 0.25, _aa);
_conc = mix(_conc, vec3(dot(_conc, vec3(0.33))), 0.5) * mix(vec3(0.74, 0.73, 0.71), vec3(1.10, 1.08, 1.03), _st);   // every stone has its own age
if (_st > 0.93) _conc *= vec3(0.70, 0.70, 0.72);                                                                  // a replaced one
float _jd = min(_sf, 1.0 - _sf), _joint = (1.0 - smoothstep(0.005, 0.009 + _aa, _jd)) * min(1.0, 0.012 / _aa + 0.25);
float _arr = smoothstep(0.045, 0.0, abs(vCUv.y - 0.175)), _chn = vnoise(vec2(vCUv.x * 7.0, vCUv.y * 22.0) + _sid);
float _chip = _arr * smoothstep(0.66, 0.74, _chn + 0.22 * smoothstep(0.12, 0.0, _jd)) * _near;
_conc = mix(_conc, vec3(0.42, 0.40, 0.37), _chip * 0.7);
_conc = mix(_conc, vec3(0.055, 0.05, 0.045), _joint);
float _tyre = smoothstep(0.62, 0.80, fbm3(vec2(vCUv.x * 0.45, vCUv.y * 9.0) + 31.0)) * smoothstep(0.20, 0.13, vCUv.y);
_conc = mix(_conc, vec3(0.045), _tyre * 0.55);
float _silt = smoothstep(0.075, 0.0, vCUv.y + (vnoise(vec2(vCUv.x * 2.2, 1.0)) - 0.5) * 0.05);
_conc = mix(_conc, vec3(0.135, 0.115, 0.09), _silt * 0.85);
_conc *= 0.86 + 0.28 * vnoise(vCUv * vec2(42.0, 60.0)) * _near + 0.14 * (1.0 - _near);` : `_conc = mix(_conc, _conc * vec3(0.6, 0.55, 0.48), smoothstep(0.12, -0.05, vWPos.y) * 0.7);`}
if (vWPos.y < 0.3 && pinkKerb(vWPos.xz)) _conc = pinkGranite(vWPos.xz + vWPos.y, floor(vWPos.x / 1.3)) * (1.0 - 0.6 * step(0.488, abs(fract(vWPos.x / 1.3) - 0.5)));
float _csn = 0.0;
if (uSnow > 0.01) {
  _csn = smoothstep(0.45, 0.85, vWNorm.y) * smoothstep(0.18, 0.72, fbm3(vWPos.xz * 0.9) * 0.55 + uSnow * 0.72) * uSnow;
  _conc = mix(_conc, vec3(0.87, 0.89, 0.93), _csn);
}
diffuseColor.rgb = _conc;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(_crgh, 0.55, 1.0), 0.93, _csn);')
      .replace('#include <normal_fragment_maps>', '#ifdef USE_PBR_CURB\nnormal = normalize((viewMatrix * vec4(normalize(mix(_cnw, _wn, _csn)), 0.0)).xyz);\n#endif');
  };
  return mat;
}

// 6. Worn road paint marking (white / yellow) with polygonOffset to eliminate Z-fighting flicker
export function createMarkingMaterial(shared, paintColor = [0.82, 0.82, 0.78]) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.0,
    transparent: true,   // worn paint lets the asphalt through
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const key = `chuy-mark-${paintColor[0].toFixed(2)}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = shared.uWetness;
    shader.uniforms.uPaint = { value: new THREE.Color(...paintColor) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uWetness;\nuniform vec3 uPaint;\nvarying vec3 vWPos;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 _p = vWPos.xz;
// how much paint is left: whole crossings fresher or older, patches driven off by wheels, grains of the stones showing through
float _age = fbm3(_p * 0.013 + 3.0), _px = 1.0 - smoothstep(14.0, 50.0, length(vWPos - cameraPosition));
vec2 _q = mat2(0.819, 0.574, -0.574, 0.819) * _p; _q += 0.22 * vec2(vnoise(_q * 2.3), vnoise(_q.yx * 2.3 + 5.0));   // turned and bent: no squares of the noise
float _left = vnoise(_q * 0.55 + 9.0) * 0.34 + fbm(_q * 1.9) * 0.34 + fbm(mat2(0.6, 0.8, -0.8, 0.6) * _q * 6.3) * 0.32;
vec2 _g = mat2(0.53, 0.848, -0.848, 0.53) * _p, _g2 = mat2(0.88, -0.475, 0.475, 0.88) * _p; float _gr = vnoise(_g2 * 43.0) + vnoise(_g * 71.0) + vnoise(_g * 27.0 + 5.0);   // three lattices at odd angles
_left += (smoothstep(0.75, 2.25, _gr) - 0.5) * 0.55 * _px + (_age - 0.5) * 0.55;
float _cov = mix(0.14, 0.80, smoothstep(0.24, 0.62, _left));
vec3 _c = uPaint * (0.70 + 0.22 * vnoise(_p * 4.0));
diffuseColor.a = _cov;
diffuseColor.rgb = _c;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.6, 0.2, uWetness);');
  };
  return mat;
}

// 7. Aryk bed
export function createArykMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.0 });
  mat.customProgramCacheKey = () => 'chuy-aryk';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${HORIZ_NORMAL_FN}\nuniform float uTime;\nvarying vec3 vWPos;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 _p = vWPos.xz;
vec3 _silt = mix(vec3(0.24, 0.21, 0.17), vec3(0.36, 0.31, 0.24), fbm(_p * 2.0));
vec4 _lv = voronoi(_p * 10.0);
float _leaf = smoothstep(0.4, 0.25, _lv.x) * step(0.45, h21(_lv.zw));
_silt = mix(_silt, mix(vec3(0.45, 0.25, 0.08), vec3(0.3, 0.2, 0.1), h21(_lv.zw + 2.0)), _leaf);
float _wet = smoothstep(0.45, 0.55, fbm(_p * 0.3) + 0.12);
diffuseColor.rgb = mix(_silt, _silt * 0.35, _wet);
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.9, 0.05, _wet);')
      .replace('#include <normal_fragment_maps>', 'normal = horizNormalToView(vec3(0.5 + (vnoise(_p * 7.0 + vec2(uTime * 0.6, 0.0)) - 0.5) * 0.15 * _wet, 0.5, 1.0));');
  };
  return mat;
}

// 8. Fountain / pond water
export function createWaterMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x0d171a, roughness: 0.03, metalness: 0.15 });
  mat.customProgramCacheKey = () => 'chuy-water';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${HORIZ_NORMAL_FN}\nuniform float uTime;\nvarying vec3 vWPos;`)
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 _wp = vWPos.xz;
float _a = vnoise(_wp * 1.6 + vec2(uTime * 0.5, uTime * 0.3));
float _b = vnoise(_wp * 3.1 - vec2(uTime * 0.4, uTime * 0.6));
normal = horizNormalToView(normalize(vec3((_a - 0.5) * 0.5, (_b - 0.5) * 0.5, 1.0)) * 0.5 + 0.5);`,
      );
  };
  return mat;
}

// 9. Foliage leaf cards — faithful port of godot/shaders/chuy/tree_leaves.gdshader
// Uses aLeafMeta (copied from glTF COLOR_0): r=crown AO, g=card random, b=wind phase, a=flex.
export function createFoliageMaterial(leafTex, shared) {
  const mat = new THREE.MeshLambertMaterial({   // leaves need no gloss: 4 % of the Chuy frame
    color: 0xffffff,
    alphaToCoverage: false, // crisp solid alpha cut prevents missing/dithered holes in canopies!
    side: THREE.DoubleSide,
  });
  const real = FX_CFG.yard, fresh = real && FX_CFG.trees;
  mat.defines = { LEAF_LIGHT: '' };   // sunlight.js
  mat.customProgramCacheKey = () => (fresh ? 'chuy-foliage-spray' : real ? 'chuy-foliage-real' : 'chuy-foliage-v3');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uAutumn = shared.uAutumn;
    shader.uniforms.uSnow = shared.uSnow;
    shader.uniforms.uSmog = shared.uSmog;
    shader.uniforms.uNight = shared.uNight;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.leaf_tex = { value: leafTex };
    shader.uniforms.dust = { value: real ? 0.10 : 0.20 };
    shader.uniforms.alpha_cut = { value: 0.48 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${NOISE_GLSL}\nattribute vec4 aLeafMeta;\nuniform float uTime;\nvarying float vTint;\nvarying float vAo;\nvarying float vCrand;\nvarying float vHgt;\nvarying vec2 vLUv;\nvarying vec3 vWPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec3 _org = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#ifdef USE_INSTANCING
_org = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
vTint = h21(_org.xz * 0.37);
vAo = aLeafMeta.r > 0.001 ? aLeafMeta.r : 0.85;
vCrand = aLeafMeta.g > 0.001 ? aLeafMeta.g : 0.5;
float _ph = aLeafMeta.b;
float _flex = aLeafMeta.a;
vHgt = transformed.y;
vLUv = uv;
float _t = uTime;
float _sway = sin(_t * 0.9 + _org.x * 0.21 + _org.z * 0.17) * 0.6 + sin(_t * 1.7 + _org.z * 0.3) * 0.3;
float _k = clamp(transformed.y / 14.0, 0.0, 1.0);
float _bob = sin(_t * 2.3 + _ph * 6.28) * 0.06 * _flex;
float _flut = sin(_t * 7.0 + _ph * 40.0 + transformed.y * 3.0) * 0.025 * _flex;
transformed.x += _sway * 0.10 * _k * _k + _bob;
transformed.z += _sway * 0.06 * _k * _k - _bob * 0.5;
transformed.y += _flut;
vec4 _lwp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
_lwp = instanceMatrix * _lwp;
#endif
vWPos = (modelMatrix * _lwp).xyz;
`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${NOISE_GLSL}\n${HEIGHT_SMOG_GLSL}\nuniform float uAutumn;\nuniform float uSnow;\nuniform float uSmog;\nuniform float uNight;\nuniform vec3 uSunDir;\nuniform sampler2D leaf_tex;\nuniform float dust;\nuniform float alpha_cut;\nvarying float vTint;\nvarying float vAo;\nvarying float vCrand;\nvarying float vHgt;\nvarying vec2 vLUv;\nvarying vec3 vWPos;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec4 _t = texture2D(leaf_tex, vLUv${fresh ? ', -0.7' : ''});
${fresh ? `// small leaves melt away in the far mips: lift alpha with the mip level, so that a crown keeps its density
vec2 _dx = dFdx(vLUv) * 2048.0, _dy = dFdy(vLUv) * 2048.0;
_t.a *= 1.0 + 0.16 * max(0.0, 0.25 * log2(max(dot(_dx, _dx) * dot(_dy, _dy), 1e-6)));
// a card seen edge-on is a feather, not a twig: it thins out
_t.a *= smoothstep(0.10, 0.42, abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))));` : ''}
if (_t.a < alpha_cut) discard;
float _cd = length(vViewPosition);
if (_cd < 60.0) {   // a card seen from its edge is a smear of stretched leaves
  vec3 _cn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  if (abs(dot(_cn, vViewPosition / _cd)) < 0.10 + 0.16 * h21(floor(vLUv * 46.0) + 2.0)) discard;
}
vec3 _c = _t.rgb;
_c *= mix(vec3(1.06, 1.0, 0.86), vec3(0.9, 1.04, 0.98), vTint) * (0.86 + vCrand * 0.26);
float _lum = dot(_c, vec3(0.3, 0.55, 0.15));${fresh ? '\n_c = mix(vec3(_lum), _c, 0.86) * vec3(0.90, 0.97, 1.0);' : ''}
float _a = clamp(uAutumn * 1.4 - 0.5 + (vTint - 0.5) * 0.7 + (vCrand - 0.5) * 0.5 + (vAo - 0.6) * 0.4, 0.0, 1.0);
vec3 _yellow = vec3(0.62, 0.50, 0.14) * (0.6 + _lum * 2.0);
vec3 _orange = vec3(0.56, 0.28, 0.07) * (0.6 + _lum * 2.0);
_c = mix(_c, mix(_yellow, _orange, step(0.7, vTint)), _a);
float _dz = dust * (0.5 + 0.5 * h21(floor(vLUv * 37.0) + vTint)) * (1.0 - clamp(vHgt / 16.0, 0.0, 1.0) * 0.6);
_c = mix(_c, vec3(0.34, 0.33, 0.27) * (0.6 + _lum * 1.6), _dz * 0.5);
float _occ = mix(${fresh ? '0.50' : real ? '0.74' : '0.56'}, 1.0, vAo);
_c *= _occ${fresh ? ' * 0.88' : ''};
vec2 _lc = floor(vLUv * 46.0);   // about one leaf of the atlas
float _lh = h21(_lc + vTint * 7.0), _lnear = 1.0 - smoothstep(0.35, 1.3, fwidth(vLUv.x * 46.0) + fwidth(vLUv.y * 46.0));
${fresh ? '' : '_c *= mix(vec3(1.0), mix(vec3(0.74, 0.80, 0.78), vec3(1.34, 1.24, 0.92), _lh), _lnear * 0.8);'}
if (uSnow > 0.01) {
  float _fsn = smoothstep(3.0, 10.5, vHgt) * uSnow * (0.45 + 0.45 * h21(floor(vLUv * 14.0) + vTint));
  _c = mix(_c, vec3(0.80, 0.84, 0.90), clamp(_fsn * 0.78, 0.0, 0.86));
}
diffuseColor.rgb = _c;
diffuseColor.a = 1.0;
`,
      )
      // the crown normals are spherical: a card seen from behind must not flip to the shade side (black shards)
      .replace('#include <normal_fragment_begin>', real
        ? '#include <normal_fragment_begin>\nnormal = normalize(normalize(vNormal) + (viewMatrix * vec4(0.0, 0.30, 0.0, 0.0)).xyz);\nnormal = normalize(normal + (vec3(h21(_lc + 3.1), h21(_lc + 9.7), h21(_lc + 5.3)) - 0.5) * 1.1 * _lnear);   // every leaf hangs at its own angle\nnonPerturbedNormal = normal;'
        : '#include <normal_fragment_begin>\nnormal = normalize(normal + (viewMatrix * vec4(0.0, 0.55, 0.0, 0.0)).xyz);')
      // a leaf is lit round the edge and lets a third of the light through, yellow-green: no black half on a crown
      .replace('#include <lights_lambert_pars_fragment>', () => THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
        /float dotNL = saturate\([^;]*;\s*vec3 irradiance = dotNL \* directLight\.color;/,
        `float _nl = dot( geometryNormal, directLight.direction );
	vec3 irradiance = directLight.color * ( saturate( _nl * 0.72 + 0.28 ) + vec3( 1.05, 1.15, 0.35 ) * 0.42 * saturate( 0.45 - _nl * 0.75 ) );`))
      // sun through the leaves when looking towards it
      .replace('#include <emissivemap_fragment>', real
        ? `float _thru = pow(max(dot(normalize(vViewPosition), -normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)), 0.0), 2.0) * (1.0 - uNight) * (1.0 - uSmog);
totalEmissiveRadiance = _c * (0.03 + (0.05 + vec3(0.055, 0.06, 0.02) * (1.0 - uSmog)) * (1.0 - uNight) + vec3(1.0, 1.05, 0.45) * _thru * 0.75 * vAo);`
        : 'totalEmissiveRadiance = _c * 0.03;')
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = applyHeightSmog(gl_FragColor.rgb, vWPos, uSmog, uNight, uSunDir);');
  };
  return mat;
}

// 9b. Bishkek whitewashed street-tree bark (ported from godot/shaders/chuy/tree_bark.gdshader — lime band to ~1.1-1.35 m!)
// Leaf shadows with sun flecks. Holes in single cards never line up across a crown, so the gaps are a function of the
// point where the sun ray lands: every card on that ray is open at once.
export function createLeafDepthMaterial(leafTex, shared) {
  const mat = new THREE.MeshDepthMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => 'chuy-leaf-depth';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSunDir = shared.uSunDir;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nvarying vec2 vHit;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 _hw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
_hw = instanceMatrix * _hw;
#endif
_hw = modelMatrix * _hw;
vHit = _hw.xz - uSunDir.xz * (_hw.y / max(uSunDir.y, 0.15));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${preciseNoise(NOISE_GLSL)}\nvarying vec2 vHit;`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
if (vnoise(vHit * 2.6) * 0.62 + vnoise(vHit * 0.75 + 7.0) * 0.38 > 0.545) discard;`);
  };
  return mat;
}

export function createBarkMaterial(barkTex, shared) {
  const mat = new THREE.MeshStandardMaterial({
    map: barkTex || null,
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const fresh = FX_CFG.yard && FX_CFG.trees;
  mat.customProgramCacheKey = () => (fresh ? 'chuy-bark-furrow' : FX_CFG.yard ? 'chuy-bark-lime-real' : 'chuy-bark-lime-v2');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = shared.uSnow;
    shader.uniforms.uSmog = shared.uSmog;
    shader.uniforms.uNight = shared.uNight;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nvarying float vWy;\nvarying float vTid;\nvarying float vLime;\nvarying vec2 vBUv;\nvarying vec3 vWPos;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 _bwp = vec4(transformed, 1.0);
vec3 _org = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#ifdef USE_INSTANCING
_bwp = instanceMatrix * _bwp;
_org = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
vWPos = (modelMatrix * _bwp).xyz;
vWy = transformed.y;
vTid = h21(_org.xz * 0.53);
// Erkindik boulevard no longer limes its trunks (photos of 2025-2026)
float _ez = _org.z, _ex = 253.0 - 0.0625 * _ez;
vLime = ${ERK_ON} && _ez > 70.0 && _ez < 1330.0 && abs(_org.x - _ex) < 24.0 ? 0.0 : 1.0;
vBUv = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${HEIGHT_SMOG_GLSL}\nuniform float uSnow;\nuniform float uSmog;\nuniform float uNight;\nuniform vec3 uSunDir;\nvarying float vWy;\nvarying float vLime;\nvarying float vTid;\nvarying vec2 vBUv;\nvarying vec3 vWPos;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
${fresh ? `// dark grey bark in long furrows (oak, karagach), paler and smoother on thin branches
vec2 _fu = vec2(vBUv.x * 23.0 + vnoise(vec2(vBUv.x * 6.0, vBUv.y * 3.4)) * 1.9, vBUv.y * 3.6);
float _fr = vnoise(_fu) * 0.65 + vnoise(_fu * vec2(2.1, 3.7) + 7.0) * 0.35, _fd = 1.0 - smoothstep(12.0, 40.0, length(vWPos - cameraPosition));
vec3 _b = mix(vec3(0.052, 0.045, 0.039), vec3(0.168, 0.150, 0.130), mix(0.5, smoothstep(0.28, 0.68, _fr), 0.35 + 0.65 * _fd)) * (0.85 + 0.35 * vTid);` : `vec3 _b = mix(vec3(dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15))), diffuseColor.rgb, 0.42) * vec3(1.75, 1.64, 1.48);   // karagach bark is grey, warm only in the furrows
_b *= 0.72 + 0.5 * vnoise(vec2(vBUv.x * 22.0, vWy * 1.7 + vTid * 9.0));`}
float _edge = 1.1 + vTid * 0.28 + (vnoise(vec2(vBUv.x * 9.0, vTid * 10.0)) - 0.5) * 0.14;
float _lime = (1.0 - smoothstep(_edge - 0.04, _edge + 0.04, vWy)) * step(${fresh ? '0.78' : '0.15'}, vTid) * (0.62 + 0.38 * vTid) * vLime;
float _worn = vnoise(vBUv * vec2(14.0, 26.0) + vTid * 5.0);
vec3 _white = mix(vec3(0.66, 0.66, 0.62), vec3(0.46, 0.44, 0.40), _worn * 0.6 + smoothstep(0.35, 0.0, vWy) * 0.45);
_white *= mix(vec3(1.0), vec3(0.60, 0.54, 0.46), smoothstep(0.34, 0.0, vWy + 0.10 * vnoise(vBUv * vec2(18.0, 3.0))) * 0.75) * (0.86 + 0.20 * vnoise(vec2(vBUv.x * 40.0, vWy * 2.0)));
vec3 _bc = mix(_b, _white, _lime * smoothstep(0.18, 0.52, _worn + 0.25));
_bc = mix(_bc, vec3(0.87, 0.89, 0.93), uSnow * smoothstep(2.5, 6.0, vWy) * 0.28 * ${FX_CFG.yard ? '0.0' : '1.0'});${FX_CFG.yard ? ' _bc *= mix(1.0, mix(0.42, 0.95, _lime), uSnow);' : ''}
if (uSnow > 0.01) { float _up = (vec4(normalize(vNormal), 0.0) * viewMatrix).y; _bc = mix(_bc, vec3(0.87, 0.89, 0.93), uSnow * smoothstep(0.30, 0.62, _up + 0.25 * (_worn - 0.5)) * smoothstep(0.6, 1.8, vWy)); }   // it lies on top of every branch
diffuseColor.rgb = _bc;`,
      )
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = applyHeightSmog(gl_FragColor.rgb, vWPos, uSmog, uNight, uSunDir);');
  };
  return mat;
}

// 10. Bishkek balconies (per-instance aSeed -> 6 styles + laundry line!)
export function createBalconyMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.7,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => 'chuy-balcony';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = shared.uNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nvarying float vSeed;\nvarying vec2 vBUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed;\nvBUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uNight;\nvarying float vSeed;\nvarying vec2 vBUv;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float _x = vBUv.x, _y = vBUv.y;
int _st = int(fract(vSeed * 5.37) * 5.99);
bool _open = _st >= 4;
float _h2 = fract(vSeed * 31.7);
vec3 _col = vec3(0.45);
float _brough = 0.7, _bmetal = 0.0;
vec3 _bemit = vec3(0.0);
float _balpha = 1.0;
float _rt = 0.40;
if (_y <= _rt) {
  if (_st == 0) _col = vec3(0.86, 0.86, 0.84);
  else if (_st == 1) {
    float _pl = step(0.92, fract(_x * 14.0));
    _col = mix(vec3(0.48, 0.40, 0.28), vec3(0.30, 0.42, 0.36), step(0.5, _h2)) * (1.0 - _pl * 0.35);
  } else if (_st == 2) { _col = vec3(0.62, 0.64, 0.66); _bmetal = 0.6; _brough = 0.4; }
  else if (_st == 3) {
    float _rib = smoothstep(0.3, 0.5, abs(fract(_x * 22.0) - 0.5));
    _col = mix(vec3(0.70, 0.20, 0.16), vec3(0.58, 0.60, 0.62), step(0.45, _h2)) * (0.8 + 0.25 * _rib);
    _bmetal = 0.4; _brough = 0.5;
  } else if (_st == 4) {
    float _bar = step(abs(fract(_x * 18.0) - 0.5), 0.07) + step(_rt - 0.03, _y) + step(_y, 0.03);
    _col = vec3(0.20, 0.20, 0.21);
    _balpha = _bar > 0.5 ? 1.0 : 0.0;
    _bmetal = 0.5;
  } else { _col = vec3(0.68, 0.66, 0.62); }
  _col *= 0.85 + 0.2 * fbm3(vec2(_x, _y) * 6.0 + vSeed * 20.0);
  _col *= 1.0 - 0.18 * smoothstep(0.5, 0.9, fbm3(vec2(_x * 12.0, _y * 2.0) + vSeed * 9.0));
} else if (_y < 0.95) {
  if (!_open) {
    float _panes = _st == 2 ? 3.0 : 2.0 + floor(_h2 * 3.0);
    float _gx = fract(_x * _panes);
    bool _fr = _gx < 0.05 || _gx > 0.95 || _y < 0.43 || _y > 0.92 || (_st != 2 && abs(_y - 0.78) < 0.012);
    if (_fr) {
      _col = _st == 1 ? vec3(0.42, 0.29, 0.18) : (_st == 2 ? vec3(0.70, 0.72, 0.74) : vec3(0.88, 0.88, 0.86));
      _brough = 0.5; _bmetal = _st == 2 ? 0.7 : 0.0;
    } else {
      _col = _st == 2 ? vec3(0.08, 0.10, 0.12) : vec3(0.10, 0.10, 0.11);
      float _junk = step(0.55, fbm3(vec2(_x * 5.0, _y * 3.0) + vSeed * 40.0)) * step(_y, 0.65);
      _col = mix(_col, vec3(0.30, 0.26, 0.22), _junk * 0.6);
      _col = mix(_col, vec3(0.62, 0.58, 0.50), step(0.7, _h2) * step(0.5, fract(_x * _panes * 0.5 + 0.25)) * 0.55);
      _brough = 0.04;
      _bemit = step(0.6, fract(vSeed * 13.1)) * vec3(1.0, 0.75, 0.45) * 0.35 * uNight;
    }
  } else {
    _balpha = 0.0;
    _col = vec3(0.1);
    float _line = step(abs(_y - 0.86), 0.006);
    float _slot = floor(_x * 7.0);
    float _hs = fract(sin(_slot * 12.9 + vSeed * 78.2) * 43758.5);
    float _cl = mix(0.18, 0.40, fract(_hs * 7.1));
    bool _cloth = _hs > 0.35 && _y < 0.86 && _y > 0.86 - _cl && abs(fract(_x * 7.0) - 0.5) < 0.38;
    if (_line > 0.5) { _balpha = 1.0; _col = vec3(0.25); }
    if (_cloth && fract(vSeed * 3.3) > 0.3) {
      _balpha = 1.0;
      float _k = fract(_hs * 3.7);
      _col = _k < 0.35 ? vec3(0.85, 0.85, 0.82) : (_k < 0.6 ? vec3(0.20, 0.30, 0.55) : (_k < 0.8 ? vec3(0.65, 0.15, 0.15) : vec3(0.30, 0.45, 0.30)));
      _col *= 0.85 + 0.15 * sin(_x * 140.0);
      _brough = 0.95;
    }
  }
}
if (_balpha < 0.5) discard;
diffuseColor.rgb = _col;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(_brough, 0.02, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(_bmetal, 0.0, 1.0);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = _bemit;');
  };
  return mat;
}

// 12. TSUM LED billboard
export function createLedScreenMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uNight: shared.uNight, uBright: { value: 1.25 }, tAds: { value: screenAtlas() } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vUp;
      void main() { vUv = uv; vUp = (modelMatrix * vec4(position, 1.0)).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uBright, uNight;
      uniform sampler2D tAds;
      varying vec2 vUv; varying float vUp;
      vec3 ad(float i, vec2 p) { return textureLod(tAds, (vec2(mod(i, 2.0), 1.0 - floor(i * 0.5)) + clamp(p, 0.004, 0.996)) * 0.5, 0.0).rgb; }
      void main() {
        const vec2 N = vec2(192.0, 240.0);
        vec2 vuv = vUv; if (dFdx(vUp) * dFdx(vUv.y) + dFdy(vUp) * dFdy(vUv.y) < 0.0) vuv.y = 1.0 - vuv.y; if (dFdx(vUv.x) < 0.0) vuv.x = 1.0 - vuv.x;   // the models lay their pictures either way up
        vec2 q = vuv * N, px = (floor(q) + 0.5) / N; float t = uTime * 0.14, i = floor(t), f = fract(t), far = smoothstep(0.35, 0.9, max(fwidth(vUv.x) * N.x, fwidth(vUv.y) * N.y));
        px = mix(px, vuv, far); vec2 z = (px - 0.5) * (1.0 - 0.05 * f) + 0.5;                                  // each picture drifts in slowly
        float w = smoothstep(0.88, 1.0, f), edge = step(px.x + 0.06 * sin(px.y * 9.0), w * 1.12 - 0.06);         // the next one is wiped over it
        vec3 col = mix(ad(mod(i, 4.0), z), ad(mod(i + 1.0, 4.0), (px - 0.5) * 1.0 + 0.5), edge);
        vec2 cell = fract(q) - 0.5; float led = mix(smoothstep(0.52, 0.28, length(cell)), 0.62, far);
        gl_FragColor = vec4(col * (0.30 + 0.70 * led) * uBright * (1.0 - 0.35 * uNight), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// 13. Road iron (manholes mode=0, storm drains mode=1) with snow edge frosting
export function createRoadIronMaterial(mode = 0, halfSize = [0.34, 0.34], shared = null) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x22201e,
    roughness: 0.7,
    metalness: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  mat.customProgramCacheKey = () => `chuy-iron-v2-${mode}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMode = { value: mode };
    shader.uniforms.uHalf = { value: new THREE.Vector2(...halfSize) };
    shader.uniforms.uSnow = shared?.uSnow || { value: 0.0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vLPos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLPos = transformed;
vec4 _wp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
_wp = instanceMatrix * _wp;
#endif
vWPos = (modelMatrix * _wp).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform int uMode;\nuniform vec2 uHalf;\nuniform float uSnow;\nvarying vec3 vWPos;\nvarying vec3 vLPos;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 _c = vLPos.xz / uHalf;
vec2 _uvl = _c * 0.5 + 0.5;
float _r = length(_c);
float _rel = 0.0, _slot = 0.0;
if (uMode == 0) {
  float _rings = step(0.5, fract(_r * 7.0));
  float _ribs = step(0.82, abs(cos(atan(_c.y, _c.x) * 8.0)));
  _rel = max(_rings * step(_r, 0.78), _ribs * step(0.2, _r) * step(_r, 0.78));
  _rel = max(_rel, step(0.86, _r) * step(_r, 0.94));
} else {
  float _sx = fract(_uvl.x * 9.0);
  _slot = step(0.25, _sx) * step(_sx, 0.75) * step(0.08, _uvl.y) * step(_uvl.y, 0.92) * step(0.06, _uvl.x) * step(_uvl.x, 0.94);
  _rel = 1.0 - _slot;
}
float _wear = fbm(vWPos.xz * 3.0);
vec3 _ic = mix(vec3(0.13, 0.12, 0.11), vec3(0.30, 0.17, 0.09), smoothstep(0.45, 0.75, _wear) * (1.0 - _rel * 0.7));
_ic = mix(_ic, vec3(0.23, 0.21, 0.20), _rel * 0.5);
vec3 _ironOut = mix(_ic, vec3(0.02), _slot);
float _isn = 0.0;
if (uSnow > 0.01) {
  _isn = clamp((smoothstep(0.45, 0.96, _r) * 0.78 + 0.25 * fbm3(vWPos.xz * 5.0)) * uSnow, 0.0, 0.85);
  _ironOut = mix(_ironOut, vec3(0.87, 0.89, 0.93), _isn);
}
diffuseColor.rgb = _ironOut;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.85, 0.35, _rel), 0.90, _isn);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = _rel * 0.6 * (1.0 - _isn);');
  };
  return mat;
}

// 14. Car body paint with metallic flakes, clearcoat, Bishkek sill dust & roof snow (supports single Mesh + InstancedMesh!)
export function createCarpaintMaterial(detailTex = null, fixedPaint = null, useInstancingColor = false, shared = null) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.30,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    map: detailTex || null,
    side: THREE.DoubleSide,
  });
  mat.userData.isCarPaint = true;
  const key = `chuy-carpaint-v4-${detailTex ? 1 : 0}-${useInstancingColor ? 1 : 0}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    let uPaintVal = new THREE.Vector4(-1, 0, 0, 0);
    if (fixedPaint) {
      const lc = new THREE.Color().setRGB(fixedPaint[0], fixedPaint[1], fixedPaint[2], THREE.SRGBColorSpace);
      uPaintVal.set(lc.r, lc.g, lc.b, fixedPaint[3] ?? 0.5);
    }
    shader.uniforms.uPaint = { value: uPaintVal };
    shader.uniforms.uDust = { value: 0.26 };
    shader.uniforms.uSnow = shared?.uSnow || { value: 0.0 };
    shader.uniforms.uNight = shared?.uNight || { value: 0.0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uPaint;\nvarying vec3 vLocal;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nvarying vec4 vPaint;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLocal = position;
vec4 _snW = vec4(transformed, 1.0);
vec3 _snN = objectNormal;
#ifdef USE_INSTANCING
_snW = instanceMatrix * _snW;
_snN = mat3(instanceMatrix) * _snN;
vPaint = vec4(instanceColor, 0.72);
#else
vPaint = uPaint.x >= 0.0 ? uPaint : vec4(0.82, 0.82, 0.80, 0.2);
#endif
vWPos = (modelMatrix * _snW).xyz;
vWNorm = normalize(mat3(modelMatrix) * _snN);
`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uDust;\nuniform float uSnow;\nuniform float uNight;\n${CAR_GLSL}\n#ifndef COAT_AO\n#define COAT_AO 1.0\n#endif\nvarying vec3 vLocal;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\nvarying vec4 vPaint;`)
      .replace(
        '#include <color_fragment>',
        '// instanceColor handled inside map_fragment',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
// instanceColor & uPaint are already linear when set via THREE.Color(..., SRGBColorSpace)
vec3 _pbase = clamp(vPaint.rgb, 0.0, 1.0);
float _mp = clamp(vPaint.a, 0.0, 1.0);
#ifdef USE_MAP
_pbase *= mix(vec3(1.0), diffuseColor.rgb, 0.55);
#endif
float _fl = 1.0 - smoothstep(1.5, 7.0, distance(cameraPosition, vWPos));
// metallic paint: bright where one looks straight at it, deep towards the edges
float _face = abs(dot(normalize(cameraPosition - vWPos), normalize(vWNorm)));
vec3 _pcol = _pbase * mix(1.0, mix(0.42, 1.18, pow(_face, 1.3)), _mp * 0.85);
float _pd = smoothstep(0.62, 0.14, vLocal.y + (fbm3(vLocal.xz * 3.0 + vLocal.y * 2.0) - 0.5) * 0.30);
_pd = min(_pd * uDust, 0.9);
_pcol = mix(_pcol, vec3(0.30, 0.26, 0.21), _pd * 0.72);
float _psn = 0.0;
if (uSnow > 0.01) {
  _psn = smoothstep(0.42, 0.82, vWNorm.y) * smoothstep(0.35, 0.68, vWPos.y) * (0.58 + 0.42 * fbm3(vWPos.xz * 2.4)) * uSnow;
  _psn = clamp(_psn, 0.0, 0.92);
  _pcol = mix(_pcol, vec3(0.87, 0.89, 0.93), _psn);
}
diffuseColor.rgb = _pcol;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(mix(mix(0.42, 0.30, _mp), 0.84, _pd), 0.92, _psn), 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(mix(0.08, 0.68, _mp) * (1.0 - _pd) * (1.0 - _psn), 0.0, 1.0);')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoatF0 = vec3(0.075);
material.clearcoat = clamp((1.0 - _pd) * (1.0 - _psn), 0.0, 1.0);
material.clearcoatRoughness = clamp(mix(0.045, 0.58, _pd), 0.045, 1.0);
#endif
`,
      )
      // flakes of aluminium under the lacquer: every one lies a little askew and flashes when it catches the sun
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (_fl * _mp > 0.02) { vec3 _fq = vLocal * 850.0; float _fw = 1.0 - smoothstep(0.35, 1.1, length(fwidth(_fq)) * 0.6);
  vec3 _fr = h33(floor(_fq) + 200.0) - 0.5, _fs = h33(floor(vLocal * 240.0) + 90.0) - 0.5; normal = normalize(normal + (_fr * 0.20 * _fw + _fs * 0.016) * _fl * _mp * (1.0 - _pd)); }`)
      // street lamps run over the body at night
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uNight > 0.01) {
  vec3 _v = normalize(vWPos - cameraPosition), _n = normalize(vWNorm), _r = reflect(_v, dot(_v, _n) > 0.0 ? -_n : _n);
  float _la = atan(_r.z, _r.x), _lp = pow(max(0.0, sin(_la * 9.0 + vWPos.x * 0.35 + vWPos.z * 0.35)), 60.0) * exp(-((_r.y - 0.24) / 0.045) * ((_r.y - 0.24) / 0.045));
  totalEmissiveRadiance += vec3(1.0, 0.70, 0.36) * _lp * uNight * 1.6 * (1.0 - _pd) * (0.25 + 0.75 * pow(1.0 - abs(dot(_v, _n)), 2.0));
}`);
    coat(shader, 'vWPos', 'vWNorm', 'COAT_AO', 'max(_pd, _psn)');
  };
  return mat;
}

// 15. Soft contact shadow quad under vehicles
export function createCarShadowMaterial(strength = 0.55) {
  return lifted(new THREE.ShaderMaterial({
    uniforms: { uStrength: { value: strength } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        vec2 q = (vUv - 0.5) * 2.0;
        float k = 1.0 - smoothstep(0.35, 1.0, length(q * vec2(1.0, 0.92)));
        gl_FragColor = vec4(0.0, 0.0, 0.0, uStrength * k);
      }
    `,
  }));
}

// 16. Car head/tail/brake lamps
export function createCarLightMaterial(color, isTail, shared) {
  return lifted(new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(...color) },
      uIsTail: { value: isTail ? 1.0 : 0.0 },
      uNight: shared.uNight,
      uBrake: { value: 0.0 },
    },
    side: THREE.DoubleSide,
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIsTail;
      uniform float uNight;
      uniform float uBrake;
      void main() {
        float e = mix(0.35 + uNight * 5.0, 0.25 + uNight * 1.6 + uBrake * 3.5, uIsTail);
        gl_FragColor = vec4(uColor * e, 1.0);
      }
    `,
  }));
}

// Light of a traffic car's headlamps on the road: a flat glow in front of it (a real spot light per car is far too dear).
// The alpha of the picture is left alone: it says how wet the road is (src/wet.js)
export function createBeamMaterial() {
  return lifted(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float w = mix(0.30, 1.0, vUv.y), x = (vUv.x - 0.5) * 2.0 / w;
        float a = exp(-3.2 * x * x) * smoothstep(1.0, 0.78, abs(vUv.x - 0.5) * 2.0) * smoothstep(0.0, 0.12, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6);
        gl_FragColor = vec4(vec3(1.0, 0.90, 0.72) * 0.55, a);
      }
    `,
  }));
}

// 17. Kyrgyz flag on the 45m Ala-Too flagpole
export function createKyrgyzFlagMaterial(shared) {
  return lifted(new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uNight: shared.uNight },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vFold;
      void main() {
        vUv = uv;
        float pin = clamp(uv.x, 0.0, 1.0);
        float phase = uTime * 3.6 + 1.35;
        float w1 = sin(uv.x * 6.2 - phase + uv.y * 2.1) * 0.62;
        float w2 = cos(uv.x * 11.5 - phase * 1.4 - uv.y * 2.8) * 0.24;
        vFold = w1 + w2;
        vec3 pos = position;
        pos.z += vFold * pow(pin, 0.85);
        pos.y -= (0.78 * pow(pin, 1.15) * (0.55 + 0.45 * uv.y)) + sin(uv.x * 5.0 - phase) * 0.18 * pin;
        pos.x -= 0.16 * pow(pin, 1.4);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying vec2 vUv;
      varying float vFold;
      void main() {
        vec2 p = (vUv - vec2(0.5)) * vec2(1.6667, 1.0);
        float r = length(p);
        float ang = atan(p.y, p.x);
        vec3 crimson = vec3(0.62, 0.032, 0.055);
        vec3 gold = vec3(0.92, 0.68, 0.04);
        float ray_tip = 0.215 + 0.095 * smoothstep(-0.2, 0.85, cos((ang + 0.09 * sin(r * 34.0)) * 40.0));
        float in_rays = (1.0 - smoothstep(ray_tip - 0.010, ray_tip + 0.010, r)) * smoothstep(0.168, 0.182, r);
        float outer_ring = smoothstep(0.175, 0.168, r) * smoothstep(0.138, 0.146, r);
        vec2 pr1 = vec2(p.x * 0.7071 - p.y * 0.7071, p.x * 0.7071 + p.y * 0.7071);
        vec2 pr2 = vec2(p.x * 0.7071 + p.y * 0.7071, -p.x * 0.7071 + p.y * 0.7071);
        float c1 = pr1.y + 0.16 * pr1.x * pr1.x;
        float c2 = pr2.y + 0.16 * pr2.x * pr2.x;
        float b1 = 0.0, b2 = 0.0;
        for (int i = -1; i <= 1; i++) {
          float off = float(i) * 0.040;
          b1 = max(b1, 1.0 - smoothstep(0.0085, 0.014, abs(c1 - off)));
          b2 = max(b2, 1.0 - smoothstep(0.0085, 0.014, abs(c2 - off)));
        }
        float tunduk = clamp(outer_ring + (b1 + b2) * (1.0 - smoothstep(0.142, 0.150, r)), 0.0, 1.0);
        float emblem = clamp(in_rays + tunduk, 0.0, 1.0);
        vec3 col = mix(crimson, gold, emblem) * clamp(0.84 + 0.28 * vFold, 0.52, 1.18);
        float uplight = (1.0 - smoothstep(0.0, 0.95, vUv.x * 0.6 + (1.0 - vUv.y) * 0.4)) * uNight;
        col += col * uplight * 0.55;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
}

// 18. Delivery target pulsing column
export function createMarkerColumnMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uTint: { value: new THREE.Color(1.0, 0.75, 0.1) },
      uFade: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTint;
      uniform float uFade;
      varying vec2 vUv;
      void main() {
        float h = vUv.y;
        float pulse = 0.75 + 0.25 * sin(uTime * 3.0);
        gl_FragColor = vec4(uTint * pulse, h * h * 0.0 + (1.0 - h) * (1.0 - h) * 0.5 * uFade);
      }
    `,
  });
}
