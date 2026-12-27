import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FX_CFG } from './config.js';

// One final pass instead of four (output + LUT + CAS + grain): on an iGPU every full-screen pass costs 2.5-4 ms.
// It reads the HDR buffer at render resolution and writes the canvas at full resolution, so it is the upscaler too.
const FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler3D lut;
  uniform float lutSize, uSharp, uTime, uGrain, uAA, uWet;
  uniform sampler2D tWet;
  uniform vec2 texel;
  #include <tonemapping_pars_fragment>
  varying vec2 vUv;
  float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec3 disp(vec2 uv) {
    vec3 t = texture2D(tDiffuse, uv).rgb;
    if (!all(lessThan(abs(t), vec3(65000.0)))) t = vec3(0.0);   // NaN / Inf pixel
    if (uWet > 0.5) { vec4 r = texture2D(tWet, uv); t = t * (1.0 - r.a) + r.rgb; }   // src/wet.js
    return sRGBTransferOETF(vec4(ACESFilmicToneMapping(t), 1.0)).rgb;
  }
  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
  // FXAA on the tone-mapped picture: MSAA resolves the HDR buffer, so bright edges stay jagged, and upscaling widens the steps
  vec3 smoothEdge(vec2 uv, vec3 m) {
    vec2 h = texel * 0.5;
    float nw = lum(disp(uv - h)), ne = lum(disp(uv + vec2(h.x, -h.y))), sw = lum(disp(uv + vec2(-h.x, h.y))), se = lum(disp(uv + h)), l = lum(m);
    float lo = min(l, min(min(nw, ne), min(sw, se))), hi = max(l, max(max(nw, ne), max(sw, se)));
    if (hi - lo < max(0.03, hi * 0.08)) return m;
    vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
    d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03, 0.008)), -8.0, 8.0) * texel;
    vec3 a = 0.5 * (disp(uv - d / 6.0) + disp(uv + d / 6.0));
    vec3 b = 0.5 * a + 0.25 * (disp(uv - d * 0.5) + disp(uv + d * 0.5));
    float lb = lum(b);
    return lb < lo || lb > hi ? a : b;
  }
  void main() {
    vec3 c = disp(vUv), raw = c;
    if (uAA > 0.5) c = smoothEdge(vUv, c);
    vec3 n = disp(vUv + vec2(0.0, texel.y)), s = disp(vUv - vec2(0.0, texel.y));
    vec3 e = disp(vUv + vec2(texel.x, 0.0)), w = disp(vUv - vec2(texel.x, 0.0));
    vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
    vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
    vec3 k = -sqrt(amp) * mix(0.06, 0.20, uSharp);
    if (distance(c, raw) < 0.004) c = clamp((c + (n + s + e + w) * k) / max(1.0 + 4.0 * k, vec3(0.25)), mn, mx);   // smoothed edges are not sharpened back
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
      uniforms: { tDiffuse: { value: null }, lut: { value: null }, lutSize: { value: 33 }, uSharp: { value: 0.24 }, uTime: { value: 0 }, uWet: { value: 0 }, tWet: { value: null }, uAA: { value: new URLSearchParams(window.location.search).get('aa') === '0' ? 0 : 1 },
        uGrain: { value: FX_CFG.fx ? FX_CFG.grain : 0 }, texel: { value: new THREE.Vector2() }, toneMappingExposure: { value: 1 } },
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, lut = this.look.lutPass.lut;
    u.tDiffuse.value = readBuffer.texture;
    u.texel.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    const wet = this.look.wetPass;
    u.uWet.value = wet?.on ? 1 : 0; u.tWet.value = wet?.rt.texture ?? null;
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
    // 0.6 is visibly coarse: only when 0.72 is still under 38 fps
    if (avg > (this.i === this.steps.length - 2 ? 26 : 21) && this.i < this.steps.length - 1) {
      this.i = Math.min(this.steps.length - 1, this.i + (avg > 34 ? 2 : 1));
      if (this.good > 0) this.hold = Math.min(60, this.hold * 2);   // a step up that did not hold: wait longer next time
      this.good = 0;
      this.set(this.steps[this.i]);
    } else if (avg < 17.4 && this.i > 0) {
      if (++this.good >= this.hold) { this.i--; this.good = 1; this.set(this.steps[this.i]); }
    } else this.good = Math.min(this.good, 1);
  }
}
