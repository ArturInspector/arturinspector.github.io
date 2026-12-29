import { DEBT_TOTAL, fmtMoney } from './config.js';
import { DeliverySystem, DeliveryState } from './delivery.js';
import { MOBILE } from './touch.js';

// Port of ChuyStory.gd: prologue + 6 chapters, 120 000 som debt to Beka,
// vehicle unlocks (courier moped -> Nexia -> Fit -> Camry); the game starts sitting on the moped, onboarding hints, ranks.
const SAVE_KEY = 'chuy_story_save_v1';

export const TIERS = [
  { name: 'мопед', pay: 1.0, dmin: 200, dmax: 650 },
  { name: 'Нексия «Ласточка»', pay: 1.5, dmin: 300, dmax: 900 },
  { name: 'Хонда Фит «Самурай»', pay: 1.9, dmin: 300, dmax: 1000 },
  { name: 'Камри «Комфорт+»', pay: 2.4, dmin: 350, dmax: 1100 },
];

export const CHAPTERS = [
  { title: 'Пролог. Первый день', tier: 0, intro: 'prologue_call', regular: 0, inst: 0,
    story: { pickup: 'Пловная', door: '', what: 'плов на двоих', start: 'prologue_order', on_pickup: 'prologue_pickup', on_drop: 'prologue_drop', pay: 450, relaxed: true },
    outro: 'prologue_done' },
  { title: 'Глава 1. На мопеде по Чуй', tier: 0, intro: 'ch1_intro', regular: 3, inst: 3000,
    story: { pickup: 'Пловная', door: 'ЦУМ «Айчүрөк»', what: 'плов для Беки', start: 'ch1_story_start', on_pickup: 'ch1_story_pickup', on_drop: 'ch1_story_drop', pay: 1500 },
    outro: 'ch1_pay' },
  { title: 'Глава 2. Ласточка', tier: 1, intro: 'ch2_intro', regular: 3, inst: 8000,
    story: { pickup: 'Советская столовая', door: 'Eurasia', what: 'манты, 100 шт', start: 'ch2_story_start', on_pickup: 'ch2_story_pickup', on_drop: 'ch2_story_drop', pay: 3000, tight: 0.85 },
    outro: 'ch2_pay' },
  { title: 'Глава 3. Не трясти', tier: 1, intro: 'ch3_intro', regular: 3, inst: 15000,
    story: { pickup: 'Ожак Кебаб', door: 'Ала-Тоо', what: 'посылка (шевелится)', start: 'ch3_story_start', on_pickup: 'ch3_story_pickup', mid: ['ch3_story_mid'], on_drop: 'ch3_story_drop', pay: 6000, mods: ['fragile'] },
    outro: 'ch3_pay' },
  { title: 'Глава 4. Свой Фит', tier: 2, intro: 'ch4_intro', regular: 3, inst: 24000,
    story: { pickup: 'Бегемот', door: 'Илбирс', what: 'трёхъярусный торт', start: 'ch4_story_start', on_pickup: 'ch4_story_pickup', on_drop: 'ch4_story_drop', on_crash: 'ch4_story_fail_bump', pay: 8000, mods: ['fragile'] },
    outro: 'ch4_pay' },
  { title: 'Глава 5. Белый дом', tier: 2, intro: 'ch5_intro', regular: 3, inst: 30000,
    story: { pickup: 'Шаурма без названия', door: 'Жогорку', what: 'шаурма «с секретом»', start: 'ch5_story_start', on_pickup: 'ch5_story_pickup', on_drop: 'ch5_story_drop', pay: 12000 },
    outro: 'ch5_pay' },
  { title: 'Глава 6. Комфорт+', tier: 3, intro: 'ch6_intro', regular: 2, inst: 40000,
    story: { pickup: 'Куранты', door: '', what: 'ужин для Беки', start: 'ch6_story_start', chain: 3, chain_scenes: ['ch6_story_mid', 'ch6_story_mid2'], on_drop: 'ch6_story_drop', pay: 10000 },
    outro: 'ch6_pay' },
];

const RANKS = [
  [0, 'Раб-стажёр'], [3, 'Раб 3-го класса'], [8, 'Раб 2-го класса'], [15, 'Раб 1-го класса'],
  [25, 'Старший раб'], [40, 'Раб месяца'], [60, 'Раб-легенда'], [100, 'Раб, освобождённый от выходных навсегда'],
];

const HINTS = MOBILE ? {
  first: 'Води левым пальцем. Плов ждёт в жёлтом круге',
  mount: 'Плов у тебя. Подойди к мопеду и нажми «Сесть»',
  ride: 'Вези плов по зелёной линии',
  tab: 'Заказ и чаты — в телефоне',
  car: 'Подойди к машине и нажми «Сесть»',
  drive: 'Води левым пальцем, тормоз справа',
} : {
  first: 'W — идти, мышь — смотреть. Плов ждёт в жёлтом круге',
  mount: 'Плов у тебя. Подойди к мопеду и нажми F',
  ride: 'W — газ · S — тормоз. Вези плов по зелёной линии',
  tab: 'Tab — твой телефон',
  car: 'Подойди к машине и нажми F',
  drive: 'W — газ · S — тормоз · Space — ручник · F — выйти',
};

const Phase = { INTRO: 0, REGULAR: 1, STORY: 2, PAY: 3, FREE: 4 };

export function rankOf(n) {
  let r = RANKS[0][1];
  for (const [k, name] of RANKS) if (n >= k) r = name;
  return r;
}

export class StoryDirector {
  constructor() {
    this.chapter = 0;
    this.phase = Phase.INTRO;
    this.regularDone = 0;
    this.debtPaid = 0;
    this.tier = 0;
    this.chainLeft = 0;
    this.freeDrive = false;
    this._waitingScene = '';
    this._midPlayed = 0;
    this._crashLine = false;
    this._hintStep = '';
    this._hintT = 0;
    this._tabHintDone = false;
    this._carHintDone = false;
    this._idleT = 0;
    this._lastX = 0;
    this._lastZ = 0;
    this._apaCount = 0;
    this._listeners = { hint: [], changed: [] };
  }

  on(ev, fn) { if (this._listeners[ev]) this._listeners[ev].push(fn); }
  _emit(ev, ...a) { (this._listeners[ev] || []).forEach((fn) => fn(...a)); }

  setup(nav, delivery, dialogue, player, freshSave = false, freeDrive = false) {
    this.nav = nav;
    this.delivery = delivery;
    this.dialogue = dialogue;
    this.player = player;
    this.freeDrive = freeDrive;
    if (freeDrive) {
      this.tier = 3;
      this.delivery.disabled = true;
      this._fresh = freshSave;
      return;
    }
    this._begin(freshSave);
  }

  // Сюжет по желанию: включается и выключается из телефона, прогресс лежит в сохранении
  startWork(fresh = false) {
    if (!this.freeDrive) return;
    this.freeDrive = false;
    this.delivery.disabled = false;
    if (fresh) this.delivery.reset();
    Object.assign(this, { chapter: 0, phase: Phase.INTRO, regularDone: 0, debtPaid: 0, tier: 0 });
    this._begin(fresh || this._fresh);
    this._fresh = false;
  }

  stopWork() {
    if (this.freeDrive) return;
    this.freeDrive = true;
    this._waitingScene = '';
    this._setHint('');
    this.delivery.abort();
    this.delivery.disabled = true;
    this.dialogue.clear();
  }

  static hasSave() { try { return Boolean(localStorage.getItem(SAVE_KEY)); } catch { return false; } }

  _begin(freshSave) {
    const { delivery, dialogue, player } = this;
    if (freshSave) {
      try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    } else {
      this._load();
    }

    if (!this._wired) this._wire(delivery, dialogue, player);
    this._applyTier();
    this._enterPhase(this.phase, true);
  }

  _wire(delivery, dialogue, player) {
    this._wired = true;
    delivery.on('started', (o) => this._onOrderStarted(o));
    delivery.on('picked', (o) => this._onPickedUp(o));
    delivery.on('delivered', (o, info) => this._onDelivered(o, info));
    delivery.on('failed', (o) => this._onFailed(o));
    delivery.on('crashed', (o) => this._onCrashed(o));
    dialogue.onSceneFinished((id) => this._onSceneFinished(id));
    player.onEnterCar(() => { if (!this.freeDrive) this._onEnteredCar(); });
    player.onEnterBike(() => { if (this._first() && delivery.state === DeliveryState.TO_DROPOFF) this._setHint('ride'); });
    player.onExitBike(() => { if (this._first() && delivery.state === DeliveryState.TO_DROPOFF) this._setHint('mount'); });
  }

  // the very first delivery: on foot at the cafe door, the moped stands by; one step on the screen at a time
  _first() { return !this.freeDrive && this.chapter === 0; }

  debtLeft() { return DEBT_TOTAL - this.debtPaid; }
  chapterData() { return CHAPTERS[Math.min(this.chapter, CHAPTERS.length - 1)]; }
  chapterTitle() { return this.freeDrive ? 'Свободная езда' : (this.phase === Phase.FREE ? 'Свободная смена' : this.chapterData().title); }
  nextPayment() { return this.phase === Phase.FREE ? 0 : this.chapterData().inst; }
  vehicleName() { return TIERS[this.tier].name; }
  carUnlocked() { return true; }

  _applyTier() {
    const t = TIERS[this.tier];
    this.delivery.payMult = t.pay;
    this.delivery.distMin = t.dmin;
    this.delivery.distMax = t.dmax;
    this._vars();
  }

  _vars(o = null) {
    const v = this.dialogue.vars;
    v.debt = fmtMoney(this.debtLeft());
    v.inst = fmtMoney(this.nextPayment());
    v.car = this.vehicleName();
    v.money = fmtMoney(this.delivery.money);
    if (o) {
      v.pickup = o.pickup.name;
      v.door = DeliverySystem.doorName(o.door);
      v.what = o.what;
      v.pay = fmtMoney(o.pay);
    }
  }

  _enterPhase(p, resumed = false) {
    this.phase = p;
    const ch = this.chapterData();
    if (p === Phase.INTRO) {
      this.delivery.auto = false;
      const newTier = { 2: 1, 4: 2, 6: 3 }[this.chapter] ?? this.tier;
      if (newTier !== this.tier && !resumed) this._bringCar();
      this.tier = newTier;
      this._applyTier();
      this.dialogue.play(ch.intro);
      if (this.chapter === 0) { this._enterPhase(Phase.STORY); return; }   // the plov does not wait for the end of the call
      this._waitingScene = ch.intro;
    } else if (p === Phase.REGULAR) {
      if (ch.regular <= this.regularDone) { this._enterPhase(Phase.STORY); return; }
      this.delivery.auto = true;
      this.delivery.waitTimer = resumed ? 3.0 : 1.5;
    } else if (p === Phase.STORY) {
      this.delivery.auto = false;
      this.chainLeft = ch.story.chain || 1;
      this._midPlayed = 0;
      this._crashLine = false;
      this._startStoryOrder();
    } else if (p === Phase.PAY) {
      this.delivery.auto = true;
      this._tryPay();
    } else {
      this.delivery.auto = true;
    }
    this._save();
    this._emit('changed');
  }

  _bringCar() {
    if (this.player.driving || !this.nav) return;
    const me = this.player.getFocusPosition();
    const d = this.nav.closestDriveNode(me.x, me.z);
    this.player.car.teleport(d.x, d.z, d.yaw);
  }

  _startStoryOrder() {
    const s = this.chapterData().story;
    const total = s.chain || 1;
    let pk = s.pickup && this.chainLeft === total ? this.delivery.findPickup(s.pickup) : null;
    let door = s.door ? this.delivery.findDoor(s.door) : null;
    if (this.chapter === 0) {
      pk = this.placeFirst?.() || this.delivery.pickups[0];   // main.js: puts him at the door of the nearest cafe
      let bd2 = Infinity;
      for (const dd of this.delivery.doors) {
        const dist = Math.hypot(dd.x - pk.x, dd.z - pk.z);
        if (dist < 90 || dist > 320) continue;
        const r = this.nav.closestDriveNode(dd.x, dd.z), cost = dist + Math.max(0, Math.hypot(r.x - dd.x, r.z - dd.z) - 14) * 12;   // a door on a street
        if (cost < bd2) { bd2 = cost; door = dd; }
      }
      if (!door) door = this.delivery.doors[0];
    }
    const o = this.delivery.makeOrder(pk, door, this.chainLeft === total ? s.what : '');
    o.story = `ch${this.chapter}`;
    o.mods = s.mods || [];
    if (s.tight) o.limit *= s.tight;
    if (s.relaxed) { o.limit = o.limit * 2 + 60; o.pickup_limit = 240; }
    if (this.chainLeft <= 1) o.pay = s.pay || o.pay;
    this._vars(o);
    this.delivery.startOrder(o);
  }

  _tryPay() {
    const inst = this.nextPayment();
    if (inst <= 0) { this._finishChapter(); return; }
    if (this.delivery.spend(inst)) {
      this.debtPaid += inst;
      this._vars();
      this._finishChapter();
    } else {
      this._vars();
      this.dialogue.bark('say_need_money');
    }
  }

  _finishChapter() {
    const ch = this.chapterData();
    if (ch.outro) { this._waitingScene = ch.outro; this.dialogue.play(ch.outro); }
    this.chapter++;
    this.regularDone = 0;
    if (this.chapter >= CHAPTERS.length) this.phase = Phase.FREE;
    else this.phase = Phase.INTRO;
    this._save();
    this._emit('changed');
  }

  _onSceneFinished(id) {
    if (id !== this._waitingScene) return;
    this._waitingScene = '';
    const ch = this.chapterData();
    if (this.phase === Phase.INTRO && id === ch.intro) {
      this._enterPhase(this.chapter === 0 ? Phase.STORY : Phase.REGULAR);
    } else if (this.phase === Phase.INTRO) {
      this._enterPhase(Phase.INTRO);
    }
  }

  _onOrderStarted(o) {
    this._vars(o);
    if (o.story) {
      const s = this.chapterData().story;
      const first = this.chainLeft === (s.chain || 1);
      if (first) this.dialogue.play(s.start);
      else if (s.chain_scenes) {
        const idx = (s.chain || 1) - this.chainLeft - 1;
        if (s.chain_scenes[idx]) this.dialogue.play(s.chain_scenes[idx]);
      }
    } else {
      this.dialogue.bark('push_new_order');
      for (const m of o.mods || []) this.dialogue.bark(`mod_${m}`);
    }
    if (this.chapter === 0) this._setHint('first');
    else if (!this._tabHintDone && this.chapter === 1) { this._tabHintDone = true; this._setHint('tab'); }
  }

  _onPickedUp(o) {
    this._vars(o);
    if (o.story) {
      const s = this.chapterData().story;
      if (this.chapter === 0) this.dialogue.clear();   // what is said belongs to what is done
      if (s.on_pickup && this.chainLeft === (s.chain || 1)) this.dialogue.play(s.on_pickup);
    } else {
      this.dialogue.bark('say_pickup');
    }
    if (this.chapter === 0) this._setHint(this.player.biking || this.player.driving ? 'ride' : 'mount');
  }

  _onDelivered(o, info) {
    this._vars(o);
    const before = rankOf(this.delivery.delivered - 1);
    const now = rankOf(this.delivery.delivered);
    if (now !== before) this.dialogue.say('Жанна', `Повышение! Теперь вы «${now}». Зарплата та же, гордость — больше.`);
    else if (this.delivery.delivered % 3 === 0) this.dialogue.bark('push_dark');

    if (!o.story) {
      if (info.damage > 0.35) this.dialogue.bark('say_drop_damaged');
      else if (info.speedShare < 0.15) this.dialogue.bark('say_drop_late');
      else this.dialogue.bark('say_drop');
      this._apaCount++;
      if (this._apaCount % 5 === 0) this.dialogue.bark('voice_apa');
      if (this.phase === Phase.REGULAR) {
        this.regularDone++;
        if (this.regularDone >= this.chapterData().regular) this._enterPhase(Phase.STORY);
      } else if (this.phase === Phase.PAY) {
        this._tryPay();
      }
      this._save();
      this._emit('changed');
      return;
    }

    const s = this.chapterData().story;
    this.chainLeft--;
    if (this.chainLeft > 0) { this._startStoryOrder(); return; }
    if (this.chapter === 0) this.dialogue.clear();
    if (s.on_drop) this.dialogue.play(s.on_drop);
    if (this.chapter === 0) {
      this._setHint('');
      this._waitingScene = '';
      this._finishChapter();
      return;
    }
    this._enterPhase(Phase.PAY);
  }

  _onFailed(o) {
    this.dialogue.bark('push_late', true);
    if (o.story) {
      setTimeout(() => {
        if (this.phase === Phase.STORY && this.delivery.state === DeliveryState.WAITING) {
          this.chainLeft = this.chapterData().story.chain || 1;
          this._startStoryOrder();
        }
      }, 6000);
    }
  }

  _onCrashed(o) {
    if (o.story) {
      const s = this.chapterData().story;
      if (s.on_crash && !this._crashLine) { this._crashLine = true; this.dialogue.play(s.on_crash); return; }
    }
    this.dialogue.bark('push_crash', true);
  }

  _onEnteredCar() {
    if (!this._carHintDone && this.tier > 0) {
      this._carHintDone = true;
      if (this.dialogue.hasScene('ch2_car_tutorial')) this.dialogue.play('ch2_car_tutorial');
      this._setHint('drive');
    }
  }

  _setHint(step) {
    this._hintStep = step;
    this._hintT = 0;
    this._emit('hint', HINTS[step] || '');
  }

  showTempHint(text) {
    this._emit('hint', text);
    this._hintStep = 'tab';
    this._hintT = 8.0;
  }

  update(dt) {
    if (this.freeDrive) return;
    this._hintT += dt;
    if ((this._hintStep === 'tab' || this._hintStep === 'drive') && this._hintT > 12) this._setHint('');
    if (this.phase === Phase.REGULAR && this.chapter === 2 && !this.player.driving && !this._carHintDone && !this._hintStep) {
      this._setHint('car');
    }
    const me = this.player.getFocusPosition();
    if (this.delivery.state !== DeliveryState.WAITING && Math.hypot(me.x - this._lastX, me.z - this._lastZ) < 0.05 && !this.dialogue.busy()) {
      this._idleT += dt;
      if (this._idleT > 45) { this._idleT = 0; this.dialogue.bark('push_idle'); }
    } else this._idleT = 0;

    if (this.delivery.state === DeliveryState.TO_DROPOFF && this.delivery.timeLeft < 20 && !this.delivery.order._hurried && !this.delivery.order.no_timer) {
      this.delivery.order._hurried = true;
      this.dialogue.bark('push_hurry', true);
    }
    if (this.phase === Phase.STORY && this.delivery.state === DeliveryState.TO_DROPOFF) {
      const mids = this.chapterData().story.mid || [];
      if (this._midPlayed < mids.length) {
        const tp = this.delivery.targetPos();
        if (tp && Math.hypot(me.x - tp[0], me.z - tp[2]) < this.delivery.order.dist * 0.55) {
          this.dialogue.play(mids[this._midPlayed++]);
        }
      }
    }
    this._lastX = me.x;
    this._lastZ = me.z;
  }

  _save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        chapter: this.chapter, phase: this.phase, regular: this.regularDone,
        paid: this.debtPaid, tier: this.tier, carHint: this._carHintDone, tabHint: this._tabHintDone,
      }));
    } catch { /* ignore */ }
  }

  _load() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!d) return;
      this.chapter = d.chapter || 0;
      this.phase = d.phase || 0;
      this.regularDone = d.regular || 0;
      this.debtPaid = d.paid || 0;
      this.tier = d.tier || 0;
      this._carHintDone = Boolean(d.carHint);
      this._tabHintDone = Boolean(d.tabHint);
      if (this.chapter >= CHAPTERS.length) this.phase = Phase.FREE;
    } catch { /* ignore */ }
  }
}
