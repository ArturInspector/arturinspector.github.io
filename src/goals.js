// «Дела на районе»: one small job after another, each paid in som. They only read what the other parts of the game count
// (things broken, orders brought, knock-outs, chases lost...), so nothing has to know about them. The place in the chain and
// what is done of the current job are kept in the browser.
const KEY = 'bishkek.goals.v1';
//  [what to write, what is counted, how many, the pay]
const CHAIN = [
  ['Снеси машиной 5 столбов, знаков или деревьев', 'broken', 5, 300],
  ['Привези 2 заказа', 'orders', 2, 500],
  ['Закройся от 3 ударов блоком (Q)', 'blocked', 3, 400],
  ['Отправь хулигана в нокаут', 'ko', 1, 400],
  ['Подвези 2 пассажиров', 'rides', 2, 600],
  ['Проедь 3 км за рулём', 'km', 3, 500],
  ['Уйди от милиции', 'lost', 1, 700],
  ['Сделай 3 прыжка на машине', 'jumps', 3, 600],
  ['Увернись от 4 ударов (Q с клавишей направления)', 'slipped', 4, 600],
  ['Сломай 15 предметов на улице', 'broken', 15, 800],
  ['Привези 5 заказов', 'orders', 5, 1500],
  ['Уйди от милиции с тремя звёздами', 'lost3', 1, 1500],
];

export class Goals {
  constructor(o) {
    Object.assign(this, o);      // chaos fists police delivery taxi stunts player car hud audio
    this.el = document.getElementById('lbl-goal'); this.i = 0; this.round = 0; this.done = 0; this.km = 0; this.lost3 = 0; this.hot = 0; this.was = null; this.t = 6; this.half = false;
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d) { this.i = Math.min(CHAIN.length - 1, d.i | 0); this.round = d.round | 0; this.done = Number(d.done) || 0; } } catch { /* a new chain */ }
  }

  _now() {
    return { broken: this.chaos.stats.broken, orders: this.delivery.delivered, blocked: this.fists.stats.blocked, ko: this.fists.stats.ko, rides: this.taxi?.stats.rides || 0, km: this.km, lost: this.police.stats.lost,
      jumps: this.stunts?.stats.jumps || 0, slipped: this.fists.stats.slipped, lost3: this.lost3 };
  }

  _save() { try { localStorage.setItem(KEY, JSON.stringify({ i: this.i, round: this.round, done: this.done })); } catch { /* private mode */ } }

  _show() {
    if (!this.el) return; const [text, , n] = CHAIN[this.i], need = n * (1 + this.round), have = Math.min(need, Math.floor(this.done * 10) / 10);
    this.el.innerHTML = `<b>Дело ${this.i + 1}/${CHAIN.length}</b> ${text.replace(String(n), String(need))}${need > 1 ? ` · ${Number.isInteger(have) ? have : have.toFixed(1)}/${need}` : ''}`;
  }

  update(dt) {
    const P = this.player;
    if (P.driving) this.km += Math.abs(this.car.speed) * dt / 1000;
    // a chase that reached three stars and was shaken off
    const stars = this.police.stars; if (stars >= 3) this.hot = 1; if (stars === 0 && this.hot) { if (this.police.stats.lost > (this._lost ?? 0)) this.lost3++; this.hot = 0; } if (stars === 0) this._lost = this.police.stats.lost;
    const now = this._now(), [text, what, n, pay] = CHAIN[this.i], need = n * (1 + this.round);
    if (!this.was) { this.was = now; this._show(); }
    const d = now[what] - this.was[what]; if (d > 0) { this.done += d; this._show(); this._save(); }
    this.was = now;
    if (this.t > 0 && (this.t -= dt) <= 0) this.hud.showToast(`Дело: ${text.replace(String(n), String(need))}`, 5);      // said once, a few seconds after the start
    if (!this.half && this.done >= need / 2 && need > 2 && this.done < need) { this.half = true; this.hud.showToast('Половина дела сделана', 2.5); }
    if (this.done < need) return;
    const sum = pay * (1 + this.round); this.delivery.spend(-sum); this.audio?.play('coins', -3);
    this.i++; if (this.i >= CHAIN.length) { this.i = 0; this.round++; }
    this.done = 0; this.half = false; this._save(); this._show();
    this.hud.showToast(`Дело сделано: +${sum} сом. Дальше: ${CHAIN[this.i][0].replace(String(CHAIN[this.i][2]), String(CHAIN[this.i][2] * (1 + this.round)))}`, 6);
  }
}
