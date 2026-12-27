// Reflections on wet roads (?refl=0: off). The ground and asphalt shaders write how mirror-like a pixel is into the alpha of
// the HDR buffer (1 = dry); this half-resolution pass walks the mirrored ray through the depth buffer of the same frame,
// and the final grade pass (post.js) lays the result over the road. Nothing is drawn twice; dry weather costs nothing.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform highp sampler2D tDepth;
  uniform mat4 uProj, uProjInv, uCam, uView;
  uniform vec3 uSky;
  uniform float uTime;
  varying vec2 vUv;
  float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + 1.0), f.x), f.y); }
  vec3 viewPos(vec2 uv, float d) { vec4 p = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float sceneZ(vec2 uv) { float d = texture2D(tDepth, uv).r; return d > 0.999999 ? -1e6 : uProj[3][2] / (1.0 - 2.0 * d - uProj[2][2]); }
  vec2 toUv(vec3 p) { vec4 c = uProj * vec4(p, 1.0); return c.xy / c.w * 0.5 + 0.5; }
  vec3 col(vec2 uv) { vec3 c = texture2D(tDiffuse, uv).rgb; return all(lessThan(c, vec3(65000.0))) ? min(c, vec3(9.0)) : vec3(0.0); }
  void main() {
    float mask = 1.0 - texture2D(tDiffuse, vUv).a;
    gl_FragColor = vec4(0.0);
    if (mask < 0.03) return;
    vec3 P = viewPos(vUv, texture2D(tDepth, vUv).r), V = normalize(P);
    vec2 w = (uCam * vec4(P, 1.0)).xz;
    float gloss = smoothstep(0.62, 0.95, mask);   // standing water against a wet film on rough asphalt
    float near = 1.0 / (1.0 + length(P) * 0.06);
    vec2 rip = vec2(vn(w * 5.0 + uTime * 1.7), vn(w * 5.0 + 41.0 - uTime * 1.5)) - 0.5;
    vec2 grit = vec2(vn(w * 1.3), vn(w * 1.3 + 17.0)) - 0.5;
    vec2 tilt = (mix(grit * 0.05, rip * 0.022, gloss)) * near;
    vec3 N = normalize((uView * vec4(tilt.x, 1.0, tilt.y, 0.0)).xyz);
    vec3 R = reflect(V, N);
    float cosT = clamp(-dot(V, N), 0.0, 1.0);
    float F = mask * (0.05 + 0.95 * pow(1.0 - cosT, mix(4.2, 3.0, gloss)));
    float jit = h12(gl_FragCoord.xy), t = 0.35 * (1.0 + 0.3 * jit), prev = 0.0;
    vec2 uv = vUv; bool hit = false;
    for (int i = 0; i < 22; i++) {
      vec3 q = P + R * t;
      if (q.z > -0.3) break;
      uv = toUv(q);
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
      float behind = sceneZ(uv) - q.z;
      if (behind > 0.0 && behind < (t - prev) * 1.5 + 0.4) {
        float a = prev, b = t;
        for (int k = 0; k < 4; k++) { float m = 0.5 * (a + b); vec3 qm = P + R * m; if (sceneZ(toUv(qm)) > qm.z) b = m; else a = m; }
        t = b; uv = toUv(P + R * t); hit = true;
        break;
      }
      prev = t; t *= 1.33;
    }
    if (!hit) { t = 400.0; uv = toUv(P + R * t); }
    // the picture ends: fade to the sky
    vec2 e = smoothstep(vec2(0.0), vec2(0.10, 0.06), uv) * smoothstep(vec2(0.0), vec2(0.10, 0.06), 1.0 - uv);
    float in01 = (P + R * t).z < 0.0 ? e.x * e.y : 0.0;
    // rough wet asphalt smears lights into long vertical streaks
    float len = (1.0 - gloss * 0.85) * 0.055 * min(1.0, t / (t + length(P)) * 2.0);
    vec3 c = vec3(0.0); float sum = 0.0;
    for (int k = -3; k <= 3; k++) {
      float o = (float(k) + jit - 0.5) / 3.0, g = exp(-2.0 * o * o);
      c += col(clamp(uv + vec2(0.0, o * len), 0.001, 0.999)) * g; sum += g;
    }
    c = mix(uSky, c / sum, in01);
    gl_FragColor = vec4(c * F, mix(F, max(F, 0.25 + 0.6 * (1.0 - cosT)), gloss));
  }
`;
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

class WetPass extends Pass {
  constructor(look) {
    super();
    this.look = look;
    this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const u = this.u = { tDiffuse: { value: null }, tDepth: { value: null }, uProj: { value: null }, uProjInv: { value: null }, uCam: { value: null }, uView: { value: null }, uSky: { value: new THREE.Color() }, uTime: { value: 0 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending }));
  }

  get on() { return this.enabled && this.look.wetness > 0.35 && this.look.snow < 0.5; }

  setSize(w, h) { this.rt.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); }

  render(renderer, writeBuffer, readBuffer) {
    if (!this.on) return;
    const { u, look } = this, { camera } = look;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = look.n8aoPass.beautyRenderTarget.depthTexture;
    u.uProj.value = camera.projectionMatrix; u.uProjInv.value = camera.projectionMatrixInverse;
    u.uCam.value = camera.matrixWorld; u.uView.value = camera.matrixWorldInverse;
    u.uTime.value = performance.now() * 0.001 % 1000;
    u.uSky.value.copy(look.fog.color).multiplyScalar(look.evening ? 0.35 : 0.8);
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
  }
}

export function installWet(look) {
  if (!look.n8aoPass || !look.gradePass || new URLSearchParams(window.location.search).get('refl') === '0') return;
  const pass = look.wetPass = new WetPass(look);
  look.composer.insertPass(pass, look.composer.passes.indexOf(look.n8aoPass) + 1);
}
