import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

// Light versions of a model for the distance, made while loading: only the list of triangles is new, the vertices are shared, so
// they cost almost no memory and nothing to download. ?lod=0 = the full models everywhere.
const ON = new URLSearchParams(globalThis.location?.search).get('lod') !== '0' && MeshoptSimplifier.supported;
if (ON) await MeshoptSimplifier.ready;

// the shadow of near instances: the shape alone, drawn into the shadow map only (instanceLod.js, shadowOnly)
export function shade(parts, material) {
  const bare = (g) => new THREE.BufferGeometry().setAttribute('position', g.attributes.position).setIndex(g.index || [...Array(g.attributes.position.count).keys()]);
  return { geometry: mergeGeometries(parts.map((p) => bare(p.geometry || p))), material, shadowOnly: true };
}

// ratio: how many of the triangles to keep; error: the most a surface may move, as a share of the size of the model.
// faceted: the model is stored face by face (every edge is a seam): seams may be closed, the attributes in `keep` hold their borders
export function lighter(geometry, ratio, error = 0.02, normals = 0.4, faceted = false, keep = ['color', 'part', 'uv']) {
  if (!ON) return geometry;
  try {
    const g = geometry.index ? geometry : mergeVertices(geometry), p = g.attributes.position, n = g.attributes.normal, idx = new Uint32Array(g.index.array);
    const pack = (list) => { const S = list.reduce((s, a) => s + a.itemSize, 0), out = new Float32Array(p.count * S); let o = 0; for (const a of list) { for (let i = 0; i < p.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * S + o + k] = a.getComponent(i, k); o += a.itemSize; } return [out, S]; };
    const extra = faceted ? keep.map((k) => g.attributes[k]).filter(Boolean) : [], [attr, stride] = pack([n, ...extra]), weights = Array.from({ length: stride }, (_, i) => (i < 3 ? normals : 1));
    const want = Math.max(1, Math.round((idx.length / 3) * ratio)) * 3;
    const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pack([p])[0], 3, attr, stride, weights, null, want, error, faceted ? ['Prune', 'Permissive'] : ['Prune']);
    if (!out.length || out.length > idx.length * 0.9) return geometry;
    const r = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) r.setAttribute(k, g.attributes[k]);
    r.setIndex(new THREE.BufferAttribute(p.count > 65535 ? out : new Uint16Array(out), 1));
    r.boundingBox = geometry.boundingBox; r.boundingSphere = geometry.boundingSphere;
    return r;
  } catch (e) { console.warn('no light version', e); return geometry; }
}
