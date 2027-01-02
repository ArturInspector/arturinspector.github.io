import * as THREE from 'three';
import { cabinLight } from './fleet.js';
import { clamp, lerp } from './config.js';
import { eyeOf, INSIDE } from './seat.js';

// What the driver sees in front of him in the view from the cabin (player.js, view 3): two dials behind the wheel that show what the car
// does, and a little light on the dashboard. The models have a wheel and a dashboard and no instruments: where these belong is
// found once for every car by looking from the seat through the wheel. Drawn a dozen times a second, and only in this view.
const W = 512, H = 208, A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(), v = new THREE.Vector3();

export class Cockpit {
  constructor({ car, player, shared }) {
    Object.assign(this, { car, player, shared }); this.of = null; this.t = 0; this.rpm = 800; this.kmh = 0; this.mesh = null;
  }

  _make() {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; this.g = cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), this.mat); this.mesh.name = 'Cockpit'; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  // Where the dials belong. Three kinds of model: with a wheel and a gap in it (the dials are seen through the gap); with a dashboard
  // and no wheel (a wheel is added, the dials stand on the dashboard); with nothing at all inside (both are added).
  _place() {
    const C = this.car, I = C.hero.info, trim = C.hero.body.children[1], m = (this.probe ??= new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    eyeOf(C, o); m.geometry = this._before(trim.geometry);
    const look = (a, x) => { const k = a * Math.PI / 180; ray.set(v.set(o.x + x, o.y, o.z), d.set(0, -Math.sin(k), Math.cos(k))); return ray.intersectObject(m, false)[0]?.distance ?? 9; };
    let run = [], best = [], near = 0; const rim = [];
    for (let a = 12; a <= 38; a += 1) {
      const h = look(a, 0);
      if (h < 0.5) { rim.push(a); run = []; } else if (h < 1.3 && rim.length) { run.push([a, h]); if (run.length > best.length) best = run.slice(); } else run = [];
    }
    for (const x of [-0.17, -0.11, 0.11, 0.17]) for (let a = 12; a <= 40; a += 2) if (look(a, x) < 0.66) near++;
    let el = 21, dist = 0.68, tall = 0.085, wheel = false, board = false;
    if (best.length > 3) { el = (best[0][0] + best.at(-1)[0]) / 2; dist = Math.min(...best.map((b) => b[1])) - 0.025; tall = clamp((best.at(-1)[0] - best[0][0] + 1) * Math.PI / 180 * dist * 1.1, 0.06, 0.12); }
    else {
      let edge = 6; while (edge < 34 && !(look(edge, 0) < 1.15 && look(edge + 1, 0) < 1.15 && look(edge + 3, 0) < 1.15)) edge++;
      let solid = 0; for (const a of [3, 7, 12]) for (const x of [-0.7, -0.35, 0, 0.25]) if (look(edge + a, x) < 1.25) solid++;
      const told = INSIDE[C.model]; board = told ? told === 'none' : edge > 30 || solid < 9; wheel = Boolean(told) || board || near < 4;
      if (!board) { el = edge + 4; dist = 1.1; for (let a = edge + 1; a <= edge + 8; a++) for (const x of [-0.1, 0, 0.1]) dist = Math.min(dist, look(a, x) - 0.015); dist = Math.max(0.42, dist); tall = clamp(dist * 0.13, 0.06, 0.1); }
    }
    C.cabTilt = -clamp((el - 24) * Math.PI / 180, 0, 0.22);      // dials that sit low: the driver looks a little lower
    const k = el * Math.PI / 180, wide = Math.min(0.27, tall * W / H), home = C.bodyTilt || C.root;
    this.mesh.position.set(o.x, o.y - Math.sin(k) * dist, o.z + Math.cos(k) * dist);
    this.mesh.scale.set(wide, wide, 1); this.mesh.rotation.set(0, Math.PI, 0); this.mesh.rotateX(-k * 0.8); home.add(this.mesh);
    this._own(home, wheel && [el + 9, Math.max(0.36, dist - 0.14)], board); this.kind = board ? 'none' : wheel ? 'dash' : 'wheel'; this.of = C.hero;
  }

  // the triangles in front of the driver only: a hundred looks through the whole model were a visible jerk
  _before(g) {
    const p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count, at = [], box = [o.x - 0.78, o.x + 0.33, o.y - 1, o.y + 0.02, o.z, o.z + 1.5], lo = [0, 0, 0], hi = [0, 0, 0];
    for (let i = 0; i < n; i += 3) {
      const t = [0, 1, 2].map((j) => (ix ? ix.getX(i + j) : i + j)); lo.fill(1e9); hi.fill(-1e9);
      for (const j of t) { const q = [p.getX(j), p.getY(j), p.getZ(j)]; for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; } }
      if (hi[0] > box[0] && lo[0] < box[1] && hi[1] > box[2] && lo[1] < box[3] && hi[2] > box[4] && lo[2] < box[5]) for (const j of t) at.push(p.getX(j), p.getY(j), p.getZ(j));
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at.length ? at : [0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  }

  // behind the loading screen or a little later: the shaders and the picture of the dials go to the video card before the first look
  async warm(prime) {
    if (!this.mesh) this._make(); if (!this.wheel) this._own(new THREE.Group(), null, false); this._draw();
    const g = new THREE.Group(), q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat), w = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.plastic); g.add(q, w); await prime(g);
  }

  // the wheel and the dashboard of a model that came without them
  _own(home, wheel, board) {
    const I = this.car.hero.info, mat = (this.plastic ??= new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.82, emissive: 0x17191c, emissiveIntensity: 0 }));
    if (!this.wheel) {
      const R = 0.18, turn = new THREE.Group(), add = (g, x = 0, y = 0, r = 0) => { const q = new THREE.Mesh(g, mat); q.position.set(x, y, 0); q.rotation.z = r; turn.add(q); };
      add(new THREE.TorusGeometry(R, 0.0145, 10, 48)); add(new THREE.CylinderGeometry(0.052, 0.058, 0.035, 24).rotateX(Math.PI / 2));
      add(new THREE.BoxGeometry(0.13, 0.03, 0.014), 0.11, -0.006); add(new THREE.BoxGeometry(0.13, 0.03, 0.014), -0.11, -0.006); add(new THREE.BoxGeometry(0.034, 0.13, 0.014), 0, -0.11);
      this.turn = turn; this.wheel = new THREE.Group(); this.wheel.add(turn);
    }
    this.wheel.removeFromParent(); if (this.board) { this.board.removeFromParent(); this.board.traverse((q) => q.geometry?.dispose()); this.board = null; }
    if (wheel) { const k = wheel[0] * Math.PI / 180; this.wheel.position.set(o.x, o.y - Math.sin(k) * wheel[1], o.z + Math.cos(k) * wheel[1]); this.wheel.scale.setScalar(clamp(wheel[1] / 0.56, 0.62, 1)); this.wheel.rotation.set(0.38, Math.PI, 0, 'YXZ'); home.add(this.wheel); }
    if (!board) return;
    const half = (this.car.size?.wid || I.width || 1.8) / 2 - 0.14, far = clamp((I.length || 4.6) / 2 - o.z - 0.12, 0.8, 1.35), p = new THREE.Shape();      // across: depth, height
    p.moveTo(far, -0.25); p.lineTo(0.78, -0.27); p.quadraticCurveTo(0.67, -0.275, 0.66, -0.31); p.lineTo(0.72, -0.44); p.lineTo(0.84, -0.95); p.lineTo(far, -0.95); p.closePath();
    const B = (this.board = new THREE.Group()), dash = new THREE.Mesh(new THREE.ExtrudeGeometry(p, { depth: half * 2, bevelEnabled: false, curveSegments: 6 }).rotateY(-Math.PI / 2), mat);      // depth runs along +z, the length along −x
    dash.position.set(half, o.y, o.z); B.add(dash);
    for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, far + 0.35), mat); q.position.set(s * half, o.y - 0.6, o.z + (far - 0.35) / 2); B.add(q); }
    home.add(B);
  }

  _dial(x, r, k, marks, every, red) {
    const g = this.g, y = H * 0.54; g.lineCap = 'butt';
    g.fillStyle = '#07090b'; g.beginPath(); g.arc(x, y, r + 8, 0, 7); g.fill(); g.strokeStyle = '#59616a'; g.lineWidth = 3; g.stroke();
    if (red < 1) { g.strokeStyle = '#d8261c'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, r - 4, lerp(A0, A1, red), A1); g.stroke(); }
    g.fillStyle = '#e8edf0'; g.strokeStyle = '#e8edf0'; g.font = '600 17px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < marks.length; i++) {
      const a = lerp(A0, A1, i / (marks.length - 1)), c = Math.cos(a), s = Math.sin(a), big = i % every === 0; g.lineWidth = big ? 3 : 1.5;
      g.beginPath(); g.moveTo(x + c * r, y + s * r); g.lineTo(x + c * (r - (big ? 13 : 8)), y + s * (r - (big ? 13 : 8))); g.stroke();
      if (big) g.fillText(marks[i], x + c * (r - 27), y + s * (r - 27));
    }
    const a = lerp(A0, A1, clamp(k, 0, 1)); g.strokeStyle = '#ff4a22'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - Math.cos(a) * 12, y - Math.sin(a) * 12); g.lineTo(x + Math.cos(a) * (r - 12), y + Math.sin(a) * (r - 12)); g.stroke();
    g.fillStyle = '#1b2025'; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill();
  }

  _draw() {
    const g = this.g, C = this.car, D = C.drive, S = C.spec, top = S.vmax > 260 ? 360 : S.vmax > 200 ? 260 : S.vmax > 120 ? 200 : 120, step = top > 260 ? 20 : 10, n = top / step, rmax = Math.ceil((D.top || 7000) / 1000);
    if (this.spec !== S) { this.spec = S; this.vm = Array.from({ length: n + 1 }, (_, i) => String(i * step)); this.rm = Array.from({ length: rmax * 2 + 1 }, (_, i) => String(i / 2)); }
    g.clearRect(0, 0, W, H); g.fillStyle = '#0b0d10'; g.beginPath(); g.roundRect(2, 6, W - 4, H - 10, 60); g.fill();
    this._dial(112, 84, this.rpm / (rmax * 1000), this.rm, 2, S.line / (rmax * 1000)); this._dial(W - 112, 84, this.kmh / top, this.vm, top > 260 ? 3 : top > 120 ? 4 : 2, 1);
    // between them: the gear, the speed in figures, the lamps
    const x = W / 2, gear = C._rev ? 'R' : this.kmh < 1 && !C.throttle ? 'N' : String(Math.max(1, D.gear)), beat = performance.now() % 720 < 390;
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '700 46px Arial'; g.fillText(gear, x, 76); g.font = '600 26px Arial'; g.fillText(String(Math.round(this.kmh)), x, 124); g.font = '500 13px Arial'; g.fillStyle = '#9aa4ab'; g.fillText('km/h', x, 146);
    const arrow = (s, on) => { g.fillStyle = on ? '#2ee85a' : '#1a2420'; g.beginPath(); g.moveTo(x + s * 38, 32); g.lineTo(x + s * 20, 20); g.lineTo(x + s * 20, 44); g.fill(); };
    arrow(-1, beat && (C._sig > 0 || C.dead)); arrow(1, beat && (C._sig < 0 || C.dead));
    const lamp = (px, text, on, c) => { g.fillStyle = on ? c : '#1c2024'; g.font = '700 15px Arial'; g.fillText(text, px, 176); };
    lamp(x - 30, 'P', D.handT > 0, '#ff3b2b'); lamp(x, '!', C.harm > 60 || C.dead, '#ffb020'); lamp(x + 30, '(!)', Boolean(C.flat?.some(Boolean)), '#ffb020');
    this.tex.needsUpdate = true;
  }

  update(dt) {
    const P = this.player, C = this.car, on = P.driving && P.inCabin && C.hero?.info?.seat, night = this.shared.uNight.value;
    cabinLight.value = on ? lerp(3.2, 0.5, night) : 0;
    if (!on) { if (this.mesh?.visible) { this.mesh.visible = false; this.wheel.visible = false; if (this.board) this.board.visible = false; } return; }
    if (!this.mesh) this._make();
    if (this.of !== C.hero) this._place();
    this.wheel.visible = true; if (this.board) this.board.visible = true; this.turn.rotation.z = (C.drive.hands || 0) * 2.3; this.plastic.emissiveIntensity = lerp(0.9, 0.12, night);
    this.mesh.visible = true; this.mat.color.setScalar(lerp(1.5, 0.62, night));
    const k = 1 - Math.exp(-14 * dt); this.rpm += ((C.dead ? 0 : C.drive.rpm) - this.rpm) * k; this.kmh += (Math.abs(C.speed) * 3.6 - this.kmh) * k;
    if ((this.t -= dt) <= 0) { this.t = 0.075; this._draw(); }
  }
}
