// What hangs on the canopy of TSUM: lit names of the departments (plain words, no brands), a line of light along its lower edge
// and the light it throws on the pavement. Two draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y } from './config.js';
import { box } from './shapes.js';

const A = [863.35, 53.035], B = [915.3, 55.255], NAMES = ['КИЙИМ', 'БУТ КИЙИМ', 'КОСМЕТИКА', 'БЕЛЕКТЕР', 'КИТЕПТЕР', 'КОФЕ'], AT = [867.4, 873.7, 880.0, 898.8, 905.1, 911.3];

export function tsumFront(builder, holder) {
  const { shared } = builder, len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len, yaw = -Math.atan2(uz, ux);
  const at = (x, out) => { const s = (x - A[0]) / ux; return [A[0] + ux * s - uz * out, A[1] + uz * s + ux * out]; };
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 768); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  NAMES.forEach((t, i) => { g.font = `${i % 2 ? 500 : 700} 84px "Helvetica Neue", Arial, sans-serif`; g.letterSpacing = i % 2 ? '14px' : '6px'; g.fillText(t, 512, i * 128 + 66, 980); });
  const map = new THREE.CanvasTexture(c); map.anisotropy = 8;
  const signs = NAMES.map((_, i) => { const p = new THREE.PlaneGeometry(4.4, 0.55), uv = p.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / 6); const [x, z] = at(AT[i], 0.05); return p.rotateY(yaw).translate(x, 4.55, z); });
  const face = new THREE.MeshStandardMaterial({ alphaMap: map, alphaTest: 0.32, color: 0xf2f0ea, emissive: 0xfff1d8, emissiveIntensity: 0.25, roughness: 0.4 }), line = new THREE.MeshStandardMaterial({ color: 0xf6efe0, emissive: 0xffe2b0, emissiveIntensity: 0.3 });
  const strip = [[863.8, 884.6], [893.8, 915.0]].map(([a, b]) => { const [x, z] = at((a + b) / 2, -0.10); return box((b - a) / ux, 0.04, 0.05, 0, 0, 0).rotateY(yaw).translate(x, 3.93, z); });
  const add = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.receiveShadow = false; m.onBeforeRender = () => { face.emissiveIntensity = 0.25 + shared.uNight.value * 1.0; line.emissiveIntensity = 0.3 + shared.uNight.value * 1.9; }; holder.add(m); };
  add(mergeGeometries(signs), face, 'TsumSigns'); add(mergeGeometries(strip), line, 'TsumLine');
  for (const x of AT) { const [a, b] = at(x, 1.6); builder.lampSpots.push({ x: a, y: SIDEWALK_Y + 3.4, z: b, color: 0xffdcae, intensity: 4.5, reach: 12, dark: true }); }
  const [a, b] = at(889.2, 2.4); builder.lampSpots.push({ x: a, y: SIDEWALK_Y + 4.2, z: b, color: 0xfff0dc, intensity: 2.5, reach: 16, dark: true });
}
