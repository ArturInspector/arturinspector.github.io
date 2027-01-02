import * as THREE from 'three';
import { box, rod } from './dressing.js';
import { join } from './busy.js';
import { vertexMat } from './dressing.js';
import { bend } from './limbs.js';
import { Ring } from './workshop.js';
import { t } from './i18n.js';

// The street lives without him: a thief snatches a bag and runs, two men settle something with their fists. He may step in or walk by.
const wait = () => 65 + Math.random() * 70;

export class StreetEvents {
  constructor(o) {
    Object.assign(this, o);                              // scene crowd fists blast taxi chaos player physics hud delivery dialogue audio police quiet()
    this.ev = null; this.next = 35; this.stats = { thefts: 0, caught: 0, returned: 0, kept: 0, brawls: 0 }; this.ring = new Ring(this.scene, 0xffd23a, 0.9); this.t = 0;
    const strap = []; for (let i = 0; i < 10; i++) { const p = (k) => [Math.cos(k * Math.PI / 10) * 0.12, 0.10 + Math.sin(k * Math.PI / 10) * 0.17, 0]; strap.push(rod(p(i), p(i + 1), 0.009, 0x5a1c14, 0.5, 0, 6)); }
    this.bag = new THREE.Mesh(join([box(0.32, 0.22, 0.12, 0, 0, 0, 0x8c2a1c, 0.42), box(0.325, 0.09, 0.126, 0, 0.07, 0, 0x74210f, 0.38), box(0.05, 0.03, 0.008, 0, 0.035, 0.066, 0xd8b04a, 0.25, 0.9), ...strap]), vertexMat()); this.bag.castShadow = true; this.bag.visible = false; this.bag.name = 'Handbag'; this.scene.add(this.bag);
  }

  _walkers(r0, r1, f = () => true) { const me = this.player.getFocusPosition(); return this.crowd.peds.filter((p) => { if (p.mode !== 'walk' || p.gear || p.follow || !p.e || p.e.road || p.e.low || p.role || p.fight || p.panic > 0 || !p.m.def.rb) return false; const d = Math.hypot(p.x - me.x, p.z - me.z); return (p.vis || d < 24) && d > r0 && d < r1 && f(p); }); }

  // ------------------------------------------------------------------ two of them
  brawl() {
    const L = this._walkers(7, 40, (p) => p.m.def.sex !== 'f'); let best = null, bd = 20; for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) { const d = Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z); if (d < bd) { bd = d; best = [L[i], L[j]]; } } if (!best) return false;
    const [a, b] = best; this.fists.angry(a, b); this.fists.angry(b, a); this.stats.brawls++; if (this.player.driving === false || bd < 10) this.dialogue.bark('say_brawl', false); this.ev = { kind: 'brawl', a, b, t: 0 }; return true;
  }

  // ------------------------------------------------------------------ the bag
  theft() {
    const me = this.player.getFocusPosition(), V = this._walkers(8, 30).sort((a, b) => (b.m.def.sex === 'f') - (a.m.def.sex === 'f') || Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)); let v = null, th = null, bd = 16;
    for (const a of V.slice(0, 6)) { for (const b of this._walkers(4, 45, (p) => p !== a && p.m.def.sex !== 'f')) { const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < bd) { bd = d; v = a; th = b; } } if (v && v.m.def.sex === 'f') break; }
    if (!v) return false; const ev = this.ev = { kind: 'theft', stage: 'sneak', v, th, t: 0 }; for (const p of [v, th]) p.role = ev; Object.assign(th, { mode: 'own', pose: 'run', stride: true, fixed: false }); th.top.setHex(0x17181b); th.bot.setHex(0x22262e); if (th.near) { th.near.u.uTop.value.copy(th.top); th.near.u.uBot.value.copy(th.bot); } this.stats.thefts++; return true;
  }

  _hold(p) { const s = p.near, H = s && (s.rag && s.rag !== 'no' ? s.rag.rHand : null), B = this.bag; if (H) { H.getWorldPosition(B.position); B.position.y -= 0.16; } else B.position.set(p.x - Math.cos(p.yaw) * 0.3, p.y + 0.85, p.z + Math.sin(p.yaw) * 0.3); B.rotation.set(0, p.yaw + 1.3, 0.12 * Math.sin(this.t * 14)); }
  _end(ms = null) { const e = this.ev; this.ev = null; this.next = wait(); this.bag.visible = false; this.ring.hide(); if (!this.taxi.on) this.taxi.box.classList.add('hidden'); if (ms) this.hud.showToast(ms, 3.5); if (e.v?.role === e) { const v = e.v; v.role = null; v.over = null; if (!v.rag && v.mode === 'own') Object.assign(v, { mode: 'stand', bx: v.x, bz: v.z, e: null, idleT: 1e9, sore: 1.5 }); } if (e.th?.role === e) { e.th.role = null; e.th.bold = e.th.thief = false; } }

  _theft(e, dt) {
    const P = this.player, me = P.getFocusPosition(), { v, th } = e, far = (p) => Math.hypot(p.x - me.x, p.z - me.z), show = (s, k) => { if (!this.taxi.on) this.taxi._show(s, k); }; e.t += dt;
    if (e.stage === 'sneak') {
      if (v.role !== e || th.role !== e || v.rag || th.rag || e.t > 9) { if (th.role === e && !th.rag) Object.assign(th, { mode: 'stand', pose: null, stride: false, bx: th.x, bz: th.z, e: null, idleT: 1e9, sore: 1 }); this._end(); this.next = 15; return; }
      const dx = v.x - th.x, dz = v.z - th.z, d = Math.hypot(dx, dz) || 1, w = this.physics.resolveCircle(th.x + dx / d * 3.8 * dt, th.z + dz / d * 3.8 * dt, 0.3, th.y); th.x = w.x; th.z = w.z; th.y += (this.physics.surface(th.x, th.z, th.y + 0.2) - th.y) * Math.min(1, dt * 14); th.yaw = Math.atan2(dx, dz); th.phase = (th.phase + dt * 3.8 / 2.4) % 1;
      if (d > 0.75) return;
      // off with it, along her own way and away from him
      const ed = v.e; Object.assign(th, { mode: 'walk', e: ed, t: v.t, lane: v.lane, r: v.r, waitT: 0, pauseT: 0, speed: 4.35, pose: 'run', bold: true, thief: true, panic: 0 }); th.fwd = (ed.b.x - ed.a.x) * (th.x - me.x) + (ed.b.z - ed.a.z) * (th.z - me.z) > 0; th.sepX = th.sepZ = th.dodgeX = th.dodgeZ = 0;
      Object.assign(v, { mode: 'own', yaw: Math.atan2(th.x - v.x, th.z - v.z), stride: false, hop: null }); v.over = (s, p) => bend(s, p, (L) => L.wave(this.t)); this.chaos.sfx.yell(v.x, v.z, v.m.def.sex === 'f'); this.bag.visible = true; e.stage = 'run'; e.t = 0;
      this.hud.banner?.(t('Держи вора!'), t('Он вырвал сумку'), '', 2.8); this.dialogue.bark('say_robbed', true); return;
    }
    if (v.role === e && v.mode === 'own') { v.phase = (v.phase + dt * 0.3) % 1; const w = e.stage === 'run' ? th : me; v.yaw = Math.atan2(w.x - v.x, w.z - v.z); }
    if (e.stage === 'run') {
      if (th.rag) { e.stage = 'drop'; e.t = 0; e.x = th.x; e.z = th.z; e.y = th.y; this.police.heat = Math.max(0, this.police.heat - 0.5); return; }
      if (th.role !== e || far(th) > 150 || e.t > 75) { this._end('Вор ушёл дворами'); return; }
      this._hold(th); this.hud.blips.push({ x: th.x, z: th.z, c: '#ff5a4b', big: 1 }); show(`${t('Догони вора')} · ${Math.round(far(th))} ${t('м')}`, 1 - e.t / 75);
      const d = far(th); if (d < 1.15 && !P.driving && !P.biking && !P.fallen) this.fists._land(th, (th.x - me.x) / (d || 1), (th.z - me.z) / (d || 1), true);      // runs into his back
      return;
    }
    if (e.stage === 'drop') {
      const B = this.bag, g = this.physics.surface(e.x, e.z, e.y + 0.3); B.position.y += (g + 0.14 - B.position.y) * Math.min(1, dt * 8); if (e.t > 0.3 && !this.ring.o.visible) { B.position.x = e.x; B.position.z = e.z; B.rotation.set(0, 0.6, 0); this.ring.at(e.x, g, e.z); } this.hud.blips.push({ x: e.x, z: e.z, c: '#ffd23a', icon: '👜' });
      show(t('Подбери сумку'), null); if (e.t > 0.5 && Math.hypot(me.x - e.x, me.z - e.z) < (P.driving ? 3 : 1.7)) { this.stats.caught++; e.stage = 'back'; e.t = 0; B.visible = false; this.ring.hide(); this.audio.play('ui_order', -5); if (v.role === e) this.hud.showToast('Верни сумку. Или не возвращай', 4); } else if (e.t > 60 || Math.hypot(me.x - e.x, me.z - e.z) > 190) this._end('Сумку унесла собака'); return;
    }
    // back: to the owner, or into his own pocket
    const lost = v.role !== e || v.rag; if (lost || far(v) > 210 || e.t > 100) { const n = 200 + Math.floor(Math.random() * 9) * 30; this.delivery.spend(-n); this.stats.kept++; this.chaos.emit('crime', 0.7, { x: me.x, y: 1, z: me.z }, 'theft'); this.dialogue.bark('say_kept', true); this._end(t(`Сумка осталась у тебя. Внутри ${n} сом`)); return; }
    this.hud.blips.push({ x: v.x, z: v.z, c: '#35e06a', big: 1 }); show(`${t('Верни сумку')} · ${Math.round(far(v))} ${t('м')}`, 1 - e.t / 100); this.ring.at(v.x, v.y, v.z);
    if (far(v) < (P.driving || P.biking ? 4 : 2.3)) { const n = 300 + Math.floor(Math.random() * 5) * 50; this.delivery.spend(-n); this.stats.returned++; this.audio.play('coins', -3); this.chaos.score('Народный герой', 300, { x: v.x, y: 2, z: v.z }); this.police.heat = Math.max(0, this.police.heat - 1); this.dialogue.bark('say_thanks', true); this._end(`+${n} ${t('сом')}`); }
  }

  update(dt) {
    this.t += dt; this.ring.update(dt); const e = this.ev;
    if (e) { if (this.off?.()) { if (e.th?.role === e && !e.th.rag) e.th.pose = null; this._end(); return; } if (e.kind === 'theft') this._theft(e, dt); else if ((e.t += dt) > 45 || (!e.a.fight && !e.b.fight)) { this.ev = null; this.next = wait(); } return; }
    if ((this.next -= dt) > 0) return; if (!this.quiet()) { this.next = 6; return; }
    if (!(Math.random() < 0.5 ? this.theft() || this.brawl() : this.brawl() || this.theft())) this.next = 5;
  }
}
