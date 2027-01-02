// The Old Square (Turdakun Usubaliev Square) behind the History Museum and the government house of the fifties over it: ten columns, an
// attic with the emblem, windows in pairs of floors between pilasters. Lenin, who left Ala-Too in 2003, stands at the south end. After photos
// on Wikimedia Commons. In the dark drones draw a tunduk and the sun of the flag over the square. Was: a flat-roofed box and an empty lawn.
import * as THREE from 'three';
import { Place, ringOf, footShade, footGlow, rnd, sparks, GY, WHITE, TAU, Doves, shade } from './placeKit.js';
import { figure } from './victory.js';
import { Plot } from './plot.js';

const X = 31.1, Z = -401, YAW = -0.024, AX = 30, C = Math.cos(YAW), S = Math.sin(YAW);
const w = (x, z) => [X + x * C + z * S, Z - x * S + z * C];
const SQUARE = [[-37.5, -315.5], [93, -313.5], [85.2, -207], [-44, -215]], YARD = [[-33.5, -349], [95.5, -346.5], [102, -451.5], [-26, -455]];
const west = (z) => -37.5 + 6.5 * (-315.5 - z) / 100.5, east = (z) => 93 - 7.8 * (z + 313.5) / 106.5;

export const oldSquare = {
  key: 'square', x: X, z: -330, drop: [410365], clear: [SQUARE, YARD],
  data(d) {
    const tree = (x, z, h) => d.trees.push([x, z, h, 0]);
    for (let i = 0; i < 11; i++) { const z = -309 + i * 9.4; tree(west(z) + 5 + rnd(i) * 1.5, z, 11 + 4 * rnd(i, 2)); tree(east(z) - 5 - rnd(i, 3) * 1.5, z, 11 + 4 * rnd(i, 4)); if (i % 2) { tree(west(z) + 14, z + 3, 10 + 4 * rnd(i, 5)); tree(east(z) - 14, z + 3, 10 + 4 * rnd(i, 6)); } }
    for (const x of [-22, -12, 74, 84]) tree(x, -353, 9 + 3 * rnd(x)); for (let i = 0; i < 9; i++) { tree(-29 + i * 0.7, -364 - i * 9.5, 10 + 4 * rnd(i, 7)); tree(94 + i * 0.7, -364 - i * 9.5, 10 + 4 * rnd(i, 8)); }
    for (const s of [-1, 1]) { for (let z = -306; z < -218; z += 17.4) d.lamps.push([AX + s * 21.5, z, 0, 2]); for (let z = -298; z < -222; z += 17.4) d.benches.push([AX + s * 20.3, z, s < 0 ? Math.PI / 2 : -Math.PI / 2]); for (const x of [24, 38]) d.lamps.push([AX + s * x, -351.5, 0, 2]); }
    const quiet = (l) => Object.assign(l, { quiet: true });
    d.ped_paths.push(quiet([[AX - 17, -313], [AX - 17, -290], [AX - 17, -260], [AX - 14, -236], [AX - 12, -214]]), quiet([[AX + 17, -313], [AX + 17, -290], [AX + 17, -260], [AX + 14, -236], [AX + 12, -211]]), quiet([[-34, -311], [0, -310.5], [AX, -310], [60, -309.5], [90, -309]]), quiet([[-36, -254], [-6, -254], [AX - 17, -254]]), quiet([[AX + 17, -252], [60, -252], [87, -252]]), quiet([[-30, -351.4], [10, -350.6], [50, -349.8], [92, -348.6]]));
    for (const [x, z, a] of [[AX - 4, -231.5, 0.2], [AX + 3, -232.5, -0.3], [AX - 9, -291, 2.6], [AX + 11, -290, -2.4], [AX + 12, -289.2, -2.2]]) d.posts.push({ x, z, yaw: Math.PI + a, kind: 'stand' });
  },

  async build(b, holder) {
    const p = new Place(b, 'old_square', X, Z, YAW), COAT = 0xd9c7a6, LIGHT = 0xf7efdd, INNER = 0xc4b08e, ring = [[-52, 33], [-14, 33], [-14, 41.4], [14, 41.4], [14, 33], [52, 33], [52, -41], [-52, -41]], wall = [[-52, 33], [-14, 33], [-14, 35.6], [14, 35.6], [14, 33], [52, 33], [52, -41], [-52, -41]];
    p.phys.addBuildingPoly(wall.map(([x, z]) => w(x, z)), 0, 20);
    // --- walls: a rusticated ground floor, three floors between pilasters
    const trim = { w: 0.17, d: 0.08, hex: LIGHT, mat: 'plaster' }, sill = { hex: LIGHT, mat: 'plaster' }, rows = (g = true) => [{ y: 1.9, h: 2.3, w: 1.45, sill, trim: g ? trim : null }, { y: 6.5, h: 2.7, w: 1.45, trim: g ? { ...trim, w: 0.22 } : null, sill }, { y: 10.6, h: 2.3, w: 1.45, trim: g ? trim : null, sill }, { y: 14.2, h: 1.9, w: 1.45, trim: g ? trim : null, sill }];
    const run = (a, c, bays, m, fine) => p.facade(a, c, { y0: 1.2, y1: 17.7, mat: 'stone', hex: COAT, bays, m, rows: rows(fine), depth: 0.3 });
    run([-52, 33], [-14, 33], 9, 1.0, true); run([14, 33], [52, 33], 9, 1.0, true); run([52, 33], [52, -41], 17, 1.2, false); run([52, -41], [-52, -41], 24, 1.2, false); run([-52, -41], [-52, 33], 17, 1.2, false);
    for (const s of [-1, 1]) for (let i = 0; i <= 9; i++) { const x = s * (14.9 + i * 4.015), end = i === 9 || i === 0; p.s('stone').box(end ? 1.5 : 0.82, 11.4, 0.5, x, 11.6, 33.2, LIGHT); p.n('plaster').box(end ? 1.7 : 0.98, 0.5, 0.62, x, 17.2, 33.2, LIGHT); p.n('plaster').box(end ? 1.7 : 0.98, 0.42, 0.62, x, 6.0, 33.2, LIGHT); }
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) p.n('plaster').box(37.4, 0.035, 0.02, s * 33.2, 1.55 + i * 0.58, 33.005, 0x8d8474);   // joints of the rustication
    const base = [[-52, 33], [-14, 33], [-14, 35.6], [14, 35.6], [14, 33], [52, 33], [52, -41], [-52, -41]];
    p.mould(base, 0, [[0.28, 0], [0.28, 1.08], [0.18, 1.2], [0, 1.22]], 'granite', 0xb09f90); p.mould(wall, 5.35, [[0, 0], [0.22, 0.05], [0.26, 0.3], [0, 0.42]], 'stone', LIGHT);
    p.cornice(ring, 17.7, 1.15, 1.5, 'stone', LIGHT); for (let i = 0; i < 74; i++) { const s = i % 2 ? 1 : -1, x = 14.7 + (i >> 1) * 1.01; p.n('plaster').box(0.36, 0.26, 0.5, s * x, 18.42, 33.5, LIGHT); }   // brackets under the cornice
    p.mould(ring, 19.2, [[-0.3, 0], [-0.3, 1.25], [-0.16, 1.28], [-0.16, 1.5], [-0.7, 1.5], [-0.7, 0.4]], 'stone', COAT, 'plaster');
    await p.rest();
    // --- the portico: ten columns before a wall of doors, a ceiling with lanterns
    const F = 1.5, H = 16.2; p.s('step').flat([[-14, 35.6], [14, 35.6], [14, 41.4], [-14, 41.4]], F); p.s('granite').quad([-14, 0, 41.4], [14, 0, 41.4], [14, F, 41.4], [-14, F, 41.4], 0xb09f90);
    for (let i = 0; i < 10; i++) p.column(-12.5 + i * 25 / 9, 40.2, F, H - F, 0.66, { hex: LIGHT, cap: 'leaf', flutes: 20 });
    for (const s of [-1, 1]) { p.facade(s < 0 ? [-14, 35.6] : [14, 41.4], s < 0 ? [-14, 41.4] : [14, 35.6], { y0: 0, y1: H + 1.5, hex: LIGHT, rows: [{ y: F, h: 11.5, w: 2.4, arch: 1, glass: 'none' }], m: 0.6 }); p.solid(s * 14, 36.4, 0.9, 1.7, H); p.solid(s * 14, 40.7, 0.9, 1.4, H); }
    p.facade([-14, 35.6], [14, 35.6], { y0: F, y1: H, hex: INNER, bays: 9, m: 1.4, rows: [{ y: F + 0.02, h: 4.1, w: 1.9, arch: 1, only: (i) => i % 2 === 0, trim: { w: 0.28, d: 0.12, hex: LIGHT, mat: 'plaster' }, sill: null }, { y: 7.6, h: 2.8, w: 1.5, trim, sill }, { y: 12, h: 2.2, w: 1.5, trim, sill }], depth: 0.35 });
    p.s('stone').box(28, 1.5, 6.4, 0, H + 0.75, 38.2, LIGHT); for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) p.n('plaster').box(2.2, 0.12, 2.0, -11.1 + i * 2.78, H - 0.02, 37 + j * 2.4, 0xd8cdb8);
    for (let i = 0; i < 5; i++) { const x = -11.1 + i * 5.55; p.n('metal').cyl(0.02, 0.02, 4.2, x, H - 4.2, 38, 0x6a5128, 5); p.n('lamp').ball(0.34, x, H - 4.4, 38, 0xffe0ae, 12, 1.25); p.n('gold').add(new THREE.TorusGeometry(0.36, 0.035, 6, 20).rotateX(Math.PI / 2).translate(x, H - 4.4, 38)); }
    for (let i = 0; i < 5; i++) { const x = -11.2 + i * 5.6; for (const e of [-0.12, 0.12]) p.n('gold').box(0.04, 1.1, 0.07, x + e, F + 1.25, 35.38); }
    p.steps(0, 41.4, 25.4, F, { n: 10, run: 0.36, ring: [[-14, 35.6], [14, 35.6], [14, 41.4], [-14, 41.4]], hex: 0xf4ece2, rail: [-4.4, 4.4] });
    for (const s of [-1, 1]) { p.s('granite').box(1.7, 1.9, 4.4, s * 13.6, 0.95, 43.4, 0xb09f90); p.solid(s * 13.6, 43.4, 1.7, 4.4, 2); p.lathe('stoneA', s * 13.6, 1.9, 44.6, [[0.30, 0], [0.34, 0.1], [0.16, 0.22], [0.18, 0.36], [0.62, 0.72], [0.74, 0.98], [0.66, 0.98], [0.02, 0.8]], { n: 24, hex: LIGHT, near: true }); }
    // --- the attic over it: letters, the emblem, the flag
    const att = [[-15, 41.6], [15, 41.6], [15, 30], [-15, 30]]; p.mould(att, 19.2, [[-0.4, 0], [-0.4, 3.5]], 'stone', COAT); p.cornice(att.map(([x, z]) => [x * 0.985, z - Math.sign(z - 35) * 0.3]), 22.5, 0.5, 0.7, 'stone', LIGHT, true);
    for (const x of [-13.4, -5.2, 5.2, 13.4]) p.s('stone').box(1.0, 3.2, 0.3, x, 20.9, 41.3, LIGHT);
    p.word('КЫРГЫЗ РЕСПУБЛИКАСЫ', 0, H + 0.76, 41.42, 0.92, { color: '#d8a93c', deep: 0.09 });
    p.picture(512, 512, emblem, 0, 21.0, 41.36, 3.5, 3.5); p.s('gold').add(new THREE.TorusGeometry(1.78, 0.09, 8, 48).translate(0, 21.0, 41.36));
    p.in(p.at(0, 23, 36), () => p.mast(0, 0, 9.5, { state: true, w: 4.6, H: 2.75, r: 0.09, yaw: 0.35 }));
    for (const [x, k] of [[-10, 16], [0, 20], [10, 16]]) p.light(x, 4.6, 39.5, 0xffd6a0, k);
    // --- Lenin at the south end of the square, his arm out to the mountains
    const [lx, lz] = [AX, -222], o = new Place(b, 'lenin', lx, lz, Math.PI + 0.04), G = o.s('granite'), RED = 0xb4745f; for (const [a, h, y] of [[7.6, 0.3, 0.15], [6.4, 0.3, 0.45], [5.2, 0.3, 0.75]]) G.box(a, h, a, 0, y, 0, 0xc0b2a6); G.box(2.9, 4.2, 2.9, 0, 3.0, 0, RED); G.box(3.3, 0.35, 3.3, 0, 5.25, 0, RED); G.box(3.3, 0.5, 3.3, 0, 1.15, 0, RED); o.solid(0, 0, 5.2, 5.2, 9); o.post(0, 0, 3.6, 0.3);
    figure(o.s('bronze'), 6.4, o.at(0, 5.42, 0), { coat: true, bald: true, turn: 0, arms: [[[[.110, .79, 0], [.160, .80, .03], [.215, .83, .075], [.262, .865, .125]], .036, .021], [[[-.105, .79, 0], [-.142, .70, -.01], [-.148, .61, .03], [-.118, .575, .075]], .036, .022]] }); { const B = o.s('bronze'), H = 6.4, Y = 5.42; for (const s of [-1, 1]) { B.box(0.05 * H, 0.17 * H, 0.012 * H, 0, 0, 0, WHITE, o.at(s * 0.036 * H, Y + 0.735 * H, 0.066 * H).multiply(new THREE.Matrix4().makeRotationZ(s * 0.32))); B.box(0.075 * H, 0.30 * H, 0.09 * H, s * 0.045 * H, Y + 0.15 * H, 0.012 * H); } B.box(0.012 * H, 0.42 * H, 0.012 * H, 0, Y + 0.43 * H, 0.068 * H, 0xbdbdbd); B.add(new THREE.ConeGeometry(0.022 * H, 0.05 * H, 8).rotateX(Math.PI + 0.3).translate(0, Y + 0.878 * H, 0.052 * H)); B.add(new THREE.CylinderGeometry(0.04 * H, 0.045 * H, 0.02 * H, 14).scale(1, 1, 1.2).translate(-0.118 * H, Y + 0.565 * H, 0.09 * H)); }
    o.word('В. И. ЛЕНИН', 0, 3.4, 1.46, 0.42, { color: '#d9b56a', deep: 0.04 }); o.finish(holder);

    // --- the ground: a paved field with a long pool, lawns with firs, beds in the red and yellow of the flag
    const q = new Plot(b, 'oldsquare', SQUARE, { y: GY }), quad = (za, zb, f0, f1) => [[f0(za), za], [f1(za), za], [f1(zb), zb], [f0(zb), zb]], k = (v) => () => v, red = [0xb3140f, 0xc7240f, 0xd8301a], gold = [0xf0c215, 0xe6b010, 0xe8740f], wh = [0xf2efe6, 0xe8d8e4, 0xd9a0c4];
    for (const [za, zb] of [[-306, -258], [-248, -219]]) { q.lawn(quad(za, zb, (z) => west(z) + 3, k(AX - 23.5))); q.lawn(quad(za, zb, k(AX + 23.5), (z) => east(z) - 3)); for (const s of [-1, 1]) { const m = (za + zb) / 2; q.ornament(AX + s * 38, m, za < -300 ? 8.5 : 6.5, s > 0 ? 0 : 1); q.bed(quad(za + 2, zb - 2, k(AX + s * 26 - 1), k(AX + s * 26 + 1)), za < -300 ? red : gold); for (let i = 0; i < (za < -300 ? 5 : 3); i++) q.fir(AX + s * 29.8, za + 5 + i * 9.6, 9 + 2.4 * rnd(i, s + za)); } }
    q.pool([[AX - 9, -286], [AX + 9, -286], [AX + 9, -262], [AX - 9, -262]], 3, 7, 4.6); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) q.planter(AX + s * 12.6, -288 + i * 9, 0.75, i % 2 ? red : wh); q.bed(quad(-232.5, -229.8, k(AX - 6), k(AX + 6)), red); q.bed(quad(-229.4, -228.4, k(AX - 6), k(AX + 6)), gold);
    q.finish(p.root, { pave: [0x8e8a85, 0xaaa59e, 0x6f6b67], w: 0.9, h: 0.6, axis: { x: AX, w: 14.5, z0: -314, z1: -232 }, rose: [1.0, 0.90, 0.84], more: footShade([[lx, lz, 3.8, 3.8, 0.04]]), glow: footGlow([[AX, -274, 9, 12]], 0.20, 7) });
    const y = new Plot(b, 'govhouse', YARD, { y: GY }), side = (s) => [[s < 0 ? -30.5 : 87, -447], [s < 0 ? -23.5 : 98, -447], [s < 0 ? -23.5 : 92.5, -362], [s < 0 ? -30.5 : 86, -362]]; y.lawn(side(-1)); y.lawn(side(1)); y.lawn([[-22, -365.5], [9, -365], [9, -357.4], [-22, -358]]); y.lawn([[53, -364], [84, -363.4], [84, -355.6], [53, -356.4]]);
    y.bed([[-20, -360.6], [7, -360.2], [7, -358.6], [-20, -359]], red); y.bed([[55, -359], [82, -358.4], [82, -356.8], [55, -357.4]], red); for (const [a, c] of [[-18, 9], [57, 80]]) for (let i = 0; i < 4; i++) y.fir(a + (c - a) * i / 3.4, a < 0 ? -363 : -361.6, 8 + 2 * rnd(i, a));
    y.finish(p.root, { pave: [0x86827d, 0xa29d96, 0x6c6864], w: 0.9, h: 0.6, more: footShade([[X, -404.7, 52.3, 37.2, YAW], [X + 1, -365, 14.4, 6, YAW]]), glow: footGlow([[X, -404.7, 52, 37, YAW]], 0.26, 4) });
    // twelve flags along the street
    const fl = new Place(b, 'square_flags', AX, -308.5, 0.012); for (let i = 0; i < 12; i++) fl.mast((i < 6 ? -48 + i * 5.2 : 22 + (i - 6) * 5.2), 0, 7.6, { state: true, yaw: 0.25 }); fl.finish(holder);

    // --- the drones: a globe, the sun of the flag, a tunduk, the line of the mountains, one after another
    const N = 520, show = new Place(b, 'drones', AX, -268), d = sparks(b.shared, 'drones', N, `float i = aA.w; float T = mod(uTime, 72.0) / 18.0, s = floor(T), q = smoothstep(0.0, 0.30, fract(T)); vec3 A = shape(s - 1.0), B = shape(s); p = mix(A, B, q) + (aB.xyz - 0.5) * (0.5 + 5.0 * q * (1.0 - q)); float tw = 0.75 + 0.25 * sin(uTime * 3.0 + aA.x * 40.0);
c = mix(hue(s - 1.0), hue(s), q); float a0 = 0.13 * sin(uTime * 0.21); p.xz = mat2(cos(a0), sin(a0), -sin(a0), cos(a0)) * p.xz; p.y += 62.0; k = smoothstep(0.45, 0.8, uNight) * tw * 1.7;`, { size: 0.62, box: 130 });
    d.material.vertexShader = d.material.vertexShader.replace('void main()', `float H(float n) { return fract(sin(n * 91.7) * 4375.5); }
vec3 shape(float s) { s = mod(s, 4.0); float n = floor(aA.w * 519.0 + 0.5), u = H(n + 1.0), v = H(n + 77.0), a = u * 6.28318; if (s < 0.5) { float y = v * 2.0 - 1.0, r = sqrt(1.0 - y * y); return vec3(cos(a) * r, y, sin(a) * r) * 19.0; }
if (s < 1.5) { float r = v < 0.45 ? 11.0 : 13.0 + 11.0 * fract(v * 7.0); if (r > 12.0) a = floor(u * 40.0) / 40.0 * 6.28318; return vec3(cos(a) * r, sin(a) * r, 0.0); }
if (s < 2.5) { if (v < 0.42) return vec3(cos(a) * 21.0, sin(a) * 21.0, 0.0); float t = u * 2.0 - 1.0, e = (floor(v * 30.0) - 21.0 + 0.0) * 0.0 + (mod(floor(v * 60.0), 3.0) - 1.0) * 4.6, w = sqrt(max(0.0, 1.0 - e * e / 441.0)) * 21.0; vec2 l = vec2(t * w, e + 3.0 * (1.0 - t * t) * 1.2); if (fract(v * 31.0) < 0.5) l = l.yx; return vec3((l.x - l.y) * 0.7071, (l.x + l.y) * 0.7071, 0.0); }
float x = u * 2.0 - 1.0; float m = 10.0 - 26.0 * abs(fract(x * 1.5 + 0.25) - 0.5) + 5.0 * sin(x * 9.0); return vec3(x * 34.0, v < 0.55 ? m : m - 24.0 * v * v, 0.0); }
vec3 hue(float s) { s = mod(s, 4.0); return s < 0.5 ? vec3(0.35, 0.65, 1.0) : s < 1.5 ? vec3(1.0, 0.66, 0.10) : s < 2.5 ? vec3(1.0, 0.16, 0.08) : vec3(0.75, 0.90, 1.0); }
void main()`); d.geometry.attributes.aA.array.forEach((_, i, a) => { if (i % 4 === 3) a[i] = (i >> 2) / (N - 1); }); d.applyMatrix4(show.M); holder.add(d);
    const doves = new Doves(p.root, b.shared, AX, -249, 6.5, 30); p.tick((dt, c) => doves.update(dt, c.P, (x, z) => c.physics.groundHeight(x, z), c.audio), 260);
    return p.finish(holder);
  },
};

// sun over the mountains, the lake and a bird with open wings in a blue disc, wheat round it
function emblem(g) {
  g.fillStyle = '#d8a93c'; g.beginPath(); g.arc(256, 256, 254, 0, 7); g.fill(); g.fillStyle = '#2f7fc4'; g.beginPath(); g.arc(256, 256, 226, 0, 7); g.fill(); g.save(); g.beginPath(); g.arc(256, 256, 226, 0, 7); g.clip();
  g.fillStyle = '#ffd24a'; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; g.beginPath(); g.moveTo(256 + Math.cos(a - .04) * 80, 210 + Math.sin(a - .04) * 80); g.lineTo(256 + Math.cos(a) * 180, 210 + Math.sin(a) * 180); g.lineTo(256 + Math.cos(a + .04) * 80, 210 + Math.sin(a + .04) * 80); g.fill(); } g.beginPath(); g.arc(256, 210, 78, 0, 7); g.fill();
  const m = (c, o) => { g.fillStyle = c; g.beginPath(); o.forEach((q) => g.lineTo(...q)); g.fill(); }; m('#f4f8fb', [[20, 330], [110, 200], [170, 270], [256, 160], [342, 270], [402, 200], [492, 330]]); m('#1d5f9a', [[20, 330], [110, 262], [170, 300], [256, 236], [342, 300], [402, 262], [492, 330], [492, 500], [20, 500]]);
  g.fillStyle = '#f7f4ea'; g.beginPath(); g.moveTo(256, 300); g.quadraticCurveTo(170, 270, 70, 330); g.quadraticCurveTo(160, 340, 214, 376); g.lineTo(256, 430); g.lineTo(298, 376); g.quadraticCurveTo(352, 340, 442, 330); g.quadraticCurveTo(342, 270, 256, 300); g.fill(); g.restore();
}
