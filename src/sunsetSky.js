import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HAZE_GLSL } from './goldenSky.js';

// Sunset of a clear day: a low sun, an orange band round it, blue overhead, a rosy horizon on the far side and torn
// clouds lit from below. Painted once by the graphics card into an equirectangular picture. The colour on the horizon is
// the fog colour plus the same glow that fx.js gives the fog, so far streets melt into the sky.
//   disc: the sun itself, for the background only (light and reflections get it from the directional light)
//   dusk: half an hour later: the sun is gone, embers along the horizon, deep blue overhead, the first stars
export function sunsetSky(renderer, sun, fog, disc, dusk = false, W = disc ? 2048 : 512) {
  const rt = new THREE.WebGLRenderTarget(W, W / 2, { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace });
  const t = rt.texture;
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping;
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uSun: { value: sun.clone().normalize() }, uFog: { value: new THREE.Vector3(...fog) }, uDisc: { value: disc ? 1 : 0 } }, defines: dusk ? { DUSK: '' } : {},
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */ `
varying vec2 vUv; uniform vec3 uSun, uFog; uniform float uDisc;
${HAZE_GLSL}
float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float fbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 6; i++ ) { s += a * vn( p ); p = mat2( 1.62, 1.18, -1.18, 1.62 ) * p + 3.7; a *= 0.5; } return s; }
void main() {
  float u = ( vUv.x - 0.5 ) * 6.2831853, v = ( vUv.y - 0.5 ) * 3.14159265;
  vec3 d = vec3( cos( u ) * cos( v ), sin( v ), sin( u ) * cos( v ) );
  float h = max( d.y, 0.0 ), c = dot( d, uSun ), side = dot( normalize( d.xz + 1e-5 ), normalize( uSun.xz ) ) * 0.5 + 0.5;
#ifdef DUSK
  float w = pow( side, 2.5 );
  vec3 low = mix( vec3( 0.085, 0.095, 0.165 ), vec3( 0.62, 0.255, 0.085 ), w ), mid = mix( vec3( 0.050, 0.072, 0.150 ), vec3( 0.185, 0.135, 0.190 ), w ), top = vec3( 0.012, 0.026, 0.080 );
  vec3 sky = mix( mix( uFog, low, 0.6 * w ), low, smoothstep( 0.0, 0.05, h ) );
  sky = mix( sky, mid, smoothstep( 0.03, 0.24, h ) );
  sky = mix( sky, top, smoothstep( 0.14, 0.85, h ) );
#else
  vec3 low = mix( vec3( 0.47, 0.33, 0.42 ), vec3( 1.10, 0.46, 0.14 ), smoothstep( 0.25, 1.0, side ) );
  vec3 mid = mix( vec3( 0.23, 0.27, 0.45 ), vec3( 0.56, 0.37, 0.33 ), side * side ), top = vec3( 0.040, 0.098, 0.265 );
  vec3 sky = mix( uFog, low, smoothstep( 0.0, 0.07, h ) );
  sky = mix( sky, mid, smoothstep( 0.05, 0.30, h ) );
  sky = mix( sky, top, smoothstep( 0.16, 0.95, h ) );
  sky += hazeGlow( d, uSun ) * ( 1.0 + 0.5 * smoothstep( 0.0, 0.08, h ) );
#endif
  if ( d.y > 0.0 ) {
    vec2 p = d.xz / ( d.y + 0.10 ) * 1.15, s = normalize( uSun.xz );
    float n = fbm( p + 0.35 * fbm( p * 1.7 ) ), n2 = fbm( p + s * 0.16 + 0.35 * fbm( ( p + s * 0.16 ) * 1.7 ) );
    float cover = smoothstep( 0.50, 0.70, n ) * smoothstep( 0.03, 0.13, h );
    float lit = clamp( 0.5 + ( n - n2 ) * 5.0, 0.0, 1.0 ), glow = pow( max( c, 0.0 ), 3.0 );
    vec3 dark = mix( vec3( 0.20, 0.18, 0.29 ), vec3( 0.38, 0.20, 0.21 ), side ), edge = mix( vec3( 0.80, 0.42, 0.40 ), vec3( 1.60, 0.62, 0.22 ), side ) * ( 1.0 + 1.1 * glow );
#ifdef DUSK
    dark = mix( vec3( 0.022, 0.027, 0.056 ), vec3( 0.050, 0.036, 0.055 ), side ); edge = mix( vec3( 0.050, 0.054, 0.095 ), vec3( 0.52, 0.185, 0.115 ), side * side * smoothstep( 0.6, 0.1, h ) );
    vec2 sc = floor( vec2( u, v ) * 240.0 );
    sky += vec3( 0.75, 0.82, 1.0 ) * step( 0.9975, h21( sc ) ) * smoothstep( 0.45, 0.1, length( fract( vec2( u, v ) * 240.0 ) - 0.5 ) ) * ( 0.10 + 0.5 * h21( sc + 7.0 ) ) * smoothstep( 0.25, 0.7, h );
#endif
    vec3 cloud = mix( dark, edge, lit * ( 1.0 - 0.45 * smoothstep( 0.62, 0.85, n ) ) );
    sky = mix( sky, cloud, cover * 0.88 );
    float ci = smoothstep( 0.45, 0.85, fbm( vec2( dot( p, s ) * 0.7, dot( p, vec2( -s.y, s.x ) ) * 3.2 ) + 11.0 ) ) * smoothstep( 0.10, 0.35, h ) * ( 1.0 - cover );
#ifdef DUSK
    sky = mix( sky, mix( vec3( 0.06, 0.065, 0.12 ), vec3( 0.42, 0.17, 0.14 ), side * smoothstep( 0.75, 0.15, h ) ), ci * 0.35 );
#else
    sky = mix( sky, mix( vec3( 0.66, 0.37, 0.40 ), vec3( 1.25, 0.56, 0.27 ), side ), ci * 0.40 );
#endif
  }
#ifdef DUSK
  sky = mix( sky, vec3( 0.030, 0.030, 0.038 ), smoothstep( 0.0, -0.12, d.y ) );
#else
  sky = mix( sky, vec3( 0.16, 0.135, 0.12 ), smoothstep( 0.0, -0.12, d.y ) );
#endif
  sky += uDisc * vec3( 1.0, 0.70, 0.34 ) * 34.0 / ( 1.0 + exp( ( acos( clamp( c, -1.0, 1.0 ) ) - 0.0135 ) * 900.0 ) );
  gl_FragColor = vec4( sky, 1.0 );
}`,
  }));
  const was = renderer.getRenderTarget(), ac = renderer.autoClear;
  renderer.autoClear = true; renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(was); renderer.autoClear = ac;
  quad.material.dispose(); quad.dispose();
  return t;
}
