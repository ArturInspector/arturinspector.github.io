import { clamp, lerp } from './config.js';
import { CarVoice, turbo } from './carVoice.js';
import { EngineReal } from './engineReal.js';
import { LANG } from './i18n.js';
import { LITE } from './phoneMem.js';

// Port of ChuyAudio.gd using Web Audio API:
// - Hard limiter (DynamicsCompressorNode)
// - Ambient beds (city / traffic / park) crossfaded by road distance & day/evening
// - Player engine by its real revs and load, tyres: squeal on asphalt, hiss on snow and in the wet
// - 4 nearest AI traffic/bus spatial PannerNode loops
// - Crosswalk beeper, random Bishkek horns (single/double), footsteps, crashes, doors, phone/order UI
const N_TRAFFIC = 4;
// Safari before 18.4 cannot read .ogg: the hosted build keeps an .mp3 next to each of them (scripts/web/build_static.mjs)
const EXT = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';

// phones have one small speaker: two channels of the same street are twice the memory
function mono(b) {
  if (b.numberOfChannels < 2) return b;
  const m = new AudioBuffer({ length: b.length, numberOfChannels: 1, sampleRate: b.sampleRate }), o = m.getChannelData(0), L = b.getChannelData(0), R = b.getChannelData(1);
  for (let i = 0; i < o.length; i++) o[i] = (L[i] + R[i]) * 0.5;
  return m;
}

function dbToLin(db) {
  return Math.pow(10, db / 20);
}

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 1;
    this.buffers = new Map();
    this.started = false;
    this.evening = false;
    this.available = new Set();

    this.ambCity = null;
    this.ambTraffic = null;
    this.ambPark = null;
    this.engIdle = null;
    this.engDrive = null;
    this.traffic = [];
    this.beeper = null;

    this._tMix = 0;
    this._tTraffic = 0;
    this._tHorn = 6;
    this._stepT = 0;
    this._stepI = 0;
    this._phoneWas = false;
    this._tabWas = 0;
    this._lastCh = '';
  }

  async initManifest() {
    try {
      const res = await fetch('/api/audio');
      if (res.ok) {
        const files = await res.json();
        files.forEach((f) => this.available.add(f.replace(/\.ogg$/, '')));
      }
    } catch { /* ignore */ }
  }

  async unlock(deps) {
    this.deps = deps;
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    this.started = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      const lim = this.ctx.createDynamicsCompressor();
      lim.threshold.value = -2;
      lim.knee.value = 6;
      lim.ratio.value = 12;
      lim.attack.value = 0.003;
      lim.release.value = 0.08;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85 * this.volume;
      lim.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.out = lim;

      // Preload core beds/engines
      const preload = [
        'amb_city', 'amb_traffic', 'amb_park', 'eng_idle', 'eng_drive', 'eng_traffic', 'eng_bus',
        'crosswalk', 'horn_short', 'horn_long', 'car_door_open', 'car_door_close',
        'crash_light', 'crash_heavy', 'bump_0', 'bump_1', 'bump_2',
        'ui_order', 'ui_push', 'ui_chat', 'ui_ring', 'ui_tab', 'ui_error',
        'ui_phone_open', 'ui_phone_close', 'coins', 'coins_2', 'bag_drop',
        'step_concrete_0', 'step_concrete_1', 'step_concrete_2', 'step_concrete_3', 'step_concrete_4',
        'step_grass_0', 'step_grass_1', 'step_grass_2', 'step_grass_3', 'step_grass_4',
      ];
      await Promise.all([
        ...preload.map((n) => this._load(n)),
        ...['amb_city_euro', 'amb_wind_birds', 'amb_fountain', 'flag_flap', 'eng_scooter', 'eng_sport_low', 'eng_sport_high', 'car_start', 'car_shift', 'car_trunk_close'].map((n) => this._loadExtra(`${n}.ogg`)),
        this._loadExtra('horn_alt.mp3'),
      ]);

      this.ambCity = this._startLoop('amb_city', -14);
      this.ambCityEuro = this._startLoop('amb_city_euro', -18);
      this.ambTraffic = this._startLoop('amb_traffic', -30);
      this.ambPark = this._startLoop('amb_park', -40);
      this.ambBirds = this._startLoop('amb_wind_birds', -44);
      this.engIdle = this._startLoop('eng_idle', -20);
      this.engDrive = this._startLoop('eng_drive', -60);
      this.engScooter = this._startLoop('eng_scooter', -60);
      this.engLow = this._startLoop('eng_sport_low', -60); this.engHigh = this._startLoop('eng_sport_high', -60);
      this.beeper = this._startLoop3D('crosswalk', -18, 12, 42);
      this.flagLoop = this._startLoop3D('flag_flap', -18, 18, 85);
      if (this.flagLoop?.panner) {
        this.flagLoop.panner.positionX.value = -26;
        this.flagLoop.panner.positionY.value = 36;
        this.flagLoop.panner.positionZ.value = -28;
      }
      this.fountainLoop = this._startLoop3D('amb_fountain', -16, 16, 65);
      if (this.fountainLoop?.panner) {
        this.fountainLoop.panner.positionX.value = 1;
        this.fountainLoop.panner.positionY.value = 1.5;
        this.fountainLoop.panner.positionZ.value = 94;
      }
      this._lastGear = 0;
      this.rain = 0;
      // recorded voices of the street come after the start, they are not waited for
      const vox = []; for (const [k, n] of [['m', 15], ['h', 6], ['g', 6], ['y', 10], ['f', 3]]) for (let i = 1; i <= n; i++) vox.push(`vox_${k}_${i}.ogg`);
      Promise.all(vox.map((f) => this._loadExtra(f)));
      // lines of the street that have been recorded by a voice: voice.json lists them as pool_index (story/*/script.txt)
      fetch('/web-assets/audio_extra/voice.json').then((r) => (r.ok ? r.json() : null)).then((j) => { this.spoken = new Set(j?.clips || []); }).catch(() => {});
      this.voice = new CarVoice(this, [this.engIdle, this.engDrive, this.engLow, this.engHigh, this.engScooter]);
      this.synth = new EngineReal(this, this.voice.shelf);      // the engine of a sports car: recordings of a real one (engineReal.js)

      for (let i = 0; i < N_TRAFFIC; i++) {
        this.traffic.push({
          ...this._startLoop3D('eng_traffic', -60, 22, 65),
          car: null,
          kind: 'eng_traffic',
        });
      }

      // Hook game events
      const { player, delivery, dialogue, guide } = deps;
      player.onEnterCar(() => {
        this.play3d('car_door_open', player.car.position.x, player.car.position.z, -6);
        setTimeout(() => this.play3d('car_start', player.car.position.x, player.car.position.z, -7), 180);
      });
      player.onExitCar(() => this.play3d('car_door_close', player.car.position.x, player.car.position.z, -4));
      player.car.onImpact((imp) => {
        if (imp > 6) this.play3d('crash_heavy', player.car.position.x, player.car.position.z, 1, 0.9 + Math.random() * 0.15);
        else if (imp > 2.4) this.play3d(Math.random() < 0.5 ? 'crash_light' : `bump_${Math.floor(Math.random() * 3)}`, player.car.position.x, player.car.position.z, -2);
      });
      delivery.on('started', () => this.play('ui_order', -5));
      delivery.on('picked', () => this.play('bag_drop', -6));
      delivery.on('delivered', () => {
        this.play('coins', -3);
        setTimeout(() => this.play('coins_2', -6), 250);
      });
      delivery.on('failed', () => this.play('ui_error', -4));
      dialogue.onLineStarted((line) => this._onLine(line));
    } catch (e) {
      console.warn('Web Audio init skipped:', e);
    }
  }

  // The beds of the city are a minute long each and lie in memory unpacked: six of them took 128 MB. Under the engine nobody hears
  // what is above 12 kHz, so they are unpacked at half the rate. (Old Safari refuses such a rate: then as before.)
  async _decode(name, arr) {
    if (name.startsWith('amb_') || LITE) {
      try { const b = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(arr.slice(0)); return LITE ? mono(b) : b; } catch { /* below */ }
    }
    return this.ctx.decodeAudioData(arr);
  }

  async _load(name) {
    if (!this.ctx || !this.available.has(name) || this.buffers.has(name)) return this.buffers.get(name) || null;
    try {
      const res = await fetch(`/assets/audio/chuy/${name}.${EXT}`);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await this._decode(name, arr);
      this.buffers.set(name, buf);
      return buf;
    } catch {
      return null;
    }
  }

  async _loadExtra(file) {
    const name = file.replace(/\.(ogg|mp3)$/, '');
    if (!this.ctx || this.buffers.has(name)) return this.buffers.get(name) || null;
    try {
      const res = await fetch(`/web-assets/audio_extra/${file.replace('.ogg', `.${EXT}`)}`);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await this._decode(name, arr);
      this.buffers.set(name, buf);
      return buf;
    } catch {
      return null;
    }
  }

  _startLoop(name, db) {
    const buf = this.buffers.get(name);
    if (!buf || !this.ctx) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = dbToLin(db);
    src.connect(gain);
    gain.connect(this.out);
    src.start(0, Math.random() * Math.min(buf.duration, 6));
    return { src, gain, curDb: db };
  }

  _startLoop3D(name, db, refDist, maxDist) {
    const buf = this.buffers.get(name);
    if (!this.ctx) return { src: null, gain: null, panner: null, curDb: db };
    const gain = this.ctx.createGain();
    gain.gain.value = dbToLin(db);
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDist;
    panner.maxDistance = maxDist;
    panner.rolloffFactor = 1.2;
    gain.connect(panner);
    panner.connect(this.out);
    let src = null;
    if (buf) {
      src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(gain);
      src.start(0, Math.random() * Math.min(buf.duration, 2));
    }
    return { src, gain, panner, curDb: db };
  }

  play(name, db = 0, pitch = 1.0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch;
    const gain = this.ctx.createGain();
    gain.gain.value = dbToLin(db);
    src.connect(gain);
    gain.connect(this.out);
    src.start();
  }

  play3d(name, x, z, db = 0, pitch = 1.0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch;
    const gain = this.ctx.createGain();
    gain.gain.value = dbToLin(db);
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.refDistance = 16;
    panner.maxDistance = 130;
    panner.positionX.value = x;
    panner.positionY.value = 1;
    panner.positionZ.value = z;
    src.connect(gain);
    gain.connect(panner);
    panner.connect(this.out);
    src.start();
  }

  playBikeBell() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Classic metallic double bicycle bell chime ("дзынь-дзынь!")
    for (const off of [0, 0.11]) {
      for (const [freq, amp, dur] of [[2180, 0.16, 0.34], [3270, 0.08, 0.22], [5420, 0.04, 0.14]]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + off);
        g.gain.setValueAtTime(0.0001, now + off);
        g.gain.exponentialRampToValueAtTime(amp, now + off + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + off + dur);
        osc.connect(g);
        g.connect(this.out);
        osc.start(now + off);
        osc.stop(now + off + dur + 0.02);
      }
    }
  }

  setEvening(on) { this.evening = on; }
  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = 0.85 * v;
  }

  setRain(on) { this.rain = on ? 1.0 : 0.0; }

  _onLine(line) {
    const ch = line.ch || '', clip = line.pool ? `v_${line.pool}_${line.idx}` : '';
    // the recordings are Russian and Kyrgyz: in English the line stays a caption
    if (clip && LANG === 'ru' && this.spoken?.has(clip)) this._loadExtra(`${clip}.ogg`).then(() => this.play(clip, -1));
    if (ch === 'push') this.play('ui_push', -5);
    else if (ch === 'chat') this.play('ui_chat', -5);
    else if (ch === 'voice') this.play('ui_chat', -5, 0.8);
    else if (ch === 'call' && this._lastCh !== 'call') {
      for (let i = 0; i < 3; i++) setTimeout(() => this.play('ui_ring', -4), i * 320);
    }
    this._lastCh = line.scene ? '' : ch;
  }

  _glide(node, db) {
    if (!node || !node.gain) return;
    node.curDb = lerp(node.curDb, db, 0.25);
    node.gain.gain.setTargetAtTime(dbToLin(node.curDb), this.ctx.currentTime, 0.08);
  }

  // Sliding tyres, made on the spot from noise: two narrow bands howl on asphalt, a wide low one hisses on snow, grass and water
  _tyres(slide, car) {
    if (!this.tyre) {
      const c = this.ctx, buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const band = (f, q) => { const b = c.createBiquadFilter(), g = c.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; src.connect(b); b.connect(g); g.connect(this.out); return { b, g }; };
      this.tyre = { a: band(880, 22), b: band(1330, 26), h: band(520, 0.7) }; src.start();
    }
    const T = this.tyre, t = this.ctx.currentTime, k = clamp((slide - 0.8) / 6, 0, 1), hard = clamp(1 - car.snow * 2, 0, 1) * clamp(1.5 - car.wet * 1.3, 0, 1) * (car.offroad ? 0 : 1);
    const set = (p, v) => p.setTargetAtTime(v, t, 0.05);
    set(T.a.g.gain, k * hard * 0.9); set(T.b.g.gain, k * k * hard * 0.6); set(T.h.g.gain, k * (0.10 + 0.22 * (1 - hard)));
    set(T.a.b.frequency, 800 + k * 170 + Math.random() * 40); set(T.b.b.frequency, 1220 + k * 260 + Math.random() * 60);
  }

  update(dt) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.deps) return;
    const { camera, player, car, life, nav, signals, hud } = this.deps;
    const me = player.getFocusPosition();

    // Update listener transform
    const L = this.ctx.listener;
    if (L.positionX) {
      L.positionX.value = camera.position.x;
      L.positionY.value = camera.position.y;
      L.positionZ.value = camera.position.z;
    } else L.setPosition?.(camera.position.x, camera.position.y, camera.position.z);   // Firefox

    // Ambience mix
    this._tMix -= dt;
    if (this._tMix <= 0) {
      this._tMix = 0.25;
      const d = nav.closestRoadDistance(me.x, me.z);
      const nearRoad = clamp(1 - (d - 6) / 45, 0, 1);
      const park = clamp((d - 25) / 40, 0, 1);
      this._glide(this.ambTraffic, lerp(-34, -14, nearRoad) - (this.evening ? 8 : 0));
      this._glide(this.ambPark, this.evening ? -60 : lerp(-40, -15, park));
      this._glide(this.ambBirds, this.evening || this.rain > 0.2 ? -60 : lerp(-44, -18, park));
      // rain and crickets are downloaded when they are first heard
      for (const [key, file, on] of [['ambRain', 'amb_rain_city', this.rain > 0.2], ['ambNight', 'amb_night_crickets', this.evening && this.rain < 0.2]]) {
        if (!on || this[key] !== undefined) continue;
        this[key] = null;
        this._loadExtra(`${file}.ogg`).then(() => { this[key] = this._startLoop(file, -60); });
      }
      this._glide(this.ambRain, this.rain > 0.2 ? -13 : -60);
      this._glide(this.ambNight, this.evening && this.rain < 0.2 ? -20 : -60);
      this._glide(this.ambCityEuro, -18 - park * 4 - (this.evening ? 4 : 0));
      this._glide(this.ambCity, -15 - park * 5 - (this.evening ? 3 : 0));
      if (this.beeper?.panner && signals.junctions.length) {
        let bx = 0, bz = 0, bd = Infinity;
        for (const j of signals.junctions) {
          const dd = (j.c[0] - me.x) ** 2 + (j.c[1] - me.z) ** 2;
          if (dd < bd) { bd = dd; bx = j.c[0]; bz = j.c[1]; }
        }
        this.beeper.panner.positionX.value = bx;
        this.beeper.panner.positionZ.value = bz;
      }
    }

    // Player engine (5 gears crossfade)
    if (this.engIdle && this.engDrive) {
      // the revs and the load come from the engine itself (drive.js)
      const D = car.drive, S = car.spec, thr = clamp(D.pedal, 0, 1), g = D.gear, rpm = clamp((D.rpm - 700) / (D.top - 1000), 0, 1), v = S.voice;
      const syn = Boolean(this.synth?.use(S)) && player.driving;      // its own engine is ready: the recordings keep quiet
      const mix = player.driving ? clamp(rpm * 3 + thr * 0.5, 0, 1) : 0, race = !syn && player.driving && S.lsd && this.engLow && this.engHigh ? clamp((D.rpm - 1000) / 900, 0, 1) : 0;
      this.engIdle.src.playbackRate.value = lerp(0.9, 1.5, rpm) * v;
      this.engDrive.src.playbackRate.value = lerp(0.62, 1.95, rpm) * v;
      // sports cars: two recordings of a big engine, each at the pitch its revs call for, one gives way to the other at 4500
      if (this.engLow && this.engHigh) {
        const up = clamp((D.rpm - 3600) / 1900, 0, 1), vol = lerp(-25, -14, thr) + lerp(-3, 3, rpm) + 20 * Math.log10(Math.max(0.001, race));
        this.engLow.src.playbackRate.value = clamp((D.rpm / 2680) * v, 0.4, 2.6); this.engHigh.src.playbackRate.value = clamp((D.rpm / 5040) * v, 0.4, 2.6);
        this._glide(this.engLow, vol + 20 * Math.log10(Math.max(0.01, Math.cos(up * 1.571)))); this._glide(this.engHigh, vol + 2 + 20 * Math.log10(Math.max(0.01, Math.sin(up * 1.571))));
      }
      const base = player.driving ? -4 : -22;
      this._glide(this.engIdle, syn ? -60 : base + 20 * Math.log10(Math.max(0.01, 1 - mix * 0.85)));
      this._glide(this.engDrive, syn ? -60 : base + 20 * Math.log10(Math.max(0.01, mix)) + lerp(-11, 0, thr) + lerp(-3, 1, rpm) - race * 9);
      this.synth?.update(syn, D.rpm, thr, rpm);
      if (player.driving && g > this._lastGear && g > 1 && thr > 0.5) this.play('car_shift', -18, 0.95 + Math.random() * 0.12);
      this._tyres(player.driving ? D.skid : 0, car);
      this._lastGear = g;
      if (this.voice) {
        const b = player.bike, ride = player.biking && !player.fallen && b?.moto ? b.ride : null;
        if (player.driving) this.voice.update(dt, { on: true, thr, rpm, v: car.speed, gear: g, shift: D.shift > 0, red: D.rpm > D.top - 120, sport: S.lsd ? clamp(S.voice, 0.7, 1.3) : 0, quick: Boolean(S.dct), turbo: turbo(S), loose: car.offroad });
        else if (ride) this.voice.update(dt, { on: true, thr: clamp(ride.pedal, 0, 1), rpm: clamp(ride.rpm / b.spec.red, 0, 1), v: Math.abs(b.speed), gear: ride.gear, shift: false, red: false, sport: b.spec.voice === 'thump' ? 0 : 0.8, quick: true, turbo: false, loose: false });
        else this.voice.update(dt, { on: false, thr: 0, rpm: 0, v: 0, gear: 1 });
        this.voice.passing(life.cars, car, player.driving);
      }
    }
    // what the player rides: the hum of the scooter, or a real engine at the revs of its gearbox (ride.js)
    if (this.engScooter?.src) {
      const b = player.bike, bspd = Math.abs(b?.speed || 0), moto = player.biking && !player.fallen && b?.moto ? b.spec : null, single = moto?.voice === 'thump';
      this.engScooter.src.playbackRate.value = single ? clamp(b.ride.rpm / 5200, 0.42, 1.9) : lerp(0.85, 1.75, clamp(bspd / 11, 0, 1));
      this._glide(this.engScooter, player.biking && (!moto || single) ? lerp(-30, single ? -12 : -15, single ? clamp(b.ride.pedal * 0.6 + b.ride.rpm / 14000, 0, 1) : clamp(bspd / 8, 0, 1)) : -60);
      if (this.engLow && this.engHigh && !player.driving) {
        if (moto && !single) {
          // three or four cylinders fire half as often as the eight of the recording, but turn twice as fast
          const n = b.ride.rpm * (moto.voice === 'three' ? 0.62 : 0.56), up = clamp((n - 3000) / 1700, 0, 1), vol = lerp(-24, -12, b.ride.pedal) + lerp(-2, 4, b.ride.rpm / moto.red);
          this.engLow.src.playbackRate.value = clamp(n / 2680, 0.38, 2.6); this.engHigh.src.playbackRate.value = clamp(n / 5040, 0.38, 2.6);
          this._glide(this.engLow, vol + 20 * Math.log10(Math.max(0.01, Math.cos(up * 1.571)))); this._glide(this.engHigh, vol + 2 + 20 * Math.log10(Math.max(0.01, Math.sin(up * 1.571))));
          if (b.ride.gear > (this._mGear || 1) && b.ride.pedal > 0.5) this.play('car_shift', -20, 1.25); this._mGear = b.ride.gear;
        } else { this._glide(this.engLow, -60); this._glide(this.engHigh, -60); }
      }
      if (player.biking) this._tyres(b.ride.skid, b);
    }

    // AI traffic spatial loops
    this._tTraffic -= dt;
    if (this._tTraffic <= 0) {
      this._tTraffic = 0.4;
      const near = [];
      for (const c of life.cars) {
        const d2 = (c.node.position.x - me.x) ** 2 + (c.node.position.z - me.z) ** 2;
        if (d2 < 70 * 70) near.push({ d2, c });
      }
      near.sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < this.traffic.length; i++) {
        this.traffic[i].car = i < near.length ? near[i].c : null;
      }
    }
    for (const slot of this.traffic) {
      if (!slot.car) { this._glide(slot, -60); continue; }
      const c = slot.car;
      if (slot.panner) {
        slot.panner.positionX.value = c.node.position.x;
        slot.panner.positionZ.value = c.node.position.z;
      }
      if (slot.src) slot.src.playbackRate.value = lerp(0.85, 1.5, clamp(c.v / 15, 0, 1)) * (c.bus ? 0.85 : 1);
      this._glide(slot, lerp(-18, -7, clamp(c.v / 12, 0, 1)));
    }

    // Random Bishkek horns
    this._tHorn -= dt;
    if (this._tHorn <= 0 && life.cars.length) {
      this._tHorn = (5 + Math.random() * 11) * (this.evening ? 1.6 : 1);
      for (let k = 0; k < 8; k++) {
        const c = life.cars[Math.floor(Math.random() * life.cars.length)];
        const d = Math.hypot(c.node.position.x - me.x, c.node.position.z - me.z);
        if (d > 12 && d < 90) {
          const long = Math.random() < 0.3;
          const x = c.node.position.x, z = c.node.position.z;
          const hName = long ? 'horn_long' : (Math.random() < 0.35 && this.buffers.has('horn_alt') ? 'horn_alt' : 'horn_short');
          this.play3d(hName, x, z, -3, 0.9 + Math.random() * 0.22);
          if (!long && Math.random() < 0.5) setTimeout(() => this.play3d('horn_short', x, z, -3, 0.95 + Math.random() * 0.15), 280);
          break;
        }
      }
    }

    // Footsteps (only on foot, never while biking or driving)
    if (!player.driving && !player.biking && player.onFloor) {
      const v = player.getHorizontalSpeed();
      if (v >= 0.6) {
        this._stepT -= dt;
        if (this._stepT <= 0) {
          this._stepT = clamp(1.6 / v, 0.26, 0.6);
          const grass = nav.closestWalkDistance(me.x, me.z) > 3.5 && nav.closestRoadDistance(me.x, me.z) > 6;
          this._stepI = (this._stepI + 1 + Math.floor(Math.random() * 3)) % 5;
          this.play3d(`${grass ? 'step_grass' : 'step_concrete'}_${this._stepI}`, me.x, me.z, v < 4 ? -14 : -9, 0.92 + Math.random() * 0.16);
        }
      }
    }

    // Phone UI SFX
    if (hud.phoneOpen !== this._phoneWas) {
      this._phoneWas = hud.phoneOpen;
      this.play(this._phoneWas ? 'ui_phone_open' : 'ui_phone_close', -6);
    }
    if (hud.tab !== this._tabWas) {
      this._tabWas = hud.tab;
      this.play('ui_tab', -8);
    }
  }
}
