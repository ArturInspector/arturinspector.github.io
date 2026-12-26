import { t } from './i18n.js';
// Background Bishkek radio streaming from the server's radio folder (RADIO_DIR) via /api/radio.
// Ducks volume gently during phone calls, supports B (play/pause), [ / ] (prev/next), - / = (volume).

export class RadioPlayer {
  constructor() {
    this.tracks = [];
    this.index = 0;
    this.audio = new Audio();
    this.audio.loop = true;
    this.audio.preload = 'metadata';
    this.baseVol = 0.28;
    this.ducked = false;
    this.playing = false;
    this.enabled = true;
    this.audio.volume = this.baseVol;

    this.audio.addEventListener('ended', () => {
      if (this.tracks.length > 1) this.next();
    });
    this.audio.addEventListener('play', () => { this.playing = true; this._syncUi(); });
    this.audio.addEventListener('pause', () => { this.playing = false; this._syncUi(); });
  }

  async init() {
    try {
      const res = await fetch('/api/radio');
      if (res.ok) this.tracks = await res.json();
    } catch { /* ignore */ }
    if (this.tracks.length) {
      this.audio.src = this.tracks[0].url;
      this.audio.loop = this.tracks.length === 1;
    }
    this._bindUi();
    this._syncUi();
  }

  _bindUi() {
    const toggle = document.getElementById('radio-toggle');
    const prev = document.getElementById('radio-prev');
    const next = document.getElementById('radio-next');
    if (toggle) toggle.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); });
    if (prev) prev.addEventListener('click', (e) => { e.stopPropagation(); this.prev(); });
    if (next) next.addEventListener('click', (e) => { e.stopPropagation(); this.next(); });
  }

  _applyVol() {
    this.audio.volume = Math.max(0, Math.min(1, this.baseVol * (this.ducked ? 0.35 : 1.0)));
  }

  setDucked(on) {
    this.ducked = on;
    this._applyVol();
  }

  async start() {
    if (!this.tracks.length || !this.enabled) return;
    if (!this.audio.src) this.audio.src = this.tracks[this.index].url;
    this._applyVol();
    try {
      await this.audio.play();
    } catch {
      // Autoplay may wait for the next gesture; retry on first click/key
    }
    this._syncUi();
  }

  toggle() {
    if (!this.tracks.length) return false;
    if (this.playing) {
      this.enabled = false;
      this.audio.pause();
    } else {
      this.enabled = true;
      this.start();
    }
    this._syncUi();
    return this.enabled;
  }

  next() {
    if (!this.tracks.length) return;
    this.index = (this.index + 1) % this.tracks.length;
    this.audio.src = this.tracks[this.index].url;
    this.audio.loop = this.tracks.length === 1;
    if (this.enabled) this.start();
    this._syncUi();
  }

  prev() {
    if (!this.tracks.length) return;
    this.index = (this.index - 1 + this.tracks.length) % this.tracks.length;
    this.audio.src = this.tracks[this.index].url;
    this.audio.loop = this.tracks.length === 1;
    if (this.enabled) this.start();
    this._syncUi();
  }

  setVolume(v) {
    this.baseVol = Math.max(0, Math.min(1, v));
    this._applyVol();
  }

  adjustVolume(delta) {
    this.baseVol = Math.max(0, Math.min(1, this.baseVol + delta));
    this._applyVol();
    this._syncUi();
    return Math.round(this.baseVol * 100);
  }

  currentTitle() {
    return this.tracks[this.index]?.title || 'Радио пусто';
  }

  _syncUi() {
    const box = document.getElementById('radio-box');
    const title = document.getElementById('radio-title');
    const btn = document.getElementById('radio-toggle');
    if (!box) return;
    box.classList.toggle('hidden', this.tracks.length === 0);
    box.classList.toggle('paused', !this.playing);
    if (title) title.textContent = t(this.currentTitle());
    if (btn) btn.textContent = this.playing ? '⏸' : '▶';
  }
}
