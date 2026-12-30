import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Field } from './field.js';

// Clipped hedges: a body one metre long whose sides are painted as leaves lit one by one, and close to the player loose
// leaves and shoots that break the straight edge of the box. Every run of hedge is laid out of such metres.
const H = 0.9, W = 0.8;

export const LEAVES = /* glsl */`
vec2 lfHash(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// nearest leaf: xy = its tilt, z = depth between the leaves, w = its own tone
vec4 lfLeaf(vec2 p) {
  vec2 c = floor(p), f = p - c; float best = 9.0, second = 9.0; vec4 r = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)), h = lfHash(c + o), d = o + 0.15 + h * 0.7 - f; float a = h.x * 6.28;
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; float l = length(d * vec2(1.0, 1.7));
    if (l < best) { second = best; best = l; r = vec4(h * 2.0 - 1.0, 0.0, fract(h.x * 7.3 + h.y * 3.1)); } else if (l < second) second = l;
  }
  r.z = smoothstep(0.0, 0.28, second - best); return r;
}`;

function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float loose; varying vec3 vLf; varying vec3 vLn; varying float vLoose;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vLoose = loose; vLn = normal;
#ifdef USE_INSTANCING
vLf = (instanceMatrix * vec4(position, 1.0)).xyz; vLf = vec3(dot(vLf.xz, normalize(instanceMatrix[0].xz)), vLf.y, dot(vLf.xz, normalize(instanceMatrix[2].xz)));
#else
vLf = position;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLf; varying vec3 vLn; varying float vLoose;\n${LEAVES}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 lfA = abs(vLn); vec2 lfP = lfA.y > 0.6 ? vLf.xz : lfA.x > lfA.z ? vLf.zy : vLf.xy;
float lfNear = 1.0 - smoothstep(14.0, 38.0, length(vViewPosition)); vec4 lf = vec4(0.0, 0.0, 0.6, 0.5);
if (vLoose < 0.5 && lfNear > 0.0) lf = mix(lf, lfLeaf(lfP * 21.0), lfNear);
if (vLoose < 0.5) diffuseColor.rgb *= (0.25 + 1.15 * lf.z) * mix(vec3(0.75, 0.85, 0.7), vec3(1.45, 1.3, 0.9), lf.w);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (vLoose < 0.5) normal = normalize(normal + vec3(lf.xy, 0.0) * 0.55);');
  };
  m.customProgramCacheKey = () => 'hedge-leaves';
  return m;
}

function metre(loose) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = new THREE.BoxGeometry(1.02, H, W, 5, 3, 3).translate(0, H / 2, 0).toNonIndexed(), P = g.attributes.position, C = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = Math.sin(x * 12.57 + z * 5) * Math.sin(y * 9 + z * 7);   // a whole period in a metre: the ends meet
    P.setXYZ(i, x, y > 0.05 ? y - 0.05 * (y > H - 0.01) * Math.abs(z) / (W / 2) + n * 0.02 : 0, z * (0.95 + 0.05 * n - 0.08 * (y > H - 0.01)));
    const s = 0.5 + 0.7 * y / H; C.push(0.085 * s, 0.150 * s, 0.035 * s);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('loose', new THREE.Float32BufferAttribute(new Float32Array(P.count), 1));
  g.computeVertexNormals(); g.deleteAttribute('uv');
  if (!loose) return g;
  const pos = [], nor = [], col = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < loose; i++) {
    const top = rnd() < 0.5, side = rnd() < 0.5 ? 1 : -1, edge = rnd() < 0.45;
    o.set(rnd() - 0.5, top || edge ? H - 0.03 : 0.1 + rnd() * (H - 0.15), top && !edge ? (rnd() - 0.5) * W * 0.95 : side * W * 0.47);
    n.set((rnd() - 0.5) * 1.2, top || edge ? 1 : (rnd() - 0.2) * 0.8, top && !edge ? (rnd() - 0.5) : side).normalize();
    a.set(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5).add(n).normalize(); b.crossVectors(a, n).normalize(); if (!(b.length() > 0.5)) continue;
    const l = 0.05 + rnd() * 0.055, w = l * 0.27, t = 0.8 + rnd() * 1.1, c = [0.10 * t, 0.17 * t, 0.035 * t];
    const p = [o.clone(), o.clone().addScaledVector(a, l * 0.5).addScaledVector(b, w), o.clone().addScaledVector(a, l), o.clone().addScaledVector(a, l * 0.5).addScaledVector(b, -w)];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(p[k].x, p[k].y, p[k].z); nor.push(n.x, n.y, n.z); col.push(...c); }
  }
  const s = new THREE.BufferGeometry();
  s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); s.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); s.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.setAttribute('loose', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  return mergeGeometries([g, s]);
}

let kit = null;
// runs: [ax, az, bx, bz]; returns a Field to be updated with the camera
export function hedgeField(holder, name, runs, y, lite = false) {
  kit ??= { mat: leafMaterial(), near: metre(300), far: metre(0) };
  const out = [], o = new THREE.Object3D();
  for (const [ax, az, bx, bz] of runs) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L)), yaw = -Math.atan2(bz - az, bx - ax);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      o.position.set(ax + (bx - ax) * t, y, az + (bz - az) * t); o.rotation.y = yaw; o.scale.set(L / n, 1, 1); o.updateMatrix(); out.push(...o.matrix.elements);
    }
  }
  const M = (geometry) => [{ geometry, material: kit.mat }];
  return new Field(holder, name, new Float32Array(out), [...(lite ? [] : [{ parts: M(kit.near), maxDist: 32, castShadow: true }]), { parts: M(kit.far), maxDist: 260 }], { step: 5 });
}
