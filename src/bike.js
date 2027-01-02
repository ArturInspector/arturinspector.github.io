import { grade } from './terrain.js';
import { Ride } from './ride.js';
import { kerb } from './chassis.js';
import { Skids } from './skids.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp } from './config.js';
import { createCarShadowMaterial, createCarLightMaterial } from './shaders.js';
import { heroBike } from './fleet.js';
import { MOTOS } from './motoSpecs.js';
import { tyreOn, humps } from './grip.js';
import { analog } from './pad.js';

const COLUMN = new THREE.Vector3(-0.325, 0.946, 0).normalize();     // of the steering, in the model: leans back

// Grounded Bishkek courier delivery scooter (real GLB with weathered yellow thermal bag,
// buckle straps, reflective tape, disc brake, mirrors — replaces primitive tube stick-bike!).
// The player can take a real motorcycle instead (motoSpecs.js): then the scooter's model is hidden and this one is drawn and ridden.
export class CourierBike {
  constructor(scene, physics, sharedUniforms) {
    this.scene = scene;
    this.physics = physics;
    this.shared = sharedUniforms;

    this.root = new THREE.Group();
    this.root.name = 'CourierBike';
    scene.add(this.root);

    this.tilt = new THREE.Group();
    this.tilt.rotation.order = 'YXZ';
    this.root.add(this.tilt);

    this.position = this.root.position;
    this.yaw = 0;
    this.speed = 0;
    this.steer = 0;
    this.active = false;
    this.snow = 0.0;
    this.wet = 0.15;
    this._lean = 0;
    this.ride = new Ride();
    this.skids = new Skids(scene, 0.045);
    this.model = this.want = 'scooter'; this.spec = MOTOS.scooter; this.moto = null; this.color = 0;
    this.ground = tyreOn({}, null, 0, 0, 0.15);       // what the rear tyre stands on (grip.js)
    this.wheels = [];
    this.bars = null;    // handlebar, fork and mudguard: turn round the steering column
    this._roll = 0;      // speed of the tread: goes on turning when the scooter lies on its side
    this._onImpact = [];
    this._up = [0, 0];

    // Tight dark contact AO directly beneath tires and chassis
    const shGeo = new THREE.PlaneGeometry(0.92, 1.98);
    shGeo.rotateX(-Math.PI * 0.5);
    const sh = new THREE.Mesh(shGeo, createCarShadowMaterial(0.76));
    sh.position.y = 0.022;
    this.root.add(sh); this.shadow = sh;

    // rear light in the evening
    this.tail = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.045).rotateY(Math.PI), createCarLightMaterial([1.0, 0.06, 0.03], true, sharedUniforms));
    this.tail.position.set(0, 0.66, -0.93);
    this.tail.visible = false;
    this.tilt.add(this.tail);

    this._loadScooterModel();
  }

  _loadScooterModel() {
    const loader = new GLTFLoader();
    loader.load(
      '/assets/ready/bishkek_w3_delivery_scooter/bishkek_w3_delivery_scooter_lod1.glb',
      (gltf) => {
        const m = gltf.scene;
        // Blender +X front -> Three.js +Z forward via -PI/2 Y rotation; scale to real courier moped (~1.76m long)
        m.rotation.y = -Math.PI * 0.5;
        m.scale.setScalar(1.14);
        m.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material) {
            o.material.roughness = Math.max(o.material.roughness ?? 0.55, 0.42);
            o.material.envMapIntensity = 1.1;
          }
        });
        // Ground flush at y = 0
        m.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(m);
        if (Number.isFinite(bb.min.y)) m.position.y -= bb.min.y;
        this._wheels(m);
        this.scooter = m; m.visible = !this.moto; this.tilt.add(m);
      },
      undefined,
      (e) => console.warn('Scooter GLB load failed', e),
    );
  }

  // The scooter is one solid mesh: its frozen wheels are cut out and real ones put on the same axles.
  _wheels(m) {
    let mesh = null; m.traverse((o) => { if (o.isMesh) mesh = o; });
    if (!mesh?.geometry.index) return;
    const AXLES = [[0.585, 0.215, 0.187], [-0.49, 0.2, 0.198]], g = mesh.geometry, P = g.attributes.position, I = g.index, keep = [];
    for (let t = 0; t < I.count; t += 3) {
      const id = [I.getX(t), I.getX(t + 1), I.getX(t + 2)];
      const gone = AXLES.some(([x, y, r]) => id.every((i) => { const d = Math.hypot(P.getX(i) - x, P.getY(i) - y); return d < r + 0.012 && Math.abs(P.getZ(i)) < (d > r - 0.06 ? 0.072 : 0.05); }));
      if (!gone) keep.push(...id);
    }
    g.setIndex(keep);
    const rubber = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.9 }), alloy = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.75, side: THREE.DoubleSide });
    for (const [x, y, r] of AXLES) {
      const w = new THREE.Group(), put = (geo, mat) => { const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; w.add(o); return o; };
      const tyre = [[r - 0.062, -0.034], [r - 0.03, -0.046], [r - 0.01, -0.036], [r, -0.012], [r, 0.012], [r - 0.01, 0.036], [r - 0.03, 0.046], [r - 0.062, 0.034]].map((p) => new THREE.Vector2(...p));
      put(new THREE.LatheGeometry(tyre, 36).rotateX(Math.PI / 2), rubber);
      put(new THREE.CylinderGeometry(r - 0.06, r - 0.06, 0.066, 32, 1, true).rotateX(Math.PI / 2), alloy);
      put(new THREE.CylinderGeometry(0.03, 0.03, 0.085, 16).rotateX(Math.PI / 2), alloy);
      put(new THREE.CylinderGeometry(0.075, 0.075, 0.006, 24).rotateX(Math.PI / 2).translate(0, 0, 0.04), alloy);      // brake disc
      for (let k = 0; k < 5; k++) put(new THREE.BoxGeometry(0.026, r - 0.07, 0.03).translate(0, (r - 0.07) / 2 + 0.01, 0).rotateZ(k * Math.PI * 0.4), alloy);
      w.position.set(x, y, 0); w.userData.r = r * m.scale.x; w.userData.y = y; mesh.add(w); this.wheels.push(w);
    }
    this._bars(mesh);
  }

  // Everything that steers is cut out of the solid model too: handlebar with the instruments and mirrors, the legs of the fork,
  // the mudguard and the wheel.
  _bars(mesh) {
    const g = mesh.geometry, P = g.attributes.position, I = g.index.array, mine = [], rest = [], O = [0.31, 0.95];
    for (let t = 0; t < I.length; t += 3) {
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < 3; k++) { x += P.getX(I[t + k]) / 3; y += P.getY(I[t + k]) / 3; z += Math.abs(P.getZ(I[t + k])) / 3; }
      const top = y > 0.905 && x > 0 && (x > 0.2 || z > 0.16 || y > 0.94), leg = x > 0.455 && y < 0.5 && z < 0.115;
      (top || leg ? mine : rest).push(I[t], I[t + 1], I[t + 2]);
    }
    const b = this.bars = new THREE.Group(), h = new THREE.BufferGeometry();
    for (const [n, a] of Object.entries(g.attributes)) h.setAttribute(n, a);
    h.setIndex(mine); h.computeBoundingSphere(); g.setIndex(rest);
    const o = new THREE.Mesh(h, mesh.material); o.castShadow = o.receiveShadow = true; o.position.set(-O[0], -O[1], 0);
    b.position.set(O[0], O[1], 0); b.add(o); mesh.add(b);
    const w = this.wheels[0]; w.position.x -= O[0]; w.position.y -= O[1]; w.userData.y -= O[1]; b.add(w);
  }

  // Another machine under the rider: 'scooter' or one of the motorcycles, in colour number k. The place and the speed stay.
  async take(id, k = 0) {
    const S = MOTOS[id]; if (!S) return;
    this.color = S.colors ? k % S.colors.length : 0; this.want = id;
    if (this.model === id) { this.moto?.recolor(this._paint()); return; }
    const turn = this._took = (this._took || 0) + 1; let M = null;
    if (S.file) { try { M = await heroBike(this.loader(), this.shared, id, this._paint(), [0.07, 0, 3, 0]); } catch (e) { if (turn === this._took) this.want = this.model; throw e; } }
    if (turn !== this._took) return;
    if (this.moto) for (const o of [this.moto.body, this.moto.bars, this.moto.wheels[1]]) { o.removeFromParent(); o.traverse((m) => { if (m.isInstancedMesh) { m.geometry.dispose(); m.dispose(); } }); }
    this.moto = M; this.model = id;
    if (M) { const I = M.info; S.AF = I.front[1]; S.AR = -I.rear[1]; this.tilt.add(M.body, M.bars, M.wheels[1]); this._home = M.wheels.map((w) => w.position.clone()); this._ax = new THREE.Vector3(0, Math.cos(I.rake * Math.PI / 180), -Math.sin(I.rake * Math.PI / 180)); M.recolor(this._paint()); }
    if (this.scooter) this.scooter.visible = !M;
    this.spec = S; this.ride.use(S); this.skids.half = M ? 0.07 : 0.045; this.shadow.scale.set(M ? 0.8 : 1, 1, M ? 1.06 : 1); this.tail.visible = false;
    this.tilt.userData.lamp = S.lamp; this.tilt.userData.kind = id;
    this.onTake?.(id);
  }
  _paint() { return new THREE.Color().setRGB(...MOTOS[this.want].colors[this.color][1], THREE.SRGBColorSpace); }

  // lamps: night and the rider's foot on the brake
  lamps(on, brake) {
    if (!this.moto) { this.tail.visible = on; return; }
    this.moto.light(on ? 1 : this.active ? 0.35 : 0, brake ? 1 : on ? 0.3 : 0, 0, 0);
  }

  _turn(dt, rear = 1) {
    if (this.moto) { this.moto.wheels.forEach((w, i) => { w.rotation.x += (this._roll / this.moto.info[i ? 'rear' : 'front'][2]) * dt * (i ? rear : 1); }); return; }
    this._spinScooter(dt, rear);
  }
  _spinScooter(dt, rear) { this.wheels.forEach((w, i) => { w.rotation.z -= (this._roll / w.userData.r) * dt * (i ? rear : 1); }); }

  onImpact(fn) { this._onImpact.push(fn); }
  setLife(life) { this.life = life; }

  setup(spawn) {
    // Park cleanly along the right kerb margin ahead of player Camry so it never photobombs driving camera
    const bx = spawn.x + 6.4;
    const bz = spawn.z + 2.8;
    const gy = this.physics.groundHeight(bx, bz);
    this.root.position.set(bx, gy, bz);
    this.yaw = spawn.yaw + 0.14;
    this.root.rotation.y = this.yaw;
  }

  setActive(on) {
    this.active = on;
    this.ride.reset(); this.tilt.position.y = 0;
    if (!on) this._lean = 0;
  }

  getSpeedKmh() {
    return this.speed * 3.6;
  }

  // on its side after a crash (chaos.js): slides, scrapes and turns till it stops
  _slide(dt) {
    const c = this.crash, p = this.root.position; c.t += dt;
    const h = this.physics.resolveCircle(p.x + c.vx * dt, p.z + c.vz * dt, 0.6, p.y);
    if (h.hit) { const n = c.vx * h.nx + c.vz * h.nz; if (n < 0) { c.vx -= 1.4 * n * h.nx; c.vz -= 1.4 * n * h.nz; c.spin *= -0.6; } }
    p.x = h.x; p.z = h.z;
    const f = Math.exp(-2.6 * dt); c.vx *= f; c.vz *= f; c.spin *= Math.exp(-2.2 * dt);
    this.yaw += c.spin * dt; this.root.rotation.y = this.yaw;
    p.y = lerp(p.y, this.physics.surface(p.x, p.z, p.y), 1 - Math.exp(-18 * dt));
    this.tilt.rotation.z = lerp(this.tilt.rotation.z, c.side * (this.moto ? 1.2 : 1.38), 1 - Math.exp(-7 * dt)); this.tilt.rotation.x *= Math.exp(-8 * dt); this.tilt.position.y = lerp(this.tilt.position.y, this.moto ? 0.11 : 0, 1 - Math.exp(-8 * dt));
    this._roll *= Math.exp(-0.7 * dt); this._turn(dt);
  }

  update(dt, keys) {
    if (this.crash) { this._slide(dt); return; }
    this.lastSpeed = Math.abs(this.speed);
    let thr = 0, brk = 0, steerIn = 0, sprint = false, hand = false;
    if (this.active) {
      thr = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
      brk = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
      steerIn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
      hand = keys.has('Space');
      if (analog.steer !== null) steerIn = analog.steer;
      if (analog.thr !== null) thr = Math.max(thr, analog.thr);
      if (analog.brk !== null) brk = Math.max(brk, analog.brk);
    }

    const R = this.ride, P = this.root.position, ph = this.physics;
    if (this.active || Math.abs(this.speed) > 0.05) {
      const slope = this.active && Math.abs(this.speed) > 0.5 ? grade(P.x, P.z, Math.sin(this.yaw), Math.cos(this.yaw)) : 0;
      const inp = (this._inp ??= {}); inp.thr = thr; inp.brk = this.active ? brk : 0.7; inp.hand = hand; inp.steer = steerIn; inp.full = sprint;
      this.yaw += R.step(this, dt, inp, slope);
      if (!this.active && Math.abs(this.speed) < 0.3) this.speed = 0;
    } else this.steer = lerp(this.steer, 0.42, 1 - Math.exp(-4 * dt));           // parked on its stand, the bars turned aside

    this._kerbs(dt);
    // the scooter goes where the wheels roll, which in a slide is not where it points
    const go = this.yaw - R.slide, fx = Math.sin(go), fz = Math.cos(go);
    // a fast one crosses more than its own length between two pictures: in steps
    const steps = Math.max(1, Math.ceil((Math.abs(this.speed) * dt) / 0.45)); this.scraped = null;
    for (let i = 0; i < steps && !this.crash; i++) this._go(dt / steps, dt, fx, fz);
    if (this.crash) return;

    // fork and shock over the real ground
    const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
    const under = (d) => (ph.surface(P.x + sx * (d - 0.09), P.z + sz * (d - 0.09), P.y) + ph.surface(P.x + sx * (d + 0.09), P.z + sz * (d + 0.09), P.y)) / 2;
    const { AF, AR } = R, hf = under(AF), hr = under(-AR);
    const G = this.ground, bx = P.x - sx * AR, bz = P.z - sz * AR; tyreOn(G, this.underfoot ? this.underfoot.at(bx, bz, hr) : null, hr, this.snow, this.wet);
    this.offroad = G.loose > 0.3;
    const bump = G.loose > 0.25 ? G.loose * (1 - this.snow * 0.6) : 0;
    P.y = R.spring(dt, P.y, hf + bump * humps(P.x + sx * AF, P.z + sz * AF), hr + bump * humps(bx, bz), this.speed);
    if (this.active && R.jolt > 0.03 && Math.abs(this.speed) > 1.5) this.onJolt?.(R.jolt);
    this.root.rotation.y = this.yaw;
    this.tilt.rotation.set(R.pitch, 0, this._lean);
    this.tilt.position.y = R.body;
    // the wheels stay on the road while the body moves over them
    const M = this.moto, rel = [AF, -AR].map((d) => clamp(-(R.body - Math.sin(R.pitch) * d + Math.sin(R.nose) * d) / (M ? 1 : 1.14), -0.05, 0.06));
    if (M) {
      const h = this._home; M.wheels[0].position.y = h[0].y + (R.lift < -0.02 ? 0 : rel[0]); M.wheels[0].position.z = h[0].z - (M.wheels[0].position.y - h[0].y) * 0.45; M.wheels[1].position.y = h[1].y + (R.lift > 0.02 ? 0 : rel[1]);
      M.bars.quaternion.setFromAxisAngle(this._ax, this.steer);
    } else {
      if (this.wheels[1]) { this.wheels[0].position.y = this.wheels[0].userData.y + (R.lift < -0.02 ? 0 : rel[0]); this.wheels[1].position.y = this.wheels[1].userData.y + (R.lift > 0.02 ? 0 : rel[1]); }
      if (this.bars) this.bars.quaternion.setFromAxisAngle(COLUMN, this.steer);
    }

    this._roll = this.speed;
    this._turn(dt, R.rear > 0.5 ? 0 : 1 + R.spin * 1.6);
    // rubber of the rear wheel
    const soft = G.loose > 0.3 && this.snow < 0.3, rub = R.air ? 0 : soft ? clamp(0.18 + Math.abs(this.speed) * 0.02 + R.skid * 0.12, 0, 0.6) * (Math.abs(this.speed) > 0.6 ? 1 : 0) : clamp((R.skid - 0.7) / 2.2, 0, 1) * lerp(lerp(0.6, 0.2, clamp(this.wet * 1.4 - 0.3, 0, 1)), 0.3, clamp(this.snow * 1.5, 0, 1));
    this.skids.mark(0, bx, hr, bz, fx * this.speed, fz * this.speed, rub, soft ? 1 : 0);
  }

  // One piece of the way. Two wheels and the rider's knees are three circles: a wall that catches the front wheel turns the machine along
  // itself, a pole in the middle stops it, a car hit from the side takes its share of the blow.
  _go(h, dt, fx, fz) {
    const P = this.root.position, ph = this.physics, R = this.ride, half = this.spec.half * 0.62, sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
    const nx = P.x + fx * this.speed * h, nz = P.z + fz * this.speed * h;
    let x = nx, z = nz, hit = null, deep = 0, twist = 0;
    for (const [d, r] of [[R.AF, 0.3], [0.05, half], [-R.AR, 0.3]]) {
      const X = x + sx * d, Z = z + sz * d, c = ph.resolveCircle(X, Z, r, P.y); if (!c.hit) continue;
      const dx = c.x - X, dz = c.z - Z, D = Math.hypot(dx, dz); x += dx; z += dz; twist += (sz * dx - sx * dz) * Math.sign(d) * (Math.abs(d) > 0.1 ? 1 : 0);
      if (D >= deep) { deep = D; hit = { nx: c.nx, nz: c.nz, d }; }
    }
    if (this.life) {
      const c = this.life.resolveDynamic(x, z, 0.58, fx * this.speed, fz * this.speed, true, P.y, this.spec.m);
      if (c.knocked) { this.speed *= lerp(0.72, 0.84, clamp((this.spec.m - 185) / 90, 0, 1)) ** c.knocked; R.leanV += (Math.random() - 0.5) * 5; }
      if (c.hit) { x = c.x; z = c.z; hit = { nx: c.nx, nz: c.nz, d: 0 }; }
    }
    if (hit) {
      // head-on stops it; a graze slides it along the wall and turns it that way
      const sgn = Math.sign(this.speed) || 1, into = clamp(-(fx * hit.nx + fz * hit.nz) * sgn, 0, 1), vn = into * Math.abs(this.speed);
      if (vn > 2.4) this._onImpact.forEach((fn) => fn(vn * 0.8));
      if (this.crash) return;
      this.scraped = vn > 0.8 ? { x: x + sx * hit.d - hit.nx * 0.4, z: z + sz * hit.d - hit.nz * 0.4, v: vn } : null;
      this.speed *= into > 0.75 ? 0.2 : 1 - into * into * 0.5;
      const side = Math.sign(sz * hit.nx - sx * hit.nz) || 1;
      if (vn > 0.6) R.leanV += side * Math.min(4, vn) * 0.5;                    // the wall pushes the top away from it
      if (into > 0.02 && into < 0.9 && Math.abs(this.speed) > 0.5) this.yaw += (hit.d ? clamp(twist * 1.6, -0.08, 0.08) : side * sgn * into * 5.0 * h);
      // wedged between two things: the speed is what it really moves with, not what the throttle asks for
      const real = ((x - P.x) * fx + (z - P.z) * fz) / Math.max(h, 1e-4);
      if (Math.abs(real) < Math.abs(this.speed)) this.speed = lerp(this.speed, real, 1 - Math.exp(-12 * h));
    }
    P.x = x; P.z = z;
  }

  // Small wheels feel every kerb: head-on it costs speed and throws the front up, along the edge it pushes the wheel aside.
  _kerbs(dt) {
    const v = this.speed; if (Math.abs(v) < 0.4) return;
    const go = this.yaw - this.ride.slide, vx = Math.sin(go) * v, vz = Math.cos(go) * v, sx = Math.sin(this.yaw), sz = Math.cos(this.yaw), P = this.root.position;
    [this.ride.AF, -this.ride.AR].forEach((d, i) => {
      const k = kerb(this.physics, P.x + sx * d, P.z + sz * d, vx, vz, P.y);
      if (!k) { this._up[i] = 0; return; }
      if (this._up[i]) return;
      this._up[i] = 1;
      const h = Math.min(1.2, k.step / 0.15), on = clamp(k.vn / Math.abs(v), 0, 1);
      this.speed *= 1 - h * (0.05 + 0.1 * on) * (i ? 0.6 : 1);
      this.ride.jolt = Math.max(this.ride.jolt, Math.min(0.16, k.vn * h * 0.018));
      if (on < 0.6) this.ride.leanV += Math.sign(sz * k.nx - sx * k.nz) * h * Math.min(3, Math.abs(v) * 0.4);
    });
  }
}
