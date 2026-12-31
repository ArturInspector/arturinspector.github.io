import * as THREE from 'three';
import { clamp, lerpAngle } from './config.js';
import { t } from './i18n.js';
import { MOBILE } from './touch.js';
import { RaceNet, newCode, okCode } from './raceNet.js';
import { SoloNet } from './raceSolo.js';

// Live races: a room by a link, up to six drivers. Everybody drives in his own city with the traffic taken away; the others are
// shown 150 ms late, between two known positions. Nobody touches anybody: with a delay that only looks like an unfair push.
// The ring: TsUM - Chuy past Ala-Too - down - Moskovskaya side back - TsUM, 2.8 km.
const RING = [[893, 84], [659, 72], [480, 62], [274, 52], [-74, 40], [-275, 34], [-330, 31], [-346, 34], [-354, 44], [-357, 93], [-360, 152], [-356, 166], [-344, 173], [-288, 175], [0, 188], [200, 193],
  [300, 199], [411, 203], [500, 208], [632, 218], [649, 216], [655, 206], [657, 168], [660, 104], [663, 91], [674, 84], [760, 88], [893, 95]];
const SERVER = /(^|\.)carpal\.kg$/.test(location.hostname) ? 'https://race.carpal.kg/' : '';
const GATES = 9, LATE = 150, SEND_MS = 100, OFF_ROAD = 40;
const PAINT = [0xc81e1a, 0x1b59d0, 0xf0b400, 0xf2f2ee, 0x1d9a50, 0x17181b], CSS = ['#ff5a4d', '#5b93ff', '#ffcf2e', '#ffffff', '#4fd884', '#9aa0a8'];
const KEY = 'bishkek_nick_v1', v = new THREE.Vector3();
export const lapTime = (ms) => { const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60); return `${m}:${(Math.floor((s - m * 60) * 10) / 10).toFixed(1).padStart(4, '0')}`; };

export class Race {
  constructor({ scene, camera, physics, roads, life, player, car, guide, free, story, police, wild, chaos, ask, hud, audio, keys, stopWork, freeMouse }) {
    Object.assign(this, { scene, camera, physics, roads, life, player, car, guide, free, story, police, wild, chaos, ask, hud, audio, keys, stopWork, freeMouse });
    this.on = false; this.panel = false; this.room = null; this.rivals = new Map(); this.prog = 0; this.gate = 0; this.sent = 0; this.none = new Set(); this.brake = new Set(['KeyS']);
    this._line();
    this.live = new RaceNet((m) => this._heard(m)); this.bots = new SoloNet((m) => this._heard(m), this); this.net = this.live; this._dom();
    try { this.name = localStorage.getItem(KEY) || ''; } catch { this.name = ''; }
  }

  // ------------------------------------------------------------------ the ring
  _line() {
    const P = this.path = [], S = this.at = []; let s = 0;
    for (let i = 1; i < RING.length; i++) {
      const [a, b] = [RING[i - 1], RING[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 8));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) { P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); S.push(s + l * k / n); }
      s += l;
    }
    this.len = s;
  }

  point(s) {
    const S = this.at; let i = 1; while (i < S.length - 1 && S[i] < s) i++;
    const a = this.path[i - 1], b = this.path[i], k = clamp((s - S[i - 1]) / (S[i] - S[i - 1]), 0, 1);
    return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), i };
  }

  // how far along the ring: only near the last known place, so a short cut through the square counts for nothing
  _progress() {
    const p = this.car.position; let best = OFF_ROAD, at = -1;
    for (let i = 1; i < this.path.length; i++) {
      if (this.at[i] < this.prog - 60 || this.at[i - 1] > this.prog + 70) continue;
      const a = this.path[i - 1], b = this.path[i], dx = b[0] - a[0], dz = b[1] - a[1], l = this.at[i] - this.at[i - 1], k = clamp(((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (l * l), 0, 1);
      const d = Math.hypot(p.x - a[0] - dx * k, p.z - a[1] - dz * k);
      if (d < best) { best = d; at = this.at[i - 1] + l * k; }
    }
    if (at >= 0) this.prog = at;
    return at >= 0;
  }

  _put(x, z, yaw) {
    if (!this.player.driving) { this.player.enterCar(); }
    this.car.teleport(x, z, yaw); this.player.camYaw = yaw + Math.PI; this.player._pivInit = false;
  }

  _grid(slot) { this._put(899 + Math.floor(slot / 3) * 8.5 + (slot % 3) * 1.6, 84.3 + (1 - slot % 3) * 3.9, -Math.PI / 2 - 0.05); this.prog = 0; this.gate = 0; this.lost = 0; }

  // T in a race: back on the ring where he left it
  putBack() { if (this.frozen) return; const q = this.point(this.prog); this._put(q.x, q.z, q.yaw); }

  // ------------------------------------------------------------------ in and out
  get solo() { return this.net === this.bots; }
  get me() { return this.room?.players.find((p) => p.id === this.net.id); }
  get running() { return this.room && (this.room.phase === 'count' || this.room.phase === 'race'); }
  get active() { return Boolean(this.on && this.running && this.me?.racing && !this.me.ms); }
  // before the start the car stands
  get frozen() { return Boolean(this.on && !this.done && (!this.active || this.net.now() < this.room.startAt)); }

  // nothing before the start; after the finish the car brakes by itself until a key is pressed
  hands() { return this.frozen ? this.none : this.done && !this.keys.size && this.car.speed > 1 ? this.brake : this.keys; }

  menu(code = '') {
    if (this.on) return;
    if (this.hud.phoneOpen) this.hud.togglePhone();
    this.code = okCode(code); this.ask.close(); this._panel(this.code ? 'friends' : 'menu'); this._friends();
  }

  _enter() {
    const name = this.$('input').value.replace(/\s+/g, ' ').trim().slice(0, 14);
    if (!name) { this.$('input').focus(); return; }
    this.net = this.live;
    this.name = name; try { localStorage.setItem(KEY, name); } catch { /* ignore */ }
    this.code ||= newCode();
    const u = new URL(location.href); u.searchParams.set('race', this.code); history.replaceState(null, '', u);
    this._panel('wait'); this.net.open(this.code, name);
  }

  _begin() {
    if (this.on) return;
    if (!this.story.freeDrive) this.stopWork();
    this.wild.stop(); this.police.clear(); this.ask.close();
    this.on = true; this.free.hold = true; this.guide.goal = null; this.life.closed = true; this.hud.noPhone = true; this.done = false;
    this.old = this._paint(null);
    if (this.car.dead || this.car.harm > 40) this.car.mend();
    // everybody races the same car: the rivals see a Camry too
    if (this.car.want !== 'camry70') { this.mine = this.car.want; this.mineK = this.car.color; this.car.take('camry70').then(() => { if (this.on && this.me) this._paint(new THREE.Color(PAINT[this.me.slot])); }).catch(() => {}); }
    document.body.classList.add('racing'); this._arch(true);
  }

  leave() {
    this.net.close(); this.room = null; this.done = false; this._panel('');
    const u = new URL(location.href); u.searchParams.delete('race'); history.replaceState(null, '', u);
    if (!this.on) return;
    this.on = false; this.free.hold = false; this.free.next = 4; this.guide.goal = null; this.life.closed = false; this.hud.noPhone = false; this.wild.offerT = 75;
    for (const id of [...this.rivals.keys()]) this._gone(id);
    if (this.mine) this.car.take(this.mine, this.mineK).catch(() => {}); else if (this.old) this._paint(this.old);
    this.mine = null;
    this._arch(false); for (const p of this.posts) p.visible = false;
    document.body.classList.remove('racing'); this.count.className = 'hidden';
  }

  _paint(c) {
    const im = this.car.hero?.body.children[0]; if (!im?.instanceColor) return null;
    const was = new THREE.Color(); im.getColorAt(0, was); if (c) { im.setColorAt(0, c); im.instanceColor.needsUpdate = true; } return was;
  }

  // ------------------------------------------------------------------ what the room says
  _heard(m) {
    if (m.t === 'p') { this._pos(m); return; }
    if (m.t === 'gate') { const p = this.room?.players.find((q) => q.id === m.id); if (p) p.gate = m.n; return; }
    if (m.t === 'again') { if (this.on) this.hud.showToast('Связь пропала, возвращаемся в комнату', 3); return; }
    if (m.t === 'full' || m.t === 'idle' || m.t === 'down') {
      const text = { full: 'В комнате уже шесть человек', idle: 'Комната закрылась: долго никого не было', down: 'Сервер гонок не отвечает. Город работает и без него' }[m.t];
      this.leave(); this.code = ''; this._panel('sorry', text); return;
    }
    if (m.t !== 'room' || !this.net.id) return;
    const was = this.room?.phase, first = !this.room || this.wasId !== this.net.id; this.room = m; this.wasId = this.net.id; this._begin();
    const me = this.me; if (!me) return;
    this._paint(new THREE.Color(PAINT[me.slot]));
    for (const id of [...this.rivals.keys()]) if (!m.players.some((p) => p.id === id)) this._gone(id);
    for (const p of m.players) if (p.id !== me.id) this._rival(p);
    if (first || (m.phase === 'count' && was !== 'count')) { this.done = false; this._grid(me.slot); this.shot = null; this.said = 9; }
    if (me.ms && !this.done) this._finish(me);
    if (m.phase === 'done') this.done = true;
    if (this.active) this._panel(''); else this._panel('room');
  }

  _finish(me) {
    this.done = true; this.guide.goal = null; this.wantShot = true;
    const place = this.order().findIndex((p) => p.id === me.id) + 1;
    this.hud.banner(lapTime(me.ms), `${place}-е место`, 'good', 5); this.audio.play('coins', -2);
  }

  order() {
    const now = (p) => (p.id === this.net.id ? this.prog : this.rivals.get(p.id)?.prog || 0);
    return (this.room?.players || []).filter((p) => p.racing).sort((a, b) => (a.ms || 1e12) - (b.ms || 1e12) || now(b) - now(a));
  }

  // ------------------------------------------------------------------ the others
  _rival(p) {
    let r = this.rivals.get(p.id);
    if (!r) {
      const tag = document.createElement('div'); tag.className = 'race-tag'; this.tags.append(tag);
      r = { ...this.roads.model(['camry70'], PAINT[p.slot], 0), buf: [], prog: 0, tag, x: 0, z: 0, yaw: 0 };
      r.g.visible = false; this.scene.add(r.g); this.rivals.set(p.id, r);
    }
    r.slot = p.slot; r.tag.textContent = p.name || t('Гонщик'); r.tag.style.setProperty('--c', CSS[p.slot]);
  }

  _gone(id) { const r = this.rivals.get(id); if (!r) return; this.scene.remove(r.g); r.g.traverse((o) => o.isInstancedMesh && o.dispose()); r.tag.remove(); this.rivals.delete(id); }

  // a: time, x, z, yaw, speed, metres along the ring, steer
  _pos({ id, a }) {
    const r = this.rivals.get(id), B = r?.buf; if (!r || Math.abs(a[0] - this.net.now()) > 4000 || Math.abs(a[1]) > 9000 || Math.abs(a[2]) > 9000) return;
    if (B.length && a[0] <= B[B.length - 1][0]) return;
    B.push(a); if (B.length > 24) B.shift(); r.prog = a[5];
  }

  _drive(r, now, dt) {
    const B = r.buf, at = now - LATE; if (!B.length) return;
    while (B.length > 2 && B[1][0] <= at) B.shift();
    const a = B[0], b = B[1]; let x = a[1], z = a[2], yaw = a[3], sp = a[4];
    if (b && Math.hypot(b[1] - a[1], b[2] - a[2]) < 40) { const k = clamp((at - a[0]) / (b[0] - a[0]), 0, 1); x += (b[1] - a[1]) * k; z += (b[2] - a[2]) * k; yaw = lerpAngle(yaw, b[3], k); sp += (b[4] - sp) * k; a.k = k; }
    const last = b || a, over = clamp((at - last[0]) / 1000, 0, 0.35);      // nothing newer: goes on straight for a moment
    if (over > 0) { x = last[1] + Math.sin(last[3]) * last[4] * over; z = last[2] + Math.cos(last[3]) * last[4] * over; yaw = last[3]; }
    const far = Math.hypot(x - r.x, z - r.z) > 25; r.x = x; r.z = z; r.yaw = yaw; r.v = sp;
    if (far) r.y = undefined;
    this.roads.pose(r, dt); r.g.visible = true;
  }

  _tag(r, up) {
    v.set(r.x, (r.y || 0) + 2.15, r.z); const d = v.distanceTo(this.camera.position); v.project(this.camera);
    const see = r.g.visible && v.z < 1 && d < 260 && Math.abs(v.x) < 1.05; r.tag.classList.toggle('hidden', !see);
    if (see) {
      const x = (v.x + 1) * innerWidth / 2; let y = (1 - v.y) * innerHeight / 2; for (const [a, b] of up) if (Math.abs(a - x) < 84 && Math.abs(b - y) < 24) y = b - 24;   // a pack far ahead: one name above the other
      up.push([x, y]); r.tag.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; r.tag.style.opacity = d > 160 ? 0.6 : 1; }
  }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    if (!this.on) return;
    if (this.solo) this.bots.tick(dt);
    if (!this.on) return;
    const now = this.net.now(), R = this.room, c = this.car;
    this.wild.offerT = Math.max(this.wild.offerT, 20); if (this.police.heat) this.police.clear();
    this.chaos.slowT = 0; this.chaos.slowCd = 1; this.wild.beam.visible = false;
    if (!this.player.driving && !this.player.fallen) this.player.enterCar();
    for (const r of this.rivals.values()) { this._drive(r, now, dt); if (r.g.visible) this.hud.blips.push({ x: r.x, z: r.z, c: CSS[r.slot] }); }
    // ten times a second on the move, once a second standing
    if (now - this.sent > (Math.abs(c.speed) > 0.3 || this.active ? SEND_MS : 1000) || now < this.sent) {
      this.sent = now; const f = (n) => Math.round(n * 100) / 100, q = c.position;
      this.net.send({ t: 'p', a: [Math.round(now), f(q.x), f(q.z), Math.round(c.yaw * 1e3) / 1e3, f(c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw)), Math.round(this.prog), f(c.steer)] });
    }
    const left = this.active ? R.startAt - now : 0;
    this._count(left);
    if (this.active && left <= 0) {
      const near = this._progress(), G = this.len / GATES;
      this.lost = near ? 0 : this.lost + dt; if (this.lost > 1.5) { this.lost = -6; this.hud.showToast(MOBILE ? 'Ты съехал с трассы. Пауза → «Застрял, на дорогу»' : 'Ты съехал с трассы. T — вернуться', 4); }
      if (this.gate < GATES && this.prog >= Math.min(G * (this.gate + 1), this.len - 3)) { this.gate++; this.net.send({ t: 'gate', n: this.gate, ms: Math.round(now - R.startAt) }); if (this.gate < GATES) this.audio.play('ui_tab', -8, 1.5); }
    }
    this._posts(); this._board(now, left);
    this.guide.goal = this.active ? { label: 'Финиш', pos: [893, 0, 95], path: this.path, seg: Math.max(0, this.point(this.prog).i - 1) } : null;
  }

  // right after the picture is drawn: the tags, and the photo for the card
  after(canvas) {
    if (!this.on) return;
    const up = []; for (const r of [...this.rivals.values()].sort((a, b) => b.prog - a.prog)) this._tag(r, up);
    if (this.wantShot) { this.wantShot = false; const s = document.createElement('canvas'), k = Math.min(1, 1600 / canvas.width); s.width = canvas.width * k; s.height = canvas.height * k; s.getContext('2d').drawImage(canvas, 0, 0, s.width, s.height); this.shot = s; }
  }

  _count(left) {
    const n = Math.ceil(left / 1000), go = this.active && left <= 0 && left > -1100;
    if ((this.active && n > 0 && n <= 3) || go) {
      const k = go ? 0 : n; if (this.said === k) return;
      this.said = k; this.count.textContent = k || t('Погнали!'); this.count.className = ''; void this.count.offsetWidth; this.count.className = k ? 'go' : 'go start';
      this.audio.play('ui_tab', 0, k ? 0.8 : 1.6);
    } else if (this.count.className !== 'hidden') this.count.className = 'hidden';
  }

  _posts() {
    if (!this.posts) return;
    const show = this.active && this.gate < GATES - 1;
    if (show) { const q = this.point(this.len / GATES * (this.gate + 1)), y = this.physics.groundHeight(q.x, q.z); this.posts.forEach((p, i) => { const s = (i ? 1 : -1) * 8; p.position.set(q.x + Math.cos(q.yaw) * s, y, q.z - Math.sin(q.yaw) * s); }); }
    for (const p of this.posts) p.visible = show;
  }

  // one arch over both sides of Chuy: the start under one half, the finish under the other
  _arch(on) {
    if (!this.arch) {
      const g = this.arch = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.5, metalness: 0.6 }), z0 = 72.5, z1 = 106.5, H = 6.6;
      const box = (x, y, z, sx, sy, sz, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); };
      for (const z of [z0, z1]) box(893, H / 2, z, 0.5, H, 0.5, steel);
      const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 128; const c = cv.getContext('2d');
      c.fillStyle = '#c8201c'; c.fillRect(0, 0, 2048, 128); c.fillStyle = '#fff';
      for (let i = 0; i < 64; i++) for (const y of [0, 1, 6, 7]) if ((i + y) % 2) c.fillRect(i * 32, y * 16, 32, 16);
      c.font = '800 74px Street, Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(t('Старт').toUpperCase(), 512, 67); c.fillText(t('Финиш').toUpperCase(), 1536, 67); const cv2 = document.createElement('canvas'); cv2.width = 2048; cv2.height = 128;
      const c2 = cv2.getContext('2d'); c2.drawImage(cv, 0, 0, 1024, 128, 1024, 0, 1024, 128); c2.drawImage(cv, 1024, 0, 1024, 128, 0, 0, 1024, 128);
      // seen from the grid (east) the start is on the right, from the west the finish is
      const face = (k, s) => { const tx = new THREE.CanvasTexture(k); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, 2.1), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7 })); m.position.set(893 + s * 0.27, H, (z0 + z1) / 2); m.rotation.y = s * Math.PI / 2; g.add(m); };
      face(cv2, 1); face(cv, -1); box(893, H, (z0 + z1) / 2, 0.5, 2.1, z1 - z0, steel); this.scene.add(g);
      const beam = new THREE.CylinderGeometry(0.35, 0.35, 9, 16, 1, true).translate(0, 4.5, 0), bm = new THREE.MeshBasicMaterial({ color: 0xffd126, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
      this.posts = [0, 1].map(() => { const m = new THREE.Mesh(beam, bm); this.scene.add(m); return m; });
    }
    this.arch.visible = on; this.arch.position.y = this.physics.groundHeight(893, 84);
  }

  // ------------------------------------------------------------------ the screen
  _dom() {
    const mk = (id, cls = '') => { const d = document.createElement('div'); d.id = id; d.className = cls; return d; };
    this.tags = mk('race-tags'); this.board = mk('race-board'); this.count = mk('race-count', 'hidden'); this.el = mk('race-panel', 'hidden');
    this.board.innerHTML = '<div class="rb-top"><b></b><span></span></div><ol></ol>'; document.getElementById('hud').append(this.tags, this.board, this.count); document.body.append(this.el);
    this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', t('Гонка с друзьями'));
    this.$ = (s) => this.el.querySelector(s);
    // the keys typed into the name must not drive, pause or honk
    window.addEventListener('keydown', (e) => {
      if (!this.panel) return;
      if (e.target === this.$('input')) { e.stopImmediatePropagation(); if (e.code === 'Enter') this._enter(); else if (e.code === 'Escape') this.leave(); return; }
      if (this.el.contains(e.target) && (e.code === 'Space' || e.code === 'Enter')) { e.stopImmediatePropagation(); return; }
      if (e.code === 'Escape' && !this.on) { e.stopImmediatePropagation(); this.leave(); } else if (e.code === 'Tab') e.stopImmediatePropagation();
    }, true);
    // a lock asked for before the panel opened may come after it: then no click would reach the buttons
    document.addEventListener('pointerlockchange', () => { if (this.panel) this.freeMouse(); });
    this.el.addEventListener('click', (e) => { const a = e.target.closest('button')?.dataset.a; if (a) this[`_do_${a}`](); });
  }

  _do_enter() { this._enter(); }
  _do_leave() { this.leave(); }
  _do_again() { this._panel('menu'); }
  _do_solo() { this.net.close(); this.code = ''; this.net = this.bots; this.bots.open(this.name || t('Ты')); }
  _do_friends() { if (this.on) this.leave(); this._panel('friends'); }

  // the room server may be away: then the start is not offered, bots always are
  async _friends() {
    if (this.server === undefined) {
      this.server = !SERVER; if (SERVER) try { await fetch(SERVER, { mode: 'no-cors', signal: AbortSignal.timeout(5000) }); this.server = true; } catch { this.server = undefined; }
    }
    this.el.classList.toggle('no-friends', !this.server);
  }
  _do_go() { this.net.send({ t: 'go' }); }
  get link() { const u = new URL(location.origin + location.pathname); u.searchParams.set(this.solo ? 'play' : 'race', this.solo ? 'race' : this.net.code); return u.href; }
  async _do_invite() {
    const text = t('Гоняем по Бишкеку. Заходи в мою комнату');
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text, url: this.link }); } catch { /* closed the sheet */ } return; }
    let ok = false; try { await navigator.clipboard.writeText(this.link); ok = true; } catch { this.$('.rp-link')?.select?.(); }
    const b = this.$('[data-a=invite]'); if (b) { b.textContent = t(ok ? 'Ссылка скопирована' : 'Скопируй ссылку сверху'); setTimeout(() => { if (b.isConnected) b.textContent = t('Позвать друга'); }, 2200); }
  }

  _panel(kind, text = '') {
    this.panel = Boolean(kind); this.el.classList.toggle('hidden', !kind); if (!kind) { this.kind = ''; return; }
    if (this.kind !== kind) { this.keys.clear(); this.freeMouse(); }
    const E = this.el, H = (tag, cls, s) => { const n = document.createElement(tag); if (cls) n.className = cls; if (s !== undefined) n.textContent = s; return n; };
    const B = (a, s, main) => { const b = H('button', main ? 'main' : '', t(s)); b.dataset.a = a; return b; };
    const row = H('div', 'rp-row'), fresh = this.kind !== kind; this.kind = kind; E.dataset.kind = kind; E.replaceChildren(H('h2', '', t(kind === 'menu' || this.solo ? 'Гонка' : 'Гонка с друзьями')));
    if (kind === 'menu') {
      E.append(H('p', '', t('Круг по центру: ЦУМ, Ала-Тоо и обратно, 2,8 км'))); row.append(B('solo', 'Против ботов', true), B('friends', 'С друзьями'), B('leave', 'Не сейчас')); E.append(row);
    } else if (kind === 'friends') {
      E.append(H('p', '', t(this.code ? 'Тебя ждут в комнате. Как тебя подписать?' : 'Кинешь ссылку, и друзья в твоей комнате. До шести человек. Как тебя подписать?')));
      const i = H('input'); i.maxLength = 14; i.value = this.name; i.placeholder = t('Имя'); i.autocomplete = 'nickname'; i.setAttribute('aria-label', t('Имя')); row.append(B('enter', this.code ? 'Войти' : 'Создать комнату', true), B('leave', 'Не сейчас')); E.append(i, row);
      if (fresh && !matchMedia('(pointer: coarse)').matches) i.focus();
    } else if (kind === 'wait') { E.append(H('p', '', t('Подключаемся…'))); row.append(B('leave', 'Отмена')); E.append(row); }
    else if (kind === 'sorry') { E.append(H('p', '', t(text))); row.append(B('solo', 'Против ботов', true), B('friends', 'Ещё раз'), B('leave', 'Закрыть')); E.append(row); }
    else {
      const R = this.room, host = R.host === this.net.id, results = R.players.some((p) => p.racing && p.ms) || R.phase === 'done', list = H('ol', 'rp-list'), O = results ? [...this.order(), ...R.players.filter((p) => !p.racing)] : R.players, best = O[0]?.ms;
      O.forEach((p, i) => {
        const li = H('li', p.id === this.net.id ? 'me' : ''), n = H('b', '', p.name || t('Гонщик')); li.style.setProperty('--c', CSS[p.slot]);
        const st = !results ? (p.id === R.host ? t('начинает') : '') : !p.racing ? t('в следующей') : p.ms ? (i ? `+${((p.ms - best) / 1000).toFixed(1)}` : lapTime(p.ms)) : t(R.phase === 'race' ? 'едет' : 'не доехал');
        li.append(H('i', '', results && p.racing ? i + 1 : ''), n, H('span', '', st)); list.append(li);
      });
      if (!results) { const l = H('input', 'rp-link'); l.readOnly = true; l.value = this.link; l.setAttribute('aria-label', t('Ссылка на комнату')); E.append(l); }
      E.append(list);
      const run = this.running;
      if (run) E.append(H('p', '', t(this.me?.ms ? 'Ждём остальных' : 'Гонка уже идёт. Ты стартуешь в следующей')));
      else if (!host) E.append(H('p', '', `${R.players.find((p) => p.id === R.host)?.name || t('Гонщик')}: ${t('начинает гонку')}`));
      if (!run && host) row.append(B('go', results ? 'Ещё раз' : R.players.length > 1 ? 'Старт' : 'Проехать одному', results || R.players.length > 1));
      if (this.me?.ms) row.append(B('card', 'Карточка в сторис', !host || run));
      row.append(this.solo ? B('friends', 'С друзьями') : B('invite', 'Позвать друга', !results && R.players.length < 2), B('leave', 'Выйти')); E.append(row);
    }
  }

  _board(now, left) {
    const show = this.active; this.board.classList.toggle('hidden', !show); if (!show) return;
    if ((this.boardT = (this.boardT || 0) + 1) % 6 !== 1) return;
    const O = this.order(), place = O.findIndex((p) => p.id === this.net.id) + 1, [b, s] = this.board.firstChild.children;
    b.textContent = `${place}/${O.length}`; s.textContent = lapTime(left > 0 ? 0 : now - this.room.startAt);
    const ol = this.board.lastChild; while (ol.children.length > O.length) ol.lastChild.remove(); while (ol.children.length < O.length) ol.append(document.createElement('li'));
    O.forEach((p, i) => {
      const li = ol.children[i], mine = p.id === this.net.id, d = mine ? 0 : Math.round((this.rivals.get(p.id)?.prog || 0) - this.prog);
      const text = `${p.name || t('Гонщик')}${mine || O.length < 2 ? '' : p.ms ? ` ${lapTime(p.ms)}` : ` ${d > 0 ? '+' : d < 0 ? '−' : ''}${t(`${Math.abs(d)} м`)}`}`;
      if (li.textContent !== text) li.textContent = text; li.className = mine ? 'me' : ''; li.style.setProperty('--c', CSS[p.slot]);
    });
  }

  // 1080 x 1920 for a story: the finish, the place, the time and the address
  async _do_card() {
    const me = this.me; if (!me?.ms) return;
    await document.fonts.load('800 100px Street').catch(() => {});
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1920; const c = cv.getContext('2d'), O = this.order().filter((p) => p.ms), place = O.findIndex((p) => p.id === me.id) + 1, S = this.shot;
    c.fillStyle = '#131416'; c.fillRect(0, 0, 1080, 1920);
    if (S) { const k = Math.max(1080 / S.width, 1220 / S.height), w = S.width * k, h = S.height * k; c.drawImage(S, (1080 - w) / 2, (1220 - h) / 2, w, h); }
    const g = c.createLinearGradient(0, 820, 0, 1225); g.addColorStop(0, 'rgba(19,20,22,0)'); g.addColorStop(1, '#131416'); c.fillStyle = g; c.fillRect(0, 820, 1080, 410);
    const T = (s, x, y, f, col, al = 'left') => { c.font = f; c.fillStyle = col; c.textAlign = al; c.fillText(s, x, y); }, big = (n) => `800 ${n}px Street, Impact, sans-serif`, txt = (n) => `600 ${n}px Inter, system-ui, sans-serif`;
    T(lapTime(me.ms), 80, 1240, big(230), '#ffffff'); T(t(`${place}-е место`), 80, 1330, big(76), '#f5c828');
    O.slice(0, 5).forEach((p, i) => { const y = 1430 + i * 66; c.fillStyle = CSS[p.slot]; c.fillRect(80, y - 32, 14, 40); T(`${i + 1}. ${p.name || t('Гонщик')}`, 114, y, txt(42), p.id === me.id ? '#f5c828' : '#fff'); T(i ? `+${((p.ms - O[0].ms) / 1000).toFixed(1)}` : lapTime(p.ms), 1000, y, txt(42), '#fff', 'right'); });
    T(t('Бишкек, Чуй. Обгонишь?'), 80, 1800, txt(46), '#fff'); T(location.host, 80, 1862, txt(42), '#a9adb3');
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png')), file = new File([blob], 'bishkek-race.png', { type: 'image/png' });
    this.card = cv;
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [file], text: this.link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}
