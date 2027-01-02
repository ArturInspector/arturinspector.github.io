import { fit } from './phoneMem.js';
import * as THREE from 'three';
import { poleAds } from './poleAds.js';
import { busy } from './busy.js';
import { lots } from './lots.js';
import { greenery, GREEN } from './greenery.js';
import { outerList } from './outerLife.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Field } from './field.js';
import { lighter } from './lod.js';
import { WEAR } from './wear.js';
import { parade } from './parade.js';
import { SIDEWALK_Y, clamp } from './config.js';

// What stands along the pavements of a living street: stalls, benches with a bin, advertising lights, rows of rental scooters,
// tables of the summer cafes. Set out once by the kerbs of the traffic lanes, the same in every game; every kind is one mesh
// round the camera (field.js), and all of it can be knocked over (breakables.js knows them by name).
export const PI = Math.PI, frac = (v) => v - Math.floor(v), rnd = (a, b) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
const C = new THREE.Color(), lin = (hex) => C.set(hex).toArray();

// ---- small models out of boxes and tubes, colour in the vertices, roughness and metal in uv
export const paint = (g, hex, rough = 0.7, metal = 0) => {
  const n = g.attributes.position.count, c = new Float32Array(n * 3), u = new Float32Array(n * 2), [r, gg, b] = lin(hex);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; u[i * 2] = rough; u[i * 2 + 1] = metal; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  return g.index ? g : g.setIndex([...Array(n).keys()]);
};
export const box = (w, h, d, x, y, z, hex, rough, metal, turn) => { const g = new THREE.BoxGeometry(w, h, d); if (turn) g.applyMatrix4(turn); return paint(g.translate(x, y, z), hex, rough, metal); };
export const rod = (a, b, r, hex, rough, metal, sides = 6) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1, sides < 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2), hex, rough, metal);
};
export const wheel = (r, w, x, y, z, hex) => paint(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(PI / 2).translate(x, y, z), hex, 0.85);

export function kickScooter(hex) {
  const k = 0x1b1d20;
  return mergeGeometries([
    box(0.15, 0.045, 0.62, 0, 0.155, -0.08, k, 0.8), box(0.155, 0.02, 0.60, 0, 0.128, -0.08, hex, 0.45),                      // deck
    rod([0, 0.16, 0.22], [0, 0.24, 0.42], 0.035, hex, 0.45), rod([0, 0.16, 0.50], [0, 1.12, 0.33], 0.024, hex, 0.4, 0.2),       // neck and stem
    box(0.07, 0.16, 0.07, 0, 0.92, 0.39, k, 0.5), rod([-0.25, 1.13, 0.33], [0.25, 1.13, 0.33], 0.016, k, 0.6), rod([-0.27, 1.13, 0.33], [-0.15, 1.13, 0.33], 0.022, 0x0c0d0f, 0.95), rod([0.15, 1.13, 0.33], [0.27, 1.13, 0.33], 0.022, 0x0c0d0f, 0.95),
    wheel(0.115, 0.05, 0, 0.115, 0.50, 0x101113), wheel(0.115, 0.05, 0, 0.115, -0.46, 0x101113), wheel(0.05, 0.056, 0, 0.115, 0.50, 0xb9bdc2), wheel(0.05, 0.056, 0, 0.115, -0.46, 0xb9bdc2),
    box(0.075, 0.02, 0.24, 0, 0.245, 0.48, k, 0.7), box(0.075, 0.02, 0.26, 0, 0.245, -0.46, k, 0.7), box(0.05, 0.03, 0.012, 0, 0.21, -0.595, 0xb01812, 0.4), rod([0.06, 0.13, -0.2], [0.17, 0.02, -0.24], 0.01, 0x9a9da1, 0.4, 0.8),
  ]);
}

function terrace(hex, hex2) {
  const parts = [paint(new THREE.CylinderGeometry(0.40, 0.40, 0.03, 18).translate(0, 0.74, 0), 0xe9e6de, 0.4), rod([0, 0, 0], [0, 2.42, 0], 0.022, 0xd8d8d4, 0.35, 0.6), paint(new THREE.CylinderGeometry(0.24, 0.28, 0.07, 14).translate(0, 0.035, 0), 0x55575a, 0.9)];
  // the umbrella: eight gores in two colours with a valance
  const top = new THREE.ConeGeometry(1.32, 0.46, 8, 1, true).toNonIndexed(); paint(top, hex, 0.9);
  const skirt = new THREE.CylinderGeometry(1.32, 1.30, 0.17, 8, 1, true).toNonIndexed(); paint(skirt, hex2, 0.9);
  const c = top.attributes.color.array, b = lin(hex2); for (let i = 0; i < c.length / 9; i++) if (i % 2) for (let v = 0; v < 3; v++) c.set(b, i * 9 + v * 3);
  parts.push(top.translate(0, 2.40, 0), skirt.translate(0, 2.085, 0));
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2 + PI / 4 + (i % 2) * 0.22, s = Math.sin(a), k = Math.cos(a), one = [];
    one.push(box(0.42, 0.03, 0.42, 0, 0.44, 0, 0xf0efe9, 0.45), box(0.42, 0.42, 0.03, 0, 0.68, 0.2, 0xf0efe9, 0.45, 0, new THREE.Matrix4().makeRotationX(0.12)));
    for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) one.push(box(0.03, 0.43, 0.03, x, 0.215, z, 0xe2e1da, 0.5));
    const g = mergeGeometries(one); g.rotateY(a); g.translate(s * 0.74, 0, k * 0.74); parts.push(g);
  }
  parts.push(box(0.09, 0.16, 0.07, 0.12, 0.835, 0.05, 0xd9e6ea, 0.1), paint(new THREE.CylinderGeometry(0.045, 0.035, 0.09, 8).translate(-0.12, 0.8, -0.1), 0xffffff, 0.3), paint(new THREE.CylinderGeometry(0.045, 0.035, 0.09, 8).translate(0.02, 0.8, 0.2), 0x9a5a28, 0.3));
  // what stays whole when a car goes through it: table, umbrella on its pole, four chairs, the things on the table
  [0, 1, 0, 1, 1, 2, 3, 4, 5, 6, 7, 8].forEach((n, i) => parts[i].setAttribute('piece', new THREE.BufferAttribute(new Float32Array(parts[i].attributes.position.count).fill(n), 1)));
  return mergeGeometries(parts);
}

function adFrame() {
  const k = 0x2b2e33;
  return mergeGeometries([box(0.30, 0.55, 0.12, 0, 0.275, 0, k, 0.5, 0.5), box(1.32, 0.07, 0.17, 0, 0.56, 0, k, 0.4, 0.5), box(1.32, 0.12, 0.17, 0, 2.475, 0, k, 0.4, 0.5), box(0.06, 1.86, 0.17, -0.63, 1.5, 0, k, 0.4, 0.5), box(0.06, 1.86, 0.17, 0.63, 1.5, 0, k, 0.4, 0.5), box(0.7, 0.05, 0.4, 0, 0.02, 0, 0x6c6b66, 0.95)]);
}
const adFaces = () => mergeGeometries([new THREE.PlaneGeometry(1.2, 1.82).translate(0, 1.505, 0.076), new THREE.PlaneGeometry(1.2, 1.82).rotateY(PI).translate(0, 1.505, -0.076)]);

// eight posters of made-up firms, drawn here
export function posters() {
  const W = 340, H = 512, cv = document.createElement('canvas'); cv.width = W * 4; cv.height = H * 2;
  const g = cv.getContext('2d'), F = '"DejaVu Sans Condensed", "Arial Narrow", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = (t, y, h, w = 0.86, color = '#fff', bold = true) => { g.save(); g.font = `${bold ? 'bold ' : ''}100px ${F}`; g.fillStyle = color; g.translate(W / 2, y); const k = Math.min((W * w) / g.measureText(t).width, h / 74); g.scale(k, Math.min(h / 74, k * 1.35)); g.fillText(t, 0, 4); g.restore(); };
  const sky = (a, b) => { const l = g.createLinearGradient(0, 0, 0, H); l.addColorStop(0, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(0, 0, W, H); };
  const ball = (x, y, r, c) => { const l = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); l.addColorStop(0, '#fff'); l.addColorStop(0.35, c); l.addColorStop(1, '#0006'); g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = l; g.globalAlpha = 0.6; g.fill(); g.globalAlpha = 1; };
  const hills = (y, c, k, h) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 6) g.lineTo(x, y - h * Math.abs(Math.sin(x * k + y) + 0.5 * Math.sin(x * k * 2.7 + 1))); g.lineTo(W, H); g.fill(); };
  const draw = [
    () => { sky('#f39a1d', '#c8430f'); g.fillStyle = '#7d2408'; g.beginPath(); g.ellipse(W / 2, 318, 130, 26, 0, 0, 7); g.fill(); g.fillStyle = '#d99136'; g.beginPath(); g.moveTo(58, 318); g.quadraticCurveTo(W / 2, 96, 282, 318); g.quadraticCurveTo(W / 2, 366, 58, 318); g.fill(); g.strokeStyle = '#8c4f16'; g.lineWidth = 5; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(W / 2, 330 - i * 26, 96 - i * 17, 3.6, 5.8); g.stroke(); } fit('САМСА', 70, 84); fit('горячее, чем новости', 424, 34); fit('КРУГЛОСУТОЧНО', 474, 26, 0.6, '#ffe2a8'); },
    () => { sky('#123a6b', '#071a33'); for (const [x, y, r] of [[118, 300, 62], [214, 286, 54], [168, 212, 50], [246, 344, 40], [84, 372, 34]]) ball(x, y, r, '#efe9dc'); fit('КУРУТ', 72, 88); fit('твёрдый характер', 438, 36, 0.86, '#bfe0ff'); fit('с 1 сома', 482, 24, 0.5, '#ffd34d'); },
    () => { sky('#f5ead0', '#d3a762'); g.fillStyle = '#8a5a2b'; g.beginPath(); g.moveTo(106, 160); g.lineTo(234, 160); g.lineTo(216, 376); g.lineTo(124, 376); g.fill(); g.fillStyle = '#e8d3a4'; g.beginPath(); g.ellipse(W / 2, 162, 64, 16, 0, 0, 7); g.fill(); g.fillStyle = '#ffffff55'; g.fillRect(128, 186, 14, 160); fit('МАКСЫМ', 78, 74, 0.86, '#5a2d0c'); fit('и жара не страшна', 428, 34, 0.86, '#5a2d0c'); fit('холодный, из бочки', 474, 24, 0.7, '#8a4a18'); },
    () => { sky('#3a0f6b', '#0c0420'); g.strokeStyle = '#ff3d8b'; g.lineWidth = 7; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(40 + i * 33, 330); g.lineTo(40 + i * 33, 330 - 40 - 110 * Math.abs(Math.sin(i * 1.7))); g.stroke(); } g.fillStyle = '#e0a34a'; g.beginPath(); g.ellipse(W / 2, 300, 44, 62, 0, 0, 7); g.fill(); g.fillRect(W / 2 - 9, 120, 18, 160); fit('КОМУЗ', 62, 66); fit('+ БАС', 112, 40, 0.5, '#ff7ab0'); fit('одна ночь, три струны', 402, 32); fit('СУББОТА 20:00', 462, 36, 0.7, '#ffd34d'); },
    () => { sky('#9fd0ee', '#eaf4f7'); hills(300, '#7f98ad', 0.021, 120); hills(360, '#5d7f63', 0.03, 60); g.fillStyle = '#e9e3d6'; g.fillRect(96, 210, 150, 200); g.fillStyle = '#3e5a72'; for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) g.fillRect(106 + x * 28, 222 + y * 26, 18, 15); fit('ВИД НА ГОРЫ', 60, 48, 0.88, '#143247'); fit('если нет смога', 108, 28, 0.7, '#143247'); g.fillStyle = '#c4261d'; g.fillRect(0, 432, W, 80); fit('ЖК «БИЙИК»', 472, 42); },
    () => { sky('#1f7a3d', '#0b3018'); hills(330, '#2c9a50', 0.012, 40); g.fillStyle = '#1a120c'; for (const [x, y, s] of [[104, 300, 1], [226, 282, 0.9]]) { g.save(); g.translate(x, y); g.scale(s, s); g.beginPath(); g.ellipse(0, 0, 46, 20, -0.1, 0, 7); g.fill(); g.fillRect(-38, 6, 8, 48); g.fillRect(-18, 10, 8, 50); g.fillRect(18, 8, 8, 50); g.fillRect(34, 2, 8, 46); g.beginPath(); g.ellipse(52, -24, 12, 26, 0.7, 0, 7); g.fill(); g.beginPath(); g.ellipse(-2, -40, 12, 24, 0.25, 0, 7); g.fill(); g.beginPath(); g.arc(4, -70, 11, 0, 7); g.fill(); g.restore(); } fit('КӨК-БӨРҮ', 64, 62); fit('КУБОК ГОРОДА', 116, 34, 0.7, '#ffd34d'); fit('вход свободный, шум обязателен', 440, 26); },
    () => { sky('#ffd21f', '#f2a900'); g.fillStyle = '#17191c'; g.fillRect(0, 372, W, 16); g.beginPath(); g.moveTo(44, 340); g.lineTo(70, 292); g.lineTo(118, 284); g.lineTo(146, 246); g.lineTo(226, 246); g.lineTo(262, 288); g.lineTo(300, 298); g.lineTo(304, 340); g.fill(); g.fillStyle = '#ffd21f'; g.beginPath(); g.moveTo(130, 284); g.lineTo(152, 256); g.lineTo(184, 256); g.lineTo(184, 284); g.fill(); g.fillRect(192, 256, 30, 28); g.fillStyle = '#17191c'; for (const x of [98, 250]) { g.beginPath(); g.arc(x, 346, 27, 0, 7); g.fill(); } g.fillStyle = '#ddd'; for (const x of [98, 250]) { g.beginPath(); g.arc(x, 346, 12, 0, 7); g.fill(); } fit('ТАКСИ', 66, 70, 0.8, '#17191c'); fit('«БАТЫР»', 132, 46, 0.7, '#c4161c'); fit('приедет раньше, чем выйдешь', 442, 28, 0.88, '#17191c'); },
    () => { sky('#2156d8', '#0c2a78'); g.fillStyle = '#ffcf24'; g.fillRect(92, 176, 156, 146); g.fillStyle = '#e0ab00'; g.fillRect(92, 176, 156, 26); g.fillStyle = '#17191c'; g.fillRect(118, 176, 10, 146); g.fillRect(212, 176, 10, 146); fit('НУЖЕН', 58, 50); fit('КУРЬЕР', 116, 62, 0.86, '#ffcf24'); fit('мопед дадим', 380, 40); fit('характер свой', 430, 34, 0.7, '#bcd0ff'); fit('ДОСТАВКА «НУРИК»', 480, 26, 0.8, '#ffcf24'); },
  ];
  draw.forEach((f, i) => { g.save(); g.translate((i % 4) * W, Math.floor(i / 4) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); f(); g.restore(); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// painted signboards over the melted letters of the ready stalls: five kinds, two wordings each
const BOARDS = {
  samsa: [2.72, 0.50, 0.12, 2.67, 1.062, [['САМСА · ТАНДЫР', '#f3c13a', '#5d1a10'], ['ЫСЫК САМСА', '#fff3d6', '#8a1f14']]],
  shawarma: [1.98, 0.34, -0.17, 2.075, 1.205, [['ШАУРМА · ГРИЛЬ 24', '#fff', '#c3161c'], ['ДОНЕР ОТ АЛИКА', '#ffd84a', '#a3121b']]],
  kiosk: [3.0, 0.44, 0.02, 2.675, 1.165, [['ПРОДУКТЫ · ТҮЛҮК', '#fff', '#b3126a'], ['МИНИ-МАРКЕТ «АЙ»', '#fff', '#8d1a78']]],
  coffee: [1.12, 0.52, 0, 0.62, 0.402, [['КОФЕ С СОБОЙ', '#f1dfc0', '#1c1a18'], ['КОФЕ · ЧАЙ', '#f6f0e4', '#22302a']]],
  kvass: [1.5, 0.42, 0, 1.12, 0.60, [['КВАС', '#8a1f14', '#f0c02a'], ['МАКСЫМ · ЖАРМА', '#5d1a10', '#f0c02a']]],
  ice: [1.02, 0.34, 0, 0.52, 0.345, [['МОРОЖЕНОЕ', '#fff', '#1f6fc4'], ['БАЛ МУЗДАК', '#fff', '#c3265c']]],
  corn: [0.86, 0.24, 0, 2.06, 0.43, [['ПОПКОРН', '#fff', '#c3161c'], ['СЛАДКАЯ ВАТА', '#c3161c', '#fff3f6']]],
  water: [1.04, 0.36, 0, 1.94, 0.462, [['ТАЗА СУУ', '#fff', '#1668b8'], ['ПИТЬЕВАЯ ВОДА', '#fff', '#0f8a9c']]],
  kymyz: [1.7, 0.42, 0, 2.18, 2.72, [['КЫМЫЗ · МАКСЫМ', '#fff', '#a3121b'], ['КЫМЫЗ ЖЕ ШОРО', '#5d1a10', '#f2e2b8']]],
  tyre: [2.6, 0.56, 0, 2.92, 1.26, [['ШИНОМОНТАЖ 24', '#17191c', '#f2c200'], ['ВУЛКАНИЗАЦИЯ', '#fff', '#b3161c']]],
  melon: [1.5, 0.36, 0, 0.30, 1.03, [['ДАРБЫЗ · КООН', '#1f5a26', '#f7e9b0'], ['АРБУЗЫ', '#fff', '#2a7a34']]],
  roots: [1.5, 0.34, -0.62, 0.60, 0.892, [['КАРТОШКА · ЛУК', '#1c1a16', '#f0c02a'], ['КАРТОШКА · ПИЯЗ', '#fff', '#7a3a1a']]],
};
let boardMat = null;
export function board(kind, shared) {
  const names = Object.keys(BOARDS), W = 768, H = 160, row = names.indexOf(kind), [w, h, x, y, z] = BOARDS[kind];
  if (!boardMat) {
    const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * names.length; const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
    names.forEach((n, j) => BOARDS[n][5].forEach(([t, ink, bg], i) => {
      const X = i * W, Y = j * H, k = (BOARDS[n][0] / BOARDS[n][1]) / (W / H); g.fillStyle = bg; g.fillRect(X, Y, W, H); g.strokeStyle = ink; g.globalAlpha = 0.55; g.lineWidth = 5; g.strokeRect(X + 9, Y + 9, W - 18, H - 18); g.globalAlpha = 1;
      g.save(); g.translate(X + W / 2, Y + H / 2 + 4); g.font = 'bold 100px "DejaVu Sans Condensed", "Arial Narrow", Arial'; const a = Math.min((W * 0.86) / (g.measureText(t).width / Math.min(1.25, Math.max(0.8, k))), 1.15), sx = a / Math.min(1.25, Math.max(0.8, k)); g.scale(sx, a); g.fillStyle = ink; g.fillText(t, 0, 0); g.restore();
      for (let q = 0; q < 26; q++) { const u = rnd(q, j * 7 + i), v = rnd(j + 3, q + i * 5); g.fillStyle = `rgba(20,16,12,${0.05 + 0.10 * u})`; g.fillRect(X + v * W, Y, 2 + 5 * u, H * (0.2 + 0.7 * rnd(q, 9))); }   // rain streaks
    }));
    const map = new THREE.CanvasTexture(fit(cv)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const m = boardMat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.4 }), rows = names.length.toFixed(1); m.customProgramCacheKey = () => 'stall-board';
    m.onBeforeCompile = (s) => {
      s.uniforms.uNight = shared.uNight || { value: 0 };
      s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_INSTANCING
{ float _k = step(0.5, fract(sin(dot(floor(instanceMatrix[3].xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453)); vMapUv.x += 0.5 * _k; vEmissiveMapUv.x += 0.5 * _k; }
#endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.04 + 0.85 * uNight;');
    };
    m.userData.rows = +rows;
  }
  const g = new THREE.PlaneGeometry(w, h).translate(x, y, z), uv = g.attributes.uv, n = names.length;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.002 + uv.getX(i) * 0.496, (n - 1 - row + 0.01 + uv.getY(i) * 0.98) / n);
  return { geometry: g, material: boardMat };
}

// roughness and metal lie in the uv of the small models; metal above 1 is a lamp: it burns from dusk, 2 is a bulb, 1.2 embers
const NIGHT = { value: 0 }; let night = NIGHT, clock = { value: 0 }, white = { value: 0 };
export const lights = (shared) => { night = shared.uNight || NIGHT; clock = shared.uTime || clock; white = shared.uSnow || white; };
export const vertexMat = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide }); m.defines = { ...m.defines, USE_UV: '' }; m.customProgramCacheKey = () => 'street-life';
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = night; s.uniforms.uTime = clock; s.uniforms.uSnow = white; s.vertexShader = WEAR.vertex(s.vertexShader);
    s.fragmentShader = WEAR.fragment(s.fragmentShader).replace('#include <common>', '#include <common>\nuniform float uNight, uSnow;').replace('#include <roughnessmap_fragment>', `float stSn = 0.0;
if (uSnow > 0.01 && vUv.x < 1.5) {   // on awnings, roofs and slabs; the counters under a roof stay clean
  stSn = uSnow * smoothstep(0.45, 0.75, abs(normalize(vOn).y)) * (vOn.y * (gl_FrontFacing ? 1.0 : -1.0) > 0.0 ? 1.0 : 0.0) * max(smoothstep(1.9, 2.1, vOb.y), smoothstep(0.30, 0.22, vOb.y)) * 0.94;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), stSn);
}
float roughnessFactor = mix(min(1.0, mod(vUv.x, 2.0) + wrRough), 0.95, stSn);`).replace('#include <metalnessmap_fragment>', 'float metalnessFactor = (vUv.y > 1.05 ? 0.0 : vUv.y * (1.0 - min(1.0, wrRough * 2.0))) * (1.0 - stSn);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * max(0.0, vUv.y - 1.05) * (0.12 + 5.0 * uNight);');
  };
  return m;
};
function adMat(shared) {
  const map = posters(), m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.12, metalness: 0 });
  m.customProgramCacheKey = () => 'street-ad';
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = shared.uNight || { value: 0 };
    // which of the eight: by the place it stands on, another one on the back
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
{ float _k = floor(fract(sin(dot(floor(instanceMatrix[3].xz * 2.0), vec2(12.9898, 78.233)) + (normal.z > 0.0 ? 0.0 : 2.1)) * 43758.5453) * 8.0);
  vec2 _u = (vec2(mod(_k, 4.0), 1.0 - floor(_k / 4.0)) + clamp(uv, 0.004, 0.996)) / vec2(4.0, 2.0); vMapUv = _u; vEmissiveMapUv = _u; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.10 + 0.95 * uNight;');
  };
  return m;
}

// points with a radius in a grid of `size` metres; `any`: is one of them within r (plus its own radius)
export class Near {
  constructor(size) { this.s = size; this.g = new Map(); this.m = 0; }
  add(x, z, v = 0) { const k = Math.floor(x / this.s) * 100003 + Math.floor(z / this.s), a = this.g.get(k); if (v > this.m) this.m = v; if (a) a.push(x, z, v); else this.g.set(k, [x, z, v]); }
  any(x, z, r) {
    const s = this.s, R = r + this.m, i1 = Math.floor((x + R) / s), j0 = Math.floor((z - R) / s), j1 = Math.floor((z + R) / s);
    for (let i = Math.floor((x - R) / s); i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.g.get(i * 100003 + j); if (a) for (let q = 0; q < a.length; q += 3) if ((a[q] - x) ** 2 + (a[q + 1] - z) ** 2 < (r + a[q + 2]) ** 2) return true; }
    return false;
  }
}

const STALLS = [
  ['SL_shoro', 'bishkek_shoro_stand_hq/bishkek_shoro_stand_hq_lod2', 0.95], ['SL_samsa', 'bishkek_samsa_kiosk_hq/bishkek_samsa_kiosk_hq_lod2', 1.75],
  ['SL_fruit', 'bishkek_local_fruit_stall/bishkek_local_fruit_stall_lod2', 1.45], ['SL_coffee', 'bishkek_w3_coffee_cart/bishkek_w3_coffee_cart_lod2', 0.95],
  ['SL_shawarma', 'bishkek_w3_shawarma_kiosk/bishkek_w3_shawarma_kiosk_lod2', 1.45], ['SL_kiosk', 'bishkek_local_kiosk_mbank_o/bishkek_local_kiosk_mbank_o_lod2', 1.8],
];
const RATE = { primary: 25, secondary: 28, tertiary: 42, residential: 90, living_street: 90, unclassified: 80 };

export class Dressing {
  constructor({ scene, physics, data, builder, shared, loader, lamps, hedges, yards, outer }) { Object.assign(this, { physics, data, builder, shared, loader, lamps, hedges, yards, outer }); this.root = new THREE.Group(); this.root.name = 'Dressing'; scene.add(this.root); this.summer = new THREE.Group(); this.root.add(this.summer); this.stats = {}; }

  async build() {
    const lists = this._set(), F = (name, parts, list, far, tall = 60) => {
      if (!list.length) return;
      const M = new Float32Array(list.length * 16), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
      list.forEach(([x, z, yaw, , y = SIDEWALK_Y], i) => m.compose(p.set(x, y, z), q.setFromAxisAngle(up, yaw), s).toArray(M, i * 16));
      this.builder.lodSets.push(new Field(/terrace|_summer/.test(name) ? this.summer : this.root, name, M, [{ parts: parts[0], maxDist: tall, castShadow: true }, { parts: parts[1] || parts[0], maxDist: far }], { step: 6 }));
      this.stats[name] = list.length;
    };
    lights(this.shared); const mat = vertexMat(), one = (g) => [[{ geometry: g, material: mat }]];
    [0x7fc31c, 0xf2c200].forEach((c, i) => F(`SL_scooter${i}`, one(kickScooter(c)), lists.scooter[i], 90, 40));
    [[0xc8281c, 0xf4f1ea], [0x1f6f4a, 0xf4f1ea], [0x2456b8, 0xf2c200]].forEach((c, i) => F(`SL_terrace${i}`, one(terrace(...c)), lists.terrace[i], 170));
    const frame = { geometry: adFrame(), material: mat }, face = { geometry: adFaces(), material: adMat(this.shared) };
    F('SL_adlight', [[frame, face]], lists.adlight, 260, 70);
    this.posts = [];
    if (new URLSearchParams(location.search).get('busy') !== '0') busy(this, F, mat, lists);
    const way = new URLSearchParams(location.search).get('lots');
    if (this.yards && way !== '0') this.lots = lots(this, F, mat, lists, ...await Promise.all([way === 'new' ? null : fetch('/web-assets/uptown/lots.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), outerList()]));
    const get = async (url) => {
      const g = await this.loader.loadAsync(url), parts = []; g.scene.updateMatrixWorld(true);
      const lo = new THREE.Box3().setFromObject(g.scene).min.y;
      g.scene.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld).translate(0, -lo, 0), material: o.material }); });
      return parts;
    };
    const far = (parts, k) => parts.map((p) => ({ geometry: lighter(p.geometry, k, 0.03, 0.3), material: p.material }));
    await Promise.allSettled([
      ...STALLS.map(async ([name, file], i) => { if (!lists.stall[i].length) return; const p = await get(`/assets/ready/${file}.glb`); p.forEach((q) => { q.material.roughness = 0.75; }); const k = name.slice(3), b = BOARDS[k] ? [board(k, this.shared)] : []; if (k === 'coffee') b.push({ geometry: b[0].geometry.clone().rotateY(PI), material: b[0].material }); F(name, [[...p, ...b], [...far(p, 0.3), ...b]], lists.stall[i], 230, 45); }),
      (async () => { const p = await get('/assets/blender/aged_park_bench.glb'); F('SL_bench', [p, far(p, 0.4)], lists.bench, 130, 40); })(),
    ]);
    const bin = mergeGeometries([paint(new THREE.CylinderGeometry(0.18, 0.21, 0.14, 12).translate(0, 0.07, 0), 0x24282a, 0.5, 0.5), paint(new THREE.CylinderGeometry(0.2, 0.15, 0.56, 12).translate(0, 0.42, 0), 0x24282a, 0.5, 0.5), paint(new THREE.TorusGeometry(0.19, 0.025, 6, 14).rotateX(PI / 2).translate(0, 0.7, 0), 0x50555a, 0.4, 0.6)]);
    F('SL_trash_can', one(bin), lists.bin, 90, 35);
    this.builder.lodSets.push(...poleAds(this.root, (this.data.lamps || []).filter((l) => l[3] !== 2)));
    if (GREEN && this.yards) await greenery(this, mat);
    this.spots = lists.spots;
    return this;
  }

  _set() {
    const L = { stall: STALLS.map(() => []), scooter: [[], []], terrace: [[], [], []], adlight: [], bench: [], bin: [], spots: [] }, { physics: ph, data: d } = this;
    const taken = new Near(8), cross = new Near(16), path = new Near(3);
    for (const [ax, az, bx, bz] of this.hedges || []) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8); for (let k = 0; k <= n; k++) taken.add(ax + (bx - ax) * k / n, az + (bz - az) * k / n, 0.1); }
    for (const c of d.crossings || []) cross.add(c[0], c[1], 5);
    for (const j of d.junctions || []) cross.add(j.c[0], j.c[1], 8);
    for (const s of d.bus_stops || []) cross.add(s.x, s.z, 9);
    for (const p of d.doors || []) cross.add(p.x, p.z, 1.5);
    for (const l of d.ped_paths || []) for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.6); for (let k = 0; k <= n; k++) path.add(ax + (bx - ax) * k / n, az + (bz - az) * k / n); }
    const paved = (x, z) => { const h = ph.groundHeight(x, z); return h > 0.1 && h < 0.2; };
    // room for a thing of radius r: pavement under all of it, nothing in the way, nobody's path through it
    const room = (x, z, r, way = 0.75) => !parade(x, z) && !taken.any(x, z, r + 0.5) && !cross.any(x, z, r) && !path.any(x, z, r + way) && paved(x, z) && paved(x + r, z) && paved(x - r, z) && paved(x, z + r) && paved(x, z - r) && !ph.resolveCircle(x, z, r + 0.25, SIDEWALK_Y).hit;
    const put = (list, x, z, yaw, r, top = 2) => { list.push([x, z, yaw]); taken.add(x, z, r); ph.addCircle(x, z, r, top); };
    (d.lanes || []).forEach((l, li) => {
      const every = RATE[l.hw]; if (!every || !l.pts || l.pts.length < 2) return;
      const big = l.hw === 'primary' || l.hw === 'secondary'; let s = every * (0.3 + rnd(li, 1) * 0.7), run = 0, n = 0;
      for (let i = 1; i < l.pts.length; i++) {
        const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue;
        const ux = (bx - ax) / len, uz = (bz - az) / len, rx = -uz, rz = ux, yaw = Math.atan2(ux, uz), out = Math.atan2(rx, rz);
        for (; s < run + len; s += every * (0.7 + rnd(li, n * 3.7) * 0.6)) {
          const X = ax + ux * (s - run), Z = az + uz * (s - run), dice = rnd(X * 0.37, Z * 0.71); n++;
          let o = 0; for (const t of [1.7, 2.5, 3.3, 4.1]) if (paved(X + rx * t, Z + rz * t)) { o = t; break; }
          if (!o) continue;                                                                     // an inner lane, a bridge, a fence of water
          while (o > 1 && paved(X + rx * (o - 0.2), Z + rz * (o - 0.2))) o -= 0.2;
          const at = (k, along = 0) => [X + rx * (o + k) + ux * along, Z + rz * (o + k) + uz * along], pick = rnd(Z * 0.13, X * 0.29);
          if (big && dice < 0.22) { const [x, z] = at(0.95); if (room(x, z, 0.62, 0.1)) { put(L.adlight, x, z, yaw + (pick < 0.5 ? 0 : PI), 0.55, 2.5); continue; } }
          if (dice < (big ? 0.46 : 0.18)) {
            const k = Math.floor(pick * STALLS.length) % STALLS.length, r = STALLS[k][2]; let ok = false;
            for (const w of [r + 0.45, r + 3.4, r + 4.8, r + 6.4]) { const [x, z] = at(w); if (room(x, z, r, 0.35)) { put(L.stall[k], x, z, w < r + 1 ? out : out + PI, r, 2.6); L.spots.push([x, z]); ok = true;
              // coffee is drunk sitting down: a table or two under an umbrella beside the cart
              if (STALLS[k][0] === 'SL_coffee') { let n = 0; for (const al of [2.7, -2.7, 5.0, -5.0]) { const [tx, tz] = at(w + 0.25, al); if (n < 2 && room(tx, tz, 1.15, 0.2)) { put(L.terrace[Math.floor(pick * 7) % 3], tx, tz, yaw + al, 1.0, 2.3); n++; } } }
              break; } }
            if (ok) continue;
          }
          if (dice < (big ? 0.64 : 0.4)) {
            const row = 3 + Math.floor(pick * 4), k = pick * 7 % 1 < 0.6 ? 0 : 1; let ok = 0;
            for (let j = 0; j < row; j++) { const [x, z] = at(0.85, j * 0.68 + (rnd(j, li) - 0.5) * 0.14); if (!room(x, z, 0.02, 0.6)) break; ok++; L.scooter[k].push([x, z, out + PI + 0.5 + (rnd(x, z) - 0.5) * 0.35]); ph.addCircle(x, z, 0.24, 1.1); }
            for (let j = 0; j < ok; j++) taken.add(...at(0.85, j * 0.68), 0.4);
            if (ok) continue;
          }
          for (const w of [0.75, 3.3, 4.6, 6]) { const [x, z] = at(w); if (!room(x, z, 0.75, 0.15)) continue; put(L.bench, x, z, w < 1 ? out : out + PI, 0.5, 0.9); L.spots.push([x, z]); const [bx2, bz2] = at(w, 1.25); if (room(bx2, bz2, 0.02, 0.2)) put(L.bin, bx2, bz2, 0, 0.2, 0.8); break; }
        }
        run += len;
      }
    });
    Object.assign(this, { room, put, taken, cross, path, paved });
    // summer tables by the doors of the places that feed
    for (const p of d.pickups || []) {
      if (!/cafe|restaurant|fast_food|bar|pub|confect|bakery/.test(p.kind || '')) continue;
      const k = Math.floor(rnd(p.x, p.z) * 3) % 3; let n = 0;
      for (let a = 0; a < 24 && n < 3; a++) { const r = 2.6 + Math.floor(a / 8) * 1.7, t = a * PI / 4 + rnd(p.z, a) * 0.5, x = p.x + Math.sin(t) * r, z = p.z + Math.cos(t) * r; if (!room(x, z, 1.15, 0.2)) continue; put(L.terrace[k], x, z, t * 3, 1.0, 2.3); n++; }
      if (n) L.spots.push([p.x, p.z]);
    }
    return L;
  }
}
