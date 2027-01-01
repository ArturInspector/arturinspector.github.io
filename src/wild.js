import * as THREE from 'three';
import { buildRam } from './ram.js';
import { t } from './i18n.js';

// Jobs no app would give: a live ram on the moped, and a wedding that has left without the ring.
const v = new THREE.Vector3();

export class WildJobs {
  constructor({ scene, physics, nav, roads, chaos, player, bike, guide, free, story, delivery, dialogue, ask, hud, audio, blocked }) {
    Object.assign(this, { scene, physics, nav, roads, chaos, player, bike, guide, free, story, delivery, dialogue, ask, hud, audio, blocked });
    this.job = null; this.offerT = 30; this.nextJob = 0; this.time = 0; this.stats = {};
    this.box = document.getElementById('job-box'); this.bar = document.getElementById('job-bar'); this.txt = document.getElementById('job-text');
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 26, 24, 1, true).translate(0, 13, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd126, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
    this.beam.visible = false; scene.add(this.beam);
    chaos.on('fall', () => { if (this.job?.id === 'ram' && this.job.on) this._escape(); });
    for (const id of ['ram', 'wed']) document.getElementById(`btn-${id}`).addEventListener('click', () => { hud.togglePhone(); this.start(id); });
  }

  _near(d) { this.beam.visible = d > 6; }
  _show(text, k = null) { this.txt.textContent = t(text); this.bar.parentNode.classList.toggle('hidden', k === null); if (k !== null) this.bar.style.width = `${Math.round(Math.max(0, Math.min(1, k)) * 100)}%`; this.box.classList.remove('hidden'); }
  _goal(label, x, z) { this.guide.goal = { label, pos: [x, this.physics.groundHeight(x, z), z] }; this.beam.position.set(x, 0, z); this.beam.visible = true; }

  start(id) {
    if (this.job) this.stop(); this.onStart?.();
    if (!this.player.biking) { if (this.player.driving) this.player.exitCar(); this.bike.position.set(this.player.position.x, this.player.position.y, this.player.position.z); this.player.enterBike(); }
    this.free.hold = true; this.guide.goal = null;
    this.job = { id, t: 0 };
    if (id === 'ram') this._ramStart(); else this._wedStart();
  }

  stop() {
    const j = this.job; if (!j) return;
    if (j.ram) this.scene.remove(j.ram); if (j.ram?.parent) j.ram.parent.remove(j.ram);
    if (j.cars) { this._sendOff(true); this.leaving = { ...j, t: 0 }; }     // they drive on, honking
    this.job = null; this.box.classList.add('hidden'); this.beam.visible = false; this.guide.goal = null; this.free.hold = false; this.free.next = 4; this.offerT = 75;
  }

  _sendOff(now) {
    const q = this.leaving, me = this.player.getFocusPosition();
    if (!q || !(now || q.t > 40 || (q.t > 6 && q.cars.every((c) => Math.hypot(c.x - me.x, c.z - me.z) > 80)))) return;
    for (const c of q.cars) this.roads.remove(c);
    this.leaving = null;
  }

  _win(money, name) { this.stats[this.job.id] = 'win'; this.delivery.spend(-money); this.audio.play('coins', -3); this.hud.showToast(`+${money} сом`, 5); this.chaos.score(name, 1000); this.stop(); }

  // ------------------------------------------------------------------ the ram
  _ramStart() {
    const j = this.job, me = this.player.getFocusPosition(), n = this.roads.spot(me.x, me.z, this.player.getFocusYaw(), 55) || this.nav.closestDriveNode(me.x, me.z);
    // at the kerb, not in the lane
    j.ram = buildRam(); j.x = n.x + Math.cos(n.yaw) * -1.6; j.z = n.z + Math.sin(n.yaw) * 1.6; j.yaw = n.yaw + 2; j.nerve = 0; j.on = false;
    const c = this.physics.resolveCircle(j.x, j.z, 0.5, 0); j.x = c.x; j.z = c.z;
    this.scene.add(j.ram); this._goal('Баран дяди Болота', j.x, j.z);
    this.dialogue.say('Дядя Болот', t('Братишка, барана на той отвезти надо. Он смирный. Почти.'), 'call', true);
  }

  _aboard() {
    const j = this.job; j.on = true; j.runT = 0; j.nerve = Math.min(j.nerve, 0.25); j.hop = 0;
    j.from = v.set(j.x, 0, j.z).clone(); this.chaos.sfx.bleat(j.x, j.z); j.ram.cry = 0.8;
    if (!j.dest) {
      const me = this.player.getFocusPosition(); let best = null;
      for (const s of this.free.sights) { const d = Math.hypot(s.node.x - me.x, s.node.z - me.z); if (d > 330 && d < 1500 && (!best || Math.abs(d - 650) < Math.abs(best.d - 650))) best = { d, s }; }
      j.dest = best ? { x: best.s.node.x, z: best.s.node.z } : this.roads.spot(me.x, me.z, this.player.getFocusYaw(), 600);
    }
    this._goal('На той', j.dest.x, j.dest.z);
    this.chaos.score('Баран на борту', 150);
  }

  _escape() {
    const j = this.job; if (!j?.on) return;
    j.on = false; j.runT = 0.01; j.lost = 0; j.path = []; this.scene.attach(j.ram); j.ram.rotation.set(0, this.bike.yaw, 0); j.yaw = this.bike.yaw + (Math.random() < 0.5 ? 0.9 : -0.9); j.x = j.ram.position.x; j.z = j.ram.position.z; j.y = 1; j.vy = 3.2;
    this.guide.goal = null; this.beam.visible = false; this.chaos.sayT = 0; this.chaos.bark('ram_run'); this.chaos.sfx.bleat(j.x, j.z); j.ram.cry = 1;
    this.chaos.score('Баран сбежал', 50);
  }

  _run(j, dt) {
    const me = this.player.getFocusPosition(), d = Math.hypot(me.x - j.x, me.z - j.z), ph = this.physics;
    j.runT += dt;
    if ((j.think = (j.think || 0) - dt) <= 0) {      // away from the moped, where there is room
      j.think = 0.35 + Math.random() * 0.3; let bs = -1e9, by = j.yaw;
      for (let k = 0; k < 9; k++) {
        const y = j.yaw + (k - 4) * 0.42; let free = 0;
        for (let l = 1; l <= 8; l++) { if (ph.resolveCircle(j.x + Math.sin(y) * l * 1.1, j.z + Math.cos(y) * l * 1.1, 0.45, 0).hit) break; free = l; }
        const away = (Math.sin(y) * (j.x - me.x) + Math.cos(y) * (j.z - me.z)) / (d || 1), s = free * 0.5 + away * (d < 14 ? 3.4 : 0.8) - Math.abs(k - 4) * 0.25 + Math.random();
        if (s > bs) { bs = s; by = y; }
      }
      j.aim = by;
    }
    let da = j.aim - j.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); j.yaw += Math.max(-4 * dt, Math.min(4 * dt, da));
    const tired = Math.max(0, j.runT - 12) * 0.16, sp = (d < 25 ? 8.4 : 5.5) - Math.min(4.4, tired), fx = Math.sin(j.yaw), fz = Math.cos(j.yaw);
    const c = ph.resolveCircle(j.x + fx * sp * dt, j.z + fz * sp * dt, 0.42, 0); j.x = c.x; j.z = c.z;
    j.vy -= 9.8 * dt; j.y = Math.max(0, j.y + j.vy * dt); if (j.y === 0) j.vy = 0;
    this.chaos.crowd.react({}, j.x, j.z, 0.3, fx * 8.5, fz * 8.5, 0);        // horns first
    const b = this.chaos.breaks.near(j.x + fx * 0.5, j.z + fz * 0.5, 0.3); if (b && !b.kind.car && b.kind.v < 5 && b.kind.name !== 'Забор') this.chaos.smash(b, fx * 7, fz * 7);
    j.ram.position.set(j.x, ph.surface(j.x, j.z, 0.2) + j.y, j.z); j.ram.rotation.set(0, j.yaw, 0); j.ram.act(this.time, 'run');
    if ((j.cryT = (j.cryT || 1.5) - dt) <= 0) { j.cryT = 2.5 + Math.random() * 2; this.chaos.sfx.bleat(j.x, j.z); j.ram.cry = 0.8; }
    this._show(`Лови барана: ${Math.round(d)} м`, null);
    this.hud.blips.push({ x: j.x, z: j.z, c: '#fff' });
    if (d < 1.9 && j.runT > 1.2 && this.player.biking && !this.player.fallen) { this._aboard(); return; }
    j.lost = d > 110 ? j.lost + dt : 0;
    if (j.lost > 6 || j.runT > 90) { this.stats.ram = 'lost'; this.hud.showToast('Баран ушёл в горы. Он заслужил', 5); this.stop(); }
  }

  _ramStep(j, dt) {
    const me = this.player.getFocusPosition(), B = this.bike;
    if (!j.on && j.runT) { this._run(j, dt); return; }
    if (!j.on) {
      j.ram.position.set(j.x, this.physics.surface(j.x, j.z, 0.2), j.z); j.ram.rotation.y = j.yaw; j.ram.act(this.time, 'stand');
      this._show('Подъезжай к барану'); if ((j.cryT = (j.cryT || 2) - dt) <= 0) { j.cryT = 4; this.chaos.sfx.bleat(j.x, j.z); j.ram.cry = 0.8; }
      this._near(Math.hypot(me.x - j.x, me.z - j.z));
      if (Math.hypot(me.x - j.x, me.z - j.z) < 3.4 && this.player.biking && !this.player.fallen) this._aboard();
      return;
    }
    // on top of the delivery box
    if (j.ram.parent !== B.tilt) { B.tilt.attach(j.ram); j.h0 = j.ram.position.clone(); }
    j.hop = Math.min(1, j.hop + dt / 0.5);
    const spd = Math.abs(B.speed), acc = Math.abs(spd - (j.was ?? spd)) / Math.max(dt, 1e-3); j.was = spd;
    j.sway = (j.sway || 0) + ((-B._lean * 1.4 + Math.sin(this.time * 8) * 0.012 * spd) - (j.sway || 0)) * Math.min(1, dt * 6);
    j.ram.position.lerpVectors(j.h0, v.set(0, 0.93 + Math.abs(Math.sin(this.time * 9)) * 0.004 * spd, -0.5), j.hop); j.ram.position.y += Math.sin(j.hop * Math.PI) * 0.9;
    j.ram.rotation.set(0, (1 - j.hop) * 2, j.sway); j.ram.act(this.time, 'ride', 0.4 + spd * 0.12);
    j.nerve = Math.max(0, Math.min(1, j.nerve + dt * (spd > 11 ? 0.075 : spd > 8.5 ? 0.02 : -0.05) + (acc > 26 ? dt * 0.9 : 0) + Math.abs(B._lean) * dt * 0.12));
    this._show('Нервы барана', j.nerve);
    if ((j.cryT = (j.cryT || 6) - dt) <= 0) { j.cryT = 5 + Math.random() * 5 - j.nerve * 4; this.chaos.sfx.bleat(me.x, me.z); j.ram.cry = 0.8; if (Math.random() < 0.45) this.chaos.bark('ram_talk', 6); }
    if (j.nerve >= 1) { this._escape(); return; }
    if (!this.guide.goal) this._goal('На той', j.dest.x, j.dest.z);
    if (Math.hypot(me.x - j.dest.x, me.z - j.dest.z) < 11) { this.dialogue.clear(); this.dialogue.bark('ram_done', true); this._win(1500, 'Баран доставлен'); }
  }

  // ------------------------------------------------------------------ the wedding
  _wedStart() {
    const j = this.job, me = this.player.getFocusPosition(), yaw = this.player.getFocusYaw(), a = this.roads.spot(me.x, me.z, yaw, 60) || this.nav.closestDriveNode(me.x, me.z);
    let far = null; const from = { x: a.x, z: a.z };
    j.path = [];
    for (let k = 0; k < 4; k++) {          // a long way through the centre, leg by leg, away from where we are
      const S = this.free.sights.filter((s) => !(far || []).includes(s)).map((s) => ({ s, d: Math.hypot(s.node.x - from.x, s.node.z - from.z) })).filter((e) => e.d > 260 && e.d < 1300);
      if (!S.length) break;
      const s = S[Math.floor(Math.random() * Math.min(4, S.length))].s; far = [...(far || []), s];
      const leg = this.nav._graphRoute(from.x, from.z, s.node.x, s.node.z, true); j.path.push(...leg.slice(1)); from.x = s.node.x; from.z = s.node.z;
    }
    const p1 = j.path[Math.min(2, j.path.length - 1)] || [a.x, a.z + 10], y0 = Math.atan2(p1[0] - a.x, p1[1] - a.z);
    j.cars = [['lc200', 0xf5f5f2], ['camry70', 0xf7f7f4], ['q7', 0x111214], ['camry70', 0x15161a]].map(([n, c], i) => this.roads.add([n, 'camry70'], c, a.x - Math.sin(y0) * i * 8.5, a.z - Math.cos(y0) * i * 8.5, y0));
    j.trail = []; for (let i = 14; i >= 0; i--) j.trail.push([a.x - Math.sin(y0) * i * 2.5, a.z - Math.cos(y0) * i * 2.5]);
    j.cars[0].path = j.path; j.k = 0; j.left = 100; j.cars.forEach((c, i) => this._dress(c, i));
    this.dialogue.say('Жених', t('Братан, я кольцо у тебя в сумке забыл! Догони, мы уже едем!'), 'call', true);
  }

  _dress(c, i) {
    const g = c.g, h = c.hgt, pink = [0xff5f8f, 0xffffff, 0xffc83a][i % 3];
    const M = (hex, r = 0.4, m = 0) => new THREE.MeshStandardMaterial({ color: hex, roughness: r, metalness: m }), add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    if (i === 0) { const gold = M(0xffc22e, 0.22, 0.9); add(new THREE.TorusGeometry(0.42, 0.055, 12, 36), gold, 0.24, h + 0.44, -0.1).rotation.y = 0.25; add(new THREE.TorusGeometry(0.42, 0.055, 12, 36), gold, -0.24, h + 0.44, -0.1).rotation.y = -0.25; }
    const red = M(pink, 0.5);
    for (const s of [-1, 1]) { const r = add(new THREE.BoxGeometry(0.09, 0.012, 1.25), red, s * 0.36, h * 0.66, c.len * 0.31); r.rotation.set(0.12, -s * 0.52, 0); }
    const bal = new THREE.SphereGeometry(0.17, 14, 10).scale(1, 1.18, 1);
    for (let k = 0; k < (i ? 5 : 9); k++) { const b = add(bal, M([0xff5f8f, 0xffffff, 0xd01f2e, 0xffc83a][k % 4], 0.25), Math.sin(k * 2.4) * 0.45, h + 0.28 + (k % 3) * 0.24, -c.len * 0.28 + Math.cos(k * 2.4) * 0.3); (c.balls ??= []).push(b); }
  }

  _convoy(j, dt, speed) {
    const L = j.cars[0], e = j.trail[j.trail.length - 1];
    this.roads.drive(L, dt, speed);
    if (Math.hypot(L.x - e[0], L.z - e[1]) > 0.8) { j.trail.push([L.x, L.z]); if (j.trail.length > 90) j.trail.shift(); }
    const head = [...j.trail, [L.x, L.z]];
    j.cars.slice(1).forEach((c, i) => this.roads.follow(c, head, (i + 1) * 7.6, dt));
    for (const c of j.cars) c.balls?.forEach((b, k) => { b.rotation.z = Math.sin(this.time * 4 + k) * 0.25; });
    if ((j.horn = (j.horn || 0) - dt) <= 0) { j.horn = 0.45 + Math.random() * 0.9; const c = j.cars[Math.floor(Math.random() * 4)]; this.audio.play3d(Math.random() < 0.3 ? 'horn_long' : 'horn_short', c.x, c.z, -1, 0.85 + Math.random() * 0.4); }
  }

  _wedStep(j, dt) {
    const L = j.cars[0], me = this.player.getFocusPosition(), d = Math.hypot(me.x - L.x, me.z - L.z);
    this._convoy(j, dt, d > 90 ? 6 : 9.6);
    if ((j.say = (j.say ?? 7) - dt) <= 0) { j.say = 11; if (d < 70 && !this.dialogue.busy()) this.dialogue.bark('wed_talk'); }
    this.guide.goal = d > 25 ? { label: 'Свадебный кортеж', pos: [L.x, 0, L.z] } : null; this.beam.visible = d > 25; this.beam.position.set(L.x, 0, L.z);
    for (const c of j.cars) this.hud.blips.push({ x: c.x, z: c.z, c: '#ff7fa8' });
    const close = d < 4.6 && this.player.biking && !this.player.fallen; j.k = Math.max(0, j.k + (close ? dt / 2.6 : -dt * 0.12)); j.left -= dt;
    this._show(close || j.k > 0 ? 'Держись рядом, передаём кольцо' : `Догони джип с кольцами: ${Math.max(0, Math.ceil(j.left))} с`, close || j.k > 0 ? j.k : null);
    if (j.k >= 1) {
      for (let k = 0; k < 3; k++) this.chaos.debris.bills({ x: L.x, y: 2.2, z: L.z }, { x: Math.sin(L.yaw) * L.v, z: Math.cos(L.yaw) * L.v }, 60);
      this.chaos.debris.spray('box', 90, { x: L.x, y: 2.1, z: L.z }, { x: 0, z: 0 }, 3, 5, (i) => [0.05, 0.004, 0.05, [0xff5f8f, 0xffffff, 0xd01f2e][i % 3], 2.4]);
      this.dialogue.clear(); this.dialogue.bark('wed_done', true); this.chaos.slowCd = 0; this.chaos.slow(1.2, 0.35); this._win(2000, 'Кольцо доехало'); return;
    }
    if (j.left <= 0 || L.end) { this.stats.wed = 'lost'; this.dialogue.clear(); this.dialogue.bark('wed_fail', true); this.hud.showToast('Кортеж уехал без кольца', 5); this.stop(); }
  }

  update(dt) {
    this.time += dt;
    if (this.leaving) { this.leaving.t += dt; this._convoy(this.leaving, dt, 11); this._sendOff(false); }
    const j = this.job;
    if (j) { if (!this.story.freeDrive) { this.stop(); return; } j.t += dt; if (j.id === 'ram') this._ramStep(j, dt); else this._wedStep(j, dt); return; }
    if (!this.story.freeDrive || this.blocked() || this.ask.on || this.player.fallen || !this.player.biking || (this.offerT -= dt) > 0) return;   // jobs are for the moped, in the car nobody calls
    const id = this.nextJob++ % 2 ? 'wed' : 'ram'; this.offerT = 100;
    this.audio.play('ui_ring', -6);
    this.ask.show(id === 'ram' ? { who: 'Дядя Болот', title: 'Звонит дядя Болот', note: 'Отвези барана на той. 1500 сом. Баран живой.', yes: 'Везу', no: 'Нет', time: 14, done: (y) => y && this.start('ram') }
      : { who: 'Жених', title: 'Звонит жених', note: 'Кольцо у тебя, кортеж уже едет! 2000 сом.', yes: 'Догоню', no: 'Нет', time: 14, done: (y) => y && this.start('wed') });
  }
}
