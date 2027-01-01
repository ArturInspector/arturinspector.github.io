// The voice of an engine made out of what the engine is: how many cylinders it has, in what order and on which bank they fire,
// and what pipe they blow into. Every firing is a knock of pressure that rings in the pipe and hisses. A second or so of such
// knocks is laid into a loop at several revs, once per car, and the loops are played at the pitch the revs call for.
// So a V12 at 8500 fires 850 times a second and a cross-plane V8 at 3000 only 200, with its two banks out of step: nothing is
// "a recording pitched up". No file is loaded.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const TAU = Math.PI * 2;

// fire: crank angle of every firing in the two turns of a cycle; bank: which pipe it goes into
const even = (n, banks) => ({ fire: Array.from({ length: n }, (_, i) => (720 / n) * i), bank: Array.from({ length: n }, (_, i) => i % banks), banks });
export const LAY = {
  i4: even(4, 1),
  i6: even(6, 1),
  i6t: even(6, 2),                       // two turbos, three cylinders each
  v6: even(6, 2),
  f6: even(6, 2),
  v8f: even(8, 2),                       // flat crank: left, right, left, right
  v8x: { fire: [0, 90, 180, 270, 360, 450, 540, 630], bank: [0, 1, 1, 0, 1, 0, 0, 1], banks: 2 },          // cross crank: each bank fires 90, 180, 270, 180 apart
  v10: { fire: [0, 90, 144, 234, 288, 378, 432, 522, 576, 666], bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], banks: 2 },      // 90° block, common pins: 90 and 54 in turn
  v12: even(12, 2),
  w16: even(16, 2),
  rot2: even(4, 1),                      // two rotors, each fires once a turn of the shaft
};

// pipe: [Hz, ms it rings, how loud] of what one knock leaves in the pipe; hiss: [Hz, width, ms, how loud] of the gas that rushes out with it;
// bank: how unlike the two banks are (the burble of a cross crank, 0 = one pipe); rough: how unlike one firing is to the next; lp: what the silencer lets through;
// drive: how hard the pipe is driven; turbo: a turbine sits in the pipe (carVoice.js); blower: the whine of a supercharger, turns of its tone per turn of the crank
export const ENGINES = {
  lam_v12: { lay: 'v12', pipe: [[190, 26, 0.85], [420, 18, 1.0], [980, 9, 0.85], [2300, 5, 0.5]], hiss: [2700, 0.8, 7, 0.5], bank: 0.25, rough: 0.32, lp: 7800, drive: 1.7 },
  lam_v12c: { lay: 'v12', pipe: [[160, 30, 1.0], [360, 20, 1.0], [820, 10, 0.75], [1900, 6, 0.35]], hiss: [2100, 0.7, 9, 0.6], bank: 0.3, rough: 0.42, lp: 6200, drive: 1.5 },
  amg_v12: { lay: 'v12', pipe: [[210, 22, 0.75], [470, 15, 1.0], [1100, 9, 1.0], [2600, 5, 0.62]], hiss: [3000, 0.8, 6, 0.5], bank: 0.2, rough: 0.28, lp: 9200, drive: 1.9 },
  lam_v10: { lay: 'v10', pipe: [[170, 24, 0.8], [390, 16, 1.0], [760, 10, 0.95], [1700, 6, 0.5]], hiss: [2400, 0.8, 7, 0.5], bank: 0.5, rough: 0.34, lp: 7200, drive: 1.7 },
  viper_v10: { lay: 'v10', pipe: [[75, 45, 1.0], [150, 30, 1.0], [320, 15, 0.7], [800, 8, 0.32]], hiss: [1500, 0.7, 10, 0.45], bank: 0.75, rough: 0.45, lp: 3900, drive: 1.4 },
  bug_w16: { lay: 'w16', pipe: [[70, 45, 1.0], [140, 32, 1.0], [300, 16, 0.6], [700, 8, 0.25]], hiss: [1500, 0.7, 9, 0.4], bank: 0.3, rough: 0.3, lp: 2700, drive: 1.3, turbo: 1 },
  mcl_v8: { lay: 'v8f', pipe: [[150, 22, 0.9], [330, 15, 1.0], [720, 9, 0.8], [1500, 6, 0.4]], hiss: [2200, 0.8, 7, 0.45], bank: 0.2, rough: 0.32, lp: 5400, drive: 1.6, turbo: 1 },
  gtr_v8: { lay: 'v8f', pipe: [[180, 20, 0.8], [400, 14, 1.0], [900, 9, 0.9], [2100, 5, 0.5]], hiss: [2600, 0.8, 6, 0.5], bank: 0.25, rough: 0.3, lp: 8200, drive: 2.0 },
  amg_v8: { lay: 'v8x', pipe: [[85, 40, 1.0], [170, 28, 1.0], [340, 14, 0.7], [900, 7, 0.3]], hiss: [1600, 0.7, 9, 0.4], bank: 0.8, rough: 0.4, lp: 3900, drive: 1.5, turbo: 1 },
  bmw_v8: { lay: 'v8x', pipe: [[80, 40, 1.0], [165, 26, 0.9], [330, 13, 0.55], [800, 7, 0.22]], hiss: [1400, 0.7, 9, 0.35], bank: 0.6, rough: 0.35, lp: 3100, drive: 1.3, turbo: 1 },
  us_v8: { lay: 'v8x', pipe: [[80, 45, 1.0], [160, 30, 1.0], [330, 16, 0.8], [800, 8, 0.4]], hiss: [1700, 0.7, 10, 0.5], bank: 1.0, rough: 0.46, lp: 4600, drive: 1.6 },
  hemi_sc: { lay: 'v8x', pipe: [[75, 48, 1.0], [150, 32, 1.0], [310, 16, 0.8], [760, 8, 0.38]], hiss: [1600, 0.7, 10, 0.5], bank: 1.0, rough: 0.5, lp: 4300, drive: 1.7, blower: 14 },
  koe_v8: { lay: 'v8x', pipe: [[110, 30, 1.0], [240, 20, 1.0], [520, 12, 0.8], [1200, 7, 0.45]], hiss: [2000, 0.8, 8, 0.45], bank: 0.55, rough: 0.36, lp: 5200, drive: 1.6, turbo: 1 },
  por_f6: { lay: 'f6', pipe: [[140, 24, 0.8], [310, 18, 1.0], [650, 11, 0.9], [1500, 6, 0.5]], hiss: [2300, 0.8, 7, 0.5], bank: 0.35, rough: 0.32, lp: 7200, drive: 1.7 },
  por_f6t: { lay: 'f6', pipe: [[115, 30, 1.0], [250, 20, 1.0], [540, 12, 0.6], [1200, 7, 0.28]], hiss: [1700, 0.7, 9, 0.4], bank: 0.4, rough: 0.38, lp: 3900, drive: 1.4, turbo: 1 },
  bmw_i6: { lay: 'i6', pipe: [[130, 24, 0.8], [300, 16, 1.0], [700, 10, 0.9], [1600, 6, 0.55]], hiss: [2400, 0.8, 7, 0.45], bank: 0, rough: 0.3, lp: 6600, drive: 1.7 },
  bmw_i6t: { lay: 'i6t', pipe: [[115, 28, 0.95], [250, 18, 1.0], [540, 11, 0.7], [1200, 6, 0.32]], hiss: [1800, 0.7, 8, 0.4], bank: 0.3, rough: 0.32, lp: 4300, drive: 1.5, turbo: 1 },
  jz_i6t: { lay: 'i6t', pipe: [[110, 28, 0.9], [250, 18, 1.0], [560, 11, 0.8], [1300, 6, 0.4]], hiss: [2000, 0.7, 8, 0.45], bank: 0.25, rough: 0.34, lp: 4900, drive: 1.6, turbo: 1 },
  vr_v6t: { lay: 'v6', pipe: [[120, 26, 0.9], [270, 17, 1.0], [600, 10, 0.7], [1400, 6, 0.35]], hiss: [1900, 0.7, 8, 0.42], bank: 0.35, rough: 0.33, lp: 4600, drive: 1.5, turbo: 1 },
  nsx_v6: { lay: 'v6', pipe: [[150, 22, 0.8], [340, 15, 1.0], [760, 10, 0.9], [1800, 6, 0.5]], hiss: [2500, 0.8, 7, 0.45], bank: 0.3, rough: 0.3, lp: 6900, drive: 1.7 },
  rot2: { lay: 'rot2', pipe: [[160, 18, 0.9], [380, 12, 1.0], [900, 8, 1.0], [2200, 5, 0.6]], hiss: [2800, 0.7, 6, 0.7], bank: 0, rough: 0.5, lp: 7200, drive: 2.0, turbo: 1 },
};

const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// one loop: a whole number of cycles at about `rpm`. Returns { data, rpm: the revs it really holds }
export function engineLoop(E, rpm, red, sr, seed = 1) {
  const L = LAY[E.lay], nf = L.fire.length, R = rng(seed * 7919 + Math.round(rpm)), gauss = () => (R() + R() + R() - 1.5) * 1.15;
  const K = Math.max(8, Math.round((1.25 * sr) / ((120 / rpm) * sr))), N = Math.round(K * (120 / rpm) * sr), cyc = N / K, out = new Float32Array(N);
  const br = clamp(rpm / red, 0, 1), tilt = (f) => (f < 260 ? 1.15 - 0.45 * br : f > 700 ? 0.3 + 0.7 * br : 0.8 + 0.2 * br);
  // what one knock leaves in the pipe of each bank, and a handful of hisses to pick from
  const ring = [], hiss = [], tail = Math.max(...E.pipe.map((p) => p[1])) / 1000, len = Math.min(N, Math.round(Math.min(0.1, 4.6 * tail) * sr));
  for (let b = 0; b < L.banks; b++) {
    const det = 1 + (b - (L.banks - 1) / 2) * 0.07 * E.bank, t = new Float32Array(len);
    for (const [f, ms, g] of E.pipe) { const w = (TAU * f * det) / sr, d = Math.exp(-1 / ((ms / 1000) * sr)), gg = g * tilt(f); let e = 1; for (let n = 0; n < len; n++) { t[n] += gg * e * Math.sin(w * n); e *= d; } }
    ring.push(t);
    const [hf, hw, hms] = E.hiss, hl = Math.min(N, Math.round((4 * hms / 1000) * sr)), set = [], w = (TAU * hf * det) / sr, r = 1 - (Math.PI * hf * hw) / sr / 2, a1 = 2 * r * Math.cos(w), a2 = -r * r;
    for (let v = 0; v < 6; v++) {
      const h = new Float32Array(hl), d = Math.exp(-1 / ((hms / 1000) * sr)); let y1 = 0, y2 = 0, e = 1, pk = 0;
      for (let n = 0; n < hl; n++) { const y = (R() * 2 - 1) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; h[n] = y * e * (1 - Math.exp(-n / (0.0005 * sr))); e *= d; pk = Math.max(pk, Math.abs(h[n])); }
      for (let n = 0; n < hl; n++) h[n] /= pk || 1;
      set.push(h);
    }
    hiss.push(set);
  }
  // the gap to the firing before it in the same pipe: a knock that comes on the heels of another is weaker
  const gap = L.fire.map((a, i) => { let j = i; do j = (j - 1 + nf) % nf; while (L.bank[j] !== L.bank[i]); return ((a - L.fire[j] + 720) % 720) || 720; }), mean = 720 / (nf / L.banks);
  const cyl = L.fire.map(() => gauss() * 0.07), lope = E.rough * (1 + 1.6 * (1 - br) * (1 - br));
  const add = (src, at, k) => { let p = Math.floor(at), f = at - p, a = k * (1 - f), b = k * f, n = src.length; p = ((p % N) + N) % N; for (let i = 0; i < n; i++) { const s = src[i], q = p + i; out[q < N ? q : q - N] += s * a; out[q + 1 < N ? q + 1 : q + 1 - N] += s * b; } };
  for (let k = 0; k < K; k++) for (let i = 0; i < nf; i++) {
    const b = L.bank[i], a = (1 + cyl[i]) * (1 + E.bank * 0.5 * (gap[i] / mean - 1)) * (1 + lope * 0.16 * gauss());
    const at = (k + L.fire[i] / 720) * cyc + b * E.bank * 0.0009 * sr + lope * 0.012 * (cyc / nf) * gauss();
    add(ring[b], at, a); add(hiss[b][Math.floor(R() * 6)], at, a * E.hiss[3] * (0.45 + 0.75 * br));
  }
  // the pipe is driven hard, then the silencer; both passes go twice round so that the end of the loop meets its start
  let pk = 0; for (let n = 0; n < N; n++) pk = Math.max(pk, Math.abs(out[n]));
  const dr = E.drive * (0.7 + 0.5 * br) / (pk || 1); for (let n = 0; n < N; n++) out[n] = Math.tanh(out[n] * dr);
  const kl = 1 - Math.exp((-TAU * E.lp * (0.55 + 0.45 * br)) / sr), kh = Math.exp((-TAU * 32) / sr); let l1 = 0, l2 = 0, hp = 0, x1 = 0;
  for (let pass = 0; pass < 2; pass++) for (let n = 0; n < N; n++) { l1 += (out[n] - l1) * kl; l2 += (l1 - l2) * kl; hp = kh * (hp + l2 - x1); x1 = l2; if (pass) out[n] = hp; }
  let sq = 0; for (let n = 0; n < N; n++) sq += out[n] * out[n];
  const g = 0.2 / Math.sqrt(sq / N || 1); for (let n = 0; n < N; n++) out[n] *= g;
  return { data: out, rpm: (K * 120 * sr) / N };
}

// the revs the loops are laid at: from idle to the red line, each about 1.7 times the one before
export function engineRefs(idle, red) { const n = Math.max(2, Math.ceil(Math.log((red * 1.03) / idle) / Math.log(1.7))), q = ((red * 1.03) / idle) ** (1 / n); return { q, at: Array.from({ length: n + 1 }, (_, i) => idle * q ** i) }; }

const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('synth') === '0';

export class EngineSynth {
  // bus: where the engine's recordings go as well, so that the foot on the throttle opens and shuts the same pipe (carVoice.js)
  constructor(audio, bus) {
    const c = audio.ctx; this.audio = audio; this.c = c; this.bus = bus; this.key = ''; this.set = null; this.job = 0;
    this.gain = c.createGain(); this.gain.gain.value = 0; this.gain.connect(bus);
  }

  // true once this car's engine has its loops; until then the recordings play
  use(spec) {
    const E = !OFF && spec.eng ? ENGINES[spec.eng] : null;
    if (!E) { if (this.key) { this.key = ''; this.job++; this._drop(); } return false; }
    const idle = spec.tq[0][0] + 120, red = spec.tq[spec.tq.length - 1][0], key = `${spec.eng}:${idle}:${red}`;
    if (key !== this.key) { this.key = key; this._build(E, idle, red); }
    return Boolean(this.set);
  }

  _drop() {
    const s = this.set; this.set = null; if (!s) return;
    const t = this.c.currentTime; this.gain.gain.setTargetAtTime(0, t, 0.03);
    for (const l of s.loops) { l.g.gain.setTargetAtTime(0, t, 0.03); l.src.stop(t + 0.3); }
    if (s.whine) { s.whine.g.gain.setTargetAtTime(0, t, 0.03); s.whine.osc.stop(t + 0.3); }
  }

  async _build(E, idle, red) {
    const job = ++this.job, c = this.c, refs = engineRefs(idle, red), made = []; this._drop();
    for (const r of refs.at) {
      const L = engineLoop(E, r, red, c.sampleRate, 3); made.push(L);
      await new Promise((ok) => setTimeout(ok, 0));          // one loop a turn: the picture does not stall
      if (job !== this.job) return;
    }
    const loops = made.map((L) => {
      const buf = c.createBuffer(1, L.data.length, c.sampleRate); buf.getChannelData(0).set(L.data);
      const src = c.createBufferSource(), g = c.createGain(); src.buffer = buf; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(this.gain); src.start(0, Math.random() * buf.duration * 0.9);
      return { src, g, rpm: L.rpm };
    });
    let whine = null;
    if (E.blower) { const osc = c.createOscillator(), bp = c.createBiquadFilter(), g = c.createGain(); osc.type = 'sawtooth'; bp.type = 'bandpass'; bp.Q.value = 5; g.gain.value = 0; osc.connect(bp); bp.connect(g); g.connect(this.audio.out); osc.start(); whine = { osc, bp, g }; }
    this.set = { E, idle, red, q: refs.q, loops, whine };
  }

  // on: the player sits in this car. rpm: of the crank; thr 0..1; n: the revs as a share of the engine's range
  update(on, rpm, thr, n) {
    const s = this.set; if (!s) return;
    const t = this.c.currentTime, x = clamp(Math.log(Math.max(rpm, s.idle) / s.idle) / Math.log(s.q), 0, s.loops.length - 1.001), i = Math.floor(x), f = x - i;
    for (let j = 0; j < s.loops.length; j++) {
      const l = s.loops[j], w = j === i ? Math.cos(f * 1.5708) : j === i + 1 ? Math.sin(f * 1.5708) : 0;
      l.g.gain.setTargetAtTime(w, t, 0.02); if (w > 0 || Math.abs(j - x) < 1.6) l.src.playbackRate.setTargetAtTime(clamp(rpm / l.rpm, 0.3, 3.4), t, 0.012);
    }
    const db = -23 + 12 * thr + 6 * n - 3;
    this.gain.gain.setTargetAtTime(on ? 10 ** (db / 20) * 5 : 0, t, 0.04);          // the loops are laid quiet (rms 0.2 before the pipe's filter)
    if (s.whine) { const f0 = (rpm / 60) * s.E.blower; s.whine.osc.frequency.setTargetAtTime(f0, t, 0.02); s.whine.bp.frequency.setTargetAtTime(f0 * 2, t, 0.02); s.whine.g.gain.setTargetAtTime(on ? (0.006 + 0.03 * thr * thr) * clamp(n * 1.6, 0.15, 1) : 0, t, 0.05); }
  }
}
