import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FX_CFG } from './config.js';
import { Lens } from './lens.js';

// One final pass instead of four (output + LUT + CAS + grain): on an iGPU every full-screen pass costs 2.5-4 ms.
// It reads the HDR buffer at render resolution and writes the canvas at full resolution, so it is the upscaler too.
const FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler3D lut;
  uniform float lutSize, uSharp, uTime, uGrain, uAA, uWet, uUp;
  uniform sampler2D tWet;
  uniform vec2 texel;
  uniform sampler2D tEye, tShaft; uniform vec4 uSun; uniform vec3 uSunC; uniform float uLens, uRush;   // src/lens.js
  #include <tonemapping_pars_fragment>
  varying vec2 vUv; float vEye = 1.0;
  float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec3 disp(vec2 uv) {
    vec3 t = texture2D(tDiffuse, uv).rgb;
    if (!all(lessThan(abs(t), vec3(65000.0)))) t = vec3(0.0);   // NaN / Inf pixel
    if (uWet > 0.5) { vec4 r = texture2D(tWet, uv); t = t * (1.0 - r.a) + r.rgb; }   // src/wet.js
    return sRGBTransferOETF(vec4(ACESFilmicToneMapping(t * vEye), 1.0)).rgb;
  }
  // bicubic (Catmull-Rom, 5 taps): the picture is smaller than the canvas, plain bilinear turns it to soap
  vec3 cubic(vec2 uv) {
    vec2 p = uv / texel, c = floor(p - 0.5) + 0.5, f = p - c;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
    vec2 w = w1 + w2, m = (c + w2 / w) * texel, a = (c - 1.0) * texel, b = (c + 2.0) * texel;
    vec3 o = disp(m), n = disp(vec2(m.x, a.y)), s = disp(vec2(m.x, b.y)), l = disp(vec2(a.x, m.y)), r = disp(vec2(b.x, m.y));
    vec3 q = (o * w.x * w.y + n * w.x * w0.y + s * w.x * w3.y + l * w0.x * w.y + r * w3.x * w.y) / (w.x * w.y + w.x * (w0.y + w3.y) + w.y * (w0.x + w3.x));
    return clamp(q, min(o, min(min(n, s), min(l, r))), max(o, max(max(n, s), max(l, r))));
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
    if (uLens > 0.5) { vec2 e = texture2D(tEye, vec2(0.5)).rg; vEye = clamp(exp((e.g - e.r) * 0.32), 0.80, 1.28); }
    vec3 c = uUp > 0.5 ? cubic(vUv) : disp(vUv), raw = c;
    if (uAA > 0.5) c = smoothEdge(vUv, c);
    vec3 n = disp(vUv + vec2(0.0, texel.y)), s = disp(vUv - vec2(0.0, texel.y));
    vec3 e = disp(vUv + vec2(texel.x, 0.0)), w = disp(vUv - vec2(texel.x, 0.0));
    vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
    vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
    vec3 k = -sqrt(amp) * mix(0.06, 0.20, uSharp);
    if (distance(c, raw) < 0.004) c = clamp((c + (n + s + e + w) * k) / max(1.0 + 4.0 * k, vec3(0.25)), mn, mx);   // smoothed edges are not sharpened back
    vec2 q = vUv - 0.5; float far = dot(q, q);
    if (uRush > 0.01) {   // speed: the edges of the picture run past, the middle stays sharp
      float m = uRush * 0.5 * smoothstep(0.10, 0.45, far);
      if (m > 0.004) { float j = h12(gl_FragCoord.xy) - 0.5; vec3 a = c; for (int i = 1; i < 6; i++) a += disp(vUv - q * m * (float(i) + j) * 0.016); c = mix(c, a / 6.0, min(1.0, m * 8.0)); }
    }
    if (uSun.z > 0.0) {
      float sh = texture2D(tShaft, vUv).r, open = texture2D(tShaft, clamp(uSun.xy, 0.01, 0.99)).r * uSun.z; vec3 add = uSunC * sh * uSun.z * 0.42;
      vec2 s = uSun.xy - 0.5, asp = vec2(uSun.w, 1.0);
      for (int i = 0; i < 4; i++) {                       // ghosts on the line through the middle
        float f = float(i), k = -0.35 - f * 0.38, r = 0.035 + 0.03 * mod(f * 1.7, 2.0), d = length((q - s * k) * asp);
        add += mix(vec3(0.35, 0.65, 0.5), vec3(0.8, 0.45, 0.3), mod(f, 2.0)) * smoothstep(r, r * 0.82, d) * (0.4 + 0.6 * smoothstep(r * 0.4, r, d)) * 0.045 * open;
      }
      c = 1.0 - (1.0 - c) * (1.0 - clamp(add, 0.0, 0.9));
    }
    c *= 1.0 - uLens * 0.16 * smoothstep(0.16, 0.62, far);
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
      uniforms: { tDiffuse: { value: null }, lut: { value: null }, lutSize: { value: 33 }, uSharp: { value: 0.24 }, uTime: { value: 0 }, uWet: { value: 0 }, uUp: { value: 0 }, tWet: { value: null }, uAA: { value: new URLSearchParams(window.location.search).get('aa') === '0' ? 0 : 1 },
        uGrain: { value: FX_CFG.fx ? FX_CFG.grain : 0 }, texel: { value: new THREE.Vector2() }, toneMappingExposure: { value: 1 } },
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    });
    Object.assign(this.material.uniforms, { tEye: { value: null }, tShaft: { value: null }, uSun: { value: new THREE.Vector4() }, uSunC: { value: new THREE.Vector3(1, 0.86, 0.64) }, uLens: { value: 0 }, uRush: { value: 0 } });
    this.lens = FX_CFG.lens ? new Lens(look) : null;
    this.aa = this.material.uniforms.uAA.value;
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
    u.uSharp.value = this.look.pixelScale < 0.95 ? 0.7 : 0.24;   // more sharpening when upscaling
    u.uUp.value = this.look.pixelScale < 0.95 ? 1 : 0;
    if (this.aa) u.uAA.value = this.look.highQuality || this.look.renderScale > 0.5 ? 1 : 0;   // the weakest phones: every sample counts
    if (this.lens && this.look.highQuality) {
      const l = this.lens; l.render(renderer, readBuffer.texture, readBuffer.width, readBuffer.height);
      u.uLens.value = 1; u.tEye.value = l.eye[1].texture; u.tShaft.value = l.shaft.texture; u.uSun.value.set(l.sun.x * 0.5 + 0.5, l.sun.y * 0.5 + 0.5, l.k, readBuffer.width / readBuffer.height); u.uRush.value = this.look.rush || 0;
    } else { u.uLens.value = 0; u.uSun.value.z = 0; u.uRush.value = 0; }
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

// Keeps the game smooth by scaling the 3D resolution (canvas and HUD stay sharp), but only while that really helps: on a hot
// laptop or a busy processor fewer pixels win nothing, and then the picture stays sharp. ?scale=0.7 pins it, ?scale=1 = full.
export class ResolutionGovernor {
  constructor(look) {
    this.look = look;
    this.steps = [1, 0.85, 0.72, 0.6, 0.45];
    this.i = 0; this.t = []; this.time = 0; this.trial = null; this.wait = 0; this.pause = 20; this.probe = 30; this.easy = 0;
    const pin = Number(new URLSearchParams(window.location.search).get('scale'));
    this.fixed = pin > 0;
    // phones aim at the full 60 frames, computers step in only below 42
    this.phone = new URLSearchParams(window.location.search).get('lite') === '1';
    this.tired = this.phone ? 18.2 : 24; this.fine = this.phone ? 17.6 : 0; this.fps = 0;
    if (this.phone) this.probe = 60;
    if (pin > 0) this.set(pin);
  }

  // never below about 1.4 megapixels: a small window has nothing to give away, a 4K one has
  get last() {
    const c = this.look.renderer.domElement, k = this.look.highQuality ? Math.max(0.6, Math.sqrt(1.4e6 / Math.max(1, c.width * c.height))) : 0;   // phones and «Быстро»: speed first
    let n = 0;
    // a phone gives up half of its points for 60 frames; the last, blurry step is only for one below 42
    while (n < this.steps.length - 1 && this.steps[n + 1] >= Math.max(k, this.phone && !this.slow ? 0.6 : 0)) n++;
    return n;
  }

  // sharp: the full resolution whatever it costs
  pin(on) { if (this.fixed) return; this.pinned = on; if (on) this.go(0); this.trial = null; this.t.length = 0; }
  go(i) { this.i = i; this.t.length = 0; this.skip = 12; this.set(this.steps[i]); }

  set(scale) {
    const { look } = this;
    if (look.renderScale === scale) return;
    look.renderScale = scale;
    const rt = look.n8aoPass?.beautyRenderTarget;
    if (rt && look.useMsaa && new URLSearchParams(window.location.search).get('cheap') !== '0') { if (rt.samples !== 2) { rt.samples = 2; rt.dispose(); } }
    look.resize(window.innerWidth, window.innerHeight);
  }

  // the real speed, slow motion or not: shown by the row «Кадры» of the settings
  count(ms) {
    this.n = (this.n || 0) + 1; this.sum = (this.sum || 0) + ms;
    if (this.sum < 500) return false;
    this.fps = Math.round((1000 * this.n) / this.sum); this.n = this.sum = 0;
    return true;
  }

  frame(ms) {
    if (this.pinned || this.fixed || !this.look.gradePass || document.hidden || ms > 400) return;
    if (this.skip > 0) { this.skip--; return; }      // new buffers: these frames say nothing
    this.wait -= ms / 1000; this.time += ms / 1000; this.t.push(ms);
    if (this.t.length < 40) return;
    const now = this.t.reduce((a, b) => a + b) / this.t.length, { trial } = this; this.t.length = 0;
    if (!trial) this.slow = now > 24 || (this.slow && this.i > 3);
    const { last } = this;
    if (trial) {
      // the screen shows frames in steps of 1/60 s, so one step down may show no gain yet: try them all before giving up
      const helped = now <= Math.max(trial.ms * 0.87, this.fine);
      if (trial.down && !helped && this.i < last) { this.go(this.i + 1); return; }
      this.trial = null; this.time = 0;
      if (trial.down ? !helped : now > (this.phone ? Math.max(this.tired, trial.ms * 1.05) : Math.max(21, trial.ms * 1.12))) {
        // fewer pixels did not help, or more of them cost too much: back, and leave it alone for a while
        if (trial.down) { this.wait = this.pause; this.pause = Math.min(160, this.pause * 2); } else this.probe = Math.min(240, this.probe * 2);
        this.go(trial.from);
      } else if (trial.down) this.pause = 20; else this.probe = this.phone ? 60 : 30;
      return;
    }
    if (this.i > last) { this.go(last); return; }    // the window became smaller
    this.easy = now < (this.fine || 18.5) ? this.easy + 1 : 0;
    if (now > this.tired && this.i < last && this.wait <= 0) { this.trial = { from: this.i, ms: now, down: true }; this.go(this.i + 1); }
    else if (this.i > 0 && (this.time > this.probe || (this.easy >= 4 && this.time > this.probe / 3))) { this.trial = { from: this.i, ms: now, down: false }; this.easy = 0; this.go(this.i - 1); }
  }
}
