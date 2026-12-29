import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// What an eye and a lens add to the picture: the eye gets used to light and dark, the sun shines through crowns in shafts and
// flares in the glass. Shafts are gathered at a quarter of the size, the eye is one pixel: together well under a millisecond.
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const mat = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
const rt = (w, h, f = THREE.LinearFilter) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: f, magFilter: f });
const LUM = 'float lumi(vec3 c) { c = min(max(c, vec3(0.0)), vec3(40.0)); return c.r == c.r ? dot(c, vec3(0.2126, 0.7152, 0.0722)) : 0.0; }';

export class Lens {
  constructor(look) {
    this.look = look; this.eye = [rt(1, 1, THREE.NearestFilter), rt(1, 1, THREE.NearestFilter)]; this.shaft = rt(4, 4); this.sun = new THREE.Vector3(); this.k = 0; this.t = 0; this.first = true;
    // r: what the eye sees now, g: what it is used to. The picture is shifted by the difference, so a steady view stays as it was tuned
    this.eyeM = mat({ tD: { value: null }, tP: { value: null }, uR: { value: new THREE.Vector3() } }, `uniform sampler2D tD, tP; uniform vec3 uR; varying vec2 vUv; ${LUM}
      void main() { float s = 0.0; for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) s += log(0.02 + lumi(texture2D(tD, (vec2(float(i), float(j)) + 0.5) / 8.0).rgb)); s /= 64.0;
        vec2 p = texture2D(tP, vec2(0.5)).rg; gl_FragColor = uR.z > 0.5 ? vec4(s, s, 0.0, 1.0) : vec4(mix(p.r, s, s > p.r ? uR.x * 1.8 : uR.x), mix(p.g, s, uR.y), 0.0, 1.0); }`);
    this.shaftM = mat({ tD: { value: null }, uS: { value: new THREE.Vector3() }, uA: { value: 1 } }, `uniform sampler2D tD; uniform vec3 uS; uniform float uA; varying vec2 vUv; ${LUM}
      void main() { vec2 d = (uS.xy - vUv); float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), w = 1.0, a = 0.0, n = 0.0; d *= min(1.0, 0.5 / max(0.001, length(d * vec2(uA, 1.0))));
        for (int i = 0; i < 20; i++) { vec2 p = vUv + d * (float(i) + j) / 20.0; vec2 q = (p - uS.xy) * vec2(uA, 1.0); float in01 = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
          a += w * in01 * smoothstep(0.9, 3.0, lumi(texture2D(tD, clamp(p, 0.0, 1.0)).rgb)) * exp(-dot(q, q) * 9.0); n += w; w *= 0.965; }
        gl_FragColor = vec4(vec3(a / n), 1.0); }`);
    this.q = new FullScreenQuad(this.eyeM);
  }

  render(r, tex, w, h) {
    const now = performance.now(), dt = Math.min(0.1, (now - this.t) / 1000), L = this.look, c = L.camera, old = r.getRenderTarget(); this.t = now;
    this.q.material = this.eyeM; const u = this.eyeM.uniforms; u.tD.value = tex; u.tP.value = this.eye[1].texture; u.uR.value.set(1 - Math.exp(-dt * 1.7), 1 - Math.exp(-dt * 0.16), this.first ? 1 : 0); this.first = false;
    r.setRenderTarget(this.eye[0]); this.q.render(r); this.eye.reverse();
    const s = this.sun.copy(L._sunVec).multiplyScalar(1000).add(c.position).project(c), front = L._sunVec.dot(c.getWorldDirection(this._f ??= new THREE.Vector3())) > 0.05;
    const edge = Math.max(Math.abs(s.x), Math.abs(s.y)); this.k = front && !L.dull ? Math.max(0, Math.min(1, (1.5 - edge) / 0.6)) : 0;
    if (this.k > 0) {
      const W = Math.max(8, w >> 2), H = Math.max(8, h >> 2); if (this.shaft.width !== W || this.shaft.height !== H) this.shaft.setSize(W, H);
      const v = this.shaftM.uniforms; v.tD.value = tex; v.uS.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, 0); v.uA.value = w / h; this.q.material = this.shaftM; r.setRenderTarget(this.shaft); this.q.render(r);
    }
    r.setRenderTarget(old);
  }
}
