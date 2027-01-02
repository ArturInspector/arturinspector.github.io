// The places of the city rebuilt one by one: ground and way in first, then the silhouette, things and people round it, light, one thing that moves.
// Each is a module { key, x, z, drop, block, data(data), build(place builder) }; ?sights=0 = the boxes of the map as before, ?sights=-zags leaves one out.
import * as THREE from 'three';
import { pointInPolygon } from './config.js';
import { LITE, dropArrays } from './phoneMem.js';
import { oldSquare } from './oldSquare.js';
import { zags } from './zags.js';
import { sobor } from './sobor.js';
import { mosque } from './mosque.js';
import { panfilov } from './panfilov.js';
import { museumArt } from './museumArt.js';
import { library } from './library.js';
import { station } from './station.js';
import { drama } from './drama.js';
import { dordoi } from './dordoi.js';

const Q = new URLSearchParams(globalThis.location?.search || ''), flag = Q.get('sights') || '', off = new Set(flag.split(',').filter((k) => k[0] === '-').map((k) => k.slice(1)));
export const SIGHT_LIST = flag === '0' ? [] : [oldSquare, zags, sobor, mosque, panfilov, museumArt, library, station, drama, dordoi].filter((s) => !off.has(s.key) && !(LITE && s.key === 'station'));      // the map of a phone ends before the railway
const NEAR = 700, FAR = 1100;

// before anything reads the map: houses and trees of the block go, lamps, benches, trees and people of the place come
export function sightsData(data) {
  const drop = new Set(SIGHT_LIST.flatMap((s) => s.drop || [])), rings = SIGHT_LIST.flatMap((s) => s.clear || []), free = ([x, z]) => !rings.some((r) => pointInPolygon(x, z, r));
  for (const k of ['buildings', 'ctx_buildings']) data[k] = data[k].filter((b) => !drop.has(Number(b.id)));
  for (const k of ['trees', 'ctx_trees']) if (rings.length) data[k] = data[k].filter(free);
  data.posts = []; for (const s of SIGHT_LIST) s.data?.(data);
}

// the upper city keeps its houses and trees in a file of its own
export function sightsCity(d) {
  const drop = new Set(SIGHT_LIST.flatMap((s) => s.drop || [])), rings = SIGHT_LIST.flatMap((s) => s.clear || []).filter((r) => r.some((p) => p[1] > 290));
  d.buildings = d.buildings.filter((b) => !drop.has(Number(b.id))); if (rings.length) d.trees = d.trees.filter(([x, z]) => !rings.some((r) => pointInPolygon(x, z, r)));
}

// On a phone a place that comes on the way keeps no second copy of its meshes in the page (phoneMem.js); those of the start go with the whole city in main.js
export async function buildSights(builder, holder) {
  const st = builder.data.start, now = []; builder.sightTicks = [];
  for (const s of SIGHT_LIST) {
    const put = async () => { try { const root = await s.build(builder, holder); if (LITE && st && builder.live) dropArrays(THREE, [root]); if (st) await builder.prime?.(root); } catch (e) { console.error('sight failed', s.key, e); } };
    if (!st || Math.hypot(s.x - st.x, s.z - st.z) < NEAR) now.push(put); else builder.pendingLandmarks.push({ x: s.x, z: s.z, r: FAR, put });
  }
  for (const put of now) await put();
}

// what moves: only near the player
export function updateSights(builder, dt, ctx) {
  for (const w of builder.sightWords || []) { const on = Math.hypot(ctx.P.x - w.x, ctx.P.z - w.z) < 420; if (w.m.visible !== on) { w.m.visible = on; if (!on) w.m.material.map.dispose(); } }      // phones: letters nobody can read from here give their picture back, it is sent again on the way
  const P = ctx.P; for (const t of builder.sightTicks || []) if (Math.hypot(P.x - t.x, P.z - t.z) < t.r) t.fn(dt, ctx);
}
