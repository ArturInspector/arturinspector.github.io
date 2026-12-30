import * as THREE from 'three';

// Something alive in the sky: rooks that wheel over the roofs and move on, and now and then an airliner far above with its white
// trail (at night only its lights). Everything flies by the clock in the vertex shader; the processor moves two points.
const BIRDS = 34, PI = Math.PI, R = (a, b) => a + Math.random() * (b - a);

export class SkyLife {
  constructor({ scene, shared }) {
    this.t = 0; this.shared = shared; const night = this.night = shared.uNight || { value: 0 };
    // ---- rooks: a body and two bent wings; aW: which wing and how far out
    const pos = [], w = [], tri = (...v) => { for (const [x, y, z, k] of v) { pos.push(x, y, z); w.push(k); } };
    for (const s of [-1, 1]) { tri([0.03 * s, 0, 0.10, 0], [0.22 * s, 0, 0.13, s * 0.5], [0.03 * s, 0, -0.10, 0]); tri([0.22 * s, 0, 0.13, s * 0.5], [0.22 * s, 0, -0.07, s * 0.5], [0.03 * s, 0, -0.10, 0]); tri([0.22 * s, 0, 0.13, s * 0.5], [0.47 * s, 0, -0.02, s], [0.22 * s, 0, -0.07, s * 0.5]); }
    tri([0, 0.035, 0.05, 0], [0.045, 0, 0, 0], [0, 0, 0.24, 0]); tri([0, 0.035, 0.05, 0], [0, 0, 0.24, 0], [-0.045, 0, 0, 0]); tri([0, 0.03, 0, 0], [0.09, 0, -0.27, 0], [0.04, 0, 0, 0]); tri([0, 0.03, 0, 0], [-0.04, 0, 0, 0], [-0.09, 0, -0.27, 0]); tri([0, 0.03, 0, 0], [-0.09, 0, -0.27, 0], [0.09, 0, -0.27, 0]);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1));
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 4).map(() => Math.random()), 4)); g.instanceCount = BIRDS;
    this.u = { uTime: { value: 0 }, uAt: { value: new THREE.Vector4(0, 60, 0, 26) }, uNight: night };
    this.birds = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, vertexShader: `attribute float aW; attribute vec4 aS; uniform float uTime; uniform vec4 uAt; varying float vK;
vec3 way(float t) { float a = t * (0.20 + 0.06 * aS.x) + aS.y * 6.283, r = uAt.w * (0.45 + 0.9 * aS.z) * (1.0 + 0.25 * sin(t * 0.13 + aS.w * 6.0)); return vec3(cos(a) * r, (aS.w - 0.5) * 16.0 + sin(t * 0.31 + aS.x * 6.0) * 3.0, sin(a) * r * 0.8); }
void main() {
  vec3 c = way(uTime), f = normalize(way(uTime + 0.2) - c), s = normalize(cross(vec3(0.0, 1.0, 0.0), f)), b = normalize(s + vec3(0.0, -0.35, 0.0)), u = cross(f, b);
  float beat = sin(uTime * (7.5 + 2.0 * aS.x) + aS.y * 20.0) * smoothstep(-0.35, 0.25, sin(uTime * 0.6 + aS.z * 20.0)), d = abs(aW);   // a few beats, then it glides
  vec3 p = position; p.y += d * d * (0.10 + 0.30 * beat); p.x *= 1.0 - 0.12 * d * beat;
  vK = 0.6 + 0.4 * d; gl_Position = projectionMatrix * viewMatrix * vec4(uAt.xyz + c + (b * p.x + u * p.y + f * p.z) * (0.95 + 0.35 * aS.w), 1.0);
}`, fragmentShader: `uniform float uNight; varying float vK; void main() { gl_FragColor = vec4(vec3(0.045, 0.047, 0.055) * vK * (1.0 - 0.9 * uNight), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` })); this.birds.name = 'Rooks'; this.birds.frustumCulled = false; scene.add(this.birds); this._perch(0, 0, true);

    // ---- the airliner: seen as it is at ten kilometres, only nearer and smaller (everything divided by four)
    const L = this.plane = new THREE.Group(); L.name = 'Airliner'; const tube = new THREE.CylinderGeometry(0.62, 0.5, 11, 10).rotateX(PI / 2), wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1.6, 5.6, 0.3, -2.1, 5.6, 0.3, -2.8, 0, 0, 1.6, 5.6, 0.3, -2.8, 0, 0, -1.0, 0, 0, 1.6, -5.6, 0.3, -2.8, -5.6, 0.3, -2.1, 0, 0, 1.6, 0, 0, -1.0, -5.6, 0.3, -2.8, 0, 0.2, -4.2, 2.2, 0.3, -5.6, 0, 0.2, -5.4, 0, 0.2, -4.2, 0, 0.2, -5.4, -2.2, 0.3, -5.6, 0, 0.4, -3.8, 0, 2.2, -5.6, 0, 0.4, -5.4], 3));
    this.skin = new THREE.MeshBasicMaterial({ color: 0xe8edf2, side: THREE.DoubleSide, fog: false }); for (const q of [tube, wing]) { const m = new THREE.Mesh(q, this.skin); m.frustumCulled = false; L.add(m); } scene.add(L);
    const n = 48, tp = [], ti = []; for (let i = 0; i <= n; i++) { tp.push(i / n, -1, 0, i / n, 1, 0); if (i < n) ti.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti);
    this.tu = { uP: { value: new THREE.Vector3() }, uD: { value: new THREE.Vector3(1, 0, 0) }, uLen: { value: 2600 }, uK: { value: 0 }, uC: { value: new THREE.Color(1, 1, 1) } };
    this.trail = new THREE.Mesh(tg, new THREE.ShaderMaterial({ uniforms: this.tu, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `uniform vec3 uP, uD; uniform float uLen; varying vec2 vS;
void main() { float s = position.x * position.x; vec3 p = uP - uD * (7.0 + s * uLen); p.y -= s * 6.0; vec3 side = normalize(cross(uD, normalize(cameraPosition - p))); p += side * position.y * (1.6 + 26.0 * sqrt(s)); vS = vec2(position.x, position.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`, fragmentShader: `uniform float uK, uLen; uniform vec3 uC; varying vec2 vS;
float H(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float N(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(H(i), H(i + vec2(1, 0)), f.x), mix(H(i + vec2(0, 1)), H(i + vec2(1, 1)), f.x), f.y); }
void main() { float s = vS.x * vS.x, y = abs(vS.y), two = mix(smoothstep(0.0, 0.35, y), 1.0, smoothstep(0.02, 0.22, s)), n = N(vec2(s * uLen * 0.022, vS.y * 1.6)) * 0.6 + N(vec2(s * uLen * 0.07, vS.y * 3.0)) * 0.4;
  float a = (1.0 - smoothstep(0.25, 1.0, y + (n - 0.5) * 0.9 * smoothstep(0.0, 0.3, s))) * two * smoothstep(0.0, 0.004, s) * pow(1.0 - vS.x, 0.8) * uK; if (!(a > 0.003)) discard; gl_FragColor = vec4(uC, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` })); this.trail.name = 'Contrail'; this.trail.frustumCulled = false; this.trail.renderOrder = 2; scene.add(this.trail);
    const lamp = (hex) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: hex, map: glow(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true })); s.frustumCulled = false; scene.add(s); return s; };
    this.lamps = [lamp(0xff3020), lamp(0xffffff), lamp(0x30ff60)]; this.wait = R(2, 12); this.fly = null; this._show(false);
  }
  _show(on) { this.plane.visible = this.trail.visible = on; for (const l of this.lamps) l.visible = on; }
  _perch(x, z, first) { const a = R(0, 2 * PI), r = first ? R(60, 140) : R(130, 240); this.to = new THREE.Vector4(x + Math.sin(a) * r, R(38, 70), z + Math.cos(a) * r, R(16, 34)); if (first) this.u.uAt.value.copy(this.to); this.stay = R(35, 80); }

  update(dt, P) {
    this.t += dt; this.u.uTime.value += dt; const n = this.night.value, A = this.u.uAt.value;
    this.birds.visible = n < 0.75; if (this.birds.visible) { if (Math.hypot(A.x - P.x, A.z - P.z) > 420) this._perch(P.x, P.z, true); if ((this.stay -= dt) < 0) this._perch(P.x, P.z); A.lerp(this.to, Math.min(1, dt * 0.06)); }
    if (!this.fly) { if ((this.wait -= dt) > 0) return; const a = R(0, 2 * PI), side = R(-900, 900), s = Math.sin(a), c = Math.cos(a); this.fly = { x: P.x - s * 4200 + c * side, z: P.z - c * 4200 - s * side, s, c, y: R(2300, 2900), d: 0, len: R(1500, 3600) }; this._show(true); }
    const f = this.fly, v = 78; f.d += v * dt; const x = f.x + f.s * f.d, z = f.z + f.c * f.d; if (f.d > 9000) { this.fly = null; this.wait = R(25, 90); this._show(false); return; }
    this.plane.position.set(x, f.y, z); this.plane.rotation.y = Math.atan2(f.s, f.c); const day = 1 - n, C = this.tu.uC.value; this.skin.color.setRGB(0.80 * day + 0.012, 0.84 * day + 0.014, 0.9 * day + 0.02); this.plane.visible = day > 0.25;
    this.tu.uP.value.set(x, f.y, z); this.tu.uD.value.set(f.s, 0, f.c); this.tu.uLen.value = Math.min(f.len, f.d); this.tu.uK.value = 0.85 * day; C.setRGB(0.92, 0.94, 0.98); this.trail.visible = day > 0.1;
    const on = n > 0.35; this.lamps.forEach((l, i) => { l.visible = on; if (!on) return; const k = i - 1; l.position.set(x + f.c * k * 5.6, f.y, z - f.s * k * 5.6); const blink = i === 1 ? (this.t * 0.9 % 1 < 0.09 ? 1 : 0.0) : 0.5; l.scale.setScalar(i === 1 ? 34 : 15); l.material.opacity = blink; });
  }
}
let tex = null;
function glow() { if (tex) return tex; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), l = g.createRadialGradient(32, 32, 0, 32, 32, 32); l.addColorStop(0, '#fff'); l.addColorStop(0.18, '#ffffffc0'); l.addColorStop(1, '#ffffff00'); g.fillStyle = l; g.fillRect(0, 0, 64, 64); return (tex = new THREE.CanvasTexture(c)); }
