import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// A fat-tailed Kyrgyz ram: lumps of wool, a dark face with the slit eyes, curled horns.
function lumpy(sx, sy, sz, det, bump, hex, hex2) {
  let g = new THREE.IcosahedronGeometry(1, det); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(hex), b = new THREE.Color(hex2), v = new THREE.Vector3(), c = new THREE.Color();
  const dots = Array.from({ length: 150 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 150, r = Math.sqrt(1 - y * y), f = i * 2.39996; return new THREE.Vector3(Math.cos(f) * r, y, Math.sin(f) * r); });
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).normalize(); let m = 9;
    if (bump) for (const d of dots) m = Math.min(m, d.distanceToSquared(v));
    const k = bump ? 1 + bump * (1 - Math.min(1, m / 0.028) ** 0.8) : 1;
    c.copy(b).lerp(a, bump ? Math.min(1, Math.max(0, 1 - m / 0.022) * 0.8 + 0.2) * (v.y < -0.35 ? 0.65 : 1) : 1); c.toArray(C, i * 3);
    P.setXYZ(i, v.x * k * sx, v.y * k * sy, v.z * k * sz);
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.computeVertexNormals();
  return g.index ? g.toNonIndexed() : g;
}
const tint = (g, hex) => { const n = g.index ? g.toNonIndexed() : g, k = n.attributes.position.count, c = new THREE.Color(hex), A = new Float32Array(k * 3); for (let i = 0; i < k; i++) c.toArray(A, i * 3); n.setAttribute('color', new THREE.BufferAttribute(A, 3)); n.deleteAttribute('uv'); return n; };

export function buildRam() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), ram = new THREE.Group(), WOOL = 0xe9dfc8, DARK = 0x9b8a6c, SKIN = 0x2a1d16;
  const mesh = (gs) => { const m = new THREE.Mesh(mergeGeometries(gs), mat); m.castShadow = m.receiveShadow = true; return m; };
  const body = mesh([lumpy(0.27, 0.27, 0.43, 22, 0.13, WOOL, DARK), lumpy(0.2, 0.16, 0.15, 7, 0.16, WOOL, DARK).translate(0, 0.02, -0.42)]); body.position.y = 0.62;
  const head = new THREE.Group(), horn = (s) => {
    const pts = []; for (let i = 0; i <= 26; i++) { const a = i / 26 * 5.4, r = 0.135 - i * 0.0028; pts.push(new THREE.Vector3(s * (0.06 + i * 0.0062), 0.085 + Math.sin(a + 1.2) * r - 0.05, -0.02 - Math.cos(a + 1.2) * r)); }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.034, 8), P = g.attributes.position, n = 9, mid = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= 44; i++) { const k = (1 - i / 44 * 0.8) * (1 + 0.09 * Math.sin(i * 2.1)); mid.set(0, 0, 0); for (let j = 0; j < n; j++) mid.add(v.fromBufferAttribute(P, i * n + j)); mid.divideScalar(n); for (let j = 0; j < n; j++) { v.fromBufferAttribute(P, i * n + j).sub(mid).multiplyScalar(k).add(mid); P.setXYZ(i * n + j, v.x, v.y, v.z); } }
    g.computeVertexNormals(); return tint(g, 0x9a7f55);
  };
  const eye = (s) => [tint(new THREE.SphereGeometry(0.026, 12, 8).translate(s * 0.078, 0.035, 0.09), 0xe8c23a), tint(new THREE.BoxGeometry(0.008, 0.01, 0.03).rotateY(s * 0.3).translate(s * 0.1, 0.036, 0.098), 0x080604)];
  const ear = (s) => tint(new THREE.SphereGeometry(1, 10, 6).scale(0.085, 0.02, 0.04).rotateZ(-s * 0.5).translate(s * 0.15, 0.0, -0.02), 0x3a2a20);
  const face = mesh([lumpy(0.1, 0.115, 0.135, 6, 0, SKIN, SKIN), lumpy(0.057, 0.06, 0.135, 8, 0, 0x33241b, SKIN).translate(0, -0.038, 0.135), lumpy(0.12, 0.09, 0.1, 6, 0.16, WOOL, DARK).translate(0, 0.09, -0.04), horn(1), horn(-1), ...eye(1), ...eye(-1), ear(1), ear(-1),
    tint(new THREE.SphereGeometry(0.013, 8, 6).scale(0.7, 1, 0.5).rotateZ(0.6).translate(0.02, -0.022, 0.263), 0x050302), tint(new THREE.SphereGeometry(0.013, 8, 6).scale(0.7, 1, 0.5).rotateZ(-0.6).translate(-0.02, -0.022, 0.263), 0x050302)]);
  const jaw = mesh([lumpy(0.045, 0.022, 0.08, 4, 0, 0x4a3426, SKIN).translate(0, 0, 0.07)]); jaw.position.set(0, -0.095, 0.1);
  head.add(face, jaw); head.position.set(0, 0.86, 0.5); ram.add(body, head);
  const neck = mesh([lumpy(0.13, 0.2, 0.14, 6, 0.15, WOOL, DARK)]); neck.position.set(0, 0.76, 0.38); neck.rotation.x = 0.6; ram.add(neck);
  const legs = [[0.13, 0.27], [-0.13, 0.27], [0.13, -0.27], [-0.13, -0.27]].map(([x, z]) => {
    const g = new THREE.Group(); g.position.set(x, 0.48, z);
    // a woolly thigh, the knee, a thin shank, the cloven hoof
    const shank = new THREE.LatheGeometry([[0.001, 0.03], [0.035, 0.015], [0.05, -0.05], [0.047, -0.12], [0.036, -0.175], [0.038, -0.205], [0.036, -0.23], [0.026, -0.265], [0.023, -0.36], [0.031, -0.4], [0.03, -0.425], [0.024, -0.44]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 14).scale(0.92, 1, 1.12);
    const hoof = (s) => tint(new THREE.CylinderGeometry(0.014, 0.022, 0.06, 8).rotateX(-0.22).translate(s * 0.0155, -0.45, 0.008), 0x0c0806);
    g.add(mesh([lumpy(0.08, 0.125, 0.1, 12, 0.12, WOOL, DARK).translate(-x * 0.12, 0.005, 0), tint(shank, SKIN), hoof(1), hoof(-1)])); ram.add(g); return g;
  });
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.024, 8, 24).rotateX(-0.97).translate(0, 0.8, 0.41), new THREE.MeshStandardMaterial({ color: 0xd01f2e, roughness: 0.5 })); ram.add(bow);
  // how: 'run' | 'ride' | 'stand'
  ram.act = (time, how, k = 1) => {
    const s = Math.sin(time * 15);
    if (how === 'run') { legs.forEach((l, i) => { l.rotation.x = Math.sin(time * 15 + (i < 2 ? 0 : 2.2) + (i % 2) * 0.5) * 0.85; l.scale.y = 1; }); body.position.y = 0.62 + Math.abs(s) * 0.07; head.position.y = 0.88 + s * 0.05; head.rotation.set(-0.1 + s * 0.12, 0, 0); }
    else if (how === 'ride') { legs.forEach((l, i) => { l.rotation.x = i < 2 ? -1.15 : 1.15; l.scale.y = 0.62; }); body.position.y = 0.62; head.position.y = 0.9 + Math.sin(time * 9) * 0.012 * k; head.rotation.set(Math.sin(time * 6.3) * 0.08 * k, Math.sin(time * 1.3) * 0.6, Math.sin(time * 7.1) * 0.1 * k); }
    else { legs.forEach((l) => { l.rotation.x = 0; l.scale.y = 1; }); body.position.y = 0.62; head.position.y = 0.86; head.rotation.set(Math.sin(time * 0.9) * 0.12, Math.sin(time * 0.7) * 0.6, 0); }
    jaw.rotation.x = ram.cry > 0 ? 0.55 : Math.max(0, Math.sin(time * 5)) * 0.09; if (ram.cry > 0) { ram.cry -= 1 / 60; head.rotation.x -= 0.35; }
  };
  ram.act(0, 'stand');
  return ram;
}
