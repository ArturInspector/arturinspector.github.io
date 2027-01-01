import { clamp, lerp } from './config.js';
import { ENGINES } from './engineSynth.js';

// What a recording of an engine does not give. The exhaust is muffled with the foot off and opens under load, it cracks on the overrun,
// a turbo sighs when the throttle shuts, a gear change is heard as a gap, the wind and the tyres grow with speed, and a car that
// comes the other way goes past with a rush of air. All of it is made on the spot, mostly out of one buffer of noise.
const TURBO = /Tucson|M2|AMG|X6|G 63|911 Turbo|P1|A4|Q7|R34/;          // by the names of carSpecs.js

export class CarVoice {
  // loops: the recordings of the player's engine ({ gain }), they are led through one bus here
  constructor(audio, loops) {
    const c = audio.ctx; this.audio = audio; this.c = c;
    const shelf = c.createBiquadFilter(); shelf.type = 'lowshelf'; shelf.frequency.value = 150; shelf.gain.value = 2;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.6;
    const dip = c.createGain(); shelf.connect(lp); lp.connect(dip); dip.connect(audio.out);
    for (const l of loops) if (l?.gain) { l.gain.disconnect(); l.gain.connect(shelf); }
    this.shelf = shelf; this.lp = lp; this.dip = dip;

    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.buf = buf; const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.start();
    const band = (type, f, q) => { const b = c.createBiquadFilter(), g = c.createGain(); b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; src.connect(b); b.connect(g); g.connect(audio.out); return { b, g }; };
    this.wind = band('bandpass', 500, 0.45); this.road = band('lowpass', 210, 0.8); this.spool = band('bandpass', 5200, 7);
    this.boost = 0; this.high = 0; this.pops = 0; this.popT = 0; this.gear = 1; this.side = new WeakMap();
  }

  _burst(sec, at = 0) { const s = this.c.createBufferSource(); s.buffer = this.buf; s.start(this.c.currentTime + at, Math.random() * 1.8, sec); return s; }

  // one crack in the pipe, and what the street gives back of it
  pop(vol, at = 0) {
    this.audio.onPop?.(vol);      // a tongue of flame at the pipe (main.js)
    const c = this.c, t = c.currentTime + at, s = this._burst(0.12, at), lp = c.createBiquadFilter(), pk = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 900 + Math.random() * 900; pk.type = 'peaking'; pk.frequency.value = 130 + Math.random() * 90; pk.Q.value = 1.4; pk.gain.value = 11;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(vol * 0.16, t + 0.035); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    s.connect(lp); lp.connect(pk); pk.connect(g); g.connect(this.audio.out);
    if (vol > 0.12) { const e = this._burst(0.1, at + 0.11), el = c.createBiquadFilter(), eg = c.createGain(); el.type = 'lowpass'; el.frequency.value = 520; eg.gain.setValueAtTime(0.0001, t + 0.11); eg.gain.linearRampToValueAtTime(vol * 0.2, t + 0.12); eg.gain.exponentialRampToValueAtTime(0.0001, t + 0.21); e.connect(el); el.connect(eg); eg.connect(this.audio.out); }
  }

  // the turbo lets its air go
  sigh(vol) {
    const c = this.c, t = c.currentTime, s = this._burst(0.5), hp = c.createBiquadFilter(), bp = c.createBiquadFilter(), g = c.createGain();
    hp.type = 'highpass'; hp.frequency.value = 1800; bp.type = 'bandpass'; bp.frequency.setValueAtTime(5200, t); bp.frequency.exponentialRampToValueAtTime(2300, t + 0.4); bp.Q.value = 0.9;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    s.connect(hp); hp.connect(bp); bp.connect(g); g.connect(this.audio.out);
  }

  // a car passed close by: air from one side to the other
  rush(side, vol) {
    const c = this.c, t = c.currentTime, s = this._burst(0.55), bp = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null;
    bp.type = 'bandpass'; bp.Q.value = 0.8; bp.frequency.setValueAtTime(420, t); bp.frequency.exponentialRampToValueAtTime(1500, t + 0.16); bp.frequency.exponentialRampToValueAtTime(260, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    s.connect(bp); bp.connect(g);
    if (pan) { pan.pan.setValueAtTime(side * 0.2, t); pan.pan.linearRampToValueAtTime(side * 0.85, t + 0.3); g.connect(pan); pan.connect(this.audio.out); } else g.connect(this.audio.out);
  }

  // in: what the player sits on. thr 0..1, rpm 0..1 of the engine's range, v m/s, shift: in the middle of a gear change
  update(dt, o) {
    const t = this.c.currentTime, set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k), { thr, rpm, v, on } = o;
    set(this.lp.frequency, on ? lerp(1500, 9500, thr ** 0.7) + rpm * 3200 : 3200, 0.07);
    set(this.shelf.gain, on ? lerp(2, 6, thr) : 2);
    const limit = on && o.red && thr > 0.8 ? 0.55 + 0.45 * Math.sign(Math.sin(t * 75)) : 1;          // the limiter cuts the spark
    set(this.dip.gain, (o.shift ? 0.42 : 1) * limit, o.shift || limit < 1 ? 0.012 : 0.05);

    // wind over the body, tyres on the road
    const k = on ? clamp(v / 55, 0, 1) : 0;
    set(this.wind.g.gain, k * k * 0.30); set(this.wind.b.frequency, 380 + k * 900, 0.2);
    set(this.road.g.gain, on ? clamp(v / 30, 0, 1) * (o.loose ? 0.55 : 0.30) : 0); set(this.road.b.frequency, (o.loose ? 420 : 170) + k * 160, 0.2);

    // the overrun: a hot pipe cracks when the throttle shuts at high revs
    this.high = thr > 0.6 && rpm > 0.45 ? 0.45 : Math.max(0, this.high - dt);
    this.boost += ((on && o.turbo ? thr * clamp(rpm * 1.6, 0, 1) : 0) - this.boost) * Math.min(1, dt * (thr > this.boost ? 2.2 : 9));
    set(this.spool.g.gain, this.boost * this.boost * 0.035); set(this.spool.b.frequency, 3800 + this.boost * 3600, 0.1);
    if (on && thr < 0.12 && this.high > 0 && this.last > 0.5) {
      if (o.sport) { this.pops = 3 + Math.floor(Math.random() * 5 * rpm + o.sport * 2); this.popT = 0.05; }
      if (o.turbo && this.boostWas > 0.45) this.sigh(0.16 + 0.1 * this.boostWas);
      this.high = 0;
    }
    if (this.pops > 0 && on && (this.popT -= dt) <= 0) {
      if (thr > 0.3 || rpm < 0.2) this.pops = 0; else { this.pop((0.10 + Math.random() * 0.16) * o.sport * Math.min(1, this.pops / 3 + 0.35)); this.pops--; this.popT = 0.05 + Math.random() * 0.17; }
    }
    // a quick gearbox barks on every shift up under load
    if (on && o.gear > this.gear && o.gear > 1 && thr > 0.7 && o.sport && o.quick) this.pop(0.2 * o.sport);
    this.gear = o.gear; this.last = thr; this.boostWas = this.boost;
  }

  // traffic that goes past: the first frame a car is behind the bumper after it was ahead
  passing(cars, car, on) {
    if (!on || car.speed < 6) return;
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), p = car.position;
    for (const q of cars) {
      const n = q.node.position, dx = n.x - p.x, dz = n.z - p.z; if (dx * dx + dz * dz > 900) { if (this.side.has(q)) this.side.delete(q); continue; }
      const f = dx * s + dz * c, l = dx * c - dz * s, was = this.side.get(q); this.side.set(q, f);
      if (!(was > 0 && f <= 0) || Math.abs(l) > 5.5) continue;
      const rel = Math.hypot(car.vx - Math.sin(q.yaw) * q.v, car.vz - Math.cos(q.yaw) * q.v); if (rel < 11) continue;
      this.rush(Math.sign(l) || 1, clamp(rel / 45, 0.12, 0.5) * clamp(1.4 - Math.abs(l) / 5.5, 0.4, 1));
    }
  }
}

export const turbo = (spec) => (spec.eng && ENGINES[spec.eng] ? Boolean(ENGINES[spec.eng].turbo) : TURBO.test(spec.name || ''));
