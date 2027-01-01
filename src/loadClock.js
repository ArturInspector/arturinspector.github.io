// How long is left, in words a person understands. The seconds come from what is really left to do (how many shaders and pictures, and how
// long the ones before took here), before that from the last visit of this browser, before that from a usual phone or computer.
// When things go a little slower than thought, it counts down slower; when much slower, it says so once a stage and gives the new number:
// ten seconds that last forty are worse than an honest forty.
import { LITE } from './phone.js';
import { LANG } from './i18n.js';

const KEY = 'bishkek_load_v1', ORDER = ['city', 'shaders', 'pictures', 'look'];
const USUAL = LITE ? { city: 14, shaders: 14, pictures: 3, look: 13 } : { city: 22, shaders: 18, pictures: 3, look: 8 };
const WORDS = LANG === 'ru' ? { city: 'Строим город', shaders: 'Красим дома', pictures: 'Развешиваем вывески', look: 'Заводим Камри' } : { city: 'Building the city', shaders: 'Painting the houses', pictures: 'Hanging the signs', look: 'Starting the Camry' };
const now = () => performance.now() / 1000;

export class LoadClock {
  constructor(show) {
    let was = null; try { was = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* private window */ }
    this.plan = { ...USUAL }; if (was) for (const k of ORDER) if (was[k] > 0) this.plan[k] = Math.min(60, was[k]);
    this.show = show; this.took = {}; this.at = 'city'; this.t0 = 0; this.k = 0;      // from the opening of the page: the download of the game itself is part of the wait
    this.shown = ORDER.reduce((s, k) => s + this.plan[k], 0); this.last = now(); this.slow = 1; this.over = 0;
    this.timer = setInterval(() => this.tick(), 200); this.tick();
  }

  stage(name) {
    if (this.done || name === this.at || ORDER.indexOf(name) < ORDER.indexOf(this.at)) return;
    const t = now(); this.took[this.at] = t - this.t0;
    if (name !== 'shaders') this.slow = Math.max(0.3, Math.min(3, this.took[this.at] / (this.plan[this.at] * this.slow))) ** 0.5 * this.slow;      // a slow phone is slow in the rest too; a slow line, seen while the city was built, is not
    this.at = name; this.t0 = t; this.k = 0; this.tick();
  }

  part(k) { this.k = Math.max(this.k, Math.min(1, k)); this.tick(); }

  left() {
    const gone = now() - this.t0, plan = this.plan[this.at] * this.slow, k = this.k, live = k > 0.04 ? gone / k * (1 - k) : plan - gone, w = Math.min(1, k * 4);
    let s = Math.max(0, live * w + Math.max(plan - gone, plan * (1 - k) * 0.3) * (1 - w));
    for (const n of ORDER.slice(ORDER.indexOf(this.at) + 1)) s += this.plan[n] * this.slow;
    return s;
  }

  tick() {
    if (this.done) return;
    const t = now(), dt = t - this.last, left = this.left(); this.last = t;
    this.behind = left > this.shown + Math.max(6, this.shown * 0.4) ? (this.behind || 0) + dt : 0;
    if (this.behind > 1.5 && this.told !== this.at) { this.told = this.at; this.shown = left; this.behind = 0; }
    this.shown = Math.max(1, this.shown - dt * Math.max(0.2, Math.min(5, this.shown / Math.max(0.5, left))));
    this.over = this.shown <= 1.05 ? this.over + dt : 0;
    this.show(this.words(), Math.min(0.99, t / (t + Math.max(this.shown, left * 0.8))));
  }

  words() {
    const s = this.shown, ru = LANG === 'ru', w = this.told === this.at ? (ru ? 'Тут подольше' : 'This takes longer') : WORDS[this.at];
    if (this.over > 6) return ru ? 'Почти всё, ещё чуть-чуть' : 'Nearly there, a little more';
    if (s <= 3) return ru ? 'Уже чуть-чуть' : 'Almost there';
    if (s <= 11) return ru ? `Уже чуть-чуть, секунд ${Math.round(s)}` : `Almost there, ${Math.round(s)} s`;
    return ru ? `${w}, ещё секунд ${Math.ceil(s / 5) * 5}` : `${w}, about ${Math.ceil(s / 5) * 5} s`;
  }

  finish() {
    if (this.done) return; this.took[this.at] = now() - this.t0; this.done = true; clearInterval(this.timer); this.show('', 1);
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(ORDER.map((k) => [k, +(this.took[k] || this.plan[k]).toFixed(1)])))); } catch { /* private window */ }
  }
}
