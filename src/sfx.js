// Sounds made on the spot, no files: a yell, a ram, a car alarm, things breaking. The siren alone is a recording.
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

  // Recorded voices (web-assets/audio_extra/vox_*, CREDITS.md): a man or a woman who is hurt, or one who shouts after the car
  yell(x, z, woman = false, kind = 'hurt') {
    const r = (n) => 1 + Math.floor(Math.random() * n); let name;
    for (let i = 0; i < 4; i++) {
      name = kind === 'shout' ? `vox_y_${r(10)}` : woman ? (Math.random() < 0.65 ? `vox_f_${r(3)}` : `vox_h_${r(6)}`) : Math.random() < 0.6 ? `vox_m_${r(15)}` : Math.random() < 0.5 ? `vox_h_${r(6)}` : `vox_g_${r(6)}`;
      if (name !== this._vox) break;
    }
    this._vox = name;
    this.audio.play3d(name, x, z, kind === 'shout' ? -5 : -3, (woman && name[4] !== 'f' ? 1.2 : 1) * (0.95 + Math.random() * 0.1));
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

  // fists.js: the air before a fist, and what comes after it
  whoosh(x, z) { const c = this.ctx; if (!c) return; const t = c.currentTime, s = this._noise(0.25), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(1700, t + 0.09); f.frequency.exponentialRampToValueAtTime(400, t + 0.2); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); s.connect(f).connect(g).connect(this._out(x, z, 0.5, 6)); }
  punch(x, z, k = 1) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, out = this._out(x, z, 0.95 * k, 8), o = c.createOscillator(), e = c.createGain(); o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.11); e.gain.setValueAtTime(1.3, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.15); o.connect(e).connect(out); o.start(t); o.stop(t + 0.16);
    for (const [hz, q, g, d, type] of [[950, 0.9, 1.0, 0.055, 'bandpass'], [330, 0.8, 1.2, 0.09, 'lowpass']]) { const s = this._noise(d + 0.05), f = c.createBiquadFilter(), a = c.createGain(); f.type = type; f.frequency.value = hz * (0.85 + Math.random() * 0.3); f.Q.value = q; a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.001, t + d); s.connect(f).connect(a).connect(out); }
  }
  munch() { const c = this.ctx; if (!c) return; const t = c.currentTime, out = this._out(undefined, undefined, 0.35); for (let i = 0; i < 4; i++) { const s = this._noise(1.2), f = c.createBiquadFilter(), a = c.createGain(), at = t + i * 0.22; f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 900; f.Q.value = 1.2; a.gain.setValueAtTime(0.0001, t); a.gain.setValueAtTime(0.7, at); a.gain.exponentialRampToValueAtTime(0.001, at + 0.09); s.connect(f).connect(a).connect(out); } }
  gold() { const c = this.ctx; if (!c) return; const t = c.currentTime, out = this._out(undefined, undefined, 0.22); [784, 988, 1175, 1568].forEach((hz, i) => { const o = c.createOscillator(), a = c.createGain(), at = t + i * 0.085; o.type = 'triangle'; o.frequency.value = hz; a.gain.setValueAtTime(0.0001, t); a.gain.setValueAtTime(0.0001, at); a.gain.linearRampToValueAtTime(0.8, at + 0.01); a.gain.exponentialRampToValueAtTime(0.001, at + 0.7); o.connect(a).connect(out); o.start(at); o.stop(at + 0.75); }); }
  // water under pressure
  hose() {
    const c = this.ctx; if (!c) return null; const out = this._out(0, 0, 0.55, 12), s = this._noise(600), f = c.createBiquadFilter(), h = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.5; h.type = 'highpass'; h.frequency.value = 700; s.connect(f).connect(h).connect(out);
    return { at: (x, z) => { out._p.positionX.value = x; out._p.positionZ.value = z; }, stop: () => { try { s.stop(); } catch { /* over */ } out.disconnect(); } };
  }

  // a service pistol in the street: the crack, the body, what comes back from the houses
  shot(x, z) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, out = this._out(x, z, 1.25, 26), k = 0.92 + Math.random() * 0.16;
    const n = (at, dur, from, to, g, type = 'lowpass', q = 0.7) => { const s = this._noise(at + dur + 0.1), f = c.createBiquadFilter(), e = c.createGain(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from * k, t + at); f.frequency.exponentialRampToValueAtTime(to * k, t + at + dur); e.gain.setValueAtTime(0.0001, t); e.gain.setValueAtTime(g, t + at + 0.002); e.gain.exponentialRampToValueAtTime(0.0008, t + at + dur); s.connect(f).connect(e).connect(out); };
    n(0, 0.035, 7000, 2600, 1.9, 'highpass'); n(0, 0.16, 3200, 380, 1.7); n(0.05, 0.42, 1300, 240, 0.42, 'bandpass', 0.6); n(0.16, 0.6, 700, 180, 0.2, 'bandpass', 0.5);
    const o = c.createOscillator(), e = c.createGain(); o.frequency.setValueAtTime(190 * k, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.08); e.gain.setValueAtTime(1.3, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.11); o.connect(e).connect(out); o.start(t); o.stop(t + 0.12);
  }
  // handcuffs: the ratchet runs over the teeth and locks
  cuff(x, z) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, out = this._out(x, z, 0.8, 8);
    for (let i = 0; i < 9; i++) { const at = (i < 7 ? i * 0.028 : 0.26 + (i - 7) * 0.05), s = this._noise(at + 0.08), f = c.createBiquadFilter(), e = c.createGain(); f.type = 'bandpass'; f.Q.value = 5; f.frequency.value = (i < 7 ? 5200 + i * 260 : 3100) * (0.95 + Math.random() * 0.1); e.gain.setValueAtTime(0.0001, t); e.gain.setValueAtTime(i < 7 ? 0.5 : 1.1, t + at); e.gain.exponentialRampToValueAtTime(0.0008, t + at + (i < 7 ? 0.018 : 0.06)); s.connect(f).connect(e).connect(out); }
  }
  // a bullet going past the ear; sing: it came off the asphalt
  zip(x, z, sing = false) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, out = this._out(x, z, 0.5, 6), s = this._noise(0.3), f = c.createBiquadFilter(), e = c.createGain();
    f.type = 'bandpass'; f.Q.value = 5; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1100, t + 0.13); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(1.1, t + 0.015); e.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s.connect(f).connect(e).connect(out);
    if (sing) { const o = c.createOscillator(), g = c.createGain(), hz = 2100 + Math.random() * 900; o.type = 'triangle'; o.frequency.setValueAtTime(hz, t + 0.02); o.frequency.exponentialRampToValueAtTime(hz * 0.42, t + 0.36); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4); o.connect(g).connect(out); o.start(t); o.stop(t + 0.42); }
  }
  // a siren that follows its car: siren.at(x, z), siren.stop()
  // a car going up: the crack, the body of it, the long roll between the houses
  boom(x, z) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, out = this._out(x, z, 2.1, 42);
    const n = (at, dur, from, to, g, type = 'lowpass') => { const s = this._noise(at + dur + 0.1), f = c.createBiquadFilter(), e = c.createGain(); f.type = type; f.frequency.setValueAtTime(from, t + at); f.frequency.exponentialRampToValueAtTime(to, t + at + dur); e.gain.setValueAtTime(0.0001, t); e.gain.setValueAtTime(g, t + at + 0.004); e.gain.exponentialRampToValueAtTime(0.0008, t + at + dur); s.connect(f).connect(e).connect(out); };
    n(0, 0.09, 6500, 1500, 1.5, 'highpass'); n(0, 0.75, 2400, 130, 2.2); n(0.06, 2.6, 520, 60, 1.5); n(0.5, 3.4, 230, 45, 0.7);
    const o = c.createOscillator(), e = c.createGain(); o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(26, t + 0.9); e.gain.setValueAtTime(2.0, t); e.gain.exponentialRampToValueAtTime(0.001, t + 1.3); o.connect(e).connect(out); o.start(t); o.stop(t + 1.35);
    for (let i = 0; i < 9; i++) n(0.45 + Math.random() * 1.7, 0.05 + Math.random() * 0.08, 2600 + Math.random() * 2600, 1300, 0.16, 'bandpass');       // what flew up comes down
  }
  // burning: a low breath and crackle, for as long as it burns
  fire() {
    const c = this.ctx; if (!c) return null; const out = this._out(0, 0, 0.0001, 7), s = this._noise(120), f = c.createBiquadFilter(), k = this._noise(120), h = c.createBiquadFilter(), w = c.createWaveShaper(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = 420; s.connect(f).connect(out);
    const v = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 511.5) - 1; v[i] = Math.abs(x) > 0.965 ? Math.sign(x) : 0; } w.curve = v; h.type = 'bandpass'; h.frequency.value = 2300; h.Q.value = 0.5; g.gain.value = 0.55; k.playbackRate.value = 0.16; k.connect(w).connect(h).connect(g).connect(out);
    return { at: (x, z, a = 1) => { out._p.positionX.value = x; out._p.positionZ.value = z; out.gain.value = 0.9 * a; }, stop: () => { try { s.stop(); k.stop(); } catch { /* over */ } out.disconnect(); } };
  }

  // a heavy helicopter: the slap of the blades, the whine of the turbines
  rotor() {
    const c = this.ctx; if (!c) return null; const out = this._out(0, 0, 0.9, 34), s = this._noise(3600), f = c.createBiquadFilter(), a = c.createGain(), l = c.createOscillator(), lg = c.createGain(), w = c.createOscillator(), wf = c.createBiquadFilter(), wg = c.createGain(), b = c.createOscillator(), bg = c.createGain();
    f.type = 'lowpass'; f.frequency.value = 330; a.gain.value = 0.35; l.type = 'sawtooth'; l.frequency.value = 15.8; lg.gain.value = 0.5; l.connect(lg).connect(a.gain); s.connect(f).connect(a).connect(out);
    b.type = 'triangle'; b.frequency.value = 15.8 * 4; bg.gain.value = 0.22; b.connect(bg).connect(a); w.type = 'sawtooth'; w.frequency.value = 610; wf.type = 'bandpass'; wf.frequency.value = 1900; wf.Q.value = 3; wg.gain.value = 0.02; w.connect(wf).connect(wg).connect(out); l.start(); b.start(); w.start();
    return { at: (x, y, z) => { out._p.positionX.value = x; out._p.positionY.value = y; out._p.positionZ.value = z; }, stop: () => { l.stop(); b.stop(); w.stop(); s.stop(); out.disconnect(); } };
  }

  // a recording of a real siren (audio_extra/siren_wail, CREDITS.md), kept soft: it is heard, it does not hurt
  siren() {
    const c = this.ctx; if (!c) return null;
    const f = c.createBiquadFilter(), out = this._out(0, 0, 0.5, 16); f.type = 'lowpass'; f.frequency.value = 3200; f.Q.value = 0.5; f.connect(out);
    let src = null, over = false;
    this.audio._loadExtra('siren_wail.ogg').then((buf) => { if (over || !buf) return; src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(f); src.start(0, Math.random() * buf.duration); });
    return { at: (x, z) => { out._p.positionX.value = x; out._p.positionZ.value = z; }, stop: () => { over = true; try { src?.stop(); } catch { /* over */ } out.disconnect(); } };
  }
}
