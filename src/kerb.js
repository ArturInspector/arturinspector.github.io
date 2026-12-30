// Kerb stones along a line of road edge: a face with a slight batter, a rounded arris, a flat top that stands a little proud of
// the sidewalk, and its back edge. Joints, chips and dirt are drawn by the material (shaders.js, createCurbMaterial, stones).
import { SIDEWALK_Y } from './config.js';

const Y = SIDEWALK_Y;
// metres into the sidewalk, height, normal (inwards, up); every strip is a quad between two neighbours
const PROFILE = [[0, -0.02], [0.014, Y - 0.022], [0.021, Y - 0.002], [0.038, Y + 0.012], [0.165, Y + 0.014], [0.178, Y - 0.01]];

// P: flat list x, z, x, z ...; side = 1 when the road lies to the (dz, -dx) of the walk along it, -1 otherwise
export function kerbRun(mb, P, side, closed) {
  const pts = [];
  for (let i = 0; i + 1 < P.length; i += 2) {
    const k = pts.length;
    if (!k || Math.hypot(P[i] - pts[k - 1][0], P[i + 1] - pts[k - 1][1]) > 0.04) pts.push([P[i], P[i + 1]]);
  }
  if (closed && pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.04) pts.pop();
  const n = pts.length, segs = closed ? n : n - 1;
  if (n < 2) return;
  const dir = [];
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    dir.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]);
  }
  // into the sidewalk at every point, mitred so that the profile keeps its width round the corners
  const into = pts.map((_, i) => {
    const q = dir[(i + segs - 1) % segs], r = dir[i % segs], p = !closed && i === 0 ? r : q, s = !closed && i === n - 1 ? q : r;
    let x = -side * (p[1] + s[1]), z = side * (p[0] + s[0]);
    const l = Math.hypot(x, z);
    if (l < 0.35) return [-side * s[1], side * s[0]];   // hairpin
    x /= l; z /= l;
    const k = 1 / Math.max(0.55, x * -side * s[1] + z * side * s[0]);
    return [x * k, z * k];
  });
  let acc = 0;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n], ia = into[i], ib = into[(i + 1) % n], [tx, tz, l] = dir[i], ix = -side * tz, iz = side * tx;
    let v = 0;
    for (let k = 0; k + 1 < PROFILE.length; k++) {
      const [o0, y0] = PROFILE[k], [o1, y1] = PROFILE[k + 1], w = Math.hypot(o1 - o0, y1 - y0), nx = -(y1 - y0) / w, ny = (o1 - o0) / w;
      mb.quad([a[0] + ia[0] * o0, y0, a[1] + ia[1] * o0], [b[0] + ib[0] * o0, y0, b[1] + ib[1] * o0],
        [b[0] + ib[0] * o1, y1, b[1] + ib[1] * o1], [a[0] + ia[0] * o1, y1, a[1] + ia[1] * o1],
        [ix * nx, ny, iz * nx], [tx, 0, tz], [acc, v], [acc + l, v], [acc + l, v + w], [acc, v + w]);
      v += w;
    }
    acc += l;
  }
}
