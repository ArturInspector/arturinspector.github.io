// Flower beds. Near the camera real plants: a few cards painted once at start (leaves, marigold balls, spikes of salvia, open
// petunias), ten times fewer triangles than modelled petals, so they reach twice as far. Beyond them, and under them, the bed
// itself: foliage with blossoms, then the mean colour of the planting.
import * as THREE from 'three';
import { makeRng } from './config.js';

const S = 512;      // one picture, painted in units of 1/256; columns = kinds of plants, top row from the side, bottom row from above
let atlas = null;

// blossoms are painted in grey and take the colour of the card, leaves keep their own green
export function flowerAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = S * 4; c.height = S * 2; const g = c.getContext('2d'), rng = makeRng(77), R = (a, b) => rng.range(a, b);
  const leaf = (x, y, l, w, a, k) => { g.save(); g.translate(x, y); g.rotate(a); const q = g.createLinearGradient(0, 0, 0, -l); q.addColorStop(0, `rgb(${18 * k | 0},${46 * k | 0},${12 * k | 0})`); q.addColorStop(1, `rgb(${62 * k | 0},${118 * k | 0},${34 * k | 0})`);
    g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w, -l * 0.3, w * 0.7, -l * 0.8, 0, -l); g.bezierCurveTo(-w * 0.7, -l * 0.8, -w, -l * 0.3, 0, 0); g.fill(); g.strokeStyle = `rgba(150,190,90,${0.35 * k})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -2); g.lineTo(0, -l * 0.92); g.stroke(); g.restore(); };
  const grey = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
  const ball = (x, y, r) => {   // a marigold: rings of frilled petals, light at the top
    g.fillStyle = grey(52); g.beginPath(); g.ellipse(x, y + r * 0.10, r * 0.98, r * 0.90, 0, 0, 6.3); g.fill();
    for (let k = 6; k > 0; k--) { const rr = r * k / 6, n = 7 + k * 3; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + k * 1.7 + R(-0.1, 0.1), X = x + Math.cos(a) * rr * 0.86, Y = y + Math.sin(a) * rr * 0.76, v = 128 + (6 - k) * 13 - Math.sin(a) * 34 + R(-22, 22), q = g.createRadialGradient(X + Math.cos(a) * r * 0.10, Y + Math.sin(a) * r * 0.10, 0, X, Y, r * 0.27); q.addColorStop(0, grey(v + 26)); q.addColorStop(0.7, grey(v)); q.addColorStop(1, grey(v * 0.42)); g.fillStyle = q; g.beginPath(); g.ellipse(X, Y, r * 0.23, r * 0.16, a, 0, 6.3); g.fill(); } } };
  const spike = (x, y, h) => { for (let i = 0; i < 30; i++) { const t = i / 30, w = 9.5 * (1 - t * 0.85); for (const s of [-1, 1, 0]) { const v = 138 + 84 * t + R(-34, 40); g.save(); g.translate(x + s * w * R(0.5, 1.15), y - h * t); g.rotate(s * (1.05 - t * 0.6)); const q = g.createLinearGradient(0, 8, 0, -9); q.addColorStop(0, grey(v * 0.4)); q.addColorStop(1, grey(v)); g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, 2.5, 7.8 - 4 * t, 0, 0, 6.3); g.fill(); g.restore(); } } };
  const open = (x, y, r, sq) => { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + x; g.fillStyle = grey(196 + R(-24, 36)); g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52 * sq, r * 0.56, r * 0.46 * sq, a, 0, 6.3); g.fill(); } g.fillStyle = grey(86); g.beginPath(); g.ellipse(x, y, r * 0.17, r * 0.17 * sq, 0, 0, 6.3); g.fill(); };
  const cell = (cx, cy, f) => { g.save(); g.beginPath(); g.rect(cx * S, cy * S, S, S); g.clip(); g.translate(cx * S, cy * S); g.scale(S / 256, S / 256); f(); g.restore(); };
  for (let k = 0; k < 4; k++) {
    cell(k, 0, () => {   // from the side
      for (let i = 0; i < 74; i++) { const t = i / 74, x = 128 + R(-92, 92) * (0.75 + 0.25 * t); leaf(x, 254 - t * 92 + R(0, 10), R(44, 78), R(9, 17), (x - 128) / 150 + R(-0.6, 0.6), 0.38 + 0.72 * t); }
      if (k === 0) for (let i = 0; i < 15; i++) ball(26 + (i % 8) * 29 + (i > 7 ? 14 : 0) + R(-6, 6), 66 + (i > 7 ? 46 : 0) + ((i * 37) % 34) + R(-6, 6), R(14, 20));
      if (k === 1) for (let i = 0; i < 15; i++) spike(20 + i * 15.4 + R(-6, 6), 168 + R(-16, 16), R(86, 140));
      if (k === 2) for (let i = 0; i < 13; i++) open(26 + (i % 7) * 34 + R(-7, 7), 82 + ((i * 43) % 82) + R(-6, 6), R(18, 25), 0.72);
    });
    cell(k, 1, () => {   // from above
      for (let i = 0; i < 110; i++) { const a = i * 2.4 + R(-0.4, 0.4), r = 108 * Math.sqrt((110 - i) / 110); leaf(128 + Math.cos(a) * r * 0.62, 128 + Math.sin(a) * r * 0.62, R(26, 54), R(6, 12), a + 1.57 + R(-1, 1), 0.24 + 0.42 * i / 110); }
      for (let i = 0; i < 30; i++) { const a = i * 2.4 + 1, r = 18.5 * Math.sqrt(i) + 4 + R(-3, 3), x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r; if (k === 0 && i < 26) ball(x, y, R(13, 19)); if (k === 1) spike(x, y + 10, R(24, 44)); if (k === 2 && i < 22) open(x, y, R(15, 22), 1); }
    });
  }
  // the colour of empty texels is that of the leaves: no pale edges in the small versions of the picture
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 34; d[i + 1] = 66; d[i + 2] = 20; d[i + 3] = 1; } g.putImageData(im, 0, 0);
  atlas = new THREE.CanvasTexture(c); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; return atlas;
}

const _h = {};
const kindOf = (hex) => { new THREE.Color(hex).getHSL(_h); return _h.s > 0.55 && _h.l < 0.62 ? (_h.h < 0.035 || _h.h > 0.94 ? 1 : _h.h < 0.2 ? 0 : 2) : 2; };

// one clump, 45 cm across: three cards leaning out, one on top
export function tuft(cols) {
  const pos = [], nor = [], uv = [], col = [], idx = [], c = new THREE.Color(), v = new THREE.Vector3();
  const card = (k, row, hex, M, w, h, n) => {
    const b = pos.length / 3, u0 = k / 4 + 0.004, u1 = (k + 1) / 4 - 0.004, v0 = row ? 0.004 : 0.504, v1 = row ? 0.496 : 0.996; c.setHex(hex);
    for (const [x, y, u, t] of [[-w / 2, 0, u0, v0], [w / 2, 0, u1, v0], [w / 2, h, u1, v1], [-w / 2, h, u0, v1]]) { v.set(x, y, 0).applyMatrix4(M); pos.push(v.x, v.y, v.z); uv.push(u, t); nor.push(...n); col.push(c.r, c.g, c.b); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const M = new THREE.Matrix4(), T = new THREE.Matrix4();
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.3, hex = cols[i % cols.length], k = kindOf(hex); M.makeRotationY(a).multiply(T.makeTranslation(0, 0, 0.03)).multiply(T.makeRotationX(0.42)); card(k, 0, hex, M, 0.46, k === 1 ? 0.44 : 0.37, [Math.sin(a) * 0.35, 0.93, Math.cos(a) * 0.35]); }
  { const hex = cols[cols.length - 1], k = kindOf(hex); M.makeTranslation(0, k === 1 ? 0.27 : 0.25, 0.23).multiply(T.makeRotationX(-Math.PI / 2)); card(k, 1, hex, M, 0.46, 0.46, [0, 1, 0]); }
  const g = new THREE.BufferGeometry();
  for (const [n, a, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
  g.setIndex(idx); return g;
}
export const TUFT_FAR = 62;

export const TUFT_GLSL = `{ float _mx = max(diffuseColor.r / max(vColor.r, 0.001), max(diffuseColor.g / max(vColor.g, 0.001), diffuseColor.b / max(vColor.b, 0.001))); vec3 _raw = diffuseColor.rgb / max(vColor.rgb, vec3(0.001));
float _sat = 1.0 - min(_raw.r, min(_raw.g, _raw.b)) / max(_mx, 0.001), _bl = 1.0 - smoothstep(0.18, 0.42, _sat); vec3 _tone = vColor.rgb * (0.80 + 0.5 * vnoise(vW.xz * 1.7)) * mix(vec3(1.0), vec3(1.06, 0.72, 0.80), 0.7 * step(0.62, vnoise(vW.xz * 0.9 + 5.0)));
diffuseColor.rgb = mix(_raw * vec3(0.78, 0.92, 0.70), _tone * min(_raw * 2.0, vec3(0.96)), _bl);
diffuseColor.a *= 1.0 + 0.32 * max(0.0, log2(max(fwidth(vMapUv.x) * 1024.0, 1.0)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.075, 0.05), smoothstep(0.2, 0.5, uSnow)); }`;
// leaves stir in the wind
export const TUFT_SWAY = `#include <begin_vertex>
#ifdef USE_INSTANCING
{ float _ph = dot(instanceMatrix[3].xz, vec2(1.7, 2.3)); transformed.xz += vec2(sin(uTime * 1.7 + _ph), cos(uTime * 1.3 + _ph * 1.3)) * 0.045 * position.y * (0.6 + 0.4 * sin(uTime * 0.37 + _ph * 0.1)); }
#endif`;

export const FLOWER_GLSL = `vec2 _q = vW.xz; float _fa = fwidth(_q.x) + fwidth(_q.y);
vec3 _b = diffuseColor.rgb; _b = mix(_b, _b * vec3(1.05, 0.52, 0.60), 0.75 * smoothstep(0.50, 0.66, vnoise(_q * 0.55 + 3.0))) * (0.84 + 0.32 * vnoise(_q * 1.9));
vec3 _lf = vec3(0.040, 0.082, 0.020) * (0.55 + 0.9 * vnoise(_q * 27.0)), _far = mix(_lf, _b, 0.56) * (0.80 + 0.40 * vnoise(_q * 5.3)); float _nr = 1.0 - smoothstep(0.02, 0.12, _fa);
if (_nr > 0.0) { vec2 _v = voronoiFast(_q * 8.5); _far = mix(_far, mix(_lf, _b * (0.70 + 0.75 * fract(_v.y * 7.31)), smoothstep(0.44, 0.20, _v.x) * step(0.24, fract(_v.y * 5.7))), _nr); }
if (vWN.y < 0.45) _far = vec3(0.034, 0.062, 0.017) * (0.35 + 1.1 * vnoise(vec2((_q.x + _q.y) * 26.0, vW.y * 19.0)));
diffuseColor.rgb = mix(_far, vec3(0.085, 0.06, 0.045), smoothstep(0.2, 0.5, uSnow));`;
