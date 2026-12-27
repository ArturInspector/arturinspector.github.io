import { grade } from './terrain.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp } from './config.js';
import { createCarShadowMaterial, createCarLightMaterial } from './shaders.js';

// Grounded Bishkek courier delivery scooter (real GLB with weathered yellow thermal bag,
// buckle straps, reflective tape, disc brake, mirrors — replaces primitive tube stick-bike!).
export class CourierBike {
  constructor(scene, physics, sharedUniforms) {
    this.scene = scene;
    this.physics = physics;
    this.shared = sharedUniforms;

    this.root = new THREE.Group();
    this.root.name = 'CourierBike';
    scene.add(this.root);

    this.tilt = new THREE.Group();
    this.root.add(this.tilt);

    this.position = this.root.position;
    this.yaw = 0;
    this.speed = 0;
    this.steer = 0;
    this.active = false;
    this.snow = 0.0;
    this._lean = 0;
    this.wheels = [];
    this._roll = 0;      // speed of the tread: goes on turning when the scooter lies on its side
    this._onImpact = [];

    // Tight dark contact AO directly beneath tires and chassis
    const shGeo = new THREE.PlaneGeometry(0.92, 1.98);
    shGeo.rotateX(-Math.PI * 0.5);
    const sh = new THREE.Mesh(shGeo, createCarShadowMaterial(0.76));
    sh.position.y = 0.022;
    this.root.add(sh);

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
        this.tilt.add(m);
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
      w.position.set(x, y, 0); w.userData.r = r * m.scale.x; mesh.add(w); this.wheels.push(w);
    }
  }

  _turn(dt) { for (const w of this.wheels) w.rotation.z -= (this._roll / w.userData.r) * dt; }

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
    this.tilt.rotation.z = lerp(this.tilt.rotation.z, c.side * 1.38, 1 - Math.exp(-7 * dt));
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
    }

    const maxSpd = (sprint ? 16.5 : 12.2) * (1 - this.snow * 0.18);
    if (thr > 0) {
      // 0-40 km/h in ~2.5 s: strong off the line, fading to the top speed
      const f = clamp(this.speed / maxSpd, 0, 1);
      if (this.speed < maxSpd) this.speed = Math.min(maxSpd, this.speed + (7.0 - this.snow * 2.6) * (1.04 - f * f) * dt);
      else this.speed = lerp(this.speed, maxSpd, 1 - Math.exp(-1.5 * dt));
    } else if (brk > 0) {
      if (this.speed > 0.6) this.speed = Math.max(0, this.speed - (14.5 - this.snow * 7.5) * dt);
      else this.speed = lerp(this.speed, -3.5, 1 - Math.exp(-4.0 * dt));
    } else {
      this.speed *= Math.exp(-(this.active ? 1.8 : 8.0) * dt);
      if (Math.abs(this.speed) < 0.05) this.speed = 0;
    }
    if (hand) this.speed *= Math.exp(-7.5 * dt);
    else if (this.active && Math.abs(this.speed) > 0.5) this.speed -= 9.81 * 0.6 * grade(this.root.position.x, this.root.position.z, Math.sin(this.yaw), Math.cos(this.yaw)) * dt;

    const steerLim = lerp(0.55, 0.22, clamp(Math.abs(this.speed) / 16, 0, 1));
    this.steer = lerp(this.steer, steerIn * steerLim, 1 - Math.exp(-10 * dt));

    // a two-wheeler leans at most ~50 degrees: the faster, the wider the turn
    const wMax = Math.min(2.6, (13.0 - this.snow * 6.0) / Math.max(Math.abs(this.speed), 1.0));
    const yawRate = clamp((this.speed / 1.24) * Math.tan(this.steer) * (hand ? 1.35 : 1.0), -wMax, wMax);
    this.yaw += yawRate * dt;

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const nx = this.root.position.x + fx * this.speed * dt;
    const nz = this.root.position.z + fz * this.speed * dt;
    let col = this.physics.resolveCircle(nx, nz, 0.56, this.root.position.y);
    if (this.life) {
      const dcol = this.life.resolveDynamic(col.x, col.z, 0.58, fx * this.speed, fz * this.speed, true, this.root.position.y);
      if (dcol.knocked) this.speed *= 0.72 ** dcol.knocked;
      if (dcol.hit) {
        col.x = dcol.x; col.z = dcol.z;
        col.hit = true; col.nx = dcol.nx; col.nz = dcol.nz;
      }
    }
    if (col.hit) {
      // head-on stops the scooter; a graze slides it along the wall and turns it that way
      const sgn = Math.sign(this.speed) || 1;
      const into = clamp(-(fx * col.nx + fz * col.nz) * sgn, 0, 1);
      const vn = into * Math.abs(this.speed);
      if (vn > 2.4) this._onImpact.forEach((fn) => fn(vn * 0.8));
      this.speed *= into > 0.75 ? 0.2 : 1 - into * into * 0.5;
      if (into > 0.02 && into < 0.9 && Math.abs(this.speed) > 0.5) {
        const side = Math.sign(Math.cos(this.yaw) * col.nx - Math.sin(this.yaw) * col.nz) || 1;
        this.yaw += side * sgn * into * 5.0 * dt;
      }
    }
    if (col.hit) {
      // wedged between two things: the speed is what the scooter really moves with, not what the throttle asks for
      const real = ((col.x - this.root.position.x) * fx + (col.z - this.root.position.z) * fz) / Math.max(dt, 1e-4);
      if (Math.abs(real) < Math.abs(this.speed)) this.speed = lerp(this.speed, real, 1 - Math.exp(-12 * dt));
    }
    this.root.position.x = col.x;
    this.root.position.z = col.z;
    const gy = this.physics.surface(col.x, col.z, this.root.position.y);
    this.root.position.y = lerp(this.root.position.y, gy, 1 - Math.exp(-18 * dt));
    this.root.rotation.y = this.yaw;

    const targetLean = this.active
      ? clamp(-yawRate * this.speed * 0.045, -0.55, 0.55)
      : 0.06;
    this._lean = lerp(this._lean, targetLean, 1 - Math.exp(-9 * dt));
    this.tilt.rotation.z = this._lean;
    this._roll = this.speed;
    this._turn(dt);
  }
}
