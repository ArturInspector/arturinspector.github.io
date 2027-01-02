import { outline } from './smallCull.js';
import * as THREE from 'three';
import { lerpAngle } from './config.js';
import { heroCar, heroSoon } from './fleet.js';
import { seat } from './chassis.js';
import { SPECS } from './carSpecs.js';
import { MOTOS } from './motoSpecs.js';
import { t } from './i18n.js';

// Every car of the city can be taken: from the traffic (its driver goes out first), from the kerb (with the alarm crying), and the
// one left behind stays where it was left, dents and all. The player still has one car object, only what it is made of changes.
const LITE = new URLSearchParams(location.search).get('lite') === '1';
const REACH = 1.45, SLOW = 6.5, KEEP = LITE ? 2 : 4, FAR = 230;
const m4 = new THREE.Matrix4(), c0 = new THREE.Color(), GONE = { gone: true, vx: 0, vz: 0, yaw: 0 };

// how far (x, z) is from the side of a car
const beside = (x, z, cx, cz, yaw, hw, hl) => {
  const s = Math.sin(yaw), c = Math.cos(yaw), dx = x - cx, dz = z - cz;
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - hw), Math.max(0, Math.abs(dx * s + dz * c) - hl));
};

export class Theft {
  constructor(o) {
    Object.assign(this, o);                              // scene physics life loose player car bike crowd chaos audio hud story police blocked
    this.left = []; this.boxes = []; this.target = null; this.act = null; this.tick = 0; this.turn = 0; this.stats = { taken: 0 };
  }

  get open() { return this.story.freeDrive || this.story.carUnlocked(); }

  // ------------------------------------------------------------------ what is within reach
  _find() {
    const P = this.player.position, { x, z } = P; let best = null, bd = REACH;
    const near = (d, o) => { if (d < bd) { bd = d; best = o; } };
    // one's own car and moped first: no crime there
    const C = this.car, B = this.bike;
    if (C.size && !C.dead && C.harm < 100) { const d = beside(x, z, C.position.x, C.position.z, C.yaw, C.size.wid / 2, C.size.len / 2) - 0.25; if (d < bd + 0.5) { bd = Math.min(bd, d); best = { kind: 'own' }; } }
    if (Math.hypot(x - B.position.x, z - B.position.z) < Math.min(2.6, bd + 1.2)) return { kind: 'bike' };
    for (const h of this.left) if (!h.old.dead && h.old.harm < 100) near(beside(x, z, h.b.cx, h.b.cz, Math.atan2(h.b.sin, h.b.cos), h.b.hx, h.b.hz) - 0.2, { kind: 'left', h, name: h.old.name });
    for (const c of this.life.cars) {
      if (c.lane < 0 || !c.fleet || c.v > SLOW || !c.node.visible || Math.abs(c.y - P.y) > 1.6) continue;
      const q = c.node.position; if (Math.abs(q.x - x) > 5 || Math.abs(q.z - z) > 5 || !SPECS[c.fleet.name]) continue;
      near(beside(x, z, q.x, q.z, c.yaw, c.width / 2, c.len / 2) - Math.min(0.9, c.v * 0.2), { kind: 'drive', c, name: c.fleet.name });
    }
    const ph = this.physics;
    if (P.y > -1.4 && P.y < 1.6) for (const i of ph._queryGrid(ph._boxGrid, x - 4, z - 4, x + 4, z + 4)) {
      const b = ph.boxes[i]; if (!b.pk || b.husk || b.burnt) continue;
      const name = b.pk.car.name, moto = MOTOS[name]; if (!moto && !(b.pk.car.fleet && b.pk.tint && SPECS[name])) continue;
      near(beside(x, z, b.cx, b.cz, Math.atan2(b.sin, b.cos), b.hx, b.hz), { kind: moto ? 'moto' : 'park', b, name });
    }
    return best;
  }

  // what F would do now, for the hint
  hint() {
    const g = this.target; if (!g || this.act) return '';
    const name = MOTOS[g.name]?.name || SPECS[g.name]?.name;
    return g.kind === 'own' || g.kind === 'bike' ? '' : `F — ${t(g.kind === 'left' && !g.h.wild ? 'сесть в' : 'угнать')} ${t(name === 'Маршрутка' ? 'маршрутку' : name === 'Автобус' ? 'автобус' : name)}`;
  }

  // ------------------------------------------------------------------ taking it
  // true: the key is used up
  press() {
    if (this.act) return true;
    this.target = this.open && !this.blocked() ? this._find() : null;
    const g = this.target; if (!g || g.kind === 'own' || g.kind === 'bike') return false;
    const { x, z, yaw, hw } = this._where(g), P = this.player.position, s = Math.sin(yaw), c = Math.cos(yaw);
    const side = (P.x - x) * c - (P.z - z) * s >= 0 ? 1 : -1, room = hw + 0.42, ahead = g.kind === 'moto' ? 0 : 0.25, park = g.kind === 'park' || Boolean(g.h?.wild);
    this.act = { ...g, t: 0, T: park ? 1.15 : g.kind === 'left' ? 0.4 : g.kind === 'moto' ? 0.8 : 0.7, side, room, ahead, soon: null };
    if (g.kind !== 'moto') this.act.soon = heroSoon(this.car._loader, g.name).catch(() => { this.act = null; this.hud.showToast('Машина не загрузилась', 2); });
    if (g.kind === 'drive') { g.c.v = 0; g.c.wait = 3; if (Math.random() < 0.6) this.audio.play3d('horn_short', x, z, -2, 1.1); }
    if (park) this.chaos.sfx.crack('glass', x, z, 0.7);
    this.audio.play3d(park ? 'bump_1' : 'car_door_open', x, z, -3);
    return true;
  }

  _where(g) {
    if (g.kind === 'drive') { const q = g.c.node.position; return { x: q.x, z: q.z, yaw: g.c.yaw, y: g.c.y, hw: g.c.width / 2 }; }
    const b = g.b || g.h.b; return { x: b.cx, z: b.cz, yaw: Math.atan2(b.sin, b.cos), y: 0, hw: b.hx };
  }

  async _take(a) {
    const C = this.car, P = this.player, { x, z, yaw, y } = this._where(a), at = { x, y: 1, z };
    a.busy = true;
    if (a.kind === 'moto') { this._moto(a, x, z, yaw); return; }
    const from = { x: C.position.x, z: C.position.z, yaw: C.yaw }, keep = (old) => { if (Math.hypot(from.x - x, from.z - z) < FAR - 30) this.leave(old, from); else C.drop(old); };
    let look = null, own = null;
    if (a.kind === 'left') {
      const old = C.pack(); this._free(a.h, false); keep(old); C.unpack(a.h.old); C.want = C.model;
      const { harm, broken, look: l } = a.h.old, parts = C.dents.parts, sum = C.dents.sum;
      C.dents.parts = null; C.teleport(x, z, yaw, y); C.dents.parts = parts; C.dents.sum = sum; C.harm = harm; C.broken = broken; C.look = l;
    } else {
      own = a.kind === 'drive' ? a.c.paint : a.b.pk.tint(a.b.pi, c0); look = a.kind === 'drive' ? a.c.look : null;
      let ok = false; try { ok = await C.take(a.name, 0, { own, leave: keep }); } catch { this.hud.showToast('Машина не загрузилась', 2); }
      if (!ok) { this.act = null; P.led = null; return; }
      if (a.kind === 'drive') { this._throwOut(a, x, z, yaw, y); a.c.lane = -1; a.c.node.visible = false; a.c.retry = 3; } else this.unpark(a.b);
      C.teleport(x, z, yaw, y); if (look) { C.hero.coat(look); C.look = { dirt: look[0], was: look[0] }; }
    }
    this.act = null; P.led = null; this.target = null; this.stats.taken++;
    const cy = P.camYaw; P.enterCar(); P.camYaw = cy; P._pivInit = true; this.turn = 1;      // the camera glides over instead of jumping
    this.hud.showToast(SPECS[a.name].name, 2);
    if (a.kind === 'left' && !a.h.wild) return;
    a.h && (a.h.taken = true);
    const cop = this.police?.cops.some((q) => Math.hypot(q.x - x, q.z - z) < 70);
    this.chaos.score(a.kind === 'drive' ? 'Машина сменила хозяина' : 'Нашёл бесхозную', a.kind === 'drive' ? 120 : 70, at);
    if (a.kind !== 'drive') { this.chaos.sfx.alarm(x, z); this.chaos.bark('steal_park', 8); }
    this.chaos.emit('crime', (a.kind === 'drive' ? 0.6 : 0.3) + (cop ? 1.2 : 0), at, 'theft');
  }

  _moto(a, x, z, yaw) {
    const B = this.bike, P = this.player, k = a.b.pk.shade?.(a.b.pi) || 0;
    B.take(a.name, k).then(() => {
      if (B.model !== a.name) { this.act = null; P.led = null; return; }
      this.unpark(a.b); const y = this.physics.groundHeight(x, z, 0);
      B.yaw = yaw; B.speed = 0; B.vx = B.vz = 0; B.steer = 0; B.position.set(x, y, z);
      this.act = null; P.led = null; this.target = null; this.stats.taken++; const cy = P.camYaw; P.enterBike(); P.camYaw = cy; P._pivInit = true; this.turn = 1;
      this.hud.showToast(MOTOS[a.name].name, 2); this.chaos.score('Нашёл бесхозный', 70, { x, y: 1, z }); this.chaos.bark('steal_park', 8); this.chaos.emit('crime', 0.3, { x, y: 1, z }, 'theft');
    }).catch(() => { this.act = null; P.led = null; this.hud.showToast('Мотоцикл не загрузился', 2); });
  }

  // the driver: somebody nobody sees now sits up on the asphalt by his door
  _throwOut(a, x, z, yaw, y) {
    const C = this.crowd, c = Math.cos(yaw), s = Math.sin(yaw), w = a.room + 0.35;
    const p = C.peds?.filter((q) => !q.vis && !q.rag && !q.bench && !q.road && q.mode !== 'down' && q.d > 45).sort((m, n) => n.d - m.d)[0]; if (!p) return;
    if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
    C.riders?.drop(p); p.pose = null; p.follow = null; p.gear = null; p.e = null; p.mode = 'stand'; p.fixed = false; p.sepX = p.sepZ = p.dodgeX = p.dodgeZ = 0;
    // to the left, out of his own door, whoever pulls and from wherever
    let px = x + c * w + s * 0.3, pz = z - s * w + c * 0.3; const q = this.physics.resolveCircle(px, pz, 0.3, y); px = q.x; pz = q.z;
    p.x = p.bx = px; p.z = p.bz = pz; p.y = this.physics.surface(px, pz, y); p.yaw = yaw + Math.PI / 2; p.d = 2;
    this.chaos.knock(p, c * 3.4 - s * 0.6, -s * 3.4 - c * 0.6, 3.4, { name: null, crime: 0, pool: 'steal_driver', loot: false });
  }

  // ------------------------------------------------------------------ the ones left behind
  leave(old, { x, z, yaw }, dead = false) {
    const mine = this.left.filter((h) => !h.wild);                   // the dear ones of the city are counted by exotics.js
    if (mine.length >= KEEP) { const me = this.player.getFocusPosition(), far = mine.sort((a, b) => Math.hypot(b.b.cx - me.x, b.b.cz - me.z) - Math.hypot(a.b.cx - me.x, a.b.cz - me.z))[0]; this._free(far, true); }
    const g = new THREE.Group(), I = old.hero.info, C = this.car, sh = C.shadow.clone(), box = C.proxy.clone(); g.name = 'LeftCar'; g.matrixAutoUpdate = false;
    sh.rotation.set(0, 0, 0); sh.scale.set(0.98 * Math.min(1.08, I.width / 1.84), 1, (0.98 * I.length) / 4.885); box.scale.set(Math.min(1.8, I.width - 0.06), I.height - 0.3, I.length - 0.26); box.position.set(0, I.height / 2 + 0.05, 0);
    old.hero.body.position.set(0, 0, 0); g.add(old.hero.body, sh, box);
    for (const w of old.wheels) { w.pivot.position.copy(w.basePos); w.pivot.rotation.y = 0; g.add(w.pivot); }
    old.hero.light(0, 0, 0, 0); this.scene.add(g);
    const ph = this.physics, b = this.boxes.pop() || ph.addBox(x, z, I.width, I.length, yaw, I.height), h = { g, b, old };
    b.id ??= ph.boxes.indexOf(b); b.hx = I.width / 2; b.hz = I.length / 2; b.top = I.height; b.cx = x; b.cz = z; b.cos = Math.cos(yaw); b.sin = Math.sin(yaw); b.off = false; b.body = null; b.husk = h; b.pi = 0;
    const R = Math.hypot(b.hx, b.hz); ph._addToGrid(ph._boxGrid, x - R, z - R, x + R, z + R, b.id);
    b.pk = { car: { name: old.name, hubs: I.hubs, width: I.width, length: I.length, fleet: { info: { kg: SPECS[old.name].m } } }, put: (_, m) => { g.matrix.copy(m); g.matrixWorldNeedsUpdate = true; } };
    b.pk.put(0, seat(ph, b.pk.car, x, z, yaw, m4)); this.left.push(h); h.old.dead ||= dead;
    return h;
  }

  // A car left behind is the whole model, up to 130 thousand triangles. Far away it is drawn with its larger faces only, and not at all
  // behind the camera. The model the player drives now has the same mesh in the video card: that one stays whole.
  _thin(h, on) {
    if (h.old.name === this.car.model || !h.old.hero) on = false;
    if (Boolean(h.thin) === on) return;
    const all = []; for (const o of [...h.old.hero.body.children, ...h.old.wheels.flatMap((w) => w.pivot.children)]) o.traverse((m) => { if (m.isInstancedMesh && (m.userData.whole || m.geometry?.index?.count >= 3000)) all.push(m); });
    if (on) { const g = all.find((m) => m.geometry.userData.far === undefined)?.geometry; if (g) { g.userData.far = outline(g, 0.9)?.geo.index || null; return; } }      // sorting the faces takes a while: one part a time
    h.thin = on;
    for (const m of all) {
      const g = m.geometry;
      if (on) { const f = g.userData.far; if (!f) continue; m.userData.whole = g.index; g.setIndex(f); m.computeBoundingSphere(); m.boundingSphere.radius += 0.6; m.frustumCulled = true; }
      else if (m.userData.whole) { g.setIndex(m.userData.whole); m.userData.whole = null; m.frustumCulled = false; }
    }
  }

  _free(h, drop) {
    this._thin(h, false);
    const i = this.left.indexOf(h); if (i >= 0) this.left.splice(i, 1);
    this._still(h.b); h.b.pk = null; h.b.husk = null; h.b.off = true; h.b.body = null; this.boxes.push(h.b);
    this.scene.remove(h.g); if (!drop) return;
    if (h.wild && h.old.name === this.car.model) { for (const o of [h.old.hero.body, ...h.old.wheels.map((w) => w.pivot)]) o.removeFromParent(); return; }      // the player drives its twin: the mesh in the video card is theirs in common
    this.car.drop(h.old);
  }

  // A dear car standing in the city (exotics.js): the very model the player would drive, nobody's, so taking it is a theft.
  async stand(name, at, k = 0) {
    const S = SPECS[name], C = this.car, [, rgb, two] = S.colors[k % S.colors.length], paint = new THREE.Color().setRGB(...rgb, THREE.SRGBColorSpace);
    const hero = await heroCar(C._loader, C.shared, name, paint, [0.12, S.tint, 7, 0], two);
    const h = this.leave({ name, color: -1, hero, paint, wheels: hero.wheels.map((pivot) => { const p = pivot.position.clone(); return { pivot, basePos: p, front: p.z > 0, left: p.x > 0 }; }), harm: 0, broken: null, look: null }, at);
    h.wild = true; return h;
  }

  _still(b) { const o = b.body; if (!o) return; o.on = false; for (const L of [this.loose.live, this.loose.moved]) { const i = L.indexOf(o); if (i >= 0) L.splice(i, 1); } }

  // a parked one is gone from its place for good
  unpark(b) { this._still(b); b.pk.put(b.pi, m4.makeScale(0, 0, 0).setPosition(b.cx, 0, b.cz)); b.pk = null; b.off = true; b.body = GONE; }

  // the arrest: what was not his goes back, he has his own again. true: something was taken from him
  giveBack() {
    for (const h of [...this.left]) this._free(h, true);
    const C = this.car; if (C.color !== -1 && !C.dead) return false; const o = this.mine || ['camry70', 0]; C.take(o[0], o[1]).catch(() => {}); return true;
  }

  // ------------------------------------------------------------------ once a frame
  update(dt) {
    const P = this.player, a = this.act;
    if (this.turn > 0) {
      const V = P.driving ? this.car : P.biking ? this.bike : null; this.turn -= dt;
      if (!V || performance.now() - P._mouseMovedAt < 300) this.turn = 0; else P.camYaw = lerpAngle(P.camYaw, V.yaw + Math.PI, 1 - Math.exp(-5.5 * dt));
    }
    if (a) {
      a.t += dt; const w = this._where(a), s = Math.sin(w.yaw), c = Math.cos(w.yaw), k = a.side * a.room;
      if (a.kind === 'drive') { a.c.v = 0; a.c.wait = 1; if (a.c.lane < 0) { this.act = null; P.led = null; return; } }
      P.led = { x: w.x + c * k + s * a.ahead, z: w.z - s * k + c * a.ahead, yaw: w.yaw - a.side * Math.PI / 2 };
      if (P.fallen || P.driving || P.biking) { this.act = null; P.led = null; return; }
      if (a.t >= a.T && !a.busy) { a.busy = true; Promise.resolve(a.soon).then(() => { if (this.act === a) this._take(a); }); }
      if (a.t > 9) { this.act = null; P.led = null; }
      return;
    }
    if ((this.tick -= dt) > 0) return; this.tick = 0.12; if (this.car.color >= 0 && !this.car.dead) this.mine = [this.car.model, this.car.color];
    this.target = !P.driving && !P.biking && this.open && !this.blocked() ? this._find() : null;
    if (this.target?.name && SPECS[this.target.name] && this.target.kind !== 'left') heroSoon(this.car._loader, this.target.name).catch(() => {});      // on its way while one still thinks about it
    const me = P.getFocusPosition();
    for (const h of [...this.left]) { const d = Math.hypot(h.b.cx - me.x, h.b.cz - me.z); if (d > FAR) this._free(h, true); else this._thin(h, d > (h.thin ? 52 : 60)); }
  }
}
