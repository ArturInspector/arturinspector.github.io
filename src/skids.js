import * as THREE from 'three';
import { lifted } from './terrain.js';

// Rubber on the asphalt: one ring of quads for all four wheels, one draw call, only new pieces go to the GPU.
const N = 700;
export class Skids {
  constructor(scene, half = 0.105) {
    this.half = half;
    this.pos = new Float32Array(N * 12); this.a = new Float32Array(N * 4); this.i = 0; this.last = [null, null, null, null];
    const g = new THREE.BufferGeometry(), idx = [];
    for (let k = 0; k < N; k++) { const o = k * 4; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    g.setIndex(idx);
    g.setAttribute('position', this.P = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', this.A = new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    const m = lifted(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
      vertexShader: 'attribute float aA; varying float vA; void main() { vA = aA; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vA; void main() { if (vA < 0.01) discard; gl_FragColor = vec4(0.012, 0.012, 0.014, vA); }',
    }));
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'SkidMarks'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  // wheel k stands at (x, y, z) and slides with strength a (0..1) while the car moves along (dx, dz)
  mark(k, x, y, z, dx, dz, a) {
    const l = this.last[k];
    if (a < 0.05) { this.last[k] = null; return; }
    const v = Math.hypot(dx, dz) || 1, sx = (-dz / v) * this.half, sz = (dx / v) * this.half;
    const now = { x, z, a, q: [x + sx, y + 0.012, z + sz, x - sx, y + 0.012, z - sz] };
    if (!l || Math.hypot(x - l.x, z - l.z) > 3) { now.a = 0; this.last[k] = now; return; }
    if (Math.hypot(x - l.x, z - l.z) < 0.22) return;
    const i = this.i++ % N;
    this.pos.set(l.q, i * 12); this.pos.set(now.q, i * 12 + 6);
    this.a[i * 4] = this.a[i * 4 + 1] = l.a; this.a[i * 4 + 2] = this.a[i * 4 + 3] = a;
    this.P.addUpdateRange(i * 12, 12); this.A.addUpdateRange(i * 4, 4); this.P.needsUpdate = this.A.needsUpdate = true;
    this.mesh.visible = true; this.last[k] = now;
  }
}
