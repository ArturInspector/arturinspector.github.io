// City radio: stations with their own playlists, streamed from the server (/api/radio -> [{ station, title, url, gain }]).
// B on / off, [ ] track, X station, - = volume. The station, the track and on / off are remembered.
const KEY = 'bishkek_radio_v1';

export class RadioPlayer {
  constructor() {
    this.stations = [];            // [{ name, tracks }]
    this.st = 0; this.index = 0;
    this.audio = new Audio();
    this.audio.preload = 'none';   // a song would take the line from the city while it loads; play() fetches it
    this.baseVol = 0.28;
    this.ducked = false; this.held = false;
    this.playing = false;
    this.enabled = true;
    this.failed = 0;
    this.onChange = () => {};      // (what: 'track' | 'state')
    this.audio.addEventListener('ended', () => this.next());
    this.audio.addEventListener('playing', () => { this.failed = 0; });
    this.audio.addEventListener('play', () => { this.playing = true; this.onChange('state'); });
    this.audio.addEventListener('pause', () => { this.playing = false; this.onChange('state'); });
    this.audio.addEventListener('error', () => {   // a missing or broken file: the next one, but never round and round
      if (this.station && ++this.failed < this.station.tracks.length) this.next();
    });
  }

  get station() { return this.stations[this.st]; }
  get track() { return this.station?.tracks[this.index]; }

  async init() {
    let list = [], s = {};
    try { const res = await fetch('/api/radio'); if (res.ok) list = await res.json(); } catch { /* silent radio */ }
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* ignore */ }
    for (const x of list) {
      const name = x.station || 'Бишкек FM';
      let st = this.stations.find((y) => y.name === name);
      if (!st) this.stations.push(st = { name, tracks: [] });
      st.tracks.push(x);
    }
    this.enabled = s.on !== false;
    this.st = Math.max(0, this.stations.findIndex((x) => x.name === s.station));
    if (this.station) this.index = Math.max(0, this.station.tracks.findIndex((x) => x.url === s.url));
    this._load();
  }

  _load() {
    if (!this.track) return;
    this.audio.src = this.track.url;
    this._applyVol();
    this.onChange('track');
  }

  _save() {
    try { localStorage.setItem(KEY, JSON.stringify({ on: this.enabled, station: this.station?.name, url: this.track?.url })); } catch { /* ignore */ }
  }

  _applyVol() {
    const v = Math.max(0, Math.min(1, this.baseVol * (this.track?.gain ?? 1) * (this.ducked ? 0.35 : 1)));
    if (this.gain) this.gain.gain.value = v; else this.audio.volume = v;
  }

  // iPhone: a page may not set the volume of a song, it plays at full; there it goes through the mixer of the game
  attach(ctx) {
    if (!ctx || this.gain || this.mixed !== undefined) return;
    const was = this.audio.volume; this.audio.volume = 0.5; this.mixed = Math.abs(this.audio.volume - 0.5) > 0.01; this.audio.volume = was;
    if (!this.mixed) return;
    this.gain = ctx.createGain(); ctx.createMediaElementSource(this.audio).connect(this.gain); this.gain.connect(ctx.destination); this._applyVol();
  }

  setDucked(on) { this.ducked = on; this._applyVol(); }

  // the browser tab went away: silence, without forgetting that the radio was on
  hold(on) {
    if (on === this.held) return;
    this.held = on;
    if (on) { this.resumeAfter = this.playing; this.audio.pause(); } else if (this.resumeAfter) this.start();
  }

  async start() {
    if (!this.track || !this.enabled || this.held) return;
    this._applyVol();
    try { await this.audio.play(); } catch { /* the browser waits for a click or a key: main.js tries again */ }
  }

  toggle() {
    if (!this.track) return false;
    this.enabled = !this.playing;
    if (this.enabled) this.start(); else this.audio.pause();
    this._save();
    return this.enabled;
  }

  // choosing something is also turning the radio on
  play(st, index) {
    if (!this.stations[st]?.tracks[index]) return;
    this.st = st; this.index = index; this.enabled = true;
    this._load(); this._save(); this.start();
  }

  _step(d) {
    if (!this.track) return;
    const n = this.station.tracks.length;
    this.index = (this.index + d + n) % n;
    this._load(); this._save();
    if (this.enabled) this.start();
  }

  next() { this._step(1); }
  prev() { this._step(-1); }
  nextStation() { if (this.stations.length === 1) this.next(); else if (this.stations.length) this.play((this.st + 1) % this.stations.length, 0); }

  setVolume(v) { this.baseVol = Math.max(0, Math.min(1, v)); this._applyVol(); }

  adjustVolume(delta) { this.setVolume(this.baseVol + delta); return Math.round(this.baseVol * 100); }

  currentTitle() { return this.track?.title || 'Радио пусто'; }
}
