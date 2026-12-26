import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SIDEWALK_Y, clamp } from './config.js';
import { createMarkerColumnMaterial } from './shaders.js';

// Port of ChuyDelivery.gd: pickup -> dropoff courier loop with som pay, tips, streak, damage,
// pulsing ring/column marker, waiting Xbot client, and localStorage persistence.
export const DeliveryState = { WAITING: 0, TO_PICKUP: 1, TO_DROPOFF: 2 };
const SAVE_KEY = 'chuy_courier_save_v1';

const ITEMS = [
  '2 самсы и чай', 'лагман', 'шаурма и айран', 'плов на двоих', 'манты, 10 шт',
  'пицца', 'бешбармак', 'чучвара', 'куурдак', 'ганфан', 'шорпо',
  'боорсоки к чаю', 'гамбургер и кола', 'суши «Филадельфия»',
];
const PLACE_NAMES = {
  fast_food: 'Шаурма без названия', cafe: 'Кафешка без вывески', restaurant: 'Ресторан «Той-Той»',
  bar: 'Бар «Последний»', convenience: 'Ночник «24/7»', supermarket: 'Магазин «Береке»',
  KFC: 'Кура Фрайд Чуй', Domino: 'Домино-Шмомино', 'Coffee Like': 'Кофе Лайк-Шмайк',
  Globus: 'Глобус-Шмобус', 'NY Pizza': 'Пицца Нью-Йорк-Кочкор',
};
const NOT_FOOD = new Set(['SPORT SHOP.KG']);

export class DeliverySystem {
  constructor(scene, physics, nav, sharedUniforms) {
    this.scene = scene;
    this.physics = physics;
    this.nav = nav;
    this.shared = sharedUniforms;

    this.state = DeliveryState.WAITING;
    this.pickups = [];
    this.doors = [];
    this.player = null;
    this.money = 0;
    this.delivered = 0;
    this.failed = 0;
    this.ratings = [];
    this.streak = 0;
    this.order = null;
    this.timeLeft = 0;
    this.timeTotal = 1;
    this.waitTimer = 2.5;
    this.damage = 0;
    this.auto = true;
    this.payMult = 1.0;
    this.distMin = 120;
    this.distMax = 450;
    this.modChance = 0.35;
    this.disabled = false;

    this._crashCd = 0;
    this.marker = null;
    this.colMat = null;
    this.ringMat = null;
    this.client = null;
    this._listeners = { started: [], picked: [], delivered: [], failed: [], crashed: [], bump: [], toast: [], hud: [] };
  }

  on(ev, fn) { if (this._listeners[ev]) this._listeners[ev].push(fn); }
  _emit(ev, ...a) { (this._listeners[ev] || []).forEach((fn) => fn(...a)); }

  static doorName(d) {
    return d.name || `подъезд, ${d.levels || 5} эт. дом`;
  }

  // the point outside the building, moved off planters, parked cars and fences
  _reachable(x, z) {
    let [px, pz] = this.physics.snapOutside(x, z);
    const free = (a, b) => { const c = this.physics.resolveCircle(a, b, 0.8); return Math.hypot(c.x - a, c.z - b) < 0.05; };
    if (free(px, pz)) return [px, pz];
    for (let r = 0.7; r <= 14; r += 0.7) {
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2, qx = px + Math.cos(a) * r, qz = pz + Math.sin(a) * r;
        if (free(qx, qz)) return [qx, qz];
      }
    }
    return [px, pz];
  }

  async setup(data, player, freshSave = false) {
    this.player = player;
    if (freshSave) {
      try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    } else {
      this._load();
    }

    for (const p of data.pickups || []) {
      if (NOT_FOOD.has(String(p.name))) continue;
      const [sx, sz] = this._reachable(p.x, p.z);
      this.pickups.push({ ...p, x: sx, z: sz, name: PLACE_NAMES[p.name] || p.name });
    }
    for (const d of data.doors || []) {
      const [sx, sz] = this._reachable(d.x, d.z);
      this.doors.push({ ...d, x: sx, z: sz });
    }

    this._makeMarker();
    try {
      const gltf = await new GLTFLoader().loadAsync('/web-assets/characters/ped_civic_1.glb');
      const inner = gltf.scene;
      inner.rotation.y = Math.PI; // Soldier.glb rig faces -Z -> flip so client faces player (+Z)
      inner.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      });
      this.client = new THREE.Group();
      this.client.add(inner);
      this.client.visible = false;
      const idleClip = gltf.animations.find((a) => /idle/i.test(a.name));
      if (idleClip) {
        this.clientMixer = new THREE.AnimationMixer(inner);
        this.clientMixer.clipAction(idleClip).play();
      }
      this.scene.add(this.client);
    } catch { /* optional */ }
  }

  _makeMarker() {
    this.marker = new THREE.Group();
    this.colMat = createMarkerColumnMaterial(this.shared);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 4.0, 20, 1, true), this.colMat);
    col.position.y = 2.0;
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffcc26 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.1, 8, 28), this.ringMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.12;
    this.marker.add(col, ring);
    this.marker.visible = false;
    this.scene.add(this.marker);
  }

  rating() {
    if (!this.ratings.length) return 5.0;
    return this.ratings.reduce((a, b) => a + b, 0) / this.ratings.length;
  }

  streakMult() { return 1.0 + Math.min(this.streak, 5) * 0.1; }

  targetPos() {
    if (!this.order) return null;
    if (this.state === DeliveryState.TO_PICKUP) {
      return [this.order.pickup.x, this.physics.groundHeight(this.order.pickup.x, this.order.pickup.z), this.order.pickup.z];
    }
    if (this.state === DeliveryState.TO_DROPOFF) {
      return [this.order.door.x, this.physics.groundHeight(this.order.door.x, this.order.door.z), this.order.door.z];
    }
    return null;
  }

  targetName() {
    if (!this.order) return '';
    if (this.state === DeliveryState.TO_PICKUP) return `«${this.order.pickup.name}»`;
    if (this.state === DeliveryState.TO_DROPOFF) return DeliverySystem.doorName(this.order.door);
    return '';
  }

  _placeMarker() {
    const tp = this.targetPos();
    if (!tp) {
      if (this.marker) this.marker.visible = false;
      if (this.client) this.client.visible = false;
      return;
    }
    this.marker.visible = true;
    this.marker.position.set(tp[0], tp[1], tp[2]);
    const hex = this.state === DeliveryState.TO_PICKUP ? 0xffcc26 : 0x59ff73;
    this.colMat.uniforms.uTint.value.setHex(hex);
    this.ringMat.color.setHex(hex);
    if (this.client) {
      const me = this.player.getFocusPosition();
      let ox = me.x - tp[0], oz = me.z - tp[2];
      const l = Math.hypot(ox, oz);
      if (l > 0.5) { ox = (ox / l) * 2.0; oz = (oz / l) * 2.0; }
      else { ox = 0; oz = 2.0; }
      const cx = tp[0] + ox, cz = tp[2] + oz;
      this.client.position.set(cx, this.physics.groundHeight(cx, cz) || SIDEWALK_Y, cz);
    }
  }

  findPickup(part) {
    const low = part.toLowerCase();
    return this.pickups.find((p) => p.name.toLowerCase().includes(low)) || this.pickups[0];
  }

  findDoor(part) {
    const low = part.toLowerCase();
    return this.doors.find((d) => (d.name || '').toLowerCase().includes(low)) || this.doors[0];
  }

  makeOrder(pk = null, door = null, what = '') {
    if (!pk) {
      const me = this.player.getFocusPosition();
      const near = this.pickups.filter((q) => {
        const d = Math.hypot(q.x - me.x, q.z - me.z);
        return d > 20 && d < this.distMax * 0.75;
      });
      const nearest = () => this.pickups.reduce((a, q) => (Math.hypot(q.x - me.x, q.z - me.z) < Math.hypot(a.x - me.x, a.z - me.z) ? q : a));
      pk = near.length ? near[Math.floor(Math.random() * near.length)] : nearest();
    }
    if (!door) {
      // the map is 5 km long: choose among the doors in reach instead of guessing
      const reach = this.doors.filter((d) => {
        const dist = Math.hypot(pk.x - d.x, pk.z - d.z);
        return dist > this.distMin && dist < this.distMax;
      });
      door = reach[Math.floor(Math.random() * reach.length)];
      if (!door) door = this.doors[Math.floor(Math.random() * this.doors.length)];
    }
    const drv = this.payMult > 1.01;
    const L = Math.max(40, Math.hypot(pk.x - door.x, pk.z - door.z) * 1.35);
    const mods = [];
    if (Math.random() < this.modChance) mods.push(['fragile', 'hot', 'lift'][Math.floor(Math.random() * 3)]);
    // time for the way by road, not for the straight line (a 480 m order can be 760 m of streets)
    let limit = 30 + this._wayTime(pk.x, pk.z, door.x, door.z);
    if (mods.includes('hot')) limit *= 0.8;
    if (mods.includes('lift')) limit += 15 + (door.levels || 5) * 2;
    return {
      pickup: pk,
      door,
      what: what || ITEMS[Math.floor(Math.random() * ITEMS.length)],
      dist: L,
      pay: Math.floor((150 + L * 1.2) * this.payMult * (mods.includes('hot') ? 1.3 : 1.0)),
      limit,
      mods,
      story: '',
    };
  }

  // Seconds an ordinary player needs along the navigator route: traffic, turns and lights included
  _wayTime(ax, az, bx, bz) {
    const p = this.player, mode = p.driving ? true : (p.biking ? 'bike' : false);
    const r = this.nav ? this.nav.route(ax, az, bx, bz, mode) : [];
    let len = 0;
    for (let i = 1; i < r.length; i++) len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
    if (len < 1) len = Math.hypot(ax - bx, az - bz) * 1.5;
    return len / (p.driving ? 8.0 : (p.biking ? 6.5 : 3.6));
  }

  startOrder(o) {
    this.order = o;
    this.state = DeliveryState.TO_PICKUP;
    const me = this.player.getFocusPosition();
    this.timeLeft = o.pickup_limit || (40 + this._wayTime(me.x, me.z, o.pickup.x, o.pickup.z));
    this.timeTotal = this.timeLeft;
    this.damage = 0;
    this._placeMarker();
    this._emit('started', o);
    this._emit('hud');
  }

  notifyImpact(impact) {
    this._emit('bump', impact);
    if (this.disabled || this.state !== DeliveryState.TO_DROPOFF || (!this.player.driving && !this.player.biking)) return;
    if (impact > 4.0 && this._crashCd <= 0) {
      const k = this.order?.mods?.includes('fragile') ? 2.0 : 1.0;
      this.damage = Math.min(1.0, this.damage + (impact / 25.0) * k);
      this._crashCd = 1.0;
      this._emit('crashed', this.order, this.damage);
    }
  }

  spend(amount) {
    if (this.money < amount) return false;
    this.money -= amount;
    this._save();
    this._emit('hud');
    return true;
  }

  update(dt) {
    if (this.disabled) {
      if (this.marker) this.marker.visible = false;
      if (this.client) this.client.visible = false;
      return;
    }
    if (this.clientMixer) this.clientMixer.update(dt);
    this._crashCd = Math.max(0, this._crashCd - dt);

    if (this.state === DeliveryState.WAITING) {
      if (!this.auto) return;
      this.waitTimer -= dt;
      if (this.waitTimer <= 0 && this.pickups.length && this.doors.length) {
        this.startOrder(this.makeOrder());
      }
      return;
    }

    if (!this.order.no_timer) this.timeLeft -= dt;
    const tp = this.targetPos();
    const me = this.player.getFocusPosition();
    const dist = Math.hypot(me.x - tp[0], me.z - tp[2]);
    this.colMat.uniforms.uFade.value = clamp((60 - dist) / 30, 0, 1);
    if (this.client) {
      this.client.visible = dist < 70;
      if (this.client.visible && dist > 0.5) {
        this.client.rotation.y = Math.atan2(me.x - this.client.position.x, me.z - this.client.position.z);
      }
    }

    const reach = this.player.driving ? 6.0 : (this.player.biking ? 3.8 : 2.8);
    const slowEnough = this.player.driving
      ? Math.abs(this.player.car.speed) < 3.5
      : (this.player.biking ? Math.abs(this.player.bike.speed) < 5.5 : true);
    if (dist < reach && slowEnough) {
      if (this.state === DeliveryState.TO_PICKUP) {
        this.state = DeliveryState.TO_DROPOFF;
        this.timeLeft = this.order.limit;
        this.timeTotal = this.timeLeft;
        this.player.setCarrying(true);
        this._placeMarker();
        this._emit('picked', this.order);
      } else {
        this._complete();
      }
      this._emit('hud');
      return;
    }
    if (this.timeLeft <= 0 && !this.order.no_timer) this._fail();
  }

  _complete() {
    const limit = Math.max(1, this.order.limit);
    const speedShare = clamp(this.timeLeft / limit, 0, 1);
    const tip = speedShare > 0.3 && this.damage < 0.5 ? Math.floor(this.order.pay * 0.5 * speedShare) : 0;
    const base = Math.floor(this.order.pay * (1 - this.damage * 0.5));
    this.streak++;
    const bonus = Math.floor(base * (this.streakMult() - 1));
    const pay = base + tip + bonus;
    const stars = clamp(3.0 + speedShare * 2.5 - this.damage * 3.0, 1, 5);
    this.money += pay;
    this.delivered++;
    this.ratings.push(stars);
    if (this.ratings.length > 10) this.ratings.shift();
    this.player.setCarrying(false);
    const done = this.order;
    this.state = DeliveryState.WAITING;
    this.order = null;
    this._placeMarker();
    this.waitTimer = 4.0;
    const info = { pay, tip, bonus, stars, damage: this.damage, speedShare };
    this._save();
    this._emit('delivered', done, info);
  }

  _fail() {
    this.failed++;
    this.streak = 0;
    this.ratings.push(1.0);
    if (this.ratings.length > 10) this.ratings.shift();
    this.player.setCarrying(false);
    const o = this.order;
    this.state = DeliveryState.WAITING;
    this.order = null;
    this._placeMarker();
    this.waitTimer = 5.0;
    this._save();
    this._emit('hud');
    this._emit('failed', o);
  }

  // работу бросили: заказа нет, штрафа тоже
  abort() {
    this.player.setCarrying(false);
    this.state = DeliveryState.WAITING;
    this.order = null;
    this._placeMarker();
  }

  reset() {
    Object.assign(this, { money: 0, delivered: 0, failed: 0, ratings: [], streak: 0 });
    this._save();
  }

  _save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        money: this.money, delivered: this.delivered, failed: this.failed, ratings: this.ratings, streak: this.streak,
      }));
    } catch { /* ignore */ }
  }

  _load() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!d) return;
      this.money = d.money || 0;
      this.delivered = d.delivered || 0;
      this.failed = d.failed || 0;
      this.ratings = Array.isArray(d.ratings) ? d.ratings : [];
      this.streak = d.streak || 0;
    } catch { /* ignore */ }
  }
}
