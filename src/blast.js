import * as THREE from 'three';
import { clamp } from './config.js';
import { lifted } from './terrain.js';

// Cars that have had enough: steam, black smoke, fire, and seven seconds later a blast that throws everything round it.
// All flames, fireballs and soot are one draw call, the light on the asphalt and the scorch marks another; both sleep when nothing burns.
const LITE = new URLSearchParams(location.search).get('lite') === '1';
const N = LITE ? 110 : 240, SPOTS = 8, R = 9.5;
const rnd = (a) => (Math.random() - 0.5) * 2 * a, dark = new THREE.Color(0.012, 0.011, 0.010), m4 = new THREE.Matrix4(), HIDE = new THREE.Matrix4().makeScale(0, 0, 0), q0 = new THREE.Quaternion(), v3 = new THREE.Vector3();

const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p) { return vn(p) * 0.55 + vn(p * 2.3 + 7.1) * 0.3 + vn(p * 5.1 + 3.7) * 0.15; }`;

export class Blast {
  constructor(o) {
    Object.assign(this, o);                              // scene shared physics life loose crowd chaos player car theft fx hud audio police race
    this.p = Array.from({ length: N }, () => ({ t: 0, T: 1 })); this.i = 0; this.live = 0; this.burning = []; this.spots = Array.from({ length: SPOTS }, () => ({ t: 0 })); this.k = 0; this.acc = 0;
    this.stats = { booms: 0 };
    const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    const dyn = (n, k) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('aP', this.A = dyn(N, 4)); quad.setAttribute('aF', this.F = dyn(N, 4)); quad.instanceCount = N;
    this.sun = { value: new THREE.Color(1, 1, 1) };
    this.mesh = new THREE.Mesh(quad, lifted(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: this.shared.uTime, uL: this.sun },
      vertexShader: /* glsl */ `attribute vec4 aP; attribute vec4 aF; varying vec4 vF; varying vec2 vQ; varying float vN;
        void main() { vF = aF; vQ = position.xy; float s = aF.w; vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0);
          float c = cos(s * 6.3), n = sin(s * 6.3); vec2 q = aF.z > 0.5 ? mat2(c, -n, n, c) * position.xy : vec2(position.x * 0.62, position.y * 1.15 + 0.8);
          mv.xy += q * aP.w; vN = smoothstep(0.4, aF.z > 0.5 ? 5.5 : 2.4, -mv.z); gl_Position = projectionMatrix * mv; }`,
      // aF: age 0..1, heat at birth, kind (0 a tongue of flame, 1 a rolling ball that cools down into soot), seed
      fragmentShader: /* glsl */ `varying vec4 vF; varying vec2 vQ; varying float vN; uniform float uT; uniform vec3 uL; ${NOISE}
        void main() {
          vec2 p = vQ; float age = vF.x, sd = vF.w * 37.0;
          if (vF.z < 0.5) {
            float h = (p.y + 1.0) * 0.5, n = fb(vec2(p.x * 1.9 + sd, p.y * 1.5 - uT * 2.9 + sd)), m = fb(vec2(p.x * 0.8 - sd, p.y * 0.9 - uT * 1.7)); p.x += (m - 0.5) * 1.5 * h; float w = (0.78 - 0.62 * h * h) * (0.35 + 1.15 * n);
            float d = (1.0 - smoothstep(w * 0.1, w, abs(p.x + (n - 0.5) * 1.1 * h))) * smoothstep(0.0, 0.22, h) * (1.0 - smoothstep(0.18 + 0.75 * n, 0.98, h)) * sin(3.1416 * min(1.0, age * 1.02 + 0.02));
            if (d < 0.01) discard; float e = d * (1.15 - 0.75 * h) * vF.y;
            gl_FragColor = vec4((vec3(2.6, 0.62, 0.07) * e + vec3(3.2, 1.9, 0.62) * pow(e, 3.0)) * vN, d * 0.45 * vN); return;
          }
          float r = length(p); if (r > 1.0) discard;
          float n = fb(p * 1.7 + sd + age * 0.7), n2 = fb(p * 3.6 - sd - age * 1.1), c = 1.0 - smoothstep(0.30 + 0.45 * n, 0.98, r + (n2 - 0.5) * 0.3);
          float a = c * (1.0 - smoothstep(0.45, 1.0, age)) * smoothstep(0.0, 0.05, age + 0.03) * vN; if (a < 0.004) discard;
          float e = clamp(vF.y * (1.15 - age * 3.4) + (n2 - 0.52) * 1.5 * min(1.0, vF.y) - r * 0.32, 0.0, 1.5);
          vec3 soot = mix(vec3(0.014, 0.013, 0.012), vec3(0.085, 0.082, 0.08), clamp(age * 0.9 + p.y * 0.3 + (n - 0.5) * 0.9, 0.0, 1.0)) * uL;
          vec3 fire = vec3(2.8, 0.60, 0.06) * e * e * 1.7 + vec3(3.6, 2.2, 0.85) * pow(e, 5.0) * 1.6;
          gl_FragColor = vec4((soot * (1.0 - smoothstep(0.05, 0.6, e)) + fire) * a, a * (1.0 - 0.45 * smoothstep(0.3, 1.0, e)));
        }`,
    })));
    this.mesh.name = 'Fire'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.visible = false;
    // on the ground: what is there times the light of the fire, less where it is scorched
    const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); disc.setAttribute('aG', this.G = dyn(SPOTS, 2));
    this.ground = new THREE.InstancedMesh(disc, lifted(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      vertexShader: 'attribute vec2 aG; varying vec2 vG; varying vec2 vP; void main() { vG = aG; vP = position.xz; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec2 vG; varying vec2 vP; ${NOISE}
        void main() { float r = length(vP); if (r > 1.0) discard; float n = fb(vP * 9.0), k = 1.0 - smoothstep(0.10 + 0.10 * n, 0.24 + 0.16 * n, r), f = (1.0 - r) * (1.0 - r) / (0.12 + r * r * 3.0);
          gl_FragColor = vec4((1.0 + vec3(1.0, 0.40, 0.10) * f * vG.y) * mix(1.0, 0.10 + 0.22 * n, k * vG.x), 1.0); }`,
    })), SPOTS);
    this.ground.name = 'FireLight'; this.ground.frustumCulled = false; this.ground.renderOrder = 4; this.ground.visible = false; for (let i = 0; i < SPOTS; i++) this.ground.setMatrixAt(i, HIDE);
    // burnt sheet metal: no lacquer left, ash and rust in patches
    this.char = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.25 });
    this.char.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOb = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOb;${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
        { float a = fb(vOb.xz * 2.2 + vOb.y * 1.7), b = fb(vOb.zy * 6.0 + vOb.x * 4.0); diffuseColor.rgb = mix(mix(vec3(0.016, 0.015, 0.014), vec3(0.10, 0.042, 0.018), smoothstep(0.48, 0.72, a)), vec3(0.17, 0.165, 0.16), smoothstep(0.60, 0.78, b) * 0.6); }`);
    };
    this.char.customProgramCacheKey = () => 'burnt-car';
    this.scene.add(this.mesh, this.ground);
  }

  // shaders are built behind the loading screen: something small of everything, out of sight
  warm() { const g = new THREE.Group(), b = new THREE.InstancedMesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), this.char, 1); b.setColorAt(0, dark); b.castShadow = b.receiveShadow = true; g.add(b); g.name = 'BlastWarm'; g.visible = false; this.scene.add(g); this.warmed = g; return g; }

  // ------------------------------------------------------------------ particles
  put(kind, x, y, z, vx, vy, vz, a, b, T, heat, up = 0.8, drag = 1.2) {
    const p = this.p[this.i++ % N]; Object.assign(p, { kind, x, y, z, vx, vy, vz, a, b, T, t: T, heat, up, drag, s: Math.random() }); this.live = 1;
  }
  spot(x, y, z, size, glow, T, scorch = 0, keep = 0) { const s = this.spots[this.k++ % SPOTS]; Object.assign(s, { x, y, z, size, glow, t: T, T, scorch, keep, still: false }); this.live = 1; return s; }

  // a car on fire at (x, y, z), its nose along yaw. k: how badly 0..1
  _flames(dt, x, y, z, yaw, k, vx = 0, vz = 0) {
    const s = Math.sin(yaw), c = Math.cos(yaw); this.acc += dt * (20 + 18 * k) * (LITE ? 0.5 : 1);
    while (this.acc > 1) {
      this.acc -= 1; const l = Math.random() < 0.72 ? 1.35 + rnd(0.5) : rnd(1.4), w = rnd(0.62), px = x + s * l + c * w, pz = z + c * l - s * w, h = l > 0.8 ? 0.72 : 1.0;
      this.put(0, px, y + h, pz, vx * 0.5 + rnd(0.2), 0.7 + Math.random() * 0.9, vz * 0.5 + rnd(0.2), 0.24 + 0.16 * k, 0.3 + (0.2 + Math.random() * 0.25) * k, 0.4 + Math.random() * 0.4, 0.75 + 0.3 * k, 1.2, 0.6);
      if (Math.random() < 0.26) this.put(1, px, y + h + 0.5, pz, vx * 0.4 + rnd(0.35) + 0.5, 2.4 + Math.random() * 1.2, vz * 0.4 + rnd(0.35), 0.22, 0.8 + k * 0.6, 1.8 + Math.random() * 1.0, 0.28, 1.0, 0.35);
    }
  }

  // ------------------------------------------------------------------ damage
  // took: metres a second lost in the blow
  hurt(took) {
    const C = this.car; if (C.dead) return;
    C.harm = Math.min(this.race()?.on ? 60 : 100, C.harm + Math.max(0, took - 5) ** 1.3 * 0.45 * Math.sqrt(1500 / (C.spec?.m || 1500)));
    if (C.harm >= 100) this.ignite();
  }
  ignite(T = 6.5) {
    const C = this.car; if (C.dead || this.burning.some((b) => b.hero === C.hero)) return;
    C.harm = 100; this.burning.push({ kind: 'car', hero: C.hero, t: 0, T, sound: this.chaos.sfx.fire?.() });
    if (this.player.driving) { this.hud.showToast('Машина горит! Выпрыгивай', 4); this.chaos.bark('car_fire', 4); }
  }

  _where(b) {
    if (b.kind === 'park') return b.box.pk ? { x: b.box.cx, z: b.box.cz, y: 0, yaw: Math.atan2(b.box.sin, b.box.cos), vx: 0, vz: 0 } : null;
    const C = this.car; if (C.hero === b.hero) return { x: C.position.x, y: C.position.y, z: C.position.z, yaw: C.yaw, vx: C.vx, vz: C.vz, mine: true };
    const h = this.theft.left.find((l) => l.old.hero === b.hero); return h ? { x: h.b.cx, z: h.b.cz, y: 0, yaw: Math.atan2(h.b.sin, h.b.cos), vx: 0, vz: 0, h } : null;
  }

  _burnt(b, w) {
    if (b.kind === 'park') { b.box.burnt = true; b.box.pk.dye?.(b.box.pi, dark); return; }
    const C = this.car, o = w.mine ? C : w.h.old, hero = b.hero;
    if (w.mine) for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28; C.dents.t = 0; C.dents.hit(Math.cos(a) * 0.9, Math.sin(a) * 2.2, -Math.cos(a + C.yaw), Math.sin(a + C.yaw), 14); }
    hero.body.children.forEach((m, i) => { if (!m.isMesh) return; if (i === 2) m.visible = false; else { m.userData.was ??= m.material; m.material = this.char; } });
    o.wheels.forEach((q, i) => { q.pivot.traverse((m) => { if (m.isMesh) { m.userData.was ??= m.material; m.material = this.char; } }); if (i === 1 || (i === 2 && Math.random() < 0.6)) this._fly(b, q, w); });
    hero.light(0, 0, 0, 0); o.dead = true; o.harm = 100; if (w.mine) { C.vx *= 0.4; C.vz *= 0.4; }
  }
  // a wheel leaves on its own
  _fly(b, q, w) {
    const r = b.hero.info.r, o = q.pivot.clone(); o.visible = true; o.rotation.set(0, 0, 0); o.scale.setScalar(1); q.pivot.visible = false;
    const s = Math.sin(w.yaw), c = Math.cos(w.yaw), { x, z } = q.basePos, h = new THREE.Group(); o.position.set(0, 0, 0); h.add(o);
    this.chaos.debris.body(h, new THREE.Vector3(0.11, r, r), v3.set(w.x + c * x + s * z, w.y + 0.6, w.z - s * x + c * z), q0.setFromAxisAngle(new THREE.Vector3(0, 1, 0), w.yaw), new THREE.Vector3((c * x) * 5 + rnd(3), 8 + Math.random() * 3, (-s * x) * 5 + rnd(3)), new THREE.Vector3(rnd(14), rnd(4), rnd(9)), 40);
  }

  // ------------------------------------------------------------------ the blast
  boom(x, y, z, { own = true, chain = 0 } = {}) {
    const n = LITE ? 0.5 : 1, D = this.chaos.debris, me = this.player.getFocusPosition(), far = Math.hypot(me.x - x, me.z - z); this.stats.booms++;
    this.put(1, x, y + 1.2, z, 0, 0, 0, 1.6, 3.8, 0.34, 2.4, 0, 0);
    for (let i = 0; i < 18 * n; i++) { const a = Math.random() * 6.28, r = Math.random(), v = 2 + r * 6; this.put(1, x + Math.cos(a) * 0.6, y + 0.8 + Math.random() * 0.6, z + Math.sin(a) * 0.6, Math.cos(a) * v, 2.5 + Math.random() * 6.5, Math.sin(a) * v, 0.6, 1.6 + Math.random() * 1.0, 1.1 + Math.random() * 0.8, 1.5, 1.2, 2.2); }
    for (let i = 0; i < 16 * n; i++) this.put(1, x + rnd(1.2), y + 1.5 + i * 0.16, z + rnd(1.2), rnd(1.1), 3.2 + Math.random() * 3.2, rnd(1.1), 0.8, 2.3 + Math.random() * 1.0, 2.4 + Math.random() * 1.6, 0.5, 0.7, 0.55);
    for (let i = 0; i < 22 * n; i++) { const a = i * 0.29; this.fx.puff('dust', x + Math.cos(a), y + 0.25, z + Math.sin(a), Math.cos(a) * 13, 0.4, Math.sin(a) * 13, 2.2, 0.9); }
    this.fx.sparks(x, y + 0.9, z, 0, 0, 60 * n, 9);
    D.spray('box', Math.round(70 * n), { x, y: y + 0.9, z }, { x: 0, z: 0 }, 11, 9, (i) => [0.05 + (i % 5) * 0.05, 0.012, 0.06 + (i % 4) * 0.06, [0x0c0b0a, 0x2a2623, 0x15120f, 0x6b6660, 0x3a1d10][i % 5]]);
    this.spot(x, y + 0.05, z, 13, this.night() ? 26 : 8, 1.1, 0, 0); this.spot(x, y + 0.045, z, 11, 0, 90, 1, 1);
    this.chaos.sfx.boom?.(x, z); this.player.addShake(clamp(1.5 - far / 40, 0, 1.2)); if (far < 45) { this.chaos.slowCd = 0; this.chaos.slow(0.75, 0.32); }
    // everything that stands or walks near it
    for (const p of [...(this.crowd.peds || [])]) {
      if (p.rag || Math.abs(p.y - y) > 3) continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 0.1; if (d > R) { if (d < 34) this._flee(p, dx / d, dz / d, 5 + Math.random() * 5); continue; }
      const v = 5 + 11 * (1 - d / R); this.chaos.knock(p, dx / d * v, dz / d * v, v, { name: d < 4 ? 'Отлетел красиво' : 'Прилёг от взрыва', pts: 60, crime: own ? 0.35 : 0 });
    }
    const kick = (b, k) => { const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) || 0.1; if (d > R || d < 0.4) return; const j = b.m * k * (1 - d / R) ** 1.2; b.struck(dx / d * j, dz / d * j, b.x - dx / d * b.hw + rnd(0.8), b.z - dz / d * b.hw + rnd(0.8), 6, true); };
    for (const b of this.life.bodies(x, z, R, y)) kick(b, 9);
    const near = this.loose.around(x, z, R, []); for (const b of near) kick(b, 7.5);
    const C = this.car; if (!C.dead && C.hero) { const dx = C.position.x - x, dz = C.position.z - z, d = Math.hypot(dx, dz); if (d < R && d > 0.5) { const v = 6 * (1 - d / R); C.vx += dx / d * v; C.vz += dz / d * v; this.hurt(6 + 17 * (1 - d / R)); } }
    for (let a = 0; a < 6.28; a += 0.52) for (const r of [2.2, 4.4]) { const o = this.chaos.breaks.near(x + Math.cos(a) * r, z + Math.sin(a) * r, 1.3); if (o && !o.kind.car) this.chaos.smash(o, Math.cos(a) * 11, Math.sin(a) * 11, true); }
    // the next ones catch it
    if (chain < 5) for (const o of near) { const b = o.box, d = Math.hypot(b.cx - x, b.cz - z); if (d > 5.2 || b.burnt || b.husk || !b.pk.car.fleet || this.burning.some((q) => q.box === b) || this.burning.length > 4 || Math.random() > 0.62) continue; this.burning.push({ kind: 'park', box: b, t: 0, T: 1.4 + Math.random() * 3, chain: chain + 1, own }); }
    this.onBlast?.(x, y, z, far, own);
    if (own) { this.chaos.score('Бабах', 250, { x, y: y + 2, z }); this.chaos.emit('crime', 1.6, { x, y: y + 1, z }, 'blast'); }
  }

  // those who saw it leave, and quickly
  _flee(p, ux, uz, sec) { if (p.bench || p.mode === 'down' || p.gear || !p.e) return; p.mode = 'walk'; p.pauseT = 0; p.follow = null; p.idleT = 0; const e = p.e; p.fwd = (e.b.x - e.a.x) * ux + (e.b.z - e.a.z) * uz > 0; if (!(p.panic > 0)) p.calm = p.speed; p.panic = sec; p.speed = 3.1 + Math.random() * 0.7; p.pose = 'run'; (this.scared ??= new Set()).add(p); }

  // ------------------------------------------------------------------ once a frame
  update(dt) {
    const C = this.car, P = this.player;
    if (this.scared?.size) for (const p of this.scared) if ((p.panic -= dt) <= 0) { p.speed = p.calm || 1.3; if (p.pose === 'run') p.pose = null; if (!p.fight && !p.role) p.over = null; this.scared.delete(p); }
    // steam and smoke of the one he drives: the engine first
    if (!C.dead && C.harm > 55 && C.harm < 100 && P.driving) {
      const s = Math.sin(C.yaw), c = Math.cos(C.yaw), k = (C.harm - 55) / 45; this.puffT = (this.puffT || 0) + dt * (4 + 8 * k);
      while (this.puffT > 1) { this.puffT -= 1; const l = C.size.END - 0.75, x = C.position.x + s * l + rnd(0.3), z = C.position.z + c * l - rnd(0.3); if (C.harm < 78) this.fx.puff('steam', x, C.position.y + 0.95, z, C.vx * 0.55, 0.9, C.vz * 0.55, 0.9, 0.4 + k); else this.put(1, x, C.position.y + 1.0, z, C.vx * 0.5 + rnd(0.2), 1.4, C.vz * 0.5 + rnd(0.2), 0.14, 0.5 + k * 0.35, 1.0 + k * 0.6, 0, 0.8, 0.5); }
    }
    for (let i = this.burning.length - 1; i >= 0; i--) {
      const b = this.burning[i], w = this._where(b); if (!b.wet) b.t += dt;
      if (!w || (b.kind === 'car' && !b.done && w.mine && C.harm < 100)) { b.sound?.stop(); this.burning.splice(i, 1); continue; }     // mended, or gone with its driver
      if (b.wet >= 1) { if (b.kind === 'car' && !b.done && w.mine) C.harm = 92; if (b.glow) b.glow.t = 0; b.sound?.stop(); this.burning.splice(i, 1); continue; }     // put out (rescue.js)
      const last = b.long ? 70 : 26, k = (b.done ? clamp(1 - (b.t - b.T) / last, 0, 1) * 0.8 : clamp(0.3 + b.t / Math.max(1, b.T), 0, 1)) * (1 - (b.wet || 0) * 0.9), me = P.getFocusPosition(), d = Math.hypot(w.x - me.x, w.z - me.z);
      if (d < 220) this._flames(dt, w.x, w.y, w.z, w.yaw, k, w.vx, w.vz);
      b.sound?.at(w.x, w.z, k); b.glow ??= this.spot(w.x, w.y + 0.05, w.z, 7, 0, 999); Object.assign(b.glow, { x: w.x, y: w.y + 0.05, z: w.z, glow: (3 + Math.sin(b.t * 23) * 0.7 + Math.sin(b.t * 37) * 0.5) * k * (this.night() ? 1.5 : 0.45), t: 1, T: 1, keep: 1, scorch: 0 });
      if (!b.done && b.t > b.T) {
        b.done = true; const inside = w.mine && P.driving; this._burnt(b, w);
        if (inside) { P.exitCar(); this.onInside?.(w); }
        this.boom(w.x, w.y, w.z, { own: b.own !== false, chain: b.chain || 0 });
      }
      if (b.done && b.t > b.T + last) { b.glow.t = 0; b.sound?.stop(); this.burning.splice(i, 1); }
      // too near to somebody else's fire
      if (!P.driving && d < 2.3 && !P.fallen) this.onScorch?.(dt * 14);
    }
    if (!this.live) return;
    let on = 0; const A = this.A.array, F = this.F.array;
    const u = this.sky; if (u) this.sun.value.setRGB(1, 1, 1).multiplyScalar(u());
    for (const p of this.p) {
      if (p.t <= 0) continue; if ((p.t -= dt) <= 0) continue;
      const g = Math.exp(-p.drag * dt); p.vx *= g; p.vy = p.vy * g + p.up * dt; p.vz *= g; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const f = 1 - p.t / p.T, i = on * 4; A[i] = p.x; A[i + 1] = p.y; A[i + 2] = p.z; A[i + 3] = p.a + (p.b - p.a) * (1 - (1 - f) * (1 - f)); F[i] = f; F[i + 1] = p.heat; F[i + 2] = p.kind; F[i + 3] = p.s; on++;
    }
    this.mesh.geometry.instanceCount = on; this.mesh.visible = on > 0; this.A.needsUpdate = this.F.needsUpdate = true;
    let lit = 0;
    this.spots.forEach((s, i) => {
      if (s.t <= 0) { this.ground.setMatrixAt(i, HIDE); return; }
      if (!s.keep || s.T > 2) s.t -= dt; lit++; const f = clamp(s.t / s.T, 0, 1); this.ground.setMatrixAt(i, m4.makeScale(s.size, 1, s.size).setPosition(s.x, s.y, s.z)); this.G.setXY(i, s.scorch * Math.min(1, f * 5), s.glow * (s.keep ? 1 : f * f));
    });
    this.ground.visible = lit > 0; this.ground.instanceMatrix.needsUpdate = this.G.needsUpdate = true;
    if (!on && !lit && !this.burning.length) this.live = 0;
  }
}
