import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FX_CFG } from './config.js';

// One final pass instead of four (output + LUT + CAS + grain): on an iGPU every full-screen pass costs 2.5-4 ms.
// It reads the HDR buffer at render resolution and writes the canvas at full resolution, so it is the upscaler too.
const FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler3D lut;
  uniform float lutSize, uSharp, uTime, uGrain;
  uniform vec2 texel;
  #include <tonemapping_pars_fragment>
  varying vec2 vUv;
  float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec3 disp(vec2 uv) {
    vec3 t = texture2D(tDiffuse, uv).rgb;
    if (!all(lessThan(abs(t), vec3(65000.0)))) t = vec3(0.0);   // NaN / Inf pixel
    return sRGBTransferOETF(vec4(ACESFilmicToneMapping(t), 1.0)).rgb;
  }
  void main() {
    vec3 c = disp(vUv);
    vec3 n = disp(vUv + vec2(0.0, texel.y)), s = disp(vUv - vec2(0.0, texel.y));
    vec3 e = disp(vUv + vec2(texel.x, 0.0)), w = disp(vUv - vec2(texel.x, 0.0));
    vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
    vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
    vec3 k = -sqrt(amp) * mix(0.06, 0.20, uSharp);
    c = clamp((c + (n + s + e + w) * k) / max(1.0 + 4.0 * k, vec3(0.25)), mn, mx);
    c = texture(lut, vec3(0.5 / lutSize) + c * (1.0 - 1.0 / lutSize)).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float g = h12(gl_FragCoord.xy + fract(uTime) * 1000.0) + h12(gl_FragCoord.xy * 1.37 + fract(uTime * 1.7) * 517.0) - 1.0;
    gl_FragColor = vec4(c + g * uGrain * (0.35 + 2.6 * l * (1.0 - l)), 1.0);
  }
`;
const VERT = `varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

class GradePass extends Pass {
  constructor(look) {
    super();
    this.look = look;
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, lut: { value: null }, lutSize: { value: 33 }, uSharp: { value: 0.24 }, uTime: { value: 0 },
        uGrain: { value: FX_CFG.fx ? FX_CFG.grain : 0 }, texel: { value: new THREE.Vector2() }, toneMappingExposure: { value: 1 } },
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, lut = this.look.lutPass.lut;
    u.tDiffuse.value = readBuffer.texture;
    u.texel.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    u.toneMappingExposure.value = renderer.toneMappingExposure;
    u.lut.value = lut; u.lutSize.value = lut.image.width;
    u.uSharp.value = this.look.renderScale < 0.95 ? 0.7 : 0.24;   // more sharpening when upscaling
    u.uTime.value = (u.uTime.value + 0.618034) % 1;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

// ?grade=0: the old chain (A/B)
export function installGrade(look) {
  look.renderScale = 1;
  if (new URLSearchParams(window.location.search).get('grade') === '0') return;
  const { composer } = look;
  for (const p of [look.outputPass, look.lutPass, look.casPass, look.fxaaPass, look.grainPass]) if (p) composer.removePass(p);
  look.gradePass = new GradePass(look);
  composer.addPass(look.gradePass);
  // day bloom has strength 0.04 above a 2.2 threshold: invisible, 8 ms. Kept for the evening.
  const apply = look.apply.bind(look);
  look.apply = (evening) => { apply(evening); look.bloomPass.enabled = look.bloomPass.strength > 0.08; };
}

// Keeps the frame time under the target by scaling the 3D resolution (canvas and HUD stay sharp).
// ?scale=0.7 pins it, ?scale=1 turns the governor off.
export class ResolutionGovernor {
  constructor(look) {
    this.look = look;
    this.steps = [1, 0.85, 0.72, 0.6];
    this.i = 0; this.sum = 0; this.n = 0; this.good = 0; this.hold = 6;
    const pin = Number(new URLSearchParams(window.location.search).get('scale'));
    this.pinned = pin > 0;
    if (pin > 0) this.set(pin);
  }

  set(scale) {
    const { look } = this;
    if (look.renderScale === scale) return;
    look.renderScale = scale;
    const rt = look.n8aoPass?.beautyRenderTarget;
    if (rt && look.useMsaa) { rt.samples = scale < 0.95 ? 2 : 4; rt.dispose(); }
    look.resize(window.innerWidth, window.innerHeight);
  }

  frame(ms) {
    if (this.pinned || !this.look.gradePass || document.hidden || ms > 400) return;
    this.sum += ms;
    if (++this.n < 30) return;
    const avg = this.sum / this.n;
    this.sum = this.n = 0;
    if (avg > 21 && this.i < this.steps.length - 1) {
      this.i = Math.min(this.steps.length - 1, this.i + (avg > 34 ? 2 : 1));
      if (this.good > 0) this.hold = Math.min(60, this.hold * 2);   // a step up that did not hold: wait longer next time
      this.good = 0;
      this.set(this.steps[this.i]);
    } else if (avg < 17.4 && this.i > 0) {
      if (++this.good >= this.hold) { this.i--; this.good = 1; this.set(this.steps[this.i]); }
    } else this.good = Math.min(this.good, 1);
  }
}
