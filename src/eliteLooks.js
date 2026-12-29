// Two more looks of the new housing complexes, after a street panorama of Bishkek (modules and shaders of sovietHouses.js):
//   1  "cream"  7-10 floors: stone ground floor, white rusticated first floor, pale plaster, beige window surrounds and quoins,
//               dark recessed balcony columns with wrought-iron rails, brown mansard roof with dormers
//   2  "tower"  9-18 floors: sand brick with a red brick field in the middle, white glazed loggias and corner oriels, open white crown
// h.look = 0 keeps the old elitka. columnOf() and farLook (GLSL) must agree.
const lin = (c) => c.map((x) => Math.pow(x, 2.2));
const at = (a, q) => a[Math.min(a.length - 1, Math.floor(q * a.length))];
const C = Object.fromEntries(Object.entries({
  white: [0.90, 0.89, 0.86], trim: [0.80, 0.69, 0.55], stone: [0.76, 0.69, 0.58], pier: [0.23, 0.17, 0.14], iron: [0.07, 0.07, 0.08], pvc: [0.93, 0.93, 0.91],
  step: [0.55, 0.54, 0.52], deck: [0.22, 0.21, 0.20], tin: [0.52, 0.53, 0.53], ac: [0.86, 0.86, 0.84], alu: [0.78, 0.79, 0.80], lamp: [0.85, 0.85, 0.80], grey: [0.66, 0.65, 0.62],
}).map(([k, v]) => [k, lin(v)]));
const LOOKS = {
  1: { cell: 3.3, fh: 3.0, fh0: 3.4, P: 0.9, parapet: 0.25, win: [1.5, 1.6], sill: 0.8, rev: 0.18, roof: 4.4 },
  2: { cell: 3.4, fh: 3.0, fh0: 3.9, P: 0.3, parapet: 1.1, win: [1.75, 1.6], sill: 0.8, rev: 0.18, roof: 3.9 },
};

// after describe() / linkUp(): only free-standing rectangular houses
export function eliteLook(h, hashN) {
  h.look = 0;
  if (h.kind === 'elit' && h.rec?.tints) { h.tint = lin(h.rec.tints[0]); h.tint2 = lin(h.rec.tints[1]); h.cass = null; }
  if (h.kind !== 'elit' || h.mates?.length || h.L < 13 || h.D > 30) return;
  const q = hashN(h.id, 301), H = (n) => hashN(h.id, n);
  h.look = h.rec?.look ? h.rec.look : h.levels <= 10 && h.levels >= 5 && h.D <= 24 && q < 0.55 ? 1 : h.levels >= 9 && h.levels <= 18 && q > 0.45 ? 2 : 0;
  if (!h.look) return;
  const S = h.S = LOOKS[h.look];
  h.cass = null;
  h.floorY = (f) => S.P + (f ? S.fh0 + (f - 1) * S.fh : 0);
  h.floorH = (f) => (f ? S.fh : S.fh0);
  h.wallTop = h.floorY(h.levels);
  h.top = h.wallTop + S.roof;
  if (h.look === 1) {
    h.tint = lin(at([[0.90, 0.83, 0.64], [0.90, 0.86, 0.76], [0.87, 0.75, 0.60]], H(302)));
    h.tint2 = C.white;
    h.roofTint = lin(at([[0.25, 0.15, 0.12], [0.25, 0.15, 0.12], [0.42, 0.20, 0.14], [0.17, 0.27, 0.22]], H(303)));
  } else [h.tint, h.tint2] = at([[[0.78, 0.67, 0.49], [0.58, 0.26, 0.17]], [[0.78, 0.67, 0.49], [0.58, 0.26, 0.17]], [[0.86, 0.80, 0.68], [0.40, 0.25, 0.18]], [[0.60, 0.29, 0.20], [0.85, 0.78, 0.63]]], H(302)).map(lin);
  if (h.rec?.tints) { [h.tint, h.tint2] = h.rec.tints.map(lin); if (h.look === 1) h.roofTint = lin([0.24, 0.17, 0.14]); }
}

const columnOf = (h, side, i, n) => {
  if (h.look === 1) {
    if (side > 1) return 'win';
    if (side === 0 && i % 10 === Math.min(4, n - 1)) return 'stair';
    return i % 5 === 2 && i < n - 1 ? 'bal' : 'win';
  }
  const a = Math.max(1, Math.floor(n * 0.3));
  if (side === 0 && i === n >> 1) return 'stair';
  if (side === 1 && (i === 0 || i === n - 1)) return 'oriel';
  return i === a - 1 || i === n - a ? 'log' : 'win';
};
const inField = (n, i) => { const a = Math.max(1, Math.floor(n * 0.3)); return i >= a && i < n - a; };

// k: the module helpers of one house (kit() in sovietHouses.js); tier 0 = close, 1 = up to 150 m
export function genLook(h, k, hashN, tier) {
  const { panel, box, hbox, quad, band, grid, fac } = k, S = h.S, wt = h.wallTop, near = tier === 0, U = 64;
  const H = (...v) => hashN(h.id, ...v), L2 = h.L / 2, D2 = h.D / 2, cream = h.look === 1;
  const shops = !cream && (h.rec?.shops || H(310) < 0.4);
  const door = (fw, x, w) => {
    const cx = x + w / 2, dy = 0.45, dh = 2.2, ph = S.P + 0.6 + S.fh0;
    panel(fw, x, -0.6, w, ph, 0.25, 5, [w / 2 - 0.75, dy + 0.6, w / 2 + 0.75, dy + 0.6 + dh], C.stone, 4);
    quad(fw, cx - 0.75, dy, -0.23, 1.5, dh, 6, C.alu, 2, 0, 0.7, 2.5, 0);
    box(fw, cx - 1.6, cx + 1.6, -0.3, dy, 0, 1.6, 7 + U, C.step);
    for (let s = 1; s < 3; s++) box(fw, cx - 1.2, cx + 1.2, -0.3, dy - s * 0.15, 1.6 + (s - 1) * 0.3, 1.6 + s * 0.3, 7 + U, C.step);
    box(fw, cx - 1.7, cx + 1.7, dy + dh + 0.25, dy + dh + 0.45, 0, 1.7, 5 + U, C.white);
    box(fw, cx - 0.1, cx + 0.1, dy + dh + 0.05, dy + dh + 0.22, 0.12, 0.3, 17, C.lamp);
  };
  const windowIn = (fw, x, y, w, fh, kind, tint, key, ww = S.win[0], wh = S.win[1], sill = S.sill) => {
    const a = w / 2 - ww / 2;
    panel(fw, x, y, w, fh, S.rev, kind, [a, sill, a + ww, sill + wh], tint, 5);
    quad(fw, x + a, y + sill, 0.02 - S.rev, ww, wh, 1, C.pvc, w, H(key, 5), H(key, 9), 3.8, sill);
    return x + a;
  };
  const ac = (fw, x, y, w, key) => { if (H(key, 2) < 0.2) box(fw, x + w / 2 + S.win[0] / 2 + 0.12, Math.min(fw.len, x + w / 2 + S.win[0] / 2 + 0.88), y + 0.5, y + 1.02, 0.03, 0.3, 11 + U, C.ac); };

  for (const fw of fac) {
    const n = Math.max(1, Math.round(fw.len / S.cell)), w = fw.len / n, long = fw.side < 2;
    for (let i = 0; i < n; i++) {
      const x = i * w, col = columnOf(h, fw.side, i, n), mid = fw.side === 1 && i === n >> 1;
      // ---------------- ground floor
      if (col === 'stair') door(fw, x, w);
      else if (shops && fw.side === 1 || cream && mid) {
        panel(fw, x, -0.6, w, S.P + 0.6 + S.fh0, 0.25, 5, [0.25, 0.7, w - 0.25, 3.45], C.stone, 4);
        quad(fw, x + 0.25, 0.1, -0.23, w - 0.5, 2.75, 6, C.alu, w, H(i, 88), 1.0, 5.0, 0.05);
        if (cream || i % 2 === 0) box(fw, x + 0.2, Math.min(fw.len, x + (cream ? 1 : 2) * w) - 0.2, 2.95, 3.6, 0, 0.12, 15, C.white, H(i, 15), 0);
        if (cream) box(fw, x + 0.2, x + w - 0.2, -0.3, 0.12, 0, 1.2, 7 + U, C.step);
      } else {
        const a = w / 2 - 0.95, y0 = S.P + 0.9;
        panel(fw, x, -0.6, w, S.P + 0.6 + S.fh0, 0.2, 5, [a, y0 + 0.6, a + 1.9, y0 + 2.4], C.stone, 4);
        quad(fw, x + a, y0, -0.18, 1.9, 1.8, 1, C.pvc, w, H(i, 5, fw.side), H(i, 9, fw.side), 3.5, 0.9);
      }
      const red = !cream && long && inField(n, i);
      for (let f = 1; f < h.levels; f++) {
        const y = h.floorY(f), key = fw.side * 100000 + f * 1000 + i, lit = H(key, 9), cur = H(key, 5);
        if (cream) {
          const white = f === 1, kd = white ? 3 : 2, t = white ? C.white : h.tint;
          if (col === 'bal') {                                  // recessed, dark, between brown piers
            panel(fw, x, y, w, S.fh, 1.2, 2, [0.3, 0, w - 0.3, S.fh - 0.25], C.pier, 4);
            quad(fw, x + 0.55, y + 0.05, -1.18, w - 1.1, 2.3, 3, C.pvc, w, cur, lit, 3.5, 0);
            box(fw, x + 0.05, x + w - 0.05, y - 0.22, y + 0.03, -0.1, 0.55, 2 + U, C.white);
            grid(fw, x + 0.12, y + 0.03, 0.5, w - 0.24, 1.0, C.iron, 6);
            grid(fw, x + 0.12, y + 0.03, 0, 0.5, 1.0, C.iron, 6, 1); grid(fw, x + w - 0.12, y + 0.03, 0, 0.5, 1.0, C.iron, 6, 1);
            continue;
          }
          const stair = col === 'stair', ww = stair ? 1.0 : S.win[0], a = windowIn(fw, x, y, w, S.fh, kd, t, key, ww);
          // beige surround: head and sill always, jambs close by
          box(fw, a - 0.16, a + ww + 0.16, y + S.sill + S.win[1], y + S.sill + S.win[1] + 0.2, 0, 0.07, 2 + U, C.trim);
          box(fw, a - 0.16, a + ww + 0.16, y + S.sill - 0.16, y + S.sill, 0, 0.09, 2 + U, C.trim);
          if (near) for (const jx of [a - 0.16, a + ww]) box(fw, jx, jx + 0.16, y + S.sill, y + S.sill + S.win[1], 0, 0.06, 2 + U, C.trim);
          if (!stair) ac(fw, x, y, w, key);
          continue;
        }
        const t = red ? h.tint2 : h.tint;
        if (col === 'oriel') {                                  // white glazed bay at the street corners
          panel(fw, x, y, w, S.fh, 0, 4, null, h.tint, 4);
          const x0 = x + 0.2, ow = w - 0.4, od = 0.9;
          quad(fw, x0, y + 0.55, od, ow, S.fh - 0.7, 7, C.pvc, ow, cur, lit, 3.5 + od, 0.9);
          quad(fw, x0, y + 0.55, 0, od, S.fh - 0.7, 7, C.pvc, od, 0.9, lit, 2, 0.9, -1);
          quad(fw, x0 + ow, y + 0.55, od, od, S.fh - 0.7, 7, C.pvc, od, 0.9, lit, 2, 0.9, 1);
          box(fw, x0 - 0.04, x0 + ow + 0.04, y - 0.15, y + 0.55, 0, od + 0.04, 2 + U, C.white);
          if (f === h.levels - 1) box(fw, x0 - 0.1, x0 + ow + 0.1, y + S.fh - 0.15, y + S.fh + 0.2, 0, od + 0.15, 2 + U, C.white);
        } else if (col === 'log') {
          panel(fw, x, y, w, S.fh, 0.9, 4, [0.15, 0.1, w - 0.15, S.fh - 0.25], t, 4);
          if (near) quad(fw, x + 0.4, y + 0.1, -0.88, w - 0.8, 2.2, 3, C.pvc, w, cur, lit, 3.5, 0);
          box(fw, x + 0.15, x + w - 0.15, y + 0.1, y + 0.75, -0.14, -0.05, 2 + U, C.white);
          quad(fw, x + 0.15, y + 0.75, -0.08, w - 0.3, S.fh - 1.0, 7, C.pvc, w - 0.3, 0.98, lit, 0.85, 0.8);
        } else {
          const st = col === 'stair', ww = st ? 1.1 : S.win[0], a = windowIn(fw, x, y, w, S.fh, 4, t, key, ww);
          if (near) box(fw, a - 0.08, a + ww + 0.08, y + S.sill - 0.09, y + S.sill, 0, 0.07, 2 + U, C.white);
          if (!st) ac(fw, x, y, w, key);
        }
      }
      if (!cream) panel(fw, x, wt, w, S.parapet + (red ? 0.9 : 0), 0.25, 4, null, red ? h.tint2 : h.tint, 4);
      else if (long && col === 'bal') {                        // piers through all floors, a dormer above
        for (const px of [x - 0.05, x + w - 0.35]) box(fw, px, px + 0.4, h.floorY(1), wt - 0.3, 0, 0.3, 2 + U, C.pier);
        box(fw, x + 0.45, x + w - 0.45, wt + 0.5, wt + 2.75, -2.4, -0.45, 2 + U, h.tint);
        box(fw, x + 0.25, x + w - 0.25, wt + 2.75, wt + 2.95, -2.6, -0.2, 10 + U, h.roofTint);
        quad(fw, x + w / 2 - 0.75, wt + 0.95, -0.44, 1.5, 1.5, 1, C.pvc, w, H(i, 5, 7), H(i, 9, 7), 3, 0.9);
      }
    }
    if (cream) {                                               // quoins on the corners
      for (const qx of [0, fw.len - 0.6]) box(fw, qx, qx + 0.6, h.floorY(2), wt - 0.3, 0, 0.08, 3 + U, C.trim);
    } else if (long) {                                         // open crown: posts and a wide slab over the edge
      for (let i = 0; i <= n; i += 2) { const px = Math.min(fw.len - 0.45, i * w); box(fw, px, px + 0.45, wt + S.parapet, wt + 3.4, -0.5, -0.05, 2 + U, C.white); }
      box(fw, -0.4, fw.len + 0.4, wt + 3.4, wt + S.roof, -3.2, 0.5, 2 + U, C.white);
    }
  }
  if (cream) {
    band(h.floorY(1) - 0.25, h.floorY(1) + 0.02, 0.2, 0.05, 2 + U, C.trim);
    band(h.floorY(2) - 0.12, h.floorY(2) + 0.12, 0.14, 0.05, 2 + U, C.trim);
    band(wt - 0.35, wt, 0.22, 0.05, 2 + U, C.white);
    band(wt, wt + S.parapet, 0.42, 0.05, 2 + U, C.white);
    return;
  }
  band(h.floorY(1) - 0.2, h.floorY(1) + 0.1, 0.12, 0.05, 2 + U, C.white);
  band(wt - 0.12, wt + 0.12, 0.12, 0.05, 2 + U, C.white);
  hbox(-L2 + 0.05, L2 - 0.05, wt - 0.2, wt + 0.12, -D2 + 0.05, D2 - 0.05, 9 + U, C.deck);
  hbox(-L2 * 0.45, L2 * 0.45, wt, wt + 3.2, -D2 * 0.45, D2 * 0.45, 2 + U, C.grey);
}

// mansard: four steep slopes and a nearly flat top; tri(a, b, c) takes points in house space
export function mansard(h, tri) {
  const a = h.L / 2 + 0.45, b = h.D / 2 + 0.45, y0 = h.wallTop + h.S.parapet, y1 = h.wallTop + h.S.roof - 0.3, i = 2.1;
  const ring = (y, k) => [[-a + k, y, b - k], [a - k, y, b - k], [a - k, y, -b + k], [-a + k, y, -b + k]];
  const c = ring(y0, 0), t = ring(y1, i), r = ring(y1 + 0.3, Math.min(a, b) - 0.3);
  for (const [p, q] of [[c, t], [t, r]]) for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; tri(p[k], p[m], q[m]); tri(p[k], q[m], q[k]); }
  tri(r[0], r[1], r[2]); tri(r[0], r[2], r[3]);
  tri(c[0], c[2], c[1]); tri(c[0], c[3], c[2]);
}

// the same houses on one quad per facade: types 9 (cream) and 10 (tower)
export const FAR_LOOK = /* glsl */ `
void sovFarLook(int type, int flags, out vec3 alb, out float rough, out vec3 emis) {
  float seed = vF2.y, cw = vF0.x, fh = vF0.y, P = vF0.z, n = floor(vF0.w / 32.0 + 0.001), lv = vF0.w - n * 32.0, fh0 = vF2.w;
  int ac = int(vF3.a + 0.5);
  vec3 tint = vF3.rgb, t2 = vec3(float(ac >> 10), float((ac >> 5) & 31), float(ac & 31)) / 31.0;
  vec3 white = vec3(0.79, 0.77, 0.72), trim = vec3(0.61, 0.44, 0.27), stone = vec3(0.55, 0.44, 0.30), avg = tint;
  float yy = vQm.y - P, fl = yy < fh0 ? 0.0 : 1.0 + floor((yy - fh0) / fh), ci = clamp(floor(vQm.x / cw), 0.0, n - 1.0);
  vec2 cp = vec2(vQm.x - ci * cw, yy < fh0 ? yy : yy - fh0 - (fl - 1.0) * fh);
  bool yard = flags == 1, street = flags == 2, lng = yard || street;
  float h1 = h21(vec2(ci, fl) + seed * 19.0), win = 0.0, fr = 0.0;
  vec4 wr = vF1;
  vec3 col = tint;
  emis = vec3(0.0); rough = 0.85;
  if (type == 9) {
    bool bal = lng && mod(ci, 5.0) == 2.0 && ci < n - 1.0 && !(yard && mod(ci, 10.0) == min(4.0, n - 1.0));
    if (fl < 1.5) col = white;
    if (vQm.x < 0.6 || vQm.x > cw * n - 0.6) col = fl < 1.5 ? white : trim;
    if (bal && fl > 0.5) {
      col = vec3(0.045, 0.03, 0.022);
      if (cp.y < 0.05 || cp.y > fh - 0.2) col = white; else win = inRect(cp, vec4(0.6, 0.9, cw - 0.6, 2.3));
      avg = mix(tint, vec3(0.05), 0.5);
    } else if (fl > 0.5) { win = inRect(cp, wr); fr = inRect(cp, wr + vec4(-0.16, -0.16, 0.16, 0.2)); if (fr > 0.5) col = trim; }
    if (fl > 0.5 && fl < 2.5 && cp.y < 0.14) col = trim;
  } else {
    float a = max(1.0, floor(n * 0.3));
    bool red = lng && ci >= a && ci < n - a, ori = street && (ci < 0.5 || ci > n - 1.5);
    bool lg = ori || ((ci == a - 1.0 || ci == n - a) && !(yard && ci == floor(n * 0.5)));
    if (red) { col = t2; avg = t2; }
    if (lg && fl > 0.5) { if (inRect(cp, vec4(0.15, 0.0, cw - 0.15, 0.7)) > 0.5) col = white; win = inRect(cp, vec4(0.2, 0.7, cw - 0.2, fh - 0.25)); if (win > 0.5 && fract(cp.x / (cw * 0.25)) < 0.12) { win = 0.0; col = white; } avg = mix(tint, white, 0.4); }
    else if (fl > 0.5) win = inRect(cp, wr);
  }
  if (fl < 0.5) { col = stone; win = inRect(cp, vec4(cw * 0.5 - 0.95, 0.9, cw * 0.5 + 0.95, 2.7)); }
  if (fl > lv - 0.5) { col = type == 9 ? white : col; win = 0.0; }
  col *= 0.92 + 0.14 * fbm(vQm * 0.15 + seed * 7.0);
  if (win > 0.5) {
    col = mix(vec3(0.03), vec3(0.2, 0.2, 0.19), step(0.45, h21(vec2(ci * 3.0, fl) + seed)));
    if (abs(cp.x - cw * 0.5) < 0.05) col = vec3(0.75);
    rough = 0.1;
    emis = step(h1, 0.3) * uNight * vec3(1.0, 0.7, 0.4) * 0.6;
  }
  vec2 px = fwidth(vQm);
  float fw = smoothstep(0.16, 0.36, length(px) / cw), lw;
  vec3 fcol = farWall(vec2(vQm.x, yy - fh0), px, cw, fh, wr, (lv - 1.0) * fh + (type == 9 ? 0.6 : 1.4), avg, seed, false, lw);
  if (yy < 0.0) fcol = col;
  alb = mix(col, fcol, fw);
  rough = mix(rough, 0.8, fw);
  emis = mix(emis, lw * farLit(vec2(ci, fl), seed, px, cw) * uNight * vec3(1.0, 0.7, 0.4) * 0.6, fw) + farFill(alb, length(vViewPosition), uNight);
}
`;
