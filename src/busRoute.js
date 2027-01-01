import { Ring } from './workshop.js';
import { t } from './i18n.js';

// The driver of a city bus. Stop after stop along the streets (the stops are the ones that stand in the city), at each the doors
// open: some get off, those who waited get on, everybody pays. On time and without knocks the bus fills up; late and dented it
// runs half empty. No ending: the shift lasts until the driver calls it off or leaves the bus for good.
const FARE = 20, SEATS = 70, NEAR = 15, LEAVE = 40;

export class BusRoute {
  constructor(o) {
    Object.assign(this, o);                              // scene physics nav crowd player car guide free delivery hud audio chaos wild taxi race story stops
    this.on = false; this.leg = null; this.in = 0; this.row = 0; this.calm = 1; this.been = []; this.wait = 0; this.stats = { stops: 0, people: 0, som: 0 };
    this.ring = new Ring(this.scene, 0x2f8fe8, 5.5); this.btn = document.getElementById('btn-bus');
    this.box = document.getElementById('job-box'); this.bar = document.getElementById('job-bar'); this.txt = document.getElementById('job-text');
    this.btn?.addEventListener('click', () => { this.hud.togglePhone(); this.toggle(); });
  }

  get bus() { return this.player.driving && this.car.model === 'bus'; }

  toggle() {
    if (this.on) { this.stop(); this.hud.showToast(`${t('Смена на автобусе закончена')} · ${this.stats.som} ${t('сом')}`, 3.5); return; }
    if (this.race()?.on || !this.story.freeDrive) { this.hud.showToast('Сначала закончи заказ', 2.5); return; }
    if (!this.bus) { this.hud.showToast('Нужен автобус. Он стоит в гараже последним', 4); return; }
    if (this.wild.job) this.wild.stop(); if (this.taxi.on) this.taxi.stop();
    this.on = true; this.in = 4 + Math.floor(Math.random() * 8); this.row = 0; this.calm = 1; this.been = []; this.away = 0; this.stats.som = 0; this.free.hold = true;
    if (this.btn) this.btn.textContent = t('Закончить смену');
    this.hud.banner?.('Маршрут', t('Веди автобус по остановкам'), '', 2.6); this.audio.play('ui_order', -5); this._next();
  }

  stop() {
    for (const w of this.leg?.walk || []) this._free(w.p);
    this.leg = null; this.on = false; this.box.classList.add('hidden'); this.ring.hide(); if (this.btn) this.btn.textContent = t('Выйти на маршрут');
    if (!this.race()?.on) { this.guide.goal = null; this.free.hold = false; this.free.next = 4; }
  }

  _free(p) { p.stride = false; p.fixed = false; p.idleT = 0; p.pose = null; const me = this.player.getFocusPosition(); if (!p.rag) this.crowd._spawn(p, me.x, me.z, false); }
  _show(text, k) { this.txt.textContent = text; this.bar.parentNode.classList.toggle('hidden', k === null); if (k !== null) this.bar.style.width = `${Math.round(Math.max(0, Math.min(1, k)) * 100)}%`; this.box.classList.remove('hidden'); }

  // where the bus stands at a stop: on the road by the kerb nearest to the shelter, heading with the traffic
  _bay(s) {
    const n = this.nav.closestDriveNode(s[0], s[1]); if (!n || Math.hypot(n.x - s[0], n.z - s[1]) > 22) return null;
    const rx = -Math.cos(n.yaw), rz = Math.sin(n.yaw), g = this.physics.groundHeight(n.x, n.z, n.y);
    for (let d = 1.6; d < 12; d += 0.4) {
      const x = n.x + rx * d, z = n.z + rz * d;
      if (this.physics.surface(x, z, g + 0.3) > g + 0.07) { const off = Math.max(0, d - 2.9); return { x: n.x + rx * off, z: n.z + rz * off, y: g, kx: x + rx * 0.7, kz: z + rz * 0.7, rx, rz, yaw: n.yaw }; }
    }
    return { x: n.x, z: n.z, y: g, kx: n.x + rx * 4, kz: n.z + rz * 4, rx, rz, yaw: n.yaw };
  }

  // the next stop: not one of the last few, not round the corner behind, rather ahead than back
  _next(tries = 0) {
    const me = this.player.getFocusPosition(), yaw = this.player.getFocusYaw(), fx = Math.sin(yaw), fz = Math.cos(yaw); let best = null, cost = 1e9;
    this.stops.forEach((s, i) => {
      if (this.been.includes(i)) return; const dx = s[0] - me.x, dz = s[1] - me.z, d = Math.hypot(dx, dz); if (d < 170 || d > 1100) return;
      const ahead = (dx * fx + dz * fz) / d, c = d * (1.6 - ahead) + Math.random() * 120; if (c < cost) { cost = c; best = i; }
    });
    if (best === null) { this.been.length = 0; this.leg = null; this.wait = 2; return; }      // the end of the line: the list starts anew
    const s = this.stops[best], bay = this._bay(s); this.been.push(best); if (this.been.length > 7) this.been.shift();
    if (!bay) { if (tries < 12) this._next(tries + 1); else { this.leg = null; this.wait = 3; } return; }
    const d = Math.hypot(bay.x - me.x, bay.z - me.z);
    this.leg = { bay, d, t: 0, T: 28 + d / 6.2, dents: this.car.dents.sum, doors: 0 }; this.guide.goal = { label: 'Остановка', pos: [bay.x, bay.y, bay.z] }; this.ring.at(bay.x, bay.y, bay.z);
  }

  // those who stand about the stop walk to the door; nobody is pulled out of a bench or out of a fight
  _board(L) {
    const C = this.crowd, b = L.bay, list = (C.peds || []).filter((p) => !p.rag && !p.bench && !p.road && !p.fixed && !p.follow && p.mode !== 'down' && Math.hypot(p.x - b.kx, p.z - b.kz) < 13).slice(0, 3);
    const me = this.player.getFocusPosition(), s = Math.sin(this.car.yaw), c = Math.cos(this.car.yaw), w = this.car.size.wid / 2 + 0.3, side = (b.kx - me.x) * c - (b.kz - me.z) * s > 0 ? 1 : -1;
    L.side = side; L.door = { x: me.x + c * w * side + s * 3.2, z: me.z - s * w * side + c * 3.2 };
    L.walk = list.map((p) => { C.riders?.drop(p); Object.assign(p, { follow: null, gear: null, e: null, mode: 'stand', fixed: true, idleT: 1e9, pose: null, sepX: 0, sepZ: 0, dodgeX: 0, dodgeZ: 0, bx: p.x, bz: p.z }); return { p, fx: p.x, fz: p.z, k: 0 }; });
    return list.length;
  }

  // somebody nobody sees now steps out of the door and goes his way
  _alight(L, n) {
    const C = this.crowd, D = L.door, out = C.peds?.filter((q) => !q.vis && !q.rag && !q.bench && !q.road && !q.fixed && q.mode !== 'down' && q.d > 45).sort((a, b) => b.d - a.d).slice(0, n) || [];
    out.forEach((p, i) => {
      if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
      C.riders?.drop(p); const x = D.x + L.bay.rx * (0.6 + i * 0.5) - Math.sin(this.car.yaw) * i * 0.9, z = D.z + L.bay.rz * (0.6 + i * 0.5) - Math.cos(this.car.yaw) * i * 0.9;
      Object.assign(p, { follow: null, gear: null, e: null, mode: 'stand', fixed: false, idleT: 0.3 + i * 0.5, pose: null, sepX: 0, sepZ: 0, dodgeX: 0, dodgeZ: 0, x, bx: x, z, bz: z, yaw: Math.atan2(L.bay.rx, L.bay.rz), d: 20, y: this.physics.surface(x, z, L.bay.y + 0.4), sore: 0.6 });
    });
  }

  update(dt) {
    this.ring.update(dt); if (!this.on) return;
    const P = this.player, C = this.car, me = P.getFocusPosition(), L = this.leg;
    if (this.race()?.on || !this.story.freeDrive || this.wild.job || this.taxi.on) { this.stop(); return; }
    if (!this.bus) {
      this.away += dt; this._show(t('Автобус ждёт водителя'), 1 - this.away / LEAVE);
      if (this.away > LEAVE || C.dead || C.model !== 'bus') { this.stop(); this.hud.showToast(`${t('Смена на автобусе закончена')} · ${this.stats.som} ${t('сом')}`, 3.5); }
      return;
    }
    this.away = 0;
    if (!L) { if ((this.wait -= dt) <= 0) this._next(); return; }
    if (C.dents.sum > L.dents + 0.05) { L.dents = C.dents.sum; this.calm = Math.max(0.25, this.calm - 0.2); this.row = 0; if (!L.told || L.t - L.told > 6) { L.told = L.t; this.hud.showToast('Пассажиры держатся за поручни', 2.4); } }
    const b = L.bay, d = Math.hypot(me.x - b.x, me.z - b.z), slow = Math.abs(C.speed) < 1.1;

    if (!L.doors) {
      L.t += dt; const late = L.t > L.T;
      this._show(`${t('Остановка')} · ${Math.round(d)} ${t('м')} · ${t('в салоне')} ${this.in}`, 1 - L.t / L.T);
      if (d < NEAR && slow) {
        // the doors: out first, then in
        const out = Math.min(this.in, Math.round(this.in * (0.2 + Math.random() * 0.35))), room = SEATS - this.in + out;
        const come = Math.min(room, Math.max(1, Math.round((3 + Math.random() * 8) * this.calm * (late ? 0.5 : 1 + Math.min(4, this.row) * 0.15))));
        Object.assign(L, { doors: 1, dt: 0, out, come, late, hold: 2.2 + Math.min(2.4, (out + come) * 0.16) });
        const seen = this._board(L); this._alight(L, Math.min(3, out)); L.come = Math.max(come, seen);
        this.audio.play3d('car_door_open', me.x, me.z, -3); this.ring.hide();
      }
      return;
    }
    // ---- at the stop, the doors open
    L.dt += dt; this._show(`${t('Посадка')} · ${t('вышло')} ${L.out} · ${t('вошло')} ${Math.min(L.come, Math.round(L.come * L.dt / L.hold))}`, L.dt / L.hold);
    for (const w of L.walk) {
      if (w.done) continue; const p = w.p, l = Math.max(0.4, Math.hypot(L.door.x - w.fx, L.door.z - w.fz));
      if (p.rag || p.mode === 'down') { w.done = true; continue; }
      w.k = Math.min(1, w.k + dt * 2.1 / l); p.x = p.bx = w.fx + (L.door.x - w.fx) * w.k; p.z = p.bz = w.fz + (L.door.z - w.fz) * w.k; p.y = this.physics.surface(p.x, p.z, p.y + 0.2);
      p.yaw = Math.atan2(L.door.x - w.fx, L.door.z - w.fz); p.stride = w.k < 1; p.v = 2.1; p.phase = (p.phase + dt * 1.2) % 1;
      if (w.k >= 1) { w.done = true; this._free(p); }
    }
    if (!slow || d > NEAR + 6) {      // pulled away with the doors open: those on the step stay on the pavement
      for (const w of L.walk) if (!w.done) { w.done = true; const p = w.p; p.stride = false; p.fixed = false; p.idleT = 0; }
      if (L.dt < L.hold * 0.5) { this.hud.showToast('Двери! Люди не успели войти', 3); L.come = Math.round(L.come * L.dt / L.hold); this.calm = Math.max(0.25, this.calm - 0.15); }
      L.dt = L.hold;
    }
    if (L.dt >= L.hold) {
      for (const w of L.walk) if (!w.done) { w.done = true; this._free(w.p); }
      this.in += L.come - L.out; const smooth = this.calm > 0.95, pay = L.come * FARE, tip = !L.late && smooth ? 40 + Math.min(4, this.row) * 10 : 0;
      this.delivery.spend(-(pay + tip)); this.stats.stops++; this.stats.people += L.come; this.stats.som += pay + tip; this.row = L.late ? 0 : this.row + 1; this.calm = Math.min(1, this.calm + 0.3);
      this.audio.play('coins', -3); this.audio.play3d('car_door_close', me.x, me.z, -3);
      this.hud.showToast(`+${pay + tip} ${t('сом')} · ${t('вошло')} ${L.come}${tip ? ` · ${t('по расписанию и без тряски')}` : L.late ? ` · ${t('опоздал')}` : ''}`, 4);
      this.chaos.score(L.late ? 'Остановка' : this.row > 2 ? 'Точно по расписанию' : 'Остановка вовремя', L.late ? 80 : 160);
      this._next();
    }
  }
}
