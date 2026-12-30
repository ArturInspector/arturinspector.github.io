// Прогулка без работы: никто никуда не ведёт, пока не попросят. «Покажи город» в телефоне: навигатор ведёт от места к месту.
// Всё молчит, пока идёт работа (story.freeDrive === false).

export class FreeRide {
  constructor({ sights, nav, physics, guide, story, dialogue, player, delivery, blocked }) {
    Object.assign(this, { nav, physics, guide, story, dialogue, player, blocked });
    this.sights = sights.map((s) => ({ ...s, node: nav.closestDriveNode(s.x, s.z) }));
    this.seen = new Set();
    this.next = 0; this.tour = false; this.push = 75; this.on = true;
    guide.onArrive = (g) => { if (this.hold) return; this.seen.add(g.label); this.next = 8; };
  }

  set(on) {
    this.on = on;
    if (!on) this.showCity(false);
  }

  showCity(on) { this.tour = on; this.next = 0; if (!this.hold) this.guide.goal = null; if (on) this.set(true); }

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
    if ((this.push -= dt) <= 0) {
      this.push = 110 + Math.random() * 60;
      if (!this.dialogue.busy() && !this.player.driving) this.dialogue.bark('push_free');
    }
    if (!this.on) return;
    if (this.tour && this.next >= 0 && (this.next -= dt) < 0) this._pick();
  }
}
