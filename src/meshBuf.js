import * as THREE from 'three';

// Port of ChuyMeshBuf.gd for Three.js (CCW front-facing winding!).
export class MeshBuf {
  constructor(useCustom = false) {
    this.useCustom = useCustom;
    this.verts = [];
    this.normals = [];
    this.tans = [];
    this.uvs = [];
    this.uv2s = [];
    this.cols = [];
    this.custom0 = [];
    this.indices = [];
  }

  isEmpty() {
    return this.indices.length === 0;
  }

  _push(px, py, pz, nx, ny, nz, tx, ty, tz, tw, u, v, u2, v2, col, cu) {
    this.verts.push(px, py, pz);
    this.normals.push(nx, ny, nz);
    this.tans.push(tx, ty, tz, tw);
    this.uvs.push(u, v);
    this.uv2s.push(u2, v2);
    this.cols.push(col[0], col[1], col[2], col[3]);
    this.custom0.push(cu[0], cu[1], cu[2], cu[3]);
    return this.verts.length / 3 - 1;
  }

  // Ensures CCW winding when viewed from the direction of normal (nx, ny, nz).
  _tri(i0, i1, i2, nx, ny, nz) {
    const ax = this.verts[i0 * 3], ay = this.verts[i0 * 3 + 1], az = this.verts[i0 * 3 + 2];
    const bx = this.verts[i1 * 3], by = this.verts[i1 * 3 + 1], bz = this.verts[i1 * 3 + 2];
    const cx = this.verts[i2 * 3], cy = this.verts[i2 * 3 + 1], cz = this.verts[i2 * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const crx = e1y * e2z - e1z * e2y;
    const cry = e1z * e2x - e1x * e2z;
    const crz = e1x * e2y - e1y * e2x;
    if (crx * nx + cry * ny + crz * nz < 0) {
      this.indices.push(i0, i2, i1);
    } else {
      this.indices.push(i0, i1, i2);
    }
  }

  quad(
    a, b, c, d,
    n, t,
    uva, uvb, uvc, uvd,
    uv2 = [0, 0],
    col = [1, 1, 1, 1],
    cu = [0, 0, 0, 0],
  ) {
    const cry = n[2] * t[0] - n[0] * t[2];
    const bs = Math.abs(cry) < 0.01 ? 1.0 : (cry > 0 ? 1.0 : -1.0);
    const i0 = this._push(a[0], a[1], a[2], n[0], n[1], n[2], t[0], t[1], t[2], bs, uva[0], uva[1], uv2[0], uv2[1], col, cu);
    const i1 = this._push(b[0], b[1], b[2], n[0], n[1], n[2], t[0], t[1], t[2], bs, uvb[0], uvb[1], uv2[0], uv2[1], col, cu);
    const i2 = this._push(c[0], c[1], c[2], n[0], n[1], n[2], t[0], t[1], t[2], bs, uvc[0], uvc[1], uv2[0], uv2[1], col, cu);
    const i3 = this._push(d[0], d[1], d[2], n[0], n[1], n[2], t[0], t[1], t[2], bs, uvd[0], uvd[1], uv2[0], uv2[1], col, cu);
    this._tri(i0, i1, i2, n[0], n[1], n[2]);
    this._tri(i0, i2, i3, n[0], n[1], n[2]);
  }

  flatPoly(v, idx, y, up = true, col = [1, 1, 1, 1]) {
    const ny = up ? 1 : -1;
    const base = this.verts.length / 3;
    const count = (v.length / 2) | 0;
    for (let k = 0; k < count; k++) {
      const x = v[k * 2];
      const z = v[k * 2 + 1];
      this._push(x, y, z, 0, ny, 0, 1, 0, 0, 1, x, z, 0, 0, col, [0, 0, 0, 0]);
    }
    for (let k = 0; k < idx.length; k += 3) {
      this._tri(base + idx[k], base + idx[k + 1], base + idx[k + 2], 0, ny, 0);
    }
  }

  // Rings come CCW (outer) or CW (holes) in x/z, so (dz, -dx) points out of the solid.
  ringWalls(ring, y0, y1, flip, uv2, col, cu, vBase = 0.0, perEdgeUv = true, uv2EdgeLen = true) {
    const nPts = ring.length;
    if (nPts < 2) return;
    let acc = 0.0;
    for (let k = 0; k < nPts; k++) {
      const p0 = ring[k];
      const p1 = ring[(k + 1) % nPts];
      const ax = p0[0], az = p0[1];
      const dx = p1[0] - ax, dz = p1[1] - az;
      const L = Math.hypot(dx, dz);
      if (L < 0.05) continue;
      const tx = dx / L, tz = dz / L;
      let nx = dz / L, nz = -dx / L;
      if (flip) { nx = -nx; nz = -nz; }
      const u0 = perEdgeUv ? 0.0 : acc;
      const u1 = u0 + L;
      const eUv2 = uv2EdgeLen ? [L, uv2[1]] : uv2;
      this.quad(
        [ax, y0, az], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [ax, y1, az],
        [nx, 0, nz], [tx, 0, tz],
        [u0, y0 - vBase], [u1, y0 - vBase], [u1, y1 - vBase], [u0, y1 - vBase],
        eUv2, col, cu,
      );
      acc += L;
    }
  }

  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.verts, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('aTan', new THREE.Float32BufferAttribute(this.tans, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('aUv2', new THREE.Float32BufferAttribute(this.uv2s, 2));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.cols, 4));
    if (this.useCustom) {
      g.setAttribute('aCustom0', new THREE.Float32BufferAttribute(this.custom0, 4));
    }
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}
