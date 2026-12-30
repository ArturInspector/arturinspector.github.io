import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SIDEWALK_Y } from './config.js';
import { rnd, Near } from './dressing.js';
import { pack, KINDS } from './greenery.js';

// Lays out the greenery of the streets once, for green.bin.gz (?green=new, then window.__plant()). It walks along the kerb of every
// street, measures the strip of earth between the kerb and the pavement, and decides what stands there: a ditch near the kerb with
// bridges over it, a row of trees behind, bushes by the pavement, weeds along the fences. Then the lawns along the footpaths.
const ROOT = '/web-assets/uptown/', STEP = 3, PI = Math.PI;
async function maps(up) {   // the ground maps of the quarters as bytes: the graphics card unpacks them, a 2D canvas would spoil the colour under alpha
  const [nx, nz, w, h] = up.zones, [x0, z0] = up.rect, r = new THREE.WebGLRenderer({ antialias: false }), L = new THREE.TextureLoader(), out = {};
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) for (const kind of ['splat', 'aux']) {
    const t = await L.loadAsync(`${ROOT}${kind}_${i}${j}.png`); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter;
    const W = t.image.width, H = t.image.height, rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }), px = new Uint8Array(W * H * 4);
    const q = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, toneMapped: false, uniforms: { t: { value: t } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, v); }' }));
    q.material.blending = THREE.NoBlending; r.setRenderTarget(rt); q.render(r); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); rt.dispose(); t.dispose(); q.dispose(); out[`${kind}${i}${j}`] = { px, W, H };
  }
  r.dispose(); r.forceContextLoss();
  return (kind, x, z) => { const i = Math.floor((x - x0) / w), j = Math.floor((z - z0) / h), m = out[`${kind}${i}${j}`]; if (!m) return null; const o = (Math.min(m.H - 1, Math.floor((z - z0 - j * h) / h * m.H)) * m.W + Math.min(m.W - 1, Math.floor((x - x0 - i * w) / w * m.W))) * 4; return [m.px[o], m.px[o + 1], m.px[o + 2], m.px[o + 3]]; };
}

export async function plant(dr) {
  const t0 = performance.now(), up = await fetch(`${ROOT}uptown.json.gz`).then((r) => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()), at = await maps(up);
  const { data: d, physics: ph, taken, path, cross, paved } = dr, L = Object.fromEntries(KINDS.map((k) => [k, []])), tree = new Near(12), mine = new Near(4), wet = new Near(4), cars = new Near(8), yard = new Near(20);
  for (const [x, z] of up.trees) tree.add(x, z); for (const [x, z] of up.parked) cars.add(x, z, 2.4); for (const [x, z, , k] of up.yards) yard.add(x, z, [7.6, 12.6, 4.2, 2.8, 3.4][k]);
  const soil = (x, z) => { const s = at('splat', x, z); return Boolean(s) && s[1] > 90 && s[0] < 70 && s[2] < 80 && paved(x, z); }, hit = (x, z, r) => ph.resolveCircle(x, z, r, SIDEWALK_Y).hit;
  const free = (x, z, r, way = 0.5) => soil(x, z) && !taken.any(x, z, r) && !path.any(x, z, r + way) && !cars.any(x, z, r) && !yard.any(x, z, r) && !hit(x, z, r);
  const put = (k, x, z, a, size, kind = 0, r = 0.5) => { L[k].push([x, z, a, size, kind]); mine.add(x, z, r); };
  const grow = (x, z, h) => { L.tree.push([x, z, 0, h]); tree.add(x, z); mine.add(x, z, 0.5); };
  for (const [li, l] of (d.lanes || []).entries()) {
    if (l.gorge || !l.pts || l.pts.length < 2 || /link/.test(l.hw)) continue;
    // the lane in steps of three metres, with the kerb to its right
    const P = []; let run = 0, s = 1.5; for (let i = 1; i < l.pts.length; i++) { const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], n = Math.hypot(bx - ax, bz - az); if (n < 0.01) continue; const ux = (bx - ax) / n, uz = (bz - az) / n; for (; s < run + n; s += STEP) P.push({ x: ax + ux * (s - run), z: az + uz * (s - run), rx: -uz, rz: ux }); run += n; }
    if (P.length < 3) continue;
    for (const p of P) { let o = 0; for (let t = 1.5; t < 5; t += 0.4) if (paved(p.x + p.rx * t, p.z + p.rz * t)) { o = t; break; } if (o) while (o > 1 && paved(p.x + p.rx * (o - 0.04), p.z + p.rz * (o - 0.04))) o -= 0.04; p.o = o; }
    const O = P.map((p) => p.o); P.forEach((p, i) => { const w = O.slice(Math.max(0, i - 2), i + 3).filter(Boolean).sort((a, b) => a - b); p.o = p.o && w.length ? w[w.length >> 1] : 0; });
    for (let n = 0; n < 3; n++) { const M = P.map((p) => p.o); P.forEach((p, i) => { if (!M[i]) return; const w = [M[i - 1], M[i], M[i], M[i + 1]].filter((v) => v && Math.abs(v - M[i]) < 0.35); p.o = w.reduce((a, b) => a + b, 0) / w.length; }); }   // the line of the kerb, without the steps of the measuring
    const pt = (p, w) => [p.x + p.rx * (p.o + w), p.z + p.rz * (p.o + w)], home = /residential|living|unclassified/.test(l.hw), road = (l.road || li) % 9973, hush = home ? 0.62 : 0.45;
    for (const p of P) { p.w0 = p.w1 = 0; if (!p.o) continue; let w = 0.2; while (w < 2.2 && !soil(...pt(p, w))) w += 0.2; if (w >= 2.2) continue; p.w0 = w; while (w < 11 && soil(...pt(p, w)) && !hit(...pt(p, w), 0.12)) w += 0.25; p.w1 = w; p.wall = w < 11 && hit(...pt(p, w), 0.12); }
    // the ditch keeps to one line along the street: the one with the fewest things in its way
    const okay = P.map(() => null), lineAt = (w) => { let n = 0; const r = P.map((p, i) => { const q = P[i + 1]; if (!q || !p.w1 || !q.w1 || Math.abs(p.o - q.o) > 0.3 || w < p.w0 + 0.25 || w > p.w1 - 0.5) return null; const a = pt(p, w), b = pt(q, w), len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 2.75 || len > 3.12) return null; for (let k = 0; k <= 4; k++) { const x = a[0] + (b[0] - a[0]) * k / 4, z = a[1] + (b[1] - a[1]) * k / 4; if (!soil(x, z) || cross.any(x, z, -2.5) || taken.any(x, z, 0.4) || cars.any(x, z, -1.0) || yard.any(x, z, 0.4) || hit(x, z, 0.38) || (k % 4 === 2 && wet.any(x, z, 1.4))) return null; } n++; return [a, b]; }); return [n, r]; };
    let best = [0, okay], line = 0; for (const w of [0.85, 1.15, 0.6, 1.5, 1.9, 2.4, 2.9, 3.4]) { const r = lineAt(w); if (r[0] > best[0] * 1.15) { best = r; line = w; } }
    const flows = rnd(road, 3) < hush ? 'water' : 'dry', T = best[1]; for (let i = 0; i < T.length; i++) if (T[i]) { let j = i; while (T[j + 1]) j++; if (j - i < 2) for (let k = i; k <= j; k++) T[k] = null; i = j; }
    if (rnd(road, 11) > 0.9) T.fill(null);   // here and there it is under the ground
    let since = 9 * rnd(li, 2); T.forEach((q, i) => { if (!q) return; const [a, b] = q, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); L[flows].push([x, z, yaw, 100]); wet.add(x, z); since -= STEP; if (since < 0 || path.any(x, z, 0.9)) { since = (home ? 13 : 24) * (0.7 + 0.8 * rnd(li, i)); L.slab.push([x + (rnd(i, li) - 0.5) * 1.6 * (b[0] - a[0]) / 3, z + (rnd(i, li) - 0.5) * 1.6 * (b[1] - a[1]) / 3, yaw, 100, home && rnd(li, i * 3) < 0.45 ? 1 : 0]); mine.add(x, z, 0.5); } });
    const onAryk = (x, z, r) => wet.any(x, z, 1.35 + r) && best[1].some((q) => q && Math.abs((q[0][0] + q[1][0]) / 2 - x) < 3 && Math.abs((q[0][1] + q[1][1]) / 2 - z) < 3 && dist(x, z, q) < r + 0.4);
    // trees behind it, a bush row by the pavement, weeds at the walls
    let next = STEP * 2 * rnd(li, 7), row = 0, rest = 12 * rnd(li, 9), kind = null;
    P.forEach((p, i) => {
      if (!p.w1) return; const deep = p.w1 - p.w0, wa = T[i] || T[i - 1] ? line : 0; next -= STEP; rest -= STEP;
      if (next < 0 && deep > 1.3) for (const w of [wa ? wa + 0.95 : p.w0 + 0.9, wa ? wa + 1.5 : p.w0 + 1.4]) { const [x, z] = pt(p, w); if (w > p.w1 - 0.35 || tree.any(x, z, 5.6) || cross.any(x, z, -1) || !free(x, z, 0.4, 0.3) || hit(x, z, 1.9) || onAryk(x, z, 0.12)) continue; grow(x, z, (home ? 7 : 9) + 6 * rnd(x, z)); next = 6.2 + 4.5 * rnd(li, i); break; }
      if (rest < 0) { row = rnd(li, i + 40) < 0.62 ? 4 + Math.floor(rnd(i, li) * 7) : 0; kind = ['spirea', 'rose', 'spirea', 'lilac', 'wild'][Math.floor(rnd(i * 3, li) * 5)]; if (home && kind === 'rose' && rnd(li, i) < 0.5) kind = 'wild'; rest = row * STEP + 9 + 24 * rnd(li, i + 5); }
      if (row > 0) { row--; const gap = { spirea: 1.2, rose: 1.0, lilac: 2.4, wild: 1.9 }[kind], r = { spirea: 0.55, rose: 0.45, lilac: 0.8, wild: 0.65 }[kind], w = Math.max(p.w1 - r - 0.25, wa + 0.9 + r); if (w + r < p.w1 + 0.1 && deep > 1.7) for (let k = 0; k * gap < STEP; k++) { const j = (rnd(i * 7 + k, li) - 0.5) * 0.3, x = pt(p, w + j)[0] + p.rz * k * gap, z = pt(p, w + j)[1] - p.rx * k * gap; if (free(x, z, r, 0.15) && !mine.any(x, z, r * 0.6) && !cross.any(x, z, -2) && !onAryk(x, z, r * 0.8) && !tree.any(x, z, 0.8)) put(kind, x, z, rnd(x, z) * 6.28, 78 + 40 * rnd(z, x), 0, r * 0.6); } }
      if (p.wall && p.w1 < 10) for (let k = 0; k < 3; k++) if (rnd(i * 5 + k, li + 3) < (home ? 0.5 : 0.28)) { const w = p.w1 - 0.12 - 0.3 * rnd(k, i), x = pt(p, w)[0] + p.rz * k, z = pt(p, w)[1] - p.rx * k; if (soil(x, z) && !taken.any(x, z, 0.1) && !mine.any(x, z, 0.2) && !path.any(x, z, 0.4)) put(rnd(x, z) < 0.55 ? 'grass' : 'weed', x, z, rnd(z, x) * 6.28, 80 + 70 * rnd(x, k), 0, 0.12); }
      if (deep > 0.8 && rnd(i, li * 3 + 1) < 0.5) { const w = p.w0 + 0.1 + (deep - 0.2) * rnd(li, i * 11), [x, z] = pt(p, w); if (!taken.any(x, z, 0.1) && !mine.any(x, z, 0.3) && !onAryk(x, z, 0.1) && !path.any(x, z, 0.5) && !cross.any(x, z, -4)) put(rnd(x, z) < 0.6 ? 'grass' : 'weed', x, z, rnd(z, x) * 6.28, 70 + 60 * rnd(x, 3), 0, 0.12); }
    });
    if (li % 40 === 0) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  }
  for (const [li, l] of (d.ped_paths || []).entries()) {
    if (l.low) continue; let run = 0, s = 6 * rnd(li, 8), n = 0;
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue; const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (; s < run + len; s += 7 * (0.6 + 0.8 * rnd(li, n))) for (const sd of [-1, 1]) {
        n++; const o = 1.7 + 11 * rnd(n, li) ** 1.4, X = ax + ux * (s - run) - uz * sd * o, Z = az + uz * (s - run) + ux * sd * o, dice = rnd(X * 0.7, Z * 0.3); if (!free(X, Z, 0.7, 0.8) || mine.any(X, Z, 1.6)) continue;
        if (dice < 0.30 && !tree.any(X, Z, 7) && !hit(X, Z, 2.4)) { grow(X, Z, 7 + 8 * rnd(X, Z)); continue; }
        if (dice < 0.52) { const k = ['wild', 'lilac', 'spirea', 'wild', 'lilac'][Math.floor(rnd(Z, X) * 5)], m = k === 'lilac' ? 1 + Math.floor(rnd(X, 3) * 2) : 2 + Math.floor(rnd(X, 3) * 3); for (let j = 0; j < m; j++) { const a = j * 2.4 + dice * 20, q = j ? 1.0 + 0.5 * rnd(j, X) : 0, x = X + Math.sin(a) * q, z = Z + Math.cos(a) * q; if (free(x, z, 0.55, 0.5) && !tree.any(x, z, 0.9)) put(k, x, z, a * 3, 80 + 55 * rnd(x, z), 0, 0.5); } continue; }
        if (dice < 0.70) for (let j = 0; j < 4; j++) { const a = j * 2.4 + dice * 20, q = 0.3 + 0.9 * rnd(j, X), x = X + Math.sin(a) * q, z = Z + Math.cos(a) * q; if (soil(x, z) && !taken.any(x, z, 0.1)) put(rnd(x, z) < 0.65 ? 'grass' : 'weed', x, z, a, 75 + 75 * rnd(z, x), 0, 0.12); }
      }
      run += len;
    }
    if (li % 60 === 0) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  }
  const stats = Object.fromEntries(KINDS.map((k) => [k, L[k].length])); stats.seconds = Math.round((performance.now() - t0) / 1000);
  return { buf: await pack(L), stats };
}
const dist = (x, z, [a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); };
