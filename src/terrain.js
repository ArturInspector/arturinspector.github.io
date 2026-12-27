import * as THREE from 'three';

// Relief. The simulation stays flat (roads, physics, traffic, crowd, light and shadows all work at y = 0 of the
// ground); only the last step of the vertex shader lifts every vertex by the height of the land under it, relative
// to the land under the camera. So nothing else has to know about hills:
//   patchTerrain()       before the first material compiles
//   height / grade       the same formula in JS (car on a slope, HUD altitude)
//   liftGLSL + LIFT_FN   for own ShaderMaterials that do not include <project_vertex>
// Bishkek really climbs about 3 % from Chuy avenue to the southern microdistricts, then the Ala-Archa road gets steep.
export const CITY_ALT = 760;        // m above sea level on the Chuy avenue
const Z0 = 320, Z1 = 7700;          // the old strip is flat; from Z1 the mountain road starts
const S0 = 0.03, L0 = 700, S1 = 0.055, L1 = 900, WA = 7, WK = (2 * Math.PI) / 2300;

export function height(x, z) {
  const t = z - Z0;
  if (t <= 0) return 0;
  const f = Math.min(1, t / 1500), u = Math.max(0, z - Z1);
  return S0 * (t - L0 * (1 - Math.exp(-t / L0))) + WA * f * f * (3 - 2 * f) * Math.sin((z + 0.35 * x) * WK)
    + S1 * (u - L1 * (1 - Math.exp(-u / L1)));
}

// slope along a heading (fx, fz): metres up per metre forward
export function grade(x, z, fx, fz) {
  return (height(x + fx * 2, z + fz * 2) - height(x - fx * 2, z - fz * 2)) / 4;
}

const g = (v) => { const s = String(v); return /[.e]/.test(s) ? s : `${s}.0`; };
export const LIFT_FN = /* glsl */ `
#ifndef TERRAIN_LIFT
#define TERRAIN_LIFT
float terrainH(vec2 p) {
  float t = p.y - ${g(Z0)};
  if (t <= 0.0) return 0.0;
  float u = max(0.0, p.y - ${g(Z1)});
  return ${g(S0)} * (t - ${g(L0)} * (1.0 - exp(-t / ${g(L0)}))) + ${g(WA)} * smoothstep(0.0, 1500.0, t) * sin((p.y + 0.35 * p.x) * ${g(WK)})
    + ${g(S1)} * (u - ${g(L1)} * (1.0 - exp(-u / ${g(L1)})));
}
// view-space position -> the same point lifted by the relief
vec4 terrainLift(vec4 mv) {
  vec2 w = (mv.xyz * mat3(viewMatrix)).xz + cameraPosition.xz;
  return vec4(mv.xyz + mat3(viewMatrix)[1] * (terrainH(w) - terrainH(cameraPosition.xz)), mv.w);
}
#endif
`;

export const FLAT = THREE.ShaderChunk.project_vertex;   // shadow shaders carry this text in place of the include
let ref = 0, done = false;

export function patchTerrain() {
  if (done) return;
  done = true;
  const C = THREE.ShaderChunk;   // <common> is in both stages; viewMatrix and cameraPosition exist in both as well
  C.common = LIFT_FN + C.common;
  C.project_vertex = FLAT.replace('gl_Position = projectionMatrix * mvPosition;', '#ifdef TERRAIN_LIFT\ngl_Position = projectionMatrix * terrainLift( mvPosition );\n#else\ngl_Position = projectionMatrix * mvPosition;\n#endif');
  // shadow maps are drawn and looked up in the flat world
  for (const k of ['depth', 'distance']) THREE.ShaderLib[k].vertexShader = THREE.ShaderLib[k].vertexShader.replace('#include <project_vertex>', FLAT);
  // bounding spheres are flat too: widen them by the lift they get on screen
  const F = THREE.Frustum.prototype, was = F.intersectsSphere, s = new THREE.Sphere();
  F.intersectsSphere = function intersectsSphere(o) {
    const { x, z } = o.center;
    if (!(o.radius < 1e6)) return was.call(this, o);
    s.center.copy(o.center);
    s.radius = o.radius * (z + o.radius > Z0 ? 1.1 : 1) + Math.abs(height(x, z) - ref);
    return was.call(this, s);
  };
}

// own ShaderMaterial: gl_Position = projectionMatrix * <view-space position>
export function lifted(mat) {
  mat.vertexShader = LIFT_FN + mat.vertexShader
    .replace(/gl_Position = projectionMatrix \* modelViewMatrix \* ([^;]+);/, 'gl_Position = projectionMatrix * terrainLift(modelViewMatrix * $1);')
    .replace(/gl_Position = projectionMatrix \* (mv|mvPosition);/, 'gl_Position = projectionMatrix * terrainLift($1);');
  return mat;
}

export function camHeight() { return ref; }
export function setCamera(p) { ref = height(p.x, p.z); }
// how much higher (x, z) is drawn than its flat position, seen from the camera
export function liftAt(x, z) { return height(x, z) - ref; }

// Long triangles cannot follow a hill: an edge is split in the middle when it is longer than SPAN measured up the slope,
// so the straight line misses the relief by less than the 2.5 cm the paint lies above the road. Streets along the contour
// stay whole. The rule looks at the edge alone, so neighbours that share it split it at the same point and no cracks open.
// It must stay a plain length: no cut inside a triangle is then longer than its longest side, and the splitting ends.
// (Asking the relief itself did not: a long side could pass by chance while the cuts inside failed for ever.)
const SPAN = 48;
function bends(ax, az, bx, bz) {
  const dz = Math.abs(bz - az), d = Math.abs(bz - az + 0.35 * (bx - ax));
  return Math.max(az, bz) > Z0 && Math.max(dz, d) > SPAN;
}
export function subdivide(v, idx) {
  const V = Array.from(v), out = [], mid = new Map();
  const cut = (a, b) => bends(V[a * 2], V[a * 2 + 1], V[b * 2], V[b * 2 + 1]);
  const half = (a, b) => {
    const k = a < b ? a * 4194304 + b : b * 4194304 + a;
    let i = mid.get(k);
    if (i === undefined) { i = V.length / 2; V.push((V[a * 2] + V[b * 2]) / 2, (V[a * 2 + 1] + V[b * 2 + 1]) / 2); mid.set(k, i); }
    return i;
  };
  const st = Array.from(idx);
  while (st.length) {
    const c = st.pop(), b = st.pop(), a = st.pop(), ab = cut(a, b), bc = cut(b, c), ca = cut(c, a);
    const n = ab + bc + ca;
    if (!n) { out.push(a, b, c); continue; }
    if (n === 3) { const p = half(a, b), q = half(b, c), r = half(c, a); st.push(a, p, r, p, b, q, r, q, c, p, q, r); continue; }
    // rotate so that the first edge is split (and, with two, the second one as well)
    const [A, B, D] = n === 1 ? (ab ? [a, b, c] : bc ? [b, c, a] : [c, a, b]) : (!ca ? [a, b, c] : !ab ? [b, c, a] : [c, a, b]);
    const p = half(A, B);
    if (n === 1) st.push(A, p, D, p, B, D);
    else { const q = half(B, D); st.push(p, B, q, A, p, q, A, q, D); }
  }
  return [V, out];
}

// polyline [x0, z0, x1, z1, ...] with no piece longer than `max`
export function densify(run, max = 40) {
  const out = [run[0], run[1]];
  for (let i = 2; i < run.length; i += 2) {
    const ax = run[i - 2], az = run[i - 1], n = Math.ceil(Math.hypot(run[i] - ax, run[i + 1] - az) / max) || 1;
    for (let k = 1; k <= n; k++) out.push(ax + ((run[i] - ax) * k) / n, az + ((run[i + 1] - az) * k) / n);
  }
  return out;
}
