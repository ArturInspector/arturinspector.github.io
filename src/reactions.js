import { clamp, lerpAngle } from './config.js';
import { bend } from './limbs.js';

// People of the street answer to what happens beside them. A car that just missed somebody: he jumps back, turns after it and shakes
// his fist. A horn: hands over the ears, or a word back. Somebody is run over: one screams with her hands on her head, one waves for
// help, one films, the rest run. A jump or a slide: they cheer and clap. A car on the pavement, a rare car, a wreck that still
// rolls, a shoulder in the crowd, a greeting. Words come from the pools of story/*/script.txt, shouts from recorded voices (sfx.js).
const POSE = {
  fist(L, t, g) { const n = L.neck; L.arm(-1, -0.2, n + 0.24 + 0.07 * Math.sin(t * 13), 0.3, g, 0.8, -0.3, -0.3); L.fist(-1, g, 0, -0.3, 1); L.turn(L.b.spine, 1, 0, 0, 0.12 * g); },
  ears(L, t, g) { const n = L.neck; for (const s of [1, -1]) L.arm(s, s * 0.175, n + 0.085, -0.01, g, 1, -0.25, 0.15); L.turn(L.b.neck, 1, 0, 0, 0.2 * g); L.turn(L.b.spine, 1, 0, 0, 0.1 * g); },
  head(L, t, g) { const n = L.neck; for (const s of [1, -1]) L.arm(s, s * 0.13, n + 0.25, 0.02, g, 1, 0.1, -0.3); L.turn(L.b.spine, 1, 0, 0, -0.06 * g); },
  clap(L, t, g) { const n = L.neck, a = Math.abs(Math.sin(t * 9)); for (const s of [1, -1]) L.arm(s, s * (0.015 + 0.09 * a), n - 0.2, 0.3, g, 0.6, -0.6, -0.2); },
  cheer(L, t, g) { const n = L.neck, a = Math.sin(t * 8); for (const s of [1, -1]) L.arm(s, s * 0.3, n + 0.4 + 0.06 * a * s, 0.06, g, 0.9, 0.1, -0.2); },
  point(L, t, g) { L.arm(-1, -0.12, L.neck - 0.04, 0.62, g, 0.5, -0.5, -0.2); },
  wave(L, t, g) { L.wave(t, g); },
  hi(L, t, g) { const n = L.neck; L.arm(-1, -0.3 + 0.07 * Math.sin(t * 9), n + 0.16, 0.2, g, 0.9, -0.4, -0.2); },
  laugh(L, t, g) { const n = L.neck, a = Math.sin(t * 13); L.turn(L.b.spine, 1, 0, 0, (0.14 + 0.05 * a) * g); for (const s of [1, -1]) L.arm(s, s * 0.1, n - 0.42, 0.2, g, 0.8, -0.5, -0.2); },
  film() {},
};
const FAST = /Lamborghini|McLaren|Porsche|AMG|M3 GTR|Mustang|Skyline|M2|G 63|X6/;

export class Reactions {
  constructor(o) {
    Object.assign(this, o);                  // player car bike crowd chaos blast physics off()
    this.act = new Map(); this.t = 0; this.scan = 0; this.cd = {}; this.n = 0; this.pave = 0; this.stats = { close: 0, horn: 0, seen: 0, cheer: 0, hi: 0 };
    this.chaos.on('knock', (p) => this.witness(p));
    this.chaos.on('stunt', (kind) => this.cheer(kind));
  }

  free(p) { return p.vis && (p.mode === 'walk' || p.mode === 'stand') && !p.gear && !p.follow && !p.rag && !p.bench && !p.role && !p.fight && !p.thief && !(p.panic > 0) && !p.over && !p.e?.road; }
  ready(k, sec) { if (this.cd[k] > this.t) return false; this.cd[k] = this.t + sec; return true; }
  say(pool, gap = 6) { this.chaos.bark(pool, gap); }
  voice(p, kind) { const f = p.m.def.sex === 'f'; this.chaos.sfx.yell(p.x, p.z, f, f ? 'hurt' : kind); }

  // p stops, turns to (x, z) and does `kind` for sec seconds
  go(p, kind, x, z, sec = 2.6) {
    if (!this.free(p)) return false;
    const r = { kind, x, z, t: 0, sec };
    Object.assign(p, { mode: 'stand', bx: p.x, bz: p.z, idleT: sec + 0.4, dodgeX: 0, dodgeZ: 0 }); if (kind === 'film') p.pose = 'phone';
    r.fn = p.over = (s, q) => bend(s, q, (L) => POSE[kind](L, r.t, clamp(Math.min(r.t * 5, (r.sec - r.t) * 4), 0, 1)));
    this.act.set(p, r); return true;
  }

  // those within R metres of (x, z), the nearest first
  around(x, z, R, max = 6) {
    const out = [];
    for (const p of this.crowd.peds) { if (p.d > 70 || !this.free(p)) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < R) out.push([d, p]); }
    return out.sort((a, b) => a[0] - b[0]).slice(0, max).map((q) => q[1]);
  }

  // H: the horn
  horn() {
    const V = this.player.driving ? this.car : null; if (!V || !this.ready('horn', 1.2)) return;
    const s = Math.sin(V.yaw), c = Math.cos(V.yaw), P = V.position; let n = 0;
    for (const p of this.around(P.x + s * 5, P.z + c * 5, 11, 5)) {
      const dx = p.x - P.x, dz = p.z - P.z, f = dx * s + dz * c, l = dx * c - dz * s; if (f < -1) continue;
      if (f < 9 && Math.abs(l) < 1.6 && p.mode === 'walk') p.hop = { x: c * Math.sign(l || 1) * 1.1, z: -s * Math.sign(l || 1) * 1.1, t: 0.3 };
      const r = Math.random(); if (this.go(p, r < 0.45 ? 'ears' : r < 0.8 ? 'fist' : 'point', P.x, P.z, 1.8 + Math.random())) n++;
    }
    if (n) { this.stats.horn++; if (this.ready('hornSay', 7)) this.say('say_horn'); }
  }

  // somebody was run over: the street sees it
  witness(v) {
    if (!this.ready('seen', 1.5)) return; let n = 0;
    for (const p of this.around(v.x, v.z, 17, 6)) {
      if (p === v) continue; const r = Math.random(), dx = p.x - v.x, dz = p.z - v.z, d = Math.hypot(dx, dz) || 1;
      if (r < 0.3) { if (this.go(p, 'head', v.x, v.z, 3 + Math.random() * 2) && n < 2) this.voice(p, 'shout'); }
      else if (r < 0.5) this.go(p, 'film', v.x, v.z, 5 + Math.random() * 3);
      else if (r < 0.68) this.go(p, 'wave', v.x, v.z, 4);
      else this.blast._flee(p, dx / d, dz / d, 4);
      n++;
    }
    if (n) { this.stats.seen++; this.later = { pool: 'say_witness', t: 2.4 }; }
  }

  // a jump, a slide, a car passed by a hair: those who saw it
  cheer(kind) {
    const V = this.player.driving ? this.car : this.player.biking ? this.bike : null; if (!V || !this.ready('cheer', 4)) return; let n = 0;
    for (const p of this.around(V.position.x, V.position.z, 26, 5)) { const r = Math.random(); if (this.go(p, r < 0.4 ? 'cheer' : r < 0.7 ? 'clap' : 'film', V.position.x, V.position.z, 3 + Math.random() * 2)) n++; }
    if (n) { this.stats.cheer++; if (kind !== 'jump') this.say('say_wow', 7); }
  }

  update(dt) {
    this.t += dt;
    for (const [p, r] of this.act) {
      r.t += dt;
      if (p.over !== r.fn) { this.act.delete(p); continue; }
      if (r.t >= r.sec || p.mode !== 'stand') { p.over = null; if (r.kind === 'film' && p.pose === 'phone') p.pose = null; this.act.delete(p); continue; }
      if (r.live) { r.x = r.live.x; r.z = r.live.z; }
      p.yaw = lerpAngle(p.yaw, Math.atan2(r.x - p.x, r.z - p.z), 1 - Math.exp(-9 * dt));
    }
    if (this.later && (this.later.t -= dt) <= 0) { this.chaos.sayT = Math.min(this.chaos.sayT, 0); this.say(this.later.pool); this.later = null; }
    if ((this.scan -= dt) > 0 || this.off?.()) return; this.scan = 0.08; this.n++;
    const P = this.player, V = P.driving ? this.car : P.biking && !P.fallen ? this.bike : null;
    if (V) this._wheels(V); else if (!P.fallen) this._foot();
  }

  _wheels(V) {
    const p0 = V.position, vx = V.vx ?? Math.sin(V.yaw) * V.speed, vz = V.vz ?? Math.cos(V.yaw) * V.speed, spd = Math.hypot(vx, vz), car = V === this.car;
    if (spd < 2) { for (const p of this.crowd.peds) if (p.rfN) p.rfN = 0; return; }
    const ux = vx / spd, uz = vz / spd, half = car ? (V.impact?.hull?.w ?? 0.95) : 0.4;
    // on the pavement among people
    const up = car && this.physics.groundHeight(p0.x, p0.z) > 0.1 && !V.offroad && !V.air; this.pave = up ? this.pave + 0.08 : 0;
    let near = null, nd = 1e9;
    for (const p of this.crowd.peds) {
      if (p.d > 22) { p.rfN = 0; continue; }
      const dx = p.x - p0.x, dz = p.z - p0.z, f = dx * ux + dz * uz, l = dx * uz - dz * ux, was = p.rfN === this.n - 1 ? p.rf : null; p.rf = f; p.rfN = this.n;
      const d = Math.hypot(dx, dz); if (d < nd && f > -2 && this.free(p)) { nd = d; near = p; }
      if (was === null || !(was > 0 && f <= 0) || Math.abs(l) > half + 1.15 || spd < 5.5 || !this.free(p)) continue;
      // it went past within an arm's length
      this.stats.close++; const side = Math.sign(l) || 1; p.hop = { x: uz * side * 0.7, z: -ux * side * 0.7, t: 0.3 };
      const r = Math.random();
      if (this.go(p, r < 0.6 ? 'fist' : r < 0.85 ? 'head' : 'point', p0.x, p0.z, 2.2 + Math.random() * 1.2)) { this.act.get(p).live = p0; if (this.ready('closeV', 0.7)) this.voice(p, 'shout'); if (this.ready('closeSay', 6)) this.say('say_close'); }
    }
    if (!near) return;
    if (this.pave > 0.7 && spd > 3 && nd < 11 && this.ready('pave', 9)) { if (this.go(near, 'fist', p0.x, p0.z, 2.6)) { this.act.get(near).live = p0; this.voice(near, 'shout'); } this.say('say_walk', 7); return; }
    if (!car || spd > 11 || nd > 9) return;
    // a rare car at walking pace is looked at and filmed, a wreck is laughed at
    if (V.harm > 60 && this.ready('wreck', 16)) { if (this.go(near, Math.random() < 0.6 ? 'laugh' : 'point', p0.x, p0.z, 3)) { this.act.get(near).live = p0; this.say('say_wreck', 7); } }
    else if (V.harm < 25 && FAST.test(V.spec?.name || '') && this.ready('cool', 14)) { if (this.go(near, Math.random() < 0.6 ? 'film' : 'point', p0.x, p0.z, 4)) { this.act.get(near).live = p0; this.say('say_cool', 7); } }
  }

  _foot() {
    const P = this.player, p0 = P.position, spd = Math.hypot(P.vx, P.vz);
    for (const p of this.crowd.peds) {
      if (p.d > 5 || !this.free(p) || p.mode !== 'walk') continue; const d = Math.hypot(p.x - p0.x, p.z - p0.z);
      // a shoulder in the crowd
      if (d < 0.62 && spd > 1.6 && this.ready('bump', 5)) { if (this.go(p, Math.random() < 0.5 ? 'point' : 'fist', p0.x, p0.z, 1.6)) { this.act.get(p).live = p0; this.say('say_bump', 6); } return; }
      // somebody who comes the other way says hello
      if (d < 2.4 && d > 1 && spd < 2.4 && Math.cos(p.yaw - Math.atan2(p0.x - p.x, p0.z - p.z)) > 0.75 && this.ready('hiTry', 1.5) && Math.random() < 0.16 && this.ready('hi', 22)) { if (this.go(p, 'hi', p0.x, p0.z, 1.7)) { this.act.get(p).live = p0; this.stats.hi++; this.say('say_hi', 8); } return; }
    }
  }
}
