// One factor for the distances of every level-of-detail set (autoQuality.js): the weaker the device, the nearer the city trades
// detail for speed. `k` moves the inner borders (full model -> simpler model), `far` the last one (where a thing disappears):
// that one is seen as things popping out, so it moves much less.
const sets = new Set();
export const lod = { k: 1, far: 1 };
export function watchLod(set) { sets.add(set); }
export function setLodBias(k, far = 1 - (1 - k) * 0.35) {
  if (k === lod.k && far === lod.far) return;
  lod.k = k; lod.far = far;
  for (const s of sets) s.rebias();
}
