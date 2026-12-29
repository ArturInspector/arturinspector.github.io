import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KIT, KIT_W } from './panelKit.js';

// The entrance of a panel house one can walk into (model and light: scripts/blender/flats/podezd.py). Houses are solid for the
// physics; round the entrance the player stands at, this answers instead: floors, stairs, walls, railings, the camera.
// The street door opens by itself. One set of rooms is there and moves to whichever entrance is near.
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

export class Podezd {
  constructor({ builder, physics, player, camera, sfx }) {
    Object.assign(this, { builder, physics, player, camera, sfx });
    this.a = null; this.inside = false; this.open = 0; this.want = false; this.tick = 0; this.list = []; this.key = '';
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
      if (!m?.kit) continue;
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
      box(0.07, 0.23, 0, 1.05); box(2.97, 3.13, 0, 1.05);                          // side walls under the canopy
      if (!hit) return c;
    } else {
      const top = (this.a.levels - 1) * H;
      for (let k = 0; k < 2; k++) {
        if (h < 0.35) {
          box(-9, DOOR[0] + 0.05, -0.25, 0); box(DOOR[1] - 0.05, 9, -0.25, 0);
          if (this.open < 0.55) box(0.9, 2.3, -0.25, -0.17);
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
          if (cu !== u || cd !== d) { hit = true; nu = Math.sign(cu - u); nd = cd > d ? 1 : 0; u = cu; d = cd; }
        }
      }
    }
    const [X, Z] = this._xz(u, d), a = this.a;
    return { x: X, z: Z, hit, nx: a.ax * nu + a.nx * nd, nz: a.az * nu + a.nz * nd, ref: null };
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
        if (this.open < 0.7 && d > -0.35) return back;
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
    const [g, day, lamp] = await Promise.all([new GLTFLoader().loadAsync(`${at}.glb`), pic('day'), pic('lamp')]);
    this.uni = { tDay: { value: day }, tLamp: { value: lamp }, uLv: { value: new THREE.Vector2(1, 1) } };
    const mat = this.mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'podezd';
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPu = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu;\nuniform sampler2D tDay;\nuniform sampler2D tLamp;\nuniform vec2 uLv;')
        .replace('#include <map_fragment>', 'vec3 pd = texture2D(tDay, vPu, -0.7).rgb, pl = texture2D(tLamp, vPu, -0.7).rgb;\ndiffuseColor.rgb = pd / (1.02 - pd) * uLv.x + pl / (1.02 - pl) * uLv.y;\ndiffuseColor.rgb *= 1.0 + 3.0 * exp(-22.0 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));');      // the eye gets used to the dark landing over the street door
    };
    this.geo = {};
    g.scene.traverse((o) => { if (o.isMesh) this.geo[o.name] = o.geometry; });
    this.root = new THREE.Group(); this.root.name = 'Podezd'; this.root.matrixAutoUpdate = false; this.root.visible = false;
    this.builder.scene.add(this.root);
  }
  _place() {
    const a = this.a; this.key = a.key;
    this.root.clear();
    for (let s = 0; s < a.levels; s++) {
      const m = new THREE.Mesh(this.geo[s === 0 ? 'hall' : s === a.levels - 1 ? 'top' : 'storey'], this.mat);
      m.position.y = P + s * H; m.frustumCulled = false; m.name = `Podezd_${s}`; this.root.add(m);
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
    const want = foot && h < 0.3 && h > -1 && (this.inside ? d > -1.7 : Math.hypot(u - 1.6, d) < REACH);
    if (want !== this.want) { this.want = want; if (want) this.sfx?.creak(a.x, a.z); }
    const o = this.open;
    this.open = clamp(o + (want ? 1.9 : -1.5) * dt, 0, 1);
    if (o > 0.04 && this.open <= 0.04) this.sfx?.crack('metal', a.x, a.z, 0.35);
    const e = this.open * this.open * (3 - 2 * this.open), [hx, hz] = this._xz(1.6, 0);
    KIT.door.value.set(hx, hz, -e * 1.68, 1);
    this.root.visible = this.inside || this.open > 0;
    const night = this.builder.shared.uNight.value;
    this.uni.uLv.value.set(PODEZD_LV[0] * (1 - night) + 0.01, PODEZD_LV[1] * (1 - night) + PODEZD_LV[2] * night);
  }
  _in(v) {
    if (v === this.inside) return;
    this.inside = v; this.physics.indoors = v;
    this.camera.near = v ? 0.08 : 0.5; this.camera.updateProjectionMatrix();
  }
}
export const PODEZD_LV = [0.42, 0.40, 0.34];      // window light by day, the lamp by day and by night
