// Zebras of Bishkek (street photos of 2025, Toktogul and Chuy): a white stripe, bare asphalt, a yellow stripe, bare asphalt, half a metre
// each, and most of the paint gone. The map generator laid white and yellow side by side like a carpet; every second stripe goes here.
//   crossings: [x, z, yaw of the street, width]; marks: [{ k, q }] of the old strip, or flat lists of 8 numbers a quad (uptown)
const CELL = 24;
function finder(crossings) {
  const grid = new Map();
  for (const c of crossings) { const k = `${Math.floor(c[0] / CELL)},${Math.floor(c[1] / CELL)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c); }
  // number of the stripe counted from the kerb, or -1 for anything that is no zebra stripe
  return (q, i) => {
    const a = Math.hypot(q[i + 2] - q[i], q[i + 3] - q[i + 1]), b = Math.hypot(q[i + 4] - q[i + 2], q[i + 5] - q[i + 3]);
    if (Math.abs(Math.max(a, b) - 4) > 0.3 || Math.abs(Math.min(a, b) - 0.5) > 0.1) return -1;
    const x = (q[i] + q[i + 4]) / 2, z = (q[i + 1] + q[i + 5]) / 2, gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) for (const [cx, cz, yaw, w] of grid.get(`${ix},${iz}`) || []) {
      const ux = Math.sin(yaw), uz = Math.cos(yaw), dx = x - cx, dz = z - cz, across = dz * ux - dx * uz;
      if (Math.abs(dx * ux + dz * uz) < 1 && Math.abs(across) < w / 2 + 0.8) return Math.floor((across + w / 2 + 0.5) / 0.5);
    }
    return -1;
  };
}

export function thinZebras(data) {
  const at = finder(data.crossings || []);
  data.marks = (data.marks || []).filter((m) => {
    if (!m.k.startsWith('zebra')) return true;
    const n = at(m.q, 0); if (n < 0) return true;
    if (n % 2) return false;
    m.k = n % 4 ? 'zebra_y' : 'zebra'; return true;
  });
}

export function thinZebrasFlat(d) {
  const at = finder(d.crossings || []);
  const run = (white, yellow) => {
    const W = [], Y = [];
    for (const [q, own] of [[white || [], W], [yellow || [], Y]]) for (let i = 0; i < q.length; i += 8) {
      const n = at(q, i); if (n >= 0 && n % 2) continue;
      const to = n < 0 ? own : n % 4 ? Y : W; for (let k = 0; k < 8; k++) to.push(q[i + k]);
    }
    return [W, Y];
  };
  for (const t of Object.values(d.tiles)) [t.marks, t.marks_y] = run(t.marks, t.marks_y);
  if (d.marks_e) [d.marks_e.w, d.marks_e.y] = run(d.marks_e.w, d.marks_e.y);
}
