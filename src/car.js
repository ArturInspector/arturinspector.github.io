import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CAR_CFG, clamp, lerp } from './config.js';
import { createCarpaintMaterial, createCarLightMaterial } from './shaders.js';
import { getCarShadowParts } from './cars.js';

// Port of ChuyCar.gd: Toyota Camry XV70 split-wheel raycast-inspired vehicle physics
// (Pacejka-like lateral grip, FWD power curve, ABS-like brakes, handbrake drift,
// speed-sensitive steering, body pitch/roll, headlights, wheel travel/steer/spin).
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
    this.tailMat = null;
    this.headMat = null;
    this._pitch = 0;
    this._roll = 0;
    this._spin = [0, 0, 0, 0];
    this._onImpact = [];
  }

  onImpact(fn) { this._onImpact.push(fn); }
  setLife(life) { this.life = life; }

  async setup(spawn) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('/assets/chuy/cars/camry70/camry70_player.glb');
    const vis = gltf.scene;
    // Clean pearl-silver Camry paint (capped slightly below clipping so highlights read crisp under ACES)
    const paintMat = createCarpaintMaterial(null, [0.70, 0.72, 0.74, 0.78], false, this.shared);
    vis.traverse((o) => {
      if (!o.isMesh) return;
      // 176k-tri player GLB casts shadow via 12-tri proxy below so shadow pass runs 100x faster!
      o.castShadow = false;
      o.receiveShadow = true;
      if (o.material && o.material.name === 'CarPaint') {
        o.material = paintMat;
      } else if (o.material && ((o.material.name || '').toLowerCase().includes('glass') || o.material.transparent)) {
        // V-7: the Camry's windows are the BLEND materials Index_0_2 / Index_0_2_SS with a pale teal
        // baked texture; tint them like real dark automotive glass
        const g = o.material.clone();
        g.map = null;
        g.color.setHex(0x10181f);
        g.transparent = true;
        g.opacity = 0.74;
        g.roughness = 0.04;
        g.metalness = 0.16;
        g.envMapIntensity = 1.6;
        o.material = g;
      }
    });
    this.bodyTilt.add(vis);

    // Authentic Kyrgyz rear license plate (01 KG 777 ALA)
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 256; pCanvas.height = 64;
    const pCtx = pCanvas.getContext('2d');
    pCtx.fillStyle = '#e8e8e4'; pCtx.fillRect(0, 0, 256, 64);
    pCtx.strokeStyle = '#181a1e'; pCtx.lineWidth = 4; pCtx.strokeRect(2, 2, 252, 60);
    pCtx.fillStyle = '#b91c1c'; pCtx.fillRect(8, 10, 44, 24);
    pCtx.fillStyle = '#facc15'; pCtx.beginPath(); pCtx.arc(30, 22, 6, 0, Math.PI * 2); pCtx.fill();
    pCtx.fillStyle = '#111317'; pCtx.font = 'bold 24px monospace'; pCtx.fillText('01', 15, 56);
    pCtx.font = 'bold 34px monospace'; pCtx.fillText('777 ALA', 64, 46);
    const pTex = new THREE.CanvasTexture(pCanvas);
    pTex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.48, 0.115),
      new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.42, metalness: 0.25 }),
    );
    plate.position.set(0, 0.80, -2.36);
    plate.rotation.y = Math.PI;
    this.bodyTilt.add(plate);

    // Low-poly 12-tri shadow caster proxy for player Camry
    const shProxy = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 1.18, 4.62),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
    );
    shProxy.position.set(0, 0.78, 0);
    shProxy.castShadow = true;
    this.bodyTilt.add(shProxy);

    // Split out the 4 wheels for steering & spinning
    vis.updateMatrixWorld(true);
    const wheelNodes = [];
    vis.traverse((o) => {
      if (o.name && o.name.startsWith('Wheel_')) wheelNodes.push(o);
    });
    for (const wn of wheelNodes) {
      const lp = new THREE.Vector3();
      wn.getWorldPosition(lp);
      const pivot = new THREE.Group();
      pivot.position.copy(lp);
      this.root.add(pivot);
      wn.parent.remove(wn);
      wn.position.set(0, 0, 0);
      pivot.add(wn);
      this.wheels.push({
        pivot,
        basePos: lp.clone(),
        front: lp.z > 0,
        left: lp.x > 0,
      });
    }

    // Tight dark contact shadow AO flush under rocker panels & tires
    const sh = getCarShadowParts();
    const shadow = new THREE.Mesh(sh.geo, sh.mat);
    shadow.position.y = 0.025;
    shadow.scale.set(0.98, 1, 0.98);
    this.root.add(shadow);

    // Subtle recessed brake/headlight glow quads (hidden in daylight idle so GLB lamps stay showroom-clean!)
    this.headMat = createCarLightMaterial([1.0, 0.95, 0.85], false, this.shared);
    this.tailMat = createCarLightMaterial([1.0, 0.08, 0.03], true, this.shared);
    const qGeo = new THREE.PlaneGeometry(0.18, 0.055);
    this.lampQuads = [];
    for (const sx of [-1, 1]) {
      const hm = new THREE.Mesh(qGeo, this.headMat);
      hm.position.set(sx * 0.60, 0.72, 2.34);
      const tm = new THREE.Mesh(qGeo, this.tailMat);
      tm.position.set(sx * 0.57, 0.88, -2.32);
      tm.rotation.y = Math.PI;
      hm.visible = false;
      tm.visible = false;
      this.bodyTilt.add(hm, tm);
      this.lampQuads.push({ hm, tm });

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
    const spMat = new THREE.ShaderMaterial({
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
    });
    this._spray = new THREE.Points(spGeo, spMat);
    this._spray.frustumCulled = false;
    this._spray.visible = false;
    this.scene.add(this._spray);

    this.teleport(spawn.car_x, spawn.car_z, spawn.yaw);
  }

  teleport(x, z, yaw) {
    const gy = this.physics.groundHeight(x, z);
    this.root.position.set(x, gy, z);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    this.vx = this.vz = this.angVel = this.speed = this.steer = 0;
  }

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

  update(dt, keys) {
    let thr = 0, rev = 0, steerIn = 0, hand = false;
    if (this.active) {
      thr = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
      rev = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
      steerIn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      hand = keys.has('Space');
    }
    this.throttle = thr;

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const vFwd = this.vx * fx + this.vz * fz;
    const vLat = this.vx * rx + this.vz * rz;
    const spd = Math.hypot(this.vx, this.vz);

    // Speed-sensitive steering
    const steerLim = lerp(CAR_CFG.steerLowRad, CAR_CFG.steerHighRad, clamp(spd / 30.0, 0, 1));
    const targetSteer = steerIn * steerLim;
    const steerRate = Math.abs(targetSteer) > Math.abs(this.steer) ? 2.6 : 3.6;
    if (Math.abs(targetSteer - this.steer) <= steerRate * dt) this.steer = targetSteer;
    else this.steer += Math.sign(targetSteer - this.steer) * steerRate * dt;

    // Drive / brake longitudinal force
    let drive = 0, brake = 0, lamp = 0;
    if (thr > 0) {
      if (vFwd < -0.8) { brake = CAR_CFG.fBrake; lamp = 1.0; }
      else drive = Math.min(CAR_CFG.fDriveMax, CAR_CFG.pMax / Math.max(Math.abs(vFwd), 1.0)) * thr;
    } else if (rev > 0) {
      if (vFwd > 0.8) { brake = CAR_CFG.fBrake; lamp = 1.0; }
      else if (vFwd > -CAR_CFG.vReverseMax) { drive = -CAR_CFG.fReverse * rev; lamp = 0.45; }
    } else if (!this.active || spd < 0.4) {
      brake = CAR_CFG.fBrake * 0.4;
    }
    this.engineForce = drive;
    if (hand) brake = Math.max(brake, CAR_CFG.fBrake * 0.65);

    const muBase = lerp(CAR_CFG.muDry, CAR_CFG.muWet, this.wet);
    const mu = lerp(muBase, 0.34, this.snow); // real slippery snow grip!
    const maxF = mu * CAR_CFG.mass * 9.81;

    let fLong = drive - Math.sign(vFwd) * Math.min(Math.abs(vFwd) * 2600, brake);
    fLong -= CAR_CFG.crr * CAR_CFG.mass * 9.81 * Math.sign(vFwd);
    fLong -= vFwd * Math.abs(vFwd) * CAR_CFG.cda;
    fLong = clamp(fLong, -maxF, maxF);

    // Bicycle model turning + lateral slip damping (handbrake loosens rear!)
    const wheelbase = CAR_CFG.wheelbase;
    const targetAngVel = (vFwd / wheelbase) * Math.tan(this.steer) * (hand ? 1.45 : 1.0);
    this.angVel = lerp(this.angVel, targetAngVel, 1 - Math.exp(-(hand ? 6.5 : 9.0) * dt));
    this.yaw += this.angVel * dt;

    const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw);
    const nrx = Math.cos(this.yaw), nrz = -Math.sin(this.yaw);

    const newVFwd = vFwd + (fLong / CAR_CFG.mass) * dt;
    const latDamp = hand ? (this.snow > 0.3 ? 1.15 : 2.4) : (this.snow > 0.3 ? 3.1 : 8.5 * mu);
    const newVLat = vLat * Math.exp(-latDamp * dt);

    this.vx = nfx * newVFwd + nrx * newVLat;
    this.vz = nfz * newVFwd + nrz * newVLat;

    // Step position + collision response with impact impulse reporting
    const nx = this.root.position.x + this.vx * dt;
    const nz = this.root.position.z + this.vz * dt;
    let col = this.physics.resolveCircle(nx, nz, 1.08);
    let impactAmt = 0;
    if (col.hit) {
      const vn = this.vx * col.nx + this.vz * col.nz;
      if (vn < 0) {
        impactAmt = -vn;
        this.vx -= (1.18 * vn) * col.nx;
        this.vz -= (1.18 * vn) * col.nz;
        this.vx *= 0.78;
        this.vz *= 0.78;
      }
    }
    if (this.life) {
      const dcol = this.life.resolveDynamic(col.x, col.z, 1.08, this.vx, this.vz, true);
      if (dcol.hit) {
        col.x = dcol.x; col.z = dcol.z;
        const vn = this.vx * dcol.nx + this.vz * dcol.nz;
        if (vn < 0) {
          this.vx -= (1.22 * vn) * dcol.nx;
          this.vz -= (1.22 * vn) * dcol.nz;
        }
        this.vx *= 0.72;
        this.vz *= 0.72;
        impactAmt = Math.max(impactAmt, dcol.impact);
      }
    }
    if (impactAmt > 2.2) {
      this._onImpact.forEach((fn) => fn(impactAmt));
    }
    this.root.position.x = col.x;
    this.root.position.z = col.z;
    const gy = this.physics.groundHeight(col.x, col.z);
    this.root.position.y = lerp(this.root.position.y, gy, 1 - Math.exp(-16 * dt));
    this.root.rotation.y = this.yaw;

    this.speed = Math.hypot(this.vx, this.vz);
    if (this.tailMat) this.tailMat.uniforms.uBrake.value = lamp;
    if (this.lampQuads) {
      const headVis = this.lightsOn || this.shared.uNight.value > 0.35;
      const tailVis = headVis || lamp > 0.1;
      for (const { hm, tm } of this.lampQuads) {
        hm.visible = headVis;
        tm.visible = tailVis;
      }
    }

    // Visual body pitch (accel/brake) and roll (cornering)
    const aLong = fLong / CAR_CFG.mass;
    const aLat = newVFwd * this.angVel;
    this._pitch = lerp(this._pitch, clamp(-aLong * 0.008, -0.055, 0.055), 1 - Math.exp(-7 * dt));
    this._roll = lerp(this._roll, clamp(aLat * 0.008, -0.075, 0.075), 1 - Math.exp(-7 * dt));
    this.bodyTilt.rotation.x = this._pitch;
    this.bodyTilt.rotation.z = this._roll;

    // Wheel spin & steer
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      this._spin[i] += (newVFwd / CAR_CFG.wheelRadius) * dt;
      w.pivot.rotation.order = 'YXZ';
      w.pivot.rotation.y = w.front ? this.steer : 0;
      w.pivot.rotation.x = this._spin[i];
    }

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
