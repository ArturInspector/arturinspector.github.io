import * as THREE from 'three';
import { lifted } from './terrain.js';
import { clamp, lerp } from './config.js';

// What wheels and metal throw into the air: tyre smoke, dust of the lawns, water and snow, warm exhaust in the frost, sparks.
// Two draw calls, nothing is drawn while nothing flies.
const N = 260, S = 180, G = 9.81, rnd = (a) => (Math.random() - 0.5) * 2 * a;
//                 colour (linear)      size: from, to   life  opacity  rises  drag
const KIND = {
  smoke: { c: [0.80, 0.81, 0.84], a: 0.30, b: 2.3, t: 1.5, o: 0.34, up: 0.55, k: 1.9 },
  dust: { c: [0.50, 0.41, 0.30], a: 0.30, b: 1.7, t: 1.15, o: 0.26, up: 0.25, k: 2.2 },
  water: { c: [0.74, 0.79, 0.84], a: 0.16, b: 0.95, t: 0.6, o: 0.34, up: -1.4, k: 1.4 },
  snow: { c: [0.92, 0.95, 1.0], a: 0.16, b: 1.2, t: 0.85, o: 0.36, up: -0.9, k: 1.5 },
  // the two from under the bonnet are kept small and thin: they blow back over the roof into the camera
  engine: { c: [0.13, 0.13, 0.14], a: 0.14, b: 0.95, t: 1.5, o: 0.34, up: 1.5, k: 0.9 },
  steam: { c: [0.92, 0.94, 0.97], a: 0.12, b: 0.8, t: 1.2, o: 0.28, up: 1.3, k: 1.1 },
  // wet earth in lumps, flat and heavy; torn grass
  mud: { c: [0.085, 0.058, 0.036], a: 0.055, b: 0.12, t: 0.75, o: 0.95, up: -4.4, k: 0.5, hard: 1 },
  turf: { c: [0.10, 0.13, 0.035], a: 0.05, b: 0.10, t: 0.7, o: 0.95, up: -4.2, k: 0.7, hard: 1 },
  breath: { c: [0.86, 0.88, 0.92], a: 0.09, b: 0.75, t: 1.0, o: 0.15, up: 0.5, k: 1.6 },
  // what a hot pipe spits on the overrun: small, bright, gone in a blink
  flame: { c: [1.0, 0.56, 0.16], a: 0.10, b: 0.34, t: 0.11, o: 0.95, up: 0.2, k: 5 },
};

export class WheelFx {
  constructor(scene, physics, look, shared) {
    Object.assign(this, { physics, look, shared }); this.i = 0; this.j = 0; this.live = 0; this.hot = 0; this.acc = {};
    this.p = Array.from({ length: N }, () => ({ t: 0, T: 1 })); this.s = Array.from({ length: S }, () => ({ t: 0 }));
    const g = new THREE.BufferGeometry(), dyn = (n, k) => new THREE.BufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.P = dyn(N, 3)); g.setAttribute('aC', this.C = dyn(N, 4)); g.setAttribute('aS', this.Z = dyn(N, 2));
    const m = lifted(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uH: { value: 720 }, uL: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: /* glsl */ `attribute vec4 aC; attribute vec2 aS; varying vec4 vC; varying float vR; varying vec3 vG; uniform float uH;
        void main() { vC = aC; vR = aS.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(440.0, aS.x * uH * projectionMatrix[1][1] / max(0.4, -mv.z)); vC.a *= smoothstep(0.8, 3.6, -mv.z); vG = vec3(position.y, aS.x * viewMatrix[1][1], aS.x); gl_Position = projectionMatrix * mv; }`,
      // a puff: soft ball with a few lumps, lit from above
      fragmentShader: /* glsl */ `varying vec4 vC; varying float vR; varying vec3 vG; uniform vec3 uL;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0; float r = length(p); if (r > 1.0) discard;
          float c = cos(vR), s = sin(vR); vec2 q = mat2(c, -s, s, c) * p;
          float n = 0.5 + 0.25 * sin(q.x * 4.3 + vR * 3.0) * sin(q.y * 3.7 - vR) + 0.25 * sin(q.x * 8.1 - q.y * 6.7 + vR * 5.0);
          float a = (1.0 - smoothstep(0.15 + 0.35 * n, 1.0, r)) * vC.a;
          a *= smoothstep(0.0, 0.12 + 0.28 * vG.z, vG.x - p.y * 0.5 * vG.y);       // melts into the ground instead of being cut by it
          if (a < 0.004) discard;
          gl_FragColor = vec4(vC.rgb * uL * (0.86 - 0.24 * p.y * (1.0 - r)), a);
        }`,
    }));
    this.pts = new THREE.Points(g, m); this.pts.name = 'WheelFx'; this.pts.frustumCulled = false; this.pts.visible = false; this.pts.renderOrder = 6;
    const h = new THREE.BufferGeometry(); h.setAttribute('position', this.Q = dyn(S * 2, 3)); h.setAttribute('aH', this.H = dyn(S * 2, 1));
    this.lines = new THREE.LineSegments(h, lifted(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aH; varying float vH; void main() { vH = aH; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vH; void main() { if (vH < 0.01) discard; gl_FragColor = vec4(vec3(7.0, 2.6 * vH + 0.5, 1.1 * vH * vH) * vH, vH); }',
    })));
    this.lines.name = 'Sparks'; this.lines.frustumCulled = false; this.lines.visible = false; this.lines.renderOrder = 7;
    scene.add(this.pts, this.lines);
  }

  puff(kind, x, y, z, vx, vy, vz, k = 1, o = 1) {
    const K = KIND[kind], p = this.p[this.i++ % N];
    p.K = K; p.t = p.T = K.t * (0.75 + Math.random() * 0.5); p.x = x + rnd(0.08); p.y = y; p.z = z + rnd(0.08); p.vx = vx; p.vy = vy; p.vz = vz; p.k = k * (0.8 + Math.random() * 0.4); p.o = o; p.r = Math.random() * 6.3; p.w = rnd(0.9);
    this.live = Math.max(this.live, 1);
  }

  // `n` a second, whatever the frame rate
  _n(key, n, dt) { const a = (this.acc[key] || 0) + n * dt, k = Math.floor(a); this.acc[key] = a - k; return Math.min(k, 4); }

  sparks(x, y, z, vx, vz, n, up = 1.6) {
    for (let k = 0; k < n; k++) { const s = this.s[this.j++ % S]; s.t = s.T = 0.25 + Math.random() * 0.45; s.x = x + rnd(0.1); s.y = y; s.z = z + rnd(0.1); s.vx = vx * (0.3 + Math.random() * 0.6) + rnd(1.6); s.vy = Math.random() * up + 0.3; s.vz = vz * (0.3 + Math.random() * 0.6) + rnd(1.6); }
    this.hot = 1;
  }

  // one wheel this frame: how hard it slides, how fast it rolls, what it stands on
  wheel(key, dt, x, y, z, vx, vz, slide, wet, snow, on, size = 1) {
    const v = Math.hypot(vx, vz), t = (kind, n, up, back, k, o) => { for (let i = this._n(key + kind, n, dt); i > 0; i--) this.puff(kind, x, y + 0.1 * size, z, vx * back + rnd(0.5), up * (0.5 + Math.random()), vz * back + rnd(0.5), k * size, o); };
    if (snow > 0.25) { if (v > 3 || slide > 1.5) t('snow', Math.min(34, v * 1.5 + slide * 5), 0.7 + v * 0.05, 0.42, 0.8 + v * 0.03, clamp(v / 9 + slide * 0.2, 0.3, 1)); return; }
    if (on.loose > 0.3) {      // earth: dust when it is dry, lumps when it is wet, grass torn out by a wheel that spins or slides
      const go = Math.max(0, v - 2.5), dry = 1 - clamp(on.mud * 1.6, 0, 1), dig = slide + v * 0.12;
      if (dry > 0.2 && (go || slide > 1)) t('dust', Math.min(30, go * 1.5 + slide * 4) * (0.35 + 0.65 * on.soil + 0.2 * on.grass), 0.4, 0.25, 0.8 + slide * 0.08, clamp((v / 12 + slide * 0.15) * dry * (0.4 + 0.6 * on.soil), 0, 1));
      if (on.mud > 0.25 && dig > 0.8) t('mud', Math.min(46, dig * 9) * on.mud, 1.5 + slide * 0.18 + v * 0.05, -0.12 - 0.02 * slide, 1 + Math.random() * 1.1, 1);
      if (on.grass > 0.35 && slide > 1.2) t('turf', Math.min(26, slide * 5) * on.grass, 1.3 + slide * 0.15, -0.1 - 0.02 * slide, 1 + Math.random() * 0.8, 1);
      return;
    }
    if (wet > 0.5) { if (v > 5) t('water', Math.min(36, v * 1.9), 0.8 + v * 0.05, 0.5, 0.8 + v * 0.03, clamp(v / 16, 0.25, 1)); return; }
    if (slide > 1.8) t('smoke', Math.min(30, 6 + slide * 3.2), 0.35, 0.22, 0.75 + slide * 0.05, clamp((slide - 1.4) / 5, 0.15, 1));
  }

  update(dt) {
    if (!this.live && !this.hot) return;
    if (this.live) {
      const night = this.shared.uNight?.value || 0, L = this.look, sun = L.sun, k = lerp(0.17, 0.03, night) * (sun?.intensity || 1), u = this.pts.material.uniforms;
      { const c = sun?.color, g = c ? (c.r + c.g + c.b) / 3 : 1, m = (a) => k * (g * 0.65 + (a ?? 1) * 0.35); u.uL.value.setRGB(0.14 + m(c?.r), 0.15 + m(c?.g), 0.17 + m(c?.b)).multiplyScalar(lerp(1, 0.35, night)); }
      u.uH.value = L.renderer.domElement.height * 0.5; this.live = 0;
      for (let i = 0; i < N; i++) {
        const p = this.p[i]; if (p.t <= 0) { if (this.Z.array[i * 2]) this.Z.array[i * 2] = 0; continue; }
        p.t -= dt; const K = p.K, e = 1 - Math.max(0, p.t) / p.T, f = Math.exp(-K.k * dt);
        p.vx *= f; p.vz *= f; p.vy = p.vy * f + K.up * dt * (K.up < 0 ? 2 : 1.5); p.x += (p.vx + 0.25) * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += (p.vz + 0.1) * dt;
        this.P.setXYZ(i, p.x, p.y, p.z); this.C.setXYZW(i, ...K.c, K.o * p.o * Math.min(1, e * 9) * (1 - e) ** 1.3); this.Z.setXY(i, lerp(K.a, K.b, Math.sqrt(e)) * p.k, p.r + p.w * e);
        this.live++;
      }
      this.P.needsUpdate = this.C.needsUpdate = this.Z.needsUpdate = true; this.pts.visible = this.live > 0;
    }
    if (this.hot) {
      this.hot = 0;
      for (let i = 0; i < S; i++) {
        const s = this.s[i], o = i * 2; if (s.t <= 0) { if (this.H.array[o]) this.H.array[o] = this.H.array[o + 1] = 0; continue; }
        s.t -= dt; s.vy -= G * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < 0.02) { s.y = 0.02; s.vy *= -0.35; s.vx *= 0.6; s.vz *= 0.6; }
        const h = Math.max(0, s.t / s.T); this.Q.setXYZ(o, s.x, s.y, s.z); this.Q.setXYZ(o + 1, s.x - s.vx * 0.022, s.y - s.vy * 0.022, s.z - s.vz * 0.022); this.H.array[o] = h; this.H.array[o + 1] = h * 0.15; this.hot++;
      }
      this.Q.needsUpdate = this.H.needsUpdate = true; this.lines.visible = this.hot > 0;
    }
  }

  // discs that glow behind the spokes after hard braking, and cool in the wind of the drive
  _brakes(dt, c) {
    const v = Math.hypot(c.vx, c.vz), was = this._bv ?? v, loss = dt > 0 ? Math.max(0, (was - v) / dt) : 0; this._bv = v;
    this.heat = clamp((this.heat || 0) + (loss > 3.5 && loss < 30 ? loss * v * 0.0018 * dt : 0) - (this.heat || 0) * (0.10 + v * 0.008) * dt, 0, 1);
    if (this.heat < 0.12) { if (this.discs) this.discs.visible = false; return; }
    if (this.discs && this.discs.of !== c.hero) { this.discs.removeFromParent(); this.discs = null; }      // another car, other wheels
    if (!this.discs) {
      this.glow = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); this.discs = new THREE.Group(); const g = new THREE.RingGeometry(0.07, 0.165, 24).rotateY(Math.PI / 2);
      c.wheels.forEach((w, i) => { if (!w.basePos || Math.abs(w.basePos.z) < 0.1) return; for (const s of [1, -1]) { const m = new THREE.Mesh(s > 0 ? g : g.clone().rotateY(Math.PI), this.glow); m.position.set(w.basePos.x + Math.sign(w.basePos.x) * 0.045, w.basePos.y || 0.33, w.basePos.z); this.discs.add(m); } });
      this.discs.name = 'HotDiscs'; this.discs.of = c.hero; c.root.add(this.discs);
    }
    const h = (this.heat - 0.12) / 0.88; this.discs.visible = true; this.glow.color.setRGB(1.15 * h, 0.2 * h * h, 0.02 * h * h * h);
  }

  // once a frame: the vehicle the player rides
  ride(dt, player, car, bike) {
    if (player.biking && !player.fallen) {
      const b = bike, R = b.ride, sx = Math.sin(b.yaw), sz = Math.cos(b.yaw), go = b.yaw - R.slide, vx = Math.sin(go) * b.speed, vz = Math.cos(go) * b.speed, P = b.position;
      if (!R.air) this.wheel('b', dt, P.x - sx * R.AR, P.y, P.z - sz * R.AR, vx, vz, R.skid + R.spin * 5, b.wet, b.snow, b.ground, 0.62);
      if (R.scrape > 0.1) { const d = -Math.sign(b._lean) || 1; for (let i = this._n('sc', 60 * R.scrape, dt); i > 0; i--) this.sparks(P.x + sz * d * 0.26, P.y + 0.04, P.z - sx * d * 0.26, vx * 0.5, vz * 0.5, 1, 0.9); }
      if (b.scraped) for (let i = this._n('sw', 14 * b.scraped.v, dt); i > 0; i--) this.sparks(b.scraped.x, P.y + 0.5, b.scraped.z, vx, vz, 1);
    } else if (player.fallen && bike.crash) {
      const c = bike.crash, v = Math.hypot(c.vx, c.vz), P = bike.position;
      if (v > 1.2 && bike.snow < 0.3) for (let i = this._n('fall', v * 14, dt); i > 0; i--) this.sparks(P.x + rnd(0.5), P.y + 0.05, P.z + rnd(0.5), c.vx, c.vz, 1, 1.3);
      if (v > 1) for (let i = this._n('fd', v * 3, dt); i > 0; i--) this.puff(bike.snow > 0.3 ? 'snow' : 'dust', P.x, P.y + 0.1, P.z, c.vx * 0.3, 0.4, c.vz * 0.3, 0.9, 0.7);
    }
    if (player.driving) {
      const c = car, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), P = c.position;
      c.wheels.forEach((w, i) => {
        const { x: a, z: b } = w.basePos, D = c.drive.w[i]; if (!D) return;
        this.wheel(`c${i}`, dt, P.x + fz * a + fx * (b - 0.2), w.gy || 0, P.z - fx * a + fz * (b - 0.2), c.vx, c.vz, D.slide * (i > 1 || D.slide > 3 ? 1 : 0.8), c.wet, c.snow, D);
      });
      this._brakes(dt, c);
      // a beaten radiator steams, a wrecked engine smokes black
      const hurt = c.harm > 40 ? 0 : c.dents?.sum || 0;        // worse than that: blast.js
      if (hurt > 5) for (let i = this._n('eng', Math.min(11, 4 + (hurt - 4) * 0.9), dt); i > 0; i--) this.puff(hurt > 11 ? 'engine' : 'steam', P.x + fx * 1.45 + rnd(0.3), P.y + 0.95, P.z + fz * 1.45 + rnd(0.3), c.vx * 0.55, 0.9, c.vz * 0.55, 0.9, clamp((hurt - 4) / 8, 0.35, 1));
      if (c.rub && c.rub.v > 2.5) for (let i = this._n('rub', 9 * c.rub.v, dt); i > 0; i--) this.sparks(c.rub.x, P.y + 0.35 + Math.random() * 0.35, c.rub.z, c.vx, c.vz, 1, 1.2);
      if ((c.snow > 0.1 || (this.shared.uSmog?.value || 0) > 0.25) && c.speed < 9) for (let i = this._n('ex', 11, dt); i > 0; i--) this.puff('breath', P.x - fz * 0.46 - fx * 2.38, P.y + 0.3, P.z + fx * 0.46 - fz * 2.38, -fx * 0.8 + c.vx * 0.5, 0.3, -fz * 0.8 + c.vz * 0.5);
    }
    this.update(dt);
  }
}
