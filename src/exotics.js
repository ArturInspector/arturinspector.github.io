import { SPECS } from './carSpecs.js';
import { MOTOS } from './motoSpecs.js';
import { t } from './i18n.js';

// The dear cars stand in the city too: one of each, at the kerb by the places everybody knows and along the streets of the centre.
// Each takes the slot of an ordinary parked car, so it stands where a car can stand. Its model (about 100 000 triangles) is loaded
// when the player comes near and let go when they leave, a few at a time. Taking one is a theft like any other (theft.js).
const LITE = new URLSearchParams(location.search).get('lite') === '1';
const IN = LITE ? 110 : 165, OUT = 245, LIVE = LITE ? 1 : 3, BACK = 240, SAY = 36;
// the order is the order of the places: the first stands by the player's own car
export const EXOTICS = ['aventador', 'chiron', 'sian', 'm720s', 'veneno', 'veyron', 'gt3', 'zonda', 'centenario', 'r8', 'c8', 'gtr', 'countach', 'challenger', 'supra', 'p1', 'rx7', 'nsx', 'p930', 'm3gtr', 'mustang'];

export class Exotics {
  // anchors: [{ x, z, label, r, far }] in the order of their fame; street(x, z): the name of the street there
  constructor({ physics, theft, player, hud, anchors, street }) {
    Object.assign(this, { physics, theft, player, hud }); this.spots = []; this.t = 0;
    const names = EXOTICS.filter((n) => SPECS[n]), took = [];
    const free = physics.boxes.filter((b) => b.pk && b.pk.tint && b.pk.car.fleet && !b.husk && !b.off && !MOTOS[b.pk.car.name]);
    const gap = (b) => { let d = Infinity; for (const q of took) d = Math.min(d, (q.cx - b.cx) ** 2 + (q.cz - b.cz) ** 2); return d; };
    const put = (b, label) => {
      took.push(b); const s = { name: names[this.spots.length], x: b.cx, z: b.cz, yaw: Math.atan2(b.sin, b.cos), label: label || street(b.cx, b.cz) || '', h: null, busy: false, armed: true, wait: 0, said: false, d: 1e9 };
      this.spots.push(s); theft.unpark(b);
    };
    const by = (list) => { for (const a of list) {
      if (this.spots.length >= names.length) break;
      let best = null, bd = (a.r || 140) ** 2; for (const b of free) { const d = (b.cx - a.x) ** 2 + (b.cz - a.z) ** 2; if (d < bd && d > 49 && gap(b) > 70 * 70) { bd = d; best = b; } }
      if (best) put(best, a.label);
    } };
    // over the centre, each as far from the others as it can be
    const mid = free.filter((b) => Math.abs(b.cx - 200) < 950 && Math.abs(b.cz) < 700);
    const spread = (n) => { while (this.spots.length < n) { let best = null, bd = 150 * 150; for (const b of mid) { const d = gap(b); if (d > bd) { bd = d; best = b; } } if (!best) break; put(best, ''); } };
    const out = anchors.filter((a) => a.far);                // the districts far from the centre get the last of the list
    by(anchors.filter((a) => !a.far)); spread(names.length - out.length); by(out); spread(names.length);
  }

  // where this model stands, for the garage
  where(name) { return this.spots.find((s) => s.name === name)?.label || ''; }

  update(dt) {
    for (const s of this.spots) if (s.wait > 0) s.wait -= dt;
    if ((this.t -= dt) > 0) return; this.t = 0.4;
    const me = this.player.getFocusPosition(), T = this.theft; let live = 0;
    for (const s of this.spots) {
      s.d = Math.hypot(s.x - me.x, s.z - me.z);
      if (s.h && !T.left.includes(s.h)) { if (s.h.taken) s.wait = BACK; s.h = null; s.armed = false; }      // driven away, or let go when the player went far
      if (s.h || s.busy) live++;
      if (s.d > OUT) s.armed = true;
    }
    for (const s of [...this.spots].sort((a, b) => a.d - b.d)) {
      if (s.h) { if (!s.said && s.d < SAY && T.open && !this.player.driving) { s.said = true; this.hud.showToast(`${t('Рядом стоит')} ${SPECS[s.name].name}`, 2.8); } continue; }
      if (s.busy || !s.armed || s.wait > 0 || s.d > IN || live >= LIVE || this.physics.resolveCircle(s.x, s.z, 1.3, 0).hit) continue;
      s.busy = true; live++;
      T.stand(s.name, s).then((h) => { s.h = h; }).catch((e) => { s.wait = 90; console.warn('exotic', s.name, e); }).finally(() => { s.busy = false; });
    }
  }
}
