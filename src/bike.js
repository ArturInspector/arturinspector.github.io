import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp } from './config.js';
import { createCarShadowMaterial } from './shaders.js';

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
    this._wheelSpin = 0;
    this._pedalSpin = 0;
    this._onImpact = [];

    // Tight dark contact AO directly beneath tires and chassis
    const shGeo = new THREE.PlaneGeometry(0.92, 1.98);
    shGeo.rotateX(-Math.PI * 0.5);
    const sh = new THREE.Mesh(shGeo, createCarShadowMaterial(0.76));
    sh.position.y = 0.022;
    this.root.add(sh);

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
        this.tilt.add(m);
      },
      undefined,
      (e) => console.warn('Scooter GLB load failed', e),
    );
  }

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

  update(dt, keys) {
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
      this.speed = lerp(this.speed, maxSpd, 1 - Math.exp(-(3.4 - this.snow * 1.1) * dt));
    } else if (brk > 0) {
      if (this.speed > 0.6) this.speed = Math.max(0, this.speed - (14.5 - this.snow * 7.5) * dt);
      else this.speed = lerp(this.speed, -3.5, 1 - Math.exp(-4.0 * dt));
    } else {
      this.speed *= Math.exp(-(this.active ? 1.8 : 8.0) * dt);
      if (Math.abs(this.speed) < 0.05) this.speed = 0;
    }
    if (hand) this.speed *= Math.exp(-7.5 * dt);

    const steerLim = lerp(0.55, 0.22, clamp(Math.abs(this.speed) / 16, 0, 1));
    this.steer = lerp(this.steer, steerIn * steerLim, 1 - Math.exp(-10 * dt));

    const yawRate = (this.speed / 1.24) * Math.tan(this.steer) * (hand ? 1.35 : 1.0);
    this.yaw += yawRate * dt;

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const nx = this.root.position.x + fx * this.speed * dt;
    const nz = this.root.position.z + fz * this.speed * dt;
    let col = this.physics.resolveCircle(nx, nz, 0.56);
    if (this.life) {
      const dcol = this.life.resolveDynamic(col.x, col.z, 0.58, fx * this.speed, fz * this.speed, true);
      if (dcol.hit) {
        col.x = dcol.x; col.z = dcol.z;
        col.hit = true;
      }
    }
    if (col.hit && Math.abs(this.speed) > 3.0) {
      this._onImpact.forEach((fn) => fn(Math.abs(this.speed) * 0.7));
      this.speed *= 0.25;
    }
    this.root.position.x = col.x;
    this.root.position.z = col.z;
    const gy = this.physics.groundHeight(col.x, col.z);
    this.root.position.y = lerp(this.root.position.y, gy, 1 - Math.exp(-18 * dt));
    this.root.rotation.y = this.yaw;

    const targetLean = this.active
      ? clamp(-yawRate * this.speed * 0.032, -0.32, 0.32)
      : 0.06;
    this._lean = lerp(this._lean, targetLean, 1 - Math.exp(-9 * dt));
    this.tilt.rotation.z = this._lean;
    this._wheelSpin += (this.speed / 0.26) * dt;
    this._pedalSpin = this._wheelSpin;
  }
}
