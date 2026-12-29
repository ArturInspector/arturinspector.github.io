// A race against bots: the same words a room says (server/race/room.js), made up right here, so race.js does not know the difference.
// The clock is the game's own time: a pause stops the race, a slow computer does not lose it.
import { clamp } from './config.js';
const NAMES = ['Бека', 'Нурик', 'Азамат', 'Айбек'], COUNT_MS = 6000, GATES = 9, GRACE_MS = 45e3, SEND_MS = 100;
const FAST = [29.5, 27.5, 26, 23.5];         // m/s on the straights; Aibek is last, as always

export class SoloNet {
  constructor(on, race) { this.on = on; this.race = race; this.id = 0; this.ms = 0; this.code = ''; }
  now() { return this.ms; }
  open(name) { this.id = 1; this.name = name; this.phase = 'lobby'; this._go(); }
  close() { this.id = 0; this.phase = ''; }

  _go() {
    this.phase = 'count'; this.startAt = this.ms + COUNT_MS; this.first = 0; this.sent = 0;
    this.me = { id: 1, slot: 0, name: this.name, racing: true, gate: 0, ms: 0 };
    this.cars = NAMES.map((name, i) => {
      const slot = i + 1, x = 899 + Math.floor(slot / 3) * 8.5 + (slot % 3) * 1.6;      // the same grid as Race._grid
      return { p: { id: slot + 1, slot, name, racing: true, gate: 0, ms: 0 }, s: 893 - x, side: (1 - slot % 3) * 3.4, lane: (1 - slot % 3) * 2.6, v: 0, top: FAST[i] * (0.97 + Math.random() * 0.06), wave: Math.random() * 6 };
    });
    this._state();
  }

  _state() { this.on({ t: 'room', phase: this.phase, startAt: this.startAt, host: 1, players: [this.me, ...this.cars.map((c) => c.p)].map((p) => ({ ...p })) }); }

  send(o) {
    if (o.t === 'go' && this.phase === 'done') this._go();
    else if (o.t === 'gate' && this.phase === 'race' && !this.me.ms) { this.me.gate = o.n; if (o.n >= GATES) { this.me.ms = o.ms; this._over(); } }
  }

  _over() { this.first ||= this.ms; if (this.me.ms && this.cars.every((c) => c.p.ms) && this.phase === 'race') this.phase = 'done'; this._state(); }

  // the ring with its corners rounded off; before the line it goes straight back
  _at(s) {
    const R = this.race, one = (d) => { const q = R.point(clamp(d, 0, R.len)); if (d < 0) { q.x -= Math.sin(q.yaw) * -d; q.z -= Math.cos(q.yaw) * -d; } else if (d > R.len) { q.x += Math.sin(q.yaw) * (d - R.len); q.z += Math.cos(q.yaw) * (d - R.len); } return q; };
    let x = 0, z = 0; const a = one(s - 7), b = one(s + 7); for (const d of [-7, -3.5, 0, 3.5, 7]) { const q = one(s + d); x += q.x / 5; z += q.z / 5; }
    return { x, z, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  tick(dt) {
    if (!this.id) return;
    this.ms += dt * 1000;
    if (this.phase === 'count' && this.ms >= this.startAt) { this.phase = 'race'; this._state(); }
    const R = this.race, len = R.len, run = this.ms - this.startAt, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); let news = false;
    for (const c of this.cars) {
      const q = this._at(c.s); let want = 0;
      if (run >= 0 && !c.p.ms) {
        // slow enough for the sharpest bend that brakes at 8 m/s2 can still answer
        want = c.top;
        for (let d = 0; d < 80; d += 8) { const bend = Math.abs(wrap(this._at(c.s + d + 6).yaw - this._at(c.s + d - 6).yaw)) / 12; want = Math.min(want, Math.sqrt(Math.min(c.top ** 2, 7.5 / Math.max(bend, 1e-3)) + 2 * 8 * d)); }
        if (!this.me.ms) want *= 1 + clamp((R.prog - c.s) / 500, -0.22, 0.08);           // stays in sight: waits a little, hurries a little
      }
      c.v += clamp(want - c.v, -11 * dt, (c.v < 14 ? 5.2 : 3.2) * dt); c.s += c.v * dt;
      c.wave += dt * 0.25; c.side += clamp(c.lane + Math.sin(c.wave) * 0.8 - c.side, -1.2 * dt, 1.2 * dt);
      Object.assign(c, { x: q.x + Math.cos(q.yaw) * c.side, z: q.z - Math.sin(q.yaw) * c.side, yaw: q.yaw });
      if (!c.p.ms && c.s >= len) { c.p.ms = Math.round(run); c.p.gate = GATES; news = true; }
    }
    if (this.ms - this.sent >= SEND_MS) { this.sent = this.ms; for (const c of this.cars) this.on({ t: 'p', id: c.p.id, a: [this.ms, c.x, c.z, c.yaw, c.v, Math.max(0, Math.min(len, c.s)), 0] }); }
    if (news) this._over();
    if (this.phase === 'race' && this.first && this.me.ms && this.ms - this.first > GRACE_MS) { this.phase = 'done'; this._state(); }
  }
}
