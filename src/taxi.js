import { Ring } from './workshop.js';
import { t } from './i18n.js';

// A taxi in any car, one's own or not: somebody waves at the kerb, gets in, talks, pays by the distance and by how much he was shaken.
const HOLD = 9;

export class Taxi {
  constructor(o) {
    Object.assign(this, o);                              // scene physics nav roads crowd player car guide free delivery dialogue hud audio chaos wild police race story
    this.on = false; this.ride = null; this.stats = { rides: 0 }; this.row = 0; this.ring = new Ring(this.scene, 0x35e06a, 3); this.btn = document.getElementById('btn-taxi');
    this.box = document.getElementById('job-box'); this.bar = document.getElementById('job-bar'); this.txt = document.getElementById('job-text');
    this.btn?.addEventListener('click', () => { this.hud.togglePhone(); this.toggle(); });
  }

  toggle() {
    if (this.on) { this.stop(); this.hud.showToast('Смена в такси закончена', 2.5); return; }
    if (this.race()?.on || !this.story.freeDrive) { this.hud.showToast('Сначала закончи заказ', 2.5); return; }
    if (!this.player.driving) { this.hud.showToast('Сначала сядь в машину. В любую', 3); return; }
    if (this.wild.job) this.wild.stop();
    this.on = true; this.row = 0; this.wait = 1.5; this.free.hold = true; this.guide.goal = null; if (this.btn) this.btn.textContent = t('Закончить смену'); this.hud.showToast('Ты в такси. Ищем клиента', 2.5);
  }

  stop() {
    const r = this.ride; if (r?.p && !r.in) this._free(r.p); this.ride = null; this.on = false; this.box.classList.add('hidden'); this.ring.hide(); if (!this.race()?.on) { this.guide.goal = null; this.free.hold = false; this.free.next = 4; }     // the race has its own guide
    if (this.btn) this.btn.textContent = t('Таксовать');
  }

  _free(p) { p.stride = false; p.fixed = false; p.idleT = 0; p.pose = null; const me = this.player.getFocusPosition(); if (!p.rag) this.crowd._spawn(p, me.x, me.z, false); }
  _goal(label, x, z, y = 0) { const gy = this.physics.groundHeight(x, z, y); this.guide.goal = { label, pos: [x, gy, z] }; this.ring.at(x, gy, z); }
  _show(text, k) { this.txt.textContent = text; this.bar.parentNode.classList.toggle('hidden', k === null); if (k !== null) this.bar.style.width = `${Math.round(Math.max(0, Math.min(1, k)) * 100)}%`; this.box.classList.remove('hidden'); }

  // the edge of the pavement to the right of a node of the road
  _kerb(n) {
    const rx = -Math.cos(n.yaw), rz = Math.sin(n.yaw), g = this.physics.groundHeight(n.x, n.z, n.y);
    for (let d = 1.6; d < 12; d += 0.4) { const x = n.x + rx * d, z = n.z + rz * d; if (this.physics.surface(x, z, g + 0.3) > g + 0.07) return { x: x + rx * 0.5, z: z + rz * 0.5, cx: n.x + rx * Math.max(0, d - 2.4), cz: n.z + rz * Math.max(0, d - 2.4), yaw: Math.atan2(-rx, -rz) }; }
    return null;
  }

  // somebody nobody sees now comes to stand here
  _body(x, z, yaw) {
    const C = this.crowd, p = C.peds?.filter((q) => !q.vis && !q.rag && !q.bench && !q.road && q.mode !== 'down' && q.d > 45).sort((m, n) => n.d - m.d)[0]; if (!p) return null;
    if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
    C.riders?.drop(p); if (C.realModels?.length && !p.m.def.rb) C._setModel(p, C._pickReal(p));
    Object.assign(p, { follow: null, gear: null, e: null, mode: 'stand', fixed: true, idleT: 1e9, pose: 'phone', sepX: 0, sepZ: 0, dodgeX: 0, dodgeZ: 0, x, bx: x, z, bz: z, yaw, d: 60, y: this.physics.surface(x, z, 0.3) }); return p;
  }

  _call() {
    const me = this.player.getFocusPosition(), n = this.roads.spot(me.x, me.z, this.player.getFocusYaw() + (Math.random() - 0.5) * 1.2, 90 + Math.random() * 80), k = n && this._kerb(n), p = k && !this.physics.resolveCircle(k.x, k.z, 0.35, 0.2).hit && this._body(k.x, k.z, k.yaw);
    if (!p) { this.wait = 1; return; }
    this.ride = { p, k, t: 0, left: 75 }; this._goal('Клиент', k.cx, k.cz); this.hud.banner?.('Заказ', t('Клиент ждёт у дороги'), '', 2.2); this.audio.play('ui_order', -5);
  }

  _go() {
    const r = this.ride, me = this.player.getFocusPosition(), L = this.free.sights.map((s) => ({ s, d: Math.hypot(s.node.x - me.x, s.node.z - me.z) })).filter((q) => q.d > 420 && q.d < 2600).sort(() => Math.random() - 0.5)[0]; let to;
    if (L) to = { label: L.s.label, x: L.s.node.x, z: L.s.node.z, d: L.d }; else { const n = this.roads.spot(me.x, me.z, Math.random() * 6.28, 700); to = { label: 'Домой', x: n.x, z: n.z, d: Math.hypot(n.x - me.x, n.z - me.z) }; }
    const n = this.nav.closestDriveNode(to.x, to.z), k = this._kerb(n); if (k) { to.x = k.cx; to.z = k.cz; to.k = k; }
    Object.assign(r, { in: true, to, t: 0, T: 18 + to.d / 8.5, fare: Math.round((90 + to.d * 0.16) / 10) * 10, calm: 1, dents: this.car.dents.sum }); this._goal(to.label, to.x, to.z);
    this.hud.showToast(`${t('Клиент')}: «${t(to.label)}»`, 3.5); this.dialogue.bark('taxi_talk', true); r.say = 14;
  }

  update(dt) {
    this.ring.update(dt); if (!this.on) return;
    const P = this.player, C = this.car, r = this.ride, me = P.getFocusPosition();
    if (this.race()?.on || !this.story.freeDrive || this.wild.job) { this.stop(); return; }
    if (!r) { if ((this.wait -= dt) <= 0) { if (P.driving) this._call(); else this.wait = 1; } return; }
    r.t += dt; const slow = P.driving && Math.abs(C.speed) < 1.2;
    if (!r.in) {
      const p = r.p, d = Math.hypot(me.x - r.k.cx, me.z - r.k.cz); r.left -= dt;
      if (p.rag || p.mode === 'down') { this.hud.showToast('Клиент передумал. Лёжа', 3); this.ride = null; this.guide.goal = null; this.ring.hide(); this.wait = 5; this.row = 0; this.box.classList.add('hidden'); return; }
      if (r.walk === undefined) {
        if (r.left < 0 || d > 420) { this._free(p); this.hud.showToast('Клиент уехал на маршрутке', 3); this.ride = null; this.guide.goal = null; this.ring.hide(); this.wait = 3; this.box.classList.add('hidden'); return; }
        this._show(`${t('Клиент ждёт')} · ${Math.round(d)} ${t('м')}`, r.left / 75); p.yaw = d < 40 ? Math.atan2(me.x - p.x, me.z - p.z) : p.yaw; if (d < 30) p.pose = null;
        if (Math.hypot(me.x - p.x, me.z - p.z) < HOLD && slow) { r.walk = 0; r.from = { x: p.x, z: p.z }; p.pose = null; }
        return;
      }
      // to the back door on his side
      const s = Math.sin(C.yaw), c = Math.cos(C.yaw), side = (p.x - me.x) * c - (p.z - me.z) * s > 0 ? 1 : -1, w = C.size.wid / 2 + 0.35, tx = me.x + c * w * side - s * 0.75, tz = me.z - s * w * side - c * 0.75, l = Math.hypot(tx - r.from.x, tz - r.from.z);
      if (!P.driving || Math.abs(C.speed) > 2.5) { p.stride = false; r.walk = undefined; p.bx = p.x; p.bz = p.z; return; }
      r.walk += dt * 1.9; const k = Math.min(1, r.walk / Math.max(0.3, l)); p.x = p.bx = r.from.x + (tx - r.from.x) * k; p.z = p.bz = r.from.z + (tz - r.from.z) * k; p.y = this.physics.surface(p.x, p.z, p.y + 0.2); p.yaw = Math.atan2(tx - r.from.x, tz - r.from.z); p.stride = k < 1; p.v = 1.9; p.phase = (p.phase + dt * 1.15) % 1;
      if (k >= 1) { this.audio.play3d('car_door_close', me.x, me.z, -4); this._free(p); this._go(); }
      return;
    }
    const d = Math.hypot(me.x - r.to.x, me.z - r.to.z);
    if (!P.driving) { r.out = (r.out || 0) + dt; this._show(t('Клиент ждёт в машине'), 1 - r.out / 25); if (r.out > 25 || C.dead) { this.hud.showToast('Клиент ушёл пешком. Без оплаты', 3); this.ride = null; this.guide.goal = null; this.ring.hide(); this.wait = 4; this.row = 0; this.box.classList.add('hidden'); } return; } r.out = 0;
    if (C.dents.sum > r.dents + 0.05) { r.calm = Math.max(0.2, r.calm - 0.16); r.dents = C.dents.sum; this.dialogue.bark('taxi_hit', true); r.say = 9; }
    if ((r.say -= dt) <= 0) { r.say = 15 + Math.random() * 9; if (!this.dialogue.busy()) this.dialogue.bark(Math.abs(C.speed) > 27 ? 'taxi_fast' : 'taxi_talk'); }
    const late = Math.max(0, r.t - r.T), pay = Math.max(40, Math.round(r.fare * r.calm * Math.max(0.5, 1 - late / 120) * (1 + Math.min(5, this.row) * 0.1) / 10) * 10);
    this._show(`${t(r.to.label)} · ${pay} ${t('сом')}`, 1 - r.t / r.T);
    if (d < 11 && slow) {
      this.delivery.spend(-pay); this.audio.play('coins', -3); this.audio.play3d('car_door_open', me.x, me.z, -4); this.stats.rides++; this.row++; const tip = late <= 0 && r.calm > 0.95; if (tip) this.delivery.spend(-50);
      this.hud.showToast(`+${pay + (tip ? 50 : 0)} ${t('сом')}${tip ? ` · ${t('чаевые за аккуратность')}` : ''}`, 4); this.chaos.score(this.row > 1 ? 'Таксист от бога' : 'Довёз человека', 200);
      const s = Math.sin(C.yaw), c = Math.cos(C.yaw), w = C.size.wid / 2 + 0.6, side = r.to.k && (r.to.k.x - me.x) * c - (r.to.k.z - me.z) * s > 0 ? 1 : -1, p = this._body(me.x + c * w * side - s * 0.7, me.z - s * w * side - c * 0.7, C.yaw + side * Math.PI / 2);
      if (p) { p.pose = null; p.fixed = false; p.sore = 1.2; }      // on his way in a second
      this.ride = null; this.guide.goal = null; this.ring.hide(); this.wait = 3.5; this.box.classList.add('hidden'); this.dialogue.bark('taxi_bye', true);
    }
  }
}
