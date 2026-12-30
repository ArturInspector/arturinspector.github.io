// The far city moves too: beyond the ring where real cars drive, every street carries lamps of cars that are not there,
// white towards you and red away from you, as GTA draws its avenues at night. One draw call; the shader moves them all.
import * as THREE from 'three';
import { lifted } from './terrain.js';

const BUSY = { motorway: 34, trunk: 34, primary: 38, secondary: 52, tertiary: 90 };   // metres between cars of one row

export class FarTraffic {
  constructor(scene, shared, lanes) {
    const A = [], B = [], R = [];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const l of lanes) {
      const gap = BUSY[(l.hw || '').replace('_link', '')] || 260, v = (l.speed || 12) * 0.85;
      let left = rnd() * gap;
      for (let i = 1; i < l.pts.length; i++) {
        const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], d = Math.hypot(bx - ax, bz - az);
        if (d < 1) continue;
        while (left < d) {   // a car starts here and runs to the end of its piece, then the next one takes over
          const p = left / d; for (const s of [-1, 1]) { A.push(ax, az, bx); B.push(bz, p, v / d); R.push(s, 0.55 + rnd() * 0.45); }
          left += gap * (0.55 + rnd() * 0.9);
        }
        left -= d;
      }
    }
    const g = new THREE.BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    at('position', A, 3); at('b', B, 3); at('r', R, 2);
    this.mesh = new THREE.Points(g, lifted(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uTime: shared.uTime },
      vertexShader: `attribute vec3 b; attribute vec2 r; uniform float uTime; varying vec3 vC;
        void main() {
          vec2 p0 = position.xy, p1 = vec2(position.z, b.x), dir = normalize(p1 - p0);
          vec2 at = mix(p0, p1, fract(b.y + uTime * b.z)) + vec2(-dir.y, dir.x) * r.x * 0.72;
          vec2 to = cameraPosition.xz - at; float d = length(to), face = dot(dir, to) / max(d, 1.0);
          float seen = smoothstep(210.0, 290.0, d) * smoothstep(1900.0, 900.0, d);
          vC = face > 0.0 ? vec3(1.0, 0.93, 0.80) * (0.5 + 3.4 * pow(face, 6.0)) : vec3(1.0, 0.05, 0.03) * 1.25;
          vC *= seen * r.y;
          vec4 mv = modelViewMatrix * vec4(at.x, 0.8, at.y, 1.0);
          gl_PointSize = seen < 0.01 ? 0.0 : clamp((face > 0.0 ? 4200.0 : 2600.0) / d, 3.4, 12.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vC;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float k = 1.0 - r; gl_FragColor = vec4(vC * (k * k + 0.8 * smoothstep(0.55, 0.2, r)), 1.0); }`,
    })));
    this.mesh.name = 'FarTraffic'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; scene.add(this.mesh);
    this.count = R.length / 2; this.shared = shared;
  }
  update(closed) { this.mesh.visible = !closed && this.shared.uNight.value > 0.45; }
}
