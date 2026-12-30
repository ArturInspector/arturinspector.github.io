import * as THREE from 'three';
import { makeRng } from './config.js';
import { msUniforms, MS_PARS } from './weather.js';
import { NOISE_GLSL } from './shaders.js';
import { MIRROR_GLSL } from './mirror.js';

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

// Windows of the hand-made houses were one flat dark pane each. Every pane is found in the mesh (triangles of one plane that
// touch), told its own size and number, and gets a frame, a curtain or a blind just behind the glass and a room beyond.
// Wide panes by the pavement are shop windows.
export function windowRooms(mesh, scale = 1, low = 0) {
  if (mesh.userData.rooms || mesh.geometry.attributes.aWin) return true; mesh.userData.rooms = true;
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone(), P = g.attributes.position, N = g.attributes.normal, n = P.count; if (!N || n > 60000) return false;
  const v = new THREE.Vector3(), nm = new THREE.Vector3(), m3 = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld), pos = [], nor = [], up = Array.from({ length: n / 3 }, (_, i) => i), at = new Map();
  const find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).multiplyScalar(scale); nm.fromBufferAttribute(N, i).applyMatrix3(m3).normalize(); pos.push([v.x, v.y, v.z]); nor.push([nm.x, nm.y, nm.z]); }
  for (let i = 0; i < n; i++) {
    const p = pos[i], q = nor[i], k = `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)},${Math.round(p[2] * 50)},${Math.round(q[0] * 8)},${Math.round(q[1] * 8)},${Math.round(q[2] * 8)}`, t = (i / 3) | 0;
    if (at.has(k)) up[find(t)] = find(at.get(k)); else at.set(k, t);
  }
  const box = new Map(), side = (i) => { const q = nor[i], l = Math.hypot(q[0], q[2]) || 1; return [q[2] / l, -q[0] / l]; };
  for (let i = 0; i < n; i++) { const f = find((i / 3) | 0), [tx, tz] = side(i), a = pos[i][0] * tx + pos[i][2] * tz, y = pos[i][1]; let b = box.get(f); if (!b) box.set(f, b = [1e9, -1e9, 1e9, -1e9, box.size]); b[0] = Math.min(b[0], a); b[1] = Math.max(b[1], a); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); }
  const win = new Float32Array(n * 4), id = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const b = box.get(find((i / 3) | 0)), [tx, tz] = side(i), W = b[1] - b[0], H = b[3] - b[2], ok = Math.abs(nor[i][1]) < 0.4 && W > 0.35 && H > 0.35;
    win.set([pos[i][0] * tx + pos[i][2] * tz - b[0], pos[i][1] - b[2], W, H], i * 4); id.set([ok ? b[4] + 1 : 0, b[2] - low], i * 2);
  }
  g.setAttribute('aWin', new THREE.BufferAttribute(win, 4)); g.setAttribute('aWinId', new THREE.BufferAttribute(id, 2)); mesh.geometry = g; return true;
}

export function windowGlass(mat, shared, trade = true) {   // trade: wide panes below are shops; theatres, museums and a university have none
  if (mat.userData.room) return; mat.userData.room = true; tex ??= goods();
  mat.map = null; mat.color.set(0x0b0d0f); mat.roughness = 0.07; mat.metalness = 0; mat.envMapIntensity = 0.7;
  mat.customProgramCacheKey = () => `window-room-${trade}`;
  mat.onBeforeCompile = (s) => {
    s.uniforms.tGoods = { value: tex }; s.uniforms.uNight = shared.uNight; s.uniforms.uSnow = shared.uSnow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWin; attribute vec2 aWinId; varying vec4 vWin; varying vec2 vWinId; varying vec3 vRoomP; varying vec3 vRoomN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWin = aWin; vWinId = aWinId; vRoomP = (modelMatrix * vec4(position, 1.0)).xyz; vRoomN = mat3(modelMatrix) * objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${NOISE_GLSL}
uniform sampler2D tGoods; uniform float uNight, uSnow; varying vec4 vWin; varying vec2 vWinId; varying vec3 vRoomP; varying vec3 vRoomN;
${MIRROR_GLSL}
float wh(float a) { return fract(sin(a * 12.9898 + 4.1) * 43758.5453); }
vec4 winLook() {                                                   // colour of what is behind the pane; w: share of the frame
  float id = floor(vWinId.x + 0.5), base = vWinId.y; vec4 wp = vWin; if (id < 0.5) return vec4(0.02, 0.022, 0.025, 0.0);
  bool lobby = false;${trade ? '' : ` if (wp.z > 14.0) {   // one sheet of glass behind a whole front: storeys and rooms of its own
    lobby = base < 1.6; float cw0 = wp.z / floor(wp.z / 3.1 + 0.5), ch0 = lobby ? wp.w : wp.w / max(1.0, floor(wp.w / 3.6 + 0.5)); vec2 c0 = floor(wp.xy / vec2(cw0, ch0)); id += c0.x * 7.0 + c0.y * 131.0; base += c0.y * ch0; wp = vec4(wp.xy - c0 * vec2(cw0, ch0), cw0, ch0); }`}
  float W = wp.z, H = wp.w;
  vec2 px = fwidth(vWin.xy) + 1e-5; bool shop = ${trade} && W > 1.9 && H > 1.5 && base < 1.6;
  float n = max(1.0, floor(W / (shop ? 2.1 : 0.95) + 0.5)), cw = W / n, bar = shop ? 0.035 : 0.045, cx = abs(fract(wp.x / cw + 0.5) - 0.5) * cw;
  float fr = 1.0 - smoothstep(bar - px.x * 0.5, bar + px.x, cx); float ey = min(wp.y, H - wp.y);
  fr = max(fr, 1.0 - smoothstep(bar * 1.4 - px.y * 0.5, bar * 1.4 + px.y, ey));
  if (!shop && H > 1.7) fr = max(fr, 1.0 - smoothstep(bar - px.y * 0.5, bar + px.y, abs(wp.y - H * 0.70)));
  fr *= clamp(0.12 / max(px.x, px.y), 0.25, 1.0);
  float room = shop ? floor(id * 0.5) : id, R = wh(room), R2 = wh(room + 31.0), R3 = wh(room + 77.0);
  vec3 nn = normalize(vec3(vRoomN.x, 0.0, vRoomN.z) + 1e-5), e = normalize(vRoomP - cameraPosition), t = vec3(nn.z, 0.0, -nn.x);
  vec3 d = vec3(dot(e, t), e.y, max(0.03, -dot(e, nn))); d.x = d.x < 0.0 ? min(d.x, -1e-4) : max(d.x, 1e-4); d.y = d.y < 0.0 ? min(d.y, -1e-4) : max(d.y, 1e-4);
  float mx = shop ? 0.05 : 0.7, fl = min(shop ? base : 0.85, base + 0.02), D = shop ? 3.6 : 2.6 + 2.4 * R; vec3 B = vec3(W + 2.0 * mx, H + fl + 0.35, D), p = vec3(wp.x + mx, wp.y + fl, 0.0);
  vec3 k = vec3(((d.x > 0.0 ? B.x : 0.0) - p.x) / d.x, ((d.y > 0.0 ? B.y : 0.0) - p.y) / d.y, D / d.z); float m = min(k.x, min(k.y, k.z)); vec3 q = p + d * m, c;
  bool back = k.z <= min(k.x, k.y), wall = back || k.x <= k.y;
  vec3 paint = mix(mix(vec3(0.62, 0.57, 0.48), vec3(0.50, 0.56, 0.58), step(0.5, R2)), vec3(0.66, 0.60, 0.55), step(0.8, R2));
  if (shop && wall) { float al = back ? q.x : q.z + 1.3, kind = floor(R * 4.0); vec2 cell = vec2(mod(kind, 2.0), 1.0 - floor(kind / 2.0)), uv = vec2(fract(al / 2.6), clamp(q.y / 2.5, 0.0, 1.0));
    vec2 gx = vec2(dFdx(vWin.x), dFdx(vWin.y)), gy = vec2(dFdy(vWin.x), dFdy(vWin.y)); c = q.y > 2.5 ? vec3(0.6) : textureGrad(tGoods, (cell + clamp(uv, 0.006, 0.994)) * 0.5, gx * 0.19, gy * 0.19).rgb; }
  else if (wall) {
    c = paint; float al = (back ? q.x : q.z) + R3 * 2.0, w1 = step(abs(fract(al / 2.3) - 0.5), 0.17 + 0.1 * R3);
    c = mix(c, mix(vec3(0.22, 0.13, 0.08), vec3(0.45, 0.38, 0.30), R3), w1 * step(q.y, 1.0 + 1.1 * R));             // a wardrobe, a sofa
    c = mix(c, vec3(0.55, 0.30, 0.18) * (0.6 + R), step(abs(fract(al / 1.7 + 0.3) - 0.5), 0.14) * step(abs(q.y - 1.75), 0.24));   // a picture
  } else if (d.y < 0.0) c = vec3(0.30, 0.21, 0.14);
  else { c = vec3(0.72); float l = shop ? step(abs(fract(q.x / 1.47) - 0.5), 0.09) * step(0.2, fract(q.z / 1.6)) : 1.0 - smoothstep(0.10, 0.22, length(q.xz - vec2(B.x, D) * 0.5)); c = mix(c, vec3(4.0, 3.8, 3.4), l); }
  c *= mix(1.0, 0.45, q.z / D);
  bool lit = shop ? R2 > 0.12 : lobby || wh(id + 13.0) < 0.46; vec3 lamp = shop ? vec3(0.85, 0.76, 0.62) : mix(vec3(0.95, 0.66, 0.36), vec3(0.74, 0.80, 0.86), step(0.72, R3));
  c *= mix(shop ? vec3(0.40, 0.39, 0.37) : vec3(0.13, 0.135, 0.14), lit ? lamp * 0.8 : vec3(0.006, 0.007, 0.010), uNight);
  if (!shop && !lobby) {                                                    // what hangs right behind the glass
    vec3 z = p + d * (0.11 / d.z); float x = (z.x - mx) / W, y = (z.y - fl) / H, side = min(x, 1.0 - x), kind = wh(id + 5.0), op = 0.08 + 0.26 * wh(id + 9.0), a = 0.0, fold = 0.78 + 0.22 * sin(z.x * 46.0 + 2.0 * sin(z.x * 13.0)); vec3 h = vec3(0.0);
    if (kind < 0.34) { h = mix(mix(vec3(0.46, 0.16, 0.13), vec3(0.62, 0.52, 0.36), step(0.35, R3)), vec3(0.22, 0.34, 0.33), step(0.75, R3)) * fold; a = smoothstep(op + 0.01, op - 0.01, side); }
    else if (kind < 0.64) { h = vec3(0.80, 0.79, 0.75) * fold; a = 0.62; }
    else if (kind < 0.80) { h = vec3(0.70, 0.69, 0.65) * (0.72 + 0.28 * smoothstep(0.1, 0.5, fract(z.y / 0.05))); a = step(1.0 - y, 0.35 + 0.65 * R2) * 0.93; }
    c = mix(c, h * mix(vec3(0.30), lit ? lamp * 0.42 : vec3(0.012, 0.013, 0.018), uNight), a * step(0.0, x) * step(x, 1.0));
  }
  return vec4(c, clamp(fr, 0.0, 1.0));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec4 winC = winLook(); diffuseColor.rgb = mix(diffuseColor.rgb, ${trade} && vWin.z > 1.9 && vWin.w > 1.5 && vWinId.y < 1.6 ? vec3(0.09, 0.095, 0.10) : vec3(0.62, 0.61, 0.58), winC.a);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, winC.a);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 wv = normalize(vRoomP - cameraPosition), wn = normalize(vRoomN); if (dot(wv, wn) > 0.0) wn = -wn; float wi = vWinId.x + floor(vWin.x / 0.95) * 3.0, wF = 0.13 + 0.87 * pow(1.0 - abs(dot(wv, wn)), 4.0);   // every sash hangs a little differently and catches its own piece of the street
  wn = normalize(wn + (vec3(wh(wi), wh(wi + 5.0), wh(wi + 9.0)) - 0.5) * 0.05); totalEmissiveRadiance += (winC.rgb * (1.0 - 0.75 * wF) + cityMirror(reflect(wv, wn), vRoomP) * wF * mix(0.95, 0.7, uNight)) * (1.0 - winC.a); }`);
  };
  mat.needsUpdate = true;
}

// Walls that have stood in the rain: splashes and dust by the ground, drips from above, a tone that is never quite even
const plain = new THREE.MeshStandardMaterial().onBeforeCompile;
export function weathered(mat, ground, light = '', shared = null) {   // light: GLSL of the evening lamps (src/heroes.js)
  if (mat.userData.aged || mat.onBeforeCompile !== plain || !mat.isMeshStandardMaterial || mat.transparent || mat.emissiveMap || mat.metalness > 0.5 || (mat.emissive?.getHex() && mat.emissiveIntensity > 0)) return; mat.userData.aged = true;
  const key = `aged-${ground.toFixed(1)}${light ? `-lit${[...light].reduce((q, ch) => (q * 31 + ch.charCodeAt(0)) | 0, 7)}` : ''}`; mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (s) => {
    msUniforms(s.uniforms); if (light) s.uniforms.uNight = shared.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAgeP; varying vec3 vAgeN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAgeP = (modelMatrix * vec4(position, 1.0)).xyz; vAgeN = mat3(modelMatrix) * objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${MS_PARS}
vec3 gAgeN = vec3(0.0);${light ? '\nuniform float uNight; vec3 gLit = vec3(0.0);' : ''}
varying vec3 vAgeP; varying vec3 vAgeN;
float ageH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float ageV(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ageH(i), ageH(i + vec2(1, 0)), f.x), mix(ageH(i + vec2(0, 1)), ageH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 an = normalize(vAgeN + 1e-5); float side = 1.0 - smoothstep(0.35, 0.7, abs(an.y)), h = vAgeP.y - ${ground.toFixed(2)}, a = abs(an.x) > abs(an.z) ? vAgeP.z : vAgeP.x;
  float far = clamp(1.0 - length(vViewPosition) / 260.0, 0.0, 1.0);
  float tone = ageV(vec2(a, h) * 0.23) * 0.6 + ageV(vec2(a, h) * 0.9 + 7.0) * 0.4;
  float drip = smoothstep(0.52, 0.95, ageV(vec2(a * 3.1, h * 0.16)) * 0.65 + ageV(vec2(a * 9.0, h * 0.35 + 3.0)) * 0.35) * smoothstep(0.35, 0.75, ageV(vec2(a * 0.21, h * 0.12) + 19.0));
  float splash = smoothstep(1.3, 0.0, h + 0.7 * ageV(vec2(a * 1.7, h * 1.2)) - 0.25);
  vec3 c = diffuseColor.rgb; c *= mix(1.0, 0.86 + 0.24 * tone, side); c = mix(c, c * vec3(0.60, 0.56, 0.50), drip * 0.55 * side * (0.4 + 0.6 * far)); c = mix(c, c * vec3(0.55, 0.50, 0.43), splash * 0.62 * side);
  // trowelled plaster: grain and waves that the light catches at a flat angle, rain streaks and soot as on every other wall of the city
  if (side > 0.5) { vec2 ap = vec2(a, h); vec3 grain = vec3(0.0, 0.0, 1.0), at = normalize(vec3(-an.z, 0.0, an.x)); if (abs(an.x) <= abs(an.z)) at *= -sign(an.z); else at *= sign(an.x);
    msConcrete(c, grain, ap * 1.15, 0.55); vec2 w0 = vec2(ageV(ap * 1.3 + 0.12) - ageV(ap * 1.3 - vec2(0.12, -0.12)), ageV(ap * 1.3 + 0.12) - ageV(ap * 1.3 + vec2(0.12, -0.12)));
    msAge(c, ap, h, 0.55); gAgeN = (at * (grain.x + w0.x * 0.35) + vec3(0.0, 1.0, 0.0) * (grain.y + w0.y * 0.35)) * far; }
  diffuseColor.rgb = c;${light ? `
  if (uNight > 0.01) { vec3 gl = vec3(0.0), n = an; ${light} gLit = gl * uNight; }` : ''} }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${light ? '\ntotalEmissiveRadiance += diffuseColor.rgb * gLit;' : ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(gAgeN, 0.0)).xyz * 0.8);');
  };
  mat.needsUpdate = true;
}
