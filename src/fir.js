// A blue fir of the state squares: whorls of drooping boughs, each a card with needles drawn on it, bent down and up again at the
// tip, round a dark core. Unit height, foot at 0; the crown is about 0.2 wide each way.
import * as THREE from 'three';
import { makeRng } from './config.js';
import { worldMat } from './alatoo.js';
import { brush } from './newYear.js';

export function blueFir(rows, seed = 3) {
  const r = makeRng(seed), P = [], N = [], U = [], C = [], a = new THREE.Vector3();
  const v = (x, y, z, u, w, k, up) => { P.push(x, y, z); a.set(x, 0, z).normalize(); const n = Math.hypot(0.8, up); N.push(a.x * 0.8 / n, up / n, a.z * 0.8 / n); U.push(u, w); C.push(k, k, k); };
  for (let l = 0; l < rows; l++) {
    const t = l / rows, R = 0.205 * (1 - t) ** 0.86 + 0.012, y = 0.075 + 0.875 * t, n = Math.max(4, Math.round((rows > 12 ? 15 : 10) * (1 - t * 0.62)));
    for (let i = 0; i < n; i++) {
      const A = (i + r.range(-0.28, 0.28)) / n * 6.2832 + l * 2.4, L = R * r.range(0.82, 1.16), W = Math.min(L * 0.62, 0.088) * (rows > 12 ? 1 : 1.35), c = Math.cos(A), s = Math.sin(A), roll = r.range(-0.5, 0.5), Y = y + r.range(-0.35, 0.35) / rows, S = [[0.0, 0.10, 0.30, 0.0], [0.5, -0.03, 0.72, 0.5], [1.0, -0.13 + 0.16 * t, 1.25, 1.0]];
      const pt = (j, e) => { const [f, d, k, u] = S[j], w = W * e * (j === 0 ? 0.7 : 1), h = w * Math.sin(roll) - Math.abs(e) * W * 0.22; v(c * L * f - s * w * Math.cos(roll), Y + d * L + h, s * L * f + c * w * Math.cos(roll), u, 0.5 + e * 0.5, k, 0.55); };
      for (let j = 0; j < 2; j++) for (const [q, e] of [[j, -1], [j + 1, -1], [j + 1, 1], [j, -1], [j + 1, 1], [j, 1]]) pt(q, e);
    }
  }
  for (let i = 0; i < 2; i++) { const c = Math.cos(i * 1.57), s = Math.sin(i * 1.57); for (const [e, y, u, w] of [[-1, 0.90, 0, 0], [1, 0.90, 0, 1], [1, 1.02, 1, 1], [-1, 0.90, 0, 0], [1, 1.02, 1, 1], [-1, 1.02, 1, 0]]) v(c * e * 0.018 + 1e-4, y, s * e * 0.018, u, w, 1.1, 0.6); }
  const cone = (r0, y0, r1, y1, k, m = 7) => { for (let i = 0; i < m; i++) { const p = (j, q, y) => v(Math.sin(j / m * 6.2832) * q + 1e-5, y, Math.cos(j / m * 6.2832) * q, -1, 0, k, 0.2); p(i, r0, y0); p(i + 1, r0, y0); p(i + 1, r1, y1); p(i, r0, y0); p(i + 1, r1, y1); p(i, r1, y1); } };
  cone(0.050, 0.10, 0.003, 0.90, 0.02); cone(0.016, 0, 0.012, 0.12, 0.20, 5);
  const g = new THREE.BufferGeometry(); for (const [k, A, c] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(A, c)); return g;
}

let mat = null;
export const blueFirMaterial = (shared) => (mat ??= worldMat(shared, 'blue-fir', { map: brush(), alphaTest: 0.38, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }, `if (vMapUv.x < -0.5) { diffuseColor = vec4(vec3(0.006, 0.010, 0.008), 1.0); }
else diffuseColor.a *= 1.0 + 0.35 * max(0.0, log2(max(fwidth(vMapUv.x) * 256.0, 1.0)));
if (vMapUv.x > -0.5) { float _l = dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1)); diffuseColor.rgb = mix(vec3(0.020, 0.034, 0.030), vec3(0.120, 0.185, 0.190), clamp(_l * 9.0, 0.0, 1.0)) * (0.55 + 0.6 * vMapUv.x); }
diffuseColor.rgb *= (0.75 + 0.5 * vnoise(vW.xz * 1.7 + vW.y * 1.3));`));
