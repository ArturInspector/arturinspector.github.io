import * as THREE from 'three';

// Everything that flies about after a crash: crumbs (rice, fruit, banknotes: instanced) and bodies (pieces of real props).
const G = 9.81, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), e = new THREE.Euler();
const rnd = (a) => (Math.random() - 0.5) * 2 * a;

class Crumbs {
  constructor(root, name, geo, cap, rough, spin) {
    this.cap = cap; this.i = 0; this.spin = spin; this.awake = 0;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: rough }), cap);
    this.mesh.name = `Crumbs_${name}`; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) { this.mesh.setMatrixAt(i, m); this.mesh.setColorAt(i, c.setHex(0xffffff)); }
    this.mesh.count = 0;
    this.b = Array.from({ length: cap }, () => ({ on: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, w: 0, sx: 1, sy: 1, sz: 1, air: 0 }));
    root.add(this.mesh);
  }

  add(x, y, z, vx, vy, vz, sx, sy, sz, hex, air = 0) {
    const i = this.i++ % this.cap;
    Object.assign(this.b[i], { on: 1, x, y, z, vx, vy, vz, a: Math.random() * 6.3, w: rnd(this.spin), sx, sy, sz, air, n: 0 });
    this.mesh.setColorAt(i, c.setHex(hex)); this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }

  update(dt, physics) {
    let n = 0;
    const len = this.mesh.count;
    for (let i = 0; i < len; i++) {
      const b = this.b[i];
      if (!b.on) continue;
      n++;
      b.vy -= G * dt;
      if (b.air) { const k = Math.exp(-b.air * dt); b.vx *= k; b.vz *= k; b.vy = Math.max(b.vy, -1.6); b.x += Math.sin(b.a * 1.7) * dt * 0.8; b.z += Math.cos(b.a * 1.3) * dt * 0.8; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a += b.w * dt;
      if (!(--b.n > 0)) { b.n = 8; b.g = physics.groundHeight(b.x, b.z, b.y); }
      const f = b.g + b.sy * 0.5;
      if (b.y < f) {
        b.y = f; b.vy = Math.abs(b.vy) > 1 && !b.air ? -b.vy * 0.32 : 0; b.vx *= 0.55; b.vz *= 0.55; b.w *= 0.5;
        if (!b.vy && Math.abs(b.vx) + Math.abs(b.vz) < 0.15) b.on = 0;
      }
      const lie = b.on && b.y > f + 0.02 ? b.a : 0;
      this.mesh.setMatrixAt(i, m.compose(v.set(b.x, b.y, b.z), q.setFromEuler(e.set(lie, b.a, lie * 0.7)), s.set(b.sx, b.sy, b.sz)));
    }
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
    return n;
  }
}

const MAX_BODIES = 110;
export class Debris {
  constructor(scene, physics) {
    this.physics = physics; this.root = new THREE.Group(); this.root.name = 'Debris'; scene.add(this.root);
    this.box = new Crumbs(this.root, 'box', new THREE.BoxGeometry(1, 1, 1), 900, 0.7, 14);
    this.ball = new Crumbs(this.root, 'ball', new THREE.IcosahedronGeometry(0.5, 2), 160, 0.45, 10);
    this.bodies = [];
  }

  // n crumbs out of a point: base speed + spread + up
  spray(kind, n, p, vel, spread, up, make) {
    for (let i = 0; i < n; i++) {
      const [sx, sy, sz, hex, air] = make(i);
      this[kind].add(p.x + rnd(0.18), p.y + rnd(0.15), p.z + rnd(0.18), vel.x * (0.4 + Math.random() * 0.8) + rnd(spread), up * (0.35 + Math.random()), vel.z * (0.4 + Math.random() * 0.8) + rnd(spread), sx, sy, sz, hex, air);
    }
  }

  plov(p, vel) {
    const RICE = [0xf0c869, 0xe9bb55, 0xf5dc9a, 0xe0a944];
    this.spray('box', 260, p, vel, 2.6, 4.2, (i) => (i % 5 === 0 ? [0.02, 0.018, 0.09, 0xe8711c] : i % 23 === 0 ? [0.07, 0.05, 0.06, 0x5b3320] : [0.02, 0.018, 0.048, RICE[i % 4]]));
    this.spray('ball', 5, p, vel, 1.6, 4, () => [0.07, 0.06, 0.07, 0xefe6d2]);          // garlic heads
  }

  bills(p, vel, n = 26) {
    const C = [0x7fae8c, 0xb38bb0, 0xc99a6a, 0x86a5c4];
    this.spray('box', n, p, vel, 2.2, 5.5, (i) => [0.17, 0.004, 0.08, C[i % 4], 2.2]);
  }

  // obj: a group or mesh centred on its own middle, size: half extents
  body(obj, half, pos, quat, vel, spin, life = 40) {
    if (this.bodies.length >= MAX_BODIES) this.root.remove(this.bodies.shift().obj);
    obj.position.copy(pos); obj.quaternion.copy(quat);
    this.root.add(obj);
    const b = { obj, half, vel: vel.clone(), w: spin.clone(), life, rest: 0 };
    this.bodies.push(b);
    return b;
  }

  _low(b) {       // how far the turned box reaches down from its middle
    const Q = b.obj.quaternion;
    return Math.abs(v.copy(X).applyQuaternion(Q).y) * b.half.x + Math.abs(v.copy(Y).applyQuaternion(Q).y) * b.half.y + Math.abs(v.copy(Z).applyQuaternion(Q).y) * b.half.z;
  }

  update(dt) {
    this.active = this.box.update(dt, this.physics) + this.ball.update(dt, this.physics);
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i], o = b.obj;
      if ((b.life -= dt) < 0) { o.position.y -= dt * 0.4; if (b.life < -3) { this.root.remove(o); this.bodies.splice(i, 1); } continue; }
      if (b.rest > 0.4) continue;
      this.active++;
      b.vel.y -= G * dt;
      o.position.addScaledVector(b.vel, dt);
      const w = b.w.length();
      if (w > 1e-3) o.quaternion.premultiply(q.setFromAxisAngle(v.copy(b.w).divideScalar(w), w * dt)).normalize();
      if (Math.abs(b.vel.x) + Math.abs(b.vel.z) > 0.8) {
        const h = this.physics.resolveCircle(o.position.x, o.position.z, 0.15, 0);
        if (h.hit && !(h.ref && h.ref.top < o.position.y)) {
          o.position.x = h.x; o.position.z = h.z;
          const n = b.vel.x * h.nx + b.vel.z * h.nz; if (n < 0) { b.vel.x -= 1.4 * n * h.nx; b.vel.z -= 1.4 * n * h.nz; }
        }
      }
      const f = this.physics.groundHeight(o.position.x, o.position.z, o.position.y) + this._low(b);
      if (o.position.y > f) { b.rest = 0; continue; }
      o.position.y = f;
      if (b.vel.y < 0) b.vel.y = b.vel.y < -1.2 ? -b.vel.y * 0.28 : 0;
      const k = Math.exp(-5 * dt); b.vel.x *= k; b.vel.z *= k; b.w.multiplyScalar(Math.exp(-6 * dt));
      // lies down on the nearest side
      let best = null, by = 0;
      const tall = b.half.y > 0.5 && b.half.y > 0.8 * Math.min(b.half.x, b.half.z);      // a scooter or an umbrella does not land on its feet
      for (const ax of tall ? [X, Z] : [X, Y, Z]) { v.copy(ax).applyQuaternion(o.quaternion); if (Math.abs(v.y) > Math.abs(by)) { by = v.y; best = ax; } }
      v.copy(best).applyQuaternion(o.quaternion); s.set(0, Math.sign(by) || 1, 0);
      o.quaternion.premultiply(q.setFromUnitVectors(v, s).slerp(new THREE.Quaternion(), Math.exp(-7 * dt)));
      b.rest = Math.abs(by) > 0.997 && b.vel.lengthSq() < 0.05 ? b.rest + dt : 0;
    }
  }
}

const cache = new Map();
// Cuts the triangles of a prop (parts share one space) into cells: pieces with the real texture. -> [{ parts, mid, half }]
export function pieces(key, parts, [nx, ny, nz]) {
  if (cache.has(key)) return cache.get(key);
  const bb = new THREE.Box3();
  for (const p of parts) { if (!p.geometry.boundingBox) p.geometry.computeBoundingBox(); bb.union(p.geometry.boundingBox); }
  const S = bb.getSize(new THREE.Vector3()), cells = new Map(), mid = new THREE.Vector3();
  const cut = (x, lo, len, n, j) => Math.max(0, Math.min(n - 1, Math.floor(((x - lo) / (len || 1) + j) * n)));
  // a big triangle (the earth of a flower bed, a side of a kiosk) is halved until it is no longer than a piece, or it would fly about as a sail
  const long = Math.max(S.x / nx, S.y / ny, S.z / nz, 0.25) * 1.15, NAMES = ['position', 'normal', 'uv', 'color'];
  parts.forEach((p, pi) => {
    const g = p.geometry, I = g.index, n = I ? I.count : g.attributes.position.count, own = g.attributes.piece;   // a prop may say itself what it falls apart into
    const At = NAMES.map((k) => g.attributes[k]).filter(Boolean), read = (i) => { const o = []; for (const A of At) for (let d = 0; d < A.itemSize; d++) o.push(A.getComponent(i, d)); return o; };
    const half = (p, q) => p.map((v, i) => (v + q[i]) / 2), far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const put = (T, k0, deep) => {
      if (k0 === null && deep < 7) {
        const e = [far(T[0], T[1]), far(T[1], T[2]), far(T[2], T[0])], q = e.indexOf(Math.max(...e));
        if (e[q] > long) { const [A, B, C] = [T[q], T[(q + 1) % 3], T[(q + 2) % 3]], M = half(A, B); put([A, M, C], k0, deep + 1); put([M, B, C], k0, deep + 1); return; }
      }
      mid.set(T[0][0] + T[1][0] + T[2][0], T[0][1] + T[1][1] + T[2][1], T[0][2] + T[1][2] + T[2][2]).divideScalar(3);
      const jag = Math.sin(mid.x * 9 + mid.z * 7) * 0.04 + Math.sin(mid.y * 13) * 0.04;    // broken edge, not a clean cut
      const k = k0 ?? cut(mid.x, bb.min.x, S.x, nx, jag) * 100 + cut(mid.y, bb.min.y, S.y, ny, jag) * 10 + cut(mid.z, bb.min.z, S.z, nz, jag);
      let cell = cells.get(k); if (!cell) cells.set(k, cell = parts.map(() => [])); cell[pi].push(...T);
    };
    for (let t = 0; t < n; t += 3) { const id = [0, 1, 2].map((k) => (I ? I.getX(t + k) : t + k)); put(id.map(read), own ? own.getX(id[0]) : null, 0); }
  });
  const out = [...cells.values()].map((cell) => {
    const box = new THREE.Box3(), geos = [];
    cell.forEach((L, pi) => {
      if (!L.length) return;
      const src = parts[pi].geometry, g = new THREE.BufferGeometry(); let at = 0;
      for (const n of NAMES) {
        const A = src.attributes[n]; if (!A) continue; const w = A.itemSize, arr = new Float32Array(L.length * w);
        L.forEach((o, k) => { for (let d = 0; d < w; d++) arr[k * w + d] = o[at + d]; }); at += w;
        g.setAttribute(n, new THREE.BufferAttribute(arr, w));
      }
      g.computeBoundingBox(); box.union(g.boundingBox); geos.push([g, pi]);
    });
    const c0 = box.getCenter(new THREE.Vector3());
    for (const [g] of geos) { g.translate(-c0.x, -c0.y, -c0.z); g.computeBoundingSphere(); }
    return { geos, mid: c0, half: box.getSize(new THREE.Vector3()).multiplyScalar(0.5) };
  });
  cache.set(key, out);
  return out;
}
