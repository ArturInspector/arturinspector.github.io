import { face } from './faces.js';
import { t } from './i18n.js';

// One question, two answers: Enter / Backspace on the keyboard, two buttons on a phone.
export class Ask {
  constructor() {
    this.el = document.getElementById('ask'); this.on = null;
    this.yes = document.getElementById('ask-yes'); this.no = document.getElementById('ask-no');
    this.yes.addEventListener('click', () => this.answer(true)); this.no.addEventListener('click', () => this.answer(false));
    window.addEventListener('keydown', (e) => {
      if (!this.on || (e.code !== 'Enter' && e.code !== 'Backspace')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) this.answer(e.code === 'Enter');
    }, true);
  }

  // time: seconds to think; then `late` is the answer
  show({ who, title, note, yes, no, time = 12, late = false, done }) {
    document.getElementById('ask-face').innerHTML = face(who);
    document.getElementById('ask-title').textContent = t(title); document.getElementById('ask-note').textContent = t(note);
    this.yes.firstChild.textContent = `${t(yes)} `; this.no.firstChild.textContent = `${t(no)} `;
    this.on = done; this.t = time; this.late = late; this.el.classList.remove('hidden');
  }

  answer(v) { const f = this.on; if (!f) return; this.close(); f(v); }
  close() { this.on = null; this.el.classList.add('hidden'); }
  update(dt) { if (this.on && (this.t -= dt) <= 0) this.answer(this.late); }
}
