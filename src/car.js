import { MOBILE } from './touch.js';
import { grade } from './terrain.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Tumble } from './tumble.js';
import { clamp, lerp } from './config.js';
import { draco } from './draco.js';
import { steadyLamps } from './cheapPixel.js';
import { heroCar } from './fleet.js';
import { SPECS } from './carSpecs.js';
import { kerb } from './chassis.js';
import { Impact } from './impact.js';
import { Drive } from './drive.js';
import { humps } from './grip.js';
import { lampColor } from './headlamp.js';
import { analog, rumble } from './pad.js';
import { Skids } from './skids.js';
import { Dents } from './dents.js';
import { SoftBus } from './softBus.js';
import { getCarShadowParts } from './cars.js';

const POWER = 430;      // of a headlamp, cd by the scale of this city

// The player's car, a Camry XV70 unless another one is taken from the garage: keys -> pedals, body on its springs, contacts, lights, spray. How it moves is in drive.js.
export class PlayerCar {
  constructor(scene, physics, sharedUniforms) {
    this.scene = scene;
    this.physics = physics;
    this.shared = sharedUniforms;

    this.root = new THREE.Group();
    this.root.name = 'PlayerCamry';
    scene.add(this.root);

    this.bodyTilt = new THREE.Group();
    this.root.add(this.bodyTilt);

    this.position = this.root.position;
    this.yaw = 0;
    this.vx = 0;
    this.vz = 0;
    this.angVel = 0;
    this.speed = 0;
    this.steer = 0;
    this.throttle = 0;
    this.active = false;
    this.wet = 0.15;
    this.snow = 0.0;
    this.lightsOn = false;
    this.engineForce = 0;
    this.harm = 0;                                       // 0 whole .. 100 burns (blast.js)
    this.dead = false;                                   // burnt out: goes nowhere

    this.wheels = [];     // { pivot, basePos, spin }
    new Tumble(this);     // this.tumble: on its side, on its roof
    this.headSpots = [];
    this.drive = new Drive();
    this.skids = new Skids(scene);
    this.dents = new Dents(this);
    this.soft = new SoftBus(this);      // the city bus bends as a whole instead (softBus.js)
    this.impact = new Impact(this);
    this.underfoot = null;                               // what the tyres stand on (underfoot.js)
    this._rev = false;
    this._spin = [0, 0, 0, 0];
    this._onImpact = [];
  }

  onImpact(fn) { this._onImpact.push(fn); }
  setLife(life) { this.life = life; }

  async setup(spawn) {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco());
    this._loader = loader;

    // Low-poly 12-tri shadow caster proxy, sized to the car
    this.proxy = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.proxy.castShadow = true;
    this.bodyTilt.add(this.proxy);

    // Tight dark contact shadow AO flush under rocker panels & tires
    const sh = getCarShadowParts();
    const shadow = new THREE.Mesh(sh.geo, sh.mat);
    shadow.position.y = 0.025;
    shadow.scale.set(0.98, 1, 0.98);
    this.shadow = shadow;
    this.root.add(shadow);

    for (const sx of [-1, 1]) {
      const sp = new THREE.SpotLight(0xfff1d6, 0, 75, Math.PI / 3.3, 0.5, 1.2);
      sp.position.set(sx * 0.68, 0.74, 2.35);
      const tgt = new THREE.Object3D();
      tgt.position.set(sx * 0.68, 0.15, 22);
      this.bodyTilt.add(tgt);
      sp.target = tgt;
      sp.visible = steadyLamps.on;
      this.bodyTilt.add(sp);
      this.headSpots.push(sp);
    }

    await this.take('camry70');
    this.teleport(spawn.car_x, spawn.car_z, spawn.yaw);
  }

  // Another car in place of this one, in its colour number k: the model, its weight, engine, wheels and springs. The place, the speed and the lamps stay.
  // own: the paint of this very car (one taken from the street). leave: the old one is handed to it in one piece instead of being thrown away (theft.js).
  async take(name, k = 0, { own = null, leave = null } = {}) {
    const S = SPECS[name]; if (!S) return false;
    const n = Math.max(0, k) % S.colors.length, [, rgb, two] = S.colors[n], paint = own ? own.clone() : new THREE.Color().setRGB(...rgb, THREE.SRGBColorSpace);
    if (!leave && !this.dead && this.want === name && this.model === name) { this.color = own ? -1 : n; this.paint = paint; this.hero.recolor(paint, two); return true; }
    this.want = name;                                    // the choice counts at once, the model follows when it is here
    const turn = this._turn = (this._turn || 0) + 1;
    let hero; try { hero = await heroCar(this._loader, this.shared, name, paint, [0.3, S.tint, 7, 0], two); } catch (e) { if (turn === this._turn) this.want = this.model; throw e; }
    if (turn !== this._turn || (!leave && !this.dead && this.model === name)) return false;                     // the player has already picked the next one
    this.color = own ? -1 : n;
    if (this.hero) { const old = this.pack(); if (leave) leave(old); else this.drop(old); }
    this.unpack({ name, hero, paint, wheels: hero.wheels.map((pivot) => { const p = pivot.position.clone(); return { pivot, basePos: p, front: p.z > 0, left: p.x > 0 }; }) });
    this.onTake?.(name);
    return true;
  }

  // everything that makes it this very car: the body with its dents, the wheels, the paint, what is broken
  pack() { return { name: this.model, color: this.color, hero: this.hero, paint: this.paint, wheels: this.wheels, parts: this.dents.parts, sum: this.dents.sum, soft: this.soft.save(), broken: this.broken, bent: this.bent, look: this.look, harm: this.harm, dead: this.dead }; }
  unpack(o) {
    const { hero } = o, I = hero.info, S = SPECS[o.name];
    this.hero = hero; this.model = o.name; this.spec = S; this.paint = o.paint; if (o.color !== undefined) this.color = o.color;
    this.bodyTilt.add(hero.body);
    this.wheels = o.wheels; for (const w of o.wheels) { this.root.add(w.pivot); w.pivot.position.copy(w.basePos); w.gy = undefined; w.climb = 0; }
    this.size = { len: I.length, wid: I.width, W: Math.min(I.bus ? 1.3 : 0.94, I.width / 2), END: I.length / 2 - 0.02 };
    this.proxy.scale.set(Math.min(I.bus ? 2.6 : 1.8, I.width - 0.06), I.height - 0.3, I.length - 0.26); this.proxy.position.set(0, I.height / 2 + 0.05, 0);
    this.shadow.scale.set(0.98 * Math.min(I.bus ? 1.5 : 1.08, I.width / 1.84), 1, (0.98 * I.length) / 4.885);
    const v = this.speed; this.drive.use(S, I.hubs); this.impact.use(I, hero.geos, S.m, this.drive.IZ); this.drive.reset(v); this._sus = null; this.tumble?.reset(); this.air = this.high = this.vy = this._climb = this._rise = 0; this.dents.parts = o.parts || null; this.dents.ahead(2); this.dents.sum = o.sum || 0; this.dents.crushed = 0; this.soft.load(o.soft, I.bus); this.broken = o.broken || null; this.bent = o.bent || null;
    this.look = o.look || null; this.harm = o.harm || 0; this.dead = o.dead || false;
    this.headSpots.forEach((sp, i) => { if (sp.parent === this.bodyTilt) this._lampAt(sp, i ? 1 : -1); });
  }
  drop({ hero, wheels }) { for (const o of [hero.body, ...wheels.map((w) => w.pivot)]) { o.removeFromParent(); o.traverse((m) => { if (m.isInstancedMesh) { m.geometry.dispose(); m.dispose(); } }); } }

  _lampAt(sp, side) { const [x, y, z] = this.hero?.lamp || this.spec.lamp; sp.position.set(side * x, y, z); sp.target.position.set(side * x, y - 0.5, z + 20); sp.color.copy(lampColor(this.model)); }

  teleport(x, z, yaw, y) {
    const gy = this.physics.groundHeight(x, z, y);
    this.root.position.set(x, gy, z);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    this._sus = null; this.tumble?.reset(); this.air = this.high = this.vy = this._climb = this._rise = 0;
    this.vx = this.vz = this.angVel = this.speed = this.steer = 0;
    this.mend();
    this.reset();
  }

  // as good as new: the sheet metal, the lamps, the engine
  mend() {
    if (this.dead && this.hero) for (const o of [...this.hero.body.children, ...this.wheels.map((w) => w.pivot)]) { o.visible = true; o.traverse((m) => { if (m.userData.was) { m.material = m.userData.was; m.userData.was = null; } }); }      // was burnt out (blast.js)
    this.dents.mend(); this.soft.mend(); this.broken = null; this.bent = null; this.look = null; this.hero?.dirty(0.3); this.harm = 0; this.dead = false; this.wear?.mend(); }

  // v m/s: with the wheels and the gearbox already at that speed
  reset(v = 0) { this.drive.reset(v); this._rev = false; }
  get gear() { return this.drive.gear; }
  get rpm() { return this.drive.rpm; }

  setActive(on) {
    this.active = on;
  }

  setEveningMode(on) {
    this.lightsOn = on;
    for (const sp of this.headSpots) {
      sp.visible = steadyLamps.on || on;
      sp.intensity = on ? POWER : 0;
    }
  }

  // The two lamps shine from what the player rides: `host` is the bike's body, null the car. A parked car is dark. They stay
  // `visible` at zero: a changed number of lights makes three.js rebuild every shader.
  rideLights(host, off) {
    const to = host || this.bodyTilt, power = this.lightsOn && !off && !this.dead ? POWER : 0;
    this._parked = Boolean(host || off);
    this.headSpots.forEach((sp, i) => {
      const dead = !host && this.broken?.[i];
      sp.intensity = dead ? (Math.random() < 0.04 ? power * 0.4 : 0) : power;   // a loose contact still sparks now and then
      const at = host?.userData.lamp || null;
      if (sp.parent === to && sp.userData.at === at) return;
      const x = (i ? 1 : -1) * 0.12, [, ly, lz] = at || [0, 0.95, 0.85];
      to.add(sp, sp.target); sp.userData.at = at; if (host) sp.color.copy(lampColor(host.userData.kind || 'scooter'));
      if (!host) { this._lampAt(sp, i ? 1 : -1); return; }
      sp.position.set(x, ly, lz);
      sp.target.position.set(x * 4, ly - 0.55, 22);
    });
  }

  toggleLights() {
    this.lightsOn = !this.lightsOn;
    for (const sp of this.headSpots) {
      sp.visible = steadyLamps.on || this.lightsOn;
      sp.intensity = this.lightsOn ? POWER : 0;
    }
    return this.lightsOn;
  }

  getSpeedKmh() {
    return this.speed * 3.6;
  }

  // Four wheels on the real surface, the body on springs over them: y (m), p pitch, r roll (rad) and their rates.
  // Returns the height of the car's origin.
  _suspension(dt, x, z, fx, fz, rx, rz) {
    const ph = this.physics, py = this.root.position.y, step = Math.min(dt, 0.05), n = Math.max(1, Math.ceil(step / 0.009)), h = step / n; let mean = 0, k = 0;
    for (const w of this.wheels) {
      const { x: a, z: b } = w.basePos, X = x + rx * a + fx * b, Z = z + rz * a + fz * b;
      // a tyre bridges what is shorter than its footprint
      const l = this.drive.w[k++]?.loose || 0, t = (ph.surface(X - fx * 0.13, Z - fz * 0.13, py) + ph.surface(X, Z, py) * 2 + ph.surface(X + fx * 0.13, Z + fz * 0.13, py)) / 4 + (l > 0.3 ? humps(X, Z) * 1.3 * l : 0);
      w.gy = w.gy === undefined || !this._sus ? t : lerp(w.gy, t, 1 - Math.exp(-45 * dt));
      mean += w.gy / this.wheels.length;
    }
    if (!this.wheels.length) mean = ph.groundHeight(x, z, py);
    const s = this._sus ??= { y: mean, vy: 0, p: 0, vp: 0, r: 0, vr: 0 };
    let P = 0, R = 0, L = 0, T = 0;
    for (const w of this.wheels) { const { x: a, z: b } = w.basePos; P -= (w.gy - mean) * b; L += b * b; R += (w.gy - mean) * a; T += a * a; }
    P = L ? P / L : 0; R = T ? R / T : 0;
    this.shadow?.rotation.set(P, 0, R);
    P += clamp(P * 0.7, -0.012, 0.012); R += clamp(R * 0.7, -0.012, 0.012);   // a little more than life, but the body never leaves the wheels on a kerb
    const S = this.spec, K = S.ride, D = Math.sqrt(K) * (K > 1.2 ? 1.35 : 1);
    P -= clamp(this.drive.ax * S.dive, -0.055, 0.055); R += clamp(this.drive.ay * S.roll, -0.09, 0.09);   // squat, dive and roll: soft springs lean, a sports car hardly does
    const was = s.vy;
    for (let i = 0; i < n; i++) {          // 1.5 Hz ride, 1.8 Hz pitch and roll, a third of critical damping
      s.vy += ((mean - s.y) * 89 * K - s.vy * 4.2 * D) * h; s.y += s.vy * h;
      s.vp += ((P - s.p) * 128 * K - s.vp * 7 * D) * h; s.p += s.vp * h;
      s.vr += ((R - s.r) * 128 * K - s.vr * 7 * D) * h; s.r += s.vr * h;
    }
    const off = clamp(s.y - mean, -0.075, 0.09); if (off !== s.y - mean) { s.y = mean + off; s.vy *= 0.4; }   // bump stops
    // how hard it knocks, for the camera and the tyres
    this.jolt = Math.max((this.jolt || 0) * Math.exp(-9 * dt), Math.abs(s.vy - was) / Math.max(dt, 0.004) * 0.035 + (Math.abs(s.vp) + Math.abs(s.vr)) * 0.10);
    if (this.active && this.jolt > 0.025 && this.speed > 1.5) this.onJolt?.(this.jolt);
    return mean;
  }

  // ---- in the air. What was going up goes on up; the tyres hold nothing until they are down again (stunts.js)
  _ground(dt, pos, gy) {
    const v = (gy - (this._gy ?? gy)) / Math.max(dt, 1e-3); this._gy = gy;
    const up = this._climb || 0;
    if (this._sus && this.speed > 5 && pos.y - gy > (up > 1 && v < -4 ? 0.08 : 0.3)) {      // the edge of something: the ground is gone from under the front wheels, what was climbing goes on up
      this.vy = clamp(Math.max(up, this._rise || 0), -1, this.speed * 0.5); this._rise = 0; this.air = 1e-4; this.high = 0; this._from = [pos.x, pos.z]; this.onFly?.(); return;
    }
    this._climb = lerp(up, v, 1 - Math.exp(-26 * dt)); this._rise = Math.max(this._climb, (this._rise || 0) - 30 * dt); pos.y = lerp(pos.y, gy, 1 - Math.exp(-(16 + 12 * Math.min(4, Math.max(0, up))) * dt));
  }
  _coast(dt, fx, fz) { this.yaw += this.angVel * dt; for (const w of this.drive.w) { w.slide = 0; w.loose = 0; w.mud = w.soil = 0; } this.drive.ax = this.drive.ay = 0; this.drive.skid = 0; return this.vx * fx + this.vz * fz; }
  _fly(dt, pos, fx, fz, rx, rz) {
    const ph = this.physics, s = this._sus; let g = -1e9, mean = 0, n = 0; this.air += dt; this.vy -= 9.81 * dt; pos.y += this.vy * dt;
    // every wheel hangs on its spring, tilted with the body
    for (const w of this.wheels) { const { x: a, z: b } = w.basePos, h = ph.surface(pos.x + rx * a + fx * b, pos.z + rz * a + fz * b, pos.y); g = Math.max(g, h); mean += h; n++; w.gy = pos.y - 0.10 - s.p * b; }
    mean = n ? mean / n : ph.groundHeight(pos.x, pos.z, pos.y); if (!n) g = mean; this.high = pos.y - mean;
    const spd = Math.max(4, Math.hypot(this.vx, this.vz)); s.p += (-Math.atan2(this.vy, spd) * 0.55 - s.p) * (1 - Math.exp(-2.1 * dt)); s.r *= Math.exp(-0.8 * dt); s.vp = s.vr = s.vy = 0; s.y = pos.y + 0.03; this.jolt = 0;
    if (this.shadow) this.shadow.position.y = 0.025 - this.high;
    if (this.vy > 0 || pos.y > (g + mean) / 2) return pos.y;
    const v = -this.vy, T = this.air, d = Math.hypot(pos.x - this._from[0], pos.z - this._from[1]); pos.y = mean; this._gy = mean; this._climb = 0; this.air = 0; this.high = 0; if (this.shadow) this.shadow.position.y = 0.025; for (const w of this.wheels) w.gy = undefined;
    s.y = mean + 0.05; s.vy = -Math.min(4.5, v) * 0.9; this.jolt = v * 0.10; this.vx *= 1 - Math.min(0.12, v * 0.012); this.vz *= 1 - Math.min(0.12, v * 0.012); this.onLand?.(v, T, d); this.soft.land(v); this.tumble?.land(v, T); return mean;
  }

  // Wheels against kerbs. Climbing 15 cm takes about 0.7 of what the wheel carries for a quarter of a metre: from a standstill the
  // engine needs full throttle, a rolling car loses speed, a fast one takes a blow. Sideways the rim hits it and the kerb holds.
  // Returns the hardest blow of this step, m/s.
  _kerbs(dt) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), W = this.spec.m * 9.81 / 4; let hard = 0, trip = 0; const vl = this.vx * c - this.vz * s;
    for (const w of this.wheels) {
      const { x: a, z: b } = w.basePos, ox = c * a + s * b, oz = -s * a + c * b;
      const k = kerb(this.physics, this.root.position.x + ox, this.root.position.z + oz, this.vx + this.angVel * oz, this.vz - this.angVel * ox, this.root.position.y);
      if (!k) { w.climb = 0; continue; }
      const h = Math.min(1.3, k.step / 0.15), side = (c * k.nx - s * k.nz) ** 2;
      let dv = (W * h * (0.68 + 3.2 * side) * dt) / this.spec.m;
      if (!w.climb) {
        dv += k.vn * h * (0.035 + 0.3 * side); hard = Math.max(hard, k.vn * h * (0.22 + 0.6 * side));
        const nr = c * k.nx - s * k.nz; if (k.step > 0.09 && nr * vl < 0) trip = Math.max(trip, Math.min(Math.abs(vl), k.vn) * Math.abs(nr));      // it was sliding sideways: the kerb trips it (tumble.js)
      }
      w.climb = 0.12;
      dv = Math.min(dv, k.vn);
      this.vx += k.nx * dv; this.vz += k.nz * dv;
      this.angVel = clamp(this.angVel + (dv * (oz * k.nx - ox * k.nz)) / 2.1, -5.5, 5.5);
    }
    if (trip) this.tumble?.trip(trip, Math.sign(vl));
    return hard;
  }

  // Earth sticks to the body: mud quickly, dust slowly; rain washes it off again
  _soil(dt) {
    const L = this.look ??= { dirt: 0.3, was: 0.3 }; let g = 0; for (const w of this.drive.w) g += ((w.mud || 0) * 0.030 + (w.soil || 0) * 0.008 + (w.grass || 0) * 0.002) * Math.min(1, this.speed / 7 + w.slide * 0.3);
    L.dirt = clamp(L.dirt + g * dt - (this.wet > 0.5 && !g ? 0.002 * dt * Math.min(1, this.speed / 10) : 0), 0.12, 1);
    if (Math.abs(L.dirt - L.was) > 0.012) { L.was = L.dirt; this.hero?.dirty(L.dirt); }
  }

  // A blow threw the body: it dives on its nose or rolls to the side before the wheels catch it. m/s, to the front and to the left
  jarred(ahead, left) {
    const s = this._sus; if (!s) return;
    s.vp = clamp(s.vp - ahead * 0.10, -1.7, 1.7); s.vr = clamp(s.vr + left * 0.13, -1.9, 1.9); s.vy += Math.min(0.5, Math.hypot(ahead, left) * 0.05);
  }

  // The bodywork at the place of the touch (lx left, lz ahead). v: closing speed, took: what the car lost, rub: how fast the metal slides along
  hurt(lx, lz, nx, nz, x, z, v, took, rub) {
    const dent = this.dents.hit(lx, lz, nx, nz, took + v * 0.12);
    if (dent) {
      if (took > 5 && dent.ahead > 1.4) { const b = this.broken ??= [0, 0]; if (dent.left > -0.35) b[1] = 1; if (dent.left < 0.35) b[0] = 1; }   // a hard blow on a front corner puts its lamp out
      // after a real crash the body sits crooked on its springs
      if (dent.hard > 0.2) { const b = this.bent ??= { p: 0, r: 0 }; if (Math.abs(dent.ahead) > 1) b.p = clamp(b.p + Math.sign(dent.ahead) * dent.hard * 0.024, -0.036, 0.036); if (Math.abs(dent.left) > 0.4) b.r = clamp(b.r - Math.sign(dent.left) * dent.hard * 0.03, -0.05, 0.05); }
      this.onDent?.(dent, took); if (this.active) rumble(clamp(took / 14, 0.25, 1), 120 + took * 14);
    }
    if (rub > 2.5 || !dent) this.rub = { x, z, v: Math.max(rub, v) };
  }

  update(dt, keys) {
    let thr = 0, rev = 0, steerIn = 0, hand = false, foot = false;
    if (this.active) {
      thr = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
      rev = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
      steerIn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      // a stick or a trigger says how far: the wheel and the pedals follow it, the keys are all or nothing
      if (analog.steer !== null) steerIn = analog.steer;
      if (analog.thr !== null) thr = Math.max(thr, analog.thr);
      if (analog.brk !== null) rev = Math.max(rev, analog.brk);
      if (MOBILE) foot = keys.has('Space'); else hand = keys.has('Space');      // «Тормоз» on a phone is the pedal: the handbrake took 45 m from 60 km/h and spun the car round
    }
    this.throttle = thr;

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), here = this.root.position;
    const vWas = this.vx * fx + this.vz * fz;
    // one key brakes, then reverses; the other the other way round
    if (thr && vWas > -0.8) this._rev = false; else if (rev && vWas < 0.8) this._rev = true;
    const back = this._rev, gas = back ? rev : thr, stop = back ? thr : rev, idle = !this.active || (!gas && !stop && Math.abs(vWas) < 0.6);
    const inp = this._inp ??= {};
    inp.thr = gas && !foot && !this.dead ? gas * (1 - 0.55 * clamp((this.harm - 70) / 30, 0, 1)) : 0;   // a beaten engine pulls worse
    inp.brk = foot ? 1 : stop ? Math.max(0.25, stop) : idle ? 0.4 : 0; inp.hand = hand; inp.dir = back ? -1 : 1; inp.steer = steerIn; inp.fine = this.active && analog.steer !== null;
    const lamp = stop || foot ? 1 : 0;
    const slope = this.active && (gas || this.speed > 0.4) ? grade(here.x, here.z, fx, fz) : 0;
    const over = this.tumble?.on;      // on its side or roof: the tyres hold nothing
    const newVFwd = this.air || over ? this._coast(dt, fx, fz) : this.drive.step(this, dt, inp, slope + Math.min(0.05, (this.jolt || 0) * 0.4) * clamp(vWas, -1, 1), !this.physics.relief || this.physics.relief(here.x, here.z) === null);
    this.engineForce = gas ? this.drive.torque * 12 : 0;

    const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw);
    const nrx = nfz, nrz = -nfx;

    // Step + contacts, by the outline of this very car (impact.js): a corner hit turns it, a graze only rubs, a lighter one is thrown aside
    const pos = this.root.position; let impactAmt = this.air || over ? 0 : this._kerbs(dt);
    this.rub = null; this.dents.step(dt); this.soft.step(dt);
    const H = this.impact.hull, bits = Math.max(1, Math.ceil((this.speed * dt) / 0.5));     // at 300 km/h a frame is two metres long: no wall is skipped
    for (let i = 0; i < bits; i++) {
      pos.x += (this.vx * dt) / bits;
      pos.z += (this.vz * dt) / bits;
      impactAmt = Math.max(impactAmt, this.impact.solve(this.physics, this.life, this.loose));
    }
    if (this.life?.walkers && H && this.speed > 0.3 && !(this.high > 1.4)) for (const o of [H.f - H.w, 0, H.b + H.w]) {
      const d = this.life.walkers(pos.x + Math.sin(this.yaw) * o, pos.z + Math.cos(this.yaw) * o, H.w, this.vx, this.vz, pos.y);
      if (d.hit) impactAmt = Math.max(impactAmt, d.impact);
      if (d.knocked) { const k = (this.spec.m / (this.spec.m + 70)) ** d.knocked; this.vx *= k; this.vz *= k; }
    }
    if (impactAmt > 2.2) {
      this._onImpact.forEach((fn) => fn(impactAmt));
    }
    const gy = this.air ? this._fly(dt, pos, nfx, nfz, nrx, nrz) : this._suspension(dt, pos.x, pos.z, nfx, nfz, nrx, nrz);
    this.offroad = this.drive.earth > 0.35;              // on grass or earth
    if (!this.air) this._ground(dt, pos, gy);
    this.tumble?.step(dt);
    this.root.rotation.y = this.yaw;

    this.speed = Math.hypot(this.vx, this.vz);
    const lights = (this.lightsOn || this.shared.uNight.value > 0.35) && !this._parked;
    // The indicator goes on by itself in a turn taken slowly and a while after it, both blink on a car that will go no further,
    // and the white lamps at the back say that it is going backwards.
    const hs = this.drive.hands || 0;
    if (this.active && this.speed < 13 && Math.abs(hs) > 0.45) { this._sig = Math.sign(hs); this._sigT = 0.9; } else if ((this._sigT = (this._sigT || 0) - dt) <= 0) this._sig = 0;
    const tick = performance.now() % 720 < 390 ? 1 : 0, both = this.dead && this.active ? tick : 0;
    this.hero?.light(lights ? 1 : 0, (lamp > 0.1 ? 1 : lights ? 0.28 : 0) + (this.active && back && !this.dead ? 2 : 0), both || (this._sig > 0 ? tick : 0), both || (this._sig < 0 ? tick : 0));

    this.bodyTilt.rotation.x = this._sus.p + (this.bent?.p || 0);
    const phi = this.tumble?.phi || 0, up = this.tumble?.lift || 0, sp = Math.sin(phi), cp = Math.cos(phi);
    this.bodyTilt.rotation.z = this._sus.r + (this.bent?.r || 0) + phi;
    this.bodyTilt.position.y = this._sus.y - this.root.position.y + up;

    // Wheel spin & steer
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      this._spin[i] += this.drive.w[i].om * dt;
      w.pivot.rotation.order = 'ZYX';      // the roll of a car going over (tumble.js) is the outermost turn
      w.pivot.rotation.z = phi;
      w.pivot.rotation.y = (w.front ? this.steer : 0) + (w.oyaw || 0);
      w.pivot.rotation.x = this._spin[i];
      const wy = w.basePos.y + clamp(w.gy - this.root.position.y, this.air ? -0.9 : -0.16, this.air ? 0.9 : 0.16) - (this.flat?.[i] ? 0.045 : 0);      // a cut tyre: on the rim
      const bx = w.basePos.x + (w.ox || 0);      // a bent bus carries its wheels with it
      w.pivot.position.x = bx * cp - wy * sp; w.pivot.position.y = phi ? bx * sp + wy * cp + up : wy; if (w.oz !== undefined) w.pivot.position.z = w.basePos.z + w.oz;
    }

    // rubber: dark on dry asphalt, faint in the wet, a scrape through snow
    const rub = this.speed > 0.5 || this.drive.skid > 1 ? lerp(lerp(0.62, 0.2, clamp(this.wet * 1.4 - 0.3, 0, 1)), 0.3, clamp(this.snow * 1.5, 0, 1)) : 0;
    this.wheels.forEach((w, i) => {
      const D = this.drive.w[i], { x, z } = w.basePos, soil = this.snow < 0.3 ? clamp((D.loose - 0.25) * 2, 0, 1) : 0;
      // on earth every wheel leaves a track, a sliding one digs a rut
      const a = soil > 0.3 ? (this.speed > 0.5 || D.slide > 1 ? clamp(0.10 + 0.22 * (D.mud || 0) + 0.12 * (D.soil || 0) + D.slide * 0.09, 0, 0.72) : 0) : clamp((D.slide - 1.2) / 5, 0, 1) * rub;
      this.skids.mark(i, pos.x + nrx * x + nfx * z, w.gy || 0, pos.z + nrz * x + nfz * z, this.vx, this.vz, a, soil);
    });
    this._soil(dt);
  }
}
