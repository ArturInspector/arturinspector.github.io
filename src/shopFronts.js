import * as THREE from 'three';
import { SIDEWALK_Y, hash2 } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { MIRROR_PARS, mirrorGlass } from './weather.js';

// Ground floors with shops, for the whole city. Nothing is placed by hand: the house generators say where a shop wall is
// (frontWall), the sign boards of the map say what trades there, and every shop is put together from its trade, its wall and
// a seed. Six kinds after street photos of 2025:
//   0 porch      door a few steps up in an old five-storey house, railings, a bent plastic canopy, a poster by the door
//   1 portal     composite panels round a big glass front, shutter boxes, letters on the panel
//   2 film       the whole front under printed film, a white plastic door
//   3 bars       plaster, rubble stone below, white windows behind sunburst bars, an awning, an air conditioner
//   4 tin        siding and a brown tin roof, roller shutters, some of them down
//   5 display    tiles, tall windows with curtains and portraits, lamps over the board
// Everything is one instanced unit box (20 floats a part), cells of 90 m, one draw call a cell. Pictures: tools/brands/fronts.mjs.
const URL_ROOT = '/web-assets/uptown/', CELL = 90, SEEN = 250, FINE = 85, N = 20;
const PAINT = 0, COMP = 1, RUBBLE = 2, TILE = 3, RIB = 4, SHUT = 5, GLASS = 6, ART = 7, METAL = 8, POLY = 9, STEP = 10, LAP = 11, ROOF = 12, LAMP = 14, CRATE = 15, BARS = 16, SUN = 17, STRIPE = 18;

const WALLS = [];
// x, z: the end of the wall on the viewer's left at pavement level; nx, nz: outwards; L length; H top of the shop floor;
// P height of its floor over the pavement; kind 'old' | 'new' | 'ext'; id: seed; fill: shops along all of it, not only under boards;
// plain: boards alone
export function frontWall(w) { WALLS.push(w); }

const inside = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
// a stair door of the centre that builder.js leaves out: it would stand in a shop, or it has no house behind it
export const hidesDoor = (data, d) => {
  const sx = Math.sin(d.yaw), sz = Math.cos(d.yaw), x = d.x + sx * 1.6, z = d.z + sz * 1.6, back = (h) => h.outer && Math.abs(h.outer[0][0] - x) < 200 && Math.abs(h.outer[0][1] - z) < 200 && inside(h.outer, x + sx * 0.4, z + sz * 0.4);
  return (data.shop_signs || []).some((s) => Math.hypot(s[0] - x, s[1] - z) < Math.min(9, s[3]) / 2 + 1.5) || !(data.buildings.some(back) || (data.ctx_buildings || []).some(back));
};
// houses that became building sites (skyline.js) take their boards with them
export function dropSigns(d, gone) {
  if (gone.length) for (const t of Object.values(d.tiles)) if (t.signs) t.signs = t.signs.filter((s) => !gone.some((b) => inside(b.outer, s[0] - s[2] * 1.2, s[1] - s[3] * 1.2)));
}
// a shop in the private quarters opens to the street: the fence in front of its board gets a gap. Before anything is built.
// gaps: the same for shops without a board on the map (scripts/shop_aprons.py)
export function openFences(d, gaps = []) {
  const C = 12, g = new Map(), key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C); let F = d.fences;
  for (const s of [...Object.values(d.tiles).flatMap((t) => t.signs || []), ...gaps]) { const c = key(s[0], s[1]); (g.get(c) ?? g.set(c, []).get(c)).push(s); }
  const cut = (f) => {
    const dx = f[2] - f[0], dz = f[3] - f[1], L = Math.hypot(dx, dz), n = Math.ceil(L / C), seen = new Set(); if (L < 0.5) return [f];
    for (let k = 0; k <= n; k++) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const s of g.get(key(f[0] + (dx * k) / n + i * C, f[1] + (dz * k) / n + j * C)) || []) {
      if (seen.has(s)) continue; seen.add(s); const e = (s[2] * dz - s[3] * dx) / L; if (Math.abs(e) < 0.5) continue;
      const px = f[0] - s[0], pz = f[1] - s[1], t = (px * dz - pz * dx) / L / e, v = (px * s[3] - pz * s[2]) / e, h = s[4] / 2 + 1; if (t < 0.4 || t > 9 || v < 0.05 - h || v > L + h - 0.05) continue;
      const at = (q) => [f[0] + (dx * q) / L, f[1] + (dz * q) / L], out = []; if (v - h > 2.5) out.push([f[0], f[1], ...at(v - h), ...f.slice(4)]); if (v + h < L - 2.5) out.push([...at(v + h), f[2], f[3], ...f.slice(4)]); return out.flatMap(cut);
    }
    return [f];
  };
  const was = F.length; F = F.flatMap(cut); d.fences = F; return F.length - was;
}
const lin = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const hex = (s) => lin([1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255));
const pick = (q, a) => a[Math.min(a.length - 1, Math.floor(q * a.length))];
const LS = (a) => a.map(lin);
const PLASTER = LS([[0.80, 0.74, 0.62], [0.84, 0.82, 0.76], [0.72, 0.64, 0.54], [0.78, 0.70, 0.52], [0.66, 0.70, 0.66], [0.80, 0.66, 0.56]]);
const PANELS = LS([[0.20, 0.21, 0.23], [0.30, 0.20, 0.15], [0.36, 0.11, 0.13], [0.72, 0.68, 0.60], [0.16, 0.24, 0.36], [0.55, 0.56, 0.57], [0.82, 0.81, 0.78]]);
const STONE = LS([[0.60, 0.58, 0.54], [0.42, 0.34, 0.30], [0.70, 0.66, 0.60], [0.34, 0.34, 0.35], [0.56, 0.44, 0.38]]);
const SIDING = LS([[0.84, 0.81, 0.72], [0.80, 0.80, 0.80], [0.60, 0.66, 0.70], [0.74, 0.62, 0.44], [0.52, 0.60, 0.50]]);
const TIN = LS([[0.34, 0.17, 0.11], [0.42, 0.13, 0.11], [0.20, 0.30, 0.24], [0.25, 0.24, 0.24], [0.16, 0.24, 0.40]]);
const ROLL = LS([[0.70, 0.66, 0.56], [0.40, 0.26, 0.18], [0.66, 0.66, 0.66], [0.30, 0.31, 0.33]]);
const RAIL = LS([[0.10, 0.36, 0.38], [0.06, 0.06, 0.07], [0.10, 0.10, 0.11], [0.62, 0.63, 0.65], [0.30, 0.18, 0.12]]);
const CANOPY = LS([[0.36, 0.22, 0.14], [0.14, 0.34, 0.52], [0.16, 0.42, 0.30], [0.48, 0.14, 0.14], [0.62, 0.60, 0.56]]);
const AWN = LS([[0.60, 0.10, 0.10], [0.10, 0.36, 0.22], [0.12, 0.24, 0.50], [0.76, 0.46, 0.10], [0.36, 0.12, 0.20]]);
const BLACK = lin([0.10, 0.10, 0.11]), WHITE = lin([0.90, 0.90, 0.88]), DARK = lin([0.12, 0.125, 0.135]), CONC = lin([0.56, 0.55, 0.52]), BROWN = lin([0.26, 0.16, 0.11]), AC = lin([0.84, 0.84, 0.81]);

// trade (cell of the old sign sheet) -> kinds, room, films
const TRADE = [
  [[2, 4, 0, 2, 3], 0, [0, 1]], [[1, 3, 0, 1], 1, [2, 3]], [[1, 3, 0], 9, [25, 25]], [[0, 5, 1, 0], 2, [4, 5, 6]], [[1, 4], 9, [21, 20]], [[4, 2, 3], 4, [19, 19]], [[0, 3, 5], 3, [16, 16]], [[5, 4, 2], 5, [9, 10]],
  [[1, 2, 4], 6, [11, 12]], [[1, 5], 9, [26, 26]], [[1, 5, 1], 3, [15, 15]], [[0, 5, 1, 0], 2, [4, 5]], [[2, 3, 4], 4, [18, 18]], [[4, 3], 4, [17, 17]], [[1, 4], 9, [20, 20]], [[0, 3], 9, [29, 29]],
  [[4, 3], 10, [23, 23]], [[4, 1, 4], 10, [22, 22]], [[5, 2, 5], 11, [27, 27]], [[5, 1, 5], 7, [13, 14]], [[0, 3, 4], 3, [16, 16]], [[2, 3, 5], 4, [19, 16]], [[4, 2, 4], 0, [28, 28]], [[3, 2, 0], 11, [29, 24]],
  [[0, 3, 5], 7, [14, 29]], [[1, 0, 1], 8, [7, 8]], [[2, 4, 0, 2], 0, [0, 1]], [[3, 0, 1], 9, [29, 29]], [[2, 3, 4], 11, [29, 1]], [[0, 1, 0], 9, [24, 24]], [[1, 5, 1], 6, [12, 13]], [[4, 3, 4], 3, [16, 16]],
];
// what stands behind the glass under a sign of a known brand
const ROOM = { neman: 1, farmamir: 1, bonetsky: 1, invitro: 1, kulikov: 4, begemot: 4, shoro: 4, empire: 3, dodo: 3, kfc: 3, navat: 3, buhara: 3, sierra: 3, globus: 0, narod: 0, spar: 0, dostor: 0, ostore: 6, mega: 6, beeline: 6, samsung: 6, like: 7 };
const roomOf = (k) => ROOM[k] ?? 9;
// the same for the names of the centre (sign sheet of builder.js)
const roomBy = (s) => (/аптек|дарыкан|фарм|поликлин/i.test(s) ? 1 : /цвет|гүл/i.test(s) ? 5 : /чач|салон|beauty|сулуу|rocher|барбер|barber/i.test(s) ? 2 : /кафе|ашкан|ресторан|кофе|coffee|окан|ramen|рамён|бургер|пицц|столов|чайхан|bar\b|pub|тамак|доner|донер|шаурм/i.test(s) ? 3 : /азык|продукт|маркет|market|дүкөн/i.test(s) ? 0 : /телефон|смарт|электрон|техник|android|комп/i.test(s) ? 6 : /кийим|одежд|алтын|күмүш|зергер|ювелир|мебел|lion|бутик|белек|сувенир|обув/i.test(s) ? 7 : /оюнчук|балдар|детск/i.test(s) ? 11 : /фитнес|gym|спорт/i.test(s) ? 8 : /нан|торт|кондитер|пекар|самса|\bэт\b|мяс|кулинар/i.test(s) ? 4 : /суусун|дүң|опт|ичимдик/i.test(s) ? 0 : /авто|май |курулуш/i.test(s) ? 10 : 9);

// one shop: u = { x, z, nx, nz, w, H, P, kind, cat, seed, brand, free, board }; put(...) gets boxes in the frame of its wall
function shop(u, art, big, small, block) {
  const { w, H, seed } = u, R = (k) => hash2(seed * 91.7 + k * 1.37, seed * 37.3 - k * 2.11), tr = TRADE[u.cat], low = u.kind === 'ext', brand = u.brand;
  const bx = (to, x0, x1, y0, y1, z0, z1, k, c, p = 0, uv = null, rx = 0, rz = 0) => { if (x1 - x0 > 0.002 && y1 - y0 > 0.002) to.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, k, p, c, uv, rx, rz]); };
  const B = (...a) => bx(big, ...a), S = (...a) => bx(small, ...a);
  const sign = brand ? null : u.cat * 3 + Math.floor(R(1) * 3), [bg, fg, how] = sign === null ? ['#2a2c30', '#ffffff', 1] : art.signs[sign], bgc = hex(bg);
  let type = pick(R(2), tr[0]);
  if (brand) type = 1; else if (low) type = R(2) < 0.45 ? 4 : R(2) < 0.75 ? 2 : 1; else if (u.kind === 'new' && type === 0) type = R(3) < 0.5 ? 1 : 5; else if (u.kind === 'old' && R(4) < 0.3 && u.free) type = 0;
  if (type === 0 && (w < 3.5 || !u.free)) type = u.kind === 'old' ? 3 : 1;
  const room = u.room ?? (brand ? roomOf(brand) : tr[1]), Yt = low ? 2.32 : brand ? Math.min(3.05, H - 0.1) : Math.min(2.95, H - 0.95), film = tr[2][u.cat === 25 ? +(sign % 3 === 1) : Math.floor(R(5) * tr[2].length)];
  const filmUV = (n, a = 0, b = 0, c = 1, d = 1) => { const x = (n % 8) / 8, y = 0.375 + Math.floor(n / 8) / 8, i = 0.0007; return [x + (a + (c - a) * 0) / 8 + i, y + d / 8 - i, x + c / 8 - i, y + b / 8 + i]; };
  const k = (w > 6 ? 6 / w : 1) * (R(6) < 0.5 ? -1 : 1), rx0 = 3 - (w / 2) * k + (w < 5.6 ? (R(7) - 0.5) * (6 - w) * 0.8 : 0), day = Math.floor(R(8) * 1000);
  // a pane or a door: k = kind of curtain, fl = height of the shop floor under it
  const pane = (x0, x1, y0, y1, z, fr, nx, fl, door = 0, cur = 0) => B(x0, x1, y0, y1, z - 0.02, z, GLASS, fr, nx + 10 * door + 20 * cur, [room, rx0 + x0 * k, k, y0 - fl + day * 10]);
  // the wall with openings [x0, x1, y0, y1]
  const wall = (ops, z, kd, c, y0 = 0, y1 = H) => {
    let x = 0; for (const o of [...ops].sort((a, b) => a[0] - b[0])) { B(x, o[0], y0, y1, -0.2, z, kd, c); B(o[0], o[1], y0, o[2], -0.2, z, kd, c); B(o[0], o[1], o[3], y1, -0.2, z, kd, c); x = o[1]; }
    B(x, w, y0, y1, -0.2, z, kd, c);
  };
  const lit = R(9) < 0.12 ? 0.04 : how === 1 ? 1.3 : how >= 3 ? 0.3 : 0.95;
  const board = (z, y0, maxH, wide = 0.96, frame = null, side = 0) => {
    if (sign === null || u.board === false) return;
    const bh = Math.min(maxH, (w * wide) / 3.6, side ? (w - 1.25) / 4 : 9), bw = Math.min(bh * 4, w * wide), x = side ? (side > 0 ? w - bw / 2 - 0.12 : bw / 2 + 0.12) : w / 2 + (how === 1 || w - bw < 0.5 ? 0 : (R(10) - 0.5) * (w - bw) * 0.6), sx = (sign % 8) / 8, sy = Math.floor(sign / 8) / 32, i = 0.0006;
    if (u.code) { const t = z + 0.02; B(0, w, y0 - 0.08, Math.min(H, y0 + bh + 0.08), z - 0.02, t, COMP, BLACK); B(x - bw / 2, x + bw / 2, y0, y0 + bh, t, t + 0.05, ART, bgc, lit + 10, [sx + i, sy + 1 / 32 - i, sx + 1 / 8 - i, sy + i]); return [x - bw / 2, x + bw / 2, y0 + bh]; }
    if (frame) B(x - bw / 2 - 0.04, x + bw / 2 + 0.04, y0 - 0.04, y0 + bh + 0.04, z, z + 0.09, METAL, frame);
    B(x - bw / 2, x + bw / 2, y0, y0 + bh, z, z + 0.1, ART, bgc, lit, [sx + i, sy + 1 / 32 - i, sx + 1 / 8 - i, sy + i]);
    return [x - bw / 2, x + bw / 2, y0 + bh];
  };
  const steps = (x0, x1, y, out = 0) => { const n = Math.max(1, Math.round((y - 0.02) / 0.16)); for (let i = 0; i < n; i++) B(x0 - i * 0.05, x1 + i * 0.05, -0.2, y - (i * y) / n, 0, out + 0.36 + i * 0.3, STEP, CONC, i); };
  const ac = (x, y, z) => { S(x, x + 0.8, y, y + 0.55, z, z + 0.3, METAL, AC, 2); };
  const poster = (x, y, ww, hh, z, n = film) => S(x, x + ww, y, y + hh, z, z + 0.02, ART, WHITE, 0.05, filmUV(n));
  const by = low ? 2.38 : Yt + 0.17, bh = Math.min(1.12, H - by - 0.06), dw = 1.0, right = R(11) < 0.5;
  // sheets of film on the panes: whole, lower half, one stripe
  const filmed = (x0, x1, y0, y1, z, how2, n = film) => {
    if (how2 < 0.34) { const h = y1 - y0 - 0.1, m = Math.max(1, Math.round((x1 - x0) / h)), q = (x1 - x0 - 0.1) / m, a = Math.min(1, q / h); for (let i = 0; i < m; i++) B(x0 + 0.05 + i * q + 0.01, x0 + 0.05 + (i + 1) * q - 0.01, y0 + 0.05, y1 - 0.05, z, z + 0.008, ART, WHITE, 0.12, a < 1 ? [filmUV(n)[0] + ((1 - a) / 2) / 8, filmUV(n)[1], filmUV(n)[2] - ((1 - a) / 2) / 8, filmUV(n)[3]] : filmUV(n)); }
    else if (how2 < 0.6) { const s = Math.min((y1 - y0) * 0.62, x1 - x0 - 0.16); S(x0 + 0.08, x0 + 0.08 + s, y0 + 0.08, y0 + 0.08 + s, z, z + 0.008, ART, WHITE, 0.12, filmUV(n)); }
    else if (how2 < 0.66) { S(x0 + 0.06, x1 - 0.06, y0 + 0.06, y0 + (y1 - y0) * 0.42, z, z + 0.006, PAINT, bgc, 3); }
  };

  if (u.plain) { board(0.02, 3.1, w / 4); return type; }               // next to a landmark: the board alone
  if (type === 0) {                                                     // ---- porch
    const P = Math.min(0.9, Math.max(0.6, u.P || 0.75)), kd = R(12) < 0.55 ? TILE : PAINT, c = kd === TILE ? pick(R(13), STONE) : pick(R(13), PLASTER), rc = pick(R(14), RAIL), n = Math.round(P / 0.15), run = n * 0.28, dep = 1.35;
    const x0 = right ? w - 2.0 : 0.15, dx = x0 + 0.42, pw = 1.85, dt = Math.min(P + 2.1, Yt), fr = R(15) < 0.6 ? WHITE : DARK, a = right ? 0.35 : x0 + pw + 0.3, b = right ? x0 - 0.3 : w - 0.35;
    const ops = [[dx, dx + dw, P, dt]], win = b - a > 1.1; if (win) ops.push([a, b, P + 0.55, Yt]); wall(ops, 0.16, kd, c);
    pane(dx, dx + dw, P, dt, 0.06, fr, 1, P, 1); if (R(16) < 0.5) S(dx + 0.12, dx + dw - 0.12, P + 1.0, P + 1.75, 0.06, 0.07, ART, WHITE, 0.08, filmUV(R(17) < 0.6 ? 29 : film));
    if (win) { pane(a, b, P + 0.55, Yt, 0.05, fr, Math.max(1, Math.round((b - a) / 1.1)), P, 0, R(18) < 0.35 ? 1 : 0); filmed(a, b, P + 0.55, Yt, 0.055, R(19)); S(a - 0.06, b + 0.06, P + 0.48, P + 0.55, 0.1, 0.24, METAL, WHITE); }
    // landing, steps along the wall
    B(x0, x0 + pw, -0.2, P, 0, dep, STEP, CONC, 0); const dir = right ? -1 : 1, sx = right ? x0 : x0 + pw;
    for (let i = 0; i < n - 1; i++) { const p = sx + dir * i * 0.28, q = p + dir * 0.28; B(Math.min(p, q), Math.max(p, q), -0.2, P - (i + 1) * 0.15, 0.02, dep, STEP, CONC, 1); }
    B(x0 + 0.03, x0 + pw - 0.03, P + 0.02, P + 0.95, dep - 0.05, dep - 0.03, BARS, rc, 1); const far = right ? x0 + pw - 0.04 : x0 + 0.02; B(far, far + 0.02, P + 0.02, P + 0.95, 0.1, dep - 0.04, BARS, rc, 1);
    const L = Math.hypot(run, P), an = Math.atan2(P, run), mx = sx + (dir * run) / 2; for (const h of [0.5, 0.93]) S(mx - L / 2, mx + L / 2, P / 2 + h - 0.02, P / 2 + h + 0.02, dep - 0.06, dep - 0.02, METAL, rc, 0, null, 0, -dir * an);
    for (const q of [0, 1]) { const x = sx + dir * (q ? run - 0.05 : 0); S(x - 0.022, x + 0.022, -0.1, (q ? 0 : P) + 0.95, dep - 0.062, dep - 0.018, METAL, rc); }
    // canopy: bent plastic on a frame, or a tin slope
    const cy = dt + 0.06, cw = pw + 0.3, cx = x0 + pw / 2, cc = pick(R(20), CANOPY);
    if (R(21) < 0.6) { const m = 7, rise = 0.34, r = (cw * cw / 4 + rise * rise) / (2 * rise), am = Math.asin(cw / 2 / r); for (let i = 0; i < m; i++) { const t = -am + ((i + 0.5) * 2 * am) / m, sl = (2 * am * r) / m + 0.01, x = cx + Math.sin(t) * r, y = cy + rise - r + Math.cos(t) * r; B(x - sl / 2, x + sl / 2, y - 0.012, y + 0.012, 0.16, dep + 0.12, POLY, cc, 0, null, 0, -t); } }
    else { const t = pick(R(20), TIN), l = (dep + 0.1) / 2, z = 0.1 + l + l * Math.cos(0.16), y = cy + 0.155 - l * Math.sin(0.16); B(cx - cw / 2, cx + cw / 2, cy + 0.14, cy + 0.17, 0.1, dep + 0.2, ROOF, t, 0, null, 0.16); B(cx - cw / 2, cx + cw / 2, y - 0.1, y + 0.02, z - 0.02, z + 0.01, METAL, t); }
    for (const s of [-1, 1]) { const x = cx + s * (cw / 2 - 0.04); S(x - 0.02, x + 0.02, cy - 0.03, cy + 0.01, 0.12, dep + 0.1, METAL, rc); S(x - 0.018, x + 0.018, cy - 0.32, cy - 0.28, 0.0, dep * 0.9, METAL, rc, 0, null, -0.32); }
    const e = board(0.17, Math.max(by, cy + 0.42), Math.min(0.92, H - Math.max(by, cy + 0.42) - 0.05), 0.92, R(22) < 0.4 ? DARK : null);
    if (win && b - a > 2.2 && R(23) < 0.5) ac(right ? 0.4 : w - 1.3, 0.35, 0.16); if (!win) poster(a, P + 0.5, Math.min(0.9, b - a), 1.2, 0.17);
    block(x0, x0 + pw, 0, dep, P); void e;
  } else if (type === 1) {                                              // ---- portal
    const c = brand ? pick(R(12), [PANELS[0], PANELS[5], PANELS[6]]) : how === 1 ? bgc : R(12) < 0.55 ? bgc.map((v) => v * 0.9) : pick(R(13), PANELS), pw = 0.24 + 0.16 * R(14), fr = R(15) < 0.8 ? DARK : WHITE, base = 0.22, sh = !low && R(16) < 0.55 ? 0.22 : 0, top = Yt - sh;
    wall([[pw, w - pw, base, Yt]], 0.24, COMP, c); S(0, w, 0, 0.24, 0.24, 0.27, TILE, STONE[3]);
    const dx = w < 4 ? (right ? w - pw - dw : pw) : R(17) < 0.5 ? w / 2 - dw / 2 : right ? w - pw - dw - 0.02 : pw + 0.02, fl = 0.15;
    if (sh) B(pw, w - pw, top, Yt, 0, 0.2, SHUT, pick(R(18), ROLL), 1);
    pane(dx, dx + dw, base, Math.min(top, 2.5), 0.12, fr, 1, fl, 1); if (top > 2.5) pane(dx, dx + dw, 2.5, top, 0.12, fr, 1, fl);
    for (const [a, b] of [[pw, dx], [dx + dw, w - pw]]) if (b - a > 0.25) { pane(a, b, base, top, 0.12, fr, Math.max(1, Math.round((b - a) / 1.35)), fl); filmed(a, b, base, top, 0.125, brand ? 0.6 + 0.4 * R(a + 19) : 0.25 + 0.75 * R(a + 19)); }
    steps(dx - 0.15, dx + dw + 0.15, base, 0.24); if (R(20) < 0.6) S(pw, w - pw, Yt + 0.03, Yt + 0.06, 0.24, 0.255, LAMP, how === 1 ? hex(fg) : lin([1, 0.96, 0.88]), 1);
    board(0.25, by, bh, 0.94);
  } else if (type === 2) {                                              // ---- film
    const c = R(12) < 0.5 ? WHITE : bgc, gros = tr[1] === 0 || u.cat === 21 || u.cat === 28, y0 = 0.34, dx = right ? w - dw - 0.22 : 0.22, wr = gros ? (R(13) < 0.5 ? 0 : 1) : -1;
    const fl = 0.3; wall([[dx, dx + dw, fl, Math.min(2.45, Yt)]], 0.16, low ? LAP : COMP, c); B(0, w, 0, 0.3, 0.16, 0.19, RIB, pick(R(14), TIN), 1);
    pane(dx, dx + dw, fl, Math.min(2.45, Yt), 0.1, WHITE, 1, fl, 1); S(dx + 0.14, dx + dw - 0.14, fl + 1.02, fl + 1.72, 0.1, 0.108, ART, WHITE, 0.08, filmUV(29));
    const a = right ? 0.1 : dx + dw + 0.12, b = right ? dx - 0.12 : w - 0.1, h = Yt - y0;
    if (wr >= 0) { const u0 = wr * 0.5 + 0.002, span = Math.min(0.49, ((b - a) / h) / 8), s = R(15) * (0.494 - span); B(a, b, y0, Yt, 0.16, 0.175, ART, WHITE, 0.10, [u0 + s, 0.9995, u0 + s + span, 0.8755]); }
    else { const m = Math.max(1, Math.round((b - a) / 1.7)), q = (b - a) / m; for (let i = 0; i < m; i++) { const x = a + i * q, f = R(30 + i) < 0.62; pane(x + 0.05, x + q - 0.05, 0.75, Yt - 0.05, 0.17, WHITE, 1, fl); if (f) filmed(x + 0.05, x + q - 0.05, 0.75, Yt - 0.05, 0.172, 0, tr[2][(i + (R(16) < 0.5 ? 1 : 0)) % tr[2].length]); } }
    steps(dx - 0.1, dx + dw + 0.1, fl, 0.16); B(0, w, by - 0.08, H, 0.16, 0.2, PAINT, bgc, 1); board(0.2, by, bh, 1.0);
    if (R(17) < 0.5 && !low) ac(dx + 0.1, 2.44, 0.16);
  } else if (type === 3) {                                              // ---- bars
    const c = pick(R(12), PLASTER), P = Math.min(0.62, u.P || 0.45), rb = 0.86, dx = right ? w - dw - 0.4 : 0.4, a = right ? 0.3 : dx + dw + 0.3, b = right ? dx - 0.3 : w - 0.3, m = Math.max(1, Math.round((b - a) / 2)), q = (b - a) / m, y0 = 1.12, y1 = Math.min(2.72, Yt), sun = R(13) < 0.6, rc = pick(R(14), RAIL), ops = [[dx, dx + dw, P, P + 2.1]];
    if (b - a > 0.9) for (let i = 0; i < m; i++) ops.push([a + i * q + 0.18, a + (i + 1) * q - 0.18, y0, y1]);
    wall(ops, 0.15, PAINT, c); B(0, right ? dx - 0.05 : w, 0, rb, 0.1, 0.23, RUBBLE, pick(R(15), STONE)); if (right) B(dx + dw + 0.05, w, 0, rb, 0.1, 0.23, RUBBLE, pick(R(15), STONE)); else B(0, dx - 0.05, 0, rb, 0.1, 0.23, RUBBLE, pick(R(15), STONE));
    ops.slice(1).forEach((o, i) => { pane(o[0], o[1], o[2], o[3], 0.05, WHITE, 2, P, 0, R(40 + i) < 0.5 ? 1 : 0); filmed(o[0], o[1], o[2], o[3], 0.055, R(50 + i) + 0.12); if (R(16) < 0.72) B(o[0] - 0.02, o[1] + 0.02, o[2] - 0.02, o[3] + 0.02, 0.17, 0.18, sun ? SUN : BARS, rc, 2); S(o[0] - 0.05, o[1] + 0.05, o[2] - 0.05, o[2], 0.1, 0.26, METAL, WHITE); });
    pane(dx, dx + dw, P, P + 2.1, 0.06, R(17) < 0.7 ? WHITE : BROWN, 1, P, 1); steps(dx - 0.25, dx + dw + 0.25, P, 0.2);
    if (R(18) < 0.62) B(dx - 0.35, dx + dw + 0.35, P + 2.32, P + 2.35, 0.12, 1.1, R(19) < 0.5 ? STRIPE : PAINT, pick(R(20), AWN), 2, null, 0.42); else S(dx - 0.2, dx + dw + 0.2, P + 2.2, P + 2.26, 0.1, 0.8, METAL, BROWN);
    const cool = R(22) < 0.5 && w > 3.8 ? (right ? 1 : -1) : 0, yb = Math.max(by, R(18) < 0.62 ? P + 2.62 : 0); board(0.16, yb, H - yb - 0.08, 0.86, R(21) < 0.5 ? WHITE : null, cool); if (cool) ac(right ? 0.15 : w - 0.95, Math.max(y1 + 0.12, 2.98), 0.15); if (R(23) < 0.4) poster(right ? dx - 0.28 : dx + dw + 0.02, 1.2, 0.26, 0.36, 0.16, 29);
  } else if (type === 4) {                                              // ---- tin
    const kd = R(12) < 0.6 ? LAP : RIB, c = kd === RIB ? pick(R(13), TIN) : pick(R(13), SIDING), rc = pick(R(14), ROLL), shut = R(15) < 0.13, fl = 0.18, dx = right ? w - dw - 0.3 : 0.3, a = right ? 0.25 : dx + dw + 0.2, b = right ? dx - 0.2 : w - 0.25, m = Math.max(1, Math.round((b - a) / 2.4)), q = (b - a) / m, ops = [[dx, dx + dw, fl, 2.2]];
    for (let i = 0; i < m; i++) ops.push([a + i * q + 0.08, a + (i + 1) * q - 0.08, 0.62, Yt]); wall(ops, 0.15, kd, c);
    ops.forEach((o, i) => { const box = 0.24, down = shut || (i && R(60 + i) < 0.1); if (!i && !shut) { pane(o[0], o[1], o[2], o[3], 0.07, R(16) < 0.5 ? BROWN : WHITE, 1, fl, 1); return; } B(o[0], o[1], o[3] - box, o[3], 0, 0.27, SHUT, rc, 1); if (down) B(o[0], o[1], o[2], o[3] - box, 0, 0.09, SHUT, rc); else { pane(o[0], o[1], o[2], o[3] - box, 0.07, DARK, Math.max(1, Math.round((o[1] - o[0]) / 1.2)), fl); filmed(o[0], o[1], o[2], o[3] - box, 0.075, R(70 + i)); } });
    steps(dx - 0.1, dx + dw + 0.1, fl, 0.15); B(0, w, by - 0.1, H - (low ? 0.02 : 0.1), 0.15, 0.2, COMP, R(17) < 0.5 ? PANELS[0] : bgc); board(0.2, by - 0.02, bh, 0.95);
    if (!low) { B(-0.05, w + 0.05, H - 0.03, H, 0.0, 0.95, ROOF, pick(R(18), TIN), 0, null, 0.2); B(-0.05, w + 0.05, H - 0.24, H - 0.1, 0.86, 0.9, METAL, pick(R(18), TIN)); }
    if ((u.cat === 22 || u.cat === 0 || u.cat === 26) && !shut && u.free && !low) for (let i = 0, x = a + 0.1; x + 0.6 < b && i < 5; i++, x += 0.62) { S(x, x + 0.56, 0.1, 0.62, 0.32, 0.92, CRATE, lin([0.50, 0.36, 0.20]), Math.floor(R(80 + i) * 6), null, 0.16); }
  } else {                                                              // ---- display
    const c = pick(R(12), STONE.concat([PLASTER[1]])), fr = R(13) < 0.5 ? DARK : R(13) < 0.8 ? WHITE : BROWN, pw = 0.32, y0 = 0.42, dx = w / 2 - dw / 2 + (w < 4.2 ? (right ? 1 : -1) * (w / 2 - dw / 2 - pw) : 0), fl = 0.3, ops = [[dx, dx + dw, fl, Math.min(2.5, Yt)]];
    for (const [a, b] of [[pw, dx - 0.22], [dx + dw + 0.22, w - pw]]) if (b - a > 0.5) ops.push([a, b, y0, Yt]); wall(ops, 0.2, TILE, c);
    ops.slice(1).forEach((o, i) => { pane(o[0], o[1], o[2], o[3], 0.06, fr, Math.max(1, Math.round((o[1] - o[0]) / 1.5)), fl, 0, tr[1] === 2 || tr[1] === 3 ? 2 : R(14) < 0.4 ? 1 : 0); filmed(o[0], o[1], o[2], o[3], 0.066, 0.3 + 0.7 * R(90 + i)); S(o[0] - 0.05, o[1] + 0.05, y0 - 0.05, y0, 0.1, 0.27, TILE, STONE[3]); });
    pane(ops[0][0], ops[0][1], ops[0][2], ops[0][3], 0.02, fr, 1, fl, 1); steps(dx - 0.2, dx + dw + 0.2, fl, 0.2); const e = board(0.21, by, bh, 0.88, R(15) < 0.5 ? lin([0.60, 0.48, 0.26]) : null);
    if (e && R(16) < 0.6 && e[2] < H - 0.03) for (let i = 0; i < 3; i++) { const x = e[0] + ((i + 0.5) * (e[1] - e[0])) / 3; S(x - 0.012, x + 0.012, e[2] - 0.02, e[2] + 0.01, 0.2, 0.75, METAL, DARK, 0, null, -0.12); S(x - 0.07, x + 0.07, e[2] - 0.04, e[2] + 0.06, 0.68, 0.82, METAL, DARK); S(x - 0.05, x + 0.05, e[2] - 0.05, e[2] - 0.04, 0.7, 0.8, LAMP, lin([1, 0.88, 0.66]), 1); }
    if (tr[1] === 5 || R(17) < 0.25) for (const s of [-1, 1]) { const x = dx + dw / 2 + s * 0.85; S(x - 0.17, x + 0.17, 0.1, 0.5, 0.34, 0.68, STEP, lin([0.40, 0.30, 0.24]), 0); S(x - 0.24, x + 0.24, 0.5, 1.0, 0.27, 0.75, CRATE, lin([0.10, 0.22, 0.08]), tr[1] === 5 ? 8 : 9); }
  }
  // a folding board on the pavement
  if (!brand && u.free && R(24) < 0.2 && type !== 0) { const x = right ? 0.5 : w - 1.1; for (const s of [-1, 1]) S(x, x + 0.6, 0.12, 1.12, 1.0 + s * 0.1, 1.02 + s * 0.1, ART, WHITE, 0, filmUV(film), -s * 0.16); }
  return type;
}

const VERT = /* glsl */ `
attribute vec4 aO; attribute vec4 aS; attribute vec4 aC; attribute vec4 aU; attribute vec4 aR;
varying vec4 vC; varying vec4 vU; varying vec3 vL; varying vec3 vSz; varying vec4 vKP; varying vec3 vNL; varying vec3 vNW; varying vec3 vWP;
vec3 fRot(vec3 p) { float c = cos(aR.y), s = sin(aR.y); p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); c = cos(aR.z); s = sin(aR.z); p = vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); c = cos(aR.x); s = sin(aR.x); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
`;
const FRAG = /* glsl */ `
${NOISE_GLSL}
uniform float uNight; uniform float uSnow; uniform sampler2D tArt; uniform sampler2D tRooms;
varying vec4 vC; varying vec4 vU; varying vec3 vL; varying vec3 vSz; varying vec4 vKP; varying vec3 vNL; varying vec3 vNW; varying vec3 vWP;
float fh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aline(float x, float period, float w) { float f = abs(fract(x / period - 0.5) - 0.5) * period, a = fwidth(x); return (1.0 - smoothstep(w * 0.5, w * 0.5 + a, f)) * clamp(w / max(a, w * 0.5) , 0.0, 1.0); }
void front(out vec3 alb, out float ro, out float me, out vec3 em, inout vec3 n) {
  int k = int(vKP.x + 0.5); float pr = vKP.y, sd = vKP.w; vec3 c = vC.rgb; vec3 an = abs(vNL);
  vec2 p = an.z > 0.5 ? vL.xy : an.x > 0.5 ? vL.zy : vL.xz, s = an.z > 0.5 ? vSz.xy : an.x > 0.5 ? vSz.zy : vSz.xz; p += s * 0.5;
  vec2 g = vec2(dot(vWP.xz, vec2(vNW.z, -vNW.x)), vWP.y); if (an.y > 0.5) g = p;
  float grime = vnoise(g * vec2(1.3, 0.6) + sd * 9.0), low = smoothstep(0.75, 0.0, vWP.y); vec3 R = vec3(vNW.z, 0.0, -vNW.x);
  alb = c; ro = 0.85; me = 0.0; em = vec3(0.0);
  if (k == ${PAINT}) { alb *= 0.90 + 0.16 * vnoise(g * 22.0) * step(pr, 0.5) + 0.05; ro = pr > 0.5 ? 0.45 : 0.92; }
  else if (k == ${COMP}) { float j = max(aline(p.x + sd * 1.2, 1.22, 0.012), aline(vWP.y, 0.74, 0.012)); alb *= (0.97 + 0.05 * fh(floor(vec2((p.x + sd * 1.2) / 1.22, vWP.y / 0.74)))) * (1.0 - 0.72 * j); ro = 0.36 + 0.3 * j; n = normalize(n + R * (vnoise(g * 1.7) - 0.5) * 0.02); }
  else if (k == ${RUBBLE}) {
    vec2 q = g * vec2(3.4, 4.6), id = floor(q), best = vec2(9.0); vec2 bi = vec2(0.0);
    for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) { vec2 o = id + vec2(i, j), d = o + 0.5 + 0.7 * (vec2(fh(o), fh(o + 7.3)) - 0.5) - q; float r = dot(d, d); if (r < best.x) { best.y = best.x; best.x = r; bi = o; } else if (r < best.y) best.y = r; }
    float e = smoothstep(0.02, 0.16, sqrt(best.y) - sqrt(best.x)); alb = mix(vec3(0.17, 0.16, 0.15), c * (0.55 + 0.75 * fh(bi + 3.1)) * mix(vec3(1.0), vec3(1.12, 0.96, 0.82), fh(bi)), e); n = normalize(n + (1.0 - e) * 0.3 * vec3(0.0, -1.0, 0.0) + (fh(bi + 1.7) - 0.5) * 0.35 * R); ro = 0.9; }
  else if (k == ${TILE}) { vec2 t = vec2(0.6, 0.3); float j = max(aline(g.x + step(1.0, mod(floor(g.y / t.y), 2.0)) * 0.3 * step(0.5, sd), t.x, 0.008), aline(g.y, t.y, 0.008)); vec2 id = floor(g / t); alb *= (0.88 + 0.2 * fh(id)) * (0.92 + 0.16 * vnoise(g * 60.0)) * (1.0 - 0.5 * j); ro = 0.30 + 0.3 * j; }
  else if (k == ${RIB}) { float f = fract(g.x / 0.115), a = clamp(fwidth(g.x) / 0.06, 0.0, 1.0), w = sin(f * 6.283); n = normalize(n + R * w * 0.55 * (1.0 - a)); alb *= 0.92 + 0.08 * cos(f * 6.283) * (1.0 - a); ro = 0.42; me = 0.25; }
  else if (k == ${SHUT}) { if (pr < 0.5) { float f = fract(vWP.y / 0.077), a = clamp(fwidth(vWP.y) / 0.045, 0.0, 1.0); n = normalize(n + vec3(0.0, 1.0, 0.0) * (0.5 - f) * 0.7 * (1.0 - a)); alb *= mix(mix(0.62, 1.04, smoothstep(0.0, 0.16, f)), 0.95, a); alb *= 0.86 + 0.2 * grime; } else alb *= 0.96; ro = 0.5; me = 0.15; }
  else if (k == ${LAP}) { float f = fract(vWP.y / 0.19), a = clamp(fwidth(vWP.y) / 0.1, 0.0, 1.0); n = normalize(n + vec3(0.0, 1.0, 0.0) * -0.10 * (1.0 - a)); alb *= mix(mix(0.50, 1.0, smoothstep(0.0, 0.09, f)), 0.95, a); ro = 0.6; }
  else if (k == ${ROOF}) { float f = fract(p.x / 0.19), a = clamp(fwidth(p.x) / 0.1, 0.0, 1.0); n = normalize(n + R * sin(f * 6.283) * 0.5 * (1.0 - a)); alb *= (0.90 + 0.1 * cos(f * 6.283)) * (0.85 + 0.25 * grime); ro = 0.45; me = 0.2; }
  else if (k == ${METAL}) { ro = 0.42; me = pr > 1.5 ? 0.0 : 0.35; if (pr > 1.5 && an.z > 0.5 && vNL.z > 0.0) { vec2 q = p - vec2(s.x * 0.36, s.y * 0.5); float r = length(q); float fan = smoothstep(0.235, 0.225, r); alb = mix(alb, vec3(0.05) + 0.12 * aline(r, 0.03, 0.009), fan); } }
  else if (k == ${POLY}) { float f = aline(p.y, 0.42, 0.035); alb = mix(c * 0.8, vec3(0.10), f); em = c * (1.0 - f) * (1.0 - uNight) * 0.10 * step(vNW.y, 0.0); ro = 0.16; }
  else if (k == ${STEP}) { float e = an.y > 0.5 ? smoothstep(0.05, 0.03, s.y - p.y) : smoothstep(0.05, 0.03, s.y - p.y); alb *= (0.84 + 0.22 * vnoise(g * 9.0)) * mix(1.0, 0.72, e); if (sd > 0.5) { vec2 q = an.y > 0.5 ? p : g; float j = max(aline(q.x, 0.3, 0.007), an.y > 0.5 ? aline(q.y, 0.3, 0.007) : 0.0); alb = mix(alb * mix(vec3(0.95, 0.72, 0.60), vec3(0.85), step(0.75, sd)), vec3(0.2), j * 0.7); ro = 0.5; } }
  else if (k == ${STRIPE}) { alb = mix(alb, vec3(0.78, 0.77, 0.73), step(0.5, fract(p.x / 0.36))); ro = 0.8; }
  else if (k == ${LAMP}) { em = c * mix(0.12, 3.2, uNight) * pr; alb = vec3(0.6); }
  else if (k == ${CRATE}) {
    vec3 f = pr < 0.5 ? vec3(0.62, 0.05, 0.04) : pr < 1.5 ? vec3(0.78, 0.32, 0.03) : pr < 2.5 ? vec3(0.32, 0.45, 0.05) : pr < 3.5 ? vec3(0.70, 0.55, 0.06) : pr < 4.5 ? vec3(0.30, 0.03, 0.12) : pr < 5.5 ? vec3(0.42, 0.30, 0.14) : pr < 8.5 ? vec3(0.60, 0.04, 0.14) : vec3(0.05, 0.13, 0.03);
    if (pr > 7.5 || an.y > 0.5) { float sc = pr > 7.5 ? 0.09 : 0.085; vec2 q = p / sc, id = floor(q); vec2 d = fract(q) - 0.5; float r = length(d + (vec2(fh(id), fh(id + 3.0)) - 0.5) * 0.25); if (pr > 7.5) { vec2 o = (p - s * 0.5) / s; if (length(o) > 0.40 + 0.10 * vnoise(p * 28.0)) discard; f = mix(vec3(0.05, 0.14, 0.03), f, step(0.45, fh(id + 5.0))); } alb = f * (0.35 + 0.85 * smoothstep(0.62, 0.1, r)) * (0.8 + 0.4 * fh(id + 9.0)); ro = 0.5; }
    else { float sl = aline(vWP.y, 0.14, 0.03); alb *= (0.75 + 0.4 * vnoise(g * vec2(3.0, 40.0))) * (1.0 - 0.75 * sl); } }
  else if (k == ${BARS}) { float w = pr > 1.5 ? 0.014 : 0.018, a = aline(p.x, pr > 1.5 ? 0.13 : 0.125, w); float r = max(smoothstep(0.045, 0.035, p.y), smoothstep(0.045, 0.035, s.y - p.y)); r = max(r, pr > 1.5 ? step(abs(p.y - s.y * 0.5), 0.012) : 0.0); r = max(r, max(step(p.x, 0.03), step(s.x - p.x, 0.03))); if (max(a, r) < 0.3 + 0.4 * fh(gl_FragCoord.xy)) discard; ro = 0.45; me = 0.4; }
  else if (k == ${SUN}) { vec2 q = p - vec2(s.x * 0.5, 0.0); float an2 = atan(q.y, q.x), r = length(q), w = 0.012, a = 0.0; float da = abs(fract(an2 / 0.2618) - 0.5); a = step(0.30, r) * (1.0 - smoothstep(w, w + fwidth(q.x), (0.5 - da) * 0.2618 * r)); a = max(a, 1.0 - smoothstep(w, w + fwidth(r), min(abs(r - 0.30), abs(r - 0.85)))); a = max(a, max(max(step(p.x, 0.025), step(s.x - p.x, 0.025)), max(step(p.y, 0.025), step(s.y - p.y, 0.025)))); if (a < 0.3 + 0.4 * fh(gl_FragCoord.xy)) discard; ro = 0.45; me = 0.4; }
  else if (k == ${ART}) { float code = step(9.5, pr); pr -= 10.0 * code;
    if (vNL.z > 0.5) { vec2 q = p / s; vec4 t = texture2D(tArt, vec2(mix(vU.x, vU.z, q.x), mix(vU.y, vU.w, q.y)));
      if (code > 0.5) t.rgb = mix(vec3(0.010), sd < 0.24 ? vec3(0.62, 0.02, 0.02) : vec3(0.88), smoothstep(0.10, 0.36, length(t.rgb - c)));      // one black band, light letters
      alb = t.rgb * 0.86; float age = vnoise(g * vec2(1.1, 0.5) + sd * 30.0); alb = mix(alb, vec3(dot(alb, vec3(0.3, 0.59, 0.11))) * 1.1 + 0.03, 0.10 + 0.16 * sd * age); em = t.rgb * uNight * pr * (0.75 + 0.35 * smoothstep(0.0, 0.5, 0.5 - abs(q.y - 0.5))); ro = pr < 0.2 ? 0.16 : 0.38; if (pr > 0.01 && pr < 0.2) { gMir = 1.0; } }
    else { alb = c * 0.55; ro = 0.6; } }
  else if (k == ${GLASS}) {
    float nx = mod(pr, 10.0), dr = mod(floor(pr / 10.0), 2.0), cu = floor(pr / 20.0), cw = s.x / nx, fx = mod(p.x, cw), fw = dr > 0.5 ? 0.09 : 0.055, aw = fwidth(p.x) + 1e-4;
    float ed = min(min(fx, cw - fx), min(p.y, s.y - p.y)); if (dr > 0.5) ed = min(ed, p.y - mix(0.10, 0.42, step(0.5, sd))); float fr = 1.0 - smoothstep(fw - aw, fw + aw, ed);
    float day = floor(vU.w / 10.0) / 1000.0, yb = vU.w - floor(vU.w / 10.0) * 10.0;
    if (vNL.z < 0.5) fr = 1.0;
    vec3 V = normalize(vWP - cameraPosition), nz = vNW; float vz = max(-dot(V, nz), 0.05), vx = dot(V, vec3(nz.z, 0.0, -nz.x)) * vU.z; vec3 d = vec3(vx, V.y, vz), o = vec3(vU.y + p.x * vU.z, p.y + yb, 0.0);
    vec3 tm = vec3(((d.x > 0.0 ? 6.2 : -0.2) - o.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), ((d.y > 0.0 ? 3.0 : 0.0) - o.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y), 5.0 / d.z); if (tm.y < 0.0) tm.y = 9.0; if (tm.x < 0.0) tm.x = 9.0;
    vec3 h = o + d * min(tm.x, min(tm.y, tm.z)); float q = 4.0 / (4.0 + h.z); vec2 im = clamp(vec2(0.5 + (h.x - 3.0) * q / 6.0, 0.5 + (h.y - 1.5) * q / 3.0), 0.004, 0.996);
    float ri = vU.x; vec2 cell = vec2(mod(ri, 2.0) * 0.5 + im.x * 0.5, (floor(ri * 0.5) + 1.0 - im.y) / 6.0); vec3 rm = textureGrad(tRooms, cell, dFdx(o.xy) * vec2(0.083, 0.055), dFdy(o.xy) * vec2(0.083, 0.055)).rgb;
    float on = step(0.16, fh(vec2(day, 3.0))), nl = uNight * mix(0.05, 1.0, on); vec3 ins = rm * mix(0.42, 1.7, nl); ins = mix(ins, rm * 0.09, uNight * (1.0 - on));
    if (cu > 0.5) { float ct = cu < 1.5 ? smoothstep(0.02, -0.02, p.y - s.y * (0.46 + 0.03 * sin(p.x * 21.0))) : 0.0; if (cu < 1.5) ct = 1.0 - ct; else { float side = min(p.x, s.x - p.x); ct = step(side, 0.16 * s.x + 0.12 * smoothstep(s.y * 0.35, s.y, p.y)); }
      vec3 cl = cu < 1.5 ? vec3(0.62, 0.61, 0.57) : mix(vec3(0.34, 0.10, 0.09), vec3(0.42, 0.36, 0.26), step(0.5, fh(vec2(day, 8.0)))); cl *= 0.84 + (cu < 1.5 ? 0.10 : 0.24) * sin(p.x * 46.0 + 2.0 * sin(p.y * 2.0)); ins = mix(ins, cl * mix(cu < 1.5 ? 0.42 : 0.25, 0.75 * on, uNight), ct * (cu < 1.5 ? 0.82 : 1.0)); }
    alb = mix(vec3(0.0), c, fr); em = ins * (1.0 - fr); ro = mix(0.05, 0.4, fr); if (fr < 0.5) gMir = 1.0; else if (vNL.z > 0.5) { float b = (fw - ed) / fw; alb *= 0.72 + 0.28 * smoothstep(0.0, 0.25, min(b, 1.0 - b) + 0.1); }
    if (dr > 0.5) { float hx = sd < 0.5 ? s.x - 0.07 : 0.07; float hd = step(abs(p.x - hx), 0.016) * step(abs(p.y - 1.05), 0.17); alb = mix(alb, vec3(0.45), hd); em *= 1.0 - hd; }
  }
  if (k != ${GLASS} && k != ${LAMP} && k != ${ART}) { alb *= mix(1.0, 0.84 + 0.22 * grime, 0.8); alb = mix(alb, alb * vec3(0.66, 0.62, 0.57), low * 0.6 * step(an.y, 0.5)); }
  if (uSnow > 0.0 && vNW.y > 0.6 && k != ${BARS}) { float sn = smoothstep(0.25, 0.55, vnoise(vWP.xz * 3.0) + 0.25) * (k == ${STEP} ? 0.55 : 0.95) * uSnow; alb = mix(alb, vec3(0.80, 0.82, 0.86), sn); ro = mix(ro, 0.95, sn); me *= 1.0 - sn; }
}
`;

function material(art, rooms, shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  m.customProgramCacheKey = () => 'shop-fronts';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight: shared.uNight, uSnow: shared.uSnow, tArt: { value: art }, tRooms: { value: rooms } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = fRot(normal);')
      .replace('#include <begin_vertex>', 'vL = position * aS.xyz; vSz = aS.xyz; vC = aC; vU = aU; vNL = normal; vNW = fRot(normal); vKP = vec4(aO.w, aS.w, aC.w, aR.w); vec3 transformed = fRot(vL) + aO.xyz; vWP = transformed;');
    sh.fragmentShader = mirrorGlass(sh.fragmentShader.replace('#include <common>', `#include <common>\n${MIRROR_PARS}${FRAG}`)
      .replace('#include <map_fragment>', 'vec3 fA; float fR; float fM; vec3 fE; vec3 fN = normalize(vNW); gFace = fN; front(fA, fR, fM, fE, fN); diffuseColor.rgb = fA;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fM;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(fN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fE;'), 'vWP', 'fN');
  };
  return m;
}

// Every shop wall of the city, cut into shops. After all houses are planned and before Uptown.release().
export async function buildShopFronts(b, up, brands) {
  const L = new THREE.TextureLoader(); let t0 = performance.now();
  let art, tex; try { [art, ...tex] = await Promise.all([fetch(`${URL_ROOT}fronts.json`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }), L.loadAsync(`${URL_ROOT}fronts_art.webp`), L.loadAsync(`${URL_ROOT}fronts_rooms.webp`)]); } catch (e) { console.warn('shop fronts', e); return false; }
  const load = Math.round(performance.now() - t0); t0 = performance.now();
  for (const t of tex) { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = b.maxAniso || 8; }
  const d = up.d, C = 12, key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C), grid = new Map();
  const mark = (x, z, r) => { const q = key(x, z); (grid.get(q) ?? grid.set(q, []).get(q)).push(x, z, r); };
  const line = (l, st, r) => { for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / st)); for (let k = 0; k <= n; k++) mark(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r); } };
  for (const l of d.lanes) line(l.pts, 3, 3.2); for (const l of d.ped_paths) line(l, 2, 1.0); for (const t of d.trees) mark(t[0], t[1], 0.8); for (const t of d.parked) mark(t[0], t[1], 2.3); for (const t of d.lamps) mark(t[0], t[1], 0.5); for (const f of d.fences) line([[f[0], f[1]], [f[2], f[3]]], 1.5, 0.6);
  const free = (x, z) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const a = grid.get(key(x + i * C, z + j * C)); if (a) for (let k = 0; k < a.length; k += 3) if ((a[k] - x) ** 2 + (a[k + 1] - z) ** 2 < a[k + 2] ** 2) return false; } return true; };
  // boards by place
  const signs = [], sg = new Map(), bk = new Map((brands?.signs || []).filter((s) => !s.off).map((s) => [`${s[1]},${s[2]}`, s]));
  for (const t of up.tiles) for (const s of t.src.signs) { const o = { x: s[0], z: s[1], nx: s[2], nz: s[3], w: s[4], cat: s[5] % 32, brand: null, H: 0 }, q = s[5] >= 100 && bk.get(`${s[0]},${s[1]}`); if (s[5] >= 100) { o.brand = q ? q[0] : 'x'; o.H = q ? q[7] - q[6] / 2 - SIDEWALK_Y - 0.02 : 3; } signs.push(o); const c = key(o.x, o.z); (sg.get(c) ?? sg.set(c, []).get(c)).push(o); }
  // the centre keeps its boards with real names (builder.js draws them); shops fill the street walls of its trading houses
  const D = b.data, own = (x, z) => { for (const i of b.physics._queryGrid(b.physics._polyGrid, x, z, x, z)) if (inside(b.physics.polys[i].ring, x, z)) return true; return false; };
  for (const [px, pz, yaw, w, py, sh, row] of D.shop_signs || []) {
    const H = py - sh / 2 - SIDEWALK_Y - 0.03, t = art.centre[row] ?? ''; if (w > 12 || H > 4.6 || H < 2.2 || b._nearLandmark?.(px, pz)) continue;
    const o = { x: px, z: pz, nx: Math.sin(yaw), nz: Math.cos(yaw), w: Math.min(9, w), cat: row % 32, brand: 'x', H, room: ROOM[t] ?? roomBy(t), kind: 'centre' }; signs.push(o); const c = key(px, pz); (sg.get(c) ?? sg.set(c, []).get(c)).push(o);
  }
  const roads = (D.lanes || []).flatMap((l) => l.pts.flatMap((p, i) => { const q = l.pts[i + 1]; if (!q) return [p]; const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 8); return Array.from({ length: n }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); })), road = (x, z, r) => roads.some((p) => Math.abs(p[0] - x) < r && Math.abs(p[1] - z) < r);
  const doors = (D.doors || []).filter((d) => !hidesDoor(D, d));
  for (const h of D.buildings) {
    if (!h.shops || b.town?.has(h) || h.type === 'glass' || !h.outer || h.outer.length < 4) continue; const q = h.outer, n = q.length; let A = 0; for (let i = 0; i < n; i++) A += q[i][0] * q[(i + 1) % n][1] - q[(i + 1) % n][0] * q[i][1];
    for (let i = 0; i < n; i++) {
      const p0 = q[i], p1 = q[(i + 1) % n], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); if (L < 6) continue; const k = Math.sign(A) / L, nx = (p1[1] - p0[1]) * k, nz = -(p1[0] - p0[0]) * k, mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
      if (own(mx + nx * 1.5, mz + nz * 1.5) || b._nearLandmark?.(mx, mz) || !road(mx + nx * 14, mz + nz * 14, 40)) continue;
      const o = (p0[0] - p1[0]) * nz - (p0[1] - p1[1]) * nx < 0 ? p0 : p1, cut = doors.map((d) => { const x = d.x + Math.sin(d.yaw) * 1.6 - o[0], z = d.z + Math.cos(d.yaw) * 1.6 - o[1]; return Math.abs(x * nx + z * nz) < 1.2 ? x * nz - z * nx : -9; }).filter((a) => a > -1.3 && a < L + 1.3).sort((a, c) => a - c);
      let a = 0; for (const c of [...cut, L + 1.35]) { const e = Math.min(L, c - 1.35); if (e - a > 2.6) WALLS.push({ x: o[0] + nz * a, z: o[1] - nx * a, nx, nz, L: e - a, H: Math.min(4.2, h.plinth + h.floor_h + 0.35), P: 0.2, kind: 'new', id: Number(h.id) % 9973 + i, fill: true }); a = c + 1.35; }
    }
  }
  // Chuy avenue and Abdrakhmanov street after 2026: one design code for all boards
  const ave = (b.data.street_pts || []).filter((p) => /Чуй|Абдрахман/.test(p[2])), coded = (x, z) => ave.some((p) => Math.abs(p[0] - x) < 42 && Math.abs(p[1] - z) < 42 && Math.hypot(p[0] - x, p[1] - z) < 42);
  const units = [], add = (W, a, w, o) => { const rx = W.nz, rz = -W.nx, x = W.x + rx * a, z = W.z + rz * a, seed = hash2(x * 0.731 + W.id * 0.013, z * 0.917); const at = (s, t) => free(x + rx * s + W.nx * t, z + rz * s + W.nz * t); units.push({ x, z, nx: W.nx, nz: W.nz, w, H: o?.H || W.H, P: W.P, kind: o?.kind || W.kind, cat: o ? o.cat : Math.floor(hash2(seed * 77.7, 5.1) * 32), brand: o?.brand, room: o?.room, plain: W.plain, code: coded(x, z), seed, free: at(0.6, 1.2) && at(w / 2, 1.2) && at(w - 0.6, 1.2) }); };
  for (const W of WALLS) {
    const rx = W.nz, rz = -W.nx, on = [];
    for (let s = 0; s <= W.L + C; s += C) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of sg.get(key(W.x + rx * Math.min(s, W.L) + i * C, W.z + rz * Math.min(s, W.L) + j * C)) || []) {
      if (o.used || o.nx * W.nx + o.nz * W.nz < 0.9) continue; const dx = o.x - W.x, dz = o.z - W.z, a = dx * rx + dz * rz, f = dx * W.nx + dz * W.nz; if (Math.abs(f) < 1 && a > 0.3 && a < W.L - 0.3) { o.used = true; on.push([a, o]); }
    }
    on.sort((p, q) => p[0] - q[0]); let a = 0; const seg = [];
    for (const [c, o] of on) { const h = o.w / 2 + 0.25, l = Math.max(a, c - h), r = Math.min(W.L, c + h); if (r - l < 1.6) continue; seg.push([l, r, o]); a = r; }
    if (W.plain) { for (const [l, r, o] of seg) add(W, l, r - l, o); continue; }       // a mall: boards alone
    // what is left between them: narrow gaps go to the neighbours, wide ones become shops of their own
    const all = []; let from = 0; for (let i = 0; i <= seg.length; i++) { const to = i < seg.length ? seg[i][0] : W.L, gap = to - from; if (gap > 2.9 && (W.fill || gap > 60)) { const n = Math.max(1, Math.round(gap / 4.8)); for (let k = 0; k < n; k++) all.push([from + (gap * k) / n, from + (gap * (k + 1)) / n, null]); } else if (W.fill || gap < 2.9) { const p = all[all.length - 1], q = seg[i]; if (p && q) { p[1] += gap / 2; q[0] -= gap / 2; } else if (p) p[1] = to; else if (q) q[0] = from; else if (gap > 1.8) all.push([from, to, null]); } if (i < seg.length) { all.push(seg[i]); from = seg[i][1]; } }
    for (const [l, r, o] of all) add(W, l, r - l, o);
  }
  let loose = 0, plain = 0;
  const done = new Map(); for (const u of units) { const x = u.x + (u.nz * u.w) / 2, z = u.z - (u.nx * u.w) / 2, c = key(x, z); (done.get(c) ?? done.set(c, []).get(c)).push([x, z, u]); }
  const taken = (o, w) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [x, z, u] of done.get(key(o.x + i * C, o.z + j * C)) || []) { const dx = x - o.x, dz = z - o.z; if (u.nx * o.nx + u.nz * o.nz > 0.9 && Math.abs(dx * o.nx + dz * o.nz) < 1.4 && Math.abs(dx * o.nz - dz * o.nx) < (w + u.w) / 2 - 0.3) return true; } return false; };
  for (const o of signs) if (!o.used) {                                 // a board on a wall nobody has told about
    const w = o.w + 0.5, f = o.kind ? 0 : 0.12, W = { x: o.x - o.nx * f - o.nz * w / 2, z: o.z - o.nz * f + o.nx * w / 2, nx: o.nx, nz: o.nz, H: 4.25, P: 0.2, kind: 'new', id: 1 }; if (b._nearLandmark?.(o.x, o.z)) { plain++; if (o.brand) continue; add({ ...W, plain: true }, 0, w, o); continue; } if (taken(o, w)) continue; loose++; add(W, 0, w, o);
  }
  // parts into cells
  const cells = new Map(), kinds = [0, 0, 0, 0, 0, 0]; let parts = 0;
  for (const u of units) {
    const q = `${Math.floor(u.x / CELL)},${Math.floor(u.z / CELL)}`, c = cells.get(q) ?? cells.set(q, { big: [], small: [] }).get(q), big = [], small = [], yaw = Math.atan2(u.nx, u.nz), rx = u.nz, rz = -u.nx, y0 = SIDEWALK_Y;
    const type = shop(u, art, big, small, (x0, x1, z0, z1, h) => b.physics.addBuildingPoly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [u.x + rx * x + u.nx * z, u.z + rz * x + u.nz * z]), 0, h + y0)); kinds[type]++; u.type = type;
    for (const [from, to] of [[big, c.big], [small, c.small]]) for (const [x, y, z, sx, sy, sz, k, p, col, uv, ax, az] of from) to.push(u.x + rx * x + u.nx * z, y + y0, u.z + rz * x + u.nz * z, k, sx, sy, sz, p, col[0], col[1], col[2], u.w, ...(uv || [0, 0, 1, 1]), yaw, ax, az, u.seed);
  }
  const root = new THREE.Group(), mat = material(tex[0], tex[1], b.shared), unit = new THREE.BoxGeometry(1, 1, 1), list = []; root.name = 'ShopFronts'; up.root.add(root);
  for (const [q, c] of cells) {
    const a = new Float32Array(c.big.length + c.small.length); a.set(c.big); a.set(c.small, c.big.length); const buf = new THREE.InstancedInterleavedBuffer(a, N), g = new THREE.InstancedBufferGeometry(); g.index = unit.index; g.setAttribute('position', unit.attributes.position); g.setAttribute('normal', unit.attributes.normal);
    ['aO', 'aS', 'aC', 'aU', 'aR'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); const n = a.length / N, nb = c.big.length / N; g.instanceCount = n; parts += n;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < a.length; i += N) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 2]); z1 = Math.max(z1, a[i + 2]); }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, 2, (z0 + z1) / 2), Math.hypot(x1 - x0, z1 - z0) / 2 + 6); g.boundingBox = new THREE.Box3(new THREE.Vector3(x0 - 4, 0, z0 - 4), new THREE.Vector3(x1 + 4, 6, z1 + 4));
    const m = new THREE.Mesh(g, mat); m.name = `Fronts ${q}`; m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; m.raycast = () => {}; root.add(m); list.push({ m, g, n, nb, x0, x1, z0, z1 });
  }
  up.fields.push({ update(x, z) { for (const c of list) { const e = Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)); c.m.visible = e < SEEN; c.g.instanceCount = e < FINE ? c.n : c.nb; } } });
  WALLS.length = 0;
  window.__FRONTS__ = units.map((u) => [u.x + (u.nz * u.w) / 2, u.z - (u.nx * u.w) / 2, u.nx, u.nz, u.w, u.type, u.cat, u.kind]);   // for tools
  b.stats.fronts = { shops: units.length, loose, plain, kinds: kinds.join('/'), parts, cells: list.length, MB: +((parts * N * 4) / 1e6).toFixed(1), load, ms: Math.round(performance.now() - t0) }; console.log('shop fronts', JSON.stringify(b.stats.fronts));
  return true;
}
