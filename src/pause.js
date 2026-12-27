// Pause: Esc, P, the pause button on a phone, or the tab going away. The city stands still behind the menu, the radio plays on.
// ↑↓ moves, ←→ jumps between the menu and the radio, Enter presses, Esc / P goes back to the game.
import { t } from './i18n.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '-:--');

export class Pause {
  // items: [{ id, label, run, shown?, sure?: () => question or '' }]
  constructor({ items, radio, canOpen, status, onOpen, onClose, helpOpen, closeHelp, saveVolume }) {
    Object.assign(this, { items, radio, canOpen, status, onOpen, onClose, helpOpen, closeHelp, saveVolume });
    this.open = false; this.openedAt = 0;
    const el = this.el = document.createElement('div');
    el.id = 'pause'; el.className = 'hidden';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Пауза'));
    el.innerHTML = `<div class="pz-menu"><h2>${t('Пауза')}</h2><p class="pz-where"></p>${items.map((x) => `<button data-id="${x.id}">${t(x.label)}</button>`).join('')}</div>
      <div class="pz-radio"><div class="pz-stations"></div>
        <div class="pz-now"><b></b><span></span><div class="pz-line"><i></i></div></div>
        <div class="pz-ctl"><button data-r="prev" aria-label="${t('Предыдущая песня')}"><svg viewBox="0 0 24 24"><path d="M19 5v14L8 12zM5 5h2v14H5z"/></svg></button><button data-r="toggle" aria-label="${t('Радио')}"><svg viewBox="0 0 24 24"><path/></svg></button><button data-r="next" aria-label="${t('Следующая песня')}"><svg viewBox="0 0 24 24"><path d="M5 5v14l11-7zM17 5h2v14h-2z"/></svg></button>
          <input type="range" min="0" max="100" step="5" tabindex="-1" aria-label="${t('Громкость радио')}"></div>
        <div class="pz-list"></div></div>`;
    document.body.appendChild(el);
    this.$ = (s) => el.querySelector(s);
    el.addEventListener('click', (e) => {
      if (e.timeStamp - this.openedAt < 350) return;   // the tail of the tap that opened it
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.id) this._run(b);
      else if (b.dataset.r) radio[b.dataset.r]();
      else if (b.dataset.st) radio.play(Number(b.dataset.st), 0);
      else if (b.dataset.tr) radio.play(radio.st, Number(b.dataset.tr));
    });
    this.$('input').addEventListener('input', (e) => { radio.setVolume(e.target.value / 100); this.saveVolume(); });
    window.addEventListener('keydown', (e) => this._key(e), true);
    setInterval(() => { if (this.open) this._progress(); }, 500);
  }

  _run(b) {
    const x = this.items.find((y) => y.id === b.dataset.id), q = x.sure?.();
    if (q && !b.dataset.sure) { this._calm(); b.dataset.sure = '1'; b.textContent = t(q); return; }
    x.run();
  }

  // a question nobody answered turns back into the button
  _calm() {
    for (const b of this.el.querySelectorAll('[data-sure]')) { delete b.dataset.sure; b.textContent = t(this.items.find((x) => x.id === b.dataset.id).label); }
  }

  toggle(force) {
    const open = force !== undefined ? force : !this.open;
    if (open === this.open || (open && !this.canOpen())) return;
    this.open = open;
    this.el.classList.toggle('hidden', !open);
    document.body.classList.toggle('paused', open);
    if (open) {
      this.openedAt = performance.now();
      this._calm();
      this.$('.pz-where').textContent = this.status();
      for (const x of this.items) this.$(`[data-id="${x.id}"]`).hidden = x.shown ? !x.shown() : false;
      this.sync();
      this.onOpen();
      this.$('.pz-menu button').focus({ preventScroll: true });
    } else { document.activeElement?.blur?.(); this.onClose(); }
  }

  sync() {
    const r = this.radio, box = this.$('.pz-radio');
    box.hidden = !r.stations.length;
    if (box.hidden) return;
    const focus = this.el.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    this.$('.pz-stations').innerHTML = r.stations.map((s, i) => `<button data-st="${i}"${i === r.st ? ' class="active"' : ''}>${esc(t(s.name))}</button>`).join('');
    this.$('.pz-list').innerHTML = r.station.tracks.map((x, i) => `<button data-tr="${i}"${i === r.index ? ' class="active"' : ''}>${esc(t(x.title))}</button>`).join('');
    const [a, b] = t(r.currentTitle()).split(' — ');
    this.$('.pz-now b').textContent = b || a; this.$('.pz-now span').textContent = b ? a : '';
    this.$('[data-r=toggle] path').setAttribute('d', r.playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4v16l13-8z');
    this.$('input').value = r.baseVol * 100;
    this._progress();
    const k = focus && ['st', 'tr'].find((x) => focus[x] !== undefined);   // the list was redrawn under the focus
    if (k) this.$(`[data-${k}="${focus[k]}"]`)?.focus({ preventScroll: true });
  }

  _progress() {
    const a = this.radio.audio;
    this.$('.pz-line i').style.width = `${a.duration ? (a.currentTime / a.duration) * 100 : 0}%`;
    this.$('.pz-line').dataset.time = `${mmss(a.currentTime)} / ${mmss(a.duration)}`;
  }

  _key(e) {
    if (!this.open || /^(F\d|KeyV|KeyB|KeyX|Bracket|Minus|Equal)/.test(e.code)) return;   // settings, graphics and radio keys work here too
    e.preventDefault(); e.stopImmediatePropagation();
    if (this.helpOpen()) { if (!e.repeat && /Escape|Enter/.test(e.code)) this.closeHelp(); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat && performance.now() - this.openedAt > 350) this.toggle(false);   // the Esc that freed the mouse may arrive as a key as well
      return;
    }
    const at = document.activeElement, inside = this.el.contains(at) && at.tagName === 'BUTTON';
    if (e.code === 'Enter' || e.code === 'Space') { if (!e.repeat && inside) at.click(); return; }
    const vis = (root) => [...root.querySelectorAll('button')].filter((b) => b.offsetParent);
    const side = { ArrowLeft: '.pz-menu', KeyA: '.pz-menu', ArrowRight: '.pz-radio', KeyD: '.pz-radio' }[e.code];
    const col = inside && at.closest('.pz-radio') ? '.pz-radio' : '.pz-menu';
    if (side) {
      const row = inside && at.closest('.pz-stations, .pz-ctl'), k = row ? vis(row) : [], j = k.indexOf(at) + (side === '.pz-radio' ? 1 : -1);
      if (row && k[j]) k[j].focus();
      else if (side !== col) (this.$(`${side} .active`)?.offsetParent ? this.$(`${side} .active`) : vis(this.$(side))[0])?.focus();
      return;
    }
    const step = { ArrowDown: 1, KeyS: 1, Tab: e.shiftKey ? -1 : 1, ArrowUp: -1, KeyW: -1 }[e.code];
    if (!step) return;
    const list = vis(e.code === 'Tab' ? this.el : this.$(col));
    list[(list.indexOf(at) + step + list.length) % list.length]?.focus();
  }
}
