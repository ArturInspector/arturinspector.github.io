// The picture follows what the device can do, so that the game holds 30 frames a second and more on anything.
//  - index.html looks at the device before anything loads (video card, memory, a short drawing test) and picks its class,
//    window.__DEVICE__.tier: what has to be known before the city is built (lite look, how many people and cars);
//  - ResolutionGovernor (post.js) trades 3D resolution for speed, where fewer pixels help;
//  - this ladder takes over where they do not: the distance at which things become simpler, ambient shadows, the sun's shadow
//    map, the number of full-detail people. A rung down when the game runs below 30 frames, a rung up when it has run easily for
//    a while; a rung that changed nothing is taken back, because then the reason is elsewhere and the picture should stay;
//  - what the device settled on is kept (localStorage) and the next visit starts from it.
// ?auto=0 switches all of it off, ?tier=0..3 names the class by hand, ?rung=N pins the rung.
import { setLodBias } from './lodBias.js';

const KEY = 'bishkek.device.v1';
const Q = new URLSearchParams(globalThis.location?.search || '');
export const DEVICE = globalThis.__DEVICE__ || { tier: 2, phone: false, why: 'none', gpu: '' };

// best first. lod: [where a model becomes simpler, where it disappears]; ao: [samples, denoise samples]; every: sun shadows each
// n-th frame; near: people drawn as full models
const FULL = [
  { id: 'ultra', name: 'ультра', lod: [1.25, 1.12], ao: [16, 8], map: 4096, every: 1, details: 1.2, near: 44, wet: true },
  { id: 'high', name: 'высокая', lod: [1, 1], ao: [12, 6], map: 2048, every: 2, details: 1, near: 44, wet: true },
  { id: 'medium', name: 'средняя', lod: [0.85, 0.95], ao: [8, 4], map: 2048, every: 2, details: 0.8, near: 36, wet: true },
  { id: 'low', name: 'низкая', lod: [0.66, 0.86], ao: [4, 2], map: 2048, every: 2, details: 0.6, near: 28, wet: false },
  { id: 'min', name: 'минимум', lod: [0.52, 0.76], ao: [4, 2], map: 2048, every: 3, details: 0.6, near: 22, wet: false, fast: true },
];
const LITE = [
  { id: 'high', name: 'высокая', lod: [1, 1], near: 32 },
  { id: 'medium', name: 'средняя', lod: [0.82, 0.93], near: 24 },
  { id: 'low', name: 'низкая', lod: [0.62, 0.82], near: 16 },
  { id: 'min', name: 'минимум', lod: [0.5, 0.74], near: 12 },
];
const WINDOW = 2000;      // ms of play behind one verdict
const SLOW = 31.5, EASY = 18.5;      // ms a frame: below 32 frames a second is slow, above 54 is easy

function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; } }
function write(o) { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...o, gpu: DEVICE.gpu || '', t: Date.now() })); } catch { /* private mode */ } }

export class AutoQuality {
  constructor({ look, governor, builder, crowd, hud, lite }) {
    Object.assign(this, { look, governor, builder, crowd, hud, lite });
    this.rungs = lite ? LITE : FULL;
    this.base = lite ? 0 : 1;      // the look the game was made for
    this.allowed = Q.get('auto') !== '0';
    this.on = this.allowed;
    const saved = read(), pin = Q.get('rung');
    this.fixed = pin !== null && pin !== '';
    // the rung of the last visit, but never «ультра» straight away: it has to be earned again while the game runs
    const from = this.fixed ? Number(pin) : saved.gpu === (DEVICE.gpu || '') && saved.lite === lite && Number.isFinite(saved.rung) ? Math.max(this.base, saved.rung) : this.base;
    this.i = Math.max(0, Math.min(this.rungs.length - 1, this.on || this.fixed ? from : this.base));
    this.n = this.sum = this.slow = 0; this.bad = this.good = 0; this.trial = null;
    this.patience = 8; this.pause = 0; this.stuck = 0; this.cold = 12; this.log = [];
    this.apply();
  }

  get rung() { return this.rungs[this.i]; }
  get label() { return this.on ? `авто: ${this.rung.name}` : ''; }

  // the player chose «Чётко», «Красиво» or «Быстро»: the look the game was made for, and hands off
  enable(on) {
    on = on && this.allowed;
    if (on === this.on) return;
    this.on = on; this.trial = null; this.bad = this.good = 0;
    if (!on && !this.fixed) { this.i = this.base; this.apply(true); }
    else if (on) this.apply();
  }

  apply(manual = false) {
    const r = this.rung, { look, builder, crowd } = this;
    setLodBias(r.lod[0], r.lod[1]);
    crowd.nearMax = r.near;
    if (this.lite) return;      // the phone look keeps its own shadow cache and has no ambient shadows
    const ao = look.n8aoPass?.configuration;
    if (ao) { ao.aoSamples = r.ao[0]; ao.denoiseSamples = r.ao[1]; }
    if (look.wetPass) look.wetPass.enabled = r.wet;
    look.shadowEvery = Math.max(2, r.every); look.shadowEveryFrame = r.every === 1;
    const sh = look.sun.shadow;
    if (sh.mapSize.x !== r.map) { sh.mapSize.set(r.map, r.map); sh.map?.dispose(); sh.map = null; look._lastSunX = 1e9; }
    builder.details?.setScale(r.details);
    if (!manual && look.highQuality === Boolean(r.fast)) look.setQuality(!r.fast);
  }

  _go(i, why) {
    this.log.push([Math.round(performance.now() / 1000), this.rungs[this.i].id, this.rungs[i].id, why]); if (this.log.length > 30) this.log.shift();
    this.i = i; this.apply();
    this.n = this.sum = this.slow = 0; this.bad = this.good = 0; this.skip = 30;      // new buffers and shaders: these frames say nothing
    const g = this.governor; g.t.length = 0; g.skip = Math.max(g.skip || 0, 30);
    write({ rung: i, lite: this.lite });
  }

  frame(ms) {
    if (!this.on || this.fixed || document.hidden || ms > 400) return;
    const g = this.governor;
    if (g.pinned) return;
    if (this.skip > 0) { this.skip--; return; }
    if (this.cold > 0) { this.cold -= ms / 1000; return; }      // the first seconds the city is still loading: they say nothing
    if (g.trial || g.skip > 0) { this.n = this.sum = this.slow = 0; return; }      // its own experiment is running
    this.n++; this.sum += ms; if (ms > 40) this.slow++;
    if (this.sum < WINDOW) return;
    const avg = this.sum / this.n, rough = this.slow / this.n; this.n = this.sum = this.slow = 0;
    this.avg = avg; this.pause -= WINDOW / 1000;
    const last = this.rungs.length - 1, { trial } = this;
    if (trial) {
      if (trial.up) {
        // more beauty has to be free: still easy after it, or back
        if (avg > Math.max(EASY + 1.5, trial.ms * 1.12) || rough > 0.06) { this.patience = Math.min(240, this.patience * 2); this.trial = null; this._go(trial.from, 'too heavy'); return; }
        if (++trial.n >= 2) { this.trial = null; this.patience = 8; }
        return;
      }
      if (++trial.n < 2) return;
      this.trial = null;
      // less beauty has to buy speed. If it bought none at all, the reason is not the picture (a busy processor, a hot laptop):
      // back, and leave it alone for a while. Twice in a row: only a lighter start can help, see _learn
      if (avg > trial.ms * 0.98 && avg > SLOW) { this.pause = this.wait = Math.min(600, (this.wait || 30) * 2); this._go(trial.from, 'no gain'); if (++this.stuck >= 2) this._learn(true); }
      else { this.wait = 30; this.stuck = 0; }
      return;
    }
    const slow = avg > SLOW || rough > 0.22;
    // resolution first: it is the cheapest thing to give away. The ladder moves when the governor has nothing left or gave up
    const spent = g.fixed || g.i >= g.last || g.wait > 0;
    this.bad = slow && spent ? this.bad + 1 : 0;
    this.good = avg < EASY && rough < 0.03 && g.i === 0 ? this.good + 1 : 0;
    if (this.bad >= 2 && this.pause <= 0) {
      if (this.i < last) { this.trial = { from: this.i, ms: avg, n: 0, up: false }; this._go(this.i + 1, `slow ${avg.toFixed(0)} ms`); }
      else if (this.bad >= 5) this._learn(true);
    } else if (this.good >= this.patience && this.i > 0) {
      this.trial = { from: this.i, ms: avg, n: 0, up: true }; this._go(this.i - 1, `easy ${avg.toFixed(0)} ms`);
    } else if (this.good >= 30 && this.i <= this.base) this._learn(false, true);
  }

  // what cannot change while the game runs (the lite look, the number of people and cars) is decided when the page opens:
  // leave a note for the next time
  _learn(down = false, up = false) {
    const t = DEVICE.tier;
    if (down && !this.told) {
      this.told = true;
      if (t > 0) { write({ tier: t - 1, why: 'slow' }); this.hud?.showToast?.('Устройству тяжело: в следующий раз игра откроется в облегчённом виде', 5); }
    } else if (up && !this.praised) {
      this.praised = true;
      // a phone stays in the phone look (memory); a computer that was sent to the lite look by mistake gets the full one back
      const top = DEVICE.phone ? 1 : 3;
      if (t < top && read().why !== 'slow') write({ tier: t + 1, why: 'easy' });      // what was measured as too heavy once is not tried again
    }
  }

  // the player asked for the other look himself: it is chosen when the page opens, so open it again
  restart(tier) { write({ tier, why: 'chosen', rung: undefined }); location.reload(); }

  stats() { return { on: this.on, tier: DEVICE.tier, why: DEVICE.why, rung: this.rung.id, avg: this.avg && +this.avg.toFixed(1), scale: this.look.renderScale, log: this.log }; }
}
