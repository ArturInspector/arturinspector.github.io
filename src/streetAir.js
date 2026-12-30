import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp } from './config.js';

// The small life between the big things: pigeons that peck by the stalls and burst up in front of a wheel, and leaves,
// receipts and bags that lie in the gutter, creep in the wind and whirl up behind every passing car.
const PI = Math.PI, R = (a, b) => a + Math.random() * (b - a), C = new THREE.Color();
const tone = (g, hex, wing = 0, head = 0) => {
  const n = g.attributes.position.count, c = new Float32Array(n * 3), a = new Float32Array(n * 2), rgb = C.set(hex).toArray();
  for (let i = 0; i < n; i++) { c.set(rgb, i * 3); a[i * 2] = wing; a[i * 2 + 1] = head; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aPart', new THREE.BufferAttribute(a, 2)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g;
};

// ---------------------------------------------------------------- pigeons
const FLOCKS = 7, EACH = 12;

function pigeon() {
  const parts = [
    tone(new THREE.SphereGeometry(1, 8, 6).scale(0.062, 0.066, 0.135).rotateX(-0.28).translate(0, 0.135, 0), 0x97a0ad),
    tone(new THREE.SphereGeometry(1, 7, 5).scale(0.040, 0.062, 0.045).rotateX(0.35).translate(0, 0.205, 0.105), 0x3f6a5c, 0, 0.6),
    tone(new THREE.SphereGeometry(1, 7, 5).scale(0.031, 0.031, 0.038).translate(0, 0.262, 0.130), 0x59626e, 0, 1), tone(new THREE.ConeGeometry(0.010, 0.032, 4).rotateX(PI / 2).translate(0, 0.257, 0.180), 0x2a2724, 0, 1),
    tone(new THREE.BoxGeometry(0.075, 0.010, 0.13).rotateX(-0.22).translate(0, 0.098, -0.175), 0x3c424b),
    tone(new THREE.BoxGeometry(0.008, 0.075, 0.008).translate(0.026, 0.037, 0.0), 0xb0524a), tone(new THREE.BoxGeometry(0.008, 0.075, 0.008).translate(-0.026, 0.037, 0.0), 0xb0524a),
  ];
  for (const s of [-1, 1]) {   // spread wings; the shader folds them onto the back of a bird that walks
    const g = new THREE.PlaneGeometry(0.30, 0.15, 3, 1).rotateX(-PI / 2).translate(0.15, 0, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.30, z = p.getZ(i); p.setX(i, x * 0.33 * s); p.setZ(i, z * (1 - 0.55 * x * x) - 0.05 * x * x); }
    if (s < 0) g.index.array.reverse();
    g.computeVertexNormals(); const w = tone(g, 0xaab2bd, s), c = w.attributes.color, q = w.attributes.position;
    for (let i = 0; i < q.count; i++) if (q.getZ(i) < -0.03 || Math.abs(q.getX(i)) > 0.24) c.setXYZ(i, 0.035, 0.040, 0.050);
    parts.push(w);
  }
  const g = mergeGeometries(parts); return g;
}

class Pigeons {
  constructor(scene, physics, spots) {
    Object.assign(this, { physics, spots }); this.t = 0; this.N = FLOCKS * EACH;
    const g = new THREE.InstancedBufferGeometry().copy(pigeon()), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFly', this.A);   // flying, wing phase, peck
    m.customProgramCacheKey = () => 'pigeon';
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPart; attribute vec3 aFly;')
        .replace('#include <begin_vertex>', `vec3 transformed = position;
if (aPart.x != 0.0) {
  float _d = abs(position.x), _a = sin(aFly.y) * 0.95 + 0.18, _b = _a + sin(aFly.y - 0.9) * 0.45 * smoothstep(0.08, 0.33, _d);
  vec3 _up = vec3(aPart.x * (0.045 + _d * cos(_b)), 0.165 + _d * sin(_b), position.z);
  vec3 _in = vec3(aPart.x * (0.046 + 0.018 * smoothstep(0.0, 0.1, _d) - 0.10 * _d + abs(position.z) * 0.06), 0.172 + position.z * 0.55 - _d * 0.20, position.z * 0.35 - _d * 0.62 + 0.055);
  transformed = mix(_in, _up, aFly.x);
}
transformed.yz += aPart.y * mix(vec2(-0.20, 0.055), vec2(-0.055, 0.03), aFly.x) * max(aFly.z, aFly.x);
if (aPart.x == 0.0 && position.y < 0.075) transformed.y = mix(transformed.y, 0.10, aFly.x);`);
    };
    const im = this.im = new THREE.InstancedMesh(g, m, this.N); im.name = 'Pigeons'; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const tint = [0xffffff, 0xffffff, 0xdfe5ee, 0xb9c0c9, 0xf6efe4, 0xc9a68a, 0x8d949e];
    for (let i = 0; i < this.N; i++) im.setColorAt(i, C.set(tint[Math.floor(Math.random() ** 1.4 * tint.length)]));
    this.f = Array.from({ length: FLOCKS }, (_, k) => ({ k, on: false, wait: k * 0.4, birds: Array.from({ length: EACH }, () => ({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, fly: 0, ph: Math.random() * 6, peck: 0, tt: 0, st: 0, s: R(0.92, 1.12) })) }));
    scene.add(im); this.o = new THREE.Object3D(); this.o.rotation.order = 'YXZ';
  }

  _place(f, P, near, far) {
    for (let k = 0; k < 40; k++) {
      const s = this.spots[Math.floor(Math.random() * this.spots.length)]; if (!s) return false;
      const d = Math.hypot(s[0] - P.x, s[1] - P.z); if (d < near || d > far) continue;
      const a = R(0, 2 * PI), x = s[0] + Math.sin(a) * R(2.5, 5), z = s[1] + Math.cos(a) * R(2.5, 5), h = this.physics.groundHeight(x, z);
      if (h < 0.1 || h > 0.3 || this.physics.resolveCircle(x, z, 0.8, h).hit || this.f.some((o) => o !== f && o.on && Math.hypot(o.x - x, o.z - z) < 14)) continue;
      f.x = x; f.z = z; f.h = h; return true;
    }
    return false;
  }

  _near(P) { if (Math.hypot(P.x - (this._nx ?? 1e9), P.z - this._nz) < 60) return; this._nx = P.x; this._nz = P.z; this.spots = this.all.filter((s) => Math.abs(s[0] - P.x) < 210 && Math.abs(s[1] - P.z) < 210); }

  update(dt, P, v, cars, night) {
    this.all ??= this.spots; this._near(P); this.t += dt; let live = false; const o = this.o;
    for (const f of this.f) {
      const d = f.on ? Math.hypot(f.x - P.x, f.z - P.z) : 1e9;
      if (f.on && f.state === 'ground' && d > 190) f.on = false;
      if (!f.on) {
        f.wait -= dt; if (f.wait > 0 || night > 0.7) { if (!f.off) { f.off = true; for (let i = 0; i < EACH; i++) { o.position.set(0, -80, 0); o.scale.setScalar(0.001); o.updateMatrix(); this.im.setMatrixAt(f.k * EACH + i, o.matrix); } this.im.instanceMatrix.needsUpdate = true; } continue; }
        f.wait = 1.5; if (!this._place(f, P, 28, 150)) continue;
        f.on = true; f.off = false; f.state = 'ground'; f.n = Math.floor(R(6, EACH + 1));
        f.birds.forEach((b, i) => { const a = R(0, 6.3), r = Math.sqrt(Math.random()) * 1.9; Object.assign(b, { x: f.x + Math.sin(a) * r, z: f.z + Math.cos(a) * r, y: i < f.n ? f.h : -80, yaw: R(0, 6.3), fly: 0, st: 0, tt: R(0, 2) }); });
      }
      live = true;
      if (f.state === 'ground') {
        let sx = 0, sz = 0, fear = d < 2.6 + v * 0.55 ? 1 : 0; if (fear) { sx = f.x - P.x; sz = f.z - P.z; }
        if (!fear) for (const c of cars) { const p = c.node.position, q = Math.hypot(p.x - f.x, p.z - f.z); if (q < 3.4 && c.v > 2) { fear = 1; sx = f.x - p.x; sz = f.z - p.z; break; } }
        if (fear || (night > 0.8 && Math.random() < dt * 0.2)) {
          const l = Math.hypot(sx, sz) || 1; f.state = 'air'; f.t = 0; f.T = R(7, 13); f.dir = Math.atan2(sx / l, sz / l); f.spin = Math.random() < 0.5 ? 1 : -1; f.rad = R(9, 16); f.top = R(8, 14); f.ox = f.x; f.oz = f.z; f.land = null; this.burst?.(f.x, f.z, f.n);
          for (const b of f.birds) { b.st = 1; b.tt = R(0, 0.35) * (1 + Math.hypot(b.x - P.x, b.z - P.z) * 0.12); b.a = f.dir + R(-0.7, 0.7); b.r = R(0.75, 1.25); b.hh = R(-1.6, 1.6); }
        }
      } else {
        f.t += dt; if (f.t > f.T && !f.land) { f.land = night < 0.7 && this._place(f, P, v > 3 ? 25 : 9, 90) ? 1 : 0; if (!f.land) f.T = f.t + 3; if (night > 0.7 && f.t > 20) { f.on = false; f.wait = 5; continue; } f.birds.forEach((b) => { const a = R(0, 6.3), r = Math.sqrt(Math.random()) * 1.9; b.gx = f.x + Math.sin(a) * r; b.gz = f.z + Math.cos(a) * r; }); }
        if (f.land && f.birds.every((b, i) => i >= f.n || b.st === 0)) { f.state = 'ground'; }
      }
      for (let i = 0; i < EACH; i++) {
        const b = f.birds[i], id = f.k * EACH + i; if (i >= f.n) { o.position.set(0, -80, 0); o.scale.setScalar(0.001); o.updateMatrix(); this.im.setMatrixAt(id, o.matrix); continue; }
        let pitch = 0, roll = 0;
        if (b.st === 0) {                                   // on foot: a few steps, a stop, a peck
          b.fly = Math.max(0, b.fly - dt * 4); b.tt -= dt;
          if (b.tt < 0) { b.go = Math.random() < 0.55 ? R(0.12, 0.42) : 0; b.tt = R(0.5, 2.2); b.pk = !b.go && Math.random() < 0.75; const back = Math.hypot(b.x - f.x, b.z - f.z) > 2.2; b.ty = back ? Math.atan2(f.x - b.x, f.z - b.z) : b.yaw + R(-1.2, 1.2); }
          let dy = (b.ty ?? b.yaw) - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); b.yaw += dy * Math.min(1, dt * 5); b.x += Math.sin(b.yaw) * (b.go || 0) * dt; b.z += Math.cos(b.yaw) * (b.go || 0) * dt; b.y = f.h;
          b.peck = lerp(b.peck, b.pk ? Math.max(0, Math.sin(this.t * 9 + b.ph)) : b.go ? 0.16 + 0.16 * Math.sin(this.t * 17 + b.ph) : 0, Math.min(1, dt * 16)); b.vx = b.vz = b.vy = 0;
        } else {
          b.tt -= dt; if (b.tt > 0) { b.peck *= 0.8; } else {
            let tx, tz, ty, sp = 8.5;
            if (f.land) { tx = b.gx; tz = b.gz; ty = f.h; const q = Math.hypot(tx - b.x, tz - b.z); ty += Math.min(q * 0.42, f.top); sp = clamp(q * 1.6, 1.2, 9); if (q < 0.25 && b.y < f.h + 0.12) { b.st = 0; b.y = f.h; b.tt = R(0.2, 1); continue; } }
            else { const a = f.dir + f.spin * f.t * 0.62 + (b.a - f.dir) * 0.35, r = f.rad * b.r * Math.min(1, 0.35 + f.t * 0.35); tx = f.ox + Math.sin(f.dir) * f.rad + Math.sin(a) * r; tz = f.oz + Math.cos(f.dir) * f.rad + Math.cos(a) * r; ty = f.top + b.hh; if (f.t < 1.4) { tx = b.x + Math.sin(b.a) * 6; tz = b.z + Math.cos(b.a) * 6; } }
            const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, l = Math.hypot(dx, dz) || 1, k = Math.min(1, dt * 2.6), yaw0 = Math.atan2(b.vx, b.vz);
            b.vx += (dx / l * sp - b.vx) * k; b.vz += (dz / l * sp - b.vz) * k; b.vy += (clamp(dy * 1.5, -3.2, f.t < 1.6 ? 5.2 : 3) - b.vy) * Math.min(1, dt * 4);
            b.x += b.vx * dt; b.y = Math.max(f.h, b.y + b.vy * dt); b.z += b.vz * dt; b.yaw = Math.atan2(b.vx, b.vz); let t = b.yaw - yaw0; t = Math.atan2(Math.sin(t), Math.cos(t));
            pitch = -clamp(b.vy * 0.12, -0.35, 0.6); roll = clamp(-t / Math.max(dt, 0.004) * 0.35, -0.7, 0.7); b.fly = Math.min(1, b.fly + dt * 7); b.ph += dt * (b.vy > 0.6 || sp < 4 ? 46 : 27); b.peck = 0;
          }
        }
        o.position.set(b.x, b.y, b.z); o.rotation.set(pitch, b.yaw, roll); o.scale.setScalar(b.s); o.updateMatrix(); this.im.setMatrixAt(id, o.matrix); this.A.setXYZ(id, b.fly, b.ph % (2 * PI), b.peck);
      }
      this.im.instanceMatrix.needsUpdate = true; this.A.needsUpdate = true;
    }
    this.im.visible = live;
  }
}

// ---------------------------------------------------------------- leaves, paper, bags
const LITTER = 170, REACH = 42;
const KINDS = [{ s: [0.026, 0.05], c: [0xb98a2e, 0x9a5b22, 0xc7a640, 0x7d6a2a, 0x8a3f1c], w: 1, n: 0.74 }, { s: [0.045, 0.09], c: [0xe9e6dc, 0xd8d2c0, 0xf2f2ee], w: 0.8, n: 0.18 }, { s: [0.11, 0.17], c: [0xf4f6f8, 0x9ec7e8, 0xf0d27a], w: 1.5, n: 0.08 }];

class Litter {
  constructor(scene, physics) {
    this.physics = physics; this.t = 0;
    const g = new THREE.PlaneGeometry(2, 1.4, 4, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.42 * x * x - 0.22 * y * y + 0.18 * x * y); p.setY(i, y * (1 - 0.34 * x * x)); }
    g.rotateX(-PI / 2); g.computeVertexNormals();
    const im = this.im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), LITTER); im.name = 'Litter'; im.frustumCulled = false; im.receiveShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.p = Array.from({ length: LITTER }, (_, i) => { let k = i / LITTER, K = KINDS[0]; for (const q of KINDS) { K = q; if ((k -= q.n) < 0) break; } im.setColorAt(i, C.set(K.c[Math.floor(Math.random() * K.c.length)])); return { K, s: R(...K.s), x: 1e9, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: R(0, 6), b: 0, c: 0, wa: 0, wb: 0, up: false, h: 0 }; });
    scene.add(im); this.o = new THREE.Object3D();
  }

  update(dt, cam, me, cars, wet, snow) {
    this.im.visible = snow < 0.35; if (!this.im.visible) return;
    this.t += dt; const near = this._cars ??= []; near.length = 0; if (me.v > 4) near.push(me);
    for (const c of cars) { const p = c.node.position; if (c.v > 4 && Math.abs(p.x - cam.x) < REACH && Math.abs(p.z - cam.z) < REACH) near.push({ x: p.x, z: p.z, fx: Math.sin(c.node.rotation.y), fz: Math.cos(c.node.rotation.y), v: c.v, w: 1.5 }); }
    const o = this.o, gust = Math.max(0, Math.sin(this.t * 0.31) * Math.sin(this.t * 0.83 + 1)) ** 2 * 5.5 * (1 - 0.8 * wet);
    for (let i = 0; i < LITTER; i++) {
      const p = this.p[i], dx = p.x - cam.x, dz = p.z - cam.z;
      if (dx * dx + dz * dz > REACH * REACH) {
        const far = Math.abs(dx) > REACH * 3, a = far ? R(0, 2 * PI) : Math.atan2(-dx, -dz) + R(-1.2, 1.2), r = far ? Math.sqrt(Math.random()) * REACH : R(0.82, 0.98) * REACH;
        p.x = cam.x + Math.sin(a) * r; p.z = cam.z + Math.cos(a) * r; p.h = this.physics.groundHeight(p.x, p.z); p.y = p.h + 0.012; p.vx = p.vy = p.vz = 0; p.up = false; p.b = p.c = 0;
        if (this.physics.resolveCircle(p.x, p.z, 0.1, p.h).hit) { p.x = 1e9; o.position.set(0, -90, 0); o.scale.setScalar(0.001); o.updateMatrix(); this.im.setMatrixAt(i, o.matrix); p.x = cam.x + REACH * 2; continue; }
      }
      let kick = 0;
      for (const c of near) {
        const ax = p.x - c.x, az = p.z - c.z, al = ax * c.fx + az * c.fz, si = ax * c.fz - az * c.fx; if (al > 2.4 || al < -6 || Math.abs(si) > c.w + 0.9 || p.y > p.h + 2) continue;
        const f = clamp(c.v / 15, 0, 1.4) * (1 - Math.abs(si) / (c.w + 1)) * (1 - 0.75 * wet) * dt * 22; if (f <= 0) continue;
        p.vx += (c.fx * 3.4 + c.fz * Math.sign(si) * 2.2 + R(-1, 1)) * f * 0.55; p.vz += (c.fz * 3.4 - c.fx * Math.sign(si) * 2.2 + R(-1, 1)) * f * 0.55; p.vy += R(0.6, 2.6) * f * 0.55; kick = 1;
      }
      if (gust > 1.6 && !p.up && Math.random() < dt * 0.5 * p.K.w) { p.vy += R(0.3, 1.1); kick = 1; }
      if (kick && !p.up) { p.up = true; p.wa = R(-9, 9); p.wb = R(-9, 9); }
      if (p.up) {
        const k = Math.exp(-1.5 * dt / p.K.w); p.vx = p.vx * k + gust * 0.8 * (1 - k); p.vz = p.vz * k + gust * 0.35 * (1 - k); p.vy = p.vy * k - 2.1 * dt / p.K.w; const sw = Math.sin(this.t * 5 + i) * 0.5;
        p.x += (p.vx + sw) * dt; p.y += p.vy * dt; p.z += (p.vz - sw * 0.6) * dt; p.b += p.wa * dt; p.c += p.wb * dt; p.a += p.wa * 0.4 * dt;
        if (p.y < p.h + 0.4) p.h = this.physics.groundHeight(p.x, p.z);
        if (p.y <= p.h + 0.012) { p.y = p.h + 0.012; const v = Math.hypot(p.vx, p.vz); if (v < 0.35) { p.up = false; p.b = R(-0.12, 0.12); p.c = R(-0.12, 0.12); p.vx = p.vz = p.vy = 0; } else { p.vx *= 0.93; p.vz *= 0.93; p.vy = v > 1.2 ? R(0.1, 0.5) : 0; } }
        p.vx = clamp(p.vx, -9, 9); p.vz = clamp(p.vz, -9, 9); p.vy = clamp(p.vy, -3, 3.4);
      } else if (!p.moved || p.moved !== p.x) p.moved = p.x; else continue;      // lies still: its matrix is up to date
      o.position.set(p.x, p.y, p.z); o.rotation.set(p.b, p.a, p.c); o.scale.setScalar(p.s); o.updateMatrix(); this.im.setMatrixAt(i, o.matrix); this.im.instanceMatrix.needsUpdate = true;
    }
  }
}

export class StreetAir {
  constructor({ scene, physics, spots, shared, life }) { this.life = life; this.shared = shared; this.pigeons = new Pigeons(scene, physics, spots); this.litter = new Litter(scene, physics); }

  update(dt, camera, player, car, bike) {
    if (dt <= 0) return; dt = Math.min(dt, 0.05);
    const on = player.driving ? car : player.biking ? bike : player, P = on.position, yaw = on.yaw || 0, v = Math.abs(on.speed || 0), s = this.shared, me = this._me ??= {};
    Object.assign(me, { x: P.x, z: P.z, fx: Math.sin(yaw), fz: Math.cos(yaw), v, w: player.driving ? 1.5 : 0.7 });
    this.pigeons.update(dt, P, v, this.life.cars, s.uNight?.value || 0);
    this.litter.update(dt, camera.position, me, this.life.cars, bike.wet || 0, bike.snow || 0);
  }
}
