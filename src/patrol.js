import * as THREE from 'three';
import { clamp, lerpAngle } from './config.js';
import { bend } from './limbs.js';

// The crew of a patrol car on foot. The car pulls up, the sergeant and his partner get out and run to him: on foot they take
// him by the arm, out of a car or off the moped they pull him by the door. With one star that is all they do. From two stars
// they draw and shoot: most of it goes past, a bullet that finds him takes a twentieth of his health. Standing still with the
// hands up stops the shooting and ends in the same talk by the roadside.
const LITE = new URLSearchParams(location.search).get('lite') === '1';
const MOST = LITE ? 2 : 4, RUN = 4.9, WALK = 2.1, GRAB = 1.3, HURT = 5, TR = 10;
const SHIRT = 0x86a9cf, TROUSERS = 0x1a2236;

export class Patrol {
  constructor(o) {
    Object.assign(this, o);                // police crowd taxi player physics nav health sfx audio fx blast scene dialogue hud car bike fists
    this.men = []; this.still = 0; this.givesUp = false; this.grab = 0; this.held = 0; this.say = 0; this.stats = { out: 0, shots: 0, hits: 0, pulled: 0, grabbed: 0 };
    // what a bullet leaves in the air for a blink of an eye
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TR * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TR * 6), 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.lines.frustumCulled = false; this.lines.visible = false; this.lines.name = 'PatrolTracers'; this.scene.add(this.lines); this.tr = Array.from({ length: TR }, () => ({ t: 0 })); this.ti = 0;
  }

  get afoot() { return this.men.length; }
  crew(c) { return this.men.filter((m) => m.c === c); }

  // where a man stands by his car: the driver on the left, his partner on the right
  _door(c, seat, out = 0.5) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), w = ((c.wid || 1.84) / 2 + out) * (seat ? -1 : 1); return { x: c.x + k * w + s * 0.35, z: c.z - s * w + k * 0.35 }; }
  // the driver's door of his car, a step further out so that he has room to come out; the side of the moped
  _his() {
    const P = this.player, C = P.car, B = P.bike;
    if (P.driving && C) { const s = Math.sin(C.yaw), k = Math.cos(C.yaw), w = (C.size?.wid || 1.84) / 2; let side = 1; if (this.physics.resolveCircle(C.position.x + k * (w + 0.55), C.position.z - s * (w + 0.55), 0.3, C.position.y).hit) side = -1; return { x: C.position.x + k * (w + 1.15) * side - s * 0.45, z: C.position.z - s * (w + 1.15) * side - k * 0.45, cx: C.position.x, cz: C.position.z, v: Math.hypot(C.vx, C.vz) }; }
    if (P.biking && B) { const s = Math.sin(B.yaw), k = Math.cos(B.yaw); return { x: B.position.x + k * 1.0 - s * 0.5, z: B.position.z - s * 1.0 - k * 0.5, cx: B.position.x, cz: B.position.z, v: Math.abs(B.speed || 0) }; }
    return null;
  }

  // the crew of c gets out; false if there is nobody to play them
  out(c, n = 2, post = false) {
    let done = 0;
    for (let seat = 0; seat < n && this.men.length < MOST; seat++) {
      if (this.men.some((m) => m.c === c && m.seat === seat)) continue;
      const at = this._door(c, seat), w = this.physics.resolveCircle(at.x, at.z, 0.3, c.y || 0), p = this.taxi._body(w.x, w.z, c.yaw); if (!p) break;
      const uni = this.crowd.realModels.find((m) => m.def.id === (seat ? 'Male_Adult_05' : 'Male_Adult_02')) || this.crowd.realModels.find((m) => m.def.sex !== 'f'); if (uni) this.crowd._setModel(p, uni);
      const m = { p, c, seat, st: 'out', t: 0, cd: 1.1 + seat * 0.5 + Math.random() * 0.5, aim: 0, reach: 0, kick: 0, see: true, eye: 0, hits: 0, post };
      Object.assign(p, { mode: 'own', role: m, cop: true, pose: null, fixed: true, kalpak: false, panic: 0, stride: false, gun: null, tough: 9 }); p.top.setHex(SHIRT); p.bot.setHex(TROUSERS); p.hat.w = 0.5; p.puff = 0;
      p.over = (s, q) => bend(s, q, (L) => this._pose(L, m));
      this.men.push(m); done++; this.audio.play3d('car_door_open', w.x, w.z, -5);
    }
    if (done) { this.stats.out++; if (this.say <= 0 && !post) { this.say = 7; this.dialogue.bark(this.police.stars >= 2 ? 'cop_shoot' : 'cop_out', true); } }
    return done > 0;
  }

  _free(m, seat = false) {
    const p = m.p, i = this.men.indexOf(m); if (i >= 0) this.men.splice(i, 1); if (p.role !== m) return;
    p.role = null; p.cop = false; p.over = null; p.gun = null; p.stride = false; if (seat) this.audio.play3d('car_door_close', p.x, p.z, -6);
    if (!p.rag) this.taxi._free(p);
  }
  clear() { if (this.act) { this.act = null; this.player.cuffed = 0; this.player.root.visible = true; } for (const m of [...this.men]) this._free(m); this.grab = this.held = this.still = 0; this.givesUp = false; this.player.handsUp = 0; if (this.holding) { this.holding = false; this.player.led = null; } }

  // a blow of his lands on a sergeant (fists.js): that is another matter altogether
  struck(p, ux, uz, strong) {
    const m = p.role; if (!m || this.men.indexOf(m) < 0) return; m.hits++; p.flinch = 1; p.x += ux * 0.2; p.z += uz * 0.2; m.reach = 0; this.grab = 0;
    this.police.chaos.emit('crime', m.hits === 1 ? 3 : 2, { x: p.x, y: p.y + 1, z: p.z }, 'cop'); this.sfx.yell(p.x, p.z, false);
    if (strong || m.hits >= 3) { const C = this.police.chaos; this.men.splice(this.men.indexOf(m), 1); p.role = null; p.cop = false; p.over = null; p.gun = null; p.stride = false; p.fixed = false; p.pose = null; C.knock(p, ux * 5.2, uz * 5.2, 5.2, { name: 'Сержант в нокауте', pts: 150, crime: 0, pool: 'say_ko', loot: false, shoes: false }); }
  }

  _walk(p, x, z, stop, v, dt) {
    let dx = x - p.x, dz = z - p.z; const d = Math.hypot(dx, dz); if (d < stop) { p.stride = false; p.pose = null; p.way = null; return true; }
    // round whatever stands in the way: a step aside when he gets no nearer, straight through if nothing helps
    const W = (p.way ??= { t: 0, best: 1e9, side: 1, turn: 0, no: 0 }); if (W.x === undefined || Math.hypot(W.x - x, W.z - z) > 3) Object.assign(W, { x, z, t: 0, best: 1e9, turn: 0, no: 0 }); W.t += dt; W.turn -= dt;
    if (d < W.best - 0.25) { W.best = d; W.t = 0; } else if (W.t > 0.45 && W.turn < -0.35) { W.side = -W.side; W.no++; W.turn = 0.5 + W.no * 0.35; W.t = 0; } if (W.turn < 0 && W.t > 0.4) W.best = Math.max(W.best, d);
    const a = Math.atan2(dx, dz) + (W.turn > 0 ? W.side * 1.35 : 0), hx = Math.sin(a), hz = Math.cos(a), ghost = W.no > 5; v = Math.min(v, d * 6 + 0.6);
    let w = { x: p.x + hx * v * dt, z: p.z + hz * v * dt };
    if (!ghost) { w = this.physics.resolveCircle(w.x, w.z, 0.28, p.y); w = this.crowd._resolveCars(w.x, w.z, 0.36, p.y); }
    p.x = w.x; p.z = w.z; p.y += (this.physics.surface(p.x, p.z, p.y + 0.2) - p.y) * Math.min(1, dt * 14);
    p.yaw = lerpAngle(p.yaw, Math.atan2(hx, hz), Math.min(1, dt * 9)); p.stride = true; p.pose = v > 2.4 ? 'run' : null; p.phase = (p.phase + dt * v / (v > 2.4 ? 2.4 : 1.45)) % 1; return false;
  }

  // arms on top of the clip: the pistol up in both hands, a hand out for his sleeve, both on a door
  _pose(L, m) {
    const p = m.p, n = L.neck, B = L.b, a = m.aim, r = m.reach, f = p.flinch || 0;
    if (f > 0.02) { L.box(0, null, f); return; }
    if (a > 0.02) {
      const k = m.kick; L.turn(B.spine, 0, 1, 0, -0.22 * a); L.turn(B.spine, 1, 0, 0, 0.05 * a - 0.05 * k);
      L.arm(-1, -0.03, n - 0.07 + 0.09 * k, 0.60 - 0.07 * k, a, 0.55, -0.85, -0.2); L.arm(1, 0.03, n - 0.10 + 0.08 * k, 0.55 - 0.06 * k, a, 0.75, -0.8, -0.2); L.fist(-1, a, 1, 0, 0); L.fist(1, a * 0.8, -1, 0, 0);
    } else if (r > 0.02) {
      const pull = m.st === 'pull' ? Math.min(1, m.t / 0.75) : 0, back = pull > 0.55 ? (pull - 0.55) / 0.45 : 0;
      L.turn(B.spine, 1, 0, 0, 0.16 * r - 0.3 * back);
      L.arm(-1, -0.14, n - 0.24 - 0.14 * pull, 0.56 - 0.26 * back, r, 0.7, -0.7, -0.25); L.arm(1, 0.13, n - 0.30 - 0.12 * pull, 0.50 - 0.24 * back, r * (m.st === 'pull' ? 1 : 0.6), 0.7, -0.7, -0.25);
    }
  }

  _tracer(ax, ay, az, bx, by, bz) { const t = this.tr[this.ti++ % TR]; Object.assign(t, { t: 0.075, ax, ay, az, bx, by, bz }); this.lines.visible = true; }
  _lines(dt) {
    if (!this.lines.visible) return; const P = this.lines.geometry.attributes.position, C = this.lines.geometry.attributes.color; let live = 0;
    for (let i = 0; i < TR; i++) {
      const t = this.tr[i], k = t.t > 0 ? t.t / 0.075 : 0; t.t -= dt; if (k > 0) live++;
      // the streak runs ahead of its tail
      const u = 1 - k, a = Math.max(0, u - 0.35) / 0.65, b = Math.min(1, u + 0.45), mix = (x, y, w) => x + (y - x) * w;
      if (k > 0) { P.setXYZ(i * 2, mix(t.ax, t.bx, a), mix(t.ay, t.by, a), mix(t.az, t.bz, a)); P.setXYZ(i * 2 + 1, mix(t.ax, t.bx, b), mix(t.ay, t.by, b), mix(t.az, t.bz, b)); } else { P.setXYZ(i * 2, 0, -99, 0); P.setXYZ(i * 2 + 1, 0, -99, 0); }
      C.setXYZ(i * 2, 0.5 * k, 0.4 * k, 0.2 * k); C.setXYZ(i * 2 + 1, 1.0 * k, 0.85 * k, 0.5 * k);
    }
    P.needsUpdate = C.needsUpdate = true; if (!live) this.lines.visible = false;
  }

  // one shot from (ox, oy, oz) at him; k: how good the shooter's stand is
  fire(ox, oy, oz, me, v, k = 1) {
    const P = this.player, drives = P.driving || P.biking, ty = me.y + (P.driving ? 0.95 : 1.15); let dx = me.x - ox, dy = ty - oy, dz = me.z - oz; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    this.stats.shots++; this.sfx.shot?.(ox, oz); this.blast.put(0, ox + dx * 0.12, oy, oz + dz * 0.12, dx * 2, 0.3, dz * 2, 0.05, 0.2, 0.06, 1, 0, 0);
    // most of it goes past: one in five when he stands near, one in ten when he runs, less into a car at speed
    const odds = (0.22 - 0.14 * clamp(v / 12, 0, 1)) * (1 - 0.5 * clamp(d / 40, 0, 1)) * (drives ? 0.8 : 1) * k;
    if (Math.random() < odds) {
      this.stats.hits++; this._tracer(ox, oy, oz, me.x, ty, me.z); this.health.hurt(HURT); P.addShake(0.22);
      if (P.driving) { this.fx.sparks(me.x - dx * 0.9, ty, me.z - dz * 0.9, -dx * 3, -dz * 3, 5, 1.4); this.sfx.crack('metal', me.x, me.z, 0.5); if (Math.random() < 0.14) this.car?.wear?.pop(); } else { if (this.fists) { this.fists.sore = 1; this.fists.up = Math.max(this.fists.up, 0.6); } if (!P.biking) { P.vx += dx * 1.4; P.vz += dz * 1.4; } this.sfx.punch?.(me.x, me.z, 0.7); }
      return true;
    }
    // past him: to one side, on into the road or a wall behind
    const side = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 1.7), up = (Math.random() - 0.35) * 0.9, far = d + 2 + Math.random() * 9; let ex = dx - dz * side / d, ey = dy + up / d, ez = dz + dx * side / d; const l = Math.hypot(ex, ey, ez); ex /= l; ey /= l; ez /= l;
    let t = far, ground = false; if (ey < -0.01) { const g = (oy - me.y - 0.03) / -ey; if (g < t) { t = g; ground = true; } }
    const bx = ox + ex * t, by = oy + ey * t, bz = oz + ez * t; this._tracer(ox, oy, oz, bx, by, bz);
    if (ground) { this.fx.sparks(bx, by + 0.03, bz, ex * 2, ez * 2, 3, 1.1); this.fx.puff('dust', bx, by + 0.05, bz, 0, 0.5, 0, 0.5, 0.8); }
    if (Math.abs(side) < 1.4) this.sfx.zip?.(me.x + (bx - me.x) * 0.15, me.z + (bz - me.z) * 0.15, ground && Math.random() < 0.4);
    return false;
  }

  // The arrest (police._jail): the wrists behind the back, to the back door of the patrol car, in, and the car leaves.
  // `then` runs when it has left. false: nobody is near enough to do it, the old way then.
  arrest(then) {
    const P = this.player, d = (m) => Math.hypot(m.p.x - P.position.x, m.p.z - P.position.z), m = this.men.filter((q) => !q.post && q.c).sort((a, b) => d(a) - d(b))[0];
    if (!m || P.driving || P.biking || P.fallen || d(m) > 7 || Math.hypot(m.c.x - P.position.x, m.c.z - P.position.z) > 40) return false;
    this.act = { m, c: m.c, t: 0, st: 'cuff', then }; this.holding = false; this.held = this.grab = 0; P.vx = P.vz = 0;
    P.led = { x: P.position.x, z: P.position.z, yaw: P.yaw }; this.dialogue.bark('cop_jail', true); return true;
  }

  _arrest(dt) {
    const A = this.act, P = this.player, { m, c } = A, p = m.p, x = P.position.x, z = P.position.z; A.t += dt;
    P.handsUp = Math.max(0, (P.handsUp || 0) - dt * 5); P.cuffed = Math.min(1, (P.cuffed || 0) + dt * 2.4);
    for (const q of this.men) if (q !== m) { q.p.stride = false; q.aim = q.reach = 0; }
    if (A.st === 'cuff') {
      // behind him, a hand on each wrist
      this._walk(p, x - Math.sin(P.yaw) * 0.62, z - Math.cos(P.yaw) * 0.62, 0.12, WALK, dt); p.yaw = Math.atan2(x - p.x, z - p.z); m.reach = Math.min(1, m.reach + dt * 4); m.aim = 0;
      if (A.t > 0.55 && !A.click) { A.click = true; this.sfx.cuff?.(x, z); }
      if (A.t > 1.25) { A.st = 'lead'; A.t = 0; }
    } else if (A.st === 'lead') {
      // the back door on the side where they stand
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), w = (c.wid || 1.84) / 2 + 0.6, side = Math.sign((x - c.x) * k - (z - c.z) * s) || 1;
      const tx = c.x + k * w * side - s * 0.75, tz = c.z - s * w * side - k * 0.75, dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1, step = Math.min(d, 0.2);
      P.led = { x: x + (dx / d) * step, z: z + (dz / d) * step, yaw: Math.atan2(dx, dz) };
      this._walk(p, x - (dx / d) * 0.62, z - (dz / d) * 0.62, 0.1, WALK * 1.2, dt); m.reach = 1;
      if (d < 0.5 || A.t > 12) { A.st = 'in'; A.t = 0; this.audio.play3d('car_door_open', c.x, c.z, -5); }
    } else {
      P.led = { x, z, yaw: Math.atan2(c.x - x, c.z - z) }; P.vx = P.vz = 0;
      if (A.t > 0.55 && !A.shut) { A.shut = true; P.root.visible = false; for (const q of [...this.men]) this._free(q, q === m); c.away = 8.5; }      // police.js drives it off
      if (A.t > 3.1) { const then = A.then; this.act = null; P.led = null; P.cuffed = 0; P.root.visible = true; c.away = 0; then(); }
    }
  }

  update(dt, n, me, v, sight) {
    this._lines(dt); this.say -= dt;
    if (this.act) { this._arrest(dt); return; }
    const P = this.player, Po = this.police, drives = P.driving || P.biking, calm = Po.asking || this.health.out || P.fallen || Po.busy();
    if (!n) { if (this.men.length || this.holding) this.clear(); return; }
    // he gives himself up: stands where he is (or sits in a car that stands) and keeps his fists down
    const quiet = v < (drives ? 1.4 : 0.55) && !(this.fists?.hit) && !P.fallen; this.still = quiet ? this.still + dt : 0;
    this.givesUp = n >= 2 && this.still > (drives ? 1.0 : 1.4);
    const armed = n >= 2 && !this.givesUp && !calm, his = this._his(); let closest = null, cd = 1e9;
    for (const m of [...this.men]) {
      const p = m.p, c = m.c; if (p.role !== m || p.rag) { if (p.rag && p.role === m) { p.role = null; p.cop = false; p.over = null; p.gun = null; Po.chaos.emit('crime', 3, { x: p.x, y: p.y + 1, z: p.z }, 'cop'); } const i = this.men.indexOf(m); if (i >= 0) this.men.splice(i, 1); continue; }
      m.t += dt; m.kick = Math.max(0, m.kick - dt * 7); const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz) || 0.01, home = !Po.cops.includes(c) && !Po.blocks.includes(c);
      if ((m.eye -= dt) <= 0) { m.eye = 0.3; m.see = d < 6 || (d < 60 && this.nav._clear([p.x, p.z], [me.x, me.z], 0.2)); }
      if (home) { this._free(m); continue; }
      let aim = 0, reach = 0;
      if (calm) { p.stride = false; p.pose = null; if (d < 12) p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 6)); if (m.st === 'pull') m.st = 'go'; }
      else if (m.st === 'out') { p.stride = false; if (m.t > 0.45) { m.st = 'go'; m.t = 0; } }
      else if (m.st === 'back') {
        const at = this._door(c, m.seat, 0.45); if (this._walk(p, at.x, at.z, 0.5, RUN, dt) || m.t > 9) { this._free(m, true); continue; }
        // he came back or stopped: out again
        if (d < 20 && (drives ? v < 2.5 : true) && sight && m.t > 1) { m.st = 'go'; m.t = 0; }
      } else if (m.st === 'pull') {
        // both hands on his door; he can still drive off
        p.stride = false; p.pose = null; reach = 1; if (his) p.yaw = lerpAngle(p.yaw, Math.atan2(his.cx - p.x, his.cz - p.z), Math.min(1, dt * 10));
        if (!his || his.v > 2.6 || Math.hypot(his.x - p.x, his.z - p.z) > 1.6) { m.st = 'go'; m.t = 0; p.flinch = his ? 0.7 : 0; }
        else if (m.t > 0.8) { this._pulled(m); }
      } else {
        // after him. Far and fast in a car: back to their own
        const gone = !m.post && (d > (drives ? 30 : 55) || (drives && v > 7 && d > 13) || (!sight && m.t > 5));
        if (m.post && !Po.blocks.includes(c)) m.post = false;
        if (gone) { m.st = 'back'; m.t = 0; }
        else if (m.post && (d > 44 || !m.see)) { p.stride = false; p.pose = null; p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 4)); }       // waits behind his car
        else if (armed && m.see && d < 44 && !(d < 2.2 && !drives)) {
          // stands and shoots; comes nearer if he is far
          aim = 1; p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 10));
          if (d > 17 && !m.post) this._walk(p, me.x, me.z, 15, WALK + 0.9, dt); else { p.stride = false; p.pose = null; }
          p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 12));
          if ((m.cd -= dt) <= 0 && m.aim > 0.85) { m.cd = (n >= 3 ? 0.75 : 1.0) + Math.random() * 1.1; m.kick = 1; const s = Math.sin(p.yaw), k = Math.cos(p.yaw), h = p.h / 1.76; this.fire(p.x + s * 0.62 - k * 0.04, p.y + 1.43 * h, p.z + k * 0.62 + s * 0.04, me, v, 1); }
        } else if (his) {
          // to his door
          if (this._walk(p, his.x, his.z, 0.45, RUN, dt)) { if (his.v < 1.8 && !this.men.some((q) => q.st === 'pull')) { m.st = 'pull'; m.t = 0; this.audio.play3d('car_door_open', his.cx, his.cz, -4); if (this.say <= 0) { this.say = 6; this.dialogue.bark('cop_pull', true); } } else p.yaw = lerpAngle(p.yaw, Math.atan2(his.cx - p.x, his.cz - p.z), Math.min(1, dt * 8)); }
          if (Math.hypot(his.x - p.x, his.z - p.z) < 2.2) reach = 0.6;
        } else {
          // on foot: up to him, a hand on his sleeve
          this._walk(p, me.x, me.z, 0.95, RUN, dt); if (d < 2.4) { reach = clamp((2.4 - d) / 1.0, 0, 1); p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 10)); }
          if (d < cd) { cd = d; closest = m; }
        }
      }
      m.aim += (aim - m.aim) * Math.min(1, dt * (aim ? 6 : 9)); m.reach += (reach - m.reach) * Math.min(1, dt * 9); m.cd = aim ? m.cd : Math.max(m.cd, 0.6);
      p.gun = m.aim > 0.3 ? m : null;
    }
    // taken by the arm: a second beside a sergeant, sooner if he stands
    const hands = (this.givesUp && !drives) || this.holding || (Po.asking && !drives) ? 1 : 0; P.handsUp = (P.handsUp || 0) + (hands - (P.handsUp || 0)) * Math.min(1, dt * 7); if (P.handsUp < 0.01) P.handsUp = 0;
    if (this.holding) { if ((this.held += dt) > 0.7 && !Po.asking && !Po.busy()) { this.holding = false; P.led = null; this.held = 0; Po.bust(); } return; }
    if (calm || drives || !closest || cd > GRAB) { this.grab = Math.max(0, this.grab - dt * 1.5); return; }
    this.grab += dt * (v < 2.6 ? 1 : 0.4); if (this.grab > 0.85) { this.stats.grabbed++; this._hold(closest); }
  }

  // he stands where he is, hands up, facing the sergeant; the talk follows
  _hold(m) { const P = this.player, p = m.p; this.grab = 0; this.holding = true; this.held = 0; P.vx = P.vz = 0; P.led = { x: P.position.x, z: P.position.z, yaw: Math.atan2(p.x - P.position.x, p.z - P.position.z) }; this.sfx.punch?.(P.position.x, P.position.z, 0.5); if (this.say <= 0) { this.say = 5; this.dialogue.bark('cop_grab', true); } }
  // out of the car by the collar
  _pulled(m) {
    const P = this.player; this.stats.pulled++; m.st = 'go'; m.t = 0;
    if (P.driving) { const c = P.car; c.vx *= 0.2; c.vz *= 0.2; P.exitCar(); } else if (P.biking) { P.bike.speed = 0; P.exitBike(); }
    if (P.driving || P.biking) return; P.yaw = Math.atan2(m.p.x - P.position.x, m.p.z - P.position.z); if (P.avatarYaw) P.avatarYaw.rotation.y = P.yaw;
    this.fists && (this.fists.sore = 0.8); P.addShake(0.25); this._hold(m);
  }
}
