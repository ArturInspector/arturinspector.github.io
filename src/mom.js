import { DeliveryState } from './delivery.js';
import { face } from './faces.js';
import { t } from './i18n.js';

// Апа звонит посреди заказа. Ответил: говорит и кидает денег. Не ответил три раза: забирает телефон, карты нет.
const RING = 12, FIRST = 45, GAP = [100, 160], GIFT = 200, TAKEN = 40, MAX = 3;

export class MomCalls {
  constructor({ dialogue, delivery, story, hud, audio, blocked }) {
    Object.assign(this, { dialogue, delivery, story, hud, audio, blocked });
    this.missed = 0; this.next = FIRST; this.ring = 0; this.taken = 0; this._beep = 0;
    this.el = document.getElementById('mom-call');
    document.getElementById('mom-face').innerHTML = face('Апа');
    document.getElementById('mom-yes').addEventListener('click', () => this.answer(true));
    document.getElementById('mom-no').addEventListener('click', () => this.answer(false));
    window.addEventListener('keydown', (e) => {
      if (!this.ring || (e.code !== 'Enter' && e.code !== 'Backspace')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) this.answer(e.code === 'Enter');
    }, true);
  }

  call() {
    this.ring = RING; this._beep = 0;
    const left = MAX - this.missed;
    document.getElementById('mom-note').textContent = t(left === 1 ? 'Сбросишь ещё раз, и она заберёт телефон.' : `Пропущенных: ${this.missed} из ${MAX}`);
    this.el.classList.remove('hidden');
  }

  answer(yes) {
    if (!this.ring) return;
    this.ring = 0;
    this.next = GAP[0] + Math.random() * (GAP[1] - GAP[0]);
    this.el.classList.add('hidden');
    if (yes) {
      this.missed = 0;
      const l = this.dialogue.bark('voice_apa', true);
      if (l) l.ch = 'call';
      this.delivery.spend(-GIFT);
      this.hud.showToast(`Апа кинула ${GIFT} сом на обед`, 3.5);
    } else if (++this.missed >= MAX) {
      this.missed = 0; this.taken = TAKEN;
      this.hud.setPhoneTaken(true);
    } else this.hud.showToast(`Пропущенных от апы: ${this.missed} из ${MAX}`, 3);
  }

  stop() {
    this.ring = 0; this.el.classList.add('hidden');
    if (this.taken > 0) { this.taken = 0; this.hud.setPhoneTaken(false); }
  }

  _tone() {
    const c = this.audio.ctx;
    if (!c || c.state !== 'running') return;
    [0, 0.18].forEach((d, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + d;
      o.frequency.value = i ? 660 : 880;
      g.gain.setValueAtTime(0.09 * (this.audio.volume ?? 1), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.17);
    });
  }

  update(dt) {
    if (this.taken > 0 && (this.taken -= dt) <= 0) {
      this.hud.setPhoneTaken(false);
      this.hud.showToast('Апа вернула телефон. Больше так не делай.', 3.5);
    }
    if (this.ring > 0) {
      if ((this._beep -= dt) <= 0) { this._beep = 1.4; this._tone(); }
      if (this.ring - dt <= 0) this.answer(false); else this.ring -= dt;
      return;
    }
    // не в прологе, не поверх чужого разговора и только пока везёшь или едешь за заказом
    if (this.story.freeDrive || this.story.chapter < 1 || this.taken > 0) return;
    this.next -= dt;
    if (this.next <= 0 && this.delivery.state !== DeliveryState.WAITING && !this.dialogue.busy() && !this.blocked()) this.call();
  }
}
