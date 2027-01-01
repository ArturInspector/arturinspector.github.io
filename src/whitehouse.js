// In front of the White House: firs and red beds on the lawns by the front, an ornament on the middle lawn, iron railings on stone
// posts along the avenue with an open gate, the portal and the state emblem on the attic. And the group on the roof of the opera.
import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { clad, Skin } from './cladding.js';
import { squareMaterials, worldMat } from './alatoo.js';
import { Plot } from './plot.js';
import { WASH, WASH_PARS, washUniforms } from './wallWash.js';
import { figure } from './victory.js';

const glowing = (m, shared, day, night) => { const b = m.onBeforeCompile; m.onBeforeCompile = (s) => { b?.call(m, s); s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <opaque_fragment>', `outgoingLight *= mix(${day.toFixed(2)}, ${night.toFixed(2)}, uNight);\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => `glowing-${day}-${night}`; return m; };

// the emblem: a white falcon with open wings, mountains and the rising sun, ears of wheat and cotton round a blue field
function emblem() {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); g.translate(N / 2, N / 2);
  const disc = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }; disc(512, '#c9a24a'); disc(500, '#2f8fd0'); disc(404, '#d9b45c'); disc(396, '#58aee6');
  g.save(); g.beginPath(); g.arc(0, 0, 396, 0, 7); g.clip();
  for (let i = 0; i < 40; i++) { const a = -Math.PI * i / 39; g.fillStyle = '#ffd44a'; g.beginPath(); g.moveTo(Math.cos(a - 0.022) * 150, 40 + Math.sin(a - 0.022) * 150); g.lineTo(Math.cos(a) * (i % 2 ? 330 : 290), 40 + Math.sin(a) * (i % 2 ? 330 : 290)); g.lineTo(Math.cos(a + 0.022) * 150, 40 + Math.sin(a + 0.022) * 150); g.fill(); }
  g.fillStyle = '#ffc52e'; g.beginPath(); g.arc(0, 40, 150, 0, 7); g.fill();
  const hill = (pts, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(-420, 420); for (const p of pts) g.lineTo(...p); g.lineTo(420, 420); g.fill(); };
  hill([[-420, 90], [-300, -10], [-230, 50], [-120, -60], [-40, 30], [40, -30], [130, 40], [240, -40], [330, 40], [420, 0]], '#eef5fb'); hill([[-420, 170], [-290, 80], [-190, 140], [-80, 70], [30, 140], [150, 80], [270, 150], [420, 90]], '#4d7fae'); g.fillStyle = '#2a6fb0'; g.fillRect(-420, 200, 840, 230); g.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 7; i++) g.fillRect(-260 + i * 24, 222 + i * 22, 420 - i * 34, 5);
  g.restore();
  for (const s of [-1, 1]) { g.save(); g.scale(s, 1); g.fillStyle = '#f4f7fa'; g.strokeStyle = '#8ea3b5'; g.lineWidth = 5; g.beginPath(); g.moveTo(8, 170); g.quadraticCurveTo(110, 120, 180, 10); g.quadraticCurveTo(250, -80, 372, -110); g.quadraticCurveTo(330, 40, 236, 130); g.quadraticCurveTo(140, 226, 20, 250); g.fill(); g.stroke(); for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(60 + i * 26, 170 - i * 22); g.quadraticCurveTo(140 + i * 26, 120 - i * 26, 236 + i * 16, 122 - i * 27); g.stroke(); }
    for (let i = 0; i < 17; i++) { const a = 0.55 + i * 0.125, r = 446, x = Math.sin(a - 0.4) * r, y = Math.cos(a - 0.4) * r; g.save(); g.translate(x, y); g.rotate(-(a - 0.4) + 0.5); g.fillStyle = i % 4 === 3 ? '#ffffff' : '#f2cf62'; g.beginPath(); g.ellipse(0, 0, i % 4 === 3 ? 25 : 15, 32, 0, 0, 7); g.fill(); g.restore(); } g.restore(); }
  g.fillStyle = '#f4f7fa'; g.strokeStyle = '#8ea3b5'; g.beginPath(); g.moveTo(0, 60); g.quadraticCurveTo(46, 92, 40, 150); g.lineTo(34, 300); g.lineTo(0, 336); g.lineTo(-34, 300); g.lineTo(-40, 150); g.quadraticCurveTo(-46, 92, 0, 60); g.fill(); g.stroke(); g.fillStyle = '#d99a1c'; g.beginPath(); g.moveTo(-20, 92); g.lineTo(-62, 108); g.lineTo(-24, 116); g.fill(); g.fillStyle = '#20303c'; g.beginPath(); g.arc(-12, 92, 7, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function whiteHouseYard(b, holder) {
  const { shared, physics } = b, Y = SIDEWALK_Y, root = new THREE.Group(); root.name = 'WhiteHouseYard'; holder.add(root);
  const tilt = (x) => (x + 282) * 0.019, red = [0xb3140f, 0xc7240f, 0xd8301a], gold = [0xf0c215, 0xe6b010, 0xe8740f];
  const plot = new Plot(b, 'whitehouse', [[-345, -70], [-223, -70], [-223, 16], [-345, 16]], { y: Y }), strip = (x0, x1, z, w) => [[x0, z + tilt(x0)], [x1, z + tilt(x1)], [x1, z + w + tilt(x1)], [x0, z + w + tilt(x0)]];
  for (const [a, c] of [[-335, -299], [-265.5, -228]]) {
    plot.bed(strip(a, c, -59.2, 1.5), red, { h: 0.24 }); plot.bed(strip(a, c, -57.55, 0.7), gold, { h: 0.24 });
    for (let i = 0; i < 6; i++) { const x = a + 3 + (c - a - 6) * i / 5; plot.fir(x, -64.2 + tilt(x), 6.6 + ((i * 5) % 3) * 0.7); }
  }
  plot.ornament(-284.2, -9, 3.6, 1); plot.ornament(-284.4, 4, 2.8, 0); plot.ornament(-284, -22, 2.8, 0);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) plot.planter(-283.4 + s * 6.6, -62 + i * 5.6, 0.66, red);
  for (const [a, c] of [[-343, -298], [-270.5, -227]]) for (let i = 0; i < 8; i++) { const x = a + 2 + (c - a - 4) * i / 7; plot.planter(x, -40.6 + tilt(x), 0.6, i % 2 ? red : gold); }
  plot.finish(root, { bare: true });

  // railings: stone posts, spears, two rails
  const iron = new Skin(), post = new Skin(), brass = new Skin(), z = (x) => 15.0 + (x + 350) * 0.0238;
  for (const [a, c] of [[-343.5, -297.5], [-271.5, -225.5]]) {
    const n = Math.round((c - a) / 5.75); for (let i = 0; i <= n; i++) { const x = a + (c - a) * i / n, Z = z(x), big = i === (a < -300 ? n : 0); post.box(big ? 1.0 : 0.62, big ? 3.2 : 2.5, big ? 1.0 : 0.62, x, Y + (big ? 1.6 : 1.25), Z); post.box(big ? 1.2 : 0.8, 0.14, big ? 1.2 : 0.8, x, Y + (big ? 3.27 : 2.57), Z); if (big) { iron.add(new THREE.SphereGeometry(0.02, 6, 4).translate(x, 0.2, Z)); brass.add(new THREE.SphereGeometry(0.24, 16, 12).translate(x, Y + 3.58, Z)); b.lampSpots.push({ x, y: Y + 3.6, z: Z, color: 0xffd9a0, intensity: 10 }); }
      if (i < n) { const x1 = a + (c - a) * (i + 1) / n, m = Math.round((x1 - x - 0.6) / 0.145); for (const h of [0.34, 1.95]) { const M = new THREE.Matrix4().makeRotationY(-Math.atan2(z(x1) - Z, x1 - x)).setPosition((x + x1) / 2, Y + h, (Z + z(x1)) / 2); iron.box(x1 - x - 0.6, 0.05, 0.035, 0, 0, 0, 0xffffff, M); }
        for (let k = 1; k < m; k++) { const u = x + 0.3 + (x1 - x - 0.6) * k / m; iron.box(0.022, 2.05, 0.022, u, Y + 1.13, z(u)); brass.add(new THREE.ConeGeometry(0.03, 0.15, 4).translate(u, Y + 2.23, z(u))); } } }
    physics.addBox((a + c) / 2, (z(a) + z(c)) / 2, c - a, 0.4, -Math.atan2(z(c) - z(a), c - a), 2.6);
  }
  // the portal: bronze frames, three double doors, a thin canopy with a line of light
  const bronze = new Skin(), pane = new Skin(), slab = new Skin(), zf = -69.55, X = -282;
  for (const dx of [-3.1, 0, 3.1]) { pane.box(2.5, 2.9, 0.04, X + dx, 2.2, zf); for (const u of [-1.3, 0, 1.3]) bronze.box(0.11, 3.1, 0.14, X + dx + u, 2.25, zf + 0.03); for (const v of [0.82, 3.75]) bronze.box(2.7, 0.12, 0.14, X + dx, v, zf + 0.03); for (const s of [-1, 1]) bronze.add(new THREE.CylinderGeometry(0.022, 0.022, 1.1, 8).translate(X + dx + s * 0.14, 1.95, zf + 0.14)); }
  slab.box(11.6, 0.26, 3.6, X, 4.35, zf + 1.9); slab.box(11.8, 0.08, 3.8, X, 4.52, zf + 1.9); const line = new Skin(); line.box(11.0, 0.03, 0.12, X, 4.205, zf + 3.4); line.box(11.0, 0.03, 0.12, X, 4.205, zf + 1.4);
  for (const dx of [-3.4, 0, 3.4]) b.lampSpots.push({ x: X + dx, y: 3.9, z: zf + 2.2, color: 0xffd9a8, intensity: 12 });
  const seal = new THREE.Mesh(new THREE.CircleGeometry(1.78, 64), glowing(new THREE.MeshStandardMaterial({ map: emblem(), roughness: 0.42, metalness: 0.15 }), shared, 1.0, 4.5)); seal.position.set(-281.95, 25.75, -70.05); seal.name = 'Emblem'; const rim = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.09, 10, 64), squareMaterials(shared).brass); rim.position.copy(seal.position);
  root.add(iron.mesh(new THREE.MeshStandardMaterial({ color: 0x141516, metalness: 0.6, roughness: 0.45 }), 'WhIron'), post.mesh(clad(shared, 'wh-post', { w: 0.9, h: 0.42, tones: [0xb8b2a6, 0xcac4b8, 0xa9a397], grain: 0.6, gloss: [0.5, 0.7], bounce: 0.1 }), 'WhPosts'), brass.mesh(squareMaterials(shared).brass, 'WhBrass', false), seal, rim,
    bronze.mesh(new THREE.MeshStandardMaterial({ color: 0x5b4126, metalness: 0.75, roughness: 0.36 }), 'WhDoors'), pane.mesh(glowing(new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.05, metalness: 0.0, envMapIntensity: 1.8, emissive: 0x1c140b }), shared, 1.0, 2.6), 'WhPanes', false), slab.mesh(clad(shared, 'wh-canopy', { w: 1.45, h: 0.9, shift: 0, tones: [0x3a3734, 0x47433f, 0x2f2c2a], grain: 0.7, gloss: [0.2, 0.35], streak: 0 }), 'WhCanopy'), line.mesh(glowing(new THREE.MeshBasicMaterial({ color: 0xffe3bd }), shared, 0.7, 3.0), 'WhLine', false));
  return root;
}

/** the crude block on the gable of the opera sinks into it, a group of statues stands there instead */
export function sinkBlock(o, M) {
  const g = o.geometry = o.geometry.clone(), P = g.attributes.position, v = new THREE.Vector3(), I = M.clone().invert(), out = new Float32Array(P.count * 3); let n = 0;
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); if (v.y > 25.55 && v.x < 701.5) { v.y = 24.4; n++; } v.applyMatrix4(I).toArray(out, i * 3); }
  if (n) g.setAttribute('position', new THREE.BufferAttribute(out, 3));
}
export function operaGroup(b, holder, light) {
  const S = new Skin(), at = (z, y, x = 700.0) => new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x, y, z), Z = -192.2;
  S.box(1.5, 0.75, 4.6, 700.0, 25.45, Z); S.box(1.2, 0.5, 1.6, 700.0, 26.05, Z);
  figure(S, 3.5, at(Z, 26.28), { arms: [[[[.098, .785, 0], [.150, .74, .03], [.170, .82, .07], [.140, .90, .10]], .034, .019], [[[-.098, .785, 0], [-.150, .72, .02], [-.150, .66, .09], [-.085, .68, .13]], .034, .019]] });
  const lyre = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(699.45, 28.95, Z); for (const s of [-1, 1]) S.add(new THREE.TorusGeometry(0.34, 0.045, 8, 20, Math.PI * 1.05).rotateZ(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(s * 0.05, 0, 0), 0xffffff, lyre); for (let i = -2; i <= 2; i++) S.box(0.014, 0.62, 0.014, i * 0.075, 0.02, 0, 0xffffff, lyre); S.box(0.62, 0.06, 0.06, 0, 0.35, 0, 0xffffff, lyre);
  for (const s of [-1, 1]) figure(S, 2.75, at(Z + s * 1.62, 25.83), { turn: s * 0.5, arms: [[[[.098, .785, 0], [.170, .84, .01], [.215, .93, .02], [.225, 1.02, .03]], .032, .018], [[[-.098, .785, 0], [-.165, .73, .01], [-.215, .66, .04], [-.255, .60, .06]], .032, .018]] });
  for (const z of [-209.2, -175.2]) { S.box(1.1, 0.6, 1.1, 699.4, 21.3, z); figure(S, 2.5, at(z, 21.6, 699.4), { turn: z < -192 ? -0.2 : 0.2, arms: [[[[.098, .785, 0], [.135, .69, .01], [.125, .60, .06], [.06, .62, .10]], .033, .018], [[[-.098, .785, 0], [-.135, .70, 0], [-.150, .60, .01], [-.140, .47, .03]], .033, .018]] }); }
  const m = worldMat(b.shared, 'opera-statues', { color: 0xddd6c6, roughness: 0.78, vertexColors: true, side: THREE.DoubleSide }, 'diffuseColor.rgb *= (0.82 + 0.3 * vnoise(vW.zy * 3.1 + vW.x)) * mix(1.0, 0.72, smoothstep(0.55, 0.9, vnoise(vec2(vW.z * 7.0, vW.y * 0.8))));', { head: WASH_PARS, uniforms: washUniforms(light), emissive: `if (uNight > 0.01) { vec3 gl = vec3(0.0), n = normalize(vWN); float a = vW.z, h = 2.0; ${WASH} totalEmissiveRadiance += diffuseColor.rgb * gl * 0.55 * uNight; } totalEmissiveRadiance += diffuseColor.rgb * 0.07 * (1.0 - uNight);` });
  const o = S.mesh(m, 'OperaStatues'); holder.add(o); return o;
}
