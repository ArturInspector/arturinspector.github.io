import * as THREE from 'three';
import { box, rod } from './dressing.js';
import { join } from './busy.js';
import { vertexMat, rnd } from './dressing.js';
import { RAMPS } from './spots.js';

// Ramps of planks on a steel frame, and what counts as a trick: a jump, a slide, a car passed within a hand's breadth.
const W = 3.4, L = 6.4, H = 1.42, KEY = 'bishkek_jump_v1';

// its lip at +z, its foot at -z, the ground at 0
function ramp() {
  const out = [], a = Math.atan2(H, L), len = Math.hypot(H, L), n = 24, tilt = new THREE.Matrix4().makeRotationX(-a), at = (g, z, y = 0) => g.translate(0, y, z).applyMatrix4(tilt).translate(0, H / 2, 0);
  for (let i = 0; i < n; i++) { const z = -len / 2 + (i + 0.5) * len / n, c = new THREE.Color([0x9a7446, 0xa98252, 0x8a673c, 0xb08c5c][Math.floor(rnd(i, 3) * 4)]).multiplyScalar(0.85 + 0.3 * rnd(i, 9)); out.push(at(box(W + 0.10 * (rnd(i, 1) - 0.5), 0.05, len / n - 0.012, 0.03 * (rnd(i, 5) - 0.5), 0, 0, c.getHex(), 0.85), z, -0.028)); }
  for (const s of [-1, 1]) {      // the painted edges and the frame under them
    for (let i = 0; i < 12; i++) out.push(at(box(0.16, 0.012, len / 12, s * (W / 2 - 0.08), 0, 0, i % 2 ? 0xf2b705 : 0x15151a, 0.5), -len / 2 + (i + 0.5) * len / 12, 0.004));
    const X = s * (W / 2 - 0.12), Y = (z) => H * (z / L + 0.5) - 0.09; out.push(rod([X, 0.03, -L / 2 + 0.5], [X, 0.03, L / 2 - 0.05], 0.035, 0x7a2f1c, 0.6, 0.5, 8), rod([X, Y(-L / 2 + 0.4), -L / 2 + 0.4], [X, Y(L / 2 - 0.05), L / 2 - 0.05], 0.04, 0x7a2f1c, 0.6, 0.5, 8));
    for (let k = 1; k < 6; k++) { const z = -L / 2 + k * L / 5 - 0.07, p = z - L / 5; out.push(rod([X, 0.03, z], [X, Y(z), z], 0.03, 0x86371f, 0.6, 0.5, 7)); if (k > 1) out.push(rod([X, 0.03, z], [X, Y(p), p], 0.02, 0x86371f, 0.6, 0.5, 6)); }
  }
  for (const z of [-0.6, 1.2, L / 2 - 0.07]) out.push(rod([-W / 2 + 0.12, H * (z / L + 0.5) - 0.1, z], [W / 2 - 0.12, H * (z / L + 0.5) - 0.1, z], 0.03, 0x7a2f1c, 0.6, 0.5, 7));
  for (let i = 0; i < 9; i++) out.push(box(W / 9, 0.2, 0.03, -W / 2 + (i + 0.5) * W / 9, H - 0.17, L / 2 + 0.02, i % 2 ? 0xe8e8ea : 0xc22418, 0.5));      // seen from behind: a barrier
  return join(out);
}

export class Stunts {
  constructor(o) {
    Object.assign(this, o);                              // scene physics player car bike life chaos audio fx dialogue hud race()
    this.stats = { jumps: 0, close: 0, slides: 0, best: 0 }; try { this.best = Number(localStorage.getItem(KEY)) || 0; } catch { this.best = 0; } this.slide = 0; this.hitT = 0; this.air = null; this.near = new Map();
    const im = (this.mesh = new THREE.InstancedMesh(ramp(), vertexMat(), RAMPS.length)), m = new THREE.Matrix4(); im.name = 'Ramps'; im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
    RAMPS.forEach(([x, z, yaw], i) => {
      const s = Math.sin(yaw), c = Math.cos(yaw), g = this.physics.groundHeight(x, z, 0), u = [-c, s], lip = [x + s * L / 2, z + c * L / 2], a = [lip[0] - u[0] * W / 2, lip[1] - u[1] * W / 2], b = [lip[0] + u[0] * W / 2, lip[1] + u[1] * W / 2];
      im.setMatrixAt(i, m.makeRotationY(yaw).setPosition(x, g, z)); this.physics.addPlatform([a, b, [b[0] + s * 0.12, b[1] + c * 0.12], [a[0] + s * 0.12, a[1] + c * 0.12]], H, a, u, W, L, g);
      // from behind it is a wall; lower than the lip, or the nose of a car on its way up would catch on it
      this.physics.addBox(lip[0] + s * 0.16, lip[1] + c * 0.16, W, 0.08, yaw, g + 0.55); const B = this.physics.boxes[this.physics.boxes.length - 1]; B.lv = true; B.bottom = g;
    });
    this.scene.add(im); this.car.onLand = (v, T, d) => this._land(v, T, d); this.car.onFly = () => { const C = this.car, r = RAMPS.some(([x, z]) => Math.hypot(C.position.x - x, C.position.z - z) < L); if (r && C.speed > 11) { this.chaos.slowCd = 0; this.chaos.slow(1.0, 0.38); } };
  }

  _land(v, T, d) {
    const C = this.car, P = C.position; if (v > 2) { this.player.addShake(Math.min(0.4, v * 0.05)); this.audio.play3d(v > 6 ? 'crash_heavy' : 'bump_1', P.x, P.z, Math.min(0, v - 9)); for (let i = 0; i < 10; i++) { const a = i * 0.63; this.fx.puff('dust', P.x + Math.cos(a) * 1.2, P.y + 0.1, P.z + Math.sin(a) * 1.2, Math.cos(a) * 3 + C.vx * 0.3, 0.6, Math.sin(a) * 3 + C.vz * 0.3, 1.4, 0.8); } if (v > 4) this.fx.sparks(P.x, P.y + 0.15, P.z, C.vx, C.vz, 26, 1.6); }
    if (this.player.driving) this.jumped(d, T);
  }
  jumped(d, T, least = 9) {
    if (d < least || T < 0.45 || this.race()?.on) return; this.stats.jumps++; const n = Math.round(d); this.stats.best = Math.max(this.stats.best, n); this.chaos.score(`Прыжок: ${n} м`, n * 10, this.player.position); this.chaos.emit('stunt', 'jump'); this.dialogue && this.chaos.bark('say_jump', 12);
    if (n > this.best) { if (this.best) this.hud.showToast(`Новый рекорд: ${n} м`, 3); this.best = n; try { localStorage.setItem(KEY, String(n)); } catch { /* ignore */ } }
  }

  update(dt) {
    const P = this.player, C = this.car, B = this.bike; this.hitT -= dt; if (this.race()?.on) return;
    // the moped flies by its own springs (ride.js); it is lighter and slower, so its jump counts from six metres
    if (P.biking && !P.fallen && B.ride.air > 0) this.air ??= { x: B.position.x, z: B.position.z, t: 0 }; else if (this.air) { const a = this.air; this.air = null; if (P.biking && !P.fallen) this.jumped(Math.hypot(B.position.x - a.x, B.position.z - a.z), a.t, 6); } if (this.air) this.air.t += dt;
    const V = P.driving ? C : P.biking ? B : null; if (!V) { this.slide = 0; return; } const spd = Math.abs(V.speed);
    if (P.driving && !C.air) {      // sideways
      const a = spd > 8 ? Math.abs((C.vx * Math.cos(C.yaw) - C.vz * Math.sin(C.yaw)) / spd) : 0, on = a > 0.28 && a < 0.96; if (on) { this.slide += dt; this.gap = 0; } else if (this.slide > 0 && (this.gap += dt) > 0.35) { if (this.slide > 1.5) { this.stats.slides++; this.chaos.score('Боком', Math.round(this.slide * 25), P.position); this.chaos.emit('stunt', 'slide'); } this.slide = 0; }
    }
    // past a moving car without touching it
    if (spd < 13) { this.near.clear(); return; } const s = Math.sin(V.yaw), c = Math.cos(V.yaw), hw = P.driving ? (C.size?.wid || 1.8) / 2 : 0.4;
    for (const q of this.life.cars) {
      if (q.lane < 0 || !q.node.visible) continue; const dx = q.node.position.x - V.position.x, dz = q.node.position.z - V.position.z; if (dx * dx + dz * dz > 100) { this.near.delete(q); continue; }
      const f = dx * s + dz * c, l = Math.abs(dx * c - dz * s) - hw - q.width / 2, was = this.near.get(q); this.near.set(q, f);
      if (was > 0 && f <= 0 && l > 0 && l < 0.85 && this.hitT <= 0 && !C.air) { const rel = Math.hypot(V.speed * s - Math.sin(q.yaw) * q.v, V.speed * c - Math.cos(q.yaw) * q.v); if (rel > 13) { this.stats.close++; this.chaos.score('Впритирку', 25, P.position); this.chaos.emit('stunt', 'close'); this.chaos.sfx.whoosh?.(q.node.position.x, q.node.position.z); } }
    }
  }
}
