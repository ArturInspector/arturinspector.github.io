// The state flag as a sheet of cloth: a net of points tied to the pole by its hoist edge. Gravity pulls it down, the wind pushes on
// every patch by the angle the patch stands at, so it droops, fills, snaps and folds by itself; nothing is a canned wave.
import * as THREE from 'three';

export class Cloth {
  constructor(w, h, nx, ny) {
    Object.assign(this, { w, h, nx, ny, t: 0 });
    const n = nx * ny, dx = w / (nx - 1), dy = h / (ny - 1);
    this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.f = new Float32Array(n * 3);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3; this.p[k] = i * dx; this.p[k + 1] = -j * dy; this.p[k + 2] = 0.02 * i * Math.sin(j); }
    this.o.set(this.p);
    const c = [], add = (a, b, l, s) => c.push(a, b, l, s);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (i + 1 < nx) add(k, k + 1, dx, 1); if (j + 1 < ny) add(k, k + nx, dy, 1);
      if (i + 1 < nx && j + 1 < ny) { add(k, k + nx + 1, Math.hypot(dx, dy), 0.35); add(k + 1, k + nx, Math.hypot(dx, dy), 0.35); }
      if (i + 2 < nx) add(k, k + 2, 2 * dx, 0.02); if (j + 2 < ny) add(k, k + 2 * nx, 2 * dy, 0.02);   // stiffness against sharp folds
    }
    const m = c.length / 4; this.ca = new Int32Array(m); this.cb = new Int32Array(m); this.cl = new Float32Array(m); this.ka = new Float32Array(m); this.kb = new Float32Array(m);
    for (let i = 0; i < m; i++) {   // points on the pole do not give way
      const [a, b, l, s] = c.slice(i * 4, i * 4 + 4), A = a % nx !== 0, B = b % nx !== 0;
      this.ca[i] = a * 3; this.cb[i] = b * 3; this.cl[i] = l; this.ka[i] = A ? (B ? s / 2 : s) : 0; this.kb[i] = B ? (A ? s / 2 : s) : 0;
    }
  }

  // the air: slow gusts, and swirls that travel down the cloth and set it fluttering
  wind(x, y, t, out) {
    const g = 6.0 + 1.5 * Math.sin(t * 0.31 + 2.4) + 1.1 * Math.sin(t * 0.83 + 1.7) + 0.6 * Math.sin(t * 2.3), a = 0.30 * Math.sin(t * 0.19) + 0.16 * Math.sin(t * 0.61 + 2);
    out[0] = g * Math.cos(a); out[1] = 0.5 * Math.sin(t * 1.1 + x * 0.3);
    out[2] = g * Math.sin(a) + g * 0.30 * Math.sin(1.15 * x - g * 0.62 * t + 0.35 * y) + g * 0.12 * Math.sin(2.3 * x - 5.1 * t - 0.8 * y);
  }

  step(h) {
    const { p, o, f, nx, ny, ca, cb, cl, ka, kb } = this, W = this._w ??= [0, 0, 0], n = nx * ny; this.t += h; f.fill(0);
    for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
      const a = (j * nx + i) * 3, b = a + 3, d = a + nx * 3, e = d + 3;
      const ux = p[e] - p[a], uy = p[e + 1] - p[a + 1], uz = p[e + 2] - p[a + 2], vx = p[b] - p[d], vy = p[b + 1] - p[d + 1], vz = p[b + 2] - p[d + 2];
      let mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx; const l = Math.sqrt(mx * mx + my * my + mz * mz) || 1; mx /= l; my /= l; mz /= l;
      this.wind((p[a] + p[e]) / 2, (p[a + 1] + p[e + 1]) / 2, this.t, W);
      const rx = W[0] - (p[a] - o[a] + p[e] - o[e]) / (2 * h), ry = W[1] - (p[a + 1] - o[a + 1] + p[e + 1] - o[e + 1]) / (2 * h), rz = W[2] - (p[a + 2] - o[a + 2] + p[e + 2] - o[e + 2]) / (2 * h);
      const s = rx * mx + ry * my + rz * mz, k = Math.max(-150, Math.min(150, 1.15 * s * Math.abs(s))), q = 0.045 * Math.sqrt(rx * rx + ry * ry + rz * rz), X = (k * mx + q * rx) / 4, Y = (k * my + q * ry) / 4, Z = (k * mz + q * rz) / 4;
      f[a] += X; f[a + 1] += Y; f[a + 2] += Z; f[b] += X; f[b + 1] += Y; f[b + 2] += Z; f[d] += X; f[d + 1] += Y; f[d + 2] += Z; f[e] += X; f[e + 1] += Y; f[e + 2] += Z;
    }
    const hh = h * h, dy = this.h / (ny - 1);
    for (let k = 0, i = 0; k < n; k++, i += 3) {
      if (k % nx === 0) continue;
      const x = p[i], y = p[i + 1], z = p[i + 2];
      p[i] = x + (x - o[i]) * 0.997 + f[i] * hh; p[i + 1] = y + (y - o[i + 1]) * 0.997 + (f[i + 1] - 9.8) * hh; p[i + 2] = z + (z - o[i + 2]) * 0.997 + f[i + 2] * hh;
      o[i] = x; o[i + 1] = y; o[i + 2] = z;
    }
    for (let it = 0; it < 4; it++) for (let m = 0; m < ca.length; m++) {
      const a = ca[m], b = cb[m], x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, d = 1 - cl[m] / l, A = d * ka[m], B = d * kb[m];
      p[a] += x * A; p[a + 1] += y * A; p[a + 2] += z * A; p[b] -= x * B; p[b + 1] -= y * B; p[b + 2] -= z * B;
    }
    for (let j = 0; j < ny; j++) { const i = j * nx * 3; p[i] = o[i] = 0; p[i + 1] = o[i + 1] = -j * dy; p[i + 2] = o[i + 2] = 0; }
  }
}

// mesh whose geometry the cloth writes; it only lives while somebody looks at it
export function clothFlag(material, shared, w, h, light) {
  const nx = light ? 16 : 31, ny = light ? 10 : 19, cloth = new Cloth(w, h, nx, ny), g = new THREE.PlaneGeometry(w, h, nx - 1, ny - 1), at = g.attributes.position;
  for (let i = 0; i < 420; i++) cloth.step(1 / 75);
  at.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  const write = () => { at.array.set(cloth.p); at.needsUpdate = true; g.computeVertexNormals(); }; write();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(w * 0.4, -h * 0.8, 0), w * 1.15);
  const m = new THREE.Mesh(g, material); let last = shared.uTime.value, rest = 0;
  m.onBeforeRender = (r, s, cam) => {
    const t = shared.uTime.value; if (t === last) return;
    rest = Math.min(rest + t - last, 0.05); last = t; if (rest < 1 / 75) return;
    if (cam.position && m.getWorldPosition(m._at ??= new THREE.Vector3()).distanceToSquared(cam.position) > (light ? 14400 : 640000) && rest < 0.045) return;   // far away: 20 times a second
    while (rest >= 1 / 75) { cloth.step(1 / 75); rest -= 1 / 75; } write();
  };
  m.name = 'StateFlag'; return m;
}
