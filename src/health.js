import { t } from './i18n.js';
import { clamp } from './config.js';

// Nurik is not made of iron: falls, crashes and blasts hurt. Down to nothing: the nearest hospital and its bill.
const HOSPITALS = [
  { label: 'Республиканская больница', x: -449, z: 726 }, { label: 'Спец поликлиника', x: -431, z: 191 }, { label: 'Бест клиник', x: 780, z: 203 },
  { label: '6-я горбольница', x: 547, z: 3390 }, { label: 'Онкология', x: 831, z: 4119 },
];
const BILL = 500;

export class Health {
  constructor(o) {
    Object.assign(this, o);                              // player car bike chaos hud delivery dialogue police blast place(x, z) canvas race
    this.hp = 100; this.calm = 9; this.out = 0; this.stats = { deaths: 0 }; this._hp = 100; this.red = 0;
    this.bar = document.getElementById('hp'); this.fill = this.bar?.firstElementChild; this.veil = document.getElementById('hurt'); this.end = document.getElementById('wasted');
    this.chaos.on('fall', () => this.hurt(10 + Math.max(0, Math.abs(this.bike.lastSpeed || 8) - 7) * 1.7));
    this.blast.onBlast = (x, y, z, d) => {
      if (this.out || d > 11) return; const P = this.player, me = P.getFocusPosition(), k = 1 - d / 11, dx = me.x - x, dz = me.z - z, l = Math.hypot(dx, dz) || 1;
      if (P.driving) this.hurt(34 * k); else { this.hurt(112 * k ** 1.25); this.chaos.fling(dx / l * (4 + 11 * k), 3 + 6 * k, dz / l * (4 + 11 * k)); }
    };
    this.blast.onInside = () => this.hurt(400);
    this.blast.onScorch = (n) => this.hurt(n);
  }

  // took: metres a second lost by the car
  crash(took) { if (took > 9 && !this.race()?.on) this.hurt((took - 8) ** 1.25 * 1.5); }

  hurt(n) {
    if (this.out || n <= 0) return;
    this.hp -= n; this.calm = 0; this.red = Math.min(1, this.red + n / 45);
    if (this.hp <= 0) this.wasted();
  }

  wasted() {
    this.hp = 0; this.stats.deaths++; const P = this.player;
    this.leave('ПОТРАЧЕНО', () => {
      const me = P.getFocusPosition(), h = [...HOSPITALS].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      this.place(h.x, h.z); const n = Math.min(BILL, this.delivery.money); if (n) this.delivery.spend(n);
      this.hud.showToast(n ? t(`${h.label}: заштопали. Минус ${n} сом`) : t(`${h.label}: заштопали в долг`), 5); this.dialogue.bark('hosp', true);
    });
  }

  // the picture loses its colour, the word comes up, then somewhere else. Used by the arrest too
  leave(word, then, red = true) {
    if (this.out) return; this.out = 0.001; this.then = then; const P = this.player;
    this.end.textContent = t(word); this.end.className = red ? 'on' : 'on blue'; this.canvas.classList.add('gone');
    this.chaos.slowCd = 0; this.chaos.slow(1.6, 0.25); this.dialogue.clear();
    if (!P.driving && red) { if (!P.fallen) this.chaos.fling(0, 1.2, 0); }
    if (P.fallen) P.fallen.hold = true;
  }

  update(dt, real) {
    if (this.out) {
      this.out += real; const P = this.player;
      if (P.fallen) P.fallen.hold = true;
      if (this.out > 3.1 && !this.dark) { this.dark = true; this.end.classList.add('dark'); }
      if (this.out > 3.9 && this.then) { const f = this.then; this.then = null; this.chaos.unfall(); if (P.driving) P.exitCar(); if (P.biking) P.exitBike(); this.police.clear(); f(); this.hp = 100; this.red = 0; this.canvas.classList.remove('gone'); }
      if (this.out > 4.5) { this.out = 0; this.dark = false; this.end.className = ''; }
    } else if (this.hp < 100 && (this.calm += dt) > 5) this.hp = Math.min(100, this.hp + dt * 5);
    this.red = Math.max(0, this.red - dt * 0.7);
    const v = Math.round(clamp(this.hp, 0, 100)), a = Math.round(clamp(Math.max(this.red * 0.8, v < 35 ? 0.35 + 0.15 * Math.sin(performance.now() / 260) : 0), 0, 0.9) * 50) / 50;
    if (v !== this._hp) { this._hp = v; this.bar.classList.toggle('hidden', v >= 100); this.fill.style.width = `${v}%`; this.bar.classList.toggle('low', v < 35); }
    if (a !== this._a) { this._a = a; this.veil.style.opacity = a; this.veil.style.display = a ? 'block' : 'none'; }
  }
}
export { HOSPITALS };
