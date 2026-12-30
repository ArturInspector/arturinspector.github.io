// Sounds made on the spot, no files: a yell, a ram, a siren, a car alarm, things breaking.
export class Sfx {
  constructor(audio) { this.audio = audio; }
  get ctx() { const c = this.audio.ctx; return c && c.state === 'running' && this.audio.out ? c : null; }

  _out(x, z, vol, ref = 14) {
    const c = this.ctx, g = c.createGain(); g.gain.value = vol;
    if (x === undefined) { g.connect(this.audio.out); return g; }
    const p = c.createPanner(); p.panningModel = 'equalpower'; p.refDistance = ref; p.maxDistance = 160;
    p.positionX.value = x; p.positionY.value = 1.5; p.positionZ.value = z; g.connect(p); p.connect(this.audio.out); g._p = p;
    return g;
  }

  // a throat: a saw through two formants; f is the line of the pitch [[time, Hz]...], shake the tremble
  _voice(x, z, f, forms, vol, shake = 6, depth = 0.03) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, end = f[f.length - 1][0], o = c.createOscillator(), env = c.createGain(), out = this._out(x, z, vol);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f[0][1], t);
    for (const [s, hz] of f.slice(1)) o.frequency.linearRampToValueAtTime(hz, t + s);
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = shake; lg.gain.value = f[0][1] * depth; l.connect(lg).connect(o.frequency);
    env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(1, t + 0.04); env.gain.setValueAtTime(1, t + end * 0.7); env.gain.linearRampToValueAtTime(0.0001, t + end);
    if (depth > 0.05) { const a = c.createGain(); a.gain.value = 0.45; l.connect(a).connect(env.gain); }
    for (const [hz, q, g] of forms) { const b = c.createBiquadFilter(), k = c.createGain(); b.type = 'bandpass'; b.frequency.value = hz; b.Q.value = q; k.gain.value = g; o.connect(b).connect(k).connect(env); }
    env.connect(out); o.start(t); l.start(t); o.stop(t + end); l.stop(t + end);
  }

  yell(x, z, woman = false) {
    const k = (woman ? 1.75 : 1) * (0.88 + Math.random() * 0.28), d = 0.6 + Math.random() * 0.6;
    this._voice(x, z, [[0, 210 * k], [0.12, 330 * k], [d * 0.6, 290 * k], [d, 130 * k]], woman ? [[950, 6, 1.6], [1500, 8, 1.1], [3000, 6, 0.4]] : [[750, 6, 1.6], [1150, 8, 1.1], [2600, 6, 0.4]], 1.1);
  }

  bleat(x, z) { const k = 0.9 + Math.random() * 0.25; this._voice(x, z, [[0, 250 * k], [0.2, 300 * k], [0.95, 235 * k]], [[620, 5, 1.7], [1750, 7, 1.2], [2700, 6, 0.5]], 1.0, 9, 0.09); }

  _noise(sec) {
    const c = this.ctx, b = (this._nb ??= (() => { const n = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return n; })());
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.start(0, Math.random()); s.stop(c.currentTime + sec); return s;
  }

  // a street door on dry hinges
  creak(x, z, vol = 0.5) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), n = 14, k = 0.85 + Math.random() * 0.3;
    o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 1900 * k; f.Q.value = 7; g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < n; i++) { const a = t + 0.05 + i * 0.045 + Math.random() * 0.012; o.frequency.setValueAtTime((210 + i * 16 + Math.random() * 40) * k, a); g.gain.setValueAtTime(0.5 * Math.sin((Math.PI * (i + 1)) / (n + 1)), a); g.gain.exponentialRampToValueAtTime(0.02, a + 0.036); }
    g.gain.setValueAtTime(0.0001, t + 0.75); o.connect(f).connect(g).connect(this._out(x, z, vol, 5)); o.start(t); o.stop(t + 0.8);
  }

  // wood / metal / stone / glass / splat
  crack(kind, x, z, vol = 1) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, out = this._out(x, z, vol);
    const burst = (at, dur, hz, q, g, type = 'bandpass') => {
      const s = this._noise(at + dur + 0.05), f = c.createBiquadFilter(), e = c.createGain(); f.type = type; f.frequency.value = hz; f.Q.value = q;
      e.gain.setValueAtTime(0.0001, t); e.gain.setValueAtTime(g, t + at + 0.001); e.gain.exponentialRampToValueAtTime(0.0008, t + at + dur); s.connect(f).connect(e).connect(out);
    };
    const ring = (at, hz, dur, g) => { const o = c.createOscillator(), e = c.createGain(); o.frequency.value = hz; o.type = 'triangle'; e.gain.setValueAtTime(0.0001, t); e.gain.setValueAtTime(g, t + at + 0.001); e.gain.exponentialRampToValueAtTime(0.0005, t + at + dur); o.connect(e).connect(out); o.start(t); o.stop(t + at + dur + 0.02); };
    if (kind === 'wood') { burst(0, 0.09, 1400, 1, 1.4); burst(0.05, 0.12, 700, 1, 1.1); burst(0.15, 0.08, 1900, 2, 0.7); burst(0.32, 0.07, 1100, 2, 0.4); }
    else if (kind === 'knock') { for (const [a, g] of [[0, 1.1], [0.07, 0.5], [0.13, 0.3]]) { burst(a, 0.07, 190, 1.2, 1.6 * g, 'lowpass'); burst(a, 0.03, 2300, 2, 0.35 * g); } ring(0.02, 260, 0.12, 0.2); }      // a locked door in its frame
    else if (kind === 'metal') { burst(0, 0.06, 3000, 1, 0.9); [410, 933, 1621, 2590].forEach((h, i) => { ring(i * 0.004, h * (0.9 + Math.random() * 0.2), 0.7 - i * 0.1, 0.28); ring(0.22 + i * 0.01, h * 1.07, 0.3, 0.12); }); }
    else if (kind === 'glass') { burst(0, 0.25, 5200, 0.8, 0.9, 'highpass'); for (let i = 0; i < 9; i++) ring(0.03 + Math.random() * 0.5, 2500 + Math.random() * 4500, 0.12, 0.12); }
    else if (kind === 'splat') { burst(0, 0.16, 420, 1.2, 1.6, 'lowpass'); burst(0.06, 0.2, 1800, 0.8, 0.35); }
    else { burst(0, 0.22, 320, 0.7, 2, 'lowpass'); burst(0.02, 0.3, 1200, 0.6, 0.6); burst(0.25, 0.2, 900, 0.8, 0.35); }
  }

  alarm(x, z) {
    const c = this.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'square'; g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 9; i++) { g.gain.setValueAtTime(0.16, t + i * 0.42); g.gain.setValueAtTime(0, t + i * 0.42 + 0.21); o.frequency.setValueAtTime(i % 2 ? 940 : 1240, t + i * 0.42); }
    o.connect(g).connect(this._out(x, z, 1)); o.start(t); o.stop(t + 3.8);
  }

  // a siren that follows its car: siren.at(x, z), siren.stop()
  siren() {
    const c = this.ctx; if (!c) return null;
    const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), f = c.createBiquadFilter(), out = this._out(0, 0, 0.16, 18);
    o.type = 'sawtooth'; o.frequency.value = 900; l.type = 'triangle'; l.frequency.value = 0.55; lg.gain.value = 420; f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.8;
    l.connect(lg).connect(o.frequency); o.connect(f).connect(out); o.start(); l.start();
    return { at: (x, z) => { out._p.positionX.value = x; out._p.positionZ.value = z; }, stop: () => { o.stop(); l.stop(); out.disconnect(); } };
  }
}
