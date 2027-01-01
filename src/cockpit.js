import * as THREE from 'three';
import { cabinLight } from './fleet.js';
import { clamp, lerp } from './config.js';

// What the driver sees in front of him in the view from the cabin (player.js, view 3): two dials behind the wheel that show what the car
// does, and a little light on the dashboard. The models have a wheel and a dashboard and no instruments: where these belong is
// found once for every car by looking from the seat through the wheel. Drawn a dozen times a second, and only in this view.
const W = 512, H = 208, A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();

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

  // through the gap between the rim of the wheel and its hub: the longest run of looks that pass the rim and end on the dashboard
  _place() {
    const C = this.car, I = C.hero.info, trim = C.hero.body.children[1], m = (this.probe ??= new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    m.geometry = trim.geometry; o.set(I.seat[0], I.seat[1] + 0.05, I.seat[2] + 0.17);
    let run = [], best = []; const rim = [];
    for (let a = 12; a <= 38; a += 1) {
      const k = a * Math.PI / 180, h = (ray.set(o, d.set(0, -Math.sin(k), Math.cos(k))), ray.intersectObject(m, false)[0]?.distance ?? 9);
      if (h < 0.5) { rim.push(a); run = []; } else if (h < 1.3 && rim.length) { run.push([a, h]); if (run.length > best.length) best = run.slice(); } else run = [];
    }
    let el = 24, dist = 0.62, tall = 0.085;
    if (best.length > 3) { el = (best[0][0] + best.at(-1)[0]) / 2; dist = Math.min(...best.map((b) => b[1])) - 0.025; tall = clamp((best.at(-1)[0] - best[0][0] + 1) * Math.PI / 180 * dist * 1.1, 0.06, 0.12); }
    const k = el * Math.PI / 180, wide = Math.min(0.27, tall * W / H);
    this.mesh.position.set(o.x, o.y - Math.sin(k) * dist, o.z + Math.cos(k) * dist);
    this.mesh.scale.set(wide, wide, 1); this.mesh.rotation.set(0, Math.PI, 0); this.mesh.rotateX(-k * 0.8);
    (C.bodyTilt || C.root).add(this.mesh); this.of = C.hero;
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
    if (!on) { if (this.mesh) this.mesh.visible = false; return; }
    if (!this.mesh) this._make();
    if (this.of !== C.hero) this._place();
    this.mesh.visible = true; this.mat.color.setScalar(lerp(1.5, 0.62, night));
    const k = 1 - Math.exp(-14 * dt); this.rpm += ((C.dead ? 0 : C.drive.rpm) - this.rpm) * k; this.kmh += (Math.abs(C.speed) * 3.6 - this.kmh) * k;
    if ((this.t -= dt) <= 0) { this.t = 0.075; this._draw(); }
  }
}
