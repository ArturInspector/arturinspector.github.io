import * as THREE from 'three';

// Yard football. Every player is a `post` of the crowd with a step of its own: the one nearest to the ball in each team goes for it,
// the others keep their places round it; the ball rolls, bounces off the boards, and after a goal comes back to the middle.
const HOME = [[-0.86, 0], [-0.28, -0.5], [-0.22, 0.48], [0.18, -0.06], [-0.5, 0.05]], SHIRT = [[0xc8281c, 0x2a5fb8], [0xf0c020, 0x2a7a3a], [0xf2f2ee, 0x1f3f7a], [0xe86a1c, 0x2f8a9a]];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Game {
  constructor(x, z, yaw, hw, hd, posts, seed, n) {
    Object.assign(this, { x, z, hw, hd, c: Math.cos(yaw), s: Math.sin(yaw), yaw, wait: 0 }); this.b = { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, cool: 0, a: 0 };
    const kit = SHIRT[Math.floor(seed) % SHIRT.length], step = (p, dt) => this.step(p, dt);
    this.men = Array.from({ length: n }, (_, i) => { const team = i % 2 ? -1 : 1, k = Math.floor(i / 2) % HOME.length, [a, b] = this.out(HOME[k][0] * hw * team, HOME[k][1] * hd * team), q = { x: a, z: b, yaw: yaw + team * Math.PI / 2, kind: 'stand', act: 1, sex: 'm', step, must: 1, still: true, h: 1.62, tint: kit[i % 2], dye: 0.9, team, k, tx: 0, tz: 0 }; posts.push(q); return q; });
  }
  out(a, b) { return [this.x + this.c * a + this.s * b, this.z - this.s * a + this.c * b]; }
  into(x, z) { const a = x - this.x, b = z - this.z; return [this.c * a - this.s * b, this.s * a + this.c * b]; }

  tick(dt) {
    const b = this.b, on = this.on ??= []; on.length = 0;
    for (const q of this.men) if (q.used && q.who && q.who.bench === q && !q.who.rag) { [q.lx, q.lz] = this.into(q.who.x, q.who.z); on.push(q); }
    if (on.length < 2) return;
    b.cool -= dt;
    if (this.wait > 0) { if ((this.wait -= dt) <= 0) { b.x = b.z = b.vx = b.vz = b.vy = 0; b.y = 1.2; } }
    b.x += b.vx * dt; b.z += b.vz * dt; b.vy -= 9.8 * dt; b.y += b.vy * dt; if (b.y < 0) { b.y = 0; b.vy = b.vy < -1.2 ? -b.vy * 0.55 : 0; }
    const f = Math.exp(-(b.y > 0.05 ? 0.12 : 0.75) * dt); b.vx *= f; b.vz *= f; b.a += Math.hypot(b.vx, b.vz) * dt / 0.11;
    if (!this.wait || this.wait <= 0) {
      if (Math.abs(b.x) > this.hw - 0.25 && Math.abs(b.z) < 1.45 && b.y < 1.85) { this.wait = 2.6; b.vx *= 0.15; b.vz *= 0.15; this.goals = (this.goals || 0) + 1; }
      else if (Math.abs(b.x) > this.hw - 0.2) { b.x = Math.sign(b.x) * (this.hw - 0.2); b.vx *= -0.62; }
    } else if (Math.abs(b.x) > this.hw + 0.25) { b.x = Math.sign(b.x) * (this.hw + 0.25); b.vx = 0; }
    if (Math.abs(b.z) > this.hd - 0.2) { b.z = Math.sign(b.z) * (this.hd - 0.2); b.vz *= -0.62; }
    for (const team of [1, -1]) {
      let first = null, best = 1e9; for (const q of on) if (q.team === team) { const d = Math.hypot(q.lx - b.x - b.vx * 0.35, q.lz - b.z - b.vz * 0.35) + (q.k ? 0 : 3.5); if (d < best) { best = d; first = q; } }
      for (const q of on) if (q.team === team) {
        q.go = q === first && !(this.wait > 0);
        if (q.go) { q.tx = b.x + b.vx * 0.35 - team * 0.25; q.tz = b.z + b.vz * 0.35; }
        else { const [hx, hz] = HOME[q.k]; q.tx = hx * this.hw * team + b.x * (q.k ? 0.42 : 0.05); q.tz = hz * this.hd * team + b.z * (q.k ? 0.35 : 0.25); }
        if (b.cool < 0 && !(this.wait > 0) && b.y < 0.9 && Math.hypot(q.lx - b.x, q.lz - b.z) < 0.72) this.kick(q, on);
      }
    }
  }

  kick(q, on) {
    const b = this.b, gx = this.hw * q.team, r = Math.random(); let tx = gx, tz = (Math.random() - 0.5) * 2.6, v = 4.4 + Math.random() * 1.2, up = 0.2; const far = Math.hypot(gx - b.x, b.z);
    if (far < this.hw * 0.75 || r < 0.14) { v = 10 + Math.random() * 4; up = 1 + Math.random() * 2.6; }
    else if (r < 0.55) { const m = on.filter((o) => o !== q && o.team === q.team && (o.lx - q.lx) * q.team > -2)[0]; if (m) { tx = m.lx + q.team * 1.2; tz = m.lz; v = Math.min(9, 3.5 + Math.hypot(tx - b.x, tz - b.z) * 0.8); up = 0.6; } }
    else tz = b.z + (Math.random() - 0.5) * 5;
    const l = Math.hypot(tx - b.x, tz - b.z) || 1; b.vx = (tx - b.x) / l * v; b.vz = (tz - b.z) / l * v; b.vy = up; b.cool = v > 6 ? 0.45 : 0.28; this.hit = v;
  }

  step(p, dt) {
    const q = p.bench; q.who = p; if (p.v === undefined) p.v = 0;
    let lx = q.lx ?? 0, lz = q.lz ?? 0; if (q.lx === undefined) [lx, lz] = this.into(p.x, p.z);
    let dx = clamp(q.tx, -this.hw + 0.4, this.hw - 0.4) - lx, dz = clamp(q.tz, -this.hd + 0.4, this.hd - 0.4) - lz; const d = Math.hypot(dx, dz);
    for (const o of this.men) if (o !== q && o.lx !== undefined && o.used) { const a = lx - o.lx, b = lz - o.lz, l = Math.hypot(a, b); if (l < 1.0 && l > 0.01) { dx += a / l * (1.0 - l) * 2.5; dz += b / l * (1.0 - l) * 2.5; } }
    const want = d < 0.35 ? 0 : q.go ? 4.9 : clamp(d * 1.1, 0.9, 3.6), face = want ? Math.atan2(dx, dz) : Math.atan2(this.b.x - lx, this.b.z - lz);
    p.v += clamp(want - p.v, -9 * dt, 6.5 * dt); if (p.v < 0.05) p.v = 0;
    p.yaw += turn(face + this.yaw - p.yaw) * Math.min(1, dt * 7); p.x += Math.sin(p.yaw) * p.v * dt; p.z += Math.cos(p.yaw) * p.v * dt;
    const [a, b] = this.into(p.x, p.z), ca = clamp(a, -this.hw + 0.3, this.hw - 0.3), cb = clamp(b, -this.hd + 0.3, this.hd - 0.3); if (ca !== a || cb !== b) [p.x, p.z] = this.out(ca, cb);
    p.bx = p.x; p.bz = p.z; p.pose = p.v > 1.9 ? 'run' : null; p.gait = p.v > 0.2 ? 1 : 0; p.phase = (p.phase + dt * (p.pose ? 0.55 + p.v * 0.27 : p.gait ? p.v / (1.45 * p.h / 1.72) : 0.25)) % 1;
  }
}

export class Balls {
  constructor(scene, games, physics, sfx) {
    Object.assign(this, { games, physics, sfx, near: [] });
    const g = new THREE.IcosahedronGeometry(0.115, 2), p = g.attributes.position, c = new Float32Array(p.count * 3), n = new THREE.Vector3(), ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
    for (let i = 0; i < p.count; i += 3) { n.set(0, 0, 0); for (let k = 0; k < 3; k++) n.add(new THREE.Vector3().fromBufferAttribute(p, i + k)); n.normalize(); let m = 0; for (let k = 0; k < ico.count; k++) m = Math.max(m, n.dot(new THREE.Vector3().fromBufferAttribute(ico, k).normalize())); c.fill(m > 0.955 ? 0.02 : 0.86, i * 3, i * 3 + 9); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); this.im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), 12); this.im.name = 'YardBalls'; this.im.frustumCulled = false; this.im.castShadow = true; this.im.count = 0; scene.add(this.im); this.o = new THREE.Object3D();
  }
  update(dt, P) {
    if (Math.hypot(P.x - (this._x ?? 1e9), P.z - (this._z ?? 0)) > 25) { this._x = P.x; this._z = P.z; this.near = this.games.filter((g) => Math.abs(g.x - P.x) < 190 && Math.abs(g.z - P.z) < 190).slice(0, 12); }
    let n = 0; const o = this.o;
    for (const g of this.near) {
      g.tick(Math.min(dt, 0.05)); if (!(g.on?.length > 1)) continue; const [x, z] = g.out(g.b.x, g.b.z);
      if (g.hit) { if (Math.hypot(x - P.x, z - P.z) < 45) this.sfx?.(x, z, g.hit); g.hit = 0; }
      o.position.set(x, this.physics.groundHeight(x, z) + 0.13 + g.b.y, z); o.rotation.set(g.b.a, g.yaw + Math.atan2(g.b.vx, g.b.vz), 0, 'YXZ'); o.updateMatrix(); this.im.setMatrixAt(n++, o.matrix);
    }
    this.im.count = n; this.im.visible = n > 0; if (n) this.im.instanceMatrix.needsUpdate = true;
  }
}
