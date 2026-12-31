// Port of ChuyDialogue.gd: reads godot/story/ru/script.txt directly with pool shuffle & F3 profanity mask.

import { LANG, SPEAKERS, t } from './i18n.js';

const SETTINGS_KEY = 'chuy_story_settings_v1';
const MAT_ROOTS = ['хуй', 'хуе', 'хуё', 'хуя', 'хуи', 'пизд', 'еб', 'ёб', 'бля', 'сук', 'суч', 'муда', 'мудо', 'долбо', 'залуп', 'хули(?!г)'];
const MAT_RE = new RegExp(`(?<![а-яё])(?:на|по|про|за|до|от|вы|у|раз|разъ|рас|при|пере|о|об|объ|съ|въ|подъ|ни)?(?:${MAT_ROOTS.join('|')})[а-яё]*`, 'gi');

export class DialogueSystem {
  constructor() {
    this.scenes = new Map();
    this.pools = new Map();
    this._bag = new Map();
    this.vars = {};
    this.mat = true;
    this.queue = [];
    this.current = null;
    this._t = 0;
    this._listeners = { start: [], end: [], sceneEnd: [] };
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (s && typeof s.mat === 'boolean') this.mat = s.mat;
    } catch { /* ignore */ }
  }

  onLineStarted(fn) { this._listeners.start.push(fn); }
  onLineEnded(fn) { this._listeners.end.push(fn); }
  onSceneFinished(fn) { this._listeners.sceneEnd.push(fn); }

  async load(url = LANG === 'ru' ? '/story/ru/script.txt' : '/story/en/script.txt') {
    const res = await fetch(url);
    if (!res.ok) return;
    this.parse(await res.text());
  }

  parse(text) {
    let cur = [];
    let ch = 'say';
    let owner = '';
    for (const raw of text.split(/\r?\n/)) {
      let ln = raw.trim();
      if (!ln || ln.startsWith('#')) continue;
      if (ln.startsWith('==')) {
        let id = ln.slice(2).trim();
        const isPool = id.startsWith('pool:');
        if (isPool) {
          id = id.slice(5);
          ch = id.startsWith('push') || id.startsWith('mod') ? 'push'
            : id.startsWith('voice') ? 'voice'
              : id.startsWith('nav') ? 'nav' : 'say';
        } else {
          ch = 'say';
        }
        cur = [];
        if (isPool) this.pools.set(id, cur);
        else this.scenes.set(id, cur);
        continue;
      }
      if (ln.startsWith('@')) {
        const idx = ln.indexOf(' ');
        if (idx > 0) { ch = ln.slice(1, idx).trim(); owner = ln.slice(idx + 1).trim(); }
        else { ch = ln.slice(1).trim(); owner = ''; }
        continue;
      }
      if (ln.startsWith('- ')) ln = ln.slice(2);
      let who = owner;
      const colon = ln.indexOf(': ');
      if (colon > 0 && colon < 24) {
        who = ln.slice(0, colon);
        who = SPEAKERS[who] || who;
        ln = ln.slice(colon + 2);
      }
      cur.push({ who, text: ln, ch });
    }
  }

  hasScene(id) { return this.scenes.has(id); }

  play(id) {
    const lines = this.scenes.get(id);
    if (!lines) {
      queueMicrotask(() => this._listeners.sceneEnd.forEach((fn) => fn(id)));
      return;
    }
    for (let i = 0; i < lines.length; i++) {
      this.queue.push({
        ...lines[i],
        text: this.fill(lines[i].text),
        scene: i === lines.length - 1 ? id : '',
      });
    }
  }

  _draw(pool) {
    const arr = this.pools.get(pool);
    if (!arr || !arr.length) return null;
    let bag = this._bag.get(pool);
    if (!bag || !bag.length) {
      bag = arr.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    const idx = bag.pop();
    this._bag.set(pool, bag);
    return { ...arr[idx], pool, idx };      // audio.js: a line that has been recorded is also heard
  }

  bark(pool, front = false) {
    const l = this._draw(pool);
    if (!l) return null;
    l.text = this.fill(l.text);
    l.scene = '';
    if (front) this.queue.unshift(l);
    else this.queue.push(l);
    return l;
  }

  pick(pool, extra = {}) {
    const l = this._draw(pool);
    if (!l) return null;
    let txt = l.text;
    for (const [k, v] of Object.entries(extra)) txt = txt.replaceAll(`{${k}}`, t(String(v)));
    l.text = this.filter(this.fill(txt));
    return l;
  }

  say(who, text, ch = 'push', front = false) {
    const l = { who, text, ch, scene: '' };
    if (front) this.queue.unshift(l);
    else this.queue.push(l);
  }

  busy() { return Boolean(this.current) || this.queue.length > 0; }

  fill(text) {
    let s = text;
    for (const [k, v] of Object.entries(this.vars)) s = s.replaceAll(`{${k}}`, t(String(v)));
    return s;
  }

  filter(text) {
    if (this.mat) return text;
    return text.replace(LANG === 'ru' ? MAT_RE : /\b\w*(?:fuck|shit)\w*|\b(?:bastard|bitch|asshole|dumbass)\b/gi, (w) => {
      if (w.length <= 3) return w[0] + '**';
      return w[0] + '*'.repeat(Math.max(2, w.length - 2)) + w[w.length - 1];
    });
  }

  toggleMat() {
    this.mat = !this.mat;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ mat: this.mat })); } catch { /* ignore */ }
    return this.mat;
  }

  duration(text) {
    return Math.min(7.5, Math.max(2.0, 1.4 + text.length * 0.055));
  }

  clear() {
    this.queue.length = 0;
    if (!this.current) return;
    this.current = null;
    this._listeners.end.forEach((fn) => fn());
  }

  skip() {
    this._t = Math.min(this._t, 0.05);
  }

  update(dt) {
    if (!this.current) {
      if (!this.queue.length) return;
      this.current = this.queue.shift();
      this.current.text = this.filter(this.current.text);
      this._t = this.duration(this.current.text);
      this._listeners.start.forEach((fn) => fn(this.current));
      return;
    }
    this._t -= dt;
    if (this._t <= 0) {
      const sid = this.current.scene;
      this.current = null;
      this._listeners.end.forEach((fn) => fn());
      if (sid) this._listeners.sceneEnd.forEach((fn) => fn(sid));
    }
  }
}
