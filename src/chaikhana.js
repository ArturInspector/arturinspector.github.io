import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y } from './config.js';

// The teahouse across the street from the "Азия" shop. OSM has only the outline of a nameless two-storey house; that it is a
// чайхана is known from a local, its look here is made up: a veranda on carved posts, tapchans, pointed windows, tile friezes.
export const CHAIKHANA = 140496952;
const W = 27.3, D = 20.5, H = 7.0, V = 2.5, BAY = W / 7, FLOOR = 0.16;   // V = depth of the veranda, FLOOR = above the sidewalk

function canvas(w, h, draw, repeat) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const arch = (g, x, y, w, h) => { g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + h * 0.36); g.quadraticCurveTo(x, y + h * 0.12, x + w / 2, y); g.quadraticCurveTo(x + w, y + h * 0.12, x + w, y + h * 0.36); g.lineTo(x + w, y + h); g.closePath(); };

const windowTex = (door) => canvas(256, 384, (g) => {
  g.fillStyle = '#5b341c'; g.fillRect(0, 0, 256, 384);
  g.fillStyle = '#1f5f86'; g.fillRect(14, 14, 228, 356);
  g.strokeStyle = '#e8dcb8'; g.lineWidth = 3;
  for (let i = 0; i < 6; i++) for (const s of [0, 1]) { const x = s ? 212 : 44, y = 24 + i * 14; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); }
  g.fillStyle = '#6d4022'; arch(g, 26, 22, 204, 362); g.fill();
  const L = g.createLinearGradient(0, 40, 0, 384); L.addColorStop(0, '#3a2a1c'); L.addColorStop(0.5, '#6a4826'); L.addColorStop(1, '#2c1d12');
  g.save(); arch(g, 42, 44, 172, 340); g.clip(); g.fillStyle = L; g.fillRect(0, 0, 256, 384);
  g.fillStyle = '#8c1f1c'; g.fillRect(42, 60, 26, 330); g.fillRect(188, 60, 26, 330);            // curtains
  if (door) { g.fillStyle = '#7a4a26'; g.fillRect(42, 130, 172, 254); g.strokeStyle = '#3e2412'; g.lineWidth = 6; for (const x of [50, 132]) for (const y of [142, 258]) { g.strokeRect(x, y, 74, 104); g.beginPath(); g.arc(x + 37, y + 52, 24, 0, 7); g.stroke(); } g.fillStyle = '#d8b25a'; g.fillRect(120, 250, 5, 26); g.fillRect(133, 250, 5, 26); }
  g.strokeStyle = '#4a2a15'; g.lineWidth = 4;                                                      // lattice in the head of the arch
  for (let i = -8; i < 16; i++) { g.beginPath(); g.moveTo(i * 22, 40); g.lineTo(i * 22 + 90, 130); g.moveTo(i * 22 + 90, 40); g.lineTo(i * 22, 130); g.stroke(); }
  g.fillStyle = '#5b341c'; g.fillRect(42, 126, 172, 8); if (!door) { g.fillRect(124, 126, 8, 260); g.fillRect(42, 250, 172, 6); }
  g.restore();
});
const friezeTex = () => canvas(256, 128, (g) => {
  g.fillStyle = '#17628f'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#e9e2cc'; g.fillRect(0, 6, 256, 6); g.fillRect(0, 116, 256, 6);
  for (const x of [0, 128, 256]) { g.fillStyle = '#e9e2cc'; for (let k = 0; k < 8; k++) { g.save(); g.translate(x, 64); g.rotate(k * Math.PI / 4); g.beginPath(); g.ellipse(0, -26, 9, 22, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = '#c8872e'; g.beginPath(); g.arc(x, 64, 11, 0, 7); g.fill(); }
  g.strokeStyle = '#4fc0c8'; g.lineWidth = 6; for (const x of [64, 192]) { g.beginPath(); g.moveTo(x, 22); g.lineTo(x + 26, 64); g.lineTo(x, 106); g.lineTo(x - 26, 64); g.closePath(); g.stroke(); }
}, true);
const signTex = (tall) => canvas(tall ? 160 : 1024, tall ? 768 : 224, (g) => {
  const w = tall ? 160 : 1024, h = tall ? 768 : 224; g.fillStyle = '#4a1410'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e2b04a'; g.lineWidth = 8; g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = '#ffd98a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (tall) { g.font = 'bold 96px "DejaVu Serif", Georgia, serif'; [...'ЧАЙХАНА'].forEach((c, i) => g.fillText(c, w / 2, 76 + i * 103)); return; }
  g.font = 'bold 118px "DejaVu Serif", Georgia, serif'; g.fillText('ЧАЙХАНА', w / 2, 88, 760); g.font = '40px "DejaVu Sans", Arial'; g.fillText('плов · лагман · самсы · шашлык · чай', w / 2, 178, 900);
  for (const s of [0, 1]) { g.save(); if (s) { g.translate(w, 0); g.scale(-1, 1); } g.beginPath(); g.ellipse(76, 104, 38, 32, 0, 0, 7); g.fill(); g.fillRect(64, 58, 24, 14); g.lineWidth = 9; g.strokeStyle = '#ffd98a'; g.beginPath(); g.arc(34, 102, 20, 1.2, 5); g.moveTo(108, 112); g.lineTo(134, 78); g.stroke(); g.restore(); }
});
const carpetTex = () => canvas(256, 256, (g) => { g.fillStyle = '#7d1518'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#e0b45c'; g.lineWidth = 10; g.strokeRect(14, 14, 228, 228); g.strokeStyle = '#1c2c50'; g.strokeRect(32, 32, 192, 192); for (const y of [80, 128, 176]) for (const x of [80, 128, 176]) { g.fillStyle = (x + y) % 96 ? '#d9a24c' : '#22376a'; g.beginPath(); g.moveTo(x, y - 20); g.lineTo(x + 20, y); g.lineTo(x, y + 20); g.lineTo(x - 20, y); g.fill(); } });

// snow on what faces up; `glow` lights up in the evening
function dress(m, shared, glow = 0) {
  if (glow) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = glow; }
  m.customProgramCacheKey = () => `chaikhana-${glow > 0}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uSnow = shared.uSnow; s.uniforms.uNight = shared.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp; varying float vOpen;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvUp = objectNormal.y; vOpen = step(3.0, position.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow, uNight; varying float vUp; varying float vOpen;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.87, 0.89), uSnow * vOpen * smoothstep(0.35, 0.7, vUp));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${glow ? '\ntotalEmissiveRadiance *= uNight;' : ''}`);
  };
  return m;
}

export function buildChaikhana(up, b) {
  const { shared, physics } = up.b, root = new THREE.Group(), [ax, az] = b.outer[0], [bx, bz] = b.outer[1];
  root.name = 'Chaikhana'; root.position.set(ax, SIDEWALK_Y, az); root.rotation.y = -Math.atan2(bz - az, bx - ax); up.root.add(root);
  const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), world = (x, z) => [ax + x * c + z * s, az - x * s + z * c];
  const bins = {}, add = (k, g) => { (bins[k] ??= []).push(g.index ? g.toNonIndexed() : g); };
  const box = (k, w, h, d, x, y, z, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); add(k, g.translate(x, y, z)); };
  // plane facing: 0 = the street (-z), 1 = east, -1 = west
  const pane = (k, w, h, x, y, z, f = 0) => add(k, new THREE.PlaneGeometry(w, h).rotateY(f ? f * Math.PI / 2 : Math.PI).translate(x, y, z));
  const strip = (w, h, x, y, z, f = 0) => { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, Math.round(u.getX(i) * w / (h * 2) * 1000) / 1000); add('frieze', g.rotateY(f ? f * Math.PI / 2 : Math.PI).translate(x, y, z)); };

  box('wall', W, H + 0.6, D, W / 2, H / 2 - 0.3, D / 2); box('stone', W + 0.16, 1.1, D + 0.16, W / 2, 0.1, D / 2); box('wood', W + 0.7, 0.22, D + 0.7, W / 2, H + 0.1, D / 2); box('roof', W + 0.5, 0.12, D + 0.5, W / 2, H + 0.27, D / 2);
  strip(W, 0.62, W / 2, H - 0.36, -0.02); strip(W, 0.4, W / 2, 3.72, -0.02);
  for (const f of [1, -1]) { strip(D, 0.62, f > 0 ? W + 0.02 : -0.02, H - 0.36, D / 2, f); for (let i = 0; i < 5; i++) for (const y of [1.95, 5.1]) { pane('win', 1.45, 2.1, f > 0 ? W + 0.03 : -0.03, y, (i + 0.5) * D / 5, f); box('wood', 0.14, 0.08, 1.6, f > 0 ? W + 0.07 : -0.07, y - 1.08, (i + 0.5) * D / 5); } }
  for (let i = 0; i < 7; i++) { const x = (i + 0.5) * BAY; pane(i === 3 ? 'door' : 'win', i === 3 ? 1.9 : 1.75, 2.6, x, 1.5, -0.03); pane('win', 1.45, 2.1, x, 5.2, -0.03); box('wood', 1.6, 0.08, 0.14, x, 4.12, -0.07); }
  // veranda: deck, carved posts, beam, tiled roof, railing
  box('deck', W, 0.4, V, W / 2, FLOOR - 0.2, -V / 2);
  const post = new THREE.LatheGeometry([[0.17, 0], [0.17, 0.32], [0.09, 0.42], [0.15, 0.62], [0.17, 0.82], [0.13, 1.1], [0.10, 1.9], [0.085, 2.35], [0.14, 2.45], [0.09, 2.52], [0.18, 2.76], [0.18, 2.86]].map(([r, y]) => new THREE.Vector2(r, y)), 14);
  for (let i = 0; i <= 7; i++) {
    const x = Math.min(W - 0.2, Math.max(0.2, i * BAY)); add('wood', post.clone().translate(x, FLOOR, -V + 0.2)); box('wood', 1.1, 0.14, 0.2, x, FLOOR + 2.86, -V + 0.2); box('wood', 0.12, 0.16, V, x, FLOOR + 3.02, -V / 2);
    physics.addCircle(...world(x, -V + 0.2), 0.2, 3.2);
    if (i < 7 && i !== 3) {
      box('wood', BAY - 0.3, 0.07, 0.09, x + BAY / 2, FLOOR + 0.9, -V + 0.2); box('wood', BAY - 0.3, 0.06, 0.07, x + BAY / 2, FLOOR + 0.16, -V + 0.2);
      for (let k = 0; k < 9; k++) for (const r of [0.62, -0.62]) add('wood', new THREE.BoxGeometry(0.03, 0.86, 0.03).rotateZ(r).translate(x + 0.42 + k * (BAY - 0.84) / 8, FLOOR + 0.53, -V + 0.2));
      const [px, pz] = world(x + BAY / 2, -V + 0.2); physics.addBox(px, pz, BAY - 0.3, 0.12, root.rotation.y, 1.2);
    }
  }
  box('wood', W, 0.26, 0.18, W / 2, FLOOR + 3.05, -V + 0.2); box('roof', W + 0.6, 0.09, V + 0.75, W / 2, 3.42, -V / 2 - 0.1, -0.13);
  for (let i = 0; i < 46; i++) add('roof', new THREE.CylinderGeometry(0.05, 0.05, V + 0.72, 6, 1).rotateX(Math.PI / 2 - 0.13).translate(-0.2 + i * (W + 0.4) / 45, 3.47, -V / 2 - 0.1));
  strip(W + 0.6, 0.24, W / 2, 3.12, -V - 0.49);
  // tapchans with a carpet, a low table, a teapot and bowls
  for (const i of [0, 2, 5]) {
    const x = (i + 0.5) * BAY, z = -1.0; box('wood', 2.4, 0.12, 1.5, x, FLOOR + 0.42, z); for (const a of [-1.1, 1.1]) for (const q of [-0.65, 0.65]) box('wood', 0.1, 0.4, 0.1, x + a, FLOOR + 0.2, z + q);
    add('carpet', new THREE.PlaneGeometry(2.3, 1.4).rotateX(-Math.PI / 2).translate(x, FLOOR + 0.49, z)); for (const a of [-1.17, 1.17]) box('wood', 0.06, 0.4, 1.5, x + a, FLOOR + 0.66, z); box('carpet', 2.2, 0.34, 0.12, x, FLOOR + 0.68, z + 0.66);
    box('wood', 0.9, 0.05, 0.6, x, FLOOR + 0.74, z - 0.1); add('china', new THREE.SphereGeometry(0.09, 12, 8).translate(x, FLOOR + 0.85, z - 0.1)); for (const a of [-0.28, 0.26]) add('china', new THREE.CylinderGeometry(0.055, 0.03, 0.055, 10).translate(x + a, FLOOR + 0.79, z - 0.2));
    const [px, pz] = world(x, z); physics.addBox(px, pz, 2.4, 1.5, root.rotation.y, 0.9);
  }
  // signs: over the entrance and a tall two-sided one that reads along the street
  box('wood', 6.6, 1.6, 0.16, W / 2, 4.75, -0.42); pane('sign', 6.4, 1.4, W / 2, 4.75, -0.51);
  box('wood', 1.02, 3.7, 0.0 + 0.16, 0, 0, 0); { const g = bins.wood.pop(); g.rotateY(Math.PI / 2).translate(20.6, 5.35, -0.66); bins.wood.push(g); }
  for (const f of [1, -1]) pane('tall', 0.74, 3.5, 20.6 + f * 0.09, 5.35, -0.66, f);
  for (let i = 0; i < 40; i++) add('bulb', new THREE.SphereGeometry(0.045, 6, 5).translate((i + 0.5) * W / 40, 2.92 - 0.12 * Math.sin((i % 6) / 6 * Math.PI), -V - 0.46));

  const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  const mats = {
    wall: M({ color: 0xd9c49c, map: canvas(256, 256, (g) => { g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1400; i++) { const v = 200 + (i * 37) % 55; g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`; g.fillRect((i * 97) % 256, (i * 57 + i * i) % 256, 3 + i % 9, 2 + i % 5); } }) }),
    stone: M({ color: 0x6f5a48 }), wood: M({ color: 0x6b3d20, roughness: 0.6 }), deck: M({ color: 0x7a6552 }), roof: M({ color: 0x6e2a1c, roughness: 0.5, metalness: 0.2 }), china: M({ color: 0xe9eef2, roughness: 0.25 }),
    frieze: M({ map: friezeTex(), roughness: 0.35 }), carpet: M({ map: carpetTex(), roughness: 1 }), win: [M({ map: windowTex(false), roughness: 0.4 }), 1.5], door: [M({ map: windowTex(true), roughness: 0.6 }), 0.5], sign: [M({ map: signTex(false), roughness: 0.5 }), 1.4], tall: [M({ map: signTex(true), roughness: 0.5 }), 1.4],
    bulb: [M({ color: 0xffd9a0 }), 0],
  };
  for (const [k, list] of Object.entries(bins)) {
    let m = mats[k]; if (Array.isArray(m)) m = k === 'bulb' ? dress(Object.assign(m[0], { map: canvas(4, 4, (g) => { g.fillStyle = '#ffcf80'; g.fillRect(0, 0, 4, 4); }) }), shared, 3) : dress(m[0], shared, m[1]); else dress(m, shared);
    const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = ['wall', 'wood', 'roof'].includes(k); mesh.receiveShadow = true; root.add(mesh);
  }
  physics.addBuildingPoly(b.outer, 0, SIDEWALK_Y + H);
  // the deck is a step above the ground
  const flat = physics.groundHeight.bind(physics);
  physics.groundHeight = (x, z, y) => { const dx = x - ax, dz = z - az, lx = dx * c - dz * s, lz = dx * s + dz * c; return lx > 0 && lx < W && lz > -V && lz < 0 ? Math.max(flat(x, z), SIDEWALK_Y + FLOOR) : flat(x, z, y); };
}
