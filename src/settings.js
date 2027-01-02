// One panel for the world (season, weather, time), sound, picture, mouse and hero.
// Mouse, touch or keyboard: V opens, ↑↓ pick a row, ←→ change it, V / Esc close. Every choice is saved.
import { t } from './i18n.js';

const KEY = 'bishkek_settings_v1';

export class Settings {
  // rows: { id, group, label, options: () => [[value, text]], get, set } or { id, group, label, range: true, get, set } (0..100)
  // open: the row shows its value on one button that opens a panel of its own (the garage); ←→ still go through the options
  constructor(rows, { onOpen, canOpen, summary }) {
    this.rows = rows; this.onOpen = onOpen; this.canOpen = canOpen; this.summary = summary;
    this.open = false; this.sel = 0; this.openedAt = 0;
    this.btn = document.getElementById('env-btn');
    this.el = document.createElement('div');
    this.el.id = 'settings'; this.el.className = 'hidden';
    this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', t('Настройки'));
    let html = `<div class="set-head"><b>${t('Настройки')}</b><button class="set-close" aria-label="${t('Закрыть')}">✕</button></div><div class="set-body">`, group = '';
    rows.forEach((r, i) => {
      if (r.group !== group) { group = r.group; html += `<div class="set-group">${t(group)}</div>`; }
      html += `<div class="set-row" data-i="${i}" data-id="${r.id}"><span class="set-label">${t(r.label)}</span><div class="set-ctl${r.wrap ? ' wrap' : ''}" role="group" aria-label="${t(r.label)}"></div></div>`;
    });
    this.el.innerHTML = `${html}</div><div class="set-foot"><kbd>↑</kbd><kbd>↓</kbd> ${t('строка')} · <kbd>←</kbd><kbd>→</kbd> ${t('изменить')} · <kbd>V</kbd> ${t('закрыть')}</div>`;
    document.body.appendChild(this.el);
    this.rowEls = [...this.el.querySelectorAll('.set-row')];
    this.btn.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); });
    this.el.addEventListener('click', (e) => {
      if (e.timeStamp - this.openedAt < 350) return;   // the tail of the tap that opened it: ✕ appears under the finger
      if (e.target.closest('.set-close')) { this.toggle(false); return; }
      const go = e.target.closest('button[data-open]'); if (go) { this.rows[Number(go.closest('.set-row').dataset.i)].open(); return; }
      const b = e.target.closest('button[data-val]');
      if (b) this._set(Number(b.closest('.set-row').dataset.i), b.dataset.val);
    });
    this.el.addEventListener('input', (e) => this._set(Number(e.target.closest('.set-row').dataset.i), Number(e.target.value)));
    document.addEventListener('pointerdown', (e) => {
      if (this.open && !this.el.contains(e.target) && !this.btn.contains(e.target) && !e.target.closest?.('[data-tap="KeyV"]')) this.toggle(false);
    });
    window.addEventListener('keydown', (e) => this._key(e), true);
  }

  load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* ignore */ }
    this.saved = s;
    for (const r of this.rows) {
      if (r.own || s[r.id] === undefined) continue;
      if (r.range ? Number.isFinite(s[r.id]) : r.options().some(([v]) => v === s[r.id])) r.set(s[r.id]);
    }
    this.sync();
  }

  _set(i, v) {
    const r = this.rows[i];
    this.sel = i;
    r.set(v);
    this.save(r.id);
    this.sync();
  }

  // the hotkeys change the same rows as the panel
  cycle(id, dir = 1) {
    const i = this.rows.findIndex((r) => r.id === id), r = this.rows[i], o = r.options();
    const k = (o.findIndex(([v]) => v === r.get()) + dir + o.length) % o.length;
    this._set(i, o[k][0]);
    return o[k][1];
  }

  choose(id, v) {
    const i = this.rows.findIndex((r) => r.id === id);
    this._set(i, v);
    return this.rows[i].options().find(([x]) => x === v)[1];
  }

  save(id) {
    const r = this.rows.find((x) => x.id === id);
    if (r.own) return;   // that module saves its own choice
    this.saved[id] = r.get();
    try { localStorage.setItem(KEY, JSON.stringify(this.saved)); } catch { /* ignore */ }
  }

  toggle(force) {
    const open = force !== undefined ? force : !this.open;
    if (open && !this.canOpen()) return;
    this.open = open;
    this.el.classList.toggle('hidden', !open);
    this.btn.setAttribute('aria-expanded', String(open));
    if (open) { this.openedAt = performance.now(); this.onOpen(); this.sync(); }
  }

  sync() {
    this.btn.textContent = t(this.summary());
    this.rows.forEach((r, i) => {
      const row = this.rowEls[i], ctl = row.lastElementChild, cur = r.get();
      row.classList.toggle('sel', i === this.sel);
      if (r.range) {
        if (!ctl.firstChild) ctl.innerHTML = `<input type="range" min="0" max="100" step="5" tabindex="-1" aria-label="${t(r.label)}"><output></output>`;
        ctl.firstChild.value = cur; ctl.lastChild.textContent = `${Math.round(cur)}%`;
        ctl.firstChild.style.setProperty('--v', `${cur}%`);
      } else if (r.open) {
        const txt = t(r.options().find(([v]) => v === cur)?.[1] || '');
        if (ctl.dataset.sig !== txt) { ctl.dataset.sig = txt; ctl.innerHTML = `<button data-open tabindex="-1">${txt} ›</button>`; }
      } else {
        const o = r.options(), sig = o.map((x) => x.join()).join('|');
        if (ctl.dataset.sig !== sig) {   // «Дождь» reads «Снегопад» in winter
          ctl.dataset.sig = sig;
          ctl.innerHTML = o.map(([v, txt]) => `<button data-val="${v}" tabindex="-1">${t(txt)}</button>`).join('');
        }
        for (const b of ctl.children) { const on = b.dataset.val === cur; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
      }
    });
  }

  _key(e) {
    if (!this.open || /^F\d/.test(e.code)) return;
    e.preventDefault(); e.stopImmediatePropagation();   // no driving, no hotkeys behind the panel
    const n = this.rows.length, r = this.rows[this.sel];
    if (e.code === 'KeyV' || e.code === 'Escape') { if (!e.repeat) this.toggle(false); return; }
    if (r.open && (e.code === 'Enter' || e.code === 'Space')) { if (!e.repeat) r.open(); return; }
    const dir = { ArrowRight: 1, KeyD: 1, Enter: 1, Space: 1, ArrowLeft: -1, KeyA: -1 }[e.code];
    if (dir) {
      if (r.range) this._set(this.sel, Math.max(0, Math.min(100, r.get() + dir * 5)));
      else this.cycle(r.id, dir);
      return;
    }
    const step = { ArrowDown: 1, KeyS: 1, Tab: e.shiftKey ? -1 : 1, ArrowUp: -1, KeyW: -1 }[e.code];
    if (step) {
      this.sel = (this.sel + step + n) % n;
      this.sync();
      this.rowEls[this.sel].scrollIntoView({ block: 'nearest' });
    }
  }
}
