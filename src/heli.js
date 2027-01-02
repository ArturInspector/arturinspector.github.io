import * as THREE from 'three';
import { clamp, lerpAngle } from './config.js';
import { lifted } from './terrain.js';

// The Mi-8 of the four stars: comes from behind the houses, hangs over him and holds him in its light. Outrun the light and it loses him.
// Model: web-assets/CREDITS.md. No light of the scene is added: the beam is a cone, the spot multiplies what lies under it.
const HIGH = 40, AWAY = 420, v3 = new THREE.Vector3();

export class Heli {
  constructor(o) { Object.assign(this, o); this.root = null; this.on = false; this.x = this.z = 0; this.y = 120; this.vx = this.vz = 0; this.yaw = 0; this.t = 0; this.spot = { x: 0, z: 0 }; this.a = 0; this.stats = { seen: 0 }; }

  async _load() {
    if (this.loading) return; this.loading = true;
    const g = (await this.loader.loadAsync('/web-assets/air/mi8.glb')).scene, by = {}; g.traverse((o) => { if (o.isMesh) by[o.name.replace(/[._\d]+$/, '')] = o; });
    const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 }), glass = new THREE.MeshStandardMaterial({ color: 0x10161c, roughness: 0.08, metalness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.6 });
    const R = new THREE.Group(); R.name = 'Mi8'; const mesh = (n, m) => { const o = by[n]; if (!o) return null; o.traverse((q) => { if (q.isMesh) { q.material = m; q.castShadow = false; q.receiveShadow = false; q.frustumCulled = false; } }); R.add(o); return o; };
    mesh('body', skin); mesh('glass', glass); this.rotor = mesh('rotor', dark); this.tail = mesh('tail', dark);
    // what the eye sees of blades at 190 turns a minute: a disc with streaks in it
    const blur = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: this.shared.uTime },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 vP; uniform float uT; void main() { float r = length(vP); if (r > 1.0 || r < 0.05) discard; float a = atan(vP.y, vP.x), s = 0.5 + 0.5 * cos(a * 5.0 - uT * 21.0); gl_FragColor = vec4(vec3(0.05, 0.052, 0.055), (0.10 + 0.24 * pow(s, 5.0)) * smoothstep(1.0, 0.94, r)); }' });
    const disc = (r, at, turn) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), blur); if (turn) m.rotation.y = Math.PI / 2; else m.rotation.x = -Math.PI / 2; m.position.copy(at); m.frustumCulled = false; R.add(m); };
    if (this.rotor) disc(10.4, this.rotor.position.clone().add(v3.set(0, 0.12, 0)), false); if (this.tail) disc(1.9, this.tail.position.clone().add(v3.set(-0.2, 0, 0)), true);
    const lamp = (hex, x, y, z, r = 0.09) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) })); m.position.set(x, y, z); m.frustumCulled = false; R.add(m); return m; };
    lamp(0xff1a10, 1.24, 2.0, 1.5).material.color.multiplyScalar(4); lamp(0x18ff50, -1.24, 2.0, 1.5).material.color.multiplyScalar(3); this.beacon = lamp(0xff2010, 0, 0.74, -1.2, 0.11);
    R.visible = false; this.scene.add(R);
    // the beam: from the nose down to the spot
    const cone = new THREE.CylinderGeometry(0.02, 1, 1, 40, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);      // its axis along +z
    this.beam = new THREE.Mesh(cone, lifted(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
      vertexShader: 'varying float vL; varying vec3 vN2; varying vec3 vV; void main() { vL = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN2 = normalize(normalMatrix * vec3(normal.xy, 0.0)); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vL; varying vec3 vN2; varying vec3 vV; uniform float uK; void main() { float e = abs(dot(vN2, vV)); gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * uK * pow(e, 2.2) * (0.05 + 0.5 * exp(-vL * 5.0)) * (1.0 - smoothstep(0.7, 1.0, vL)), 1.0); }' })));
    this.beam.frustumCulled = false; this.beam.renderOrder = 9; this.beam.visible = false; this.beam.name = 'HeliBeam';
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), lifted(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: { uK: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 vP; uniform float uK; void main() { float r = length(vP); if (r > 1.0) discard; gl_FragColor = vec4(1.0 + vec3(0.88, 0.95, 1.0) * uK * (1.0 - smoothstep(0.62, 1.0, r)) * (0.75 + 0.25 * smoothstep(0.0, 0.7, r)), 1.0); }' })));
    this.pool.frustumCulled = false; this.pool.renderOrder = 4; this.pool.visible = false; this.pool.name = 'HeliSpot';
    this.scene.add(this.beam, this.pool); this.root = R; await this.prime?.(R);
  }

  // he is in the light
  sees(me) { return this.on && this.a > 0.9 && !this.physics.indoors && Math.hypot(me.x - this.spot.x, me.z - this.spot.z) < 13; }
  leave() { this.on = false; }

  // at: where he is, or where he was last seen (known: false)
  update(dt, want, at, known = true) {
    if (want && !this.root) { this._load().catch((e) => console.warn('heli', e)); return; }
    if (!this.root) return;
    const me = this.player.getFocusPosition();
    if (want && !this.on) {
      this.on = true; if (!this.root.visible) { const a = this.player.getFocusYaw() + 2.4; this.x = me.x + Math.sin(a) * AWAY; this.z = me.z + Math.cos(a) * AWAY; this.y = me.y + 95; this.vx = this.vz = 0; this.a = 0; this.root.visible = true; this.sound = this.sfx.rotor?.(); this.spot = { x: at.x, z: at.z }; }
    } else if (!want) this.on = false;
    if (!this.root.visible) return;
    this.t += dt; const d = Math.hypot(this.x - me.x, this.z - me.z);
    // flies to a point ahead and to the side of him that slowly goes round, or away
    const a = this.t * 0.16, far = this.on ? 46 : 900, gx = (this.on ? at.x : me.x) + Math.sin(a) * far, gz = (this.on ? at.z : me.z) + Math.cos(a) * far, dx = gx - this.x, dz = gz - this.z, l = Math.hypot(dx, dz) || 1, v = Math.min(46, l * 0.55), ax = clamp(dx / l * v - this.vx, -13, 13), az = clamp(dz / l * v - this.vz, -13, 13);
    this.vx += ax * dt; this.vz += az * dt; this.x += this.vx * dt; this.z += this.vz * dt; this.y += (me.y + (this.on ? HIGH : 110) + Math.sin(this.t * 0.7) * 1.5 - this.y) * (1 - Math.exp(-0.5 * dt));
    const spd = Math.hypot(this.vx, this.vz), face = this.on && d < 90 ? Math.atan2(at.x - this.x, at.z - this.z) : Math.atan2(this.vx, this.vz); this.yaw = lerpAngle(this.yaw, face, 1 - Math.exp(-1.4 * dt));
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), R = this.root; R.position.set(this.x, this.y, this.z); R.rotation.set(clamp((ax * s + az * c) * 0.022 + (this.vx * s + this.vz * c) * 0.004, -0.3, 0.3), this.yaw, clamp(-(ax * c - az * s) * 0.026 - (this.vx * c - this.vz * s) * 0.004, -0.35, 0.35), 'YXZ');
    if (this.rotor) this.rotor.rotation.y -= dt * 21; if (this.tail) this.tail.rotation.x += dt * 90;
    this.beacon.material.color.setRGB(6, 0.4, 0.2).multiplyScalar(Math.sin(this.t * 6.5) > 0.86 ? 1.6 : 0.03);
    this.sound?.at(this.x, this.y, this.z, spd);
    // the light runs after him no faster than 21 m/s; when he is out of it, it searches
    this.a += ((this.on && d < 150 ? 1 : 0) - this.a) * (1 - Math.exp(-2.5 * dt)); const S = this.spot; let tx = at.x, tz = at.z;
    if (!known) { tx += Math.sin(this.t * 0.9) * 24 * Math.min(1, this.miss || 0); tz += Math.cos(this.t * 0.63) * 24 * Math.min(1, this.miss || 0); this.miss = Math.min(2, (this.miss || 0) + dt * 0.4); } else this.miss = 0;
    const qx = tx - S.x, qz = tz - S.z, ql = Math.hypot(qx, qz) || 1, qv = Math.min(ql > 160 ? 1e9 : 21, ql * 3) * dt; S.x += qx / ql * Math.min(ql, qv); S.z += qz / ql * Math.min(ql, qv);
    const night = this.shared.uNight.value, k = this.a * (0.12 + 0.88 * night), show = k > 0.02 && this.y > 8; this.beam.visible = this.pool.visible = show;
    if (show) {
      const gy = this.physics.groundHeight(S.x, S.z, me.y), nx = this.x + s * 5.4, ny = this.y + 0.9, nz = this.z + c * 5.4, L = Math.hypot(S.x - nx, S.z - nz, gy - ny);
      this.beam.position.set(nx, ny, nz); this.beam.lookAt(S.x, gy, S.z); this.beam.scale.set(8.5, 8.5, L); this.beam.material.uniforms.uK.value = k * 0.5 * night;
      this.pool.position.set(S.x, gy + 0.06, S.z); this.pool.scale.set(9, 1, 9); this.pool.material.uniforms.uK.value = this.a * (0.35 + 8 * night);
    }
    if (!this.on && d > AWAY) { R.visible = false; this.beam.visible = this.pool.visible = false; this.sound?.stop(); this.sound = null; this.a = 0; }
  }
}
