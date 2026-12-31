import { lerpAngle, clamp } from './config.js';
import { ragBones } from './ragdoll.js';
import { Limbs, bend } from './limbs.js';

// A fight with bare hands: the left mouse button or E. Some hit back, the rest run, those who pass stop and film it.
const REACH = 1.5, SEE = 2.5, T = 0.42, SLIP = 0.34;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Fists {
  constructor(o) {
    Object.assign(this, o);                              // player crowd chaos blast health physics audio dialogue delivery car blocked()
    this.g = 0; this.up = 0; this.hit = null; this.row = 0; this.rowT = 0; this.sore = 0; this.mad = new Set(); this.film = new Set(); this.gt = 0; this.stats = { blows: 0, ko: 0, taken: 0, blocked: 0, slipped: 0, parried: 0 };
    this.cover = 0; this.coverT = 9; this.slip = 0; this.slipCd = 0; this.slipSide = 1; this.counter = 0; this.reel = 0; this.held = null;      // the guard: main.js says when the key is down
    this.player.over = () => this._hero();
  }

  get free() { const P = this.player; return !P.driving && !P.biking && !P.fallen && !P.led && !this.health.out && !this.blocked(); }

  // the one a blow would go to
  _aim(R = SEE) {
    const P = this.player, { x, y, z } = P.position; let best = null, bs = 2.9;
    for (const p of this.crowd.peds || []) {
      if (p.rag || p.gear || p.d > 40 || Math.abs(p.y - y) > 1) continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > R) continue;
      const a = Math.min(Math.abs(wrap(Math.atan2(dx, dz) - P.yaw)), Math.abs(wrap(Math.atan2(dx, dz) - P.camYaw - Math.PI)) + 0.25), s = d + a * 0.75 - (p.fight ? 0.5 : 0);
      if (a < (d < 1.1 ? 2.2 : 1.15) && s < bs) { bs = s; best = p; }
    }
    return best;
  }
  // somebody to hit is right here: for the button of the phone
  get near() { return this.mad.size > 0 || Boolean(this.free && this._aim(1.9)); }

  // A step out of the way: for a third of a second nothing lands. With the keys: that way; standing: back
  dodge(dx = 0, dz = 0) {
    if (!this.free || this.slipCd > 0 || this.hit) return false;
    const P = this.player; let d = Math.hypot(dx, dz);
    if (d < 0.1) { dx = -Math.sin(P.yaw); dz = -Math.cos(P.yaw); d = 1; }
    dx /= d; dz /= d; P.vx = dx * 6.4; P.vz = dz * 6.4; this.slip = SLIP; this.slipCd = 0.7; this.up = 2;
    this.slipSide = Math.sign(dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) || 1; this.chaos.sfx.whoosh?.(P.position.x, P.position.z); return true;
  }

  // true: the key is used up
  press() {
    if (!this.free) return false; if (this.hit && this.hit.t < T * 0.62) return true;
    const P = this.player, p = this._aim(); this.row = this.rowT > 0 ? this.row + 1 : 1; this.rowT = 1.1; this.up = 3.2;
    // a jab with the left, a cross with the right, then the one that puts him down: a hook and an uppercut in turn
    const open = this.counter > 0; this.counter = 0;      // he was parried and is open: this one lands heavy
    const end = this.row % 3 === 0 || open, hook = end && (open || this.row % 6 === 3);
    this.hit = { t: 0, side: end ? (hook ? 1 : -1) : this.row % 3 === 1 ? 1 : -1, up: end && !hook, hook, strong: end, p, done: false, stop: 0 };
    if (p) { const dx = p.x - P.position.x, dz = p.z - P.position.z, d = Math.hypot(dx, dz) || 1, v = clamp((d - 0.95) * 7.5, 0, 6.5); P.face = Math.atan2(dx, dz); P.vx = dx / d * v; P.vz = dz / d * v; }
    else { P.face = P.yaw; if (Math.hypot(P.vx, P.vz) < 2.2) { P.vx += Math.sin(P.yaw) * 1.5; P.vz += Math.cos(P.yaw) * 1.5; } }       // into the air: a step behind the fist all the same
    this.chaos.sfx.whoosh?.(P.position.x, P.position.z); return true;
  }

  _hero() {
    const P = this.player, e = P._skinEntry; if (!e) return; const M = P.motion, up = P.handsUp || 0, cuf = P.cuffed || 0, cov = this.cover, quiet = this.g < 0.01 && !this.hit && this.sore < 0.01 && up < 0.01 && cuf < 0.01 && cov < 0.01 && this.slip <= 0; if (quiet && !M) { e.limbs?.undo(); return; }
    if (e.limbs === undefined) { const r = (e.rag ??= ragBones(e.root, e.def.rig) || 'no'); e.limbs = r === 'no' ? null : new Limbs(r); } if (!e.limbs) return;
    const { x, y, z } = P.position, h = this.hit, L = e.limbs.begin(x, y, z, P.yaw); M?.bones(L, quiet);                // heroMotion.js: the chest, the head, a jump
    if (cuf > 0.01) { const n = L.neck; L.turn(L.b.spine, 1, 0, 0, 0.16 * cuf); L.turn(L.b.neck, 1, 0, 0, 0.22 * cuf); for (const s of [1, -1]) L.arm(s, s * 0.07, n - 0.62, -0.2, cuf, 0.5, -0.9, -0.9); }      // patrol.js: handcuffed, wrists behind the back, head down
    else if (up > 0.01) { const n = L.neck; L.turn(L.b.spine, 1, 0, 0, -0.05 * up - 0.3 * this.sore); for (const s of [1, -1]) L.arm(s, s * 0.34, n + 0.30, 0.10, up, 0.9, -0.2, -0.3); }      // patrol.js: gives himself up
    else if (!quiet) {
      L.box(this.g, h && { side: h.side, k: h.t / T, up: h.up, hook: h.hook }, this.sore);
      // the head goes with the blow, away from the fist
      if (this.sore > 0.01 && this.reel) { L.turn(L.b.neck, 0, 1, 0, this.reel * 0.55 * this.sore); L.turn(L.b.spine, 0, 0, 1, this.reel * 0.16 * this.sore); }
      // the cover: both fists at the temples, the elbows together, the chin down
      if (cov > 0.01 && !h) { const n = L.neck; L.turn(L.b.spine, 1, 0, 0, 0.14 * cov); L.turn(L.b.neck, 1, 0, 0, 0.18 * cov); for (const s of [1, -1]) L.arm(s, s * 0.075, n + 0.03, 0.2, cov, 0.42, -0.95, -0.2); }
      // slipping a blow: the body goes down and aside
      if (this.slip > 0) { const k = Math.sin(Math.min(1, this.slip / SLIP) * Math.PI); L.turn(L.b.spine, 0, 0, 1, this.slipSide * 0.42 * k); L.turn(L.b.spine, 1, 0, 0, 0.26 * k); }
    }
    L.end();
  }

  // ------------------------------------------------------------------ blows
  _thud(p, k = 1) { this.chaos.sfx.punch?.(p.x, p.z, k); }

  // his blow on p, along (ux, uz)
  _land(p, ux, uz, strong) {
    const C = this.chaos; this.stats.blows++; this.player.addShake(0.12); p.hits = (p.hitT > 0 ? p.hits || 0 : 0) + 1; p.hitT = 9; this._thud(p, strong ? 1.2 : 1);
    if (p.cop) { this.patrol?.struck(p, ux, uz, strong); this._gather(p.x, p.z); return; }       // patrol.js: a sergeant is not a passer-by
    if (p.thief || strong || p.hits >= 3 || p.mode === 'sit' || p.mode === 'act') {
      this._calm(p); this.stats.ko++; const loot = Math.random() < 0.55 && !p.thief ? 10 + Math.floor(Math.random() * 6) * 10 : 0;
      if (C.knock(p, ux * 5.2, uz * 5.2, 5.2, { name: p.thief ? 'Вор пойман' : 'Нокаут', pts: p.thief ? 200 : 70, crime: p.thief ? 0 : 0.45, pool: p.thief ? 'thief_down' : 'say_ko', loot: false, shoes: false })) { C.slowCd = 0; C.slow(0.28, 0.35); }
      if (loot) { this.delivery.spend(-loot); this.hud.showToast(`+${loot} сом`, 1.6); } p.hits = 0; return;
    }
    p.flinch = 1; p.hop = p.fight ? null : { x: ux * 0.4, z: uz * 0.4, t: 0.3 }; if (p.fight) { p.x += ux * 0.18; p.z += uz * 0.18; p.fight.cd = Math.max(p.fight.cd, 0.35); }
    if (p.hits === 1 && !p.fight) {
      this.chaos.emit('crime', 0.3, { x: p.x, y: p.y + 1, z: p.z }, 'fist'); this.chaos.sfx.yell(p.x, p.z, p.m.def.sex === 'f');
      if (p.bench?.seller || (p.m.def.sex !== 'f' && Math.random() < 0.55)) { this.angry(p, 'hero'); C.bark('say_fight', 5); } else { p.over = (s, q) => bend(s, q, (L) => L.box(0, null, q.flinch || 0)); this._run(p, ux, uz); C.bark('say_hey', 6); }
    }
    this._gather(p.x, p.z);
  }
  _run(p, ux, uz) {
    if (!p.e || p.bench) { if (p.bench) { p.bench.used = 0; p.bench = null; } p.fixed = false; p.pose = null; this.crowd._homeEdge(p); }
    this.blast._flee(p, ux, uz, 6 + Math.random() * 4);
  }

  // p goes for him ('hero') or for another one
  angry(p, foe) {
    if (p.rag || p.gear) return; if (p.bench) { p.bench.used = 0; p.bench = null; } this.film.delete(p);
    Object.assign(p, { fixed: false, pose: null, follow: null, mode: 'fight', panic: 0, hop: null, fight: { foe, cd: 0.5 + Math.random() * 0.5, hit: null, side: 1, t: 0, g: 0, v: 0 } });
    p.over = (s, q) => { const F = q.fight; bend(s, q, (L) => L.box(F ? F.g : 0, F?.hit && { side: F.hit.side, k: F.hit.t / T, up: F.hit.up, hook: F.hit.hook, feet: !q.stride }, q.flinch || 0)); };
    this.mad.add(p);
  }
  _calm(p) {
    this.mad.delete(p); if (!p.fight) return; p.fight = null; p.over = null; p.stride = false; if (p.mode !== 'fight') return;
    Object.assign(p, { mode: 'stand', bx: p.x, bz: p.z, idleT: 1e9, e: null, sore: 0.8, sepX: 0, sepZ: 0, dodgeX: 0, dodgeZ: 0 });
  }

  // those who pass: some stop and film, some hurry away
  _gather(x, z) {
    for (const p of this.crowd.peds) {
      if (this.film.size > 6) return; if (p.mode !== 'walk' || p.gear || p.follow || p.panic > 0 || p.role || p.thief || p.d > 45 || p.seenF > this.now) continue;
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > 13 || d < 2.4 || p.e?.road) continue; p.seenF = this.now + 12; const r = Math.random();
      if (r < 0.55) { Object.assign(p, { mode: 'stand', bx: p.x, bz: p.z, idleT: 4 + Math.random() * 5, pose: r < 0.36 ? 'phone' : null, dodgeX: 0, dodgeZ: 0 }); p.look = { x, z }; this.film.add(p); } else if (r < 0.75) this.blast._flee(p, -dx / d, -dz / d, 4);
    }
  }

  // ------------------------------------------------------------------ once a frame
  _fighter(p, dt) {
    const F = p.fight, P = this.player, hero = F.foe === 'hero', o = hero ? P.position : F.foe; F.t += dt;
    if (hero ? P.driving || this.health.out || F.t > 40 : o.rag || !this.mad.has(o)) { this._calm(p); return; }
    const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) || 0.01; if (d > 15 || Math.abs(o.y - p.y) > 1.6) { this._calm(p); return; }
    const want = P.fallen && hero ? 2.2 : 1.02, v = p.flinch > 0.25 ? 0 : d > want + 0.12 ? Math.min(d > 3 ? 4.6 : 2.4, (d - want) * 3.4) : d < want - 0.25 ? -0.8 : 0; F.v += (v - F.v) * Math.min(1, dt * 9);
    const w = this.physics.resolveCircle(p.x + dx / d * F.v * dt, p.z + dz / d * F.v * dt, 0.32, p.y), c = this.crowd._resolveCars(w.x, w.z, 0.4, p.y); p.x = c.x; p.z = c.z; p.y += (this.physics.surface(p.x, p.z, p.y) - p.y) * Math.min(1, dt * 14);
    p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 9)); p.stride = Math.abs(F.v) > 0.3; p.phase = (p.phase + dt * (p.stride ? F.v / 1.45 : 0.25) + 1) % 1; F.g += ((d < 5 ? 1 : 0.2) - F.g) * Math.min(1, dt * 6); F.cd -= dt;
    if (!F.hit && F.cd <= 0 && d < REACH && !(p.flinch > 0.3) && !(hero && P.fallen)) { F.side = -F.side; { const r = Math.random(); F.hit = { t: 0, side: F.side, up: r < 0.2, hook: r > 0.72, done: false }; } F.cd = 0.75 + Math.random() * (hero ? 1.25 : 0.7); }
    if (!F.hit) return; F.hit.t += dt; if (F.hit.t > T) { F.hit = null; return; }
    if (F.hit.done || F.hit.t < T * 0.28) return; F.hit.done = true; if (d > REACH + 0.1) return; const ux = dx / d, uz = dz / d; this._thud(p, 0.9);
    if (hero) {
      this.up = 3;
      // slipped: the fist cuts the air and he is off balance for a moment
      if (this.slip > 0) { this.stats.slipped++; this.chaos.sfx.whoosh?.(p.x, p.z); p.flinch = 0.6; F.cd = Math.max(F.cd, 0.9); this.counter = 0.9; return; }
      // covered, and it comes from the front: most of it stays in the gloves. Covered just in time: he is the one who is open now
      const front = Math.cos(P.yaw - Math.atan2(-ux, -uz)) > 0.15;
      if (this.cover > 0.5 && front) {
        const just = this.coverT < 0.24; this.stats.blocked++; this.sore = 0.22; this.reel = 0; P.vx += ux * 0.9; P.vz += uz * 0.9; P.addShake(0.1); this.health.hurt(just ? 0 : 1 + Math.random());
        if (just) { this.stats.parried++; p.flinch = 1; F.cd = Math.max(F.cd, 1.4); this.counter = 1.1; this.hud?.showToast('Отбил. Бей в ответ', 1.4); }
        return;
      }
      const strong = F.hit.up || F.hit.hook; this.stats.taken++; this.sore = 1; this.reel = -F.hit.side; P.vx += ux * (strong ? 4.2 : 2.6); P.vz += uz * (strong ? 4.2 : 2.6); P.addShake(strong ? 0.42 : 0.3);
      this.health.hurt((strong ? 9 : 6) + Math.random() * 5);
      // a hook or an uppercut on a tired man: down he goes
      if (strong && this.health.hp < 55 && Math.random() < 0.3 && !this.health.out) this.chaos.fling(ux * 3.2, 2.3, uz * 3.2);
      return;
    }
    o.flinch = 1; o.x += ux * 0.15; o.z += uz * 0.15; o.hits = (o.hits || 0) + 1; o.hitT = 9; if (o.fight) o.fight.cd = Math.max(o.fight.cd, 0.3); this._gather(p.x, p.z);
    if (o.hits >= 6 + (o.tough ??= Math.floor(Math.random() * 5))) { this._calm(o); o.hits = 0; this.chaos.knock(o, ux * 5, uz * 5, 5, { name: null, crime: 0, pool: 'say_ko2', loot: false, shoes: false }); this._calm(p); }
  }

  update(dt) {
    this.now = (this.now || 0) + dt; const P = this.player, h = this.hit; this.rowT -= dt; this.up -= dt; this.sore = Math.max(0, this.sore - dt * 3.2);
    const hold = this.free && !h && Boolean(this.held?.()); if (hold && this.cover < 0.05) this.coverT = 0; this.coverT += dt;
    this.cover += ((hold ? 1 : 0) - this.cover) * Math.min(1, dt * (hold ? 16 : 9)); if (this.cover < 0.005) this.cover = 0; if (hold) this.up = Math.max(this.up, 0.6);
    if (this.cover > 0.4) { const v = Math.hypot(P.vx, P.vz); if (v > 2.2) { P.vx *= 2.2 / v; P.vz *= 2.2 / v; } }      // behind the gloves he walks
    // and turns to the one who is coming at him: a cover that looks the other way covers nothing
    if (hold) { let near = null, nd = 5.5; for (const q of this.mad) { if (q.fight?.foe !== 'hero') continue; const d = Math.hypot(q.x - P.position.x, q.z - P.position.z); if (d < nd) { nd = d; near = q; } } if (near) { P.face = Math.atan2(near.x - P.position.x, near.z - P.position.z); this._faced = true; } }
    else if (this._faced) { this._faced = false; if (!h) P.face = null; }
    this.slip = Math.max(0, this.slip - dt); this.slipCd -= dt; this.counter = Math.max(0, this.counter - dt);
    this.g += ((this.free && (this.up > 0 || [...this.mad].some((p) => p.fight?.foe === 'hero' && p.d < 12)) ? 1 : 0) - this.g) * Math.min(1, dt * 7);
    if (h) {
      // where it lands it stands still for a blink: the blow is felt
      if (h.stop > 0) h.stop -= dt; else h.t += dt; const p = h.p; if (p && h.t < T * 0.5) P.face = Math.atan2(p.x - P.position.x, p.z - P.position.z);
      if (!h.done && h.t > T * 0.27) { h.done = true; const q = p && !p.rag ? p : null; if (q) { const dx = q.x - P.position.x, dz = q.z - P.position.z, d = Math.hypot(dx, dz) || 1; if (d < REACH + 0.15) { h.stop = h.strong ? 0.085 : 0.05; P.vx *= 0.3; P.vz *= 0.3; this._land(q, dx / d, dz / d, h.strong); } } }
      if (h.t > T) { this.hit = null; P.face = null; }
    }
    for (const p of [...this.mad]) if (p.mode !== 'fight' || !p.fight || p.rag) { this.mad.delete(p); p.fight = null; p.stride = false; if (!p.rag && p.over) p.over = null; } else this._fighter(p, dt);
    for (const p of this.film) if (p.mode !== 'stand' || p.idleT < 0.1 || p.rag) { if (p.pose === 'phone') p.pose = null; p.look = null; this.film.delete(p); } else p.yaw = lerpAngle(p.yaw, Math.atan2(p.look.x - p.x, p.look.z - p.z), Math.min(1, dt * 5));
    for (const p of this.crowd.peds || []) { if (p.flinch > 0) p.flinch = Math.max(0, p.flinch - dt * 3); if (p.hitT > 0) p.hitT -= dt; }
  }
}
