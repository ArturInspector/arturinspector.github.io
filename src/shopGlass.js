import * as THREE from 'three';
import { makeRng } from './config.js';

// Shop windows with a room behind them (interior mapping): the pane is flat, the ray of the eye goes on through it and meets
// shelves, a floor and a ceiling with lamps. Four kinds of shop: groceries, clothes, a cafe, household goods.
function goods() {
  const S = 1024, h = S / 2, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), r = makeRng(41), pick = (a) => a[Math.floor(r.next() * a.length)];
  const cell = (i, bg, f) => { g.save(); g.translate((i % 2) * h, Math.floor(i / 2) * h); g.beginPath(); g.rect(0, 0, h, h); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, h, h); f(); g.restore(); };
  const shade = (x, y, w, t) => { const l = g.createLinearGradient(x, 0, x + w, 0); l.addColorStop(0, '#0005'); l.addColorStop(0.35, '#fff3'); l.addColorStop(1, '#0006'); g.fillStyle = l; g.fillRect(x, y, w, t); };
  const shelves = (rows, col, item) => { const H = h / rows; for (let j = 0; j < rows; j++) { const y = (j + 1) * H - 9; for (let x = 4; x < h - 14;) x += item(x, y, H - 20) + 2; g.fillStyle = col; g.fillRect(0, y, h, 9); g.fillStyle = '#0006'; g.fillRect(0, y + 9, h, 7); g.fillStyle = '#f4f1e2'; for (let x = 12; x < h; x += 46) g.fillRect(x, y + 1, 20, 7); } };
  const food = ['#b8322a', '#d9a22c', '#e9e2cf', '#3f7d46', '#2f5a8f', '#8a4a24', '#d8d8d2', '#c96a2b', '#6b2340'];
  cell(0, '#6d665b', () => { let c, w, n = 0, kind; shelves(6, '#cfcac0', (x, y, H) => {
    if (n-- <= 0) { n = 3 + Math.floor(r.next() * 6); c = pick(food); w = 11 + r.next() * 18; kind = r.next(); }
    const t = H * (kind < 0.4 ? 0.85 : 0.68); g.fillStyle = c;
    if (kind < 0.4) { g.fillRect(x, y - t * 0.68, w, t * 0.68); g.fillRect(x + w * 0.34, y - t, w * 0.32, t * 0.4); } else g.fillRect(x, y - t, w, t);
    shade(x, y - t * 0.68, w, t * 0.68); g.fillStyle = '#fffc'; g.fillRect(x + 1, y - t * 0.45, w - 2, t * 0.18); return w; }); });
  cell(1, '#cbc2b4', () => { for (const y0 of [36, 280]) { g.fillStyle = '#55504a'; g.fillRect(0, y0, h, 6); for (let x = 8; x < h - 30;) { const w = 17 + r.next() * 15, l = 120 + r.next() * 70; g.fillStyle = pick(['#23262e', '#8f2f35', '#c9b89a', '#4d5d78', '#e9e5dc', '#5b6a4c', '#a8746a', '#1a1a1c']); g.beginPath(); g.moveTo(x + w * 0.35, y0 + 10); g.lineTo(x + w * 0.65, y0 + 10); g.lineTo(x + w, y0 + 30); g.lineTo(x + w * 0.95, y0 + l); g.lineTo(x, y0 + l); g.lineTo(x, y0 + 30); g.fill(); shade(x, y0 + 26, w, l - 26); x += w + 1; } } });
  cell(2, '#7a4f35', () => { for (let y = 0; y < h; y += 32) for (let x = -(y % 64) / 2; x < h; x += 64) { g.fillStyle = pick(['#8a5a3c', '#80533a', '#724a33', '#93623f']); g.fillRect(x, y, 62, 30); } g.fillStyle = '#23211e'; g.fillRect(70, 90, 370, 170); g.strokeStyle = '#b08a55'; g.lineWidth = 8; g.strokeRect(70, 90, 370, 170); g.fillStyle = '#e8e2d2'; g.textAlign = 'center'; g.font = 'bold 40px Arial'; g.fillText('МЕНЮ', 255, 136); for (let i = 0; i < 5; i++) { g.globalAlpha = 0.7; g.fillRect(96, 158 + i * 19, 130 + r.next() * 90, 6); g.fillRect(380, 158 + i * 19, 34, 6); } g.globalAlpha = 1; g.fillStyle = '#3b2618'; g.fillRect(0, 340, h, 172); g.fillStyle = '#c7a274'; g.fillRect(0, 332, h, 12); });
  cell(3, '#8d9196', () => shelves(4, '#5b6066', (x, y, H) => { const w = 34 + r.next() * 50, t = H * (0.5 + r.next() * 0.45); g.fillStyle = pick(['#e6e8ea', '#2b2e33', '#c8ccd0', '#9a2f28', '#3a6ea0', '#d8b04a']); g.fillRect(x, y - t, w, t); shade(x, y - t, w, t); g.fillStyle = '#1115'; g.fillRect(x + 6, y - t + 7, w - 12, t * 0.45); return w; }));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

let tex = null;
export function shopInterior(mat, shared) {
  if (mat.userData.room) return; mat.userData.room = true;
  tex ??= goods(); mat.map = null; mat.emissiveMap = null; mat.vertexColors = false; mat.color.set(0xffffff); mat.emissive.set(0x000000); mat.roughness = 0.08; mat.metalness = 0;
  mat.customProgramCacheKey = () => 'shop-room';
  mat.onBeforeCompile = (s) => {
    s.uniforms.tGoods = { value: tex }; s.uniforms.uNight = shared.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoomP; varying vec3 vRoomN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoomP = (modelMatrix * vec4(position, 1.0)).xyz; vRoomN = mat3(modelMatrix) * objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D tGoods; uniform float uNight; varying vec3 vRoomP; varying vec3 vRoomN;
float roomH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 roomLook() {
  vec3 n = normalize(vec3(vRoomN.x, 0.0, vRoomN.z) + 1e-5), e = normalize(vRoomP - cameraPosition); if (dot(n, e) > 0.0) n = -n;
  vec3 t = vec3(n.z, 0.0, -n.x); const float W = 4.4, H = 3.3, D = 4.0;
  float a = dot(vRoomP, t), id = floor(a / W); vec3 p = vec3(a - id * W, clamp(vRoomP.y - 0.15, 0.02, H - 0.02), 0.0), d = vec3(dot(e, t), e.y, max(0.02, -dot(e, n)));
  d.x = d.x < 0.0 ? min(d.x, -1e-4) : max(d.x, 1e-4); d.y = d.y < 0.0 ? min(d.y, -1e-4) : max(d.y, 1e-4);
  vec2 gx = vec2(dFdx(a), dFdx(vRoomP.y)), gy = vec2(dFdy(a), dFdy(vRoomP.y));
  vec3 k = vec3(((d.x > 0.0 ? W : 0.0) - p.x) / d.x, ((d.y > 0.0 ? H : 0.0) - p.y) / d.y, D / d.z);
  float m = min(k.x, min(k.y, k.z)), kind = floor(roomH(vec2(floor(id / 3.0), floor(dot(vRoomP, n) / 6.0))) * 4.0); vec3 q = p + d * m, c;
  vec2 cell = vec2(mod(kind, 2.0), 1.0 - floor(kind / 2.0)); bool isle = false;
  float ki = 1.7 / d.z; vec3 qi = p + d * ki;                                       // a low stand in the middle of the room
  if (ki < m && qi.y < 1.25 && qi.x > 0.7 && qi.x < W - 0.7) { q = qi; m = ki; isle = true; }
  if (isle || k.z <= min(k.x, k.y) || k.x <= k.y) {
    float along = isle || k.z <= min(k.x, k.y) ? q.x : q.z + 1.3; vec2 uv = vec2(fract(along / 2.6), clamp(q.y / 2.5, 0.0, 1.0));
    c = q.y > 2.5 ? vec3(0.62, 0.60, 0.56) : textureGrad(tGoods, (cell + clamp(uv, 0.006, 0.994)) * 0.5, gx * 0.19, gy * 0.19).rgb;
  } else if (d.y < 0.0) { vec2 f = floor(q.xz / 0.55); c = mix(vec3(0.42, 0.40, 0.37), vec3(0.50, 0.48, 0.44), mod(f.x + f.y, 2.0)); }
  else { c = vec3(0.60); float l = step(abs(fract(q.x / 1.47) - 0.5), 0.09) * step(0.2, fract(q.z / 1.6)); c = mix(c, vec3(4.0, 3.8, 3.4), l); }
  return c * mix(1.0, 0.55, q.z / D) * mix(0.75, 1.0, q.y / H);
}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 roomC = roomLook(); diffuseColor.rgb = vec3(0.012);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += roomC * mix(vec3(0.26, 0.25, 0.24), vec3(0.85, 0.74, 0.58), uNight);');
  };
  mat.needsUpdate = true;
}
