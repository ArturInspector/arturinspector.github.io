import { t } from './i18n.js';
import { SPECS } from './carSpecs.js';

// The garage: every car of the game on one screen, by make, with a picture, its power, top speed and drive. U (the key of «Г») or the
// «Машина» row of the settings open it; a click or Enter takes the car and closes it. The fast ones also say where they stand in the city.
const TABS = [
  ['Lamborghini', ['huracan', 'aventador', 'veneno', 'centenario', 'sian', 'countach']],
  ['Гиперкары', ['chiron', 'veyron', 'p1', 'm720s', 'zonda']],
  ['Porsche и Audi', ['gt3', 'p930', 'r8', 'q7', 'audia4']],
  ['BMW', ['m3gtr', 'e46', 'm2', 'x6m']],
  ['Mercedes', ['amggt', 'g63', 'w212', 'w124']],
  ['Япония', ['supra', 'gtr', 'r34', 'rx7', 'nsx']],
  ['Америка', ['c8', 'challenger', 'mustang']],
  ['Город', ['camry70', 'fit2009', 'nexia', 'vaz2104', 'damas', 'tucson', 'marshrutka', 'bus']],
];
const PIC = '/web-assets/garage/';
// what the engine of the game gives: the peak of its torque curve, in horsepower
const power = (S) => Math.round(Math.max(...S.tq.map(([rpm, nm]) => rpm * nm)) / 7023 / 5) * 5;
const drive = (S) => (S.pull <= 0 ? 'задний привод' : S.pull >= 1 ? 'передний привод' : 'полный привод');

export class Garage {
  constructor({ ids, get, pick, where, canOpen, onOpen }) {
    Object.assign(this, { get, pick, where, canOpen, onOpen }); this.open = false; this.tab = 0; this.sel = 0; this.at = 0;
    const known = new Set(TABS.flatMap((x) => x[1])), rest = ids.filter((id) => !known.has(id));
    this.tabs = TABS.map(([label, list]) => [label, list.filter((id) => ids.includes(id))]).filter((x) => x[1].length); if (rest.length) this.tabs.push(['Другие', rest]);
    const el = this.el = document.createElement('div'); el.id = 'garage'; el.className = 'hidden'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Гараж'));
    el.innerHTML = `<div class="gar-head"><b>${t('Гараж')}</b><span class="gar-now"></span><button class="gar-x" aria-label="${t('Закрыть')}">✕</button></div>`
      + `<div class="gar-main"><div class="gar-tabs" role="tablist">${this.tabs.map(([label, list], i) => `<button role="tab" data-tab="${i}" tabindex="-1">${t(label)}<i>${list.length}</i></button>`).join('')}</div><div class="gar-grid"></div></div>`
      + `<div class="gar-foot"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> ${t('машина')} · <kbd>Tab</kbd> ${t('раздел')} · <kbd>Enter</kbd> ${t('взять')} · <kbd>U</kbd> ${t('закрыть')}</div>`;
    document.body.appendChild(el); this.grid = el.querySelector('.gar-grid'); this.now = el.querySelector('.gar-now'); this.tabEls = [...el.querySelectorAll('[data-tab]')];
    el.addEventListener('click', (e) => {
      if (Date.now() - this.at < 350) return;                  // the tail of the tap that opened it
      if (e.target.closest('.gar-x')) { this.toggle(false); return; }
      const tab = e.target.closest('[data-tab]'); if (tab) { this._tab(Number(tab.dataset.tab)); return; }
      const card = e.target.closest('[data-id]'); if (card) this._take(card.dataset.id);
    });
    document.addEventListener('pointerdown', (e) => { if (this.open && Date.now() - this.at > 350 && !el.contains(e.target)) this.toggle(false); });
    window.addEventListener('keydown', (e) => this._key(e), true);
  }

  toggle(on = !this.open) {
    if (on === this.open || (on && !this.canOpen())) return;
    this.open = on; this.el.classList.toggle('hidden', !on);
    if (!on) return;
    this.at = Date.now(); this.onOpen();
    const cur = this.get(), i = this.tabs.findIndex((x) => x[1].includes(cur)); this._tab(Math.max(0, i), cur);
  }

  _tab(i, cur = this.get()) {
    this.tab = (i + this.tabs.length) % this.tabs.length; const list = this.tabs[this.tab][1];
    this.tabEls.forEach((b, k) => { b.classList.toggle('active', k === this.tab); b.setAttribute('aria-selected', String(k === this.tab)); });
    this.grid.classList.toggle('many', list.length > 6);
    this.grid.innerHTML = list.map((id) => {
      const S = SPECS[id], at = this.where(id);
      return `<button class="gar-card" data-id="${id}" tabindex="-1"><span class="gar-pic"><img src="${PIC}${id}.webp" alt="" loading="lazy" onerror="this.remove()"></span><b>${t(S.name)}</b>`
        + `<span>${power(S)} ${t('л.с.')} · ${S.vmax} ${t('км/ч')} · ${t(drive(S))}</span>${at ? `<em>${t('Стоит в городе')}: ${t(at)}</em>` : ''}</button>`;
    }).join('');
    this.now.textContent = `${t('Сейчас')}: ${t(SPECS[cur]?.name || '')}`;
    this.sel = Math.max(0, list.indexOf(cur)); this._mark(cur);
  }

  _mark(cur = this.get()) { [...this.grid.children].forEach((c, k) => { c.classList.toggle('active', c.dataset.id === cur); c.classList.toggle('sel', k === this.sel); }); }

  _take(id) { this.toggle(false); this.pick(id); }

  _key(e) {
    if (!this.open || /^F\d/.test(e.code)) return;
    e.preventDefault(); e.stopImmediatePropagation();       // no driving, no hotkeys behind the panel
    if (e.code === 'KeyU' || e.code === 'Escape') { if (!e.repeat) this.toggle(false); return; }
    const list = this.tabs[this.tab][1], cols = Math.max(1, getComputedStyle(this.grid).gridTemplateColumns.split(' ').length);
    if (e.code === 'Tab' || e.code === 'KeyQ' || e.code === 'KeyE') { this._tab(this.tab + (e.shiftKey || e.code === 'KeyQ' ? -1 : 1)); return; }
    if (e.code === 'Enter' || e.code === 'Space') { if (!e.repeat) this._take(list[this.sel]); return; }
    const step = { ArrowRight: 1, KeyD: 1, ArrowLeft: -1, KeyA: -1, ArrowDown: cols, KeyS: cols, ArrowUp: -cols, KeyW: -cols }[e.code]; if (!step) return;
    const n = this.sel + step; if (n < 0 || n >= list.length) { if (Math.abs(step) === 1) this.sel = (n + list.length) % list.length; } else this.sel = n;
    this._mark(); this.grid.children[this.sel]?.scrollIntoView({ block: 'nearest' });
  }
}
