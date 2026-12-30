import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { Field } from './field.js';

// Paper ads glued round lamp posts, with tear-off strips. No real names or numbers: the small print is scribble.
const ADS = [
  ['СДАЮ', 'КВАРТИРУ', '#f4f2ea', '#141414'], ['БАТИР', 'БЕРИЛЕТ', '#f6e36a', '#141414'], ['РЕМОНТ', 'ПОД КЛЮЧ', '#f4f2ea', '#b01c14'], ['ГРУЗЧИКИ', 'ПОРТЕР', '#f1b04a', '#141414'],
  ['ПРОПАЛА', 'СОБАКА', '#f4f2ea', '#141414'], ['АНГЛИС', 'ТИЛИ', '#bfe0b4', '#123a1c'], ['КУПЛЮ', 'АВТО', '#f4f2ea', '#163a8a'], ['РЕПЕТИТОР', 'МАТЕМАТИКА', '#f3c6d2', '#141414'],
];
const rnd = (a, b) => { const t = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return t - Math.floor(t); };

function sheet() {
  const W = 256, H = 360, cv = document.createElement('canvas'); cv.width = W * 4; cv.height = H * 2;
  const g = cv.getContext('2d'); g.textAlign = 'center';
  ADS.forEach(([a, b, bg, ink], i) => {
    g.save(); g.translate((i % 4) * W, (i >> 2) * H);
    g.fillStyle = bg; g.fillRect(4, 4, W - 8, H - 92); g.fillStyle = ink;
    for (const [t, y] of [[a, 62], [b, 112]]) { g.font = 'bold 50px Arial'; const k = Math.min(1, (W - 30) / g.measureText(t).width); g.font = `bold ${Math.floor(50 * k)}px Arial`; g.fillText(t, W / 2, y); }
    if (i === 4) { g.beginPath(); g.ellipse(128, 190, 46, 32, 0, 0, 7); g.arc(176, 164, 23, 0, 7); g.fill(); for (const x of [96, 112, 144, 160]) g.fillRect(x, 200, 9, 44); }
    else { g.globalAlpha = 0.75; for (let k = 0; k < 6; k++) g.fillRect(24, 140 + k * 19, 90 + rnd(k, i) * 118, 6); g.globalAlpha = 1; }
    for (let k = 0; k < 8; k++) {                              // strips, some torn off already
      if (rnd(k * 3.1, i * 7.7) < 0.35) continue;
      const x = 5 + k * 31; g.fillStyle = bg; g.fillRect(x, H - 90, 28, 78); g.fillStyle = ink; g.globalAlpha = 0.6; g.fillRect(x + 7, H - 80, 4, 52); g.fillRect(x + 16, H - 80, 4, 58); g.globalAlpha = 1;
    }
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(70,55,30,${0.04 + 0.08 * rnd(k, i)})`; g.fillRect(4 + rnd(i, k) * (W - 40), 4, 8 + 24 * rnd(k, 5), H - 92); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// lamps: [x, z] of plain posts, 0.10 m thick at this height
export function poleAds(holder, lamps) {
  const map = sheet(), out = ADS.map(() => []), o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  for (const [x, z] of lamps) {
    const n = Math.floor(rnd(x, z) * 4.2);
    for (let k = 0; k < n; k++) {
      o.position.set(x, SIDEWALK_Y + 1.28 + rnd(z, k + 1) * 0.5, z); o.rotation.set(0, rnd(x + k, z) * 6.28, (rnd(k, x) - 0.5) * 0.02);
      o.scale.set(1 + k * 0.012, 0.8 + rnd(x, k) * 0.4, 1 + k * 0.012); o.updateMatrix(); out[Math.floor(rnd(z * 1.7, x + k * 5) * ADS.length)].push(...o.matrix.elements);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.9, alphaTest: 0.5, side: THREE.DoubleSide });
  return out.map((m, i) => {
    const g = new THREE.CylinderGeometry(0.103, 0.105, 0.29, 7, 1, true, -1, 2), uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setXY(j, ((i % 4) + uv.getX(j)) / 4, 1 - ((i >> 2) + 1 - uv.getY(j)) / 2);
    return m.length ? new Field(holder, `PoleAds${i}`, new Float32Array(m), [{ parts: [{ geometry: g, material: mat }], maxDist: 45 }], { step: 5 }) : null;
  }).filter(Boolean);
}
