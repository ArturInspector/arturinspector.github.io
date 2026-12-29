// The line to a race room (server/race): one WebSocket, the room's clock, a new try when the line drops.
const HOME = /(^|\.)carpal\.kg$/.test(location.hostname);
const URL_ = HOME ? 'wss://race.carpal.kg/' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/race/`;
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ABC[b % 32]).join('');
export const okCode = (s) => { const c = String(s || '').toUpperCase(); return /^[A-Z2-9]{5}$/.test(c) ? c : ''; };

export class RaceNet {
  constructor(on) { this.on = on; this.ws = null; this.id = 0; this.off = 0; this.rtt = 1e9; this.tries = 0; }

  open(code, name) { this.close(); this.code = code; this.name = name; this.tries = 0; this._dial(); }

  _dial() {
    let ws; try { ws = new WebSocket(URL_ + this.code); } catch { this.on({ t: 'down' }); return; }
    this.ws = ws; this.rtt = 1e9; this.id = 0;
    const slow = setTimeout(() => ws.close(), 6000);
    ws.onopen = () => { clearTimeout(slow); this.tries = 0; this.send({ t: 'name', name: this.name }); this._ping(5); };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pong') { const now = Date.now(), r = now - m.c; if (r >= 0 && r <= this.rtt * 1.05 + 1) { this.rtt = Math.min(this.rtt, r); this.off = m.s - m.c - r / 2; } return; }
      if (m.t === 'you') { this.id = m.id; if (this.rtt > 1e8) this.off = m.s - Date.now(); return; }
      if (m.t === 'full' || m.t === 'idle') { this._drop(); this.on(m); return; }
      this.on(m);
    };
    ws.onclose = () => {
      clearTimeout(slow); if (this.ws !== ws) return;
      this.ws = null; this.id = 0; clearInterval(this.beat);
      if (++this.tries > 4) { this.on({ t: 'down' }); return; }
      this.on({ t: 'again' }); this.wait = setTimeout(() => this._dial(), 700 * this.tries);
    };
  }

  _ping(n) { const one = () => this.send({ t: 'ping', c: Date.now() }); for (let i = 0; i < n; i++) setTimeout(one, i * 220); clearInterval(this.beat); this.beat = setInterval(one, 10e3); }
  _drop() { const w = this.ws; this.ws = null; this.id = 0; clearInterval(this.beat); clearTimeout(this.wait); w?.close(); }
  now() { return Date.now() + this.off; }
  send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  close() { this._drop(); this.code = ''; }
}
