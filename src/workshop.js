import * as THREE from 'three';
import { SPECS } from './carSpecs.js';
import { t } from './i18n.js';

// Car services of the city, real ones from the map and the tyre stands of the yards: drive in, and for 500 som the car is whole and
// of another colour. If nobody saw it go in, the search is over: they look for the old one.
const PRICE = 500, REACH = 8;
const REAL = [{ x: 847, z: 1848, label: 'Автосервис «Олимпия»' }, { x: 287, z: 2180, label: 'Автосервис KYB' }, { x: 2141, z: 3865, label: 'Автосервис' }, { x: 765, z: 5500, label: 'Шиномонтажная мастерская' }];

// a ring of light on the ground: here something happens when one stops
export class Ring {
  constructor(scene, hex, r = 3.4) {
    this.mat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, toneMapped: true });
    const g = new THREE.RingGeometry(r - 0.28, r, 48).rotateX(-Math.PI / 2), w = new THREE.CylinderGeometry(r, r, 1.1, 48, 1, true).translate(0, 0.55, 0), n = w.attributes.position.count, c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const k = 1 - w.attributes.position.getY(i) / 1.1; c.set([1, 1, 1, k * 0.55], i * 4); } w.setAttribute('color', new THREE.BufferAttribute(c, 4));
    this.wall = new THREE.MeshBasicMaterial({ color: hex, transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.o = new THREE.Group(); this.o.name = 'Ring'; this.o.add(new THREE.Mesh(g, this.mat), new THREE.Mesh(w, this.wall)); this.o.visible = false; scene.add(this.o); this.t = 0;
  }
  at(x, y, z) { this.o.position.set(x, y + 0.07, z); this.o.visible = true; }
  hide() { this.o.visible = false; }
  update(dt) { if (!this.o.visible) return; this.t += dt; const k = 0.5 + 0.5 * Math.sin(this.t * 3.2); this.mat.opacity = 0.4 + 0.35 * k; this.wall.opacity = 0.22 + 0.3 * k; }
}

export class Workshop {
  constructor(o) {
    Object.assign(this, o);                              // scene physics nav player car ask hud delivery dialogue police chaos race story
    this.list = [...REAL, ...(this.stands || []).map(([x, z]) => ({ x, z, label: 'Шиномонтаж' }))].map((s) => { const n = this.nav.closestDriveNode(s.x, s.z), d = Math.hypot(n.x - s.x, n.z - s.z) || 1; return { ...s, off: d, y: n.y, gx: n.x, gz: n.z, ux: (s.x - n.x) / d, uz: (s.z - n.z) / d }; }).filter((s) => s.off < 70);
    // one for a neighbourhood is enough
    this.list = this.list.filter((s, i) => !this.list.slice(0, i).some((q) => Math.hypot(q.gx - s.gx, q.gz - s.gz) < 620));
    this.ring = new Ring(this.scene, 0xffc21a); this.tick = 0; this.near = null; this.wait = false; this.fade = document.getElementById('fade'); this.stats = { done: 0 };
  }

  // the ring lies on the road by the kerb on the side of the service
  _set(s) {
    s.set = true; const g = this.physics.groundHeight(s.gx, s.gz, s.y); let d = 0; while (d < 7 && this.physics.surface(s.gx + s.ux * (d + 0.4), s.gz + s.uz * (d + 0.4), g + 0.3) < g + 0.07 && !this.physics.resolveCircle(s.gx + s.ux * (d + 0.4), s.gz + s.uz * (d + 0.4), 0.3, g).hit) d += 0.4;
    const k = Math.max(0, d - 2.6); s.gx += s.ux * k; s.gz += s.uz * k;
  }

  update(dt) {
    this.ring.update(dt); if ((this.tick -= dt) > 0) return; this.tick = 0.15;
    const me = this.player.getFocusPosition(), C = this.car; let s = null, bd = 140; for (const q of this.list) { const d = Math.hypot(q.gx - me.x, q.gz - me.z); if (d < bd) { bd = d; s = q; } }
    if (s !== this.near) { this.near = s; if (s && !s.set) this._set(s); if (s) this.ring.at(s.gx, this.physics.groundHeight(s.gx, s.gz, s.y), s.gz); else this.ring.hide(); }
    if (!s) { this.wait = false; return; }
    if (bd > REACH + 8) this.wait = false;
    if (bd > REACH || this.wait || this.busy || !this.player.driving || Math.abs(C.speed) > 1.2 || this.ask.on || this.race()?.on || this.police.asking || C.harm >= 100) return;
    this.wait = true; const hot = this.police.stars > 0, whole = C.harm < 1 && !C.dents.sum;
    this.ask.show({ who: 'Мастер', title: hot ? 'Мастер: «Перекрасить? Вопросов не задаю»' : whole ? 'Мастер: «Целая. Цвет сменим?»' : 'Мастер: «Э, кто тебе права дал?»', note: `Ремонт и новый цвет: ${PRICE} сом`, yes: 'Делай', no: 'Не надо', time: 12, done: (ok) => { if (ok) this._do(); } });
  }

  async _do() {
    if (this.delivery.money < PRICE) { this.hud.showToast('Мастер: «В долг только родственникам»', 3); return; }
    this.busy = true; const C = this.car, seen = this.police.stars > 0 && this.police.sight && this.police.cops.length > 0; this.fade.classList.add('on'); this.chaos.sfx.crack('metal', C.position.x, C.position.z, 0.6);
    await new Promise((r) => { setTimeout(r, 650); });
    this.delivery.spend(PRICE); this.stats.done++; const L = SPECS[C.model].colors; let k = Math.floor(Math.random() * L.length); if (k === C.color) k = (k + 1) % L.length;
    C.mend(); C.color = k; C.paint = new THREE.Color().setRGB(...L[k][1], THREE.SRGBColorSpace); C.hero.recolor(C.paint, L[k][2]); C.hero.dirty(0.05); this.onPaint?.(C.model, k);
    this.chaos.sfx.crack('metal', C.position.x, C.position.z, 0.5); await new Promise((r) => { setTimeout(r, 500); });
    this.fade.classList.remove('on'); this.busy = false;
    if (this.police.stars) { if (seen) this.hud.showToast('Сержант всё видел. Красил зря', 4); else { this.police.clear(); this.hud.showToast('Машину не узнать. Розыск снят', 4); this.chaos.score('Чистая работа', 400); } }
    else this.hud.showToast(`${t('Как новая. Цвет')}: ${t(L[k][0]).toLowerCase()}`, 3);
    this.dialogue.bark('shop_done', true);
  }
}
