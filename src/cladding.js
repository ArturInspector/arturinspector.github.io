// Stone, panels and sheet metal of the landmarks, sharp at any distance. No textures: slabs, joints, bevels and grain are worked
// out from metres on the wall, every layer fades out before it gets finer than a pixel. What was learnt from the breakdowns of
// other games: a joint is never thinner than a pixel but gets paler (three/examples/jsm/generators/city), the bevel lives in the
// normal and not in the mesh, every slab has its own gloss, and night light is worked out in the wall itself instead of lamps.
import * as THREE from 'three';
import { worldMat } from './alatoo.js';

const hash = (t) => { let q = 7; for (let i = 0; i < t.length; i++) q = (q * 31 + t.charCodeAt(i)) | 0; return `${t.length}-${q}`; };

const HEAD = `
uniform vec4 uClad1, uClad2, uClad3, uClad4; uniform vec3 uTone0, uTone1, uTone2;
varying vec2 vS;
vec3 cN = vec3(0.0, 1.0, 0.0); float cRough = 0.7;
float cJoint(float d, float j, float px) { float w = max(px, j); return (1.0 - smoothstep(w - px, w + px, d)) * min(1.0, j / w); }`;

/**
 * w, h: slab in metres; shift: how far each course slides (0 = joints in line, 'rnd' = at random); joint: half its width
 * tones: [dark, light, rare]; grain: 0 = painted metal .. 1 = granite; gloss: [smooth, rough]; tilt: slabs not quite in one plane
 * streak: rain on the wall; foot: height of the dirty foot; attr: metres come with the mesh (aS), for curved things
 * The numbers are uniforms: two claddings with the same `code` and `glow` share a shader, however different they look.
 * pars, uniforms: what `glow` and `code` need besides
 * glow: GLSL, light of the evening on the point vW with the normal cN; code: GLSL after everything else (c = colour)
 */
export function clad(shared, key, o = {}, params = {}) {
  const { w = 1.2, h = 0.6, shift = 0.5, joint = 0.0025, bevel = 0.008, dark = 0.5, tones = [0x9a9a96, 0xb4b3ad, 0x7e7e7b], rare = 0.05, grain = 0.5, gloss = [0.45, 0.7], tilt = 0.012, streak = 0.4, foot = 0.8, y0 = 0.15, attr = false, glow = '', code = '', bounce = 0.06, pars = '', uniforms = {} } = o;
  const V4 = (...v) => ({ value: new THREE.Vector4(...v) }), C3 = (hex) => ({ value: new THREE.Color(hex) }), rows = shift === 'rnd';
  const m = worldMat(shared, `clad-${hash([attr, rows, glow, code, pars].join('|'))}`, { roughness: 0.6, vertexColors: true, ...params }, `
vec3 wN = normalize(vWN) * (gl_FrontFacing ? 1.0 : -1.0), T, B; vec2 P; float wall = 1.0 - step(0.72, abs(wN.y));
${attr ? `P = vS; { vec3 px = dFdx(vW), py = dFdy(vW); vec2 sx = dFdx(vS), sy = dFdy(vS); float s = sign(sx.x * sy.y - sy.x * sx.y + 1e-12); T = normalize((px * sy.y - py * sx.y) * s + 1e-9); B = normalize((py * sx.x - px * sy.x) * s + 1e-9); }`
    : `if (wall > 0.5) { T = normalize(vec3(wN.z, 0.0, -wN.x) + 1e-6); B = normalize(cross(wN, T)); P = vec2(dot(vW, T), vW.y / max(0.35, B.y)); } else { T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 0.0, 1.0); P = vW.xz; }`}
vec2 fw = max(abs(dFdx(P)), abs(dFdy(P))); float a = max(fw.x, fw.y);
vec2 S = uClad1.xy; vec2 q = P / S; float row = floor(q.y); q.x += ${rows ? 'h21(vec2(mod(row, 211.0), 5.0))' : 'row * uClad1.z'};
vec2 id = mod(floor(q), 211.0), fr = fract(q), L8 = mod(P, 8.0), L16 = mod(P, 16.0);   // small numbers for the hashes, a kilometre from the origin they run out of digits
vec2 e = min(fr, 1.0 - fr) * S; float k = h21(id * 1.7 + 3.1), k2 = h21(id + 19.3), near = 1.0 - smoothstep(0.22, 0.9, a / min(S.x, S.y));
vec3 c = mix(uTone0, uTone1, smoothstep(0.05, 0.95, k)); c = mix(c, uTone2, step(k2, uClad2.x));
c = mix(mix(uTone0, uTone1, 0.5), c, near);
float s1 = 1.0 - smoothstep(0.006, 0.022, a), s2 = 1.0 - smoothstep(0.0024, 0.008, a), s3 = 1.0 - smoothstep(0.0011, 0.0036, a), g1 = 0.5, g2 = 0.5, g3 = 0.5;
if (s1 > 0.0) g1 = vnoise(L16 * 34.0 + k * 40.0); if (s2 > 0.0) g2 = vnoise(L8 * 92.0 + k * 17.0); if (s3 > 0.0) g3 = h21(floor(L8 * 240.0) + k);
c *= 1.0 + uClad2.y * ((g1 - 0.5) * 0.42 * s1 + (g2 - 0.5) * 0.62 * s2 + (g3 - 0.5) * 0.34 * s3);
c = mix(c, c * 0.30, (uClad2.y * 0.75) * step(0.925, g3) * s3); c = mix(c, min(c * 1.9 + 0.05, vec3(0.8)), (uClad2.y * 0.6) * step(g3, 0.06) * s3);
c *= 0.90 + 0.20 * fbm3(P * 0.31 + 7.0); c *= 0.94 + 0.12 * vnoise(P * vec2(1.7, 2.3));
cRough = mix(uClad2.z, uClad2.w, k * near + 0.5 * (1.0 - near)) + (g1 - 0.5) * 0.10 * s1;
if (wall > 0.5 && uClad4.x > 0.0) { float st = smoothstep(0.50, 0.92, vnoise(vec2(P.x * 2.3, P.y * 0.14 + 7.0)) * 0.62 + vnoise(vec2(P.x * 8.5, P.y * 0.42)) * 0.38) * uClad4.x; c *= 1.0 - 0.30 * st; cRough += 0.12 * st;
  float ft = 1.0 - smoothstep(0.0, uClad4.y, vW.y - uClad4.z + 0.35 * vnoise(vec2(P.x * 2.1, 1.0)) - 0.12); c = mix(c, c * vec3(0.62, 0.58, 0.52), ft * 0.7 * min(1.0, uClad4.x * 2.0)); }
float jx = cJoint(e.x, uClad3.x, fw.x * 0.75), jy = cJoint(e.y, uClad3.x, fw.y * 0.75), jt = max(jx, jy); c *= 1.0 - uClad3.z * jt; cRough += 0.25 * jt;
vec2 bw = max(vec2(uClad3.y), 1.4 * fw), bn = (1.0 - smoothstep(vec2(0.0), bw, e)) * sign(fr - 0.5) * min(vec2(1.0), uClad3.y * 2.2 / bw);
cN = normalize(wN + (T * bn.x + B * bn.y) * 0.55 + (T * (k - 0.5) + B * (k2 - 0.5)) * uClad3.w * near + (T * (g1 - 0.5) + B * (g2 - 0.5)) * (0.05 * uClad2.y) * s2);
${code}
diffuseColor.rgb *= c;`, {
    vhead: 'attribute vec2 aS; varying vec2 vS;', vpos: '#include <begin_vertex>\nvS = aS;', head: HEAD + pars,
    uniforms: { uClad1: V4(w, h, rows ? 0 : shift, 0), uClad2: V4(rare, grain, ...gloss), uClad3: V4(joint, bevel, dark, tilt), uClad4: V4(streak, foot, y0, bounce), uTone0: C3(tones[0]), uTone1: C3(tones[1]), uTone2: C3(tones[2] ?? tones[0]), ...uniforms },
    normal: '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(cN, 0.0)).xyz);',
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.92, 0.82) * uClad4.w * (1.0 - uNight) * (1.0 - smoothstep(0.0, 0.8, cN.y));${glow ? `\nif (uNight > 0.01) { vec3 gl = vec3(0.0); ${glow} totalEmissiveRadiance += diffuseColor.rgb * gl * uNight; }` : ''}`,
  });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { base(s); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(cRough, 0.06, 1.0);'); };
  return m;
}

// Metres of wall, mesh by hand: position, normal, colour, aS. Faces are flat unless a normal is given for every corner.
const col = new THREE.Color();
export class Skin {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; }

  get empty() { return !this.p.length; }

  // a, b, c, d go round counter-clockwise as seen from the front; s: metres of the four corners
  quad(a, b, c, d, hex = 0xffffff, s = null, N = null) {
    col.set(hex); const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [w[1] * (v[2] - u[2]) - w[2] * (v[1] - u[1]), w[2] * (v[0] - u[0]) - w[0] * (v[2] - u[2]), w[0] * (v[1] - u[1]) - w[1] * (v[0] - u[0])]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
    const L = Math.hypot(...u), H = Math.hypot(...v), m = s || [[0, 0], [L, 0], [L, H], [0, H]], P = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.p.push(...P[i]); this.n.push(...(N ? N[i] : n)); this.c.push(col.r, col.g, col.b); this.s.push(...m[i]); }
  }

  // a sheet f(i, j) -> [x, y, z]; smooth: rounded, otherwise every cell is flat; s(i, j) -> metres; flip: the other side is the front
  sheet(nu, nv, fn, { hex = 0xffffff, smooth = false, s = null, flip = false } = {}) {
    const nr = (i, j) => { const e = 0.02, A = fn(i + e, j), B = fn(i - e, j), C = fn(i, j + e), D = fn(i, j - e), u = [0, 1, 2].map((k) => A[k] - B[k]), v = [0, 1, 2].map((k) => C[k] - D[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = (Math.hypot(...n) || 1) * (flip ? -1 : 1); return n.map((q) => q / l); };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const at = flip ? [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] : [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      this.quad(...at.map(([a, b]) => fn(a, b)), typeof hex === 'function' ? hex(i, j) : hex, s && at.map(([a, b]) => s(a, b)), smooth && at.map(([a, b]) => nr(a, b)));
    }
  }

  // any three geometry
  add(g, hex = 0xffffff, m = null) {
    if (m) g.applyMatrix4(m); if (g.index) g = g.toNonIndexed(); if (!g.attributes.normal) g.computeVertexNormals(); col.set(hex); const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i += 3) { this.p.push(P[i], P[i + 1], P[i + 2]); this.n.push(N[i], N[i + 1], N[i + 2]); this.c.push(col.r, col.g, col.b); this.s.push(0, 0); }
    return this;
  }

  box(sx, sy, sz, x, y, z, hex, m = null) { return this.add(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), hex, m); }

  geometry() {
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['aS', this.s, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.computeBoundingSphere(); return g;
  }

  mesh(mat, name, shadow = true) { const m = new THREE.Mesh(this.geometry(), mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; return m; }
}

// a polygon laid flat at height y, holes left open
export function flat(skin, ring, y, holes = [], hex = 0xffffff) {
  const V = (r) => r.map((p) => new THREE.Vector2(p[0], p[1])), area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const o = area(ring) > 0 ? ring : [...ring].reverse(), hs = holes.map((h) => (area(h) < 0 ? h : [...h].reverse())), pts = [...o, ...hs.flat()]; col.set(hex);
  for (const t of THREE.ShapeUtils.triangulateShape(V(o), hs.map(V))) for (const i of [t[0], t[2], t[1]]) { skin.p.push(pts[i][0], y, pts[i][1]); skin.n.push(0, 1, 0); skin.c.push(col.r, col.g, col.b); skin.s.push(pts[i][0], pts[i][1]); }
}

// upright walls along a closed line, front outwards
export function band(skin, ring, y0, y1, hex = 0xffffff, out = true) {
  const area = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), r = (area > 0) === out ? [...ring].reverse() : ring;
  for (let i = 0, L = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); skin.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], hex, [[L, y0], [L + l, y0], [L + l, y1], [L, y1]]); L += l; }
}

// Highlights on fine relief flickered: three widens a highlight only for the curve of the mesh, not for the normal the shader has
// bent. The same rule for the bent normal (Tokuyoshi & Kaplanyan, JCGT 2021). Before the first material compiles.
export function patchCrisp() {
  const C = THREE.ShaderChunk, was = 'material.roughness += geometryRoughness;';
  if (C.lights_physical_fragment.includes('crispA') || !C.lights_physical_fragment.includes(was)) return;
  C.lights_physical_fragment = C.lights_physical_fragment.replace(was, `${was}
{ vec3 crispA = dFdx( normal ), crispB = dFdy( normal ); float r4 = material.roughness * material.roughness; r4 *= r4; r4 += min( 0.3183 * ( dot( crispA, crispA ) + dot( crispB, crispB ) ), 0.18 ); material.roughness = sqrt( sqrt( r4 ) ); }`);
}
