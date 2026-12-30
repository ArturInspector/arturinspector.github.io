import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { policePaint } from './fleet.js';

// A police Camry: the same car as in the traffic, the livery is in its paint, the light bar stands on its roof.
const SHADOW = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
let kit = null, under = null;
// the dark under the car: the shape of its floor with a soft edge
function floor() {
  if (under) return under;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d'), d = g.createImageData(128, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) { const a = Math.max(0, Math.abs(x - 63.5) - 26) / 34, b = Math.max(0, Math.abs(y - 127.5) - 84) / 40, k = Math.max(0, 1 - Math.hypot(a, b)); d.data[(y * 128 + x) * 4 + 3] = 225 * k * k * (3 - 2 * k); }
  g.putImageData(d, 0, 0);
  return (under = [new THREE.PlaneGeometry(2.75, 5.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })]);
}

function top(geos, x, z, r = 0.07) { let y = -1; for (const g of geos) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < r && Math.abs(p.getZ(i) - z) < r) y = Math.max(y, p.getY(i)); } return y; }

function makeKit(parts) {
  const g = Object.fromEntries(parts.map((p) => [p.wheel ? 'wheel' : p.key, p.geometry])), z = -0.12, y0 = top([g.paint, g.glass], 0, z), y1 = top([g.paint, g.glass], 0.5, z);
  // centres of the headlights: where the halo is
  const u = g.glass.attributes.uv, p = g.glass.attributes.position, L = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < u.count; i++) { const k = u.getX(i); if (k < 0.12 || k > 0.37 || p.getZ(i) < 1.4 || 1 - u.getY(i) < 0.6) continue; const s = L[p.getX(i) > 0 ? 0 : 1]; s[0] += p.getX(i); s[1] += p.getY(i); s[2] += p.getZ(i); s[3]++; }
  const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r), dark = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.45 }), steel = new THREE.MeshStandardMaterial({ color: 0xaeb4bb, roughness: 0.25, metalness: 0.8 });
  return { z, lens: L.map((s) => (s[3] ? new THREE.Vector3(s[0] / s[3], s[1] / s[3], s[2] / s[3] + 0.03) : new THREE.Vector3(0.7, 0.68, 2.2))), y: y0 + 0.035,
    still: [[box(1.14, 0.04, 0.27, 0.018), dark, 0, 0], [box(0.15, 0.085, 0.2, 0.02), steel, 0, 0.055], ...[-1, 1].map((s) => [box(0.07, y0 + 0.05 - y1, 0.2, 0.01), dark, s * 0.5, (y1 - y0 - 0.05) / 2])], dome: box(0.47, 0.095, 0.23, 0.04) };
}

// c: a car of RoadCars made from the Camry of the fleet. parts: finer geometry for the films
export function dressPolice(c, parts = null) {
  const f = c.e.fleet, src = parts || f.move[0].map((p, i) => ({ ...p, key: ['paint', 'trim', 'glass', 'plate'][i] })), K = parts ? (parts.kit ??= makeKit(src)) : (kit ??= makeKit(src));
  for (const o of [...c.g.children]) c.g.remove(o);
  c.shadow = new THREE.Mesh(...floor()); c.shadow.position.y = 0.02; c.shadow.renderOrder = 5; c.g.add(c.shadow);
  const look = [0.12, 0.35, Math.floor(Math.random() * 64), 0], lit = [], id = new THREE.Matrix4(), white = new THREE.Color(0.86, 0.87, 0.88);
  const mesh = (p) => {
    const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(p.geometry.attributes)) if (n !== 'aCar' && n !== 'aLit') g.setAttribute(n, a); g.setIndex(p.geometry.index); g.groups = p.geometry.groups;
    const l = new THREE.InstancedBufferAttribute(new Float32Array(4), 4); lit.push(l); g.setAttribute('aCar', new THREE.InstancedBufferAttribute(new Float32Array(look), 4)); g.setAttribute('aLit', l);
    const m = new THREE.InstancedMesh(g, p.key === 'paint' ? policePaint() : p.material, 1); m.setMatrixAt(0, id); if (p.key === 'paint') m.setColorAt(0, white); m.frustumCulled = false; m.receiveShadow = true; return m;
  };
  c.wheels = [];
  for (const p of src) {
    if (!p.wheel) { c.g.add(mesh(p)); continue; }
    for (const [x, y, z] of f.info.hubs) { const n = new THREE.Group(), w = mesh(p); if (x < 0) w.rotation.y = Math.PI; n.add(w); n.position.set(x, y, z); c.g.add(n); c.wheels.push(n); }
  }
  const sh = new THREE.Mesh(f.move[2][0].geometry, SHADOW); sh.castShadow = true; c.g.add(sh);
  const bar = new THREE.Group(); bar.position.set(0, K.y, K.z); for (const [g, m, x, y] of K.still) { const o = new THREE.Mesh(g, m); o.position.set(x, y, 0); bar.add(o); }
  const dome = (hex, s) => { const o = new THREE.Mesh(K.dome, new THREE.MeshPhysicalMaterial({ color: hex, emissive: s > 0 ? 0xff0000 : 0x0420ff, emissiveIntensity: 0, roughness: 0.12, clearcoat: 1 })); o.position.set(s * 0.315, 0.062, 0); bar.add(o); return o; };
  c.red = dome(0xb80808, 1); c.blu = dome(0x1238e8, -1); c.g.add(bar); c.bar = bar; c.lens = K.lens;
  c.flash = (red, k = 1) => { c.red.material.emissiveIntensity = red ? 1.5 * k : 0.04; c.blu.material.emissiveIntensity = red ? 0.04 : 2.6 * k; };
  c.lights = (head, tail) => { for (const l of lit) { l.array[0] = head; l.array[1] = tail; l.needsUpdate = true; } };
  c.roll = (dt) => { for (const w of c.wheels) w.rotation.x += c.v * dt / f.info.r; };
  c.flash(true);
  return c;
}
