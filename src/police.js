import * as THREE from 'three';
import { t } from './i18n.js';

// Trouble brings stars, stars bring the sergeant. Caught: a fine or a plate of plov. Lost him: it was a lamp post.
const FINE = 1000, LOSE_D = 85, LOSE_T = 7;

export class Police {
  constructor({ roads, chaos, player, nav, delivery, dialogue, ask, hud, sfx, busy }) {
    Object.assign(this, { roads, chaos, player, nav, delivery, dialogue, ask, hud, sfx, busy });
    this.heat = 0; this.cops = []; this.lost = 0; this.hold = 0; this.wait = 0; this.talk = 0; this.stats = { chases: 0, busts: 0, lost: 0 };
    this.el = document.getElementById('stars');
    chaos.on('crime', (h, at) => {
      const was = this.stars; this.heat = Math.min(9, this.heat + h); this.cold = 0;
      if (!was && this.stars) { this.wait = 2.5; this.chaos.emit('wanted'); }
    });
  }

  get stars() { return this.heat >= 6 ? 3 : this.heat >= 3 ? 2 : this.heat >= 1 ? 1 : 0; }

  _car() {
    const me = this.player.getFocusPosition(), n = this.roads.spot(me.x, me.z, this.player.getFocusYaw() + Math.PI, 62);
    if (!n) return;
    const c = this.roads.add(['silver_sedan', 'camry70', 'black_sedan'], 0xf4f6f8, n.x, n.z, Math.atan2(me.x - n.x, me.z - n.z));
    // stripes, light bar, letters
    const blue = this._blue ??= new THREE.MeshStandardMaterial({ color: 0x123f9c, roughness: 0.4 }), w = c.wid / 2 + 0.012, h = c.hgt;
    const box = (sx, sy, sz, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); c.g.add(b); return b; };
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(c.len * 0.62, 0.34), this._sign()); p.position.set(s * w, h * 0.5, -0.1); p.rotation.y = s * Math.PI / 2; c.g.add(p); }
    box(1.05, 0.05, 0.22, 0, h + 0.02, -0.15, blue);
    c.red = box(0.46, 0.13, 0.2, 0.28, h + 0.11, -0.15, new THREE.MeshBasicMaterial({ color: 0x400000 }));
    c.blu = box(0.46, 0.13, 0.2, -0.28, h + 0.11, -0.15, new THREE.MeshBasicMaterial({ color: 0x000840 }));
    c.t = Math.random(); c.plan = 0; c.siren = this.cops.length ? null : this.sfx.siren();
    this.cops.push(c);
    if (this.cops.length === 1) { this.stats.chases++; this.dialogue.bark('cop_start', true); this.talk = 9; }
  }

  _sign() {
    if (this._signMat) return this._signMat;
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const g = cv.getContext('2d');
    g.fillStyle = '#123f9c'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#fff'; g.fillRect(0, 10, 1024, 5); g.fillRect(0, 113, 1024, 5);
    g.font = 'bold 92px "Arial Narrow", "DejaVu Sans Condensed", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('МИЛИЦИЯ · 102', 512, 68);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    return (this._signMat = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.45 }));
  }

  clear() {
    for (const c of this.cops) { c.siren?.stop(); this.roads.remove(c); }
    this.cops = []; this.heat = 0; this.lost = this.hold = 0;
  }

  bust() {
    this.stats.busts++; this.asking = true;
    this.player.camYaw = this.player.getFocusYaw() + 0.7; this.player._mouseMovedAt = performance.now() + 4000;      // the rider and the sergeant in one picture
    const can = this.delivery.money >= FINE, end = (pool) => { this.asking = false; this.clear(); this.dialogue.clear(); this.dialogue.bark(pool, true); };
    const pay = (n) => { const x = Math.min(n, this.delivery.money); if (x) this.delivery.spend(x); this.hud.showToast(x ? `Штраф: минус ${x} сом` : 'Денег нет. Сержант забрал сдачу из кармана', 4); };
    this.dialogue.clear();
    this.ask.show({
      who: 'Сержант', title: 'Сержант: «Ну что, гонщик?»', note: can ? 'Штраф 1000 сом. Или есть другой вариант.' : 'Штраф 1000 сом. Денег у тебя меньше.', yes: 'Угостить пловом', no: 'Платить', time: 15,
      done: (plov) => {
        if (!plov) { pay(FINE); end('cop_ok'); return; }
        if (Math.random() < 0.6) { this.hud.showToast('Сержант ест. Ты свободен', 4); end('cop_ok'); } else { pay(FINE * 2); end('cop_no'); }
      },
    });
  }

  update(dt) {
    const n = this.stars;
    if (this._n !== n) { this._n = n; this.el.textContent = '★'.repeat(n); this.el.classList.toggle('hidden', !n); this.el.setAttribute('aria-label', `${t('Розыск')}: ${n}`); }
    const me = this.player.getFocusPosition(), v = this.player.getHorizontalSpeed();
    if (!n) { this.cold = (this.cold || 0) + dt; if (this.cold > 25) this.heat = Math.max(0, this.heat - dt * 0.05); return; }
    if (me.y < -1.2 && !this.cops.length) return;
    if ((this.wait -= dt) <= 0 && this.cops.length < n && !this.asking) { this._car(); this.wait = 5; }
    let near = 1e9;
    for (const c of this.cops) {
      const d = Math.hypot(me.x - c.x, me.z - c.z); near = Math.min(near, d);
      c.t += dt; const f = Math.floor(c.t * 5) % 2;
      c.red.material.color.setHex(f ? 0xff1a1a : 0x400000); c.blu.material.color.setHex(f ? 0x000840 : 0x2a5cff);
      c.siren?.at(c.x, c.z);
      if (this.asking) { this.roads.drive(c, dt, 0, [me.x, me.z]); continue; }
      if (d > 115) { const s = this.roads.spot(me.x, me.z, this.player.getFocusYaw() + Math.PI, 70); if (s) { c.x = s.x; c.z = s.z; c.v = 8; c.y = undefined; c.plan = 0; } }
      const straight = d < 32 && this.nav._clear([c.x, c.z], [me.x, me.z], 0.65);
      if (!straight && (c.plan -= dt) <= 0) { c.plan = 1.3 + Math.random() * 0.4; c.path = this.roads.route(c.x, c.z, me.x, me.z); c.i = Math.min(1, c.path.length - 1); }
      const want = d < 6 ? Math.max(0, v - 0.5) : d < 14 ? v + 3.5 : 14.5 + this.stars * 0.8;
      this.roads.drive(c, dt, want, straight ? [me.x, me.z] : null);
    }
    if (this.asking || !this.cops.length) return;
    if ((this.talk -= dt) <= 0) { this.talk = 11 + Math.random() * 6; if (near < 60 && !this.dialogue.busy()) this.dialogue.bark('cop_chase'); }
    this.hold = near < 6.5 && v < 1.6 && !this.player.fallen && !this.busy() ? this.hold + dt : 0;
    if (this.hold > 0.9) { this.hold = 0; this.bust(); return; }
    this.lost = near > LOSE_D ? this.lost + dt : 0;
    if (this.lost > LOSE_T) { this.stats.lost++; this.clear(); this.dialogue.bark('cop_lost'); this.chaos.score('Ушёл от милиции', 500); }
  }
}
