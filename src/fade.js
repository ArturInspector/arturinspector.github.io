// Soft swap of two looks of the same thing: the new one comes up point by point exactly where the old one goes, so there is no
// jump and no hole. Every instance carries the time its change began, the shader does the rest; a thing that is not changing
// costs nothing a pixel. The idea is from almaty-3d by tokkozhin (MIT, assets/CREDITS.md). ?fade=0 = jumps, as before.
//   soften(material)     the material can dissolve; its instances have a float attribute aF:
//                        0 stands, t > 0 has been coming since t, t < 0 has been going since -t (GONE: is not there)
//   addTwin(mesh)        after its geometry and material are set
//   tick(ms)             once a frame
import * as THREE from 'three';

const OFF = typeof location !== 'undefined' && /[?&]fade=0/.test(location.search);
export const SPAN = OFF ? 0 : 0.6;                     // seconds
export const GONE = -1;
let T = 10, at = 0;                                    // starts at 10: a time is never mistaken for 0 or GONE
const now = { value: T };
export const clock = () => T;
// at most 50 ms a frame: after a slow frame the change goes on from where it was
export function tick(ms) { T += Math.min(0.05, Math.max(0, ms - at) / 1000); at = ms; now.value = T; }

const VERT = `attribute float aF;
uniform float uFadeNow;
flat varying float vFade;
`, SET = (twin) => `
	{ float fq = clamp( ( uFadeNow - abs( aF ) ) / ${Math.max(SPAN, 1e-3).toFixed(3)}, 0.0, 1.0 );
	bool rest = aF == 0.0 || fq >= 1.0, gone = rest && aF < 0.0; fq = fq * fq * ( 3.0 - 2.0 * fq );
	vFade = aF > 0.0 ? fq : - fq - 0.0001;
	if ( gone || ${twin ? 'rest' : '! rest'} ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); }
`, CUT = `
	{ float fn = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ); if ( vFade >= 0.0 ? fn >= vFade : fn < - vFade ) discard; }
`;
function fit(mat, build, key, twin) {
  mat.customProgramCacheKey = () => `${key}-${twin ? 'swap' : 'soft'}`;
  mat.onBeforeCompile = (sh, r) => {
    build.call(mat, sh, r);
    sh.uniforms.uFadeNow = now;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <project_vertex>', `#include <project_vertex>${SET(twin)}`);
    if (twin) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vFade;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${CUT}`);
  };
}
// A shader that can drop pixels makes the video card shade every hidden wall as well: a half more a frame between the panel houses.
// So the mesh itself draws only what stands still, and its twin, there for the time of a change, only what is changing.
const twins = new WeakMap();
let until = 0;
export function soften(mat) {
  if (twins.has(mat)) return mat;
  const build = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat), t = mat.clone();
  t.defines = mat.defines; twins.set(mat, t);
  fit(mat, build, key, false); fit(t, build, key, true);
  return mat;
}
export function addTwin(mesh) {
  if (OFF) return mesh;
  const t = mesh.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, twins.get(mesh.material), 0) : new THREE.Mesh(mesh.geometry, twins.get(mesh.material));
  if (mesh.isInstancedMesh) { t.instanceMatrix = mesh.instanceMatrix; Object.defineProperty(t, 'count', { get: () => mesh.count, set() {} }); }
  Object.defineProperty(t, 'visible', { configurable: true, get: () => T < until, set() {} });
  t.name = `${mesh.name}Swap`; t.receiveShadow = mesh.receiveShadow; t.frustumCulled = mesh.frustumCulled; t.matrixAutoUpdate = false; t.renderOrder = mesh.renderOrder;
  mesh.add(t);
  return mesh;
}
export const fadeAttr = (n) => new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);

// The changes that are under way. key -> { from, to, s }
export class Swaps {
  constructor() { this.m = new Map(); this.tidy = 0; }
  // from, to: anything that names a look. Turning back half way goes back from there.
  start(k, from, to, more = null) {
    const f = this.m.get(k);
    let s = T;
    if (f && T < f.s + SPAN && f.from === to) s = T - (SPAN - (T - f.s));
    const e = { from, to, s, ...more };
    this.m.set(k, e);
    this.tidy = until = Math.max(until, s + SPAN + 0.02);
    return e;
  }
  // true once when everything has come to rest: the time to take away what is gone
  rested() { if (!this.tidy || T < this.tidy) return false; this.tidy = 0; return true; }
  // forgets the finished ones
  sweep(done) { for (const [k, f] of this.m) if (T >= f.s + SPAN) { this.m.delete(k); done?.(k, f); } }
}
