// Прогулка без работы: навигатор сразу ведёт к ближайшему месту, потом к следующему, и по дороге шутит.
// Всё молчит, пока идёт работа (story.freeDrive === false).
const KEY = 'bishkek_nav_v1';

export class FreeRide {
  constructor({ sights, nav, physics, guide, story, dialogue, player, delivery, blocked }) {
    Object.assign(this, { nav, physics, guide, story, dialogue, player, blocked });
    this.sights = sights.map((s) => ({ ...s, node: nav.closestDriveNode(s.x, s.z) }));
    this.seen = new Set();
    this.next = 0; this.fun = 16; this.push = 22; this.stand = 0; this.bump = 0;
    try { this.on = localStorage.getItem(KEY) !== 'off'; } catch { this.on = true; }
    guide.onArrive = (g) => { if (this.hold) return; this.seen.add(g.label); this.next = 8; };
    delivery.on('bump', (impact) => {
      if (!story.freeDrive || !this.on || impact < 4 || this.bump > 0) return;
      this.bump = 12; this.fun = Math.max(this.fun, 14);
      guide._say('nav_bump', {}, true);
    });
  }

  set(on) {
    this.on = on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ }
    if (!on) this.guide.goal = null; else this.next = 0;
  }

  // ближайшее место, где ещё не были; всё объехал — по новой
  _pick() {
    const me = this.player.getFocusPosition(), d = (s) => Math.hypot(s.node.x - me.x, s.node.z - me.z);
    let left = this.sights.filter((s) => !this.seen.has(s.label) && d(s) > 45);
    if (!left.length) { this.seen.clear(); left = this.sights.filter((s) => d(s) > 45); }
    const s = left.sort((a, b) => d(a) - d(b))[0];
    this.guide.goal = s ? { label: s.label, pos: [s.node.x, this.physics.groundHeight(s.node.x, s.node.z), s.node.z] } : null;
  }

  // сам перенёсся к месту: оно посмотрено, навигатор ведёт дальше
  visited(label) { this.seen.add(label); this.guide.goal = null; this.next = 6; }

  update(dt) {
    if (!this.story.freeDrive || this.blocked() || this.hold) return;   // hold: a wild job is on (wild.js)
    this.bump -= dt;
    if ((this.push -= dt) <= 0) {
      this.push = 70 + Math.random() * 40;
      if (!this.dialogue.busy()) this.dialogue.bark('push_free');
    }
    if (!this.on) return;
    if (this.next >= 0 && (this.next -= dt) < 0) this._pick();
    const p = this.player, v = p.driving ? p.car : p.biking ? p.bike : null;
    this.stand = v && Math.abs(v.speed) < 0.5 ? this.stand + dt : 0;
    if (this.stand > 25) { this.stand = -40; this.guide._say('nav_stand'); }
    if ((this.fun -= dt) <= 0) {
      this.fun = 24 + Math.random() * 14;
      if (v && Math.abs(v.speed) > 2) this.guide._say('nav_fun');
    }
  }
}
