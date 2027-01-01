import { LITE } from './phoneMem.js';
import { CITY_ALT, height, liftAt } from './terrain.js';
import * as THREE from 'three';
import { fmtMoney, DEBT_TOTAL } from './config.js';
import { DeliveryState } from './delivery.js';
import { rankOf } from './story.js';
import { MOBILE } from './touch.js';
import { face } from './faces.js';
import { t } from './i18n.js';

// «Жаднекс» всегда находит, за что удержать
const FEES = ['За грустное лицо', 'За хорошую погоду', 'За то, что дышал на еду', 'За лишний поворот', 'За слово «здрасьте»', 'За тень на дороге'];

// Layered minimal HUD + larger GTA-style radar with vehicle/landmark pins,
// dirty-checked DOM writes (zero layout thrash!), throttled Canvas2D redraw, and F4 Perf monitor.
const WHO = {
  Бека: { full: 'Бека Бакирович', col: '#f2614d' },
  Таалай: { full: 'Таалай (брат)', col: '#59a6ff' },
  Апа: { full: 'Апа', col: '#ff8cbf' },
  Жанна: { full: 'Жаднекс Еда · Жанна', col: '#ffcc00' },
  Нурик: { full: 'Нурик', col: '#ecece8' },
};

const LANDMARK_PINS = [
  { x: 12, z: -32, label: 'Ала-Тоо' },
  { x: 737, z: 117, label: 'Куранты' },
  { x: 890, z: 22, label: 'ЦУМ' },
];

const $ = (id) => document.getElementById(id);

function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export class HudSystem {
  constructor() {
    this.phoneOpen = false;
    this.tab = 0;
    this.bigMap = false;
    this.helpOpen = false;
    this.perfOpen = false;
    this.chats = [];
    this.unread = 0;
    this.mapImg = null;
    this._toastTimer = 0;
    this.phoneTaken = false;
    this.blips = [];
    this._mapTimer = 0;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this.fps = 0;
    this.frameMs = 0;
    this._cache = new Map();
    this._projV = new THREE.Vector3();
  }

  _setText(id, val) {
    if (this._cache.get(id) === val) return;
    this._cache.set(id, val);
    const el = $(id);
    if (el) el.textContent = t(val);
  }

  _setClass(id, cls) {
    const k = `cls:${id}`;
    if (this._cache.get(k) === cls) return;
    this._cache.set(k, cls);
    const el = $(id);
    if (el) el.className = cls;
  }

  _setBody(cls, on) {
    const k = `body:${cls}`;
    if (this._cache.get(k) === on) return;
    this._cache.set(k, on);
    document.body.classList.toggle(cls, on);
  }

  _setHidden(id, hide) {
    const k = `hid:${id}`;
    if (this._cache.get(k) === hide) return;
    this._cache.set(k, hide);
    const el = $(id);
    if (el) el.classList.toggle('hidden', hide);
  }

  setup(data, deps) {
    this.data = data;
    this.deps = deps;
    // minimap.png (2400x2400) covers data.context (2400x2400 m, 1 px = 1 m), NOT data.block (1466x500 m)!
    this.mapBounds = data.context || data.block;

    this.mapImg = new Image();
    this.mapImg.onload = () => this.forceDrawMap();
    this.mapImg.src = LITE && window.__PHONE__?.includes('/assets/chuy/minimap.png') ? '/assets/chuy/minimap.m.png' : '/assets/chuy/minimap.png';
    if (data.uptown_map) {
      this.map2 = { img: new Image(), rect: data.uptown_map.rect };
      this.map2.img.src = data.uptown_map.url;
    }

    const { dialogue, delivery, story, guide } = deps;
    dialogue.onLineStarted((line) => this._onLine(line));
    dialogue.onLineEnded(() => $('sub-box').classList.add('hidden'));

    delivery.on('toast', (msg) => this.showToast(msg));
    delivery.on('delivered', (o, info) => { this.showReceipt(info); this.banner('Довёз', `+${fmtMoney(info.pay)} сом`, '', 2.6); });
    delivery.on('failed', () => this.banner('Уят болду', 'Не успел. Заказ сгорел.', 'bad', 3.2));
    const chapter = () => {
      if (story.freeDrive) return;
      const title = story.chapterTitle();
      if (title === this._chapter) return;
      this._chapter = title;
      const [a, b] = title.split('. ');
      this.banner(b || a, b ? a : '', 'chapter', 3.5);
    };
    story.on('changed', chapter);
    chapter();
    $('chat-list').dataset.empty = t('Пока никто не писал. Наслаждайся.');
    $('d-face').innerHTML = face('Бека');
    story.on('hint', (text) => {
      if (text) {
        this._setText('hint-box', text);
        this._setHidden('hint-box', false);
      } else {
        this._setHidden('hint-box', true);
      }
    });

    document.querySelectorAll('.phone-tabs [data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.setTab(Number(btn.dataset.tab)));
    });
    $('phone-close').addEventListener('click', () => this.togglePhone());
    $('phone-settings').addEventListener('click', () => { this.togglePhone(); deps.openSettings?.(); });
    $('btn-help-close').addEventListener('click', () => this.toggleHelp(false));
  }

  show() { $('hud').classList.remove('hidden'); document.body.classList.add('playing'); }

  // Титр на весь экран: kind = '' (удача), 'bad' (уят), 'chapter'
  banner(title, sub = '', kind = '', dur = 3) {
    const el = $('banner');
    el.className = 'hidden'; void el.offsetWidth;
    el.className = kind;
    el.innerHTML = `<b>${this._esc(t(title))}</b>${sub ? `<span>${this._esc(t(sub))}</span>` : ''}`;
    this._bannerTimer = dur;
  }

  showToast(msg, dur = 3.0) {
    this._setText('toast-box', msg);
    this._setHidden('toast-box', false);
    this._toastTimer = dur;
  }

  // Чек: на руки ровно info.pay, остальное сервис «удержал»
  showReceipt({ pay }) {
    const joke = 19 + (pay % 5) * 10, gross = Math.ceil((pay + joke) / 0.65);
    const rows = [['Клиент заплатил', gross], ['Комиссия', -(gross - pay - joke)], [FEES[this.deps.delivery.delivered % FEES.length], -joke], ['Тебе', pay]];
    $('receipt').innerHTML = rows.map(([a, n]) => `<div><span>${t(a)}</span><span>${n < 0 ? '−' : ''}${t(`${fmtMoney(Math.abs(n))} сом`)}</span></div>`).join('');
    this._setHidden('receipt', false);
  }

  setPhoneTaken(on) {
    if (on && this.phoneOpen) this.togglePhone();
    this.phoneTaken = on;
    if (on) { this._cache.delete('taken-s'); $('taken').innerHTML = `${face('Апа')}<b id="taken-s"></b>`; this.banner('Уят болду', 'Апа забрала телефон', 'bad', 3.2); }
    document.body.classList.toggle('no-phone', on);
  }

  togglePerf() {
    this.perfOpen = !this.perfOpen;
    $('perf-box').classList.toggle('hidden', !this.perfOpen);
    if (this.perfOpen && this.deps?.look) this._refreshPerf();
  }

  _refreshPerf() {
    const look = this.deps.look;
    const p = look.perf;
    const heap = performance.memory ? `${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'n/a';
    this._setText('perf-box',
      `FPS     ${String(this.fps).padStart(3)} (${this.frameMs.toFixed(1)} ms)\n` +
      `Scene   ${p.draws} draws · ${(p.tris / 1000).toFixed(0)}k tris\n` +
      `Frame   ${p.totalDraws} draws · ${(p.totalTris / 1000).toFixed(0)}k tris\n` +
      `GPU mem ${p.geometries} geos · ${p.textures} tex\n` +
      `JS heap ${heap} · ${look.highQuality ? 'HIGH' : 'FAST'}`
    );
  }

  togglePhone() {
    if (this.noPhone && !this.phoneOpen) return;   // a race is on
    if (this.phoneTaken) { this.showToast('Телефон у апы. Жди.', 2); return; }
    this.phoneOpen = !this.phoneOpen;
    document.body.classList.toggle('phone-open', this.phoneOpen);
    $('phone').classList.toggle('hidden', !this.phoneOpen);
    if (this.phoneOpen) {
      this.forceDrawMap();
      if (this.tab === 1) {
        this.unread = 0;
        $('unread-badge').classList.add('hidden');
      }
      if (document.pointerLockElement) document.exitPointerLock();
    }
  }

  // свободная прогулка: места и работа; на работе: заказ, чаты, долг
  setMode(work) {
    this._chapter = null;
    this._setHidden('receipt', true);
    this._setText('p-app', work ? 'Жаднекс Еда' : 'Телефон');
    this.setTab(work ? 0 : 3);
  }

  stepTab(d) {
    const tabs = this.deps.story.freeDrive ? [3, 4] : [0, 1, 2];
    this.setTab(tabs[(tabs.indexOf(this.tab) + d + tabs.length) % tabs.length]);
  }

  setTab(i) {
    this.tab = i;
    document.querySelectorAll('.phone-tabs [data-tab]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.tab) === this.tab);
    });
    for (let k = 0; k < 5; k++) $(`phone-page-${k}`).classList.toggle('hidden', k !== this.tab);
    if (this.tab === 0) this.forceDrawMap();
    if (this.tab === 1) { this.unread = 0; $('unread-badge').classList.add('hidden'); }
  }

  toggleBigMap() {
    this.bigMap = !this.bigMap;
    $('mini-frame').classList.toggle('big', this.bigMap);
    this.forceDrawMap();
  }

  toggleHelp(force) {
    this.helpOpen = force !== undefined ? force : !this.helpOpen;
    $('help-modal').classList.toggle('hidden', !this.helpOpen);
    if (this.helpOpen && document.pointerLockElement) document.exitPointerLock();
  }

  _onLine(line) {
    const info = WHO[line.who] || { full: line.who || 'Бишкек', col: '#ffcc00' };
    if (line.ch === 'push') {
      const box = $('push-box');
      const card = document.createElement('div');
      card.className = 'push-card';
      card.innerHTML = `<div class="push-icon">${t('Ж')}</div><div>${this._esc(t(line.text))}</div>`;
      box.appendChild(card);
      while (box.children.length > 1) box.firstElementChild.remove();
      setTimeout(() => card.remove(), 4000);
    } else {
      $('sub-head').textContent = t(line.ch === 'call' ? `${info.full}, звонок` : (line.ch === 'voice' ? `${info.full}, голосовое` : info.full));
      $('sub-head').style.color = info.col;
      $('sub-face').innerHTML = face(line.who);
      $('sub-text').textContent = t(line.text);
      $('sub-box').classList.remove('hidden');
    }
    this.chats.push({ id: line.who, who: t(info.full), col: info.col, text: t(line.text) });
    if (this.chats.length > 40) this.chats.shift();
    this._renderChats();
    if (!this.phoneOpen || this.tab !== 1) {
      this.unread++;
      $('unread-badge').textContent = String(this.unread);
      $('unread-badge').classList.remove('hidden');
    }
  }

  _esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  _renderChats() {
    const el = $('chat-list');
    el.innerHTML = this.chats.slice(-20).reverse().map((c) => (
      c.id === 'Нурик' ? `<div class="chat-item me"><div>${this._esc(c.text)}</div></div>`
        : `<div class="chat-item">${face(c.id)}<div><div class="chat-who">${this._esc(c.who)}</div>${this._esc(c.text)}</div></div>`
    )).join('');
  }

  forceDrawMap() {
    if (!this.deps) return;
    this._drawMap($('minimap-canvas'), true);
    if (this.phoneOpen && this.tab === 0) this._drawMap($('phone-map-canvas'), false);
  }

  update(dt) {
    const { delivery, story, guide, player, car, bike, dialogue, nearestStreet, look } = this.deps;
    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) this._setHidden('toast-box', true);
    }

    if (this._bannerTimer > 0 && (this._bannerTimer -= dt) <= 0) $('banner').className = 'hidden';
    this._setBody('working', !story.freeDrive); this._setBody('first-steps', story._first());
    this._setBody('talking', Boolean(dialogue.current));
    this._setBody('riding', player.driving || player.biking);

    // FPS + Frame time telemetry (updated 2x/sec; shown ONLY when user toggles F4!)
    this._fpsFrames++;
    this._fpsAccum += dt;
    if (this._fpsAccum >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAccum);
      this.frameMs = (this._fpsAccum / Math.max(1, this._fpsFrames)) * 1000;
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      if (this.perfOpen) this._refreshPerf();
    }

    // Layer 1: Top-left minimal wallet + slim debt bar
    this._setText('lbl-wallet', `${fmtMoney(delivery.money)} сом`);
    if (this.phoneTaken) this._setText('taken-s', `${Math.ceil(this.deps.mom?.taken || 0)} с`);
    this._setText('lbl-debt-mini', `${fmtMoney(story.debtLeft())}`);
    this._setText('lbl-chapter', story.chapterTitle());
    const debtPct = `${Math.min(100, (story.debtPaid / DEBT_TOTAL) * 100).toFixed(1)}%`;
    if (this._cache.get('debtPct') !== debtPct) {
      this._cache.set('debtPct', debtPct);
      $('wallet-debt-bar').style.width = debtPct;
    }

    // Layer 1: Top-center contextual order pill
    let orderPct = 0;
    if (delivery.disabled) {
      this._setClass('order-strip', 'idle');
      this._setText('strip-chip', '');
      this._setText('strip-place', guide.goal?.label || '');
      this._setText('strip-dist', '');
      this._setText('strip-timer', '');
      this._setText('strip-pay', '');
    } else if (delivery.state === DeliveryState.WAITING) {
      this._setClass('order-strip', 'idle');
      this._setClass('strip-chip', '');
      const call = dialogue.current?.ch === 'call';
      this._setText('strip-chip', call ? 'Звонок' : '');
      this._setText('strip-place', call ? `${dialogue.current.who}${MOBILE ? '' : ' · Enter — дальше'}` : 'Ждём заказ');
      this._setText('strip-dist', '');
      this._setText('strip-timer', '');
      this._setText('strip-pay', '');
      this._setClass('p-chip', 'chip-muted');
      this._setText('p-chip', 'Свободен');
      this._setText('p-place', 'Ждём заказ…');
      this._setText('p-what', 'Заказ придёт сам');
      this._setText('p-mods', '');
      this._setText('p-timer', '--:--');
      this._setText('p-dist', '—');
      this._setText('p-pay', '—');
    } else {
      const isPick = delivery.state === DeliveryState.TO_PICKUP;
      const cls = isPick ? 'pickup' : 'dropoff';
      const label = isPick ? 'Забери' : 'Отвези';
      const place = delivery.targetName();
      const dist = `${Math.round(guide.remaining)} м`;
      const tm = fmtTime(delivery.timeLeft);
      const pay = `${fmtMoney(delivery.order.pay)} сом`;
      orderPct = Math.max(0, Math.min(100, (delivery.timeLeft / Math.max(1, delivery.timeTotal)) * 100));

      this._setClass('order-strip', cls);
      this._setClass('strip-chip', cls);
      this._setText('strip-chip', label);
      this._setText('strip-place', place);
      this._setText('strip-dist', dist);
      this._setText('strip-timer', tm);
      this._setClass('strip-timer', delivery.timeLeft < 20 ? 'urgent' : '');
      this._setText('strip-pay', pay);

      if (this.phoneOpen) {
        this._setClass('p-chip', `chip-muted ${cls}`);
        this._setText('p-chip', label);
        this._setText('p-place', place);
        this._setText('p-what', delivery.order.what);
        const modMap = { fragile: 'Хрупкое', hot: 'Горячее (+30%)', lift: 'Лифт сломан' };
        this._setText('p-mods', (delivery.order.mods || []).map((m) => modMap[m] || m).join(' · '));
        this._setText('p-timer', tm);
        this._setText('p-dist', dist);
        this._setText('p-pay', pay);
        $('p-bar').style.width = `${orderPct.toFixed(1)}%`;
      }
    }
    const barEl = $('mini-progress-bar');
    const bw = `${orderPct.toFixed(1)}%`;
    if (this._cache.get('miniBar') !== bw) {
      this._cache.set('miniBar', bw);
      barEl.style.width = bw;
      const ring = $('mini-frame').style;
      ring.setProperty('--pct', bw);
      ring.setProperty('--ring', !delivery.order ? 'var(--ink)' : delivery.timeLeft < 20 ? 'var(--red)' : delivery.state === DeliveryState.TO_PICKUP ? 'var(--yellow)' : '#35b45a');
    }

    // Turn indicator
    this._setBody('guided', Boolean(guide.goal && delivery.disabled));
    if (guide.route.length > 1 && guide.turn.dir !== 0) {
      this._setHidden('turn-row', false);
      this._setText('turn-arrow', guide.turn.dir > 0 ? '↱' : '↰');
      this._setText('turn-label', `${Math.round(guide.turn.dist)} м`);
    } else {
      this._setHidden('turn-row', true);
    }

    // Diegetic world-space target waypoint pin (projected 3D -> screen)
    const pinEl = $('target-pin');
    const tp = delivery.disabled ? guide.goal?.pos : delivery.targetPos();
    if (pinEl && tp && player.camera) {
      this._projV.set(tp[0], tp[1] + 3.0 + liftAt(tp[0], tp[2]), tp[2]).project(player.camera);
      if (this._projV.z >= -1 && this._projV.z <= 1) {
        const sx = Math.max(40, Math.min(window.innerWidth - 44, (this._projV.x * 0.5 + 0.5) * window.innerWidth));
        let sy = Math.max(92, Math.min(window.innerHeight - 60, (-this._projV.y * 0.5 + 0.5) * window.innerHeight));
        if (sx > window.innerWidth - 280 && sy > window.innerHeight - 130) sy = window.innerHeight - 130;
        pinEl.style.left = `${sx.toFixed(1)}px`;
        pinEl.style.top = `${sy.toFixed(1)}px`;
        this._setClass('target-pin', !delivery.disabled && delivery.state === DeliveryState.TO_DROPOFF ? 'dropoff' : '');
        this._setText('target-pin-dist', `${Math.round(guide.remaining)} м`);
        this._setHidden('target-pin', false);
      } else {
        this._setHidden('target-pin', true);
      }
    } else if (pinEl) {
      this._setHidden('target-pin', true);
    }

    // Street + contextual vehicle speed + smart keycap prompt (bike always unlocked!)
    const me = player.getFocusPosition();
    const up = height(me.x, me.z);   // in the hills: metres above sea level next to the street
    this._setText('mini-street', (nearestStreet(me.x, me.z) || 'центр Бишкека') + (up > 8 ? ` · ${Math.round(CITY_ALT + up)} м` : ''));

    if (player.driving) {
      this._setHidden('speed-box', false);
      this._setText('speed-val', String(Math.round(Math.abs(car.getSpeedKmh()))));
      this._setText('speed-mode', 'CAMRY');
      this._setHidden('lbl-prompt', true);
    } else if (player.biking && bike) {
      this._setHidden('speed-box', false);
      this._setText('speed-val', String(Math.round(Math.abs(bike.getSpeedKmh()))));
      this._setText('speed-mode', 'СКУТЕР');
      this._setHidden('lbl-prompt', true);
    } else {
      this._setHidden('speed-box', true);
      const dBike = bike ? Math.hypot(me.x - bike.position.x, me.z - bike.position.z) : Infinity;
      const dCar = car.dead ? 1e9 : Math.hypot(me.x - car.position.x, me.z - car.position.z), hint = this.theft?.hint(), tip = this.tip?.();
      if (story._hintStep === 'first') this._setHidden('lbl-prompt', true);   // the plov first, then the moped
      else if (this.theft?.act) this._setHidden('lbl-prompt', true);
      else if (hint) {      // somebody else's car is nearer (theft.js)
        this._setText('lbl-prompt', MOBILE ? hint.replace('F — ', '').replace(/^./, (q) => q.toUpperCase()) : hint);
        this._setHidden('lbl-prompt', false);
      } else if (tip) {     // a stall with food at hand (snacks.js)
        this._setText('lbl-prompt', MOBILE ? tip.replace('E — ', '').replace(/^./, (q) => q.toUpperCase()) : tip);
        this._setHidden('lbl-prompt', false);
      } else if (dBike < 2.8 && dBike <= dCar) {
        this._setText('lbl-prompt', MOBILE ? 'Нажми «Сесть»' : 'F — сесть на мопед');
        this._setHidden('lbl-prompt', false);
      } else if (dCar < 3.8) {
        this._setText('lbl-prompt', MOBILE ? 'Нажми «Сесть»' : 'F — сесть в машину');
        this._setHidden('lbl-prompt', false);
      } else {
        this._setHidden('lbl-prompt', true);
      }
    }

    this._setBody('can-f', player.driving || player.biking || !$('lbl-prompt').classList.contains('hidden'));
    this._setBody('can-e', !player.driving && !player.biking && Boolean(this.canHit?.()));
    this._setBody('can-buy', Boolean(this.buying?.()));      // the same button, another word on it

    // Layer 3 phone updates (only when phone is open!)
    if (this.phoneOpen) {
      this._setText('p-clock', look.evening ? '20:42' : '15:30');
      this._setText('p-role', rankOf(delivery.delivered));
      this._setText('p-rating', `${delivery.rating().toFixed(1)}★`);
      const envTag = look.snow > 0.35 ? 'Снег' : (look.wetness > 0.45 ? 'Дождь' : 'Сухо');
      const smogTag = look.smog > 0.7 ? ' · AQI 340' : (look.smog > 0.2 ? ' · AQI 165' : '');
      this._setText('p-weather', `${envTag}${smogTag} · ${look.evening ? 'вечер' : 'день'}`);
      this._setText('p-shift', `${delivery.delivered} доставок · ×${delivery.streakMult().toFixed(1)}`);
      this._setText('d-debt', `${fmtMoney(story.debtLeft())} сом`);
      $('d-bar').style.width = `${Math.min(100, (story.debtPaid / DEBT_TOTAL) * 100)}%`;
      this._setText('d-next', `${fmtMoney(story.nextPayment())} сом`);
      this._setText('d-wallet', `${fmtMoney(delivery.money)} сом`);
      this._setText('d-car', player.biking ? 'мопед курьера' : story.vehicleName());
      this._setText('d-chapter', story.chapterTitle());
    }

    // Throttled radar redraw (~14 Hz) so Canvas2D stays effortless
    this._mapTimer -= dt;
    if (this._mapTimer <= 0) {
      this._mapTimer = 0.07;
      this._drawMap($('minimap-canvas'), true);
      if (this.phoneOpen && this.tab === 0) this._drawMap($('phone-map-canvas'), false);
    }
  }

  _drawMap(canvas, isRadar) {
    if (!canvas || !this.mapImg || !this.mapImg.complete || !this.mapImg.naturalWidth) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const { player, car, bike, delivery, guide } = this.deps;
    const me = player.getFocusPosition();
    const { x0, x1, z0, z1 } = this.mapBounds;
    const iw = this.mapImg.naturalWidth, ih = this.mapImg.naturalHeight;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#151d17';
    ctx.fillRect(0, 0, W, H);

    const spanM = isRadar ? (this.bigMap ? 260 : 155) : 310;
    const scale = W / (spanM * 2);
    // Heading-up radar (camera forward = UP on screen, matching GTA V & Godot ChuyHud.gd)!
    const camYaw = isRadar ? (player.camYaw ?? 0) : 0;
    const cs = Math.cos(camYaw), sn = Math.sin(camYaw);
    const toPx = (x, z) => {
      const rx = (x - me.x) * scale;
      const rz = (z - me.z) * scale;
      return [W * 0.5 + rx * cs - rz * sn, H * 0.5 + rx * sn + rz * cs];
    };

    // Map raster (rotated smoothly for heading-up radar!)
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    if (isRadar) ctx.rotate(camYaw);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(
      this.mapImg, 0, 0, iw, ih,
      (x0 - me.x) * scale, (z0 - me.z) * scale,
      (x1 - x0) * scale, (z1 - z0) * scale,
    );
    if (this.map2?.img.naturalWidth) {
      const [a0, b0, a1, b1] = this.map2.rect;
      ctx.drawImage(this.map2.img, (a0 - me.x) * scale, (b0 - me.z) * scale, (a1 - a0) * scale, (b1 - b0) * scale);
    }
    const gorge = this.data?.uptown_map?.road;      // the mountain road has no map image: draw its line
    if (gorge && me.z > 6800) {
      ctx.beginPath();
      for (let i = 0; i < gorge.length; i++) ctx[i ? 'lineTo' : 'moveTo']((gorge[i][0] - me.x) * scale, (gorge[i][1] - me.z) * scale);
      ctx.strokeStyle = '#6d7681'; ctx.lineWidth = Math.max(2, 9 * scale); ctx.stroke();
    }
    ctx.globalAlpha = 1.0;
    ctx.restore();

    // Subtle dark-cool GTA tint over map raster for sharp route readability
    ctx.fillStyle = 'rgba(10, 14, 18, 0.22)';
    ctx.fillRect(0, 0, W, H);

    // where they look for him: out of sight he only has to stay out of it (police.js)
    if (this.zone) {
      const [zx, zy] = toPx(this.zone.x, this.zone.z); ctx.beginPath(); ctx.arc(zx, zy, this.zone.r * scale, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(70, 130, 255, ${0.2 + 0.08 * Math.sin(performance.now() / 180)})`; ctx.fill(); ctx.strokeStyle = 'rgba(120, 170, 255, 0.8)'; ctx.lineWidth = 3; ctx.stroke();
    }

    // Route polyline with dark casing
    if (guide.route.length > 1) {
      ctx.beginPath();
      const [sx, sy] = toPx(guide.route[0][0], guide.route[0][1]);
      ctx.moveTo(sx, sy);
      for (let i = 1; i < guide.route.length; i++) {
        const [px, py] = toPx(guide.route[i][0], guide.route[i][1]);
        ctx.lineTo(px, py);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = isRadar ? 10 : 7;
      ctx.stroke();
      ctx.strokeStyle = delivery.disabled || delivery.state === DeliveryState.TO_PICKUP ? '#f5c828' : '#4ee87a';
      ctx.lineWidth = isRadar ? 6 : 4;
      ctx.stroke();
    }

    // Landmark pins
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    for (const lm of LANDMARK_PINS) {
      const [lx, ly] = toPx(lm.x, lm.z);
      if (lx < 36 || lx > W - 36 || ly < 22 || ly > H - 28) continue;
      ctx.fillStyle = 'rgba(15, 18, 24, 0.8)';
      ctx.beginPath(); ctx.arc(lx, ly, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e6eaf0';
      ctx.fillText(t(lm.label), lx, ly - 8);
    }

    // Courier Bike pin (yellow diamond — always visible when not riding!)
    if (bike && !player.biking) {
      const [bx, by] = toPx(bike.position.x, bike.position.z);
      if (bx > 8 && bx < W - 8 && by > 8 && by < H - 8) {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI * 0.25);
        ctx.fillStyle = '#f5c828';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2;
        ctx.fillRect(-5, -5, 10, 10);
        ctx.strokeRect(-5, -5, 10, 10);
        ctx.restore();
      }
    }
    // Player Camry pin (white square — always visible when not driving!)
    if (car && !player.driving) {
      const [cx, cy] = toPx(car.position.x, car.position.z);
      if (cx > 8 && cx < W - 8 && cy > 8 && cy < H - 8) {
        ctx.fillStyle = '#e8eef5';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2;
        ctx.fillRect(cx - 5.5, cy - 5.5, 11, 11);
        ctx.strokeRect(cx - 5.5, cy - 5.5, 11, 11);
      }
    }

    // police, the wedding, the runaway ram
    for (const b of this.blips) {
      const [bx, by] = toPx(b.x, b.z);
      if (Math.hypot(bx - W / 2, by - H / 2) > W / 2 - 8) continue;
      ctx.fillStyle = b.c; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      if (b.icon) { ctx.font = '800 17px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.beginPath(); ctx.arc(bx, by, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; ctx.fillText(b.icon, bx, by + 1); ctx.textBaseline = 'alphabetic'; continue; }
      ctx.beginPath(); ctx.arc(bx, by, b.big ? 9 : 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Active target marker (clamped to radar edge if off-screen!)
    const tp = delivery.targetPos();
    if (tp && !delivery.disabled) {
      let [tx, ty] = toPx(tp[0], tp[2]);
      const pad = 14;
      if (isRadar) {   // круглый радар: цель за краем прижимаем к окружности
        const dx = tx - W / 2, dy = ty - H / 2, d = Math.hypot(dx, dy), R = W / 2 - pad - 4;
        if (d > R) { tx = W / 2 + (dx * R) / d; ty = H / 2 + (dy * R) / d; }
      }
      tx = Math.max(pad, Math.min(W - pad, tx));
      ty = Math.max(pad, Math.min(H - pad - 10, ty));
      const col = delivery.state === DeliveryState.TO_PICKUP ? '#f5c828' : '#4ee87a';
      ctx.beginPath(); ctx.arc(tx, ty, 11, 0, Math.PI * 2);
      ctx.fillStyle = delivery.state === DeliveryState.TO_PICKUP ? 'rgba(245,200,40,0.28)' : 'rgba(78,232,122,0.28)';
      ctx.fill();
      ctx.beginPath(); ctx.arc(tx, ty, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#0d0d10'; ctx.stroke();
    }

    // Player heading cone + crisp chevron (points along heading relative to heading-up radar!)
    const yaw = player.getFocusYaw();
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.rotate(isRadar ? (camYaw - yaw + Math.PI) : (Math.PI - yaw));
    const cone = ctx.createRadialGradient(0, 0, 4, 0, 0, 48);
    cone.addColorStop(0, 'rgba(255,255,255,0.28)');
    cone.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = cone;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 48, -Math.PI * 0.72, -Math.PI * 0.28); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#0d1016'; ctx.stroke();
    ctx.restore();
  }
}
