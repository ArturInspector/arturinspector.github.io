import { MOBILE } from './touch.js';
import { grade, lifted } from './terrain.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CAR_CFG, clamp, lerp } from './config.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { heroCar } from './fleet.js';
import { kerb } from './chassis.js';
import { Drive } from './drive.js';
import { Skids } from './skids.js';
import { getCarShadowParts } from './cars.js';

// The player's Camry XV70: keys -> pedals, body on its springs, contacts, lights, spray. How it moves is in drive.js.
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

    this.wheels = [];     // { pivot, basePos, spin }
    this.headSpots = [];
    this.drive = new Drive();
    this.skids = new Skids(scene);
    this._rev = false;
    this._spin = [0, 0, 0, 0];
    this._onImpact = [];
  }

  onImpact(fn) { this._onImpact.push(fn); }
  setLife(life) { this.life = life; }

  async setup(spawn) {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(new DRACOLoader().setDecoderPath('/three/examples/jsm/libs/draco/gltf/'));
    const hero = this.hero = await heroCar(loader, this.shared, 'camry70', new THREE.Color().setRGB(0.70, 0.72, 0.74, THREE.SRGBColorSpace), [0.3, 0.45, 7, 0]);
    this.bodyTilt.add(hero.body);

    // Low-poly 12-tri shadow caster proxy for player Camry
    const shProxy = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 1.18, 4.62),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
    );
    shProxy.position.set(0, 0.78, 0);
    shProxy.castShadow = true;
    this.bodyTilt.add(shProxy);

    for (const pivot of hero.wheels) {
      const lp = pivot.position.clone();
      this.root.add(pivot);
      this.wheels.push({ pivot, basePos: lp, front: lp.z > 0, left: lp.x > 0 });
    }

    // Tight dark contact shadow AO flush under rocker panels & tires
    const sh = getCarShadowParts();
    const shadow = new THREE.Mesh(sh.geo, sh.mat);
    shadow.position.y = 0.025;
    shadow.scale.set(0.98, 1, 0.98);
    this.shadow = shadow;
    this.root.add(shadow);

    for (const sx of [-1, 1]) {
      const sp = new THREE.SpotLight(0xfff1d6, 0, 55, Math.PI / 5.5, 0.45, 1.2);
      sp.position.set(sx * 0.68, 0.74, 2.35);
      const tgt = new THREE.Object3D();
      tgt.position.set(sx * 0.68, 0.15, 22);
      this.bodyTilt.add(tgt);
      sp.target = tgt;
      sp.visible = false;
      this.bodyTilt.add(sp);
      this.headSpots.push(sp);
    }

    // Lightweight GPU snow-spray ring buffer behind rear wheels when driving/drifting in snow
    const spN = 64;
    this._sprayPos = new Float32Array(spN * 3);
    this._sprayVel = new Float32Array(spN * 3);
    this._sprayLife = new Float32Array(spN);
    this._sprayIdx = 0;
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(this._sprayPos, 3));
    const spMat = lifted(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(240.0 / max(1.0, -mv.z), 3.0, 22.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          gl_FragColor = vec4(0.88, 0.91, 0.96, smoothstep(0.5, 0.05, r) * 0.42);
        }
      `,
    }));
    this._spray = new THREE.Points(spGeo, spMat);
    this._spray.frustumCulled = false;
    this._spray.visible = false;
    this.scene.add(this._spray);

    this.teleport(spawn.car_x, spawn.car_z, spawn.yaw);
  }

  teleport(x, z, yaw, y) {
    const gy = this.physics.groundHeight(x, z, y);
    this.root.position.set(x, gy, z);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    this._sus = null;
    this.vx = this.vz = this.angVel = this.speed = this.steer = 0;
    this.reset();
  }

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
      sp.visible = on;
      sp.intensity = on ? 65 : 0;
    }
  }

  // The two lamps shine from what the player rides: `host` is the bike's body, null the car. A parked car is dark. They stay
  // `visible` at zero: a changed number of lights makes three.js rebuild every shader.
  rideLights(host, off) {
    const to = host || this.bodyTilt, power = this.lightsOn && !off ? 60 : 0;
    this._parked = Boolean(host || off);
    this.headSpots.forEach((sp, i) => {
      sp.intensity = power;
      if (sp.parent === to) return;
      const x = (i ? 1 : -1) * (host ? 0.12 : 0.68);
      to.add(sp, sp.target);
      sp.position.set(x, host ? 0.95 : 0.74, host ? 0.85 : 2.35);
      sp.target.position.set(x * (host ? 4 : 1), 0.15, 22);
    });
  }

  toggleLights() {
    this.lightsOn = !this.lightsOn;
    for (const sp of this.headSpots) {
      sp.visible = this.lightsOn;
      sp.intensity = this.lightsOn ? 65 : 0;
    }
    return this.lightsOn;
  }

  getSpeedKmh() {
    return this.speed * 3.6;
  }

  // Four wheels on the real surface, the body on springs over them: y (m), p pitch, r roll (rad) and their rates.
  // Returns the height of the car's origin.
  _suspension(dt, x, z, fx, fz, rx, rz) {
    const ph = this.physics, py = this.root.position.y, step = Math.min(dt, 0.05), n = Math.max(1, Math.ceil(step / 0.009)), h = step / n; let mean = 0;
    for (const w of this.wheels) {
      const { x: a, z: b } = w.basePos, X = x + rx * a + fx * b, Z = z + rz * a + fz * b;
      // a tyre bridges what is shorter than its footprint
      const t = (ph.surface(X - fx * 0.13, Z - fz * 0.13, py) + ph.surface(X, Z, py) * 2 + ph.surface(X + fx * 0.13, Z + fz * 0.13, py)) / 4;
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
    P -= clamp(this.drive.ax * 0.0046, -0.05, 0.05); R += clamp(this.drive.ay * 0.0075, -0.08, 0.08);   // squat, dive and roll of soft springs
    const was = s.vy;
    for (let i = 0; i < n; i++) {          // 1.5 Hz ride, 1.8 Hz pitch and roll, a third of critical damping
      s.vy += ((mean - s.y) * 89 - s.vy * 4.2) * h; s.y += s.vy * h;
      s.vp += ((P - s.p) * 128 - s.vp * 7) * h; s.p += s.vp * h;
      s.vr += ((R - s.r) * 128 - s.vr * 7) * h; s.r += s.vr * h;
    }
    const off = clamp(s.y - mean, -0.075, 0.09); if (off !== s.y - mean) { s.y = mean + off; s.vy *= 0.4; }   // bump stops
    // how hard it knocks, for the camera and the tyres
    this.jolt = Math.max((this.jolt || 0) * Math.exp(-9 * dt), Math.abs(s.vy - was) / Math.max(dt, 0.004) * 0.035 + (Math.abs(s.vp) + Math.abs(s.vr)) * 0.10);
    if (this.active && this.jolt > 0.025 && this.speed > 1.5) this.onJolt?.(this.jolt);
    return mean;
  }

  // Wheels against kerbs. Climbing 15 cm takes about 0.7 of what the wheel carries for a quarter of a metre: from a standstill the
  // engine needs full throttle, a rolling car loses speed, a fast one takes a blow. Sideways the rim hits it and the kerb holds.
  // Returns the hardest blow of this step, m/s.
  _kerbs(dt) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), W = CAR_CFG.mass * 9.81 / 4; let hard = 0;
    for (const w of this.wheels) {
      const { x: a, z: b } = w.basePos, ox = c * a + s * b, oz = -s * a + c * b;
      const k = kerb(this.physics, this.root.position.x + ox, this.root.position.z + oz, this.vx + this.angVel * oz, this.vz - this.angVel * ox, this.root.position.y);
      if (!k) { w.climb = 0; continue; }
      const h = Math.min(1.3, k.step / 0.15), side = (c * k.nx - s * k.nz) ** 2;
      let dv = (W * h * (0.68 + 3.2 * side) * dt) / CAR_CFG.mass;
      if (!w.climb) { dv += k.vn * h * (0.035 + 0.3 * side); hard = Math.max(hard, k.vn * h * (0.22 + 0.6 * side)); }
      w.climb = 0.12;
      dv = Math.min(dv, k.vn);
      this.vx += k.nx * dv; this.vz += k.nz * dv;
      this.angVel = clamp(this.angVel + (dv * (oz * k.nx - ox * k.nz)) / 2.1, -3.5, 3.5);
    }
    return hard;
  }

  // Contact at `o` metres ahead of the centre, pushed out by (dx, dz). Returns the closing speed.
  _contact(o, dx, dz, bounce) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-5) return 0;
    const K2 = 2.1;   // yaw inertia / mass
    const nx = dx / l, nz = dz / l;
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const rn = rx * nx + rz * nz, arm = rn * o;
    const eff = 1 + (arm * arm) / K2;
    this.root.position.x += dx;
    this.root.position.z += dz;
    this.yaw += clamp((l * arm) / (K2 + o * o), -0.03, 0.03);
    const pvx = this.vx + this.angVel * o * rx, pvz = this.vz + this.angVel * o * rz;
    const vn = pvx * nx + pvz * nz;
    if (vn >= 0) return 0;
    const J = (-(1.12 + bounce) * vn) / eff;
    const vt = -pvx * nz + pvz * nx;
    const Jt = clamp(-vt, -0.3 * J, 0.3 * J);
    this.vx += J * nx - Jt * nz;
    this.vz += J * nz + Jt * nx;
    this.angVel = clamp(this.angVel + (J * arm) / K2, -3.5, 3.5);
    return -vn;
  }

  update(dt, keys) {
    let thr = 0, rev = 0, steerIn = 0, hand = false, foot = false;
    if (this.active) {
      thr = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
      rev = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
      steerIn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      if (MOBILE) foot = keys.has('Space'); else hand = keys.has('Space');      // «Тормоз» on a phone is the pedal: the handbrake took 45 m from 60 km/h and spun the car round
    }
    this.throttle = thr;

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), here = this.root.position;
    const vWas = this.vx * fx + this.vz * fz;
    // one key brakes, then reverses; the other the other way round
    if (thr && vWas > -0.8) this._rev = false; else if (rev && vWas < 0.8) this._rev = true;
    const back = this._rev, gas = back ? rev : thr, stop = back ? thr : rev, idle = !this.active || (!gas && !stop && Math.abs(vWas) < 0.6);
    const inp = this._inp ??= {};
    inp.thr = gas && !foot ? 1 : 0; inp.brk = stop || foot ? 1 : idle ? 0.4 : 0; inp.hand = hand; inp.dir = back ? -1 : 1; inp.steer = steerIn;
    const lamp = stop || foot ? 1 : 0;
    const slope = this.active && (gas || this.speed > 0.4) ? grade(here.x, here.z, fx, fz) : 0;
    const newVFwd = this.drive.step(this, dt, inp, slope + Math.min(0.05, (this.jolt || 0) * 0.4) * clamp(vWas, -1, 1), !this.physics.relief || this.physics.relief(here.x, here.z) === null);
    this.engineForce = gas ? this.drive.torque * 12 : 0;

    const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw);
    const nrx = nfz, nrz = -nfx;

    // Step + contacts. Three circles along the body (nose, middle, tail) instead of one in the centre;
    // every contact is an impulse at that point, so a corner hit turns the car and a graze only rubs.
    const pos = this.root.position, blow = this._kerbs(dt);
    pos.x += this.vx * dt;
    pos.z += this.vz * dt;
    let impactAmt = blow;
    for (const o of [1.5, -1.5, 0]) {
      const px = pos.x + Math.sin(this.yaw) * o, pz = pos.z + Math.cos(this.yaw) * o;
      const col = this.physics.resolveCircle(px, pz, 0.92, pos.y);
      if (col.hit) impactAmt = Math.max(impactAmt, this._contact(o, col.x - px, col.z - pz, 0));
      if (this.life) {
        const qx = pos.x + Math.sin(this.yaw) * o, qz = pos.z + Math.cos(this.yaw) * o;
        const d = this.life.resolveDynamic(qx, qz, 0.92, this.vx, this.vz, true, pos.y);
        if (d.hit) { this._contact(o, d.x - qx, d.z - qz, 0.1); impactAmt = Math.max(impactAmt, d.impact); }
      }
    }
    if (impactAmt > 2.2) {
      this._onImpact.forEach((fn) => fn(impactAmt));
    }
    const gy = this._suspension(dt, pos.x, pos.z, nfx, nfz, nrx, nrz);
    this.offroad = this.physics.groundHeight(pos.x, pos.z, pos.y) > 0.05;   // the block itself, not a ridge of mud on the driveway
    pos.y = lerp(pos.y, gy, 1 - Math.exp(-16 * dt));
    this.root.rotation.y = this.yaw;

    this.speed = Math.hypot(this.vx, this.vz);
    const lights = (this.lightsOn || this.shared.uNight.value > 0.35) && !this._parked;
    this.hero?.light(lights ? 1 : 0, lamp > 0.1 ? 1 : lights ? 0.28 : 0, 0, 0);

    this.bodyTilt.rotation.x = this._sus.p;
    this.bodyTilt.rotation.z = this._sus.r;
    this.bodyTilt.position.y = this._sus.y - this.root.position.y;

    // Wheel spin & steer
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      this._spin[i] += this.drive.w[i].om * dt;
      w.pivot.rotation.order = 'YXZ';
      w.pivot.rotation.y = w.front ? this.steer : 0;
      w.pivot.rotation.x = this._spin[i];
      w.pivot.position.y = w.basePos.y + clamp(w.gy - this.root.position.y, -0.16, 0.16);
    }

    // rubber: dark on dry asphalt, faint in the wet, a scrape through snow
    const rub = this.speed > 0.5 || this.drive.skid > 1 ? lerp(lerp(0.62, 0.2, clamp(this.wet * 1.4 - 0.3, 0, 1)), 0.3, clamp(this.snow * 1.5, 0, 1)) : 0;
    this.wheels.forEach((w, i) => {
      const a = w.gy > 0.05 ? 0 : clamp((this.drive.w[i].slide - 1.2) / 5, 0, 1) * rub, { x, z } = w.basePos;
      this.skids.mark(i, pos.x + nrx * x + nfx * z, w.gy || 0, pos.z + nrz * x + nfz * z, this.vx, this.vz, a);
    });

    // Rear-wheel snow/rain tire spray + cold tailpipe exhaust vapor
    if (this._spray) {
      const emitWheel = (this.snow > 0.25 && this.speed > 3.5) || (this.wet > 0.35 && this.speed > 5.0);
      const emitExh = (this.snow > 0.1 || (this.shared?.uSmog?.value || 0) > 0.25) && this.active && this.speed < 9.0;
      if (emitWheel || emitExh) {
        this._spray.visible = true;
        if (emitWheel) {
          for (const sx of [-0.76, 0.76]) {
            const i = this._sprayIdx % this._sprayLife.length;
            this._sprayIdx++;
            this._sprayPos[i * 3] = this.root.position.x + nrx * sx - nfx * 1.45;
            this._sprayPos[i * 3 + 1] = this.root.position.y + 0.24;
            this._sprayPos[i * 3 + 2] = this.root.position.z + nrz * sx - nfz * 1.45;
            this._sprayVel[i * 3] = -nfx * (1.2 + Math.random() * 1.5) + (Math.random() - 0.5) * 1.3;
            this._sprayVel[i * 3 + 1] = 0.7 + Math.random() * 1.2;
            this._sprayVel[i * 3 + 2] = -nfz * (1.2 + Math.random() * 1.5) + (Math.random() - 0.5) * 1.3;
            this._sprayLife[i] = 0.55;
          }
        }
        if (emitExh && Math.random() < 0.45) {
          const i = this._sprayIdx % this._sprayLife.length;
          this._sprayIdx++;
          this._sprayPos[i * 3] = this.root.position.x - nrx * 0.46 - nfx * 2.38;
          this._sprayPos[i * 3 + 1] = this.root.position.y + 0.30;
          this._sprayPos[i * 3 + 2] = this.root.position.z - nrz * 0.46 - nfz * 2.38;
          this._sprayVel[i * 3] = -nfx * 0.8 + (Math.random() - 0.5) * 0.3;
          this._sprayVel[i * 3 + 1] = 0.55 + Math.random() * 0.45;
          this._sprayVel[i * 3 + 2] = -nfz * 0.8 + (Math.random() - 0.5) * 0.3;
          this._sprayLife[i] = 0.85;
        }
      }
      if (this._spray.visible) {
        let alive = 0;
        for (let i = 0; i < this._sprayLife.length; i++) {
          if (this._sprayLife[i] <= 0) { this._sprayPos[i * 3 + 1] = -999; continue; }
          alive++;
          this._sprayLife[i] -= dt;
          this._sprayPos[i * 3] += this._sprayVel[i * 3] * dt;
          this._sprayPos[i * 3 + 1] += this._sprayVel[i * 3 + 1] * dt;
          this._sprayPos[i * 3 + 2] += this._sprayVel[i * 3 + 2] * dt;
          this._sprayVel[i * 3 + 1] -= (emitExh && !emitWheel ? 0.25 : 1.8) * dt;
        }
        this._spray.geometry.attributes.position.needsUpdate = true;
        if (!alive && !emitWheel && !emitExh) this._spray.visible = false;
      }
    }
  }
}
