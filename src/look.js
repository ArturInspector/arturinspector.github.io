import { setCamera, camHeight } from './terrain.js';
import * as THREE from 'three';
import { cityOn } from './cityLight.js';
import { smallBloom } from './cheapPixel.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LUTPass } from 'three/addons/postprocessing/LUTPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { LIGHT } from './comeback.js';
import { LITE, thinShadow } from './phoneMem.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { LOOK_CFG, FX_CFG, clamp, lerp } from './config.js';
import { RICH } from './phone.js';
import { winterSky } from './winterSky.js';
import { goldenSky } from './goldenSky.js';
import { sunsetSky } from './sunsetSky.js';
import { SunExtra } from './sunlight.js';

// Clamped 5-tap AMD Contrast-Adaptive Sharpening (CAS lite) — keeps road/facade/sign detail crisp with zero ringing
const CAS_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    sharpness: { value: 0.24 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float sharpness;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (sharpness <= 0.001) { gl_FragColor = vec4(c, 1.0); return; }
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, resolution.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, resolution.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(resolution.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(resolution.x, 0.0)).rgb;
      vec3 mn = min(c, min(min(n, s), min(e, w)));
      vec3 mx = max(c, max(max(n, s), max(e, w)));
      // Adaptive weight: pull back sharpening near already-high-contrast edges to avoid halos
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
      vec3 k = -sqrt(amp) * mix(0.06, 0.20, clamp(sharpness, 0.0, 1.0));
      vec3 outCol = (c + (n + s + e + w) * k) / max(1.0 + 4.0 * k, vec3(0.25));
      gl_FragColor = vec4(clamp(outCol, mn, mx), 1.0);
    }
  `,
};

// Exact ChuyLook.gd 3D LUT colour grade (punchy contrast & deep black floor, zero milky lift)
function curve(x) {
  x = clamp(x, 0, 1);
  const s = x * x * (3 - 2 * x);
  const y = lerp(x, s, 0.26);
  return 0.008 + y * 0.992;
}

function gradeColor(r, g, b, evening) {
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const sat = mx - mn;
  const vib = (evening ? 0.22 : 0.32) * (1 - sat);
  r = luma + (r - luma) * (1 + vib);
  g = luma + (g - luma) * (1 + vib);
  b = luma + (b - luma) * (1 + vib);
  // Bishkek dry-olive summer greens
  const green = clamp((g - Math.max(r, b)) * 3.0, 0, 1);
  r += green * 0.03;
  b -= green * 0.015;
  g -= green * 0.05;
  // Split tone: cool shadows, warm highlights
  const sh = clamp(1 - luma * 2.2, 0, 1);
  const hi = clamp((luma - 0.55) * 2.2, 0, 1);
  if (evening) {
    r += -0.010 * sh + 0.045 * hi;
    g += 0.000 * sh + 0.018 * hi;
    b += 0.035 * sh - 0.030 * hi;
  } else {
    r += -0.012 * sh + 0.022 * hi;
    g += 0.004 * sh + 0.010 * hi;
    b += 0.022 * sh - 0.022 * hi;
  }
  return [
    clamp(curve(r), 0, 1),
    clamp(curve(g), 0, 1),
    clamp(curve(b), 0, 1),
  ];
}

// a phone in winter: colours held back, shadows lifted a little, highlights rolled off instead of burnt
function gradePhone(r, g, b) {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, k = 0.86;
  const c = (x) => { x = clamp(l + (x - l) * k, 0, 1); const s = x * x * (3 - 2 * x); x = lerp(x, s, 0.16); return 0.026 + x * 0.955; };
  const sh = clamp(1 - l * 2.4, 0, 1), hi = clamp((l - 0.55) * 2.2, 0, 1);
  return [clamp(c(r) - 0.004 * sh + 0.012 * hi, 0, 1), clamp(c(g) + 0.004 * hi, 0, 1), clamp(c(b) + 0.010 * sh - 0.010 * hi, 0, 1)];
}

function buildLut3D(evening, grade = gradeColor) {
  const n = LOOK_CFG.lutSize;
  const data = new Uint8Array(n * n * n * 4);
  let idx = 0;
  for (let bi = 0; bi < n; bi++) {
    for (let gi = 0; gi < n; gi++) {
      for (let ri = 0; ri < n; ri++) {
        const [r, g, b] = grade(ri / (n - 1), gi / (n - 1), bi / (n - 1), evening);
        data[idx++] = Math.round(r * 255);
        data[idx++] = Math.round(g * 255);
        data[idx++] = Math.round(b * 255);
        data[idx++] = 255;
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, n, n, n);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

function sunDir(azDeg, elDeg) {
  const az = (azDeg * Math.PI) / 180;
  const el = (elDeg * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

async function loadEnvTex(exrUrl, hdrUrl) {
  const tryLoad = (Loader, url) =>
    new Promise((resolve, reject) => {
      new Loader().load(url, resolve, undefined, reject);
    });
  try {
    const tex = await tryLoad(HDRLoader, hdrUrl);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  } catch {
    const tex = await tryLoad(EXRLoader, exrUrl);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  }
}

// The same day sky for phones, 0.16 MB instead of 3.6: a picture and a small map of what is brighter than 2 (scripts/build_phone_sky.py),
// put together by the video card
async function loadSkyPair(renderer, name) {
  const L = new THREE.TextureLoader(), [base, gain] = await Promise.all([L.loadAsync(`${name}.webp`), L.loadAsync(`${name}_gain.webp`)]);
  for (const t of [base, gain]) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  gain.wrapS = THREE.RepeatWrapping;
  const rt = new THREE.WebGLRenderTarget(base.image.width, base.image.height, { type: THREE.HalfFloatType, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tBase: { value: base }, tGain: { value: gain }, uFog: { value: new THREE.Color(...LOOK_CFG.day.fogColor) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `precision highp float; uniform sampler2D tBase, tGain; varying vec2 vUv; uniform vec3 uFog;
void main() {
  vec3 c = min( pow( texture2D( tBase, vUv ).rgb, vec3( 2.2 ) ) * 2.0 * exp2( texture2D( tGain, vUv ).r * 16.0 ), vec3( 65000.0 ) );
  float blue = clamp( ( c.b - c.r ) / max( c.b, 1e-4 ) * 1.4 - 0.15, 0.0, 1.0 ), l = dot( c, vec3( 0.25, 0.60, 0.15 ) );   // the same as gradeSky below
  c = mix( c, vec3( c.r * 0.80 + l * 0.08, c.g * 1.10 + l * 0.04, c.b * 0.93 ), blue );
  gl_FragColor = vec4( mix( c, uFog, 1.0 - smoothstep( 0.0, 9.0, ( vUv.y - 0.5 ) * 180.0 ) ), 1.0 );
}` });
  const quad = new FullScreenQuad(mat), was = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(was);
  quad.dispose(); mat.dispose(); base.dispose(); gain.dispose();
  rt.texture.mapping = THREE.EquirectangularReflectionMapping;
  return rt.texture;
}
// three.js draws a sky off a cube with sides as high as the picture: 1024 px for a picture that has 512 px for each side. On a phone
// that was 50 MB for nothing, and 17 MB more for the picture it was made of. So: a cube of the true size, and the picture goes.
export function skyCube(renderer, tex) {
  const rt = new THREE.WebGLCubeRenderTarget(tex.image.height / 2, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, depthBuffer: false }).fromEquirectangularTexture(renderer, tex);
  tex.renderTarget?.dispose(); tex.dispose();
  return rt.texture;
}
const ENV_W = LITE ? 1024 : 2048;   // phones: a quarter of the video memory, 6 instead of 25 MB for each sky
const SKY_PAIR = ((q) => q.get('lite') === '1' && q.get('early') !== '0')(new URLSearchParams(globalThis.location?.search));

// The day sky as the eye sees it: ACES turns a pure blue into violet, and the HDRI has its own cloudy horizon that ends in a
// line above the haze. So the blue goes a little towards cyan and the lowest degrees melt into the fog colour.
function gradeSky(tex, fog) {
  const { data, width: W, height: H } = tex.image;
  if (!(data instanceof Uint16Array)) return tex;
  const rd = THREE.DataUtils.fromHalfFloat, wr = THREE.DataUtils.toHalfFloat, n = data.length / (W * H), up = tex.flipY ? 1 : -1;
  for (let j = 0; j < H; j++) {
    const el = up * ((j + 0.5) / H - 0.5) * -180, t = clamp((9 - el) / 9, 0, 1), haze = t * t * (3 - 2 * t);
    for (let i = 0; i < W; i++) {
      const q = (j * W + i) * n;
      let r = rd(data[q]), g = rd(data[q + 1]), b = rd(data[q + 2]);
      const blue = clamp((b - r) / Math.max(b, 1e-4) * 1.4 - 0.15, 0, 1), l = 0.25 * r + 0.6 * g + 0.15 * b;
      r = lerp(r, r * 0.80 + l * 0.08, blue); g = lerp(g, g * 1.10 + l * 0.04, blue); b = lerp(b, b * 0.93, blue);
      data[q] = wr(lerp(r, fog[0], haze)); data[q + 1] = wr(lerp(g, fog[1], haze)); data[q + 2] = wr(lerp(b, fog[2], haze));
    }
  }
  tex.needsUpdate = true;
  return tex;
}

export class LookSystem {
  constructor(renderer, scene, camera, sharedUniforms = null) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.shared = sharedUniforms;
    this.evening = false;
    this.wetness = 0.15;
    this.snow = 0.0;
    this.smog = 0.0;
    this.autumn = 0.0;
    this.season = 'summer';
    this.highQuality = true;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = LOOK_CFG.day.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.info.autoReset = false;

    this.perf = { draws: 0, tris: 0, totalDraws: 0, totalTris: 0, geometries: 0, textures: 0 };
    this._lastSunX = 1e9;
    this._lastSunZ = 1e9;
    this._sharedTime = { value: 0 };

    // Sun directional light (tracks player focus snapped to texel grid; tight 66m frustum = razor-sharp contact shadows!)
    this.sun = new THREE.DirectionalLight(0xffe8c7, LOOK_CFG.day.sunEnergy);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 2.0;
    const d = 66;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.camera.near = 15;
    this.sun.shadow.camera.far = 520;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    if (LITE) thinShadow(THREE, this.sun.shadow);
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.sun.shadow.autoUpdate = false;                  // render() says when
    this.sunExtra = new SunExtra(this);                  // strength of the sky light, shadows of the distance

    // Cool zenith sky fill vs warm dusty Bishkek ground bounce (crisp warm-key / cool-shade separation, never flat!)
    this.hemi = new THREE.HemisphereLight(0x8ab0e2, 0x5c4f40, 0.38);
    scene.add(this.hemi);

    this.fog = new THREE.FogExp2(0xb0c4e3, LOOK_CFG.day.fogDensity);
    scene.fog = this.fog;

    this.lutDay = buildLut3D(false);
    this.lutEvening = buildLut3D(true);
    this.lutPhone = buildLut3D(false, gradePhone);

    // Post-processing pipeline: MSAA 4x HDR Render -> half-res GTAO (solid geometry only) -> Bloom -> AgX + sRGB -> 3D LUT -> CAS lite
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = renderer.getPixelRatio();
    const rw = Math.max(1, Math.floor(w * dpr));
    const rh = Math.max(1, Math.floor(h * dpr));
    const maxSamples = renderer.capabilities.isWebGL2 ? Math.min(4, renderer.capabilities.maxSamples || 0) : 0;
    this.useMsaa = maxSamples >= 2;
    this.rt = new THREE.WebGLRenderTarget(rw, rh, {
      type: THREE.HalfFloatType,
      samples: this.useMsaa ? maxSamples : 0,
    });
    this.composer = new EffectComposer(renderer, this.rt);
    this.renderPass = new RenderPass(scene, camera);
    const origRender = this.renderPass.render.bind(this.renderPass);
    this.renderPass.render = (...args) => {
      renderer.info.reset();
      origRender(...args);
      this.perf.draws = renderer.info.render.calls;
      this.perf.tris = renderer.info.render.triangles;
    };

    // Half-res Ground-Truth Ambient Occlusion (skips alphaTest foliage cards, domes, VAT crowds & transparent quads!)
    const aoW = Math.max(1, Math.floor(rw * 0.5));
    const aoH = Math.max(1, Math.floor(rh * 0.5));
    this.aoEnabled = true;
    this.gtaoPass = new GTAOPass(
      scene,
      camera,
      aoW,
      aoH,
      undefined,
      { radius: 0.68, distanceExponent: 1.35, thickness: 1.15, scale: 1.0, samples: 8, distanceFallOff: 0.85, screenSpaceRadius: false },
      { lumaPhi: 10, depthPhi: 2.5, normalPhi: 3, radius: 6, rings: 2, samples: 8 },
    );
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.68;
    this.gtaoPass.enabled = this.aoEnabled;
    const origOverride = this.gtaoPass._overrideVisibility.bind(this.gtaoPass);
    this.gtaoPass._overrideVisibility = () => {
      origOverride();
      const cache = this.gtaoPass._visibilityCache;
      scene.traverse((obj) => {
        if (!obj.visible) return;
        if (obj === this._smogDome || obj === this._tecGroup) {
          obj.visible = false;
          cache.push(obj);
          return;
        }
        if (!obj.isMesh) return;
        const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const skip = (
          obj.name.startsWith('Peds_')
          || obj.name.startsWith('Tree')
          || m?.transparent
          || (m?.alphaTest || 0) > 0
          || m?.side === THREE.BackSide
        );
        if (skip) {
          obj.visible = false;
          cache.push(obj);
        }
      });
    };

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(aoW, aoH),
      LOOK_CFG.day.bloomStrength,
      LOOK_CFG.day.bloomRadius,
      LOOK_CFG.day.bloomThreshold,
    );
    if (new URLSearchParams(window.location.search).get('cheap') !== '0') smallBloom(this.bloomPass);
    // one NaN / Inf pixel in the HDR buffer would be blurred over most of the screen (black flashes): drop it before the bloom
    const hp = this.bloomPass.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace(/vec4 texel = texture2D\( tDiffuse, vUv \);/,
      '$& if (!all(lessThan(abs(texel), vec4(65000.0)))) texel = vec4(0.0, 0.0, 0.0, 1.0); texel.rgb *= min(1.0, 7.0 / max(max(texel.r, texel.g), max(texel.b, 0.001)));   // a glint on wet paint glows, it does not blind');
    this.outputPass = new OutputPass();
    this.lutPass = new LUTPass({ lut: this.lutDay, intensity: 1.0 });
    this.casPass = new ShaderPass(CAS_SHADER);
    this.casPass.material.uniforms.resolution.value.set(1 / rw, 1 / rh);
    this.fxaaPass = new ShaderPass(FXAAShader);
    // Only use FXAA if hardware MSAA isn't available — FXAA otherwise blurs textures!
    this.fxaaPass.enabled = !this.useMsaa;
    this.fxaaPass.material.uniforms.resolution.value.set(1 / rw, 1 / rh);

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.gtaoPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.lutPass);
    this.composer.addPass(this.casPass);
    this.composer.addPass(this.fxaaPass);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envDay = null;
    this.envEvening = null;
    this.skyDay = null;
    this.skyEvening = null;

    this._sunVec = sunDir(LOOK_CFG.day.sunAzDeg, LOOK_CFG.day.sunElDeg);
    this._rain = null;
    this._rainPos = null;
    this._dust = null;
    this._buildParticles();
  }

  // The light of a sky for all materials. Every sky is brought to one size: the size stands in the shaders, and another one makes
  // three.js build all of them anew at the first sunset, evening or snow
  reflection(sky) {
    let t = sky, rt = null;
    if (sky.image.width !== ENV_W) {
      rt = new THREE.WebGLRenderTarget(ENV_W, ENV_W / 2, { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace });
      const quad = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: sky } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = vec4( texture2D( t, vUv ).rgb, 1.0 ); }' }));
      const was = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(rt); quad.render(this.renderer); this.renderer.setRenderTarget(was);
      quad.material.dispose(); quad.dispose();
      t = rt.texture; t.mapping = THREE.EquirectangularReflectionMapping; t.wrapS = THREE.RepeatWrapping;
    }
    const env = this.pmrem.fromEquirectangular(t).texture;
    rt?.dispose();
    return env;
  }

  async loadSkies() {
    // Load lightweight 2K HDR skies first (4-5 MB vs 20 MB EXR); falls back to EXR if missing.
    const dayTex = (SKY_PAIR && await loadSkyPair(this.renderer, '/web-assets/sky/day').catch((e) => { console.warn('Phone sky not loaded', e); return null; })) || await loadEnvTex(
      '/assets/hdri/kloppenheim_06_puresky_2k.exr',
      '/assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr',
    );
    this.envDay = this.reflection(dayTex);
    this.skyDay = this._back(gradeSky(dayTex, LOOK_CFG.day.fogColor));
    this.apply(this.evening);
  }

  _back(tex) { return LITE ? skyCube(this.renderer, tex) : tex; }
  _once(tex) { const env = this.reflection(tex); if (LITE) { tex.renderTarget?.dispose(); tex.dispose(); } return env; }      // a sky painted for the reflections alone

  // The evening sky is painted with the first evening, not at the start
  loadEvening() {
    this._eveningSky ??= (async () => {
      const E = LOOK_CFG.evening, west = sunDir(E.glowAzDeg, 1);
      this.envEvening = this._once(sunsetSky(this.renderer, west, E.fogColor, false, true));
      this.skyEvening = this._back(sunsetSky(this.renderer, west, E.fogColor, false, true, 2048));
      await this.eveningHdri?.();   // fx.js
      if (this.evening) this.apply(true);
    })().catch((e) => { console.warn('Evening sky not loaded', e); this._eveningSky = null; });
    return this._eveningSky;
  }

  _buildParticles() {
    // GPU-animated rain streaks (zero CPU loop / zero buffer upload per frame!)
    const rainCount = 750;
    const rPos = new Float32Array(rainCount * 6), rTail = new Float32Array(rainCount * 2);
    for (let i = 0; i < rainCount; i++) {
      const x = (Math.random() - 0.5) * 44;
      const y = Math.random() * 20;
      const z = (Math.random() - 0.5) * 44;
      rPos[i * 6] = x; rPos[i * 6 + 1] = y; rPos[i * 6 + 2] = z;
      rPos[i * 6 + 3] = x + 0.05; rPos[i * 6 + 4] = y; rTail[i * 2 + 1] = 0.55; rPos[i * 6 + 5] = z;
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    rGeo.setAttribute('tail', new THREE.BufferAttribute(rTail, 1));   // both ends wrap together, or a drop at the seam is a 20 m line
    const rMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this._sharedTime },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute float tail;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * 22.0, 20.0) - tail;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = smoothstep(1.5, 6.0, -mv.z) * (tail > 0.0 ? 1.0 : 0.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() { gl_FragColor = vec4(0.78, 0.85, 0.92, 0.34 * vA); }
      `,
    });
    this._rain = new THREE.LineSegments(rGeo, rMat);
    this._rain.frustumCulled = false;
    this._rain.visible = false;
    this.scene.add(this._rain);

    // GPU-animated floating Bishkek dust motes with soft circular radial sprite
    const dustCount = 160;
    const dPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dPos[i * 3] = (Math.random() - 0.5) * 48;
      dPos[i * 3 + 1] = Math.random() * 9 + 0.5;
      dPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    this._dustOpacity = { value: 0.18 };
    const dMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this._sharedTime, uOpacity: this._dustOpacity },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        void main() {
          vec3 p = position;
          p.x = mod(p.x + 24.0 + uTime * 0.35, 48.0) - 24.0;
          p.y += sin(uTime * 0.6 + position.z * 0.3) * 0.25;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 1.5, 6.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          float a = smoothstep(0.5, 0.05, r);
          gl_FragColor = vec4(0.95, 0.89, 0.78, a * uOpacity);
        }
      `,
    });
    this._dust = new THREE.Points(dGeo, dMat);
    this._dust.frustumCulled = false;
    this.scene.add(this._dust);

    // GPU-animated 2,400-flake 3D wrap-box snowfall (0 CPU, 1 draw call, sinusoidal figure-8 flutter!)
    const snowCount = 2400;
    const sPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      sPos[i * 3] = (Math.random() - 0.5) * 60;
      sPos[i * 3 + 1] = Math.random() * 26;
      sPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    const sMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this._sharedTime },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        void main() {
          vec3 p = position;
          float ph = p.x * 0.71 + p.z * 0.53;
          p.y = mod(p.y - uTime * (1.8 + fract(ph * 3.1) * 1.4), 26.0);
          p.x = mod(p.x + 30.0 + sin(uTime * 0.85 + ph) * 1.6 + uTime * 0.9, 60.0) - 30.0;
          p.z = mod(p.z + 30.0 + cos(uTime * 0.70 + ph * 1.3) * 1.2 + uTime * 0.35, 60.0) - 30.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(85.0 / max(1.0, -mv.z), 1.8, 7.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          float a = smoothstep(0.5, 0.08, r);
          gl_FragColor = vec4(0.95, 0.97, 1.0, a * 0.85);
        }
      `,
    });
    this._snow = new THREE.Points(sGeo, sMat);
    this._snow.frustumCulled = false;
    this._snow.visible = false;
    this.scene.add(this._snow);

    // Bishkek winter smog inversion dome (matches real aerial photo: thick warm-ashy brown-grey band up to ~20 deg,
    // fading into muted slate-blue sky above, plus faint distant ТЭЦ smoke plume!)
    const smogDomeGeo = new THREE.SphereGeometry(8500, 32, 16);
    const smogDomeMat = new THREE.ShaderMaterial({
      uniforms: {
        uSmog: this.shared?.uSmog || { value: 0.0 },
        uNight: this.shared?.uNight || { value: 0.0 },
        uOvercast: { value: 0 },
        uSunDir: this.shared?.uSunDir || { value: new THREE.Vector3(-0.62, 0.59, 0.52) },
        uTime: this._sharedTime,
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uSmog;
        uniform float uOvercast;
        uniform float uNight;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          if (uOvercast > 0.01) {
            vec3 o = normalize(vDir);
            float n = sin(o.x * 5.0 + o.z * 3.0) * sin(o.z * 6.0 - o.x * 2.0) * 0.5 + 0.5;
            vec3 oc = mix(vec3(0.50, 0.53, 0.57), vec3(0.27, 0.30, 0.35), smoothstep(0.0, 0.7, o.y)) * (0.90 + 0.14 * n);
            gl_FragColor = vec4(mix(oc, oc * 0.10, uNight), uOvercast);
            return;
          }
          if (uSmog <= 0.01) discard;
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          // Dense horizontal blanket covering horizon -> ~16-24 deg, fading into muted slate sky above
          float band = exp(-pow(h / 0.24, 1.45));
          float upperTint = smoothstep(0.55, 0.0, h) * 0.48;
          vec3 smogCol = mix(vec3(0.41, 0.38, 0.34), vec3(0.14, 0.10, 0.07), uNight);
          vec3 slateSky = mix(vec3(0.24, 0.32, 0.44), vec3(0.05, 0.07, 0.12), uNight);
          float mie = pow(max(dot(d, normalize(uSunDir)), 0.0), 4.0);
          smogCol += mix(vec3(0.22, 0.17, 0.11), vec3(0.07, 0.03, 0.01), uNight) * mie;
          vec3 col = mix(slateSky, smogCol, clamp(band * 1.15, 0.0, 1.0));
          float alpha = clamp((band * 0.96 + upperTint * 0.55) * uSmog, 0.0, 0.97);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this._smogDome = new THREE.Mesh(smogDomeGeo, smogDomeMat);
    this._smogDome.frustumCulled = false;
    this._smogDome.renderOrder = -5;
    this._smogDome.visible = false;
    this.scene.add(this._smogDome);

    // Distant Bishkek ТЭЦ twin chimneys & drifting smoke plume melted organically into the smog blanket
    this._tecGroup = new THREE.Group();
    this._tecGroup.position.set(2450, 0, -320);
    const chimneyMat = new THREE.ShaderMaterial({
      uniforms: {
        uSmog: this.shared?.uSmog || { value: 0.0 },
        uNight: this.shared?.uNight || { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: 'varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uSmog;
        uniform float uNight;
        varying float vH;
        void main() {
          float h = clamp((vH + 170.0) / 340.0, 0.0, 1.0);
          vec3 smogCol = mix(vec3(0.42, 0.39, 0.35), vec3(0.14, 0.10, 0.07), uNight);
          vec3 towerCol = mix(vec3(0.32, 0.30, 0.28), vec3(0.08, 0.06, 0.05), uNight);
          // Fade lower stack smoothly into inversion haze so it never floats as a harsh cut-out!
          float vis = smoothstep(0.06, 0.45, h) * 0.56 * uSmog;
          vec3 col = mix(smogCol, towerCol, smoothstep(0.15, 0.85, h) * 0.55);
          if (vis < 0.01) discard;
          gl_FragColor = vec4(col, vis);
        }
      `,
    });
    const c1 = new THREE.Mesh(new THREE.CylinderGeometry(7, 16, 340, 8), chimneyMat);
    c1.position.set(0, 160, 0);
    const c2 = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 12, 260, 8), chimneyMat);
    c2.position.set(-55, 120, 46);
    const plumeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this._sharedTime, uSmog: this.shared?.uSmog || { value: 0.0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uSmog;
        varying vec2 vUv;
        void main() {
          float drift = sin(vUv.y * 4.5 - uTime * 0.22) * 0.07 * vUv.y;
          float cx = 0.5 - vUv.y * 0.36 + drift;
          float w = mix(0.025, 0.24, vUv.y);
          float core = smoothstep(w, w * 0.18, abs(vUv.x - cx));
          float fade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
          float a = core * fade * 0.38 * uSmog;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.30, 0.28, 0.26), a);
        }
      `,
    });
    const plume = new THREE.Mesh(new THREE.PlaneGeometry(820, 560), plumeMat);
    plume.position.set(-180, 560, 0);
    plume.rotation.y = Math.PI * 0.45;
    this._tecGroup.add(c1, c2, plume);
    this._tecGroup.visible = false;
    this.scene.add(this._tecGroup);
  }

  apply(evening) {
    this.evening = evening;
    const thaw = this.season === 'winter' && !this.snowfall;                  // swept and driven: wet asphalt, slush at the kerb
    if (this.shared?.uThaw) this.shared.uThaw.value = thaw ? 1 : 0;
    const golden = this.goldenNow = Boolean(this.golden && !evening && (FX_CFG.fx || RICH) && !(this.wetness > 0.45) && !this.snowfall);
    this.clearSunset = golden && this.smog < 0.3 && (this.season !== 'winter' || !LOOK_CFG.winter.flat);   // in smog the sun sinks into haze (?wsun=0: in winter too)
    const snowSunset = this.clearSunset && this.snow > 0.3;   // white ground throws the light back: less exposure, blue shade, pink sun
    const frost = this.frost = FX_CFG.yard && this.season === 'winter' && !evening && !this.snowfall && !golden;   // a clear winter day; snowfall is overcast
    const cfg = evening ? LOOK_CFG.evening : golden ? (this.clearSunset ? LOOK_CFG.sunset : LOOK_CFG.golden) : frost ? LOOK_CFG.winter : LOOK_CFG.day;
    const rainDim = (this.wetness > 0.45 || (this.snow > 0.35 && !frost && !golden)) && !evening ? 0.84 : 1.0;
    const overcast = (this.wetness > 0.45 && this.snow < 0.2) || (this.snowfall && this.snow > 0.2);
    const sunDim = overcast ? 0.22 : 1.0;   // rain, snowfall: overcast, the sun barely gets through
    const smogDim = 1.0 - this.smog * 0.14;
    this.renderer.toneMappingExposure = cfg.exposure * (golden ? (snowSunset ? 0.94 : 1.0) : frost ? 1.0 + this.snow * 0.06 : 1.0 - this.snow * (this.snowfall ? 0.10 : 0.30));
    this._sunVec = sunDir(cfg.sunAzDeg, cfg.sunElDeg); this.dull = overcast || (evening && !golden) || this.smog > 1.2;
    if (this.shared?.uSunDir) this.shared.uSunDir.value.copy(this._sunVec);
    // Seasonal sun color (crisp cool winter / golden amber autumn / neutral summer)
    let sr = cfg.sunColor[0], sg = cfg.sunColor[1], sb = cfg.sunColor[2];
    if (!evening && !frost && !golden) {
      if (this.season === 'autumn') { sr = Math.min(1, sr * 1.04); sg *= 0.94; sb *= 0.80; }
      else if (this.season === 'winter') { sr *= 0.94; sg *= 0.97; sb = Math.min(1, sb * 1.06); }
    }
    // a clear day: the sun is about five times the open shade. Clouds and smog bring the even light back
    const clear = evening || golden || frost || overcast ? 0 : 1 - Math.min(1, this.smog), C = LOOK_CFG.day.clear;
    this.renderer.toneMappingExposure *= lerp(1, C.exposure / LOOK_CFG.day.exposure, clear);
    // with the city map on (cityLight.js) the shade under trees and in yards is worked out for its place: the even darkening of all shade steps back
    this._fill = [0, 1, 2].map((i) => lerp((snowSunset ? [0.56, 0.60, 0.76] : cfg.fill || [1, 1, 1])[i], C.fill[i], clear)); this._shade();
    this.sun.color.setRGB(sr, sg, sb);
    this.sun.intensity = lerp(cfg.sunEnergy, C.sunEnergy, clear) * rainDim * smogDim * sunDim;
    this.hemi.color.setHex(evening ? 0x324166 : (this.snow > 0.35 ? 0xd0dae6 : (rainDim < 1 ? 0x94a8c0 : 0x8ab0e2)));
    this.hemi.groundColor.setHex(evening ? 0x4a3524 : (this.snow > 0.35 ? 0x929cac : 0x5c4f40));
    this.hemi.intensity = evening ? 0.34 : (this.snow > 0.35 ? 0.44 : 0.38);
    if (frost) { this.hemi.color.setHex(cfg.flat ? 0xd2d2d0 : 0xa8c4f4); this.hemi.groundColor.setHex(cfg.flat ? 0x9c948a : 0xb4b8c4); this.hemi.intensity = cfg.hemi; }
    if (golden) { this.hemi.color.setHex(0x9fb0cc); this.hemi.groundColor.setHex(this.snow > 0.35 ? 0x8d8780 : 0x5c4f40); this.hemi.intensity = 0.55; }
    if (this.clearSunset) { this.hemi.color.setHex(0x8c9fd6); this.hemi.groundColor.setHex(snowSunset ? 0xa394b4 : 0x7a5a42); this.hemi.intensity = snowSunset ? 0.34 : 0.42; }
    this.hemi.intensity *= lerp(1, C.hemi, clear);
    const smogFog = golden ? 0 : this.smog;                                  // the golden haze is smog already
    if (this.shared?.uSmog) this.shared.uSmog.value = smogFog;
    const fr = lerp(cfg.fogColor[0] * rainDim, 0.41, smogFog * 0.90);
    const fg = lerp(cfg.fogColor[1] * rainDim, 0.38, smogFog * 0.90);
    const fb = lerp(cfg.fogColor[2] * (rainDim < 1 ? 0.90 : 1.0), 0.34, smogFog * 0.90);
    this.fog.color.setRGB(fr, fg, fb);
    this.fog.density = cfg.fogDensity * (this.wetness > 0.45 ? 1.5 : 1.0) * (this.snow > 0.35 && !frost && !golden ? 2.1 : 1.0) + this.smog * 0.0012;
    this._fogBase = this.fog.density;
    this.scene.fog = this.fog;
    if (this._smogDome) {
      this._smogDome.visible = smogFog > 0.02 || overcast;
      this._smogDome.material.uniforms.uOvercast.value = overcast ? 0.96 : 0;
    }
    if (this._tecGroup) this._tecGroup.visible = smogFog > 0.25;
    this.bloomPass.strength = cfg.bloomStrength;
    this.bloomPass.threshold = cfg.bloomThreshold;
    this.bloomPass.radius = cfg.bloomRadius;
    this.lutPass.lut = evening ? this.lutEvening : (golden && !this.clearSunset) || (frost && cfg.flat) ? this.lutPhone : this.lutDay;
    if (evening && !this.skyEvening) this.loadEvening();
    this.scene.background = (evening && this.skyEvening) || this.skyDay;
    this.scene.backgroundIntensity = (evening ? 1.0 : (rainDim < 1 ? 0.80 : 1.0)) * (1.0 - this.smog * 0.28);
    this.scene.environment = (evening && this.envEvening) || this.envDay;
    this.scene.environmentIntensity = cfg.envIntensity * (1.0 - this.smog * 0.18);
    if (frost && this.skyDay) {
      if (!this.skyFrost) { this.skyFrost = this._back(winterSky(this._sunVec)); this.envFrost = this._once(winterSky(this._sunVec, cfg.flat ? 0.62 : 0.42)); }
      this.scene.background = this.skyFrost; this.scene.environment = this.envFrost;
    }
    if (this.clearSunset) {
      this.skySunset ??= this._back(sunsetSky(this.renderer, this._sunVec, cfg.fogColor, true, false, RICH ? 1024 : 2048));
      this.envSunset ??= this._once(sunsetSky(this.renderer, this._sunVec, cfg.fogColor, false));
      this.scene.background = this.skySunset; this.scene.environment = this.envSunset; this.scene.backgroundIntensity = 1;
    } else if (golden) {
      const key = this.snow > 0.3 ? 'skyGoldSnow' : 'skyGold';
      this[key] ??= this._once(goldenSky(this._sunVec, false, this.snow));
      this.scene.background = this.skyGoldBack ??= this._back(goldenSky(this._sunVec, true, 1));
      this.scene.environment = this[key]; this.scene.backgroundIntensity = 1; this.scene.environmentIntensity = cfg.envIntensity;
    }
    const d = golden ? 120 : frost ? 100 : this.highQuality ? 66 : 52, sc = this.sun.shadow.camera;   // low sun: long shadows need a wider box
    this.sun.shadow.radius = frost && !cfg.flat ? 1.1 : 2.0;   // the grain of soft edges shows on white
    if (sc.right !== d) { sc.left = sc.bottom = -d; sc.right = sc.top = d; sc.updateProjectionMatrix(); }
    this._lastSunX = 1e9;
    this.sunExtra.reset();
    if (this._dustOpacity) this._dustOpacity.value = evening ? 0.04 : 0.16;
  }

  setGolden(on) { this.golden = Boolean(on); this.apply(this.evening); }

  setSeason(season) {
    this.season = season;
    this.autumn = season === 'autumn' ? 1.0 : (season === 'winter' ? 0.18 : 0.0);
    if (this.shared?.uAutumn) this.shared.uAutumn.value = this.autumn;
    this.apply(this.evening);
  }

  setWetness(w) {
    this.wetness = w;
    if (this._rain) this._rain.visible = w > 0.45 && this.snow < 0.2;
    if (this._dust) this._dust.visible = w < 0.45 && this.snow < 0.2;
    this.apply(this.evening);
  }

  setSnow(s) {
    this.snow = s;
    if (this._snow) this._snow.visible = s > 0.05 && this.snowfall;
    if (this._rain) this._rain.visible = this.wetness > 0.45 && s < 0.2;
    if (this._dust) this._dust.visible = this.wetness < 0.45 && s < 0.2;
    this.apply(this.evening);
  }

  setSmog(s) {
    this.smog = s;
    this.apply(this.evening);
  }

  setAO(on) {
    this.aoEnabled = Boolean(on);
    if (this.gtaoPass) this.gtaoPass.enabled = this.aoEnabled && this.highQuality;
  }

  setQuality(high) {
    this.highQuality = high;
    const dpr = Math.min(window.devicePixelRatio || 1, LIGHT ? (high ? 1 : 1.25) : 2.0);   // phones too: a canvas smaller than the screen is stretched by the browser into soap
    if (!high && this.useMsaa) for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) { rt.samples = 2; rt.dispose(); }
    this.renderer.setPixelRatio(dpr);
    if (this.gtaoPass) this.gtaoPass.enabled = this.aoEnabled && high;
    if (this.casPass) this.casPass.enabled = high;
    this.fxaaPass.enabled = !this.useMsaa && high;
    const d = high ? 66 : 52;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.camera.updateProjectionMatrix();
    this.resize(window.innerWidth, window.innerHeight);
  }

  // among the low houses of the suburbs the city map finds open sky everywhere: there the even darkening comes back (openLand: 0 city, 1 suburb)
  _shade(open = this._open || 0) {
    const known = cityOn.yes ? 0.7 * (1 - open) : 0; this._open = open;
    this.sunExtra.fill(this._fill.map((f) => f + (1 - f) * known));
  }

  update(dt, focusPos) {
    this._sharedTime.value += dt;
    const open = this.openLand?.(focusPos.x, focusPos.z) ?? 0; if (Math.abs(open - (this._open || 0)) > 0.01) this._shade(open);
    // mountain air: the higher the camera, the further one sees
    this.fog.density = this._fogBase * (1 - 0.62 * Math.min(1, Math.max(0, camHeight() - 190 + this.camera.position.y * 0.5) / 260));
    this.sunExtra.follow(focusPos.x, focusPos.z, this._sunVec); this.sunExtra.drift(this.dull ? 0 : this.season === 'winter' ? 0.3 : 0.42);
    // Snap shadow target to exact shadow-map texel step so edges NEVER swim or shimmer!
    const frustumW = this.sun.shadow.camera.right - this.sun.shadow.camera.left;
    const texelStep = this.shadowGrid || Math.max(0.05, frustumW / this.sun.shadow.mapSize.x) * 8;
    const sx = Math.round(focusPos.x / texelStep) * texelStep;
    const sz = Math.round(focusPos.z / texelStep) * texelStep;
    if (sx !== this._lastSunX || sz !== this._lastSunZ) {
      this._lastSunX = sx;
      this._lastSunZ = sz;
      this.sun.target.position.set(sx, 0, sz);
      this.sun.position.set(
        sx + this._sunVec.x * 260,
        this._sunVec.y * 260,
        sz + this._sunVec.z * 260,
      );
      this.sun.target.updateMatrixWorld();
    }

    if (this._rain && this._rain.visible) this._rain.position.set(focusPos.x, 0, focusPos.z);
    if (this._dust && this._dust.visible) this._dust.position.set(focusPos.x, 0, focusPos.z);
    if (this._snow && this._snow.visible) this._snow.position.set(focusPos.x, 0, focusPos.z);
    if (this._smogDome && this._smogDome.visible) this._smogDome.position.set(this.camera.position.x, 0, this.camera.position.z);
  }

  resize(w, h) {
    const dpr = this.renderer.getPixelRatio();
    const rw = Math.max(1, Math.floor(w * dpr));
    const rh = Math.max(1, Math.floor(h * dpr));
    const halfW = Math.max(1, Math.floor(rw * 0.5));
    const halfH = Math.max(1, Math.floor(rh * 0.5));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    // 3D resolution (post.js governor); the canvas keeps the full one. Phones and «Быстро» start from 1.3 megapixels at most.
    // Whole pixels only: a buffer of 2488.32 points shifts every sample of the last pass a little, and the picture blurs
    const most = this.highQuality ? 1 : Math.sqrt(1.3e6 / (rw * rh)), k = this.pixelScale = (this.renderScale || 1) * (most > 0.9 ? 1 : most);
    this.composer.setPixelRatio(1);
    this.composer.setSize(Math.max(1, Math.round(rw * k)), Math.max(1, Math.round(rh * k)));
    if (this.gtaoPass) this.gtaoPass.setSize(halfW, halfH);
    if (this.casPass) this.casPass.material.uniforms.resolution.value.set(1 / rw, 1 / rh);
    if (this.fxaaPass) this.fxaaPass.material.uniforms.resolution.value.set(1 / rw, 1 / rh);
  }

  render() {
    setCamera(this.camera.position);
    // sun shadows every second frame (shadowEvery: every third on the weakest rung of autoQuality.js): the matrix moves together
    // with the map, so nothing swims
    this._shadowN = ((this._shadowN || 0) + 1) % Math.max(2, this.shadowEvery || 2);
    this._shadowTick = this._shadowN === 0;
    const sm = this.renderer.shadowMap;
    sm.autoUpdate = false;
    const near = this.sun.shadow.needsUpdate = this._shadowTick || Boolean(this.shadowEveryFrame);
    const far = (!this._shadowTick || !this._farOnce) && this.sunExtra.begin();   // the city-wide map: rarely, and in a frame when the near one rests
    if (far) this._farOnce = true;
    if (near || far) sm.needsUpdate = true;
    this.composer.render();
    if (far) this.sunExtra.end();
    this.perf.totalDraws = this.renderer.info.render.calls;
    this.perf.totalTris = this.renderer.info.render.triangles;
    this.perf.geometries = this.renderer.info.memory.geometries;
    this.perf.textures = this.renderer.info.memory.textures;
  }

  dispose() {
    this.gtaoPass?.dispose();
    this.rt?.dispose();
    this.lutDay?.dispose();
    this.lutEvening?.dispose();
    this.envDay?.dispose();
    this.envEvening?.dispose();
    this.skyDay?.dispose();
    this.skyEvening?.dispose();
    this.pmrem?.dispose();
    this._rain?.geometry?.dispose();
    this._rain?.material?.dispose();
    this._dust?.geometry?.dispose();
    this._dust?.material?.dispose();
  }
}
