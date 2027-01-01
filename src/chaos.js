import * as THREE from 'three';
import { Breakables, FILL } from './breakables.js';
import { STEP } from './impact.js';
import { Debris, pieces } from './debris.js';
import { Ragdoll, ragBones } from './ragdoll.js';
import { Sfx } from './sfx.js';
import { t } from './i18n.js';

// Crashes with consequences: the rider flies off, passers-by go down, street furniture falls to pieces, all of it counts.
const GET_UP = 1.5, RISE = 0.7, COMBO = 5;
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), ONE = new THREE.Vector3();
const rnd = (a) => (Math.random() - 0.5) * 2 * a;

export class Chaos {
  constructor({ scene, physics, player, bike, car, crowd, life, builder, audio, dialogue, delivery }) {
    Object.assign(this, { scene, physics, player, bike, car, crowd, life, audio, dialogue, delivery });
    this.sfx = new Sfx(audio); this.debris = new Debris(scene, physics);
    this.breaks = new Breakables(builder, scene, physics);
    this.timeScale = 1; this.slowT = 0; this.points = 0; this.combo = 0; this.comboT = 0; this.sayT = 0; this.cool = 0;
    this.down = []; this.souls = []; this.stats = { falls: 0, hits: 0, dead: 0, broken: 0 };
    this._on = {};
    crowd.chaos = this;
    bike.onImpact((imp) => { if (imp > 5.2) this.fall(); });
    this.pop = document.getElementById('chaos-pop'); this.sum = document.getElementById('chaos-sum');
    this.soulMat = new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    this._warm();
  }

  on(ev, fn) { (this._on[ev] ??= []).push(fn); }
  emit(ev, ...a) { for (const fn of this._on[ev] || []) fn(...a); }

  // shaders of pieces (drawn one by one, not as instances) are built behind the loading screen, not at the first crash
  _warm() {
    const g = new THREE.Group(), seen = new Set(), tri = new THREE.BoxGeometry(0.01, 0.01, 0.01); g.name = 'ChaosWarm'; g.visible = false;
    for (const r of this.breaks.all.values()) for (const p of r.parts) {
      if (seen.has(p.material)) continue;
      seen.add(p.material);
      const mesh = new THREE.Mesh(p.geometry.attributes.color ? p.geometry : tri, p.material); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
    }
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ counting
  score(name, pts, at) {
    this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = COMBO;
    const n = pts * Math.min(this.combo, 20); this.points += n;
    this.pop.firstChild.textContent = t(name); this.pop.lastChild.textContent = `+${n}${this.combo > 1 ? `  ×${this.combo}` : ''}`;
    this.pop.classList.remove('hidden', 'go'); void this.pop.offsetWidth; this.pop.classList.add('go'); this.popT = 1.8;
    this.sum.textContent = `${t('Угар')} ${this.points.toLocaleString('ru-RU')}`; this.sum.classList.remove('hidden');
    this.emit('score', n, at);
  }

  slow(sec = 0.6, k = 0.3) { if (this.slowCd > 0) return; this.slowT = sec; this.slowK = k; this.slowCd = 6; }

  bark(pool, gap = 5) {
    if (this.sayT > 0 || this.dialogue.queue.length > 1) return;
    this.sayT = gap; this.dialogue.bark(pool, true);
  }

  // ------------------------------------------------------------------ before the vehicle moves: what is in its way
  step(dt) {
    const P = this.player, bike = P.biking && !P.fallen ? this.bike : null, car = P.driving ? this.car : null, V = bike || car;
    if (!V) return;
    const spd = Math.abs(V.speed);
    if (spd < 2) return;
    const s = Math.sign(V.speed) || 1, fx = car ? car.vx / (spd || 1) : Math.sin(V.yaw) * s, fz = car ? car.vz / (spd || 1) : Math.cos(V.yaw) * s, y = V.position.y;
    if (y < -1.2) return;
    const nose = car ? (car.impact.hull?.f || 2.4) - 0.65 : bike.ride.AF - 0.3, rad = car ? 0.95 : 0.5, T = (this._touch ??= []);
    const px = V.position.x + fx * (nose + spd * dt), pz = V.position.z + fz * (nose + spd * dt);
    if (car) {      // a kerb stone, a low border: the car rolls over it (impact.js, STEP) and only feels it
      let low = null; for (const c of this.breaks.physics.touching(px, pz, 0.8, y, T)) if (!c.lv && c.top <= y + STEP && c.top > y + 0.14) { low = c; break; }
      if (low && low !== this._low) { car.jarred(-Math.min(9, 2.5 + spd * 0.35), rnd(3)); { const ox = (low.cx ?? low.x) - car.position.x, oz = (low.cz ?? low.z) - car.position.z, left = ox * Math.cos(car.yaw) - oz * Math.sin(car.yaw); if (Math.abs(left) > 0.35) car.tumble?.ramp(spd, Math.sign(left)); } car.vx *= 0.97; car.vz *= 0.97; this.sfx.punch?.(px, pz, Math.min(1, 0.35 + spd * 0.03)); P.addShake(Math.min(0.2, spd * 0.012)); }
      if (low || (this._lowT = (this._lowT || 0) + dt) > 0.4) { this._low = low; this._lowT = 0; }
    }
    for (let k = 0; k < 3; k++) {
      const r = this.breaks.near(px, pz, rad) || (car ? this.breaks.ahead(px, pz, rad, y, spd, T) : null);
      if (!r || (r.kind.car && bike) || spd < r.kind.v * (car ? 0.7 : 1)) return;
      this.smash(r, fx * spd, fz * spd, Boolean(car));
      const keep = car ? 0.6 + r.kind.keep * 0.4 : r.kind.keep;
      if (bike) { bike.speed *= keep; if (r.kind.hard && spd > r.kind.hard) { this.delivery.notifyImpact(spd * 0.7); this.fall(spd); return; } this.bike._lean += rnd(0.35); } else { car.vx *= keep; car.vz *= keep; }
      P.addShake(Math.min(0.4, spd * 0.022));
    }
  }

  smash(r, vx, vz, heavy = false) {
    const { kind } = r, sh = this.breaks.take(r), M = m.fromArray(r.m), spd = Math.hypot(vx, vz), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), scl = new THREE.Vector3();
    M.decompose(pos, rot, scl);
    const mid = sh.bb.getCenter(new THREE.Vector3()).multiply(scl).applyQuaternion(rot).add(pos), vel = new THREE.Vector3(vx, 0, vz);
    const fly = (geos, c, half, up) => {
      const g = new THREE.Group();
      for (const [geo, mat] of geos) { const n = new THREE.Mesh(geo, mat); n.castShadow = n.receiveShadow = true; n.scale.copy(scl); g.add(n); }
      const at = c.clone().multiply(scl).applyQuaternion(rot).add(pos), out = at.clone().sub(mid).setY(0).normalize();
      const k = 0.45 + Math.random() * 0.5;
      this.debris.body(g, half.clone().multiply(scl), at, rot, v.set(vx * k + out.x * 1.6 + rnd(0.8), up * (0.5 + Math.random() * 0.8), vz * k + out.z * 1.6 + rnd(0.8)),
        w.set(vz, 0, -vx).multiplyScalar(0.5 + Math.random() * 0.6).add(ONE.set(rnd(3), rnd(4), rnd(3))), 45);
    };
    if (kind.cells) for (const p of pieces(sh.id, sh.parts, kind.cells)) fly(p.geos.map(([g, i]) => [g, sh.parts[i].material]), p.mid, p.half, 1.6 + spd * 0.22);
    else {
      const c = sh.bb.getCenter(new THREE.Vector3()), whole = (sh.whole ??= sh.parts.map((n) => n.geometry.clone().translate(-c.x, -c.y, -c.z)));
      const half = sh.bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      if (kind.car) {      // a pole goes over from the bottom, it does not fly
        const g = new THREE.Group(); whole.forEach((geo, i) => { const n = new THREE.Mesh(geo, sh.parts[i].material); n.castShadow = true; g.add(n); });
        g.children.forEach((n) => n.scale.copy(scl));
        this.debris.body(g, half.clone().set(0.12, half.y * scl.y, 0.12), mid, rot, v.set(vx * 0.22, 0.6, vz * 0.22), w.set(vz, 0, -vx).normalize().multiplyScalar(kind.tree ? 0.8 : 1.1), 60);
        // the crown is shaken out: leaves come down over the road
        if (kind.tree) { const LEAF = [0x4f7a2a, 0x3f6a22, 0x6c8f2f, 0x8a9a34, 0xb39a2e]; this.debris.spray('box', 90, { x: mid.x, y: mid.y + half.y * scl.y * 0.55, z: mid.z }, { x: vx * 0.25, z: vz * 0.25 }, 3.4, 2.4, (i) => [0.045 + (i % 3) * 0.012, 0.004, 0.03 + (i % 2) * 0.012, LEAF[i % 5], 2.2]); }
      } else fly(whole.map((geo, i) => [geo, sh.parts[i].material]), c, half, 2.4 + spd * 0.2);
    }
    const at = { x: mid.x, y: mid.y + 0.2, z: mid.z };
    if (kind.in === 'money') this.debris.bills(at, vel, 40);
    else if (FILL[kind.in]) {
      const f = FILL[kind.in];
      this.debris.spray('box', kind.owner ? 70 : 24, at, vel, 2.2, 3.6, (i) => { let k = i, o; do o = f(k++); while (o[0] !== 'box' && k < i + 25); return o[0] === 'box' ? o.slice(1) : [0, 0, 0, 0]; });
      this.debris.spray('ball', kind.owner ? 60 : 16, at, vel, 2.2, 3.8, (i) => { let k = i, o; do o = f(k++); while (o[0] !== 'ball' && k < i + 25); return o[0] === 'ball' ? o.slice(1) : [0, 0, 0, 0]; });
    }
    this.sfx.crack(kind.snd, mid.x, mid.z, heavy ? 1.2 : 0.9);
    if (kind.in === 'maksym' || kind.in === 'fruit' || kind.in === 'samsa') this.sfx.crack('splat', mid.x, mid.z, 0.8);
    this.stats.broken++;
    this.score(kind.name, kind.pts, mid);
    if (kind.in === 'money') { this.delivery.spend(-300); this.bark('say_money'); } else this.bark(kind.owner ? 'say_owner' : 'say_broke', 7);
    if (kind.owner) this.slow(0.5, 0.35);
    this.emit('crime', kind.owner || kind.in === 'money' ? 0.7 : r.loose ? 0.06 : 0.18, mid);
    return mid;
  }

  // ------------------------------------------------------------------ the rider
  fall(spd = Math.abs(this.bike.speed) || 8) {
    const P = this.player, B = this.bike;
    if (!P.biking || P.fallen || this.cool > 0) return false;
    const e = P._skinEntry, bones = e && (e.rag ??= ragBones(e.root, e.def.rig) || 'no');
    if (!bones || bones === 'no') return false;
    const s = Math.max(6, Math.min(15, B.lastSpeed || spd)), fx = Math.sin(B.yaw), fz = Math.cos(B.yaw);
    const rag = new Ragdoll(P.avatarYaw, bones, this.physics);
    rag.throw(fx * s * 0.72 + rnd(1.2), 2.6 + s * 0.22, fz * s * 0.72 + rnd(1.2), { legs: 1.25, head: 0.75, mess: 2.2 });
    e.root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    P.fallen = { rag, t: 0, up: false };
    B.yaw0 = B.yaw;
    B.crash = { vx: fx * s * 0.35 + rnd(1), vz: fz * s * 0.35 + rnd(1), spin: rnd(5), side: Math.random() < 0.5 ? -1 : 1, t: 0 };
    B.speed = 0;
    const at = { x: B.position.x + fx * 0.3, y: B.position.y + 0.95, z: B.position.z + fz * 0.3 }, vel = { x: fx * s * 0.6, z: fz * s * 0.6 };
    this.debris.plov(at, vel);
    if (P.bag) {      // the delivery box itself
      const g = P.bag.clone(); g.visible = true; g.position.set(0, 0, 0); g.scale.setScalar(1); const h = new THREE.Group(); h.add(g);
      const bb = new THREE.Box3().setFromObject(g), c = bb.getCenter(new THREE.Vector3()); g.position.sub(c);
      this.debris.body(h, bb.getSize(new THREE.Vector3()).multiplyScalar(0.5), v.set(at.x, at.y, at.z), q.setFromAxisAngle(w.set(0, 1, 0), B.yaw), ONE.set(vel.x + rnd(2), 4.2, vel.z + rnd(2)), new THREE.Vector3(rnd(7), rnd(7), rnd(7)), 14);
    }
    this.sfx.crack('metal', at.x, at.z, 1.1); this.sfx.crack('splat', at.x, at.z, 0.9); this.sfx.yell(at.x, at.z);
    this.audio.play3d('crash_heavy', at.x, at.z, 0, 1);
    P.addShake(0.45); this.slowCd = 0; this.slow(0.9, 0.28);
    this.stats.falls++;
    this.score('Полёт с пловом', 100, at); this.sayT = 0; this.bark('say_fall');
    this.emit('fall', at);
    return true;
  }

  // on foot: thrown by a blast or by a car (health.js)
  fling(vx, vy, vz) {
    const P = this.player; if (P.fallen || P.driving) return false;
    if (P.biking) { this.cool = 0; return this.fall(Math.hypot(vx, vz) + 4); }
    const e = P._skinEntry, bones = e && (e.rag ??= ragBones(e.root, e.def.rig) || 'no'); if (!bones || bones === 'no') return false;
    const rag = new Ragdoll(P.avatarYaw, bones, this.physics); rag.throw(vx, vy, vz, { legs: 1.2, head: 0.8, mess: 2 }); e.root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    P.fallen = { rag, t: 0, up: false, foot: true }; P.vx = P.vy = P.vz = 0; this.sfx.yell(P.position.x, P.position.z); return true;
  }
  // straight back on his feet, or on the moped: he is about to be somewhere else
  unfall() { const P = this.player, F = P.fallen; if (!F) return; F.rag.restore(); this.bike.crash = null; this.bike.tilt.rotation.z = 0; if (!F.foot) this.bike.ride.reset(); P.fallen = null; P.fallAt = null; this.cool = 1.2; }

  _rider(dt) {
    const P = this.player, F = P.fallen, B = F?.foot ? P.root : this.bike;
    if (!F) return;
    F.t += dt;
    if (!F.up) {
      F.rag.update(dt);
      if (F.rag.slam > 5) { this.sfx.crack('stone', F.rag.x, F.rag.z, 0.5); P.addShake(0.2); }
      P.fallAt = { x: F.rag.x, y: Math.max(0, F.rag.y), z: F.rag.z };
      if (!F.hold && ((F.rag.still > 0.5 && F.t > GET_UP) || F.t > 5)) {
        const w0 = this.physics.resolveCircle(F.rag.x, F.rag.z, 0.75, B.position.y), l = this.life.resolveDynamic(w0.x, w0.z, 0.75, 0, 0, false, B.position.y), c = this.physics.resolveCircle(l.x, l.z, 0.75, B.position.y);   // not inside a car
        F.up = true; F.from = { x: B.position.x, z: B.position.z, r: F.foot ? 0 : B.tilt.rotation.z }; F.to = { x: c.x, z: c.z }; F.k = 0;
        F.rag.rise(() => this._seat(F));
      }
      return;
    }
    const done = F.rag.risen(dt, RISE);
    F.k = Math.min(1, F.k + dt / RISE);
    if (!F.foot) B.tilt.rotation.z = F.from.r * (1 - F.k);
    P.fallAt = { x: F.to.x, y: B.position.y + 0.5, z: F.to.z };
    if (!done) return;
    if (F.foot) { F.rag.restore(); P.fallen = null; P.fallAt = null; return; }
    F.rag.restore(); B.crash = null; B.speed = 0; B._lean = 0; B.ride.reset(); P.fallen = null; P.fallAt = null; this.cool = 1.2;
  }

  // the moped comes to the rider, who sits up on it
  _seat(F) {
    const B = this.bike, P = this.player;
    if (F.foot) { P.root.position.set(F.to.x, this.physics.surface(F.to.x, F.to.z, P.root.position.y), F.to.z); P.avatarYaw.rotation.set(0, P.yaw, 0); P.avatarYaw.position.set(0, 0, 0); P.root.updateMatrixWorld(true); return; }
    B.yaw = B.yaw0; B.root.rotation.y = B.yaw; P.camYaw = B.yaw + Math.PI;
    B.position.set(F.to.x, this.physics.surface(F.to.x, F.to.z, B.position.y), F.to.z); B.root.updateMatrixWorld(true);
    P.root.position.copy(B.position); P.avatarYaw.rotation.set(0, B.yaw, 0); P.avatarYaw.position.set(0, 0, 0);
  }

  // ------------------------------------------------------------------ passers-by (called by Crowd.react)
  // o: another name and price for it, what it costs with the police, what he shouts, whether his shopping falls out
  knock(p, vx, vz, spd, o = {}) {
    const C = this.crowd;
    if (p.rag) return false;
    // too many on the ground: the one who has lain longest makes room
    if (this.down.length >= 9) { const o = this.down.find((x) => x.dead) || this.down[0], n = o.near; this.release(o); if (n) n.holder.visible = false; C._spawn(o, C._cam.x, C._cam.z, false); }
    if (C.realModels.length && !p.m.def.rb) { const was = p.near; C._setModel(p, C._pickReal(p)); void was; }
    if (!p.near) p.near = C._nearSlot(p.m);
    if (!p.near) {       // no body to spare: the farthest walker lends his
      const q = C.peds.filter((x) => x.near && !x.rag && x !== p && x.m.def.rb).sort((a, b) => b.d - a.d)[0];
      if (q) { const n = q.near; q.near = null; n.holder.visible = false; if (p.m !== q.m) C._setModel(p, q.m); p.near = n; }
    }
    const S = p.near; if (!S) return false;
    const bones = (S.rag ??= ragBones(S.holder, 'rb') || 'no');
    if (bones === 'no') return false;
    if (p.bench) { p.bench.used = 0; p.bench = null; } p.fixed = false;
    if (S.acts.walk && p.mode !== 'walk') { S.acts.sit?.setEffectiveWeight(0); S.acts.idle?.setEffectiveWeight(1); }
    if (!S.holder.visible) { S.acts.idle?.setEffectiveWeight(1); }
    S.mixer.update(0);
    S.holder.visible = true; S.holder.position.set(p.x, p.y, p.z); S.holder.rotation.y = p.yaw; S.holder.scale.setScalar(p.h);
    S.u.uTop.value.copy(p.top); S.u.uBot.value.copy(p.bot); S.u.uHat.value.copy(p.hat); S.u.uPuff.value = p.puff;
    const rag = p.rag = new Ragdoll(S.holder, bones, this.physics), dead = spd > 9.5 && Math.random() < 0.75;
    rag.throw(vx * 0.72 + rnd(0.8), 1.9 + spd * 0.24, vz * 0.72 + rnd(0.8), { legs: 1.35, head: 0.45, mess: 1.6 });
    p.mode = 'down'; p.follow = null; p.over = null; p.stride = false; p.dead = dead; p.lieT = dead ? 22 : 2 + Math.random() * 2.5; p.riseT = 0; p.vis = true;
    this.down.push(p);
    const woman = p.m.def.sex === 'f', at = { x: p.x, y: p.y + 1.1, z: p.z };
    this.sfx.yell(p.x, p.z, woman); this.audio.play3d(`bump_${Math.floor(Math.random() * 3)}`, p.x, p.z, -1, 0.85 + Math.random() * 0.25);
    this.emit('knock', p, spd);
    // shoes fly off, shopping falls out
    const shoe = [0x1b1b1e, 0xf2f0ea, 0x6e2c2c, 0x3b4c6b][Math.floor(Math.random() * 4)];
    if (o.shoes !== false) this.debris.spray('box', 2, { ...at, y: p.y + 0.3 }, { x: vx * 0.8, z: vz * 0.8 }, 2, 6.5, () => [0.1, 0.08, 0.27, shoe]);
    if (o.loot !== false && Math.random() < 0.6) this.debris.spray('ball', 9, at, { x: vx * 0.5, z: vz * 0.5 }, 1.6, 3, (i) => FILL.fruit(i * 5 + 1).slice(1));
    if (Math.random() < 0.3) this.debris.bills(at, { x: vx * 0.4, z: vz * 0.4 }, 7);
    this.stats.hits++;
    if (o.name !== null) this.score(o.name || (dead ? 'Отмучился' : spd > 8 ? 'Страйк' : 'Прохожий прилёг'), o.pts || (dead ? 150 : 80), at);
    if (dead) { this.stats.dead++; p.soulT = 1.6; this.slow(0.6, 0.3); } else { if (o.pool) this.sayT = 0; this.bark(o.pool || 'say_hit'); }
    if (o.crime !== 0) this.emit('crime', o.crime || (dead ? 1.4 : 0.8), at, 'ped');
    return true;
  }

  release(p) {
    const i = this.down.indexOf(p); if (i >= 0) this.down.splice(i, 1);
    p.rag?.restore(); p.rag = null; p.dead = false;
  }

  _people(dt) {
    for (const p of [...this.down]) {
      const R = p.rag;
      if (!R.from) {
        if (R.still < 1.5 || !p.dead) R.update(dt);
        p.x = R.x; p.z = R.z;
        if (p.dead && p.soulT > 0 && (p.soulT -= dt) <= 0) this._soul(p);
        if (R.still > 0.3 || R.t > 6) p.lieT -= dt;
        if (p.lieT > 0) continue;
        if (p.dead) { if (p.d > 45) { this.release(p); p.near.holder.visible = false; this.crowd._spawn(p, this.crowd._cam.x, this.crowd._cam.z, false); } continue; }
        const H = p.near.holder, c = this.physics.resolveCircle(R.x, R.z, 0.45, p.y);
        R.rise(() => { p.x = c.x; p.z = c.z; p.y = this.physics.surface(c.x, c.z, p.y); H.position.set(p.x, p.y, p.z); H.updateMatrixWorld(true); });
        this.bark('say_up', 9);
        continue;
      }
      if (!R.risen(dt, 0.9)) continue;
      // back on the feet: walks off from here, sore
      this.release(p);
      p.mode = 'stand'; p.bx = p.x; p.bz = p.z; p.dodgeX = p.dodgeZ = p.sepX = p.sepZ = 0; p.walkW = 0; p.idleT = 1e9; p.e = null; p.sore = 25;
    }
  }

  // the soul leaves: a see-through copy with a halo, swearing on the way up
  _soul(p) {
    const g = this.crowd.cloneBody(p);
    if (!g) return;
    g.traverse((o) => { if (o.isMesh) { o.material = this.soulMat; o.castShadow = o.receiveShadow = false; o.frustumCulled = false; } });
    const h = new THREE.Group(), ring = new THREE.Mesh(this._ring ??= new THREE.TorusGeometry(0.17, 0.022, 8, 28).rotateX(Math.PI / 2), this._gold ??= new THREE.MeshBasicMaterial({ color: 0xffd84a }));
    g.scale.multiplyScalar(p.h); ring.position.y = p.h + 0.16; h.add(g, ring); h.position.set(p.rag.x, p.y, p.rag.z);
    this.scene.add(h); this.souls.push({ h, t: 0 });
    this.sayT = 0; this.bark('say_dead');
  }

  _heaven(dt) {
    for (let i = this.souls.length - 1; i >= 0; i--) {
      const s = this.souls[i]; s.t += dt;
      s.h.position.y += dt * (0.5 + s.t * 0.75); s.h.position.x += Math.sin(s.t * 2.2) * dt * 0.35; s.h.rotation.y += dt * 0.9;
      if (s.t > 6.5) { this.scene.remove(s.h); this.souls.splice(i, 1); }
    }
    this.soulMat.opacity = 0.34;
  }

  // dtReal: seconds on the wall, dt: seconds in the (slowed) game
  clock(dtReal) {
    this.slowCd = (this.slowCd || 0) - dtReal;
    if (this.slowT > 0) { this.slowT -= dtReal; this.timeScale = this.slowK; } else this.timeScale += (1 - this.timeScale) * Math.min(1, dtReal * 5);
    if (this.timeScale > 0.985) this.timeScale = 1;
    return dtReal * this.timeScale;
  }

  update(dt) {
    this._rider(dt); this._people(dt); this._heaven(dt); this.debris.update(dt);
    this.sayT -= dt; this.cool -= dt;
    if (this.comboT > 0) this.comboT -= dt;
    if (this.popT > 0 && (this.popT -= dt) <= 0) this.pop.classList.add('hidden');
  }
}
