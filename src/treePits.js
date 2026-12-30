import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Field } from './field.js';

// Where a tree meets the ground: roots that spread out of the trunk, and in the paving a square of earth inside four
// kerb stones, with leaves and cigarette ends washed into it.

// same attributes as the bark of the tree models, so it goes into their geometry
export function rootFlare(bark, R) {
  const rows = 8, cols = 24, pos = [], uv = [], idx = [], H = 0.72, P = bark.attributes.position;
  // the trunk leans: its axis and girth at the ground and about a metre up
  const ringAt = (a, b) => { const q = []; for (let i = 0; i < P.count; i++) if (P.getY(i) > a && P.getY(i) < b) q.push([P.getX(i), P.getZ(i), P.getY(i)]); if (q.length < 3) return null; const m = [0, 1, 2].map((k) => q.reduce((e, v) => e + v[k], 0) / q.length); return [...m, q.reduce((e, v) => e + Math.hypot(v[0] - m[0], v[1] - m[1]), 0) / q.length]; };
  const lo = ringAt(-1, 0.3) || [0, 0, 0, R], hi = ringAt(0.6, 1.6) || [lo[0], lo[1], 1.2, lo[3]];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const v = j / rows, y = -0.06 + H * v * v, a = i / cols * Math.PI * 2, lobe = 0.5 + 0.5 * Math.cos(a * 5 + 1.3 * Math.sin(a * 2)), k = Math.exp(-Math.max(0, y) / 0.20);
    const f = (y - lo[2]) / (hi[2] - lo[2]), r = (lo[3] + (hi[3] - lo[3]) * f) * (1.05 - 0.17 * v * v + k * (0.10 + 0.70 * lobe * lobe));
    pos.push(lo[0] + (hi[0] - lo[0]) * f + Math.cos(a) * r, y, lo[1] + (hi[1] - lo[1]) * f + Math.sin(a) * r); uv.push(i / cols, y * 0.3);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const meta = new Float32Array(pos.length / 3 * 4); for (let i = 0; i < meta.length; i += 4) meta.set([0.85, 0.5, 0, 0.5], i); g.setAttribute('aLeafMeta', new THREE.BufferAttribute(meta, 4));
  const pick = (q) => { const o = q.index ? q.toNonIndexed() : q.clone(); for (const n of Object.keys(o.attributes)) if (!g.attributes[n]) o.deleteAttribute(n); return o; };
  const both = mergeGeometries([pick(bark), pick(g)]);
  return both || bark;
}

// Some trunks of the models are wound inside out: on a two-sided material their sunny side was the dark one.
export function rightSide(g) {
  const I = g.index; if (!I || !g.attributes.normal) return g;
  const P = g.attributes.position, N = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), arr = I.array.slice();
  for (let k = 0; k < arr.length; k += 3) {
    a.fromBufferAttribute(P, arr[k]); b.fromBufferAttribute(P, arr[k + 1]).sub(a); c.fromBufferAttribute(P, arr[k + 2]).sub(a); n.fromBufferAttribute(N, arr[k]);
    if (b.cross(c).dot(n) < 0) { const t = arr[k + 1]; arr[k + 1] = arr[k + 2]; arr[k + 2] = t; }
  }
  g.setIndex(new THREE.BufferAttribute(arr, 1)); return g;
}

// paving under a point, from the ground map of the block. Its alpha is data too, so it is read back through the GPU, not a 2D canvas
function pavingOf(renderer, tex, rect) {
  const W = 2048, H = 700, rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }), d = new Uint8Array(W * H * 4);
  const m = new THREE.ShaderMaterial({ uniforms: { t: { value: tex } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main() { gl_FragColor = vec4(texture2D(t, v).rgb, 1.0); }', depthTest: false, depthWrite: false, toneMapped: false });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), sc = new THREE.Scene(), old = renderer.getRenderTarget(); q.frustumCulled = false; sc.add(q);
  renderer.setRenderTarget(rt); renderer.render(sc, new THREE.Camera()); renderer.readRenderTargetPixels(rt, 0, 0, W, H, d); renderer.setRenderTarget(old);
  rt.dispose(); m.dispose(); q.geometry.dispose();
  return (px, pz) => { const u = (px - rect[0]) / rect[2], v = (pz - rect[1]) / rect[3]; if (u <= 0 || v <= 0 || u >= 1 || v >= 1) return false; const i = ((v * H | 0) * W + (u * W | 0)) * 4; return d[i] > 110 && d[i + 1] < 120; };
}

export function treePits(renderer, holder, trees, splat, rect, dirt, y, sets) {
  const paved = pavingOf(renderer, splat, rect), S = 0.68, W = 0.12, parts = [], shade = (g, k) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), p = g.attributes.position; for (let i = 0; i < n; i++) { const e = k(p.getX(i), p.getY(i), p.getZ(i)); a.set([e, e * 0.98, e * 0.94], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  for (let s = 0; s < 4; s++) for (const h of [-0.5, 0.5]) {   // two stones on a side, none quite level
    const g = new THREE.BoxGeometry(S * 0.98, 0.16, W).translate(h * S, 0.015 + 0.012 * Math.sin(s * 3 + h * 5), S + W / 2 - 0.01).rotateY(s * Math.PI / 2);
    parts.push(shade(g, (x, yy) => yy > 0.05 ? 0.30 + 0.04 * Math.sin(s * 7 + h * 9) : 0.17));
  }
  const stones = mergeGeometries(parts), soil = new THREE.PlaneGeometry(S * 2, S * 2, 10, 10).rotateX(-Math.PI / 2), p = soil.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, 0.012 + 0.05 * Math.exp(-r * r / 0.12) + 0.012 * Math.sin(x * 9 + 2) * Math.sin(z * 11)); }
  soil.computeVertexNormals(); shade(soil, (x, yy, z) => 0.20 + 0.26 * Math.min(1, Math.hypot(x, z) / 0.6));
  const m = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const t of trees) { if (t[3] === 1 || !paved(t[0], t[1])) continue; Q.setFromAxisAngle(up, Math.sin(t[0] * 1.7) * 0.05); M.compose(new THREE.Vector3(t[0], y + 0.004, t[1]), Q, new THREE.Vector3(1, 1, 1)); m.push(...M.elements); }
  if (!m.length) return 0;
  sets.push(new Field(holder, 'TreePits', new Float32Array(m), [{ parts: [
    { geometry: stones, material: new THREE.MeshLambertMaterial({ vertexColors: true }) },
    { geometry: soil, material: new THREE.MeshLambertMaterial({ map: dirt, vertexColors: true }) }], maxDist: 75, castShadow: false }], { step: 6 }));
  return m.length / 16;
}
