// The main New Year tree on Ala-Too, only in the winter season: a tall made-up fir of brushes with balls, five spirals of lamps and
// a tent of light strings, presents round it and the year in bulbs. A handful of draw calls; the lamps are points that sparkle.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, makeRng } from './config.js';
import { box, cyl, tint } from './shapes.js';
import { lifted } from './terrain.js';
import { worldMat } from './alatoo.js';

const AT = [36.5, -4.5], H = 21, R = 4.9, YEAR = '2027';
const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1';
const wide = (y) => R * (1 - y / H) ** 0.86 + 0.12;     // how far the brushes reach at a height

export function brush() {   // a fir branch: a twig, needles both sides
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'), r = makeRng(5);
  g.lineCap = 'round'; const twig = (x0, y0, a, l, w) => { const x1 = x0 + Math.cos(a) * l, y1 = y0 + Math.sin(a) * l; g.strokeStyle = '#3a2a18'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    for (let i = 0, n = l / 1.5; i < n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, L = 17 * (1 - t * 0.55); for (const s of [-1, 1]) { const b = a + s * r.range(0.55, 1.05), k = r.range(0.6, 1.25); g.strokeStyle = `rgb(${26 * k | 0},${72 * k | 0},${38 * k | 0})`; g.lineWidth = 2.1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * L, y + Math.sin(b) * L); g.stroke(); } } };
  for (const [t, a, l] of [[0.12, 0.72, 62], [0.12, -0.72, 62], [0.36, 0.62, 58], [0.36, -0.62, 58], [0.6, 0.55, 46], [0.6, -0.55, 46]]) twig(8 + t * 236, 64, a, l, 2);
  twig(6, 64, 0, 236, 4);
  const im = g.getImageData(0, 0, 256, 128), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 18; d[i + 1] = 48; d[i + 2] = 26; d[i + 3] = 1; } g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function bulbs(list, shared, size, name) {   // [x, y, z, hex, phase, group]
  const g = new THREE.BufferGeometry(), c = new THREE.Color(), P = [], C = [], F = [];
  for (const [x, y, z, hex, ph, k] of list) { P.push(x, y, z); c.setHex(hex); C.push(c.r, c.g, c.b); F.push(ph, k); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 2)); g.computeBoundingSphere();
  const m = new THREE.Points(g, lifted(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uTime: shared.uTime, uNight: shared.uNight, uS: { value: size } },
    vertexShader: `attribute vec3 tint; attribute vec2 aF; uniform float uTime, uNight, uS; varying vec3 vC; varying float vA;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = max(1.0, -mv.z), px = uS * 900.0 / d; gl_PointSize = clamp(px, 2.2, 42.0);
  float w = aF.y < 0.5 ? 0.62 + 0.38 * sin(uTime * (1.6 + fract(aF.x * 7.0) * 2.2) + aF.x * 6.283) : 0.38 + 0.62 * smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(uTime * 1.5 - aF.x * 25.13 + aF.y * 1.3));
  vC = tint * w; vA = min(1.0, px / 2.2) * mix(0.55, 1.0, uNight) * smoothstep(700.0, 350.0, d); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uNight; varying vec3 vC; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float k = 1.0 - r; gl_FragColor = vec4(vC * (0.30 * k * k * uNight + mix(0.9, 5.5, uNight) * smoothstep(0.46, 0.12, r)), vA); }`,
  })));
  m.name = name; m.renderOrder = 4; return m;
}

export function buildNewYear(builder, holder) {
  const { shared, physics } = builder, G = new THREE.Group(), rng = makeRng(2027), [X, Z] = AT; G.name = 'NewYear'; G.position.set(X, SIDEWALK_Y, Z); holder.add(G);
  const from = physics.circles.length, add = (o, cast = false, name = '') => { o.castShadow = cast; o.receiveShadow = true; if (name) o.name = name; G.add(o); return o; };
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), col = new THREE.Color();

  // the fir: a dark core and rows of brushes that hang a little
  const Y0 = 1.5, card = (() => { const a = new THREE.PlaneGeometry(1, 0.62).translate(0.5, 0, 0).rotateX(-Math.PI / 2 + 0.55), b = new THREE.PlaneGeometry(1, 0.62).translate(0.5, 0, 0).rotateX(-Math.PI / 2 - 0.55), g = mergeGeometries([a, b]), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0.55, 0.83, 0); return g; })();
  const list = []; for (let y = 0; y < H - 0.7; y += 0.44 - 0.12 * y / H) { const r = wide(y), n = Math.max(5, Math.round(r * 6.283 / 0.50)); for (let i = 0; i < n; i++) { const L = Math.min(1.9, 0.75 + r * 0.30) * rng.range(0.85, 1.15), a = (i + rng.next() * 0.7 + (y * 7) % 1) / n * 6.283; E.set(rng.range(-0.3, 0.3), a, -0.42 - rng.range(0, 0.25), 'YXZ'); V.set(Math.cos(a) * (r - L * 0.86), Y0 + y + L * 0.36, -Math.sin(a) * (r - L * 0.86)); list.push(M4.compose(V, Q.setFromEuler(E), S.set(L, L, L)).clone()); } }
  const fir = new THREE.InstancedMesh(card, worldMat(shared, 'ny-fir', { map: brush(), alphaTest: 0.4, roughness: 0.8, side: THREE.DoubleSide }, `diffuseColor.a *= 1.0 + 0.30 * max(0.0, log2(max(fwidth(vMapUv.x) * 256.0, 1.0)));
vec2 _ax = vW.xz - vec2(${X.toFixed(1)}, ${Z.toFixed(1)}); float _in = length(_ax) / (${R.toFixed(1)} * pow(max(1.0 - (vW.y - ${(Y0 + SIDEWALK_Y).toFixed(1)}) / ${H.toFixed(1)}, 0.02), 0.86)); diffuseColor.rgb *= mix(0.30, 1.25, smoothstep(0.55, 1.05, _in));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.65, 0.72), 0.42 * smoothstep(0.50, 0.78, vnoise(vW.xz * 3.1 + vW.y * 1.7)) * smoothstep(0.75, 1.0, _in));`, { dry: true, emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.74, 0.44) * uNight * 1.5 * smoothstep(0.5, 1.0, _in);' }), list.length);
  list.forEach((m, i) => fir.setMatrixAt(i, m)); fir.computeBoundingSphere(); add(fir, true, 'NewYearFir');
  const core = []; core.push(tint(new THREE.ConeGeometry(R * 0.80, H - 0.4, 28, 6, true).translate(0, Y0 + H / 2 - 0.3, 0), 0x0c2012), tint(cyl(0.5, 0.45, Y0 + 1, 0, 0, 0, 12), 0x2c2016), tint(cyl(R * 0.80, R * 0.80, 0.05, 0, Y0 - 0.05, 0, 28), 0x0a160d));
  // a round stage with a low white fence
  core.push(tint(cyl(6.6, 6.5, 0.34, 0, 0, 0, 48), 0xd9dde2), tint(cyl(6.5, 6.5, 0.02, 0, 0.34, 0, 48), 0x9c1a22));
  for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283; core.push(tint(box(0.10, 0.86, 0.05, 7.6 * Math.cos(a), 0.43, 7.6 * Math.sin(a)), 0xf1f3f5), tint(box(0.06, 0.07, 1.22).rotateY(-a).translate(7.6 * Math.cos(a), 0.66, 7.6 * Math.sin(a)), 0xf1f3f5), tint(box(0.06, 0.07, 1.22).rotateY(-a).translate(7.6 * Math.cos(a), 0.30, 7.6 * Math.sin(a)), 0xf1f3f5)); }
  // presents
  const WRAP = [[0xb3141c, 0xf2d27a], [0x146b3a, 0xf4f4f4], [0xe8e8ea, 0xb3141c], [0xd9a52c, 0x7d1020], [0x1f4fa0, 0xf4f4f4]];
  for (let i = 0; i < 17; i++) { const a = i / 17 * 6.283 + rng.range(-0.1, 0.1), r = rng.range(5.2, 6.0), w = rng.range(0.7, 1.35), h = w * rng.range(0.6, 1.1), [p, q] = WRAP[i % 5], m = new THREE.Matrix4().makeRotationY(rng.range(0, 3)).setPosition(Math.cos(a) * r, 0.36, Math.sin(a) * r), k = (g, c) => core.push(tint(g, c).applyMatrix4(m));
    k(box(w, h, w, 0, h / 2, 0), p); k(box(w * 0.16, h + 0.02, w + 0.02, 0, h / 2, 0), q); k(box(w + 0.02, h + 0.02, w * 0.16, 0, h / 2, 0), q); for (const s of [-1, 1]) k(new THREE.TorusGeometry(w * 0.17, w * 0.045, 6, 12).scale(1, 0.75, 1).rotateY(0.6 * s).translate(s * w * 0.15, h + w * 0.12, 0), q); }
  for (const g of core) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  add(new THREE.Mesh(mergeGeometries(core.map((g) => (g.index ? g.toNonIndexed() : g))), worldMat(shared, 'ny-core', { vertexColors: true, roughness: 0.55 }, 'diffuseColor.rgb *= 0.92 + 0.12 * vnoise(vW.xz * 4.0);')), true, 'NewYearStage');

  // balls
  const nb = LITE ? 80 : 190, balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.16, envMapIntensity: 1.6 }), nb), BC = [0xd0141c, 0xe8b23a, 0xdfe4ea, 0xc01a5a, 0x1f63c8];
  for (let i = 0; i < nb; i++) { const y = (H - 1.2) * (1 - Math.sqrt(1 - (i + 0.5) / nb)) + 0.2, a = i * 2.39996, r = wide(y) * 1.0, s = 0.16 + 0.16 * ((i * 7) % 5) / 5 * (1 - 0.5 * y / H); balls.setMatrixAt(i, M4.compose(V.set(Math.cos(a) * r, Y0 + y - 0.1, Math.sin(a) * r), Q.identity(), S.set(s, s, s))); balls.setColorAt(i, col.setHex(BC[i % 5])); }
  balls.computeBoundingSphere(); add(balls, false, 'NewYearBalls');

  // the star
  { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.52 : 1.25; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.16, bevelSegments: 2 }).translate(0, 0, -0.08), m = new THREE.MeshStandardMaterial({ color: 0xffc24a, metalness: 0.6, roughness: 0.25, emissive: 0xff9a2a, emissiveIntensity: 0.4 }), o = add(new THREE.Mesh(g, m), true, 'NewYearStar'); o.position.y = Y0 + H + 0.7; o.onBeforeRender = () => { m.emissiveIntensity = 0.35 + shared.uNight.value * 2.6; }; }

  // the year: tubes in lacquer with a row of bulbs, facing the avenue
  const lamps = [], signs = [], L2 = (...p) => new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.35);
  const DIGIT = { 2: L2([0, 1.95], [0.18, 2.42], [0.72, 2.6], [1.25, 2.38], [1.4, 1.9], [1.18, 1.38], [0.62, 0.72], [0.06, 0.06], [0.1, 0.0], [0.75, 0.0], [1.45, 0.0]), 0: new THREE.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => new THREE.Vector3(0.72 + 0.72 * Math.cos(i / 14 * 6.283), 1.3 + 1.3 * Math.sin(i / 14 * 6.283), 0)), true), 7: L2([0, 2.6], [0.7, 2.6], [1.42, 2.6], [1.44, 2.52], [1.15, 1.8], [0.75, 0.9], [0.45, 0.0]), 6: L2([1.2, 2.55], [0.6, 2.2], [0.12, 1.3], [0.1, 0.5], [0.7, 0.0], [1.35, 0.35], [1.35, 1.05], [0.75, 1.4], [0.15, 0.9]) };
  [...YEAR].forEach((k, i) => { const c = DIGIT[k], ox = (i - (YEAR.length - 1) / 2) * 2.25 - 0.72, oz = 10.6, oy = 0.55; signs.push(new THREE.TubeGeometry(c, 60, 0.20, 10, k === '0').translate(ox, oy + 0.2, oz)); const n = 30; for (let j = 0; j < n; j++) { const p = c.getPointAt(j / n); lamps.push([p.x + ox, p.y + oy + 0.2, p.z + oz + 0.21, 0xffe2a8, j / n, 0]); } });
  signs.push(box(9.6, 0.5, 0.9, 0, 0.25, 10.6));
  add(new THREE.Mesh(mergeGeometries(signs.map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; })), new THREE.MeshStandardMaterial({ color: 0xb01018, roughness: 0.22, metalness: 0.1 })), true, 'NewYearYear');

  // lamps of the fir and the tent of strings
  const HUE = [0xffd9a0, 0xffd9a0, 0xff4030, 0x4a8cff, 0x40e070, 0xffb020];
  for (let s = 0; s < 6; s++) for (let i = 0, n = LITE ? 90 : 190; i < n; i++) { const t = i / n, y = (H - 0.5) * (1 - (1 - t) ** 1.45), a = s / 6 * 6.283 + t * 6.283 * 2.6, r = wide(y) + 0.34; lamps.push([Math.cos(a) * r, Y0 + y, Math.sin(a) * r, HUE[s], t, s < 2 ? 0 : s]); }
  const tent = [], poles = []; for (let s = 0; s < 14; s++) { const a = (s + 0.5) / 14 * 6.283, rr = 14.5; if (Math.abs(Math.cos(a) * rr) < 5.5 && Math.sin(a) > 0) continue; const x1 = Math.cos(a) * rr, z1 = Math.sin(a) * rr; poles.push(cyl(0.06, 0.045, 4.3, x1, 0, z1, 8)); physics.addCircle(X + x1, Z + z1, 0.1, 4);
    for (let i = 0, n = LITE ? 24 : 46; i <= n; i++) { const t = i / n, y = (Y0 + H - 0.2) * (1 - t) + 4.25 * t - 4.6 * t * (1 - t); tent.push([x1 * t, y, z1 * t, 0xffd08a, (i * 0.618) % 1, 0]); } }
  add(new THREE.Mesh(mergeGeometries(poles), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.5 })), true, 'NewYearPoles');
  G.add(bulbs(lamps, shared, 0.26, 'NewYearLamps'), bulbs(tent, shared, 0.17, 'NewYearStrings'));

  // light on the ground and people around
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; builder.lampSpots.push({ x: X + Math.cos(a) * 7.4, y: SIDEWALK_Y + 3.4, z: Z + Math.sin(a) * 7.4, color: [0xffc88a, 0xffb870, 0xffd0a0][i % 3], intensity: 9, reach: 30, dark: true, winter: true }); }
  builder.lampSpots.push({ x: X, y: SIDEWALK_Y + 2.2, z: Z + 12.4, color: 0xffd9a0, intensity: 6, reach: 14, dark: true, winter: true });
  physics.addCircle(X, Z, 7.6, 12); physics.addBox(X, Z + 10.6, 9.6, 0.9, 0, 3.2); const solids = [...physics.circles.slice(from), physics.boxes.at(-1)].map((o) => [o, o.top]);
  (builder.seasonal ??= []).push((season) => { const on = season === 'winter'; G.visible = on; for (const [o, top] of solids) o.top = on ? top : -50; });
  builder.stats.newYear = { brushes: list.length, lamps: lamps.length + tent.length };
}
