import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KIT, KIT_W } from './panelKit.js';

// The entrance of a panel house one can walk into (model and light: scripts/blender/flats/podezd.py). Houses are solid for the
// physics; round the entrance the player stands at, this answers instead: floors, stairs, walls, railings, the camera.
// One set of rooms is there and moves to whichever entrance is near.
// The street door is a steel leaf on a spring: a hand pulls it from outside, a shoulder pushes it from inside, run and it flies open and
// clangs, let go and it slams. The doors of the flats are locked: they rattle in their frames when somebody bumps into them.
// Coordinates of an entrance: u along the wall 0..3.2, d out of the wall (inside is negative), h over the floor of the lowest flats.
const X0 = 0.15, X1 = 3.05, P = 0.9, H = 2.8, HALL = -0.45, RISE = H / 18, TREAD = 0.27, MID = -1.35, BACK = -6.3, XA = 1.47, XB = 1.73, SLAB = 0.16;
const DOOR = [1.025, 2.175, 1.65], STEPS = -2.14, FLOOR_Z = -4.05;      // street door; first step in the hall; edge of the landings
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const up1 = (s) => (s ? 7 : 12);       // steps of the first flight of a storey: the landing of the hall goes over the street door
const ramp = (t) => RISE * (t + 0.5);
const hallAt = (d) => HALL + clamp(ramp((STEPS - d) / TREAD), 0, -HALL);
const flightA = (s, d) => s * H + clamp(ramp((d - MID) / TREAD + up1(s) - 1), 0, up1(s) * RISE);                  // left: floor, stairs to the street, half landing
const flightB = (s, d) => s * H + up1(s) * RISE + clamp(ramp((MID - d) / TREAD), 0, (18 - up1(s)) * RISE);        // right: half landing, stairs back, next floor
const REACH = 1.75, NEAR = 30, LOAD = 45;
const LEAF = { u: 1.08, d: -0.195, len: 1.05, half: 0.03, max: 1.68 };         // hinge, length, half the thickness, how far it opens (rad)
const FLATS = [[X0, -5.45, 1, 0], [0.80, BACK, 0, 1], [2.40, BACK, 0, 1], [X1, -5.45, -1, 0]];      // middle of a door, its normal

export class Podezd {
  constructor({ builder, physics, player, camera, sfx }) {
    Object.assign(this, { builder, physics, player, camera, sfx });
    this.a = null; this.inside = false; this.open = 0; this.th = 0; this.om = 0; this.hand = false; this.knock = null; this.shake = 0; this.quiet = 0; this.hush = 0; this.gone = 0; this.dt = 1 / 60; this.tick = 0; this.list = []; this.key = '';
    const ph = physics, solve = ph.resolveCircle.bind(ph), ground = ph.groundHeight.bind(ph), clear = ph.cameraClearDist.bind(ph);
    ph.resolveCircle = (x, z, r, y) => (this.a && y !== undefined && r < 0.4 ? this._solve(x, z, r, y, solve) : solve(x, z, r, y));
    ph.groundHeight = (x, z, y) => { const g = this.a && y !== undefined ? this._ground(x, z, y) : null; return g === null ? ground(x, z, y) : g; };
    ph.cameraClearDist = (...q) => (this.a && this.inside ? this._clear(...q) : clear(...q));
  }

  // ---- places
  _find(p) {
    const set = this.builder.sovietHouses, out = [];
    if (!set?.kit) return out;
    for (const [i, tier] of set.want) {
      const m = tier === 0 && set.cache.get(i * 2);
      if (!m?.kit || set.houses[i].series !== 'p464') continue;      // the stairs were built to the floors of this series
      const f = m.an.fac[0], e = f.W.elements, h = set.houses[i];
      for (const c of m.an.ents) {
        const X = (c + 0.5) * f.w, x = e[12] + e[0] * X, z = e[14] + e[2] * X, l = Math.hypot(x - p.x, z - p.z);
        if (l < LOAD) out.push({ key: `${i}/${c}`, l, x, z, ax: e[0], az: e[2], nx: e[8], nz: e[10], y: e[13], k: f.w / KIT_W, left: c * f.w, W: f.W, levels: h.levels, walls: h.canopy < 2 });
      }
    }
    return out.sort((a, b) => a.l - b.l);
  }
  _uv(x, z) { const a = this.a, px = x - a.x, pz = z - a.z; return [(px * a.ax + pz * a.az) / a.k + 1.6, px * a.nx + pz * a.nz]; }
  _xz(u, d) { const a = this.a, X = (u - 1.6) * a.k; return [a.x + a.ax * X + a.nx * d, a.z + a.az * X + a.nz * d]; }

  // ---- floors: every surface at a point
  _levels(u, d) {
    const L = this.a.levels, o = [], mid = u > XA && u < XB;
    if (u >= XA || d > -1.15) o.push(hallAt(d));
    for (let s = 0; s < L - 1; s++) {
      if (!mid) o.push(u < 1.6 ? flightA(s, d) : flightB(s, d));
      else if (d > MID) o.push(s * H + up1(s) * RISE);
      else if (d < FLOOR_Z) o.push(s * H);
    }
    if (d < FLOOR_Z) o.push((L - 1) * H);
    return o;
  }
  _ground(x, z, y) {
    const [u, d] = this._uv(x, z), a = this.a, base = a.y + P, h = y - base;
    if (d > 2.6 || d < BACK || u < -0.5 || u > 3.7) return null;
    if (d >= 0) {      // the slab in front of the door and its steps
      if (Math.abs(u - 1.6) < 1.35 && d < 1.7) return base + HALL;
      return Math.abs(u - 1.6) < 0.9 && d < 2.6 ? base + HALL * (1 + (d - 1.7) / 0.9) : null;
    }
    if (!this.inside && d < -0.3) return null;
    if (u < X0 || u > X1) return null;
    let g = null, low = Infinity;
    for (const s of this._levels(u, d)) { if (s <= h + 0.45 && (g === null || s > g)) g = s; low = Math.min(low, s); }
    return base + (g ?? low);
  }

  // ---- walls
  _solve(x, z, r, y, solve) {
    let [u, d] = this._uv(x, z); const h = y - this.a.y - P, R = r / this.a.k;
    if (d < BACK - 0.5 || d > 1.6 || u < -0.6 || u > 3.8) return solve(x, z, r, y);
    let hit = false, nu = 0, nd = 0;
    const mine = Math.hypot(x - this.player.root.position.x, z - this.player.root.position.z), me = mine < 0.6; this.gone = mine;
    const box = (a, b, c, e) => {
      const px = clamp(u, a, b), pd = clamp(d, c, e); let du = u - px, dd = d - pd; const l = Math.hypot(du, dd);
      if (l >= R) return;
      hit = true;
      if (l > 1e-5) { nu = du / l; nd = dd / l; u = px + nu * R; d = pd + nd * R; return; }
      const q = [u - a, b - u, d - c, e - d], m = q.indexOf(Math.min(...q));      // from the middle of a wall: the short way
      nu = m === 0 ? -1 : m === 1 ? 1 : 0; nd = m === 2 ? -1 : m === 3 ? 1 : 0;
      if (m < 2) u = m ? b + R : a - R; else d = m === 3 ? e + R : c - R;
    };
    const door = d < r + 0.02 && Math.abs(u - 1.6) < 1.15 && h > -1.2 && h < 0.3;
    if (d >= 0 && !door || d < 0 && !this.inside && !(door && d > -0.3)) {
      const c = solve(x, z, r, y);
      if (d < 0 || !this.a.walls || h > 1.5) return c;
      [u, d] = this._uv(c.x, c.z);
      if (h < 0.35) { const q = this._leaf(u, d, r, me); if (q) { [u, d, nu, nd] = q; hit = true; } }
      box(0.07, 0.23, 0, 1.05); box(2.97, 3.13, 0, 1.05);                          // side walls under the canopy
      if (!hit) return c;
    } else {
      const top = (this.a.levels - 1) * H;
      for (let k = 0; k < 2; k++) {
        if (h < 0.35) {
          box(-9, DOOR[0] + 0.05, -0.25, 0); box(DOOR[1] - 0.05, 9, -0.25, 0);
          if (this.th < 0.03 && !me) box(0.9, 2.3, -0.25, -0.17);
          else if (!k) { const q = this._leaf(u, d, r, me); if (q) { [u, d, nu, nd] = q; hit = true; } }
          if (d < -0.2) {
            if (h < flightA(0, d) - 0.35 || d > -2.6) box(-9, XA, -4.32, -1.03);     // letter boxes, wall under the stairs
            box(1.42, 1.5, -4.37, -1.15); box(2.60, 3.1, -2.08, -1.12);               // railing, pram
          }
        } else {
          d = Math.min(d, -0.25 - R);
          box(1.42, 1.78, FLOOR_Z - 0.05, MID + 0.03);
          if (h < 1.9) box(1.42, 1.5, -4.37, MID);
          if (h > top - 0.3) box(-9, 1.78, FLOOR_Z - 0.05, FLOOR_Z);
        }
        if (d < -0.25) {
          const cu = clamp(u, X0 + R, X1 - R), cd = Math.max(d, BACK + 0.03 + R);
          if (me && (cu !== u || cd !== d)) this._bump(u, d, cu, cd, h);
          if (cu !== u || cd !== d) { hit = true; nu = Math.sign(cu - u); nd = cd > d ? 1 : 0; u = cu; d = cd; }
        }
      }
    }
    const [X, Z] = this._xz(u, d), a = this.a;
    return { x: X, z: Z, hit, nx: a.ax * nu + a.nx * nd, nz: a.az * nu + a.nz * nd, ref: null };
  }

  // ---- the leaf of the street door against somebody (circle r at u, d): it gives way, or he does
  _leaf(u, d, r, me) {
    const k = this.a.k, L = LEAF, a = (u - L.u) * k, b = d - L.d, c = Math.cos(this.th), s = Math.sin(this.th);
    const along = clamp(a * c + b * s, 0, L.len), px = a - along * c, pd = b - along * s, l = Math.hypot(px, pd), pen = r + L.half - l;
    if (pen <= 0 || l < 1e-6) return null;
    const side = -a * s + b * c, nu = px / l, nd = pd / l, pl = this.player;            // side > 0: he stands on the outer face
    if (!me) return [u + nu * pen / k, d + nd * pen, nu, nd];
    const speed = Math.max(0, -((pl.vx * this.a.ax + pl.vz * this.a.az) * nu + (pl.vx * this.a.nx + pl.vz * this.a.nz) * nd)), arm = Math.max(0.35, along);
    if (side > 0 && this.hand && this.th < L.max - 0.05) {                              // he pulls it towards himself and steps back round its edge
      const q = Math.hypot(a, b) || 1, room = Math.max(0, L.len + r + 0.02 - q), e = Math.max(0.25, (a * nu + b * nd) / q), step = Math.min(pen / e, room, this.gone + 3.3 * this.dt);
      if (step * e < pen - 0.004) { this.th = Math.max(0, this.th - (pen - step * e) / arm); this.om = Math.min(this.om, 0.8); }
      return [u + (a / q) * step / k, d + (b / q) * step, nu, nd];
    }
    // his weight on it: from inside it opens, from behind it closes; it takes the better part of the way, the rest slows him down
    const way = side > 0 ? -1 : 1, free = way > 0 ? L.max - this.th : this.th, give = Math.min(free, (pen * 0.5) / arm);
    if (this.quiet <= 0 && speed > 2.6 && give > 0.004) { this.sfx?.crack('metal', this.a.x, this.a.z, Math.min(0.7, speed * 0.09)); this.quiet = 0.5; }
    if (this.om * way < -0.9 && this.quiet <= 0) { this.sfx?.crack('wood', this.a.x, this.a.z, 0.25); this.quiet = 0.5; }      // it came at him
    this.th += give * way; this.om = way > 0 ? Math.max(this.om, Math.min(7, (speed * (0.33 + 0.07 * speed)) / arm)) : Math.min(this.om, -Math.min(5, speed / arm));
    if (give >= free - 1e-6 && speed > 2.6 && this.quiet <= 0) { this.sfx?.crack('metal', this.a.x, this.a.z, 0.5); this.quiet = 0.6; }
    const back = pen - give * arm;
    return [u + (nu * back) / k, d + nd * back, nu, nd];
  }
  // somebody walked into the wall of a landing: is it the door of a flat?
  _bump(u, d, cu, cd, h) {
    if (this.quiet > 0 || d > -4.6) return;
    const pl = this.player, a = this.a, su = pl.vx * a.ax + pl.vz * a.az, sd = pl.vx * a.nx + pl.vz * a.nz, f = clamp(Math.round(h / H), 0, a.levels - 1);
    for (const [du, dd, x, z] of FLATS) {
      const v = -(su * x + sd * z), off = x ? Math.abs(d - dd) : Math.abs(u - du) * a.k, near = x ? Math.abs(cu - du) < 0.5 && cu !== u : cd !== d;
      if (!near || off > 0.42 || v < 0.9 || Math.abs(h - f * H) > 0.4) continue;
      this.knock = [du, dd, P + f * H, x]; this.shake = Math.min(1, v / 4); this.quiet = 1.1;
      this.sfx?.crack('knock', a.x + a.nx * dd, a.z + a.nz * dd, 0.3 + 0.5 * this.shake);
      return;
    }
  }

  // ---- how far back the camera may go
  _clear(ox, oy, oz, dx, dy, dz, max) {
    const base = this.a.y + P, ceil = this.a.levels * H - 0.46, m = 0.13;
    for (let t = 0.05; t <= max; t += 0.07) {
      const [u, d] = this._uv(ox + dx * t, oz + dz * t), h = oy + dy * t - base, back = Math.max(0.12, t - 0.12);
      if (d > 0.1) { if (h < -P + 0.4 || h > 1.75 && d < 2) return back; continue; }
      if (d > -0.25 - m) {
        if (Math.abs(u - 1.6) > 0.46 && d > -0.25 || h < HALL + 0.15 || (h > DOOR[2] - 0.12 && d > -0.25)) return back;
        if (Math.abs(u - 1.6) > 0.46 || h > DOOR[2] - 0.12) return back;
        if (this.th < 1.0 && d > -0.35) return back;
        continue;
      }
      if (u < X0 + m || u > X1 - m || d < BACK + m || h > ceil) return back;
      if (u < XA + 0.08 && d < -1.0 && d > -4.32 && h < flightA(0, d)) return back;
      for (const s of this._levels(u, d)) if (h > s - 0.24 - m * 0.6 && h < s + 0.14) return back;
    }
    return max;
  }

  // on foot before the nearest street door
  arrive({ x, z }) {
    const pl = this.player, go = (px, pz) => { pl.root.position.set(px, this.physics.groundHeight(px, pz, 0), pz); pl.vx = pl.vz = 0; pl._pivInit = false; };
    if (pl.driving) pl.exitCar(); if (pl.biking) pl.exitBike();
    if (!this.loading) this._load().catch((e) => console.warn('podezd', e));
    go(x, z); pl.bike?.position.set(x + 2, this.physics.groundHeight(x + 2, z + 2, 0), z + 2);
    this.goal = () => { const a = this.a, [px, pz] = this._xz(1.6, 4.6); go(px, pz); pl.camYaw = Math.atan2(a.nx, a.nz); pl.camPitch = -0.1; pl.yaw = pl.camYaw + Math.PI; this.goal = null; };
  }

  // ---- the rooms
  async _load() {
    this.loading = true;
    const at = '/web-assets/flats/podezd', pic = (n) => new THREE.TextureLoader().loadAsync(`${at}_${n}.webp`).then((t) => { t.flipY = false; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; });
    const [g, day, lamp, ink, words] = await Promise.all([new GLTFLoader().loadAsync(`${at}.glb`), pic('day'), pic('lamp'), pic('ink'), fetch(`${at}_ink.json`).then((r) => r.json())]);
    this.uni = { tDay: { value: day }, tLamp: { value: lamp }, uLv: { value: new THREE.Vector2(1, 1) }, uKn: { value: new THREE.Vector4(0, 9, 0, 0) }, uKa: { value: 0 } };
    const mat = this.mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'podezd';
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu;\nuniform vec4 uKn;\nuniform float uKa;').replace('#include <begin_vertex>', `#include <begin_vertex>
vPu = uv;
if (uKn.y < 0.0) {      // the leaf that somebody bumped into, on its hinges: along the wall, up, out of the wall
  float py = position.y + modelMatrix[3].y - uKn.z, al = uKn.w != 0.0 ? position.z - uKn.y : position.x - uKn.x, ou = uKn.w != 0.0 ? (position.x - uKn.x) * uKn.w : position.z - uKn.y;
  if (abs(al) < 0.44 && py > 0.015 && py < 2.04 && ou > -0.01 && ou < 0.09) { float mv = uKa * ((uKn.w < 0.0 ? -al : al) + 0.43); if (uKn.w != 0.0) transformed.x += mv * uKn.w; else transformed.z += mv; }
}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu;\nuniform sampler2D tDay;\nuniform sampler2D tLamp;\nuniform vec2 uLv;')
        .replace('#include <map_fragment>', 'vec3 pd = texture2D(tDay, vPu, -0.7).rgb, pl = texture2D(tLamp, vPu, -0.7).rgb;\ndiffuseColor.rgb = pd / (1.02 - pd) * uLv.x + pl / (1.02 - pl) * uLv.y;\ndiffuseColor.rgb *= 1.0 + 4.5 * exp(-21.0 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));');      // the eye gets used to the dark landing over the street door
    };
    this.geo = {};
    g.scene.traverse((o) => { if (o.isMesh) this.geo[o.name] = o.geometry; });
    // what is written on the walls: ink multiplied over them, so it is sharp and lies in their light
    this.ink = new THREE.MeshBasicMaterial({ map: ink, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.words = {};
    for (const f of new Set(words.map((q) => q[0]))) {
      const P3 = [], T = [], I = [];
      for (const [, side, a, y, w, hh, turn, u0, v0, u1, v1] of words.filter((q) => q[0] === f)) {
        const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), n = P3.length / 3, e = 0.004;
        for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const p = a + (i * w * c - k * hh * s) / 2, q = y + (i * w * s + k * hh * c) / 2;
          P3.push(...(side === 'l' ? [X0 + e, q, -0.25 - p] : side === 'r' ? [X1 - e, q, p - 6.3] : side === 'b' ? [X0 + p, q, BACK + e] : [X1 - p, q, -0.25 - e])); T.push(i < 0 ? u0 : u1, k < 0 ? v1 : v0);
        }
        I.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      const g = this.words[f] = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
    }
    this.root = new THREE.Group(); this.root.name = 'Podezd'; this.root.matrixAutoUpdate = false; this.root.visible = false;
    this.builder.scene.add(this.root);
  }
  _place() {
    const a = this.a; this.key = a.key;
    this.root.clear();
    for (let s = 0; s < a.levels; s++) {
      const m = new THREE.Mesh(this.geo[s === 0 ? 'hall' : s === a.levels - 1 ? 'top' : 'storey'], this.mat);
      m.position.y = P + s * H; m.frustumCulled = false; m.name = `Podezd_${s}`; this.root.add(m);
      const w = this.words[s === a.levels - 1 ? 9 : s > 3 ? 1 + (s % 3) : s];
      if (w) { const q = new THREE.Mesh(w, this.ink); q.position.y = m.position.y; q.frustumCulled = false; q.renderOrder = 3; q.name = 'Podezd_ink'; this.root.add(q); }
    }
    this.root.matrix.copy(a.W).multiply(new THREE.Matrix4().makeTranslation(a.left, 0, 0)).multiply(new THREE.Matrix4().makeScale(a.k, 1, 1));
    this.root.matrixWorldNeedsUpdate = true;
  }

  update(dt) {
    const pl = this.player, foot = !pl.driving && !pl.biking, p = pl.root.position;
    if (!this.inside && (this.tick -= dt) <= 0) {
      this.tick = 0.2;
      const n = foot || !this.root ? this._find(p)[0] : null;
      if (n && !this.loading) this._load().catch((e) => console.warn('podezd', e));
      if (!(this.a && this.open > 0.02 && n?.key !== this.a.key)) {      // the door closes before the rooms move on
        this.a = this.root && n && n.l < NEAR ? n : null;
        if (this.a && this.key !== n.key) this._place();
        if (this.a && this.goal) this.goal();
      }
    }
    const a = this.a;
    if (!a) { if (this.root) this.root.visible = false; this._in(false); return; }
    const [u, d] = this._uv(p.x, p.z), h = p.y - a.y - P;
    this._in(foot && d < -0.02 && d > BACK - 0.1 && u > 0 && u < 3.2 && h > -0.8 && (this.inside || d > -0.6));
    this._door(dt, u, d, foot && h < 0.35 && h > -1);
    const [hx, hz] = this._xz(1.6, 0);
    KIT.door.value.set(hx, hz, -this.th, 1);
    this.shake *= Math.exp(-6 * dt); this.uni.uKn.value.set(...(this.knock && this.shake > 0.02 ? [this.knock[0], this.knock[1], a.y + this.knock[2], this.knock[3]] : [0, 9, 0, 0]));
    this.uni.uKa.value = this.shake * 0.02 * Math.sin((this.time = (this.time || 0) + dt) * 75);
    this.root.visible = this.inside || this.open > 0;
    const night = this.builder.shared.uNight.value;
    this.uni.uLv.value.set(PODEZD_LV[0] * (1 - night) + 0.01, PODEZD_LV[1] * (1 - night) + PODEZD_LV[2] * night);
  }
  // the leaf by itself: the spring, the hand, the frame on one side and the stop on the other
  _door(dt, u, d, foot) {
    const pl = this.player, a = this.a, L = LEAF, was = this.th;
    this.quiet -= dt; this.hush -= dt; this.dt = Math.min(dt, 0.05);
    const to = -((pl.vx * a.nx + pl.vz * a.nz) * d + (pl.vx * a.ax + pl.vz * a.az) * (u - 1.6)) / Math.max(0.2, Math.hypot(d, u - 1.6)), l = Math.hypot(u - 1.6, d);
    this.hand = foot && !this.inside && d > -0.25 && u > L.u - 0.1 && (l < REACH && to > 0.35 || this.hand && l < REACH + 0.1 && Math.hypot(pl.vx, pl.vz) > 0.3);
    for (let n = Math.max(1, Math.ceil(dt / 0.012)), i = 0, h = Math.min(dt, 0.1) / n; i < n; i++) {
      const pull = this.hand && this.th < L.max - 0.1 ? 26 * clamp(3.1 - this.om, 0, 1) : 0;
      if (this.th > 0 || pull || this.om > 0) this.om += (pull - (this.hand ? 0.6 : 2.6 + 1.1 * this.th) - 0.9 * this.om) * h;
      this.th += this.om * h;
      if (this.th >= L.max) { if (this.om > 1.4) this.sfx?.crack('metal', a.x, a.z, Math.min(0.9, this.om * 0.14)); this.th = L.max; this.om *= -0.22; }
      if (this.th <= 0) {
        if (this.om < -0.5) this.sfx?.crack('metal', a.x, a.z, Math.min(0.8, 0.1 - this.om * 0.2));
        this.th = 0; this.om = this.om < -1.2 ? this.om * -0.13 : 0;
      }
    }
    if (was < 0.02 && this.th >= 0.02 && this.om > 0.3 && this.hush <= 0) { this.sfx?.creak(a.x, a.z, this.om > 3.5 ? 0.25 : 0.5); this.hush = 1; }
    else if (was > 0.9 && this.th <= 0.9 && this.om < 0 && this.hush <= 0) { this.sfx?.creak(a.x, a.z, 0.3); this.hush = 1; }
    this.open = this.th / L.max;
  }
  _in(v) {
    if (v === this.inside) return;
    this.inside = v; this.physics.indoors = v;
    this.camera.near = v ? 0.08 : 0.5; this.camera.updateProjectionMatrix();
  }
}
export const PODEZD_LV = [0.42, 0.40, 0.34];      // window light by day, the lamp by day and by night
