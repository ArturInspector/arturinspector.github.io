import { makeRng } from './config.js';

// Module worker: everything the yard relief (winterYard.js) needs that is not shading, for one square window of the world.
// Distances (metres) to kerbs, walls, parked cars and driven ground, plus canvas-drawn tyre tracks and footprints. Every track is
// seeded by its own position, so windows that overlap draw the same thing. Workers see no import map: do not import three here.
let src = null, roads = null;

// exact euclidean distance to the set (Felzenszwalb), metres
function edt(inside, n, cell) {
  const INF = 1e12, f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) g[i] = inside[i] ? 0 : INF;
  const pass = (o, st) => {
    for (let i = 0; i < n; i++) f[i] = g[o + i * st];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k] && k > 0) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      v[++k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; g[o + q * st] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < n; x++) pass(x, n);
  for (let y = 0; y < n; y++) pass(y * n, 1);
  return g.map((d) => Math.min(20, Math.sqrt(d) * cell));
}

const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
// float -> half, enough for |v| < 65504 (distances here are 0..20)
function half(x) {
  F32[0] = x; const u = U32[0], s = (u >>> 16) & 0x8000, e = ((u >>> 23) & 255) - 112;
  return e <= 0 ? s : s | (e << 10) | ((u >>> 13) & 0x3ff);
}

const seed = (x, z) => makeRng((Math.imul(Math.round(x * 10), 73856093) ^ Math.imul(Math.round(z * 10), 19349663)) >>> 0);
const gauss = (r) => (r.next() + r.next() + r.next() - 1.5) / 0.75;

// polyline -> corner-cut points every 0.35 m with normals
function smooth(p) {
  for (let r = 0; r < 3; r++) p = p.flatMap((q, i) => (i + 1 < p.length ? [[q[0] * 0.75 + p[i + 1][0] * 0.25, q[1] * 0.75 + p[i + 1][1] * 0.25], [q[0] * 0.25 + p[i + 1][0] * 0.75, q[1] * 0.25 + p[i + 1][1] * 0.75]] : []));
  const o = [p[0]]; let acc = 0;
  for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); let t = 0.35 - acc; for (; t < l; t += 0.35) o.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t / l, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t / l]); acc = l - (t - 0.35); }
  return o.map((q, i) => { const a = o[Math.max(0, i - 1)], b = o[Math.min(o.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0], q[1], -(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
}
const box = (p) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of p) { if (x < a) a = x; if (x > c) c = x; if (z < b) b = z; if (z > d) d = z; } return [a, b, c, d]; };

function init(s, r) {
  const A = s.asia, inA = ([x, z]) => x > A.rect[0] && z > A.rect[1] && x < A.rect[0] + A.rect[2] && z < A.rect[1] + A.rect[2];
  roads = { main: r.main.map(([w, p]) => ({ w, p, b: box(p) })), yard: A.roads.map(([w, p]) => ({ w, p, n: 30 })) };
  // by the shop the tracks follow the hand-laid lines, so the map's own ones stop at that square
  for (const [w, p] of r.yard) {
    let run = [];
    const flush = () => { if (run.length > 8) roads.yard.push({ w, line: run, n: w > 1 ? 24 : 18 }); run = []; };
    for (const q of smooth(p)) { if (inA(q)) flush(); else run.push(q); }
    flush();
  }
  for (const l of roads.yard) { l.line ??= smooth(l.p); l.b = box(l.line); }
  src = s;
  for (const k of ['blocks', 'walls']) src[k] = s[k].map((q) => ({ ...q, b: box(q.outer) }));
  src.quarters = s.quarters.map((q) => ({ q, b: box(q) }));
  src.peds = s.peds.map((q) => ({ q, b: box(q) }));
}

function fields(RX, RZ, RS, M, N) {
  const near = (b, m) => b[2] > RX - m && b[0] < RX + RS + m && b[3] > RZ - m && b[1] < RZ + RS + m, at = (p, m) => p[0] > RX - m && p[0] < RX + RS + m && p[1] > RZ - m && p[1] < RZ + RS + m;
  const cell = RS / M, k = M / RS, A = src.asia, lanes = roads.yard.filter((l) => near(l.b, 5));
  const cv = new OffscreenCanvas(M, M), g = cv.getContext('2d', { willReadFrequently: true });
  g.lineJoin = g.lineCap = 'round';
  const read = (draw) => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, M, M); g.setTransform(k, 0, 0, k, -RX * k, -RZ * k); g.fillStyle = g.strokeStyle = '#fff'; g.beginPath(); draw();
    const p = g.getImageData(0, 0, M, M).data, o = new Uint8Array(M * M); for (let i = 0; i < o.length; i++) o[i] = p[i * 4] > 127 ? 1 : 0; return o;
  };
  const ring = (r) => { r.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); }, open = (r) => r.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
  const stamp = (x, z, a, w, l) => { const c = Math.cos(a), s = Math.sin(a); ring([[-w, -l], [w, -l], [w, l], [-w, l]].map(([u, v]) => [x + u * c + v * s, z - u * s + v * c])); };
  const block = read(() => { for (const b of src.blocks) if (near(b.b, 0)) { ring(b.outer); for (const h of b.holes || []) ring(h); } g.fill('evenodd'); });
  const wall = read(() => { for (const b of src.walls) if (near(b.b, 0)) ring(b.outer); g.fill(); });
  const parked = src.parked.filter((p) => at(p, 8)), cars = read(() => { for (const [x, z, a] of parked) stamp(x, z, a, 0.85, 2.1); g.fill(); });
  // the nearest wheel path of every parked car
  const way = parked.map(([x, z]) => { let b = null, bd = 196; for (const { line, b: q } of lanes) { if (x < q[0] - 14 || x > q[2] + 14 || z < q[1] - 14 || z > q[3] + 14) continue; line.forEach((c, i) => { const e = (c[0] - x) ** 2 + (c[1] - z) ** 2; if (e < bd) { bd = e; b = [line, i]; } }); } return b; });
  // aprons: laid by hand near the shop; elsewhere whatever people drove over to park on the lawn
  const hard = read(() => {
    for (const p of A.hard) ring(p);
    for (const [x, z, a, w] of src.lots) if (at([x, z], 20)) stamp(x + Math.sin(a) * 0.3, z + Math.cos(a) * 0.3, a, w / 2 + 0.25, 3.1);       // rows of bays (yardPlan.js)
    g.fill(); g.lineWidth = 2.7; g.beginPath();
    parked.forEach(([x, z, a], i) => {
      const u = Math.floor((x - RX) * k), v = Math.floor((z - RZ) * k);
      if (!way[i] || u < 0 || v < 0 || u >= M || v >= M || !block[v * M + u]) return;
      const c = way[i][0][way[i][1]], f = Math.sin(a) * (c[0] - x) + Math.cos(a) * (c[1] - z) > 0 ? 1 : -1;
      open([[x - Math.sin(a) * 1.3 * f, z - Math.cos(a) * 1.3 * f], [x + Math.sin(a) * 2.6 * f, z + Math.cos(a) * 2.6 * f], [c[0], c[1]]]);
    });
    g.stroke();
  });
  // where the relief lives: the microdistricts without their main streets
  const zone = read(() => {
    // the outlines in OSM stop short of the streets around: go on to them
    g.lineWidth = 70; for (const { q, b } of src.quarters) if (near(b, 40)) { g.beginPath(); ring(q); g.fill(); g.stroke(); }
    g.strokeStyle = '#000'; for (const { w, p, b } of roads.main) if (near(b, w)) { g.lineWidth = w * 2; g.beginPath(); open(p); g.stroke(); }
    g.fillStyle = '#fff'; g.fillRect(A.rect[0], A.rect[1], A.rect[2], A.rect[2]);
    g.lineWidth = 2.6; g.lineCap = 'butt'; g.beginPath(); open(src.aryk); g.stroke(); g.lineCap = 'round';
    g.fillStyle = '#000'; for (const p of A.flat || []) { g.beginPath(); ring(p); g.fill(); }       // paved squares (dk.js)
  });
  // open ground that nobody drives on is no mud: off the blocks the relief keeps to the driveways, and to the square by the shop
  const drive = read(() => { g.lineWidth = 11; for (const l of lanes) { g.beginPath(); open(l.line); g.stroke(); }
    const [X, Z, S] = A.rect, r = [], cut = (t) => 4.5 + 3 * Math.sin(t * 0.21) + 1.5 * Math.sin(t * 0.53 + 1);   // a ragged edge instead of the square's own
    for (let t = 6; t < S - 6; t += 2) r.push([X + t, Z + cut(t)]);
    for (let t = 6; t < S - 6; t += 2) r.push([X + S - cut(t + 40), Z + t]);
    for (let t = S - 6; t > 6; t -= 2) r.push([X + t, Z + S - cut(t + 80)]);
    for (let t = S - 6; t > 6; t -= 2) r.push([X + cut(t + 120), Z + t]);
    g.beginPath(); ring(r); g.fill(); });
  for (let i = 0; i < zone.length; i++) if (!block[i] && !drive[i]) zone[i] = 0;
  const tree = read(() => { for (const [x, z] of src.trees) if (at([x, z], 2)) { g.moveTo(x, z); g.arc(x, z, 0.1, 0, 7); g.rect(x - cell / 2, z - cell / 2, cell, cell); } g.fill(); });
  const inv = (a) => a.map((v) => 1 - v), E = (a) => edt(a, M, cell), driven = block.map((v, i) => ((!v || hard[i]) && !wall[i] ? 1 : 0));
  const a = E(block), b = E(inv(block)), w = E(wall), c = E(cars), e = E(driven), f = E(inv(driven)), zi = E(inv(zone)), zo = E(zone), t = E(tree);
  const dist = new Uint16Array(M * M * 4), mask = new Uint8Array(M * M * 4);
  for (let i = 0; i < M * M; i++) {
    const j = i * 4;
    dist[j] = half(a[i] - b[i]); dist[j + 1] = half(w[i]); dist[j + 2] = half(c[i]); dist[j + 3] = half(f[i] - e[i]);
    // r: grass may stand here, g: 0.5 at the border of the relief, 4 m wide, b: metres to a trunk / 1.6
    mask[j] = hard[i] ? 0 : 255; mask[j + 1] = Math.max(0, Math.min(255, 127.5 + (zi[i] - zo[i] + wob(RX + (i % M) * cell, RZ + Math.floor(i / M) * cell)) * 63.75)); mask[j + 2] = Math.min(255, t[i] * 159); mask[j + 3] = 255;
  }
  return { dist, mask, tracks: tracks(RX, RZ, RS, N, lanes, parked, way, near, at) };
}

// R tyre tracks, G footprints
// the border of the mud is not a ruler line
const wob = (x, z) => 0.55 * Math.sin(x * 0.9 + 1.7 * Math.sin(z * 0.61)) + 0.4 * Math.sin(z * 1.7 + 1.3 * Math.sin(x * 1.13)) + 0.2 * Math.sin(x * 4.1 + z * 3.3);

function tracks(RX, RZ, RS, N, lanes, parked, way, near, at) {
  const cv = new OffscreenCanvas(N, N), g = cv.getContext('2d', { alpha: false, willReadFrequently: true }), k = N / RS;
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.setTransform(k, 0, 0, k, -RX * k, -RZ * k); g.globalCompositeOperation = 'lighter'; g.lineCap = 'butt'; g.lineJoin = 'round';
  const pass = (r, line, off, al) => {
    const ph = r.next() * 9, am = 0.12 + r.next() * 0.3;
    for (const s of [-0.76, 0.76]) {
      g.strokeStyle = `rgba(255,0,0,${al})`; g.lineWidth = 0.19 + r.next() * 0.05; g.beginPath(); let pen = false;
      for (let i = 0; i < line.length; i++) { const q = line[i]; if (!at(q, 3)) { pen = false; continue; } const o = off + s + Math.sin(i * 0.045 + ph) * am; g[pen ? 'lineTo' : 'moveTo'](q[0] + q[2] * o, q[1] + q[3] * o); pen = true; }
      g.stroke();
    }
  };
  for (const { w, line, n } of lanes) { const r = seed(line[0][0], line[0][1]); for (let i = 0; i < n; i++) pass(r, line, (i % 2 ? 1 : -1) * w + gauss(r) * 0.42, 0.10 + r.next() * 0.22); }
  parked.forEach(([x, z, a], j) => {                  // the way each car came in
    if (!way[j]) return;
    const r = seed(x, z), [l, i] = way[j], far = l[Math.max(0, Math.min(l.length - 1, i + (r.next() < 0.5 ? 24 : -24)))], f = Math.sin(a) * (l[i][0] - x) + Math.cos(a) * (l[i][1] - z) > 0 ? 1 : -1;
    for (let q = 0; q < 3; q++) pass(r, smooth([[far[0], far[1]], [l[i][0] + gauss(r) * 0.5, l[i][1] + gauss(r) * 0.5], [x + Math.sin(a) * 2.4 * f, z + Math.cos(a) * 2.4 * f], [x, z]]), gauss(r) * 0.12, 0.3);
  });
  const walk = (r, l, wob) => {
    const rev = r.next() < 0.5 ? -1 : 1, ph = r.next() * 9;
    for (let i = 0; i < l.length; i += 2) {
      const [x, z, nx, nz] = l[i], j0 = gauss(r), j1 = gauss(r), al = 0.55 + r.next() * 0.4; if (!at(l[i], 1)) continue;
      const o = wob + Math.sin(i * 0.03 + ph) * 0.25 + (i % 4 ? 0.1 : -0.1), px = x + nx * o + j0 * 0.04, pz = z + nz * o + j1 * 0.04, an = Math.atan2(-nx * rev, nz * rev), c = Math.cos(an), s = Math.sin(an);
      g.fillStyle = `rgba(0,255,0,${al})`; g.beginPath(); g.ellipse(px + 0.05 * c, pz + 0.05 * s, 0.09, 0.052, an, 0, 7); g.ellipse(px - 0.1 * c, pz - 0.1 * s, 0.05, 0.04, an, 0, 7); g.fill();
    }
  };
  for (const { q, b } of src.peds) if (near(b, 2)) { const r = seed(q[0][0], q[0][1]), l = smooth(q); for (let i = 0; i < 14; i++) walk(r, l, gauss(r) * 0.6); }
  for (const [n, p] of src.asia.walks) if (near(box(p), 2)) { const r = seed(p[0][0], p[0][1]), l = smooth(p); for (let i = 0; i < n; i++) walk(r, l, gauss(r) * 0.45); }
  // lone walkers, one per 13 m square of the world
  for (let i = Math.floor(RX / 13) - 2; i <= (RX + RS) / 13 + 1; i++) for (let j = Math.floor(RZ / 13) - 2; j <= (RZ + RS) / 13 + 1; j++) {
    const r = seed(i * 13, j * 13), x = (i + r.next()) * 13, z = (j + r.next()) * 13, a = r.next() * 6.28;
    walk(r, smooth([[x, z], [x + Math.cos(a) * 9, z + Math.sin(a) * 9], [x + Math.cos(a + 0.5) * 20, z + Math.sin(a + 0.5) * 20]]), 0);
  }
  // two bytes a texel: the picture itself would stall the page for half a second on its way to the GPU
  const out = new Uint8Array(N * N * 2), H = 256;
  for (let y = 0; y < N; y += H) { const d = g.getImageData(0, y, N, H).data; for (let i = 0, o = y * N * 2; i < d.length; i += 4) { out[o++] = d[i]; out[o++] = d[i + 1]; } }
  return out;
}

let ready = null;
self.onmessage = async ({ data: m }) => {
  if (m.src) { ready = fetch('/web-assets/uptown/yard_roads.json').then((r) => { if (!r.ok) throw new Error(`yard_roads: HTTP ${r.status}`); return r.json(); }).then((r) => init(m.src, r)); return; }
  try {
    await ready; const t = performance.now(), o = fields(m.x, m.z, m.S, m.M, m.N);
    self.postMessage({ id: m.id, ms: Math.round(performance.now() - t), ...o }, [o.dist.buffer, o.mask.buffer, o.tracks.buffer]);
  } catch (e) { self.postMessage({ id: m.id, error: String(e?.stack || e) }); }
};
