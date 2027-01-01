import { t } from './i18n.js';
import { clamp } from './config.js';
import { SPECS } from './carSpecs.js';

// The whole city on one screen: M. Streets and houses are drawn from the data the city is built of, so they are sharp at any size.
// A click puts a mark, the navigator leads to it. The city waits meanwhile.
const INK = { land: '#20262b', house: '#39424b', edge: '#4a5560', road: '#7d8892', small: '#5a646e', water: '#24465e', green: '#2c4a34' };
const svg = { fix: '🔧', hosp: '✚', cop: '★', gym: '●' };

export class BigMap {
  constructor(o) {
    Object.assign(this, o);                              // physics nav player car bike guide free story police workshop hospitals stations hud data streets sights race onOpen onClose canOpen
    this.open = false; const el = this.el = document.createElement('div'); el.id = 'bigmap'; el.className = 'hidden'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Карта'));
    el.innerHTML = `<canvas></canvas><div class="bm-top"><b>${t('Бишкек')}</b><span></span></div><div class="bm-key"><i class="k-fix">🔧</i>${t('Автосервис')}<i class="k-hosp">✚</i>${t('Больница')}<i class="k-cop">★</i>${t('Милиция')}<i class="k-see">●</i>${t('Места')}<i class="k-car"></i>${t('Спорткар')}</div><button class="bm-x" aria-label="${t('Закрыть')}">✕</button>`;
    document.body.appendChild(el); this.cv = el.querySelector('canvas'); this.note = el.querySelector('span'); this.k = 0.9; this.x = this.z = 0; this.ptr = new Map(); this.moved = 0;
    el.querySelector('.bm-x').addEventListener('click', () => this.toggle(false));
    const c = this.cv; c.addEventListener('wheel', (e) => { e.preventDefault(); this._zoom(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY); }, { passive: false });
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture?.(e.pointerId); this.ptr.set(e.pointerId, [e.clientX, e.clientY]); if (this.ptr.size === 1) this.moved = 0; });
    c.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1], q = [...this.ptr.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (q) { const a = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, b = Math.hypot(e.clientX - q[0], e.clientY - q[1]); this._zoom(b / a, (e.clientX + q[0]) / 2, (e.clientY + q[1]) / 2); this.x -= dx / 2 / this.k; this.z -= dy / 2 / this.k; this.moved += 99; } else { this.x -= dx / this.k; this.z -= dy / this.k; this.moved += Math.abs(dx) + Math.abs(dy); }
      p[0] = e.clientX; p[1] = e.clientY; this.draw();
    });
    const up = (e) => { if (!this.ptr.delete(e.pointerId)) return; if (e.type === 'pointerup' && this.moved < 7 && !this.ptr.size) this._mark(e.clientX, e.clientY); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => { if (!this.open || this.by === e) return;      // not the press that has just opened it
      if (['KeyM', 'Escape', 'KeyP'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this.toggle(false); } else if (e.code !== 'Tab') { e.stopImmediatePropagation(); if (e.code === 'Equal') this._zoom(1.3, innerWidth / 2, innerHeight / 2); if (e.code === 'Minus') this._zoom(1 / 1.3, innerWidth / 2, innerHeight / 2); } else e.stopImmediatePropagation(); }, true);
    window.addEventListener('resize', () => { if (this.open) this._size(); });
    this.guide.onMark = null;
  }

  toggle(on = !this.open) {
    if (on === this.open || (on && !this.canOpen())) return; this.open = on; this.by = window.event; this.el.classList.toggle('hidden', !on); document.body.classList.toggle('mapping', on);
    if (on) { const me = this.player.getFocusPosition(); this.x = me.x; this.z = me.z; this.k = innerWidth < 700 ? 0.55 : 0.8; this._paths(); this._size(); this.onOpen?.(); this._say(); } else this.onClose?.();
  }
  _say() { this.note.textContent = t(this._free() ? 'Нажми на улицу, и навигатор поведёт туда' : 'Метку можно ставить, когда нет заказа'); }
  _free() { return this.story.freeDrive && !this.free.hold && !this.race()?.on; }
  _size() { const r = Math.min(2, devicePixelRatio || 1); this.r = r; this.cv.width = innerWidth * r; this.cv.height = innerHeight * r; this.draw(); }
  _zoom(f, px, py) { const k = clamp(this.k * f, 0.08, 6), wx = this.x + (px - innerWidth / 2) / this.k, wz = this.z + (py - innerHeight / 2) / this.k; this.k = k; this.x = wx - (px - innerWidth / 2) / k; this.z = wz - (py - innerHeight / 2) / k; this.draw(); }

  // everything still is drawn once into paths, in metres
  _paths() {
    if (this.P) return; const H = new Path2D(), D = this.nav.drive, R = new Path2D(), W = new Path2D(), ring = (p, r) => { r.forEach((q, i) => (i ? p.lineTo(q[0] ?? q.x, q[1] ?? q.z) : p.moveTo(q[0] ?? q.x, q[1] ?? q.z))); p.closePath(); };
    for (const p of this.physics.polys) if ((p.top ?? 9) - (p.base || 0) > 1.6 && p.maxX - p.minX < 400) ring(H, p.ring);
    D.adj.forEach((a, i) => { const A = D.pts[i]; for (const e of a) { const B = D.pts[e[0]]; if (Math.hypot(A[0] - B[0], A[1] - B[1]) > 160) continue; R.moveTo(A[0], A[1]); R.lineTo(B[0], B[1]); } });
    for (const w of this.data.water_rings || []) ring(W, w.outer);
    const G = new Path2D(); for (const q of [...(this.data.trees || []), ...(this.data.ctx_trees || []), ...(this.trees || [])]) { G.moveTo(q[0] + 5, q[1]); G.arc(q[0], q[1], 5, 0, 6.283); }
    this.P = { H, R, W, G }; const by = new Map(); for (const [x, z, n] of this.streets) { const L = by.get(n) || by.set(n, []).get(n); L.push([x, z]); }
    // a name every 900 m along its street, turned the way the street goes
    this.names = []; for (const [n, L] of by) { const put = []; for (let i = 0; i < L.length; i++) { const p = L[i]; if (put.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 900)) continue; const q = L.map((o) => [Math.hypot(o[0] - p[0], o[1] - p[1]), o]).filter((o) => o[0] > 20 && o[0] < 140).sort((a, b) => b[0] - a[0])[0]; if (!q) continue; const o = this.nav.closestDriveNode(p[0], p[1]); if (Math.hypot(o.x - p[0], o.z - p[1]) > 14) continue; put.push(p); let a = Math.atan2(q[1][1] - p[1], q[1][0] - p[0]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; this.names.push([p[0], p[1], a, n.replace(/^(улица|проспект) /, '')]); } }
  }

  _mark(px, py) {
    if (!this._free()) { this._say(); return; } const x = this.x + (px - innerWidth / 2) / this.k, z = this.z + (py - innerHeight / 2) / this.k, g = this.guide.goal;
    if (g && Math.hypot(g.pos[0] - x, g.pos[2] - z) < 22 / this.k) { this.guide.goal = null; this.free.showCity(false); this.draw(); return; }
    // a place of the list if the click is on it, else the nearest street
    const s = [...this.sights.map((s) => ({ label: s.label, x: s.x, z: s.z })), ...this.workshop.list.map((s) => ({ label: s.label, x: s.gx, z: s.gz })), ...this.hospitals].find((q) => Math.hypot(q.x - x, q.z - z) < 16 / this.k), n = this.nav.closestDriveNode(s?.x ?? x, s?.z ?? z);
    this.free.showCity(false); this.guide.goal = { label: s?.label || 'Метка', pos: [n.x, this.physics.groundHeight(n.x, n.z, n.y), n.z] }; this.guide.update(0.001, 0); this.draw();
  }

  draw() {
    const c = this.cv.getContext('2d'), { r, k } = this, W = this.cv.width, H = this.cv.height, P = this.P; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = INK.land; c.fillRect(0, 0, W, H);
    c.setTransform(k * r, 0, 0, k * r, W / 2 - this.x * k * r, H / 2 - this.z * k * r); c.lineCap = c.lineJoin = 'round';
    if (k > 0.3) { c.fillStyle = INK.green; c.fill(P.G); } c.fillStyle = INK.water; c.fill(P.W); c.strokeStyle = 'rgba(12,15,18,0.7)'; c.lineWidth = Math.max(9, 5 / k); c.stroke(P.R); c.strokeStyle = INK.road; c.lineWidth = Math.max(6, 2.2 / k); c.stroke(P.R);
    if (k > 0.22) { c.fillStyle = INK.house; c.fill(P.H); if (k > 0.9) { c.strokeStyle = INK.edge; c.lineWidth = 0.8 / k; c.stroke(P.H); } }
    const G = this.guide; if (G.route.length > 1) { c.beginPath(); G.route.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = Math.max(9, 9 / k); c.stroke(); c.strokeStyle = '#b57bff'; c.lineWidth = Math.max(5, 5.5 / k); c.stroke(); }
    if (this.hud.zone) { const z = this.hud.zone; c.beginPath(); c.arc(z.x, z.z, z.r, 0, 6.283); c.fillStyle = 'rgba(70,130,255,0.25)'; c.fill(); c.strokeStyle = 'rgba(130,175,255,0.9)'; c.lineWidth = 2.5 / k; c.stroke(); }
    c.setTransform(r, 0, 0, r, 0, 0); const at = (x, z) => [innerWidth / 2 + (x - this.x) * k, innerHeight / 2 + (z - this.z) * k], inside = ([x, y], m = 30) => x > -m && y > -m && x < innerWidth + m && y < innerHeight + m;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (k > 0.3) { c.font = `600 ${k > 1 ? 13 : 11.5}px Oswald, sans-serif`; c.lineWidth = 3; c.strokeStyle = 'rgba(16,20,24,0.9)'; for (const [x, z, a, n] of this.names) { const p = at(x, z); if (!inside(p)) continue; c.save(); c.translate(...p); c.rotate(a); c.strokeText(t(n), 0, 0); c.fillStyle = '#d5dce2'; c.fillText(t(n), 0, 0); c.restore(); } }
    const put = [], room = (x, y, w) => { const b = [x - w / 2 - 3, y - 8, x + w / 2 + 3, y + 8]; if (put.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return false; put.push(b); return true; };
    const pin = (x, z, icon, col, label, R = 11) => { const p = at(x, z); if (!inside(p)) return; c.beginPath(); c.arc(p[0], p[1], R, 0, 6.283); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = '#0e1114'; c.stroke(); if (icon) { c.fillStyle = '#10130f'; c.font = `700 ${R + 2}px sans-serif`; c.fillText(icon, p[0], p[1] + 1); } if (label && k > 0.42) { c.font = '600 12.5px Oswald, sans-serif'; if (!room(p[0], p[1] + R + 10, c.measureText(t(label)).width)) return; c.lineWidth = 3.5; c.strokeStyle = 'rgba(10,13,16,0.92)'; c.strokeText(t(label), p[0], p[1] + R + 10); c.fillStyle = '#fff'; c.fillText(t(label), p[0], p[1] + R + 10); } };
    for (const s of this.sights) pin(s.x, s.z, '', '#35c46a', s.label, 6);
    for (const s of this.exotics?.()?.spots || []) if (s.wait <= 0) pin(s.x, s.z, '', '#ff62c6', s.short ??= SPECS[s.name].name.replace(/^\S+ /, ''), 6);      // the dear cars at the kerb
    for (const s of this.workshop.list) pin(s.gx, s.gz, svg.fix, '#ffc21a', s.label); for (const s of this.hospitals) pin(s.x, s.z, svg.hosp, '#ff6b5e', s.label); for (const s of this.stations) pin(s.x, s.z, svg.cop, '#6ea8ff', s.label);
    for (const q of [...this.police.cops, ...this.police.blocks]) pin(q.x, q.z, '', '#4b8cff', '', 6); if (this.police.heli?.on) pin(this.police.heli.x, this.police.heli.z, '', '#bfe0ff', '', 9);
    if (!this.player.driving && !this.car.dead) pin(this.car.position.x, this.car.position.z, '', '#e8eef5', 'Машина', 6); if (!this.player.biking) pin(this.bike.position.x, this.bike.position.z, '', '#f5c828', 'Мопед', 6);
    if (G.goal) { const p = at(G.goal.pos[0], G.goal.pos[2]); c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(p[0] - 16, p[1] - 18, p[0] - 11, p[1] - 34, p[0], p[1] - 34); c.bezierCurveTo(p[0] + 11, p[1] - 34, p[0] + 16, p[1] - 18, p[0], p[1]); c.fillStyle = '#b57bff'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#17102a'; c.stroke(); c.beginPath(); c.arc(p[0], p[1] - 22, 4, 0, 6.283); c.fillStyle = '#17102a'; c.fill(); }
    const me = this.player.getFocusPosition(), p = at(me.x, me.z); c.save(); c.translate(...p); c.rotate(Math.PI - this.player.getFocusYaw()); c.beginPath(); c.moveTo(0, -13); c.lineTo(9, 10); c.lineTo(0, 5); c.lineTo(-9, 10); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#0e1114'; c.stroke(); c.restore();
  }
}
