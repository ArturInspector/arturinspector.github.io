import * as THREE from 'three';
import { HAZE_GLSL } from './goldenSky.js';
import { LIFT_FN } from './terrain.js';
import { NOISE_GLSL, HEIGHT_SMOG_GLSL } from './shaders.js';

// The Ala-Too range on the southern skyline: real heights (scripts/build_mountains.py), real colour (scripts/build_mountain_colour.py,
// contains modified Copernicus Sentinel data 2026), three tiers like in life. Green
// hills right behind the city, dark blue foothills, then the snowy crest. Its depth is squeezed the way a long lens does
// it, so the crest stands as tall over the streets as people remember it.
const URL_ROOT = '/web-assets/mountains/';
const X0 = -21780, X1 = 21780, Z0 = 1288, Z1 = 41258, ZN = 9000, ZK = 3000, SQ = 0.40;   // as in build_mountains.py
const squeeze = (z) => { const t = Math.max(0, z - ZN); return Math.min(z, ZN) + SQ * t + (1 - SQ) * ZK * (1 - Math.exp(-t / ZK)); };

// Air between the eye and a slope: thin and blue, thicker near the ground. The gorge block uses it too, both stand side by side.
export const RANGE_AIR = /* glsl */ `
uniform vec3 uAir;
uniform float uAirK;
uniform vec4 uAirSun;
${HAZE_GLSL}
vec3 rangeAir(vec3 col, float dist, float y, float night, vec3 ray) {
  float d = dist * uAirK;
  float up = clamp(y / 4200.0, 0.0, 1.0);
  float thin = 1.0 - exp(-d / mix(21000.0, 52000.0, up));
  float low = (1.0 - exp(-d / 6500.0)) * exp(-max(y - 60.0, 0.0) / 210.0) * 0.95;
  vec3 blue = mix(vec3(0.17, 0.28, 0.45), vec3(0.075, 0.100, 0.180), night);
  vec3 pale = uAir;
  // a dull or hazy day: everything drowns in the colour of the air
  col = mix(col, mix(blue, pale, clamp((uAirK - 1.0) * 0.6, 0.0, 1.0)), clamp(thin * 1.35, 0.0, 0.97));
  if (uAirSun.w > 0.5) { pale += hazeGlow(ray, uAirSun.xyz); return mix(col, pale, 0.90 + 0.10 * exp(-max(y, 0.0) / 900.0)); }   // sunset: a shadow in the haze
  return mix(col, pale, low);
}
`;
// what a hill looks like from the city; n = world normal, g = 0 open grass .. 1 brush in the gullies
export const HILL_GLSL = /* glsl */ `
vec3 hillCol(float g, float n1, float tone, float autumn) {
  float dry = clamp(autumn * 1.3 - 0.16, 0.0, 1.0);
  vec3 grass = mix(mix(vec3(0.105, 0.165, 0.052), vec3(0.175, 0.195, 0.075), n1), vec3(0.30, 0.23, 0.10), dry * 0.8) * tone;
  return mix(grass, mix(vec3(0.030, 0.062, 0.030), vec3(0.11, 0.075, 0.035), dry * 0.6), g);
}
// the sun of the city stands behind the crest most of the day; a side light keeps the ribs readable
vec3 hillLight(vec3 n, vec3 sun, float night) {
  float lit = max(dot(n, normalize(vec3(sun.x, 0.42, -0.30))), 0.0);
  return mix(vec3(0.46, 0.60, 0.84), vec3(0.17, 0.22, 0.36), night) * (0.40 + 0.22 * n.y) + mix(vec3(1.42, 1.28, 1.08), vec3(0.52, 0.42, 0.50), night) * lit;
}
`;
const SKYLINE = new URLSearchParams(globalThis.location?.search || '').get('skyline') !== '0';   // the near hills give way to the foothills of skyline.js
export const airUniforms = { uAir: { value: new THREE.Color(0.47, 0.60, 0.77) }, uAirK: { value: 1 }, uAirSun: { value: new THREE.Vector4(0, 1, 0, 0) } };

function rangeMaterial(sat, relief, kind, shared) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tSat: { value: sat }, tRelief: { value: relief }, tKind: { value: kind }, ...airUniforms,
      uNight: shared.uNight, uSmog: shared.uSmog, uSnow: shared.uSnow, uAutumn: shared.uAutumn, uSunDir: shared.uSunDir,
    },
    fog: false,
    vertexShader: /* glsl */ `
      ${LIFT_FN}
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        // the range is stored 1.32 times too tall and closer than it is: give every point the angle it has in life from here.
        // In the gorge the stored size comes back, the slopes along the road are built to it.
        vec2 to = wp.xz - cameraPosition.xz;
        float zReal = ${Z0.toFixed(1)} + ${(Z1 - Z0).toFixed(1)} * uv.y, life = length(to) / (1.32 * max(length(vec2(to.x, zReal - cameraPosition.z)), 1.0));
        ${SKYLINE ? 'life *= mix(mix(0.04, 1.0, smoothstep(9500.0, 14500.0, wp.z)), 1.0, smoothstep(1500.0, 4500.0, cameraPosition.z));   // near hills: skyline.js has its own for the centre' : ''}
        wp.y = max(wp.y, 0.0) * mix(life, 1.0, smoothstep(7400.0, 9800.0, cameraPosition.z)) + min(wp.y, 0.0);
        wp.y -= terrainH(cameraPosition.xz);   // seen from higher up the range sinks
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      ${HEIGHT_SMOG_GLSL}
      ${RANGE_AIR}
      ${HILL_GLSL}
      uniform sampler2D tSat, tRelief, tKind;
      uniform float uNight, uSmog, uSnow, uAutumn;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec3 r = texture2D(tRelief, vUv).rgb;
        vec3 n = vec3(r.r * 2.0 - 1.0, 0.0, r.g * 2.0 - 1.0);
        n.y = sqrt(max(0.05, 1.0 - dot(n.xz, n.xz)));
        float y = vWorld.y, steep = 1.0 - n.y;
        float n1 = vnoise(vWorld.xz * 0.0042), n2 = vnoise(vWorld.xz * vec2(0.019, 0.034)), n3 = vnoise(vWorld.xz * 0.0013), n4 = vnoise(vWorld.xz * vec2(0.055, 0.09));
        vec3 sat = texture2D(tSat, vUv).rgb, kind = texture2D(tKind, vUv).rgb;   // colour from space; spruce, rock, lasting snow

        // what grows and lies there in July; the shade in the picture is taken out already, the light below is ours
        vec3 col = sat * 0.62 * (0.84 + 0.16 * n1 + 0.16 * n4);
        float lum = dot(sat, vec3(0.30, 0.59, 0.11)), green = smoothstep(0.004, 0.045, sat.g - max(sat.r, sat.b)) * (1.0 - kind.r);
        float dry = clamp(uAutumn * 1.3 - 0.16, 0.0, 1.0) * (1.0 - smoothstep(0.1, 0.5, uSnow));
        col = mix(col, vec3(0.92, 0.70, 0.36) * lum, green * dry * 0.85);
        col *= 1.0 - 0.22 * smoothstep(0.50, 0.68, r.b + (n2 - 0.5) * 0.25);       // brush in the gullies, finer than the picture shows
        col *= mix(vec3(1.0), vec3(0.88, 0.92, 1.0), kind.g);                       // bare rock is cooler than clay
        // snow: streaks reach far down the gullies, ribs stay bare almost to the top; in winter it covers everything
        float line = mix(3150.0, -900.0, smoothstep(0.1, 0.8, uSnow));
        float h = (y - line + (n3 - 0.5) * 700.0) / 1500.0;
        float snow = smoothstep(0.44, 0.60, r.b * 0.86 + clamp(h, -0.6, 0.62) * 0.62 + (n2 - 0.5) * 0.10 + (n4 - 0.5) * 0.14);
        snow *= mix(1.0, 0.86, smoothstep(0.35, 0.60, steep) * step(uSnow, 0.4));
        snow *= smoothstep(-1700.0, -900.0, y - line);
        snow = max(snow * (1.0 - 0.6 * kind.r), smoothstep(0.3, 0.7, kind.b));
        col = mix(col, mix(vec3(0.80, 0.85, 0.92), vec3(0.62, 0.68, 0.78), smoothstep(0.1, 0.8, uSnow)), snow);

        col *= hillLight(n, uSunDir, uNight);
        col = rangeAir(col, length(vWorld - cameraPosition), y, uNight, normalize(vWorld - cameraPosition));
        gl_FragColor = vec4(applyHeightSmog(col, vWorld, uSmog, uNight, uSunDir), 1.0);
      }
    `,
  });
}

export async function buildMountains(loadTex, shared, scene) {
  const [buf, sat, relief, kind] = await Promise.all([
    fetch(`${URL_ROOT}range.bin.gz`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }),
    loadTex(`${URL_ROOT}colour.jpg`, { srgb: true, flipY: false, repeat: false }),
    loadTex(`${URL_ROOT}relief.jpg`, { srgb: false, flipY: false, repeat: false }),
    loadTex(`${URL_ROOT}kind.jpg`, { srgb: false, flipY: false, repeat: false }),
  ]);
  const h = new Uint8Array(buf, 0, 2);   // some hosts unpack .gz on the way
  const raw = h[0] === 0x1f && h[1] === 0x8b ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf;
  const [nv, nt] = new Uint32Array(raw, 0, 2), q = new Uint16Array(raw, 8, nv * 3), at = 8 + Math.ceil((nv * 6) / 4) * 4;
  const pos = new Float32Array(nv * 3), uv = new Uint16Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    uv[i * 2] = q[i * 3]; uv[i * 2 + 1] = q[i * 3 + 1];
    pos[i * 3] = X0 + ((X1 - X0) * q[i * 3]) / 65535;
    pos[i * 3 + 1] = q[i * 3 + 2] / 10;
    pos[i * 3 + 2] = squeeze(Z0 + ((Z1 - Z0) * q[i * 3 + 1]) / 65535);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(raw, at, nt * 3), 1));
  relief.anisotropy = sat.anisotropy = 8;
  const m = new THREE.Mesh(g, rangeMaterial(sat, relief, kind, shared));
  m.name = 'AlaTooRange';
  m.renderOrder = 5;                     // almost always behind houses and trees: draw it after them
  g.computeBoundingSphere();
  g.boundingSphere.radius += 1500;       // the range sinks as the camera climbs
  m.onBeforeRender = () => {
    if (!scene.fog) return;
    airUniforms.uAir.value.copy(scene.fog.color);
    if (SKYLINE && shared.uNight.value < 0.1) { const c = airUniforms.uAir.value; c.r *= 0.96; c.g *= 1.03; c.b *= 0.985; }   // the far haze of the valley is a little greener than the air of the streets
    const sun = shared.uSunDir.value; airUniforms.uAirSun.value.set(sun.x, sun.y, sun.z, sun.y < 0.185 ? 1 : 0);
    airUniforms.uAirK.value = 2.5 * Math.max(0.6, Math.sqrt(scene.fog.density / 0.00022));   // the valley air is never clear
  };
  return m;
}
