import { t } from './i18n.js';
import { dressPolice } from './policeCar.js';
import { Heli } from './heli.js';
import { clamp } from './config.js';

// Trouble brings stars, stars bring the sergeant, and more of him: 1 is a talk by the roadside, from 2 they shoot, 3 brings road
// blocks, 4 a helicopter, 5 everybody. They only know what they see: out of sight they go where they saw him last and look round.
// The cars pull up and stop, they do not run him over; the rest is done on foot (patrol.js).
const LITE = new URLSearchParams(location.search).get('lite') === '1';
const FINE = 1000, STEP = [1, 3, 6, 11, 18], MAX = 23, LOSE = [7, 9, 13, 18, 24], ZONE = [90, 110, 135, 165, 200], CARS = LITE ? [1, 2, 2, 3, 3] : [1, 2, 3, 4, 5];
// where one wakes up after the arrest: the stations of the map
const STATIONS = [{ label: 'Кайтару посту', x: 855, z: 61 }, { label: 'ГУГССО МВД', x: 796, z: 259 }, { label: 'Первомайский РУВД', x: -366, z: 3056 }];

export class Police {
  constructor({ roads, chaos, player, nav, delivery, dialogue, ask, hud, sfx, busy, scene, physics, shared, loader, health, theft }) {
    Object.assign(this, { roads, chaos, player, nav, delivery, dialogue, ask, hud, sfx, busy, physics, health, theft });
    this.heat = 0; this.cops = []; this.blocks = []; this.lost = 0; this.hold = 0; this.wait = 0; this.talk = 0; this.eye = 0; this.sight = true; this.last = null; this.blockT = 6;
    this.stats = { chases: 0, busts: 0, lost: 0, blocks: 0 };
    this.el = document.getElementById('stars'); this.ring = document.getElementById('mini-frame');
    this.heli = LITE ? null : new Heli({ scene, physics, player, shared, sfx, loader });
    chaos.on('crime', (h, at) => {
      if (this.off?.()) return;
      const was = this.stars; this.heat = Math.min(MAX, this.heat + h * (was > 2 ? 1.25 : 1)); this.cold = 0; const now = this.stars;
      if (!was && now) { this.wait = 2.5; this.lost = 0; this.sight = true; this.chaos.emit('wanted'); }
      if (now > was) { this.pop = 1; if (now >= 3 && was < 3) this.dialogue.bark('cop_block', true); if (now >= 4 && was < 4) this.dialogue.bark('cop_heli', true); }
    });
  }

  get stars() { let n = 0; while (n < 5 && this.heat >= STEP[n]) n++; return n; }

  // One patrol car is put together far from the eyes right after the start, so that its paint and beacons are already on the
  // video card when the first real one arrives: without it the frame of its arrival stood still.
  async warm(prime) {
    const me = this.player.getFocusPosition(), c = this._add({ x: me.x, z: me.z + 3000 }, 0);
    try { this._lights(c, 0.016); await prime(c.g); } catch (e) { console.warn('police warm', e); } finally { this.roads.remove(c); }
  }

  _add(n, yaw) { const c = dressPolice(this.roads.add(['camry70'], 0xf4f6f8, n.x, n.z, yaw)); c.t = Math.random(); c.plan = 0; return c; }

  _car() {
    // the second and later ones come from ahead as often as from behind
    // of a few places round him the one with the shortest way to him: a yard may have its only gate on the far side
    const me = this.player.getFocusPosition(), yaw = this.player.getFocusYaw() + (this.cops.length % 2 ? 0 : Math.PI), R = 62 + this.cops.length * 12; let n = null, best = 1e9;
    for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) { const q = this.roads.spot(me.x, me.z, yaw + a, R); if (!q) continue; const L = this.roads.route(q.x, q.z, me.x, me.z).length + (a ? 4 : 0); if (L < best) { best = L; n = q; } if (L < 22) break; }
    if (!n) return;
    const c = this._add(n, Math.atan2(me.x - n.x, me.z - n.z));
    c.siren = this.cops.filter((q) => q.siren).length > 1 ? null : this.sfx.siren();
    this.cops.push(c);
    if (this.cops.length === 1) { this.stats.chases++; this.dialogue.bark('cop_start', true); this.talk = 9; }
  }

  // cars across the street some way ahead of him, from kerb to kerb with gaps one can just squeeze through
  _block() {
    const me = this.player.getFocusPosition(), yaw = this.player.getFocusYaw(); let n = null, bs = -1e9;
    for (const a of [0, 0.12, -0.12, 0.3, -0.3, 0.55, -0.55]) for (const r of [130, 165]) {
      const q = this.nav.closestDriveNode(me.x + Math.sin(yaw + a) * r, me.z + Math.cos(yaw + a) * r), d = Math.hypot(q.x - me.x, q.z - me.z), s = Math.cos(q.yaw - yaw) * 40 - Math.abs(a) * 40 - Math.abs(d - 140) * 0.4;
      if (d > 95 && s > bs) { bs = s; n = q; }
    }
    if (!n || Math.abs(Math.cos(n.yaw - yaw)) < 0.5) return;
    const s = Math.sin(n.yaw), c = Math.cos(n.yaw), g = this.physics.groundHeight(n.x, n.z, n.y), free = (k) => { const x = n.x + c * k, z = n.z - s * k; return this.physics.surface(x, z, g + 0.3) < g + 0.07 && !this.physics.resolveCircle(x, z, 0.4, g).hit; };
    let a = 0, b = 0; while (a > -16 && free(a - 0.5)) a -= 0.5; while (b < 16 && free(b + 0.5)) b += 0.5;
    const most = this.stars > 3 ? 4 : 3, N = Math.max(1, Math.min(most, Math.floor((b - a + 1.2) / 6))), put = [];
    for (let i = 0; i < N; i++) {
      // the row starts at his side of the street
      const k = N * 6 >= b - a ? a + (b - a) * (i + 0.5) / N : clamp(-3 * (N - 1) + i * 6, a + 2.6, b - 2.6), x = n.x + c * k, z = n.z - s * k, y = n.yaw + Math.PI / 2 + (i % 2 ? 0.2 : -0.2), fx = Math.sin(y), fz = Math.cos(y);
      if (put.some((q) => Math.hypot(q.x - x, q.z - z) < 4.6) || [-1.7, 0, 1.7].some((o) => this.physics.resolveCircle(x + fx * o, z + fz * o, 0.95, g).hit) || this.roads.life?.cars?.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 22)) continue;
      put.push({ x, z, y });
    }
    if (put.length < Math.min(2, N)) return false;
    for (const q of put) { const o = this._add(q, q.y); o.post = q; o.path = []; this.blocks.push(o); o.outT = 1.5; } this.stats.blocks++; return true;
  }

  clear() {
    this.patrol?.clear();
    for (const c of [...this.cops, ...this.blocks]) { c.siren?.stop(); this.roads.remove(c); }
    this.cops = []; this.blocks = []; this.heat = 0; this.lost = this.hold = 0; this.sight = true; this.last = null; this.heli?.leave(); this.hud.zone = null;
  }

  bust() {
    this.stats.busts++; const n = this.stars;
    if (n >= 4) { this._jail(); return; }                    // too late for plov
    this.asking = true;
    this.player.camYaw = this.player.getFocusYaw() + 0.7; this.player._mouseMovedAt = performance.now() + 4000;      // the rider and the sergeant in one picture
    const fine = n === 3 ? FINE * 2 : FINE, can = this.delivery.money >= fine, end = (pool) => { this.asking = false; this.clear(); this.dialogue.clear(); this.dialogue.bark(pool, true); };
    const pay = (n) => { const x = Math.min(n, this.delivery.money); if (x) this.delivery.spend(x); this.hud.showToast(x ? `Штраф: минус ${x} сом` : 'Денег нет. Сержант забрал сдачу из кармана', 4); };
    this.dialogue.clear();
    this.ask.show({
      who: 'Сержант', title: 'Сержант: «Ну что, гонщик?»', note: can ? `Штраф ${fine} сом. Или есть другой вариант.` : `Штраф ${fine} сом. Денег у тебя меньше.`, yes: 'Угостить пловом', no: 'Платить', time: 15,
      done: (plov) => {
        if (!plov) { pay(fine); end('cop_ok'); return; }
        if (Math.random() < (n === 3 ? 0.4 : 0.6)) { this.hud.showToast('Сержант ест. Ты свободен', 4); end('cop_ok'); }
        else if (n === 3 && this.patrol?.afoot) { this.asking = false; this.dialogue.clear(); this.hud.showToast('Сержант плов не ест. Поехали в отдел', 4); this._jail(); }      // three stars and a bribe: handcuffs
        else { pay(fine * 2); end('cop_no'); }
      },
    });
  }

  _jail(led = false) {
    // first the scene (patrol.js): handcuffs, the back seat, the car leaves. Then the station
    if (!led && this.patrol?.arrest(() => this._jail(true))) { this.arresting = true; return; }
    this.arresting = false;
    if (!led) this.dialogue.bark('cop_jail', true);
    this.health.leave('ЗАДЕРЖАН', () => {
      const me = this.player.getFocusPosition(), h = [...STATIONS].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0], n = Math.min(3000, this.delivery.money), took = this.theft.giveBack();
      this.health.place(h.x, h.z); if (n) this.delivery.spend(n);
      this.hud.showToast(`${h.label}. ${n ? `Штраф ${n} сом` : 'Денег не нашли'}${took ? ', машину вернули хозяину' : ''}`, 5);
    }, false);
  }

  // does anybody see him: a clear line along the ground, or the light from above
  _look(me) {
    if (this.heli?.sees(me)) return true;
    if (this.physics.indoors) return false;
    for (const c of [...this.cops, ...this.blocks]) { const d = Math.hypot(me.x - c.x, me.z - c.z); if (d < 30 || (d < 85 && this.nav._clear([c.x, c.z], [me.x, me.z], 0.2))) return true; }      // 30 m: a man in the middle of a square is seen, whatever the flower beds say
    return false;
  }

  update(dt) {
    const n = this.stars, me = this.player.getFocusPosition(), v = this.player.getHorizontalSpeed(), pat = this.patrol, foot = !this.player.driving && !this.player.biking;
    pat?.update(dt, n, me, v, this.sight);
    if (this._n !== n) {
      this._n = n; this.el.innerHTML = n ? `${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i>` : ''; this.el.classList.toggle('hidden', !n); this.el.setAttribute('aria-label', `${t('Розыск')}: ${n}`);
      this.ring.classList.toggle('wanted', n > 0); if (this.pop) { this.pop = 0; this.el.classList.remove('up'); void this.el.offsetWidth; this.el.classList.add('up'); }
    }
    this.heli?.update(dt, n >= 4 && !this.asking, this.sight ? me : this.last || me, this.sight);
    if (!n) { this.cold = (this.cold || 0) + dt; if (this.cold > 25) this.heat = Math.max(0, this.heat - dt * 0.05); return; }
    if (me.y < -1.2 && !this.cops.length) return;
    if ((this.eye -= dt) <= 0) {
      this.eye = 0.25; this.sight = !this.cops.length || this._look(me);
      if (this.sight) { this.last = { x: me.x, z: me.z }; this.lost = 0; }
      this.el.classList.toggle('blind', !this.sight); this.hud.zone = this.sight || !this.last ? null : { ...this.last, r: ZONE[n - 1] };
    }
    if ((this.wait -= dt) <= 0 && this.cops.length < CARS[n - 1] && !this.asking) { this._car(); this.wait = n > 3 ? 3 : 5; }
    if (n >= 3 && !LITE && !this.asking && this.sight && v > 7 && (this.blockT -= dt) <= 0) { this.blockT = this.blocks.length || this._block() ? 26 - n * 3 : 1.5; }
    const goal = this.sight || !this.last ? me : this.last; let near = 1e9;
    for (const c of this.cops) {
      const d = Math.hypot(me.x - c.x, me.z - c.z); near = Math.min(near, d); this._lights(c, dt);
      // the crew is out: the car waits for them
      if (c.away) { this.roads.drive(c, dt, c.away, [c.x + Math.sin(c.yaw) * 30, c.z + Math.cos(c.yaw) * 30]); continue; }      // patrol.js: he is in the back seat, to the station
      if (this.asking || this.health?.out || pat?.crew(c).length) { this.roads.drive(c, dt, 0, [me.x, me.z]); continue; }
      c.outT = (c.outT || 0) - dt;
      if (pat && !pat.act && this.sight && c.outT <= 0 && d < (foot ? 16 : 13) && Math.abs(c.v) < 2.6 && (foot || v < 3.2) && !this.player.fallen) c.outT = pat.out(c, 2) ? 2.5 : 4;
      // from two stars the partner shoots from his window on the move
      if (pat && n >= 2 && this.sight && d < 32 && !pat.givesUp && !pat.act && !this.player.fallen && !this.busy() && (c.gunT = (c.gunT ?? 2) - dt) <= 0) { c.gunT = 1.6 + Math.random() * 1.8; const s = Math.sin(c.yaw), k = Math.cos(c.yaw); pat.fire(c.x - k * 0.95 + s * 0.35, (c.y ?? me.y) + 1.12, c.z + s * 0.95 + k * 0.35, me, v + Math.abs(c.v) * 0.6, 0.55); }
      if (d > 135 && this.sight) { const s = this.roads.spot(me.x, me.z, this.player.getFocusYaw() + (Math.random() < 0.5 ? Math.PI : 0), 85); if (s) { c.x = s.x; c.z = s.z; c.yaw = Math.atan2(me.x - s.x, me.z - s.z); c.v = 8; c.y = undefined; c.plan = 0; } }
      const straight = this.sight && d < 34 && this.nav._clear([c.x, c.z], [me.x, me.z], 0.65);
      if (!straight && ((c.plan -= dt) <= 0 || (c.end && !this.sight))) {
        c.plan = this.sight ? 1.3 + Math.random() * 0.4 : 6; let to = goal;
        // out of sight: to where he was, then round about it
        if (!this.sight && Math.hypot(goal.x - c.x, goal.z - c.z) < 35 + Math.random() * 30) { const a = Math.random() * 6.28, r = 40 + Math.random() * ZONE[n - 1] * 0.7, q = this.nav.closestDriveNode(goal.x + Math.sin(a) * r, goal.z + Math.cos(a) * r, 0); to = q; }
        c.path = this.roads.route(c.x, c.z, to.x, to.z); c.i = Math.min(1, c.path.length - 1); c.end = false;
      }
      // a man on foot is never driven at: they stop short of him. A car is boxed in, and rammed only from four stars
      const top = 15 + n * 2.3, want = !this.sight ? 9 + n : foot ? (d < 11 ? 0 : Math.min(top, 2 + (d - 11) * 0.8)) : d < 8 ? (n >= 4 && v > 5 ? v + 1.8 : Math.max(0, v - 0.5)) : Math.min(top, v + 1 + (d - 8) * 0.75);
      this.roads.drive(c, dt, Math.min(want, top + 6), straight ? [me.x, me.z] : null);
    }
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const c = this.blocks[i], d = Math.hypot(me.x - c.x, me.z - c.z); this._lights(c, dt); near = Math.min(near, d); c.seen ||= d < 30;
      this.roads.drive(c, dt, 0, [c.x + Math.sin(c.yaw) * 9, c.z + Math.cos(c.yaw) * 9]);
      if (pat && d < 70 && (c.outT = (c.outT ?? 1) - dt) <= 0 && !pat.crew(c).length) c.outT = pat.out(c, 1, true) ? 1e9 : 5;       // a man with a pistol behind each car of the block
      // broken through: they join the chase if there is room for them
      if (c.seen && d > 34) { this.blocks.splice(i, 1); if (this.cops.length < CARS[n - 1] + 1) { c.path = []; c.plan = 0; this.cops.push(c); } else this.roads.remove(c); } else if (d > 210) { this.blocks.splice(i, 1); this.roads.remove(c); }
    }
    if (this.asking || this.health?.out || !this.cops.length) return;
    if ((this.talk -= dt) <= 0) { this.talk = 11 + Math.random() * 6; if (near < 60 && !this.dialogue.busy()) this.dialogue.bark(this.sight ? 'cop_chase' : 'cop_blind'); }
    // nobody could get out (no people to spare): the old way, the sergeant talks from his window
    this.hold = near < 6.5 && v < 1.6 && !this.player.fallen && !this.busy() && !pat?.afoot && !pat?.holding && !pat?.act ? this.hold + dt : 0;
    if (this.hold > (pat ? 4.5 : n >= 4 ? 1.5 : 0.9)) { this.hold = 0; this.bust(); return; }
    if (!this.sight) this.lost += dt;
    if (this.lost > LOSE[n - 1]) { this.stats.lost++; this.clear(); this.dialogue.bark('cop_lost'); this.chaos.score('Ушёл от милиции', 250 * (n + 1)); }
  }

  _lights(c, dt) { c.t += dt; c.flash(Math.floor(c.t * 5) % 2); c.lights(this.dark?.() ? 0.9 : 0.25, c.v < 1 ? 1 : 0.2); c.roll(dt); c.siren?.at(c.x, c.z); }
}
export { STATIONS };
