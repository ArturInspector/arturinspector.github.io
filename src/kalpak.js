import * as THREE from 'three';

// Ak-kalpak: the white felt cap some men wear in the street. One instanced mesh for the whole crowd.
const MAX = 48;

export function capGeometry() {
  // outer side of the crown from the top down, then the turned-up brim: [radius, height, black?]
  const P = [[0.004, 0.268, 1], [0.022, 0.262, 0], [0.046, 0.228, 0], [0.072, 0.165, 0], [0.090, 0.100, 0], [0.098, 0.056, 0], [0.103, 0.050, 1], [0.117, 0.056, 1], [0.121, 0.050, 1], [0.119, 0.040, 0], [0.108, -0.004, 0], [0.097, -0.006, 1]];
  const N = 16, pos = [], col = [], idx = [];
  P.forEach(([r, y, black], j) => {
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2, seam = !black && i % 4 === 0 && j > 0 && j < 6;   // four felt panels, dark piping between them
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r * 1.14);
      const c = black || seam ? 0.02 : 0.80;
      col.push(c, c * 0.985, c * 0.94);
    }
  });
  for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class Kalpaks {
  constructor(parent) {
    const m = this.mesh = new THREE.InstancedMesh(capGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), MAX);
    m.name = 'Kalpaks'; m.frustumCulled = false; m.castShadow = true; m.count = 0;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(m);
    this.o = new THREE.Object3D(); this.v = new THREE.Vector3(); this.n = 0;
  }

  begin() { this.n = 0; }

  put(p) {
    if (this.n >= MAX || p.rag) return;
    const o = this.o, s = p.near;
    if (s) {
      s.head ??= s.holder.getObjectByName('Bip01_Head') || s.holder.getObjectByName('Bip01 Head') || false;
      if (!s.head) return;
      s.head.updateWorldMatrix(true, false);
      o.position.setFromMatrixPosition(s.head.matrixWorld);
      o.position.y += 0.062 * p.h;
      o.position.x += Math.sin(p.yaw) * 0.012; o.position.z += Math.cos(p.yaw) * 0.012;
    } else {
      if (p.mode === 'sit') return;
      o.position.set(p.x, p.y + p.h * 0.925, p.z);
    }
    o.rotation.set(-0.06, p.yaw, 0, 'YXZ');
    o.scale.setScalar(p.h / 1.76);
    o.updateMatrix();
    this.mesh.setMatrixAt(this.n++, o.matrix);
  }

  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.needsUpdate = true; }
}
