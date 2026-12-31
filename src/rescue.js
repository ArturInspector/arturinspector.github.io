import * as THREE from 'three';
import { bend } from './limbs.js';
import { lerpAngle } from './config.js';

// 103 and 101. An ambulance comes for whoever stays on the ground, a medic gets out, brings him round and drives off; a fire engine
// comes to a burning car and puts it out with the monitor on its roof. Models: web-assets/CREDITS.md.
const LITE = new URLSearchParams(location.search).get('lite') === '1', DIR = '/web-assets/rescue/', DROPS = LITE ? 110 : 260;
const KIT = {
  ambulance: { len: 5.64, wid: 1.88, hgt: 2.55, kg: 2900, r: 0.398, hubs: [[0.714, 0.403, 1.866], [-0.714, 0.403, 1.866], [0.714, 0.403, -1.226], [-0.714, 0.403, -1.226]], bars: [[0.355, 2.475, 0.487, 0.36, 0.19, 0.44], [-0.355, 2.475, 0.487, 0.36, 0.19, 0.44]], head: [[0.70, 0.79, 2.63], [-0.70, 0.79, 2.63]] },
  firetruck: { len: 7.2, wid: 2.5, hgt: 2.98, kg: 11000, r: 0.565, hubs: [[0.89, 0.561, 2.475], [-0.905, 0.561, 2.475], [0.89, 0.561, -0.765], [-0.905, 0.561, -0.765], [0.89, 0.561, -1.988], [-0.905, 0.561, -1.988]], bars: [[0.62, 2.57, 1.47, 0.15, 0.17, 0.15], [-0.62, 2.57, 1.47, 0.15, 0.17, 0.15]], head: [[0.86, 1.02, 3.12], [-0.86, 1.02, 3.12]], jet: [0, 2.79, 2.55] },
};
const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), p0 = new THREE.Vector3(), s0 = new THREE.Vector3(), d0 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), rnd = (a) => (Math.random() - 0.5) * 2 * a;

export class Rescue {
  constructor(o) {
    Object.assign(this, o);                              // scene loader roads life nav crowd chaos blast fx physics player taxi dialogue audio police night()
    this.kit = {}; this.units = []; this.tick = 0; this.cool = { ambulance: 12, firetruck: 0 }; this.stats = { saved: 0, fires: 0 }; this.t = 0;
  }

  // before the first call, in a quiet moment: the pictures and the shaders are ready when it comes
  async load() {
    if (this.loading) return this.loading;
    return (this.loading = (async () => {
      const tl = new THREE.TextureLoader(), tex = async (n, srgb) => { const x = await tl.loadAsync(DIR + n + '.webp'); x.flipY = false; if (srgb) x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; x.wrapS = x.wrapT = THREE.RepeatWrapping; return x; };
      const mat = async (n, bump) => { const [a, b, c] = await Promise.all([tex(n, true), tex(n + '_orm'), tex(n + '_n')]); return new THREE.MeshStandardMaterial({ map: a, roughnessMap: b, metalnessMap: b, normalMap: c, roughness: 1, metalness: 1, normalScale: new THREE.Vector2(bump, bump) }); };
      const [am, ft, A, F, W] = await Promise.all([this.loader.loadAsync(DIR + 'ambulance.glb'), this.loader.loadAsync(DIR + 'firetruck.glb'), mat('ambulance', 0.5), mat('firetruck', 1), mat('firetruck_wheel', 1)]);
      const of = (g) => { const r = {}; g.scene.traverse((o) => { if (o.isMesh) r[o.name.startsWith('wheel') ? 'wheel' : 'body'] = o.geometry; }); return r; };
      this.kit.ambulance = { ...of(am), mat: A, wm: A }; this.kit.firetruck = { ...of(ft), mat: F, wm: W };
      // water: soft streaks turned to the eye and stretched along the way they fly; x = width, y = length, z = how dense
      const wet = new THREE.MeshLambertMaterial({ color: 0xdfe9ef, transparent: true, depthWrite: false });
      wet.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; varying float vD; varying float vS;').replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));')
          .replace('#include <project_vertex>', `mat4 mi = modelViewMatrix * instanceMatrix; vec4 mvPosition = mi * vec4(0.0, 0.0, 0.0, 1.0); vec2 ax = mi[1].xy; float wd = length(instanceMatrix[0].xyz), ln = length(ax); vec2 dr = ln > 1e-4 ? ax / ln : vec2(0.0, 1.0);
            mvPosition.xy += dr * position.y * max(ln, wd) + vec2(dr.y, -dr.x) * position.x * wd; vQ = position.xy; vD = length(instanceMatrix[2].xyz); vS = float(gl_InstanceID % 17); gl_Position = projectionMatrix * mvPosition;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; varying float vD; varying float vS;')
          .replace('#include <opaque_fragment>', 'float rr = clamp(1.0 - dot(vQ, vQ), 0.0, 1.0); diffuseColor.a = vD * rr * rr * (0.62 + 0.38 * sin(vQ.x * 11.0 + vS * 2.3) * cos(vQ.y * 5.0 + vS));\n#include <opaque_fragment>'); };
      wet.customProgramCacheKey = () => 'firehose2';
      this.water = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), wet, DROPS); this.water.name = 'FireHose'; this.water.frustumCulled = false; this.water.visible = false; this.water.renderOrder = 7; this.scene.add(this.water);
      const g = new THREE.Group(); for (const k in KIT) g.add(this._make(k).g); g.add(this.water.clone()); await this.prime?.(g);
    })());
  }

  _make(kind) {
    const K = KIT[kind], M = this.kit[kind], g = new THREE.Group(), wheels = [], bulbs = [], heads = []; g.name = kind;
    const add = (geo, m, shadow = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false; g.add(o); return o; };
    add(M.body, M.mat); for (const [x, y, z] of K.hubs) { const w = add(M.wheel, M.wm), n = new THREE.Group(); g.remove(w); if (x < 0) w.rotation.y = Math.PI; n.add(w); n.position.set(x, y, z); g.add(n); wheels.push(n); }
    for (const [x, y, z, w, h, d] of K.bars) { const o = add(kind === 'ambulance' ? new THREE.BoxGeometry(w, h, d) : new THREE.CylinderGeometry(w / 2, w / 2, h, 14), new THREE.MeshStandardMaterial({ color: 0x1238e8, emissive: 0x0828ff, emissiveIntensity: 0, roughness: 0.15 }), false); o.position.set(x, y, z); bulbs.push(o.material); }
    const hm = new THREE.MeshBasicMaterial({ color: 0xfff2d0 }); for (const [x, y, z] of K.head) { const o = add(new THREE.CircleGeometry(0.075, 16), hm, false); o.position.set(x, y, z); heads.push(o); }
    const under = new THREE.Mesh(new THREE.PlaneGeometry(K.wid * 1.35, K.len * 1.14).rotateX(-Math.PI / 2), (this.dark ??= new THREE.MeshBasicMaterial({ map: shade(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))); under.position.y = 0.03; under.renderOrder = 5; g.add(under);
    return { g, kind, K, wheels, bulbs, heads };
  }

  _call(kind, target, x, z) {
    const stop = this.nav.closestDriveNode(x, z), K = KIT[kind];
    if (Math.hypot(stop.x - x, stop.z - z) > 55) return null; const me = this.player.getFocusPosition(); let far = null, path = null, bl = 330;
    for (let i = 0; i < 5; i++) {      // the nearest way there by the streets; a place no street leads from does not do
      const f = this.roads.spot(x, z, Math.random() * 6.28, LITE ? 95 : 120); if (!f || Math.hypot(f.x - me.x, f.z - me.z) < 45) continue; const P = this._path(f.x, f.z, stop.x, stop.z), l = this._long(P); if (l < bl) { bl = l; far = f; path = P; }
    } if (!far) return null;
    const u = this._make(kind), c = this.roads.adopt({ g: u.g, len: K.len, wid: K.wid, hgt: K.hgt, kg: K.kg }, far.x, far.z, far.yaw);
    Object.assign(u, { c, target, phase: 'go', t: 0, x, z, siren: this.chaos.sfx.siren() }); c.path = path; this.units.push(u); return u;
  }

  // the traffic makes way for a siren; true if one of them is still where the unit is
  _way(c) {
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw); let on = false;
    for (const q of this.life.cars) {
      if (q.lane < 0 || !q.node.visible) continue; const dx = q.node.position.x - c.x, dz = q.node.position.z - c.z, f = dx * s + dz * k, r = dz * s - dx * k; if (f < -9 || f > 30 || Math.abs(r) > 4) continue;
      if (Math.abs(f) < (c.len + q.len) / 2 && Math.abs(r) < (c.wid + q.width) / 2 - 0.15) on = true; if (Math.cos(q.yaw - c.yaw) < 0.6 || q.bez) continue; q.yieldT = 0.9; q.yieldTo = r > -0.2 ? -1.15 : 1.15; if (f > 0 && f < 16) q.v = Math.max(q.v, Math.min(c.v, 3) * (q.why === 'car' || q.why === 'light' ? 0 : 1));
    }
    return on;
  }
  // between the lanes, not down the middle of one
  _path(a, b, c, d) { const P = this.roads.route(a, b, c, d); return P.map((p, i) => { const q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)], x = q[0] - o[0], z = q[1] - o[1], l = Math.hypot(x, z) || 1; return i === P.length - 1 ? p : [p[0] + z / l * 1.2, p[1] - x / l * 1.2]; }); }

  // metres along it, a lot if some piece of it is not a street
  _long(P) { let l = 0; for (let i = 1; i < P.length; i++) { const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); l += d > 60 ? 999 : d; } return l; }

  _drop(u) { u.siren?.stop(); u.hose?.stop(); if (u.medic?.role === u) this._home(u); if (u.target?.care === u) { u.target.care = null; if (u.target.rag) u.target.lieT = Math.min(u.target.lieT, 3); } this.roads.remove(u.c); this.units.splice(this.units.indexOf(u), 1); if (this.wet === u) { this.wet = null; this.water.visible = false; } }
  _home(u) { const p = u.medic; u.medic = null; p.role = null; p.over = null; p.stride = false; this.taxi._free(p); }

  // who needs whom
  _look() {
    const has = (k) => this.units.some((u) => u.kind === k), me = this.player.getFocusPosition(), near = (x, z, R) => Math.hypot(x - me.x, z - me.z) < R; if (this.physics.indoors) return;
    if (!has('ambulance') && this.cool.ambulance <= 0) {
      const p = this.chaos.down.find((q) => q.rag && !q.rag.from && !q.care && q.rag.t > 2.2 && near(q.x, q.z, 85) && (q.dead || (q.wait103 ??= Math.random() < 0.5)));
      if (p) { const u = this._call('ambulance', p, p.x, p.z); this.cool.ambulance = u ? 25 : 4; if (u) { p.care = u; p.lieT = 90; p.soulT = 0; this.dialogue.bark('amb_call', false); } }
    }
    if (!has('firetruck') && this.cool.firetruck <= 0) {
      const b = this.blast.burning.find((q) => !q.wet && !q.care && this.blast._where(q)), w = b && this.blast._where(b);
      if (w && near(w.x, w.z, 130)) { const u = this._call('firetruck', b, w.x, w.z); this.cool.firetruck = u ? 12 : 3; if (u) { b.care = u; b.long = 1; this.dialogue.bark('fire_call', false); } }
    }
  }

  update(dt) {
    this.t += dt; for (const k in this.cool) this.cool[k] -= dt;
    if (!this.kit.firetruck) { if ((this.chaos.down.length || this.blast.burning.length) && !this.loading) this.load().catch((e) => console.warn('rescue', e)); return; }
    if ((this.tick -= dt) <= 0) { this.tick = 0.5; if (!this.off?.()) this._look(); }
    for (const u of [...this.units]) this._unit(u, dt);
  }

  _unit(u, dt) {
    const c = u.c, me = this.player.getFocusPosition(), d = Math.hypot(u.x - c.x, u.z - c.z), seen = Math.hypot(c.x - me.x, c.z - me.z); u.t += dt;
    const night = this.night(), on = u.phase !== 'leave', f = (this.t * 2.6) % 1; u.bulbs.forEach((m, i) => { const a = (f + i * 0.5) % 1; m.emissiveIntensity = on && (a < 0.12 || (a > 0.2 && a < 0.32)) ? 4.2 : 0.05; });
    for (const h of u.heads) h.visible = night; u.siren?.at(c.x, c.z); for (const w of u.wheels) w.rotation.x += c.v * dt / u.K.r; c.g.rotation.z *= 0.35;
    if (seen > 330) { this._drop(u); return; }
    if (u.phase === 'go') {
      const w = u.kind === 'firetruck' ? this.blast._where(u.target) : u.target.rag ? u.target : null; if (!w) { this._leave(u); return; } u.x = w.x; u.z = w.z;
      const near = u.kind === 'firetruck' ? 13 : 9, over = this._way(c); if (over && c.v < 6 && !c.end && !u.halt) { this.roads.drive(c, dt, 5); return; } if (u.halt || d < near + c.v * 0.5 || c.end) { u.halt = true; c.v *= Math.exp(-3.2 * dt); if (c.path.length) c.path = []; this.roads.drive(c, dt, 0); if (c.v < 0.4) { u.phase = 'work'; u.t = 0; if (u.kind === 'ambulance') { u.siren?.stop(); u.siren = null; this._out(u); } else u.hose = this.chaos.sfx.hose?.(); } return; }
      this.roads.drive(c, dt, Math.min(u.kind === 'firetruck' ? 17 : 20, 4 + d * 0.45)); if (u.t > 45) this._leave(u); return;
    }
    if (u.phase === 'work') { c.v = 0; if (u.kind === 'ambulance') this._heal(u, dt); else this._pour(u, dt); return; }
    // away, quietly
    if (!c.path.length || c.end) { const n = this.roads.spot(c.x, c.z, c.yaw, 170); const P = n && this.roads.route(c.x, c.z, n.x, n.z); if (P && this._long(P) < 900) { c.path = P; c.i = 0; c.end = false; } } this.roads.drive(c, dt, 11);
    if (seen > 140 || (u.t > 14 && seen > 60 && !this.crowd._inView(c.x, c.z, { x: me.x, z: me.z }))) this._drop(u);
  }
  _leave(u) { u.phase = 'leave'; u.t = 0; u.siren?.stop(); u.siren = null; u.hose?.stop(); u.hose = null; u.c.path = []; u.c.i = 0; u.c.end = false; if (this.wet === u) { this.wet = null; this.water.visible = false; } if (u.target?.care === u) { u.target.care = null; if (u.target.rag && !u.target.rag.from) u.target.lieT = Math.min(u.target.lieT, 2); } if (u.medic) this._home(u); }

  // ------------------------------------------------------------------ the medic
  _door(u) { const c = u.c, s = Math.sin(c.yaw), k = Math.cos(c.yaw), side = (u.x - c.x) * k - (u.z - c.z) * s > 0 ? 1 : -1, w = u.K.wid / 2 + 0.45; return { x: c.x + k * w * side + s * 0.9, z: c.z - s * w * side + k * 0.9 }; }
  _out(u) {
    const o = this._door(u), p = this.taxi._body(o.x, o.z, u.c.yaw); if (!p) { this._leave(u); return; } u.medic = p; const uni = this.crowd.realModels.find((m) => m.def.name === 'Delivery_Male_01') || this.crowd.realModels.find((m) => m.def.sex !== 'f'); if (uni) this.crowd._setModel(p, uni); this.audio.play3d('car_door_open', o.x, o.z, -3);
    Object.assign(p, { mode: 'own', role: u, pose: null, fixed: true, kalpak: false, panic: 0 }); p.top.setHex(0x1c4f9e); p.bot.setHex(0x1b3f7c); p.hat.w = 9; u.step = 'run'; u.k = 0;
  }
  _walk(p, x, z, stop, v, dt) {
    let dx = x - p.x, dz = z - p.z; const d = Math.hypot(dx, dz); if (d < stop) { p.stride = false; p.pose = null; p.way = null; return true; }
    // round whatever stands in the way: a step aside when he gets no nearer, straight through if nothing helps
    const W = (p.way ??= { t: 0, best: 1e9, side: 1, turn: 0, no: 0 }); if (Math.hypot(W.x - x, W.z - z) > 1.5 || W.x === undefined) Object.assign(W, { x, z, t: 0, best: 1e9, turn: 0, no: 0 }); W.t += dt; W.turn -= dt;
    if (d < W.best - 0.25) { W.best = d; W.t = 0; } else if (W.t > 0.45 && W.turn < -0.35) { W.side = -W.side; W.no++; W.turn = 0.5 + W.no * 0.35; W.t = 0; } if (W.turn < 0 && W.t > 0.4) W.best = Math.max(W.best, d);
    const a = Math.atan2(dx, dz) + (W.turn > 0 ? W.side * 1.35 : 0), hx = Math.sin(a), hz = Math.cos(a), ghost = W.no > 5; dx = hx * d; dz = hz * d;
    const w = ghost ? { x: p.x + hx * v * dt, z: p.z + hz * v * dt } : this.physics.resolveCircle(p.x + hx * v * dt, p.z + hz * v * dt, 0.28, p.y); p.x = w.x; p.z = w.z; p.y += (this.physics.surface(p.x, p.z, p.y + 0.2) - p.y) * Math.min(1, dt * 14);
    p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 9)); p.stride = true; p.pose = v > 2.4 ? 'run' : null; p.phase = (p.phase + dt * v / (v > 2.4 ? 2.4 : 1.45)) % 1; return false;
  }
  _heal(u, dt) {
    const p = u.medic, q = u.target; if (!p || p.role !== u || p.rag) { u.medic = null; this._leave(u); return; } u.k += dt;
    if (u.step === 'run') {
      if (!q.rag || q.rag.from || u.t > 22) { u.step = 'back'; return; } const R = q.rag.p, x = (R[0] + R[3]) / 2, z = (R[2] + R[5]) / 2; let sx = R[2] - R[5], sz = R[3] - R[0]; const l = Math.hypot(sx, sz) || 1; sx /= l; sz /= l; if ((p.x - x) * sx + (p.z - z) * sz < 0) { sx = -sx; sz = -sz; }
      if (this._walk(p, x + sx * 0.52, z + sz * 0.52, 0.22, 3.5, dt)) { u.step = 'press'; u.k = 0; p.yaw = Math.atan2(x - p.x, z - p.z); p.over = (s, o) => bend(s, o, (L) => L.kneel(u.k / 0.45, Math.sin(u.k * 11))); }
      return;
    }
    if (u.step === 'press') { p.phase = (p.phase + dt * 0.3) % 1; if (u.k > 5.2) { this.stats.saved++; p.over = null; u.step = 'back'; u.k = 0; if (q.rag && !q.rag.from) { q.dead = false; q.lieT = 0; q.care = null; this.dialogue.bark('amb_saved', true); this.chaos.score('Откачали', 50, { x: q.x, y: 1, z: q.z }); } } return; }
    const o = this._door(u); if (this._walk(p, o.x, o.z, 0.75, 2.2, dt) || u.k > 14) { this.audio.play3d('car_door_close', o.x, o.z, -4); this._leave(u); }
  }

  // ------------------------------------------------------------------ the water
  _pour(u, dt) {
    const c = u.c, b = u.target, w = this.blast._where(b), live = w && this.blast.burning.includes(b); if (!live) { u.off = (u.off || 0) + dt; if (this.wet === u) { this.wet = null; this.water.visible = false; u.hose?.stop(); u.hose = null; } if (u.off > 2.5) { if (!u.done) { u.done = true; this.stats.fires++; this.dialogue.bark('fire_done', true); this.chaos.score('Потушили', 50, { x: u.x, y: 1.5, z: u.z }); } this._leave(u); } return; }
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw), [jx, jy, jz] = u.K.jet, x = c.x + k * jx + s * jz, y = c.y + jy, z = c.z - s * jx + k * jz, dx = w.x - x, dz = w.z - z, D = Math.hypot(dx, dz), T = Math.max(0.35, D / 16), y1 = w.y + 0.75, vy = (y1 - y + 4.9 * T * T) / T; if (D > 32) { this._leave(u); return; }
    this.wet = u; this.water.visible = true; u.hose?.at((x + w.x) / 2, (z + w.z) / 2); const open = Math.min(1, u.t / 0.5), W = this.water;
    for (let i = 0; i < DROPS; i++) {
      const e = (i * 0.6180339) % 1, a = ((this.t / T) * 1.0 + e) % 1, tt = a * T, j = a * a, r1 = Math.sin(i * 12.9 + Math.floor(this.t / T + e) * 3.7), r2 = Math.sin(i * 7.3 + Math.floor(this.t / T + e) * 5.1), g = a > open ? 0 : (0.055 + 0.34 * a * j) * (0.7 + 0.3 * Math.abs(r1));
      p0.set(x + dx * a + r1 * 0.8 * j, y + vy * tt - 4.9 * tt * tt + r2 * r1 * 0.9 * j, z + dz * a + r2 * 0.8 * j); d0.set(dx / T, vy - 9.8 * tt, dz / T).normalize(); q0.setFromUnitVectors(UP, d0); W.setMatrixAt(i, m4.compose(p0, q0, s0.set(g, g ? g + 0.55 - 0.25 * a : 0, g ? 0.8 - 0.56 * a : 0)));
    }
    W.instanceMatrix.needsUpdate = true; if (u.t < T + 0.3) return;
    b.wet = Math.min(1, (b.wet || 0) + dt / 5.5); this.mist = (this.mist || 0) + dt * (LITE ? 12 : 26); while (this.mist > 1) { this.mist -= 1; this.fx.puff('steam', w.x + rnd(1.3), w.y + 0.6 + Math.random() * 0.8, w.z + rnd(1.3), rnd(0.8), 1.2 + Math.random(), rnd(0.8), 2.6, 1.1); }
  }
}

function shade() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const g = cv.getContext('2d'), d = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const a = Math.max(0, Math.abs(x - 31.5) - 17) / 14, b = Math.max(0, Math.abs(y - 63.5) - 46) / 17, k = Math.max(0, 1 - Math.hypot(a, b)); d.data[(y * 64 + x) * 4 + 3] = 220 * k * k * (3 - 2 * k); }
  g.putImageData(d, 0, 0); return new THREE.CanvasTexture(cv);
}
