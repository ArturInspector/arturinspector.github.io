import * as THREE from 'three';

// Meshes made in one piece for the whole map cost all their triangles whichever way the camera looks. Here such a mesh is cut
// into cells: each has its own index over the SAME vertices (no copies), and the frustum drops the cells out of sight.
// The first cell stays in the mesh itself and the others are its children, so whoever hides or moves the mesh still can.
const MIN_TRIS = 5000, PER_CELL = 3500, MIN_RADIUS = 45;

export function splitWide(root, skip = new Set()) {
  const todo = [], own = THREE.Object3D.prototype;
  root?.traverse((o) => {
    const g = o.geometry, p = g?.attributes?.position;
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || skip.has(o) || !p?.array || p.isInterleavedBufferAttribute || g.isInstancedBufferGeometry || g.morphAttributes.position) return;
    if (o.onBeforeShadow !== own.onBeforeShadow || g.drawRange.count !== Infinity || (g.index && !g.index.array)) return;
    if ((g.index ? g.index.count : p.count) / 3 < MIN_TRIS) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (g.boundingSphere.radius > MIN_RADIUS) todo.push(o);
  });
  let made = 0;
  for (const o of todo) {
    const g = o.geometry, p = g.attributes.position, A = p.array, S = p.itemSize, I = g.index?.array, n = (I ? I.length : p.count) / 3 | 0, at = (i) => (I ? I[i] : i) * S;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox, w = Math.max(1, b.max.x - b.min.x), d = Math.max(1, b.max.z - b.min.z), cells = Math.min(16, Math.ceil(n / PER_CELL)), size = Math.sqrt(w * d / cells), nx = Math.max(1, Math.min(16, Math.round(w / size))), nz = Math.max(1, Math.min(16, Math.round(d / size)));
    const old = g.boundingSphere, slack = Math.max(0, old.radius - b.getBoundingSphere(new THREE.Sphere()).radius);      // room its author has left (hills, sinking mountains)
    const cellOf = new Uint8Array(n), count = new Uint32Array(nx * nz);
    for (let t = 0; t < n; t++) {
      const a = at(t * 3), q = at(t * 3 + 1), r = at(t * 3 + 2), x = (A[a] + A[q] + A[r]) / 3, z = (A[a + 2] + A[q + 2] + A[r + 2]) / 3;
      const c = Math.min(nx - 1, (x - b.min.x) / w * nx | 0) + nx * Math.min(nz - 1, (z - b.min.z) / d * nz | 0); cellOf[t] = c; count[c]++;
    }
    const T = p.count > 65535 ? Uint32Array : Uint16Array, idx = [...count].map((k) => (k ? new T(k * 3) : null)), fill = new Uint32Array(count.length);
    if (idx.filter(Boolean).length < 2) continue;
    for (let t = 0; t < n; t++) { const c = cellOf[t], f = fill[c]; fill[c] += 3; for (let k = 0; k < 3; k++) idx[c][f + k] = I ? I[t * 3 + k] : t * 3 + k; }
    const box = new THREE.Box3(), v = new THREE.Vector3();
    const parts = idx.filter(Boolean).map((ix) => {
      const q = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, a);
      q.setIndex(new THREE.BufferAttribute(ix, 1)); box.makeEmpty(); for (const i of ix) box.expandByPoint(v.set(A[i * S], A[i * S + 1], A[i * S + 2]));
      q.boundingBox = box.clone(); q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); q.boundingSphere.radius += slack; q.userData = g.userData; return q;
    });
    o.geometry = parts[0];
    for (const q of parts.slice(1)) {
      const m = new THREE.Mesh(q, o.material); m.name = o.name; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.frustumCulled = o.frustumCulled; m.layers.mask = o.layers.mask;
      if (o.customDepthMaterial) m.customDepthMaterial = o.customDepthMaterial; if (o.onBeforeRender !== own.onBeforeRender) m.onBeforeRender = o.onBeforeRender; m.userData.cell = true; o.add(m); made++;
    }
  }
  return { meshes: todo.map((o) => o.name || o.parent?.name), made };
}
