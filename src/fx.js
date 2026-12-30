// Optional rendering upgrades on top of look.js, each behind a flag in FX_CFG (config.js) / URL:
//   ?hdri=1  Poly Haven urban street HDRIs for image-based light and reflections only (scene.background stays)
//   ?fx=0/1  N8AO (one scene pass, normals from depth) instead of GTAO, exponential height fog, fine film grain
//   ?wet=1   wet streets after rain (handled in main.js through applyWetness)
// look.js itself is not edited: this module swaps the env textures and composer passes of a LookSystem.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FX_CFG, LOOK_CFG } from './config.js';
import { HAZE_GLSL } from './goldenSky.js';

// ------------------------------------------------------------------ height fog
// FogExp2 is distance-only. This adds an analytic exponential height fog term along the view ray
// (density d0 * exp(-k * y), integrated from the camera to the fragment), scaled with scene.fog.density so
// rain / snow / smog that thicken FogExp2 also thicken it. Must run before the first material compiles.
let fogPatched = false;
export function patchHeightFog() {
  if (fogPatched || !FX_CFG.fx) return;
  fogPatched = true;
  const { density, falloff } = FX_CFG.heightFog;
  const ref = LOOK_CFG.day.fogDensity;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogRay;');
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;',
    'vFogDepth = - mvPosition.z;\n\tvFogRay = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;');
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogRay;');
  C.fog_fragment = C.fog_fragment.replace(
    'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
    `float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		float _hfT = ${falloff.toFixed(5)} * vFogRay.y;
		float _hfI = ${density.toFixed(6)} * ( fogDensity / ${ref.toFixed(6)} ) * exp( - ${falloff.toFixed(5)} * max( cameraPosition.y, 0.0 ) )
			* length( vFogRay ) * ( abs( _hfT ) > 1e-4 ? ( 1.0 - exp( - _hfT ) ) / _hfT : 1.0 );
		fogFactor = 1.0 - ( 1.0 - fogFactor ) * exp( - _hfI );`,
  );
  // a street lamp has a hood: bright under it, little to the sides, nothing up; so the road gets its pools of light.
  // Only street lamps are point lights here
  C.lights_pars_begin = C.lights_pars_begin.replace('light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );',
    `$&
		float _hood = dot( light.direction, viewMatrix[ 1 ].xyz ); light.color *= 0.10 + 1.9 * smoothstep( 0.18, 0.80, _hood );`);
  // sunset: the haze is bright and yellow towards the sun. Any lit material knows the sun, so no new uniform is needed;
  // the glow is on only while the sun stands lower than 10 degrees (look.js, golden)
  C.lights_pars_begin += `\n#if NUM_DIR_LIGHTS > 0\n#define HAZE_SUN\n#endif\n`;
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', `varying float vFogDepth;\n${HAZE_GLSL}`);
  C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `vec3 _air = fogColor;
		#ifdef HAZE_SUN
		vec3 _sunW = ( vec4( directionalLights[ 0 ].direction, 0.0 ) * viewMatrix ).xyz;
		if ( _sunW.y < 0.185 ) _air += hazeGlow( normalize( vFogRay ), _sunW );
		#endif
		gl_FragColor.rgb = mix( gl_FragColor.rgb, _air, fogFactor );`);
}

// ------------------------------------------------------------------ HDRI env
// Evening keeps look.js's dusk sky env: the golden-hour street HDRI turned the blue dusk grey and lit the trees
// like day (frames f, 2026-12-25). It stays on disk for a later golden-hour time of day.
const HDRI = {
  day: '/web-assets/hdri/urban_street_01_1k.hdr',
  evening: null,   // '/web-assets/hdri/highway_bridge_sunset_1k.hdr'
};
const SUN_CLAMP = 24.0;   // the analytic DirectionalLight is the sun: clamp the HDRI sun so it is not counted twice

function luminanceStats(tex) {
  const { data, width, height } = tex.image;
  const get = tex.type === THREE.HalfFloatType ? (i) => THREE.DataUtils.fromHalfFloat(data[i]) : (i) => data[i];
  let sum = 0, wsum = 0, best = -1, bx = 0, by = 0;
  for (let y = 0; y < height; y += 2) {
    const w = Math.cos(((y + 0.5) / height - 0.5) * Math.PI);   // solid angle of an equirect row
    const upper = y < height / 2;   // rows from the top: the sky half lights roads and roofs, match that one
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      const l = 0.2126 * get(i) + 0.7152 * get(i + 1) + 0.0722 * get(i + 2);
      if (upper) { sum += Math.min(l, SUN_CLAMP) * w; wsum += w; }
      if (l > best) { best = l; bx = x; by = y; }
    }
  }
  return { mean: sum / wsum, sunU: (bx + 0.5) / width, sunV: 1 - (by + 0.5) / height };
}

function clampAndScale(tex, scale) {
  const { data } = tex.image;
  const half = tex.type === THREE.HalfFloatType;
  const rd = half ? (i) => THREE.DataUtils.fromHalfFloat(data[i]) : (i) => data[i];
  const wr = half ? (i, v) => { data[i] = THREE.DataUtils.toHalfFloat(v); } : (i, v) => { data[i] = v; };
  for (let i = 0; i < data.length; i += 4) {
    const r = rd(i), g = rd(i + 1), b = rd(i + 2);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const k = (l > SUN_CLAMP ? SUN_CLAMP / l : 1) * scale;
    wr(i, r * k); wr(i + 1, g * k); wr(i + 2, b * k);
  }
  tex.needsUpdate = true;
}

// Rotate the env about Y so the HDRI sun sits at the azimuth of look.js's sun (no second sun direction).
function yawToSun(stats, cfg) {
  const phiH = (stats.sunU - 0.5) * Math.PI * 2;   // equirectUv: u = atan(z, x) / 2pi + 0.5
  const az = (cfg.sunAzDeg * Math.PI) / 180;
  const phiS = Math.atan2(-Math.cos(az), Math.sin(az));   // look.js sunDir(): x = sin az, z = -cos az
  return phiH - phiS;   // three uses R(-yaw) on the lookup vector
}

export async function installHdri(look) {
  if (!FX_CFG.hdri || !look.skyDay) return;
  const loader = new HDRLoader();
  const load = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
  try {
    const yaw = { Day: 0, Evening: 0 };
    const install = async (url, cfg, key) => {
      const tex = await load(url), ref = look[`sky${key}`];
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const st = luminanceStats(tex);
      // match the clamped mean radiance of the sky look.js was tuned with, so exposure / LUT stay valid
      const target = ref?.image?.data ? luminanceStats(ref).mean : st.mean;
      clampAndScale(tex, target / Math.max(st.mean, 1e-4));
      yaw[key] = yawToSun(st, cfg);
      const env = look.pmrem.fromEquirectangular(tex).texture;
      look[`env${key}`]?.dispose?.();
      look[`env${key}`] = env;
      tex.dispose();
    };
    await install(HDRI.day, LOOK_CFG.day, 'Day');
    if (HDRI.evening) look.eveningHdri = () => install(HDRI.evening, LOOK_CFG.evening, 'Evening').catch((e) => console.warn('Evening HDRI not loaded, keeping the sky env', e));
    const origApply = look.apply.bind(look);
    look.apply = (evening) => {
      origApply(evening);
      look.scene.environmentRotation.set(0, evening ? yaw.Evening : look.frost ? 0 : yaw.Day, 0);
    };
    look.apply(look.evening);
  } catch (e) {
    console.warn('HDRI env not loaded, keeping the sky env', e);
  }
}

// ------------------------------------------------------------------ post (N8AO + grain)
const GRAIN_SHADER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmount: { value: 0.035 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAmount;
    varying vec2 vUv;
    float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      // triangular-PDF grain, strongest in mid-tones, frame-varying
      float n = h12(gl_FragCoord.xy + fract(uTime) * 1000.0) + h12(gl_FragCoord.xy * 1.37 + fract(uTime * 1.7) * 517.0) - 1.0;
      c.rgb += n * uAmount * (0.35 + 2.6 * l * (1.0 - l));
      gl_FragColor = c;
    }
  `,
};

export async function installFx(look) {
  if (!FX_CFG.fx) return;
  const { renderer, scene, camera, composer } = look;
  try {
    const { N8AOPass } = await import('/vendor/n8ao/N8AO.js');
    const dpr = renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    const ao = new N8AOPass(scene, camera, w, h);
    ao.autoDetectTransparency = false;   // its per-frame scene.traverse is too slow for this city
    ao.configuration.transparencyAware = false;
    ao.configuration.gammaCorrection = false;   // OutputPass does tone mapping + sRGB afterwards
    ao.configuration.halfRes = true;
    // n8ao 1.10's MRT shim returns the textures array from .texture; three r187 expects one texture there
    const dt = ao.depthDownsampleTarget;
    if (dt && Array.isArray(dt.texture)) Object.defineProperty(dt, 'texture', { get() { return this.textures[0]; }, configurable: true });
    ao.configuration.aoRadius = 2.6;
    ao.configuration.distanceFalloff = 1.0;
    ao.configuration.intensity = 3.0;
    ao.configuration.aoSamples = 12;
    ao.configuration.denoiseSamples = 6;
    ao.configuration.denoiseRadius = 10;
    if (look.useMsaa) ao.beautyRenderTarget.samples = new URLSearchParams(window.location.search).get('cheap') === '0' ? 4 : 2;      // the last pass (post.js) smooths edges too: four samples cost 7-11 % of the frame for nothing visible
    const origRender = ao.render.bind(ao);
    ao.render = (...args) => {
      renderer.info.reset();
      origRender(...args);
      look.perf.draws = renderer.info.render.calls;
      look.perf.tris = renderer.info.render.triangles;
    };
    const i = composer.passes.indexOf(look.renderPass);
    composer.passes.splice(i, 1, ao);
    composer.removePass(look.gtaoPass);   // GTAO re-rendered the whole scene for normals; N8AO reads depth only
    look.n8aoPass = ao;
  } catch (e) {
    console.warn('N8AO not available, keeping GTAO', e);
  }
  const grain = new ShaderPass(GRAIN_SHADER);
  grain.material.uniforms.uAmount.value = FX_CFG.grain;
  composer.addPass(grain);
  const origRender = look.render.bind(look);
  look.render = () => {
    grain.material.uniforms.uTime.value = (grain.material.uniforms.uTime.value + 0.618034) % 1.0;
    origRender();
  };
  look.grainPass = grain;
}
