import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, makeRng } from './config.js';
import { box, cyl, tint } from './shapes.js';
import { steel } from './square.js';
import { ALATOO, inset as shrink, worldMat } from './alatoo.js';
import { marble } from './marble.js';
import { bannerGeometry, bannerTexture } from './banners.js';

// The twin marble buildings with a gold dome south of Ala-Too square, after street photos (docs/refs/chuy_erkindik_alatoo.md):
// smooth deep arches, a curtain wall hung in their upper half, an open gallery with doors behind them that one can walk or ride
// into, flat perforated canopies and granite steps towards the park, a second tower without a dome at the far end on Chuy.
const H = 17.5, TH = 22.5, TW = 11;            // main roof, tower roof, tower width
const BAY = 5.85, PIER = 1.15, SPRING = 13.2;
const DEEP = 2.5, GAL = 5.6;                   // thickness of the arcade, depth of the gallery behind the face
const G0 = 6.7, G1 = 13.1;                     // the hung glass
const FLOOR = 0.45, STEP = 0.42;               // three steps of 15 cm
const PLASTER = 0xd8c39c, WHITE = 0xe9e7e0, DARK = 0x1c2126, FRAME = 0x6a5a3c, GRANITE = 0x5c4a45;

function marbleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'), r = makeRng(77);
  const w = 64, h = 1024 / 24;                 // 6 m: slabs 0.375 x 0.25
  for (let j = 0; j < 24; j++) for (let i = -1; i < 16; i++) {
    const v = r.next(), l = Math.round(v < 0.12 ? r.range(176, 190) : v < 0.45 ? r.range(196, 210) : r.range(210, 228)), x = i * w + (j % 2) * w / 2;
    g.fillStyle = `rgb(${l},${l - 1},${l - 5})`; g.fillRect(x, j * h, w, h);
    if (r.next() < 0.5) { g.strokeStyle = `rgba(120,125,135,${r.range(0.08, 0.25)})`; g.lineWidth = r.range(1, 3); g.beginPath(); g.moveTo(x + 4, j * h + r.range(4, h - 4)); g.lineTo(x + w - 4, j * h + r.range(4, h - 4)); g.stroke(); }
    g.strokeStyle = 'rgba(120,118,114,0.40)'; g.lineWidth = 1.2; g.strokeRect(x, j * h, w, h);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function domeTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d'), r = makeRng(5);
  for (let i = 0; i < 24; i++) for (let j = 0; j < 7; j++) {
    const l = r.range(0.84, 1.0); g.fillStyle = `rgb(${232 * l | 0},${188 * l | 0},${104 * l | 0})`; g.fillRect(i * 1024 / 24, j * 256 / 7, 43, 37);
    g.strokeStyle = 'rgba(86,58,20,0.75)'; g.lineWidth = 2.2; g.strokeRect(i * 1024 / 24, j * 256 / 7, 1024 / 24, 256 / 7);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function perfTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#b9b8b2'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#4c4b47';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(16 + i * 32, 16 + j * 32, 9, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 7); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

let M = null;
export function materials(shared) {
  if (M) return M;
  M = {
    marble: ALATOO ? marble(shared) : new THREE.MeshStandardMaterial({ map: marbleTexture(), roughness: 0.62 }),
    // printed cloth: a little daylight comes through it
    banner: worldMat(shared, 'banner', { map: ALATOO ? bannerTexture() : null, roughness: 0.85, side: THREE.DoubleSide }, 'diffuseColor.rgb *= 0.92 + 0.10 * vnoise(vW.xy * 1.3 + vW.z);', { dry: true, emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (0.15 + 0.10 * uNight);' }),
    // folded sheet metal with rust and patches
    roof: worldMat(shared, 'roof', { vertexColors: true, roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide }, `vec2 _r = mat2(0.9989, -0.047, 0.047, 0.9989) * vW.xz; float _rs = abs(fract(_r.x / 0.62) - 0.5) * 0.62, _ra = fwidth(_r.x);
diffuseColor.rgb *= (0.78 + 0.34 * fbm3(_r * vec2(0.5, 0.16))) * (0.92 + 0.14 * h21(floor(_r / vec2(0.62, 4.2)))) * (1.0 - 0.45 * smoothstep(0.02 + _ra, 0.005, 0.31 - _rs) * (1.0 - smoothstep(0.1, 0.4, _ra)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.10, 0.06), 0.35 * smoothstep(0.62, 0.78, fbm3(_r * 0.8 + 4.0)));`),
    painted: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ color: 0x8d9698, metalness: 0.7, roughness: 0.14, envMapIntensity: 1.3, emissive: 0xffc987, emissiveIntensity: 0 }),
    gold: new THREE.MeshStandardMaterial({ map: domeTexture(), metalness: 0.78, roughness: 0.3 }),
    perf: new THREE.MeshStandardMaterial({ map: perfTexture(), roughness: 0.6, side: THREE.DoubleSide }),
    steel: steel(),
    lamp: new THREE.MeshStandardMaterial({ color: 0xf6efe0, emissive: 0xffdca4, emissiveIntensity: 0.05 }),
  };
  M.glass.onBeforeRender = () => { M.glass.emissiveIntensity = shared.uNight.value * 0.07; };
  M.lamp.onBeforeRender = () => { M.lamp.emissiveIntensity = 0.05 + shared.uNight.value * 3.2; };
  return M;
}

// wall panel w x h with an arch cut from the floor, and an optional window hole
export function archPanel(w, h, a0, a1, spring, depth, hole) {
  const s = new THREE.Shape(), r = (a1 - a0) / 2, c = (a0 + a1) / 2;
  s.moveTo(0, 0); s.lineTo(a0, 0); s.lineTo(a0, spring); s.absarc(c, spring, r, Math.PI, 0, true); s.lineTo(a1, 0); s.lineTo(w, 0); s.lineTo(w, h); s.lineTo(0, h); s.closePath();
  if (hole) { const p = new THREE.Path(); hole.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); s.holes.push(p); }
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 22 });
}

// marble is laid in metres on whichever side a face looks to
export function slabUv(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    uv[i * 2] = (nx > nz && nx > ny ? p.getZ(i) : p.getX(i)) / 6;
    uv[i * 2 + 1] = (ny > nx && ny > nz ? p.getZ(i) : p.getY(i)) / 6;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export const flatShape = (ring, y0, y1) => {
  const s = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0);
};

// ring: OSM footprint; corner: the index with the dome; west: mirrored twin
export function buildArcade(ring, west, shared, physics) {
  const mats = materials(shared), P = { marble: [], painted: [], glass: [], gold: [], lamp: [], perf: [], steel: [], banner: [], roof: [] };
  const lip = (f, c, r, y, z, t = 0.055) => push('marble', new THREE.TorusGeometry(r, t, 6, 30, Math.PI).translate(c, y, z), f);   // rounded edge of an arch
  const hang = (f, x0, x1, top, bottom, z, cell, seed) => { push('banner', bannerGeometry(x0, top, x1 - x0, top - bottom, z, cell, seed), f); for (const y of [top, bottom]) push('painted', box(x1 - x0 + 0.1, 0.06, 0.06, (x0 + x1) / 2, y, z), f, 0x8b8e90); };
  const dome = west ? 1 : 0, farChuy = west ? 0 : 1, farPark = west ? 2 : ring.length - 1;
  // local frame of a facade: x along it, z out of the building
  const frame = (a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(u[0], 0, u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-u[1], 0, u[0])).setPosition(a[0], 0, a[1]);
    return { L, u, m, a, yaw: Math.atan2(-u[1], u[0]), at: (s, d) => [a[0] + u[0] * s - u[1] * d, a[1] + u[1] * s + u[0] * d] };
  };
  const chuy = west ? frame(ring[dome], ring[farChuy]) : frame(ring[farChuy], ring[dome]);
  const park = west ? frame(ring[farPark], ring[dome]) : frame(ring[dome], ring[farPark]);
  const push = (kind, g, f, hex) => {
    const col = kind === 'painted' || kind === 'roof';
    if (col) g = tint(g, hex); else if (g.index) g = g.toNonIndexed();
    if (col) g.deleteAttribute('uv');
    if (kind === 'marble') slabUv(g);
    P[kind].push(f ? g.applyMatrix4(f.m) : g);
  };
  const solid = (f, s0, s1, d0, d1, top) => { const [x, z] = f.at((s0 + s1) / 2, (d0 + d1) / 2); physics.addBox(x, z, s1 - s0, d1 - d0, f.yaw, top); };

  const curtain = (f, x0, x1, y0, y1, z, nx, ny) => {
    push('glass', box(x1 - x0, y1 - y0, 0.08, (x0 + x1) / 2, (y0 + y1) / 2, z), f);
    for (let i = 0; i <= nx; i++) push('painted', box(0.07, y1 - y0, 0.12, x0 + (x1 - x0) * i / nx, (y0 + y1) / 2, z + 0.03), f, FRAME);
    for (let j = 0; j <= ny; j++) push('painted', box(x1 - x0, 0.07, 0.12, (x0 + x1) / 2, y0 + (y1 - y0) * j / ny, z + 0.03), f, FRAME);
  };
  // one doorway of the gallery: glazed double door, a white beam, an arched window above
  const doorway = (f, c, z, door) => {
    const F = FLOOR;
    push('painted', box(3.0, 5.5, 0.16, c, F + 2.75, z), f, 0xe6d6b4);
    push('glass', box(2.5, 3.0, 0.1, c, F + 1.5, z + 0.08), f);
    push('glass', new THREE.CylinderGeometry(1.25, 1.25, 0.1, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(c, F + 3.75, z + 0.08), f);
    push('painted', box(3.0, 0.42, 0.34, c, F + 3.35, z + 0.12), f, WHITE);
    for (const x of door ? [-1.25, 0, 1.25] : [-1.25, -0.42, 0.42, 1.25]) push('painted', box(0.1, 3.05, 0.1, c + x, F + 1.5, z + 0.15), f, 0x4a3524);
    push('painted', box(0.07, 1.2, 0.08, c, F + 4.35, z + 0.14), f, 0x4a3524);
    if (door) for (const x of [-0.16, 0.16]) push('painted', box(0.05, 0.9, 0.08, c + x, F + 1.25, z + 0.24), f, 0xc9b27a);
    push('painted', box(2.8, 0.03, 1.4, c, F + 0.02, z + 0.9), f, 0x6b2d2a);   // door mat
  };

  const wing = (f, s0, s1, toPark) => {
    const n = Math.round((s1 - s0) / BAY), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const x = s0 + i * w, c = x + w / 2, a = PIER / 2;
      push('marble', archPanel(w, H, a, w - a, SPRING, DEEP).translate(x, 0, -DEEP), f);
      curtain(f, x + a, x + w - a, G0, G1, -DEEP + 0.5, 4, 5);
      push('painted', box(w - PIER, 0.4, 0.5, c, G1 + 0.2, -DEEP + 0.5), f, WHITE);
      push('painted', box(w - PIER, 0.3, 0.5, c, G0 - 0.15, -DEEP + 0.5), f, 0x8c7a55);
      doorway(f, c, -GAL + 0.05, i % 2 === 0);
      if (ALATOO) {
        lip(f, c, w / 2 - a, SPRING, 0);
        hang(f, x + a + 0.12, x + w - a - 0.12, 12.75, toPark ? 5.95 : 5.45, -0.75, toPark ? [5, 3, 0, 4, 1, 5, 2, 3][i % 8] : (west ? i : n - 1 - i) % 3, i * 1.7);
        push('painted', box(PIER + 0.1, 0.5, DEEP + 0.1, x, FLOOR + 0.25, -DEEP / 2), f, 0x57504b);          // granite foot of the pier
        push('painted', box(0.16, 0.34, 0.12, x, 3.1, 0.06), f, 0x2b2d2f); push('lamp', box(0.1, 0.05, 0.08, x, 2.92, 0.07), f);   // downlight
        if (i % 3 === 1) { push('painted', box(1.4, 1.0, 0.1, x + a + 0.9, 3.2, -GAL + 0.35), f, [0x24507e, 0x7e2430, 0x2d5a3b][i % 9 / 3 | 0]); push('painted', box(1.2, 0.12, 0.02, x + a + 0.9, 3.3, -GAL + 0.41), f, 0xf0eee6); }   // office plates
      }
      push('lamp', cyl(0.28, 0.28, 0.08, c, G0 - 0.42, -GAL / 2 - 0.6, 12), f);
      if (i % 2) push('painted', box(0.5, 0.3, 0.45, x, H + 0.72, -0.3), f, DARK);   // floodlights on the parapet
      if (toPark && ALATOO) {
        // white vaulted awnings between the piers, on bent ribs
        const r = w / 2 - 0.2, y = 3.95, D = 3.1, k = 0.56, arc = (z, t) => new THREE.TorusGeometry(r, t, 5, 22, Math.PI).scale(1, k, 1).translate(c, y, z);
        push('painted', new THREE.CylinderGeometry(r, r, D, 22, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, k, 1).translate(c, y, D / 2 + 0.05), f, 0xf3f4f1);
        for (const z of [0.12, 1.1, 2.1]) push('painted', arc(z, 0.035).scale(1, 1, 1), f, 0xd2d5d6); push('painted', arc(D + 0.05, 0.07), f, 0xe8eaea);
        for (const s of [-r, r]) push('painted', box(0.08, 0.08, D, c + s, y, D / 2), f, 0xd2d5d6); push('painted', box(2 * r, 0.045, 0.045, c, y + 0.02, D), f, 0xc6cacc);
        for (const s of [-r * 0.5, 0, r * 0.5]) push('painted', box(0.03, k * Math.sqrt(r * r - s * s), 0.03, c + s, y + k * Math.sqrt(r * r - s * s) / 2, D), f, 0xc6cacc);
        if (i) {   // a dark box with three clipped thujas at every pier
          push('painted', box(2.3, 0.78, 0.95, x, 0.42, 3.9), f, 0x2e2c2a); push('painted', box(2.38, 0.08, 1.03, x, 0.8, 3.9), f, 0x3b3835); push('painted', box(2.1, 0.04, 0.78, x, 0.85, 3.9), f, 0x2a1d14);
          const rr = makeRng(i * 13 + 5);
          for (const o of [-0.7, 0, 0.7]) { const top = rr.range(0.85, 1.25) * (o ? 1 : 1.25); for (let h = 0.05; h < top; h += 0.085) for (let q = 0; q < 3; q++) { const a2 = rr.range(0, 6.283), R = 0.24 * (1 - h / top * 0.8); push('painted', new THREE.IcosahedronGeometry(0.15 * (1.1 - h / top * 0.6), 0).rotateY(a2).translate(x + o + Math.cos(a2) * R, 0.92 + h, 3.9 + Math.sin(a2) * R), f, [0x3f6129, 0x4d7033, 0x35552a, 0x587b3b][(q + (h * 40 | 0)) % 4]); } }
          solid(f, x - 1.2, x + 1.2, 3.4, 4.4, 1.6);
        }
      } else if (toPark) {
        // flat canopy with a perforated soffit (repair of 2024), a gap at every pier
        const cw = w - 0.5, y = 5.35;
        push('painted', box(cw, 0.62, 0.1, c, y, 3.05), f, 0xeeede8);
        for (const o of [-cw / 2, cw / 2]) push('painted', box(0.1, 0.62, 3.05, c + o, y, 1.52), f, 0xeeede8);
        push('painted', box(cw, 0.08, 3.05, c, y + 0.29, 1.52), f, 0xd9d8d2);
        push('perf', new THREE.PlaneGeometry(cw - 0.1, 2.95).rotateX(Math.PI / 2).translate(c, y - 0.2, 1.52), f);
        for (const o of [-cw / 6, cw / 6]) push('painted', box(0.06, 0.1, 2.95, c + o, y - 0.18, 1.52), f, 0xeeede8);
        // steel drum with shrubs at every second pier
        if (i % 2 && i < n - 1) {
          push('steel', cyl(0.95, 0.95, 0.9, x, 0, 2.75, 36), f); push('steel', new THREE.TorusGeometry(0.95, 0.035, 6, 36).rotateX(Math.PI / 2).translate(x, 0.9, 2.75), f);
          push('painted', cyl(0.9, 0.9, 0.05, x, 0.83, 2.75, 24), f, 0x3a2418);
          const rr = makeRng(i * 7 + 3);
          for (let k = 0; k < 40; k++) {
            const a2 = rr.range(0, 6.283), R = Math.sqrt(rr.next()) * 0.8, s2 = rr.range(0.13, 0.2), X = x + Math.cos(a2) * R, Z = 2.75 + Math.sin(a2) * R;
            push('painted', new THREE.IcosahedronGeometry(s2, 0).scale(1, 0.75, 1).translate(X, 0.95 + rr.range(0, 0.14), Z), f, [0x3f6428, 0x55773a, 0x33553a][k % 3]);
          }
          for (let k = 0; k < 7; k++) {   // shrubs: a stem dressed with leaves from the soil up
            const a2 = k * 0.9, R = k ? 0.42 : 0, X = x + Math.cos(a2) * R, Z = 2.75 + Math.sin(a2) * R, top = k ? rr.range(0.5, 0.85) : 1.25;
            for (let h = 0.1; h < top; h += 0.1) push('painted', new THREE.IcosahedronGeometry(0.17 * (1.15 - h / top * 0.75), 0).scale(1, 0.7, 1).rotateY(h * 20).translate(X + rr.range(-0.05, 0.05), 0.95 + h, Z + rr.range(-0.05, 0.05)), f, k % 3 === 1 ? 0x6e3a30 : h > top * 0.6 ? 0x6b9040 : 0x47702c);
          }
          solid(f, x - 0.85, x + 0.85, 1.9, 3.6, 1.4);
        }
      }
    }
    for (let i = 0; i <= n; i++) solid(f, s0 + i * w - PIER / 2, s0 + i * w + PIER / 2, -DEEP, 0, H);
    push('painted', box(s1 - s0, 0.25, GAL - DEEP + 0.6, (s0 + s1) / 2, G0 - 0.2, -(GAL + DEEP - 0.6) / 2), f, 0xcdb98f);   // gallery ceiling
  };

  // tower on facade frames; faces: [frame, from, big arch?]
  const tower = (faces, cx, cz, yaw, w, d, domed) => {
    const m0 = { m: new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, 0, cz) };
    for (const [f, s, open, width] of faces) {
      const q = width / 2, a = 2.55, T = [[q - 2.75, 21.0], [q + 2.75, 21.0], [q + 2.75, 19.0], [q + 1.5, 19.0], [q + 1.5, 18.4], [q - 1.5, 18.4], [q - 1.5, 19.0], [q - 2.75, 19.0]];
      if (open) {
        push('marble', archPanel(width, TH, q - a, q + a, 14.6, 1.7, T).translate(s, 0, -1.58), f);   // 12 cm proud: the main roof edge ends behind it
        curtain(f, s + q - a, s + q + a, 7.4, 14.2, -1.35, 5, 6);
        push('painted', box(2 * a, 0.45, 0.5, s + q, 14.4, -1.3), f, WHITE);
        push('glass', new THREE.CylinderGeometry(a, a, 0.08, 22, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(s + q, 14.6, -1.4), f);
        for (const x of [-1.5, -0.5, 0.5, 1.5]) push('painted', box(0.08, Math.sqrt(a * a - x * x), 0.1, s + q + x, 14.6 + Math.sqrt(a * a - x * x) / 2, -1.3), f, FRAME);
        push('painted', box(2 * a, 0.3, 0.6, s + q, 7.25, -1.35), f, 0x8c7a55);
        if (ALATOO) {
          // the corner piers and the crown stand out, the big window sits in a stepped recess
          for (const [m, e] of [[0, 1.45], [width - 1.45, width]]) push('marble', box(e - m + 0.18, TH, 0.18, s + (m + e) / 2 + (m ? 0.09 : -0.09), TH / 2, 0.2), f);
          push('marble', box(width - 2.8, 1.0, 0.18, s + q, TH - 0.5, 0.2), f);
          for (const o of [-1, 1]) push('marble', box(0.42, TH - 1.0, 0.09, s + q + o * (width / 2 - 1.64), (TH - 1.0) / 2, 0.155), f);
          push('marble', box(width - 3.7, 0.4, 0.09, s + q, TH - 1.2, 0.155), f);
          lip(f, s + q, a, 14.6, 0.12, 0.07);
          for (const o of [-1, 1]) push('painted', box(1.55, 0.55, 0.12, s + q + o * (width / 2 - 0.72), 0.45, 0.26), f, 0x57504b);
          push('painted', box(0.75, 0.2, 0.03, s + 0.8, 2.6, 0.31), f, 0x24499a);
          hang(f, s + q - a + 0.1, s + q + a - 0.1, 13.9, 5.6, -0.55, 6, s);
        }
        solid(f, s, s + q - a, -1.7, 0, TH); solid(f, s + q + a, s + width, -1.7, 0, TH);
      } else push('marble', box(width, TH - H + 1, 0.6, s + q, (TH + H - 1) / 2, -0.3), f);
      const z = open ? -0.75 : 0.02;
      push('glass', box(5.5, 2.6, 0.06, s + q, 19.7, z), f);
      if (open) for (let i = 0; i <= 6; i++) push('painted', box(0.09, 2.6, 0.1, s + q - 2.75 + i * 0.916, 19.7, z + 0.05), f, 0x4f3426);
    }
    push('painted', box(w - 0.4, 0.3, d - 0.4, 0, 7.3, 0), m0, 0xcdb98f);                       // ceiling of the passage
    push('painted', box(w - 2.9, TH - 7.6, d - 2.9, 0, (TH + 7.6) / 2 - 0.2, 0), m0, 0x4a4d50);    // the inside, seen through no window
    push('painted', box(w + 0.35, 0.28, d + 0.35, 0, TH + 0.1, 0), m0, 0x3b3d40);                 // roof edge
    push('lamp', cyl(0.4, 0.4, 0.1, 0, 7.02, 0, 14), m0);
    if (domed) {
      push('painted', cyl(3.95, 3.95, 0.7, 0, TH + 0.2, 0, 40), m0, 0xb9b8b3);
      push('gold', new THREE.SphereGeometry(3.75, 48, 18, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.04, 1).translate(0, TH + 1.3, 0), m0);
      push('painted', cyl(0.09, 0.05, 4.6, 0, TH + 5.1, 0, 8), m0, 0xd9d9d6);
      push('painted', box(1.8, 1.1, 0.03, 0.95, TH + 9.0, 0), m0, 0xd01c1f);
      for (const [x, z2] of [[-4.6, -4.4], [-4.0, -4.6], [4.5, 4.4]]) push('painted', box(0.28, 1.9, 0.16, x, TH + 1.1, z2), m0, 0xd8dadb);   // antennas
    }
  };

  // --- wings and towers
  const far = west ? 5 : 2, endLen = Math.hypot(ring[far][0] - ring[farChuy][0], ring[far][1] - ring[farChuy][1]);
  const cs = west ? 0 : chuy.L - TW, ps = west ? park.L - TW : 0;     // where the domed tower begins on both faces
  const fs = west ? chuy.L - TW : 0;                                 // the far tower on Chuy
  wing(chuy, TW, chuy.L - TW, false);
  wing(park, west ? 0 : TW, west ? park.L - TW : park.L, true);
  const other = (f, s, d, back) => { const a = f.at(s, d), b = f.at(back[0], back[1]); return frame(a, b); };
  const [dx, dz] = chuy.at(cs + TW / 2, -TW / 2), [ex, ez] = chuy.at(fs + TW / 2, -endLen / 2);
  tower([[chuy, cs, true, TW], [park, ps, true, TW], [other(chuy, cs, -TW, [cs + TW, -TW]), 0, false, TW], [west ? other(chuy, cs + TW, 0, [cs + TW, -TW]) : other(chuy, cs, -TW, [cs, 0]), 0, false, TW]].map((q, i) => {
    if (i < 2) return q; const f = q[0], mid = f.at(TW / 2, 1), out = Math.hypot(mid[0] - dx, mid[1] - dz) > TW / 2;   // must look outwards
    return out ? q : [frame(f.at(TW, 0), f.a), 0, false, TW];
  }), dx, dz, chuy.yaw, TW, TW, true);
  const endF = (() => { const f = frame(ring[farChuy], ring[far]), m = f.at(endLen / 2, 1); return Math.hypot(m[0] - ex, m[1] - ez) > TW / 2 ? f : frame(ring[far], ring[farChuy]); })();
  const side = (() => { const s = west ? fs : fs + TW, f = frame(chuy.at(s, 0), chuy.at(s, -endLen)), m = f.at(endLen / 2, 1); return Math.hypot(m[0] - ex, m[1] - ez) > TW / 2 ? f : frame(chuy.at(s, -endLen), chuy.at(s, 0)); })();
  const backF = (() => { const f = frame(chuy.at(fs, -endLen), chuy.at(fs + TW, -endLen)), m = f.at(TW / 2, 1); return Math.hypot(m[0] - ex, m[1] - ez) > endLen / 2 ? f : frame(chuy.at(fs + TW, -endLen), chuy.at(fs, -endLen)); })();
  tower([[chuy, fs, true, TW], [endF, 0, true, endLen], [side, 0, false, endLen], [backF, 0, false, TW]], ex, ez, chuy.yaw, TW, endLen, false);

  // --- the solid body behind the gallery: the footprint with both street faces pulled in
  const cross = (p, u, q, v) => { const k = u[0] * v[1] - u[1] * v[0], t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / k; return [p[0] + u[0] * t, p[1] + u[1] * t]; };
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const ci = chuy.at(0, -GAL), pi = park.at(0, -GAL), inner = ring.map((p) => [...p]);
  inner[dome] = cross(ci, chuy.u, pi, park.u);
  const inset = endF.at(0, -4.2);
  inner[farChuy] = cross(ci, chuy.u, inset, endF.u);
  inner[far] = cross(ring[far], dir(ring[far], ring[west ? 4 : 3]), inset, endF.u);
  inner[farPark] = cross(pi, park.u, ring[farPark], dir(ring[farPark], ring[west ? 3 : farPark - 1]));
  push('painted', flatShape(inner, 0, H), null, PLASTER);
  physics.addBuildingPoly(inner, 0, H);
  if (ALATOO) {
    // marble parapet, a thin dark coping, sheet roof behind it with a raised lantern, hatches and ducts
    push('marble', flatShape(ring, H, H + 0.34)); push('painted', flatShape(shrink(ring, -0.07), H + 0.34, H + 0.45), null, 0x5a5651);
    const RC = west ? 0xa9b1b3 : 0x6e2a2e; push('roof', flatShape(shrink(ring, 0.4), H + 0.40, H + 0.52), null, RC); push('roof', flatShape(shrink(ring, 4.6), H + 0.4, H + 1.5), null, new THREE.Color(RC).multiplyScalar(1.12).getHex());
    const rr = makeRng(west ? 21 : 22);
    for (const f of [chuy, park]) for (let s = 15; s < f.L - 6; s += rr.range(5, 9)) {
      const d = -rr.range(2.2, 3.6), t = rr.next();
      if (t < 0.4) { push('painted', box(1.3, 0.75, 0.9, s, H + 0.85, d), f, 0xc9ccca); push('painted', cyl(0.3, 0.3, 0.04, s, H + 1.22, d, 14), f, 0x34383a); }
      else if (t < 0.7) { push('painted', cyl(0.16, 0.16, 1.1, s, H + 0.4, d, 10), f, 0x8f9594); push('painted', cyl(0.3, 0.08, 0.2, s, H + 1.5, d, 10), f, 0x7a807f); }
      else { push('painted', box(3.4, 0.4, 0.5, s, H + 0.8, d), f, 0xb4b9b8); push('painted', box(0.5, 0.7, 0.5, s + 1.6, H + 0.8, d), f, 0xb4b9b8); }
    }
    for (const f of [chuy, park]) for (let s = TW + 1; s < f.L - TW; s += 0.92) push('painted', box(0.035, 0.75, 0.035, s, H + 0.8, -0.7), f, 0x6d7274);
    for (const f of [chuy, park]) push('painted', box(f.L - 2 * TW, 0.04, 0.04, f.L / 2, H + 1.15, -0.7), f, 0x6d7274);
  } else push('painted', flatShape(ring, H, H + 0.5), null, 0x3f4144);
  push('painted', flatShape(ring, 0, FLOOR), null, 0x8a837c);
  // courtyard sides: plain marble with rows of windows
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], street = [[dome, farChuy], [farChuy, dome], [dome, farPark], [farPark, dome], [farChuy, far], [far, farChuy]].some(([p, q]) => p === i && q === (i + 1) % ring.length);
    if (street) return;
    let f = frame(a, b); const area = ring.reduce((s, p, k) => { const q = ring[(k + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    if (area > 0) f = frame(b, a);
    push('marble', box(f.L, H, 0.3, f.L / 2, H / 2, 0), f);
    const n = Math.floor(f.L / 3.6);
    for (let fl = 0; fl < 4; fl++) for (let j = 0; j < n; j++) { const x = (j + 0.5) * f.L / n; push('glass', box(1.9, 2.2, 0.06, x, 2.6 + fl * 4.1, 0.17), f); push('painted', box(2.2, 0.12, 0.3, x, 1.42 + fl * 4.1, 0.25), f, WHITE); push('painted', box(0.07, 2.2, 0.06, x, 2.6 + fl * 4.1, 0.21), f, 0xf0f0ee); }
  });
  // granite steps along both street faces
  for (const f of [chuy, park]) for (let k = 0; k < 2; k++) push('painted', box(f.L + 0.8, FLOOR * (2 - k) / 3, STEP * (k + 1), f.L / 2, FLOOR * (2 - k) / 6, STEP * (k + 1) / 2), f, k ? GRANITE : 0x6d5953);
  for (const f of [chuy, park]) physics.addPlatform(ring, FLOOR, f.a, f.u, f.L, STEP * 2);

  const node = new THREE.Group();
  for (const [k, list] of Object.entries(P)) {
    for (const g of list) for (const a of Object.keys(g.attributes)) if (!['position', 'normal', k === 'painted' || k === 'roof' ? 'color' : 'uv'].includes(a)) g.deleteAttribute(a);
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeometries(list), mats[k]);
    m.castShadow = ['marble', 'painted', 'gold', 'banner', 'roof'].includes(k); m.receiveShadow = true; m.name = `Arcade_${k}`;
    if (mats[k].onBeforeRender) m.onBeforeRender = mats[k].onBeforeRender;
    node.add(m);
  }
  node.position.y = SIDEWALK_Y;
  return node;
}
