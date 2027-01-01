// The engine of a fast car is a recording of a real one (web-assets/audio_extra/eng_r_*, authors in CREDITS.md). Out of each
// recording come a few loops of even revs: at idle, in the middle, high up. The loop nearest to the revs of the crank plays,
// turned faster or slower so that its own firing is the crank's; between two loops one fades into the other.
// [file, the revs it was recorded at]
const V12 = [['v12_a', 732], ['v12_b', 2114], ['v12_c', 3596]];          // a supercar at a track day
const V10 = [['v10_a', 811], ['v10_b', 1874], ['v10_c', 3283]];          // Audi R8 V10: the engine of the Huracán as well
const FV8 = [['fv8_a', 1060], ['fv8_b', 2757]];                          // Ferrari V8, flat crank
const CV8 = [['cv8_a', 850], ['cv8_b', 2586]];                           // Maserati GranTurismo V8
const USV8 = [['usv8_a', 924], ['usv8_b', 1668], ['usv8_c', 2175]];      // Corvette C6 and C8
const HEMI = [['usv8_a', 924], ['mus_b', 3375]];                         // a muscle car
const F6 = [['f6_a', 1158], ['f6_b', 1542], ['f6_c', 2602]];             // Porsche 911
const I6 = [['i6_a', 1080], ['i6_b', 2800]];                             // BMW M3
const JDM = [['jdm_a', 879], ['jdm_m', 3462], ['jdm_b', 4995]];          // a tuned turbo import on the rollers
const V6 = [['v6_a', 850], ['v6_b', 1965]];                              // Mitsubishi 3000GT V6

// deep: played this much lower than the crank turns (sixteen cylinders of eight litres, and no free recording of them)
export const ENGINES = {
  lam_v12: { loops: V12 }, lam_v12c: { loops: V12 }, amg_v12: { loops: V12 }, lam_v10: { loops: V10 }, viper_v10: { loops: V10 },
  bug_w16: { loops: CV8, turbo: 1, deep: 0.84 }, mcl_v8: { loops: FV8, turbo: 1 }, koe_v8: { loops: FV8, turbo: 1 },
  gtr_v8: { loops: CV8 }, amg_v8: { loops: CV8, turbo: 1 }, bmw_v8: { loops: CV8, turbo: 1 },
  us_v8: { loops: USV8 }, hemi_sc: { loops: HEMI, blower: 14 },
  por_f6: { loops: F6 }, por_f6t: { loops: F6, turbo: 1 }, bmw_i6: { loops: I6 }, bmw_i6t: { loops: I6, turbo: 1 },
  jz_i6t: { loops: JDM, turbo: 1 }, vr_v6t: { loops: JDM, turbo: 1 }, rot2: { loops: JDM, turbo: 1 }, nsx_v6: { loops: V6 },
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('real') === '0';

export class EngineReal {
  // bus: where the other recordings of the engine go as well, so that the foot on the throttle opens and shuts the same pipe (carVoice.js)
  constructor(audio, bus) {
    const c = audio.ctx; this.audio = audio; this.c = c; this.bus = bus; this.key = ''; this.set = null; this.job = 0;
    this.gain = c.createGain(); this.gain.gain.value = 0; this.gain.connect(bus);
  }

  // true once this car's engine has its loops; until then the common recordings play
  use(spec) {
    const E = !OFF && spec.eng ? ENGINES[spec.eng] : null;
    if (!E) { if (this.key) { this.key = ''; this.job++; this._drop(); } return false; }
    if (spec.eng !== this.key) { this.key = spec.eng; this._build(E); }
    return Boolean(this.set);
  }

  _drop() {
    const s = this.set; this.set = null; if (!s) return;
    const t = this.c.currentTime; this.gain.gain.setTargetAtTime(0, t, 0.03);
    for (const l of s.loops) { l.g.gain.setTargetAtTime(0, t, 0.03); l.src.stop(t + 0.3); }
    if (s.whine) { s.whine.g.gain.setTargetAtTime(0, t, 0.03); s.whine.osc.stop(t + 0.3); }
  }

  async _build(E) {
    const job = ++this.job, c = this.c; this._drop();
    const bufs = await Promise.all(E.loops.map(([f]) => this.audio._loadExtra(`eng_r_${f}.ogg`)));
    if (job !== this.job || bufs.some((b) => !b)) return;
    const loops = E.loops.map(([, rpm], i) => {
      const src = c.createBufferSource(), g = c.createGain(); src.buffer = bufs[i]; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(this.gain); src.start(0, Math.random() * bufs[i].duration * 0.9);
      return { src, g, rpm: rpm / (E.deep || 1) };
    });
    let whine = null;          // the blower of a supercharged engine sings over it
    if (E.blower) { const osc = c.createOscillator(), bp = c.createBiquadFilter(), g = c.createGain(); osc.type = 'sawtooth'; bp.type = 'bandpass'; bp.Q.value = 5; g.gain.value = 0; osc.connect(bp); bp.connect(g); g.connect(this.audio.out); osc.start(); whine = { osc, bp, g }; }
    this.set = { E, loops, whine };
  }

  // on: the player sits in this car. rpm: of the crank; thr 0..1; n: the revs as a share of the engine's range
  update(on, rpm, thr, n) {
    const s = this.set; if (!s) return;
    const t = this.c.currentTime, L = s.loops; let i = 0; while (i < L.length - 2 && rpm > L[i + 1].rpm) i++;
    const f = L.length < 2 ? 0 : clamp(Math.log(rpm / L[i].rpm) / Math.log(L[i + 1].rpm / L[i].rpm), 0, 1);
    for (let j = 0; j < L.length; j++) {
      const l = L[j], w = L.length < 2 ? 1 : j === i ? Math.cos(f * 1.5708) : j === i + 1 ? Math.sin(f * 1.5708) : 0;
      l.g.gain.setTargetAtTime(w, t, 0.03); l.src.playbackRate.setTargetAtTime(clamp(rpm / l.rpm, 0.35, 4), t, 0.015);
    }
    const db = -25 + 11 * thr + 6 * n;          // the loops lie at -20 dB; the pipe's filter and shelf come after (carVoice.js)
    this.gain.gain.setTargetAtTime(on ? 10 ** (db / 20) * 7 : 0, t, 0.05);
    if (s.whine) { const f0 = (rpm / 60) * s.E.blower; s.whine.osc.frequency.setTargetAtTime(f0, t, 0.02); s.whine.bp.frequency.setTargetAtTime(f0 * 2, t, 0.02); s.whine.g.gain.setTargetAtTime(on ? (0.004 + 0.02 * thr * thr) * clamp(n * 1.6, 0.15, 1) : 0, t, 0.05); }
  }
}
