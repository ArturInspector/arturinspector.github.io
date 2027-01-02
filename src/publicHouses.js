import { soften, addTwin, fadeAttr, Swaps, SPAN } from './fade.js';
import * as THREE from 'three';
import { primeLater } from './prime.js';
import { NOISE_GLSL } from './shaders.js';
import { frontWall } from './shopFronts.js';
import { MS, MS_PARS, MIRROR_PARS, mirrorGlass } from './weather.js';
import { SIDEWALK_Y } from './config.js';
import { footprintObb } from './typicalHouses.js';
import { FARWALL_GLSL } from './farWall.js';

// Schools, institutes, offices, shops, malls and glass towers of the upper city on arbitrary OSM footprints.
//   record -> style (describe) -> edges of the footprint -> floors x cells -> modules
// The unit of LOD is one EDGE: edges around the camera that face it are built from three instanced modules (a wall
// panel with a hole, a box, a window with real frame bars); every edge also owns one instanced quad on which the
// shader draws the same cell grid (far LOD and shadow caster). Roofs, parapets and vents are merged static meshes.
const NEAR_IN = 135, NEAR_OUT = 150;
const ID_POLY = 52703994, ID_VEFA = 52038330;
const TYPES = new Set(['admin', 'school', 'modern', 'glass']);
// blocks of flats and low houses on footprints that sovietHouses.js and privateHouses.js leave: kinds stal, flats, shop, inst
const HOMES = new Set(['stalinka', 'khrushchevka', 'panel', 'low', 'theatre']);

// new towers of 11 floors and more, on any outline: graphite with white ribs or sand-coloured neoclassic under a mansard, as on the drone
// photos of 2024-26. A few keep the older looks of sovietHouses.js, and so do the ones described by hand (b.look)
export function newTower(b) { return Number(b.levels) >= 11 && !b.look && !b.tints && (b.type === 'panel' || b.type === 'admin' || b.type === 'khrushchevka' || (b.type === 'glass' && b.town && !b.name)) && b.outer?.length > 3 && !/больниц|министер|универс/i.test(b.name || '') && hashN(Number(b.id), 401) < 0.88; }

// claimsPublic(b) = this module draws the whole building and adds its collider
export function claimsPublic(b) { return TYPES.has(b.type) || HOMES.has(b.type) || Number(b.id) === ID_VEFA; }

// ---------------------------------------------------------------- helpers

// paint of balcony railings: photos of the avenues
const RAILS = [[0.56, 0.30, 0.27], [0.62, 0.64, 0.60], [0.78, 0.76, 0.70], [0.46, 0.36, 0.28], [0.40, 0.52, 0.48], [0.44, 0.54, 0.64], [0.70, 0.62, 0.48]];
const FRAMES = [[0.92, 0.92, 0.90], [0.92, 0.92, 0.90], [0.34, 0.22, 0.15], [0.52, 0.55, 0.56], [0.60, 0.40, 0.24]];
// balcony columns, the same from both ends of a facade; the far shader repeats this rule
const balcony = (h, i, n) => { const m = 3 + Math.floor((h.seed * 7) % 1 * 3), k = Math.floor((h.seed * 13) % 1 * m); return Math.min(i, n - 1 - i) % m === k; };

function rngOf(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashN = (a, b, c = 0) => {
  let h = 2166136261;
  h = Math.imul(h ^ (a | 0), 16777619); h = Math.imul(h ^ (b | 0), 16777619); h = Math.imul(h ^ (c | 0), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const pick = (q, arr) => arr[Math.min(arr.length - 1, Math.floor(q * arr.length))];
const lin = (c) => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
};
const inPoly = (x, z, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
};
// drop vertices that bend the outline by less than ~2.5 degrees, so one facade is one edge
function cleanRing(ring) {
  let r = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  for (let again = true; again && r.length > 4;) {
    again = false;
    for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
      if (Math.abs(ux * vz - uz * vx) < 0.045 * Math.hypot(ux, uz) * Math.hypot(vx, vz) && ux * vx + uz * vz > 0) { r.splice(i, 1); again = true; break; }
    }
  }
  return r;
}

// ---------------------------------------------------------------- styles

const WHITE = [0.90, 0.90, 0.88];
const LABELS = [
  ['МЕКТЕП · ШКОЛА', '#1d4f9c', '#fff'], ['БАЛА БАКЧА · ДЕТСКИЙ САД', '#2f8f4e', '#ffe36b'], ['ИНСТИТУТ', '#5a1f1a', '#f2dfb0'], ['УНИВЕРСИТЕТ', '#5a1f1a', '#f2dfb0'],
  ['БЕЙТАПКАНА · БОЛЬНИЦА', '#f3f3ef', '#b3141b'], ['АДМИНИСТРАЦИЯ', '#5a1f1a', '#f2dfb0'], ['БИЗНЕС-БОРБОРУ', '#1c2733', '#fff'], ['ДОЛОН МОЛЛ', '#a3161c', '#fff'],
  ['ЖИБЕК ПЛАЗА', '#123a66', '#ffd24a'], ['СУПЕРМАРКЕТ', '#0f7a3d', '#fff'], ['КИНОТЕАТР', '#231a3a', '#ffcf3a'], ['ТЕХНИКА ДҮЙНӨСҮ', '#e2621b', '#fff'],
  ['КИЙИМ · ОДЕЖДА', '#f4f2ec', '#20242b'], ['КОЛЛЕДЖ', '#5a1f1a', '#f2dfb0'], ['ФУД-КОРТ', '#f2c21a', '#1a1a1a'], ['МАМЛЕКЕТТИК МЕКЕМЕ', '#5a1f1a', '#f2dfb0'],
  ['ДЕТСКИЙ МИР', '#e23c6e', '#fff'], ['ФИТНЕС-КЛУБ', '#17181b', '#9be23c'], ['ТОРГОВЫЙ ЦЕНТР', '#15479e', '#fff'], ['ЛИЦЕЙ', '#1d4f9c', '#fff'],
  ['МЕЙМАНКАНА · ГОСТИНИЦА', '#2a1c14', '#f2cf7a'], ['БАНК', '#0c5a4a', '#fff'], ['СПОРТ КОМПЛЕКСИ', '#15479e', '#fff'], ['МЕБЕЛЬ · ЭМЕРЕК', '#6b3f1f', '#fff'],
];
const TIN = [[0.42, 0.25, 0.20], [0.32, 0.39, 0.34], [0.54, 0.55, 0.54], [0.38, 0.21, 0.18], [0.30, 0.36, 0.45]];

export function describe(b) {
  const id = Number(b.id) || 1, nm = String(b.name || ''), r = rngOf(id * 2654435761 + Math.round(b.outer[0][0] * 7)), area = Math.abs(ringArea(b.outer)), o = footprintObb(b.outer);
  let lv = Math.max(1, Math.round(Number(b.levels) || 1)), kind;
  if (id === ID_POLY) kind = 'poly';
  else if (newTower(b)) kind = 'high';
  else if (id === ID_VEFA || /молл|\bmall|трц|plaza|плаза|globus|космо парк|таш рабат|центр плова/i.test(nm) || (b.type === 'modern' && area > 2300 && lv <= 4 && !/больниц|кардиол|репрод|автомаш/i.test(nm))) kind = 'mall';
  else if (b.type === 'glass' && area < 5200 && !/гкнб/i.test(nm)) kind = 'tower';
  else if (b.type === 'school') kind = /детск|сад|ясли|ДОО|дошкол|балал|бала|мамонт|пчёл|умняш|карапуз|колобок|светлый/i.test(nm) || (!nm && lv <= 2) ? 'kinder'
    : /институт|университет|академ|КТУ|консерват|факультет/i.test(nm) ? 'inst' : 'school';
  else if (b.type === 'modern') kind = lv <= 2 && area < 1500 ? 'shop' : 'biz';
  else if (b.type === 'stalinka') kind = nm && !b.shops && !b.trade ? 'inst' : 'stal';
  else if (b.type === 'khrushchevka' || b.type === 'panel') kind = nm && lv > 9 ? 'biz' : 'flats';
  else if (b.type === 'low') kind = b.shops || b.trade ? 'shop' : area > 900 && lv === 1 ? 'ind' : 'inst';
  else kind = !nm && area > 3400 && !b.shops ? 'ind' : 'inst';
  const med = /больниц|поликлин|медиц|роддом|родил|ЦСМ|хирург|крови|кардиол|онколог|детское отд|бейтап/i.test(nm);
  const q = r(), q2 = r(), q3 = r(), jit = 0.95 + 0.1 * r();
  const h = { b, id, kind, trade: Boolean(b.shops || b.trade), name: nm, area, o, y0: Number(b.base || 0) + SIDEWALK_Y, seed: Math.round(r() * 4096) / 4096 + 1 / 9001, roofq: r(), med, mode: 'grid', wk: 0, belts: false, pil: 0, surround: false, fr: lin(WHITE), nx: 2, tr: 0, label: -1,
    P: 0.6, fh: 3.4, fh0: 3.4, cell: 3.1, win: [1.6, 1.8], sill: 0.85, rev: 0.2, parapet: 0.6, pitched: false, trimc: [0.92, 0.91, 0.87], acc: [0.5, 0.3, 0.25], glassT: [0.02, 0.03, 0.035], plinth: [0.34, 0.33, 0.32], pk: 6, lit: 0.18 };
  let wall;
  if (kind === 'poly') {
    lv = 4;
    Object.assign(h, { P: 0.95, fh: 3.2, fh0: 3.2, cell: 3.0, win: [1.45, 1.95], sill: 0.75, rev: 0.26, parapet: 0, pitched: true, pil: 0.3, pilOut: 0.13, tr: 0.7, plinth: [0.50, 0.19, 0.14], pk: 0, tin: [0.40, 0.235, 0.195] });
    wall = [0.89, 0.89, 0.87]; h.trimc = [0.95, 0.95, 0.94];
  } else if (kind === 'school' || kind === 'kinder') {
    const kd = kind === 'kinder';
    if (lv > 5) lv = kd ? 2 : 4;
    Object.assign(h, kd ? { fh: 3.15, fh0: 3.15, P: 0.5, cell: 3.3, win: [2.0, 1.7], sill: 0.75, nx: 3, tr: 0.7, label: 1 } : { fh: 3.35, fh0: 3.35, cell: 3.0, win: [2.3, 2.0], nx: 3, tr: 0.7, label: 0 });
    h.acc = pick(q2, kd ? [[0.95, 0.72, 0.18], [0.30, 0.62, 0.85], [0.45, 0.72, 0.35], [0.90, 0.45, 0.30]] : [[0.36, 0.55, 0.72], [0.78, 0.50, 0.28], [0.42, 0.60, 0.48], [0.62, 0.28, 0.22]]);
    if (q < 0.42) { wall = pick(q3, kd ? [[0.93, 0.83, 0.58], [0.88, 0.76, 0.70], [0.72, 0.84, 0.86], [0.92, 0.88, 0.76]] : [[0.90, 0.80, 0.58], [0.86, 0.72, 0.56], [0.80, 0.84, 0.80], [0.90, 0.87, 0.80]]); h.pil = 0.24; h.pilOut = 0.1; h.surround = kd; }
    else if (q < 0.75) { h.wk = 1; wall = pick(q3, [[0.80, 0.77, 0.72], [0.78, 0.75, 0.72], [0.62, 0.36, 0.26]]); h.spandrel = true; }
    else { h.wk = 2; wall = [0.80, 0.79, 0.75]; h.spandrel = true; }
    h.pitched = q3 < 0.5; h.blankEnds = true;
    if (/лицей|колледж|училищ/i.test(nm)) h.label = /лицей/i.test(nm) ? 19 : 13;
  } else if (kind === 'inst') {
    const v = b.skin?.v || (lv <= 4 && q < 0.42 ? 'grid' : q < 0.62 ? 'pil' : q < 0.84 ? 'strip' : 'sun');
    Object.assign(h, { fh: 3.4, fh0: 3.5, P: 0.65 });
    wall = pick(q3, [[0.86, 0.80, 0.68], [0.84, 0.82, 0.78], [0.80, 0.74, 0.64], [0.88, 0.78, 0.62], [0.78, 0.80, 0.80]]);
    if (v === 'grid') { Object.assign(h, { win: [1.5, 1.9], tr: 0.7, surround: true, belts: true, pitched: true, blankEnds: q2 < 0.5 }); h.plinth = [0.42, 0.36, 0.32]; if (q2 < 0.35) { h.wk = 1; wall = pick(q3, [[0.66, 0.40, 0.29], [0.80, 0.74, 0.62]]); } }
    else if (v === 'pil') { Object.assign(h, { win: [1.9, 2.05], sill: 0.8, pil: 0.32, pilOut: 0.38, cell: 3.0, tr: 0.7, nx: 3, parapet: 0.9, sub: pick(q2, [[0.42, 0.44, 0.45], [0.36, 0.30, 0.26], [0.40, 0.44, 0.46], [0.62, 0.60, 0.56]]) }); h.trimc = wall; h.pk = 7; h.plinth = [0.36, 0.28, 0.27]; }
    else if (v === 'strip') { Object.assign(h, { win: [2.7, 1.9], sill: 0.9, strip: true, cell: 3.0, nx: 3, parapet: 0.9, wk: q2 < 0.5 ? 2 : 11 }); }
    else { Object.assign(h, { win: [2.2, 2.0], cell: 3.2, sun: true, parapet: 0.8, nx: 3, tr: 0.7 }); h.trimc = [0.88, 0.87, 0.84]; }
    h.label = med ? 4 : /универс|академ|КТУ/i.test(nm) ? 3 : /институт|НИИ|консерв/i.test(nm) ? 2 : /министер|департам|управл|служб|админист|суд|РУВД|УГКНБ|ГКНБ|архив|комисс/i.test(nm) ? 15
      : /отель|hotel|гостиниц|inn/i.test(nm) ? 20 : /банк/i.test(nm) ? 21 : /спорт|бассейн|борьб/i.test(nm) ? 22 : /кинотеатр/i.test(nm) ? 10 : -1;
    h.acc = pick(q2, [[0.45, 0.20, 0.16], [0.22, 0.30, 0.42], [0.36, 0.38, 0.36]]);
    h.lit = 0.26;
  } else if (kind === 'stal') {               // plastered houses of the 1930s-50s: white mouldings, tin roof, small balconies
    const rich = q < 0.62;
    lv = Math.min(5, lv);
    Object.assign(h, { home: true, rich, fh: 3.2, fh0: 3.4, P: 0.75, cell: 3.05, win: [1.35, 1.9], sill: 0.75, rev: 0.24, tr: 0.7, surround: rich, belts: true, pitched: true, balc: q2 < 0.45 ? 0 : 1, lit: 0.34,
      fr: lin(q3 < 0.6 ? WHITE : [0.45, 0.30, 0.18]), tin: pick(r(), [[0.42, 0.15, 0.12], [0.42, 0.15, 0.12], [0.36, 0.21, 0.16], [0.20, 0.32, 0.26], [0.55, 0.56, 0.56]]) });
    if (rich && q < 0.22 && lv > 1) { h.pil = 0.26; h.pilOut = 0.1; }
    // seen from the avenues: sand, ochre, salmon, whitewash, a few pale greens and greys
    wall = pick(q3 * 7 % 1, rich ? [[0.90, 0.74, 0.50], [0.88, 0.66, 0.48], [0.86, 0.72, 0.62], [0.91, 0.82, 0.64], [0.76, 0.80, 0.68], [0.88, 0.60, 0.46], [0.80, 0.78, 0.74]] : [[0.90, 0.88, 0.83], [0.86, 0.78, 0.66], [0.84, 0.70, 0.56], [0.80, 0.78, 0.73], [0.88, 0.80, 0.62]]);
    h.trimc = rich ? [0.94, 0.92, 0.87] : wall.map((v) => Math.min(0.95, v * 1.06));
    h.acc = pick(q2 * 5 % 1, RAILS); h.plinth = pick(q, [[0.40, 0.36, 0.33], [0.44, 0.28, 0.24], [0.36, 0.36, 0.36]]);
  } else if (kind === 'high') {
    const dark = b.tower ? b.tower === 1 : q < (b.town ? 0.4 : 0.55), p = q3 * 5 % 1;
    lv = Math.min(28, lv);
    Object.assign(h, { high: dark ? 1 : 2, home: true, fh: 3.05, fh0: 4.4, P: 0.15, cell: 3.35, win: dark ? [1.5, 1.95] : [1.55, 1.75], sill: dark ? 0.55 : 0.75, rev: 0.2, parapet: dark ? 1.5 : 0.35, mans: !dark, tr: 0, nx: 2, lit: 0.4, pk: 7,
      fr: lin(dark ? [0.13, 0.13, 0.14] : pick(q2, [[0.92, 0.91, 0.88], [0.36, 0.23, 0.15], [0.92, 0.91, 0.88]])), glassT: [0.025, 0.035, 0.045], led: q2 < 0.5 });
    if (dark) {
      [wall, h.side, h.trimc] = pick(p, [[[0.27, 0.28, 0.30], [0.80, 0.78, 0.74], [0.93, 0.92, 0.90]], [[0.24, 0.24, 0.26], [0.62, 0.61, 0.60], [0.92, 0.92, 0.91]], [[0.34, 0.29, 0.27], [0.85, 0.79, 0.69], [0.92, 0.88, 0.80]], [[0.40, 0.42, 0.45], [0.88, 0.88, 0.87], [0.95, 0.95, 0.94]], [[0.29, 0.30, 0.32], [0.66, 0.40, 0.28], [0.90, 0.89, 0.87]],
        [[0.82, 0.80, 0.75], [0.40, 0.17, 0.15], [0.42, 0.18, 0.16]], [[0.38, 0.16, 0.14], [0.82, 0.80, 0.75], [0.88, 0.87, 0.83]], [[0.86, 0.86, 0.85], [0.90, 0.90, 0.89], [0.94, 0.94, 0.93]]]);
      h.wk = 3; h.acc = [0.12, 0.12, 0.13];
    } else {
      wall = pick(p, [[0.84, 0.74, 0.58], [0.86, 0.78, 0.64], [0.80, 0.68, 0.54], [0.89, 0.83, 0.72]]); h.side = wall; h.trimc = [0.93, 0.89, 0.80]; h.wk = 0;
      h.acc = wall.map((v) => v * 0.96); h.tin = pick(q2 * 3 % 1, [[0.27, 0.17, 0.13], [0.24, 0.17, 0.14], [0.33, 0.20, 0.15], [0.22, 0.24, 0.26]]);
    }
    h.plinth = dark ? [0.20, 0.20, 0.21] : [0.46, 0.40, 0.34];
  } else if (kind === 'flats') {              // panel and brick blocks on broken outlines
    const brick = q < 0.45;
    Object.assign(h, { home: true, fh: 2.8, fh0: 2.8, P: 0.85, cell: 3.2, win: [1.5, 1.42], sill: 0.85, rev: 0.16, nx: 2, parapet: lv > 6 ? 0.9 : 0.45, wk: brick ? 1 : 2, balc: 2, lit: 0.36, pitched: lv <= 5 && q3 < 0.4 });
    wall = brick ? pick(q3, [[0.72, 0.50, 0.38], [0.80, 0.70, 0.54], [0.66, 0.44, 0.34]]) : pick(q3, [[0.80, 0.74, 0.64], [0.78, 0.77, 0.74], [0.82, 0.72, 0.58], [0.74, 0.70, 0.64]]);
    h.acc = pick(q2, RAILS); h.trimc = [0.80, 0.78, 0.74];
  } else if (kind === 'ind') {
    lv = Math.min(lv, 2);
    Object.assign(h, { fh: 4.4, fh0: 4.4, P: 0.5, cell: 4.6, win: [3.4, 2.6], sill: 1.1, nx: 5, tr: 0.5, wk: q < 0.4 ? 1 : 2, parapet: 0.6, fr: lin([0.45, 0.45, 0.43]), lit: 0.1, sparseBack: true });
    wall = h.wk === 1 ? [0.68, 0.46, 0.35] : pick(q3, [[0.72, 0.71, 0.68], [0.66, 0.67, 0.66], [0.74, 0.69, 0.60]]);
  } else if (kind === 'shop') {
    const tiny = area < 70 && lv === 1;
    Object.assign(h, { P: 0.12, fh0: 4.25, fh: 3.1, cell: tiny ? 2.6 : 3.4, win: [1.7, 1.5], sill: 0.85, parapet: lv === 1 ? 0.45 : 0.6, shop: true, wk: q < 0.35 ? 0 : q < 0.6 ? 12 : q < 0.85 ? 3 : 1, lit: 0.4, sparseBack: lv === 1 || area < 350 });
    if (lv === 1) { h.fh0 = 3.15; h.parapet = 1.15; }
    wall = h.wk === 1 ? pick(q3, [[0.72, 0.52, 0.38], [0.80, 0.74, 0.64]]) : pick(q3, [[0.86, 0.83, 0.76], [0.82, 0.74, 0.60], [0.74, 0.76, 0.78], [0.90, 0.88, 0.84], [0.60, 0.62, 0.65]]);
    h.acc = pick(q2, [[0.72, 0.13, 0.12], [0.10, 0.42, 0.24], [0.12, 0.28, 0.58], [0.90, 0.68, 0.12], [0.20, 0.21, 0.24], [0.86, 0.38, 0.10], [0.42, 0.20, 0.44]]);
    h.plinth = [0.30, 0.29, 0.29]; h.pk = 7; h.trimc = pick(q, [[0.32, 0.32, 0.34], [0.80, 0.79, 0.76], [0.42, 0.34, 0.28]]);
  } else if (kind === 'biz') {
    Object.assign(h, { P: 0.15, fh0: 4.3, fh: 3.35, cell: 3.3, win: [2.1, 1.9], sill: 0.8, parapet: 0.9, wk: q < 0.6 ? 3 : q < 0.8 ? 1 : 0, shop: true, strip: q2 < 0.35, curtain: true, lit: 0.35, tr: 0, pk: 7, glassT: pick(q3, [[0.02, 0.05, 0.07], [0.03, 0.05, 0.05], [0.05, 0.04, 0.03]]) });
    wall = h.wk === 1 ? pick(q3, [[0.70, 0.46, 0.34], [0.84, 0.76, 0.62]]) : pick(q3, [[0.86, 0.84, 0.80], [0.56, 0.57, 0.60], [0.78, 0.70, 0.60], [0.34, 0.36, 0.39], [0.74, 0.76, 0.78]]);
    h.fr = lin(q2 < 0.5 ? [0.28, 0.29, 0.31] : [0.86, 0.86, 0.85]); h.trimc = [0.36, 0.37, 0.39]; h.plinth = [0.28, 0.27, 0.27];
    h.acc = pick(q2, [[0.14, 0.30, 0.56], [0.62, 0.14, 0.13], [0.20, 0.22, 0.25], [0.12, 0.42, 0.30]]);
    h.label = med ? 4 : /отель|hotel/i.test(nm) ? 20 : 6;
  } else if (kind === 'mall') {
    const vefa = id === ID_VEFA, big = area > 6000;
    lv = vefa ? 4 : big ? 5 : Math.max(2, Math.min(4, lv));
    Object.assign(h, { P: 0.12, fh0: 5.2, fh: 4.3, cell: 4.4, win: [3.6, 2.4], sill: 0.6, parapet: 1.4, wk: 3, shop: true, mall: true, curtain: true, lit: 0.6, nx: 3, glassT: vefa ? [0.02, 0.07, 0.12] : [0.02, 0.06, 0.08], pk: 7 });
    wall = vefa ? [0.86, 0.84, 0.79] : big ? [0.80, 0.81, 0.82] : pick(q3, [[0.84, 0.82, 0.78], [0.66, 0.67, 0.69], [0.80, 0.70, 0.56]]);
    h.fr = lin([0.62, 0.64, 0.66]); h.trimc = vefa ? [0.46, 0.44, 0.42] : [0.42, 0.44, 0.47]; h.plinth = [0.26, 0.25, 0.25];
    h.acc = vefa ? [0.62, 0.20, 0.15] : big ? [0.75, 0.12, 0.13] : pick(q2, [[0.12, 0.34, 0.60], [0.80, 0.36, 0.10], [0.14, 0.46, 0.30]]);
    h.label = vefa ? 18 : big ? 7 : pick(q, [8, 18, 9]);
  } else {                                   // glass tower
    Object.assign(h, { mode: 'glass', P: 0.15, fh0: 4.6, fh: 3.5, cell: 3.0, sill: 0.95, parapet: 1.3, nx: 2, wk: 3, lit: 0.42, pk: 7, fins: q2 < 0.45, bandsOut: q2 > 0.7,
      glassT: pick(q, [[0.015, 0.05, 0.09], [0.02, 0.07, 0.065], [0.05, 0.055, 0.06], [0.07, 0.05, 0.03]]) });
    wall = pick(q3, [[0.70, 0.72, 0.74], [0.34, 0.36, 0.40], [0.84, 0.82, 0.78]]);
    h.fr = lin(q3 < 0.5 ? [0.66, 0.68, 0.70] : [0.22, 0.23, 0.25]); h.trimc = wall; h.plinth = [0.24, 0.24, 0.25]; h.acc = [0.20, 0.24, 0.30];
    h.label = /министер|таможн/i.test(nm) ? 15 : /гостиниц|hotel/i.test(nm) ? 20 : 6;
  }
  // the avenues were repainted for the summit of 2026: one cream for all, no home-made glazing over the street; elsewhere a third of the
  // houses has fresh paint of its own: white with a coloured strip between the windows, ochre, pale grey
  if (b.town && (kind === 'stal' || kind === 'inst' || kind === 'flats') && r() < (b.ave ? 0.92 : 0.36)) {
    const k = r();
    h.renew = true; if (h.wk === 1 || h.wk === 2) h.wk = 0;
    if (b.ave) wall = k < 0.8 ? [0.93, 0.86, 0.69].map((v) => v * (0.97 + 0.05 * k)) : k < 0.92 ? [0.90, 0.88, 0.82] : [0.91, 0.79, 0.60];
    else { wall = pick(k, [[0.92, 0.91, 0.88], [0.92, 0.91, 0.88], [0.91, 0.76, 0.54], [0.93, 0.86, 0.70], [0.84, 0.84, 0.82]]); if (k < 0.4 && !h.rich) { h.stripe = true; h.acc = pick(q2 * 7 % 1, [[0.16, 0.50, 0.78], [0.16, 0.50, 0.78], [0.86, 0.50, 0.20], [0.30, 0.58, 0.40]]); } }
    if (kind === 'stal') { h.trimc = [0.96, 0.92, 0.80]; if (r() < 0.6) h.tin = [0.24, 0.20, 0.18]; }
  }
  if (b.roof === 'hip' && kind === 'inst' && !h.pil && !h.sun) h.pitched = true;
  if (b.paint) { wall = b.paint; if (h.sub) h.sub = b.paint.map((v) => v * 0.9); }
  if (b.sign) h.label = -1;                // its own board: magistral.js
  h.levels = lv;
  h.tint = lin(wall.map((v) => Math.min(0.96, v * jit * (kind === 'poly' ? 0.97 : 0.88))));   // the tone curve bleaches light walls
  h.trim = lin(kind === 'poly' ? h.trimc : h.trimc.map((v) => v * 0.9)); h.accL = lin(h.acc); h.plinthL = lin(h.plinth);
  h.subL = h.sub ? lin(h.sub) : h.tint;
  h.tinL = lin(h.tin || pick(h.roofq, TIN));
  h.sideL = lin((h.side || wall).map((v) => v * jit * 0.88));
  h.floorY = (f) => h.P + (f ? h.fh0 + (f - 1) * h.fh : 0);
  h.floorH = (f) => (f ? h.fh : h.fh0);
  h.wallTop = h.floorY(lv);
  return h;
}

// ---------------------------------------------------------------- edges

function buildEdges(h, road, groundY, blocked = null) {
  const rings = [cleanRing(h.b.outer), ...(h.b.holes || []).map(cleanRing)];
  h.rings = rings; h.edges = [];
  let maxL = 0;
  rings.forEach((ring, ri) => {
    const n = ring.length;
    for (let k = 0; k < n; k++) {
      const p0 = ring[k], p1 = ring[(k + 1) % n], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (L < 0.12) continue;
      const nx = (p1[1] - p0[1]) / L, nz = -(p1[0] - p0[0]) / L, X = [(p0[0] - p1[0]) / L, (p0[1] - p1[1]) / L];
      // left end seen from outside = p1; an end is convex when the outline turns outward there
      const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0;
      const e = { h, i: h.edges.length, ox: p1[0], oz: p1[1], ex: p0[0], ez: p0[1], X, nx, nz, L, outer: ri === 0,
        cl: turn(p0, p1, ring[(k + 2) % n]), cr: turn(ring[(k + n - 1) % n], p0, p1), road: 1e9, street: false, main: false };
      if (ri === 0 && L > 2.4) e.road = road((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, nx, nz);
      h.edges.push(e);
      maxL = Math.max(maxL, L);
    }
  });
  const cand = h.edges.filter((e) => e.outer && e.L >= Math.min(9, maxL * 0.55));
  let main = null, best = 1e9;
  for (const e of cand) { const s = Math.min(e.road, 160) - Math.min(e.L, 40) * 1.1 + (e.road > 1e8 ? 40 : 0); if (s < best) { best = s; main = e; } }
  if (h.b.sign_at) {                          // the front is where its board hangs (build_uptown.py)
    const [ax, az, bx, bz] = h.b.sign_at, off = (e) => Math.hypot((e.ox + e.ex - ax - bx) / 2, (e.oz + e.ez - az - bz) / 2);
    for (const e of cand) if (off(e) < off(main)) main = e;
  }
  if (main) main.main = true;
  // the glass corner of malls and offices: at the end of the main edge that meets the other street edge
  const M = [];
  for (const e of h.edges) {
    e.street = e.main || e.road < 34;
    let cell = h.cell, n = Math.max(1, Math.round(e.L / cell)), w = e.L / n;
    e.n = n; e.w = w;
    e.ww = Math.min(h.win[0], h.strip ? w : w - (h.pil ? 2 * h.pil + 0.15 : 0.5));
    if (h.strip) e.ww = w;
    e.mode = 0; e.c0 = 99; e.c1 = -1;
    e.end = Boolean(h.high) && e.L < Math.min(16, maxL * 0.62);
    if (h.id === ID_POLY && Math.abs(e.L - 21.3) < 0.4 && e.nx < -0.9) { e.mode = 1; e.main = false; h.portico = e; }
    else if (h.mode === 'glass') e.mode = e.L < 1.2 ? 1 : 0;
    else if (e.L < 2.2 || e.ww < 0.7) e.mode = 1;
    else if (h.blankEnds && !e.main && e.L > 8 && e.L < 20 && e.L < maxL * 0.62 && hashN(h.id, e.i, 3) < 0.62) e.mode = 2;
    else if (h.sparseBack && !e.street) e.mode = 3;
    else if (h.mall && !(id2(h, e) < 0.5 && e.street)) e.mode = e.street ? 4 : 1;
    if (e.outer && e.mode !== 1 && blocked) {     // a wall against the neighbour's wall
      const at = (t) => blocked(e.ox + e.X[0] * e.L * t + e.nx * 0.7, e.oz + e.X[1] * e.L * t + e.nz * 0.7);
      if (at(0.5) && (at(0.2) || at(0.8))) { e.mode = 1; e.party = true; }
    }
    e.shop = Boolean((h.shop || h.trade) && e.street && !e.party && e.L > 3 && h.mode !== 'glass' && h.kind !== 'poly');
    if (h.trade && !h.shop && e.shop) e.lift = true;
    // stair doors the orders lead to (chuy_block.json), and the ones a yard side must have
    e.doors = new Set();
    if (e.outer && !e.party && e.L > 2.4) for (const d of h.b.doors || []) { const dx = d[0] - e.ox, dz = d[1] - e.oz, u = dx * e.X[0] + dz * e.X[1]; if (Math.abs(dx * e.nx + dz * e.nz) < 0.9 && u > 0 && u < e.L) e.doors.add(Math.min(n - 1, Math.floor(u / w))); }
    if (e.shop) {
      const H = Math.min(4.28, h.wallTop + h.parapet - 0.08), cut = [...e.doors].sort((a, b) => a - b).map((i) => (i + 0.5) * w);
      let a = 0;
      for (const c of [...cut, e.L + 1.2]) { const z = Math.min(e.L, c - 1.2); if (z - a > (cut.length ? 2.4 : 0)) frontWall({ x: e.ox + e.X[0] * a, z: e.oz + e.X[1] * a, nx: e.nx, nz: e.nz, L: z - a, H, P: 0.15, kind: 'new', id: h.id + e.i, fill: !h.mall, plain: Boolean(h.mall) }); a = c + 1.2; }   // shopFronts.js
    }
    M.push(e);
    if (h.curtain && e.street && n >= 4 && e.L > 11) {
      const m = h.mall ? Math.min(5, Math.max(2, Math.round(n * 0.2))) : 2;
      if (e.main && !h.mall) { e.c0 = Math.floor((n - m) / 2); e.c1 = e.c0 + m - 1; }
      else if (h.mall) { const right = h.cornerRight ??= hashN(h.id, 5) < 0.5; if (e.main) { e.c0 = right ? n - m : 0; e.c1 = e.c0 + m - 1; } }
    }
  }
  if (h.mall && main) {                       // carry the glass round the corner
    const ei = h.edges.indexOf(main), nxt = h.cornerRight ? h.edges[(ei + h.edges.length - 1) % h.edges.length] : h.edges[(ei + 1) % h.edges.length];
    if (nxt && nxt.outer && nxt.n >= 3) { if (h.cornerRight) { nxt.c0 = 0; nxt.c1 = Math.min(2, nxt.n - 1); } else { nxt.c1 = nxt.n - 1; nxt.c0 = Math.max(0, nxt.n - 3); } }
  }
  if (h.home && h.levels > 1) {               // no stair door on the map: every fifth cell of the longest yard wall
    let y = null;
    for (const e of h.edges) if (e.outer && e.mode === 0 && !e.shop && e.L > 9 && (!y || (y.street && !e.street) || (y.street === e.street && e.L > y.L))) y = e;
    if (y && !h.edges.some((e) => e.doors.size)) for (let i = Math.min(h.high ? 3 : 2, y.n >> 1); i < y.n; i += h.high ? 9 : 5) y.doors.add(i);
    if (main) main.main = !y || main.doors.size > 0 || h.kind === 'inst';
  }
  if (main) {
    let d = 0;
    for (const t of [1.3, 2.0, 2.8, 3.6]) { const x = (main.ox + main.ex) / 2 + main.nx * t, z = (main.oz + main.ez) / 2 + main.nz * t; if (groundY(x, z) > 0.1) d = t; else break; }
    main.room = d;
  }
}
const id2 = (h, e) => hashN(h.id, e.i, 17);

// shop rows need the first floor above the signboards (data signs end at 4.25 m)
const f0H = (h, e) => (e.lift ? Math.max(h.fh0, 4.35 - h.P) : h.fh0);

// ---------------------------------------------------------------- near modules of one edge

class Acc {
  constructor(k) { this.k = k; this.a = []; }
  get n() { return this.a.length / this.k; }
  pack() { return new Float32Array(this.a); }
}
const PK = 32, BK = 24, GK = 32;      // floats per instance: matrix + 4 / 2 / 4 vec4

function genEdge(e) {
  const h = e.h, { X, L, n, w } = e, r = rngOf(h.id * 31 + e.i * 977 + 5), y0 = h.y0;
  const P = new Acc(PK), B = new Acc(BK), G = new Acc(GK), dirt = h.renew || h.high ? 0.06 + h.seed * 0.12 : 0.5 + h.seed * 0.6;      // fresh paint has no stains
  // facade frame: x along the wall (viewer's right), y up, z out of the wall
  const mat = (a, x, y, z, sx, sy, sz) => a.push(X[0] * sx, 0, X[1] * sx, 0, 0, sy, 0, 0, e.nx * sz, 0, e.nz * sz, 0, e.ox + X[0] * x + e.nx * z, y0 + y, e.oz + X[1] * x + e.nz * z, 1);
  const top = h.wallTop;
  const panel = (x, y, W, H, depth, kind, hole, tint, sill = 1) => {
    mat(P.a, x, y, 0, 1, 1, 1);
    const q = hole || [W / 2, H / 2, W / 2, H / 2];
    P.a.push(W, H, hole ? depth : 0.001, kind, q[0], q[1], q[2], q[3], tint[0], tint[1], tint[2], dirt, h.seed, y0 + top, hole ? sill : 0, y0);
  };
  const box = (x0, x1, y1, y2, z0, z1, kind, tint, pat = 0, a = 0) => {
    if (x1 - x0 < 0.004 || y2 - y1 < 0.004) return;
    mat(B.a, (x0 + x1) / 2, (y1 + y2) / 2, (z0 + z1) / 2, x1 - x0, y2 - y1, z1 - z0);
    B.a.push(tint[0], tint[1], tint[2], a, kind, pat, h.seed, y0);
  };
  // box tilted about its x axis (awnings, sheet canopies)
  const tbox = (x0, x1, cy, cz, sy, sz, rot, kind, tint, pat = 0) => {
    const c = Math.cos(rot), s = Math.sin(rot), sx = x1 - x0, cx = (x0 + x1) / 2;
    B.a.push(X[0] * sx, 0, X[1] * sx, 0, e.nx * s * sy, c * sy, e.nz * s * sy, 0, e.nx * c * sz, -s * sz, e.nz * c * sz, 0, e.ox + X[0] * cx + e.nx * cz, y0 + cy, e.oz + X[1] * cx + e.nz * cz, 1);
    B.a.push(tint[0], tint[1], tint[2], 0, kind, pat, h.seed, y0);
  };
  const glass = (x, y, z, W, H, style, fr, nx, tr, sill, tb = 0.055, lit = h.lit) => {
    mat(G.a, x, y, z, 1, 1, 1);
    G.a.push(W, H, nx, tr, fr[0], fr[1], fr[2], tb, style, r(), w, sill, h.glassT[0], h.glassT[1], h.glassT[2], lit);
  };
  const xl = (p) => (e.cl ? -p : 0), xr = (p) => L + (e.cr ? p : 0);
  const band = (a, b, out, kind, tint, pat = 0) => box(xl(out), xr(out), a, b, -0.05, out, kind, tint, pat);

  const f0 = f0H(h, e), yF = (f) => h.P + (f ? f0 + (f - 1) * h.fh : 0);
  // a lifted shop floor eats into the first upper floor: its cells get shorter, the grid above stays common
  const flr = (f) => (f < 2 ? yF(f) : h.floorY(f)), flh = (f) => (f === 0 ? f0 : f === 1 && e.lift ? Math.max(1.2, h.floorY(2) - yF(1)) : h.fh);
  const wk = h.wk, topY = top + h.parapet;
  const mid = e.main ? Math.floor(n / 2) - (h.curtain && !h.mall && n >= 4 && n % 2 === 0 ? 1 : 0) : -1;
  const isC = (i) => i >= e.c0 && i <= e.c1;
  const isB = (i, f) => h.home && f > 0 && e.mode === 0 && L > 7 && !e.doors.has(i) && balcony(h, i, n);

  // plinth, parapet strip
  if (!e.shop) band(-0.6, h.P, 0.07, h.pk, h.plinthL);
  if (h.parapet > 0.05 && h.mode !== 'glass') panel(0, top, L, h.parapet, 0, wk === 2 ? 6 : wk, null, h.shop || h.pil ? h.tint : h.tint);

  if (h.mode === 'glass') towerEdge();
  else if (h.high) highEdge();
  else for (let f = 0; f < h.levels; f++) {
    const y = flr(f), fh = flh(f);
    if (y > top - 0.8) break;
    if (e.shop && f === 0) { shopRow(); continue; }
    if (e.mode === 1 || (e.mode === 4 && e.c1 < 0)) { panel(0, y, L, fh, 0, wk, null, h.tint); continue; }
    if (e.mode === 4) {
      if (e.c0 > 0) panel(0, y, e.c0 * w, fh, 0, wk, null, h.tint);
      if (e.c1 < n - 1) panel((e.c1 + 1) * w, y, L - (e.c1 + 1) * w, fh, 0, wk, null, h.tint);
      continue;
    }
    for (let i = 0; i < n; i++) {
      const x = i * w;
      if (isC(i)) continue;
      const only = e.mode === 2 ? i !== Math.floor(n / 2) : e.mode === 3 ? hashN(h.id, e.i * 64 + i, f) > (h.kind === 'ind' ? 0.75 : 0.42) : false;
      if (e.main && !e.shop && !h.home && f === 0 && i === mid) { doorway(x, y, fh); continue; }
      if (f === 0 && e.doors.has(i) && e.mode === 0 && !e.main) { stair(x, y, fh); continue; }
      if (only) { panel(x, y, w, fh, 0, wk, null, h.tint); continue; }
      let ww = e.ww, wh = h.win[1], sill = h.sill, hx = (w - ww) / 2;
      const bal = isB(i, f) && fh > 2.4;
      if (bal) { wh = sill + wh - 0.1; sill = 0.1; }
      else if (h.home && e.doors.has(i)) { ww = Math.min(1.1, ww); hx = (w - ww) / 2; }     // the stair above the door
      if (e.mode === 3 && h.kind === 'shop') { ww = Math.min(1.1, ww); wh = 0.8; sill = 1.7; hx = (w - ww) / 2; }
      if (f === 1 && e.lift) { sill = Math.min(sill, fh * 0.3); wh = Math.min(wh, fh - sill - 0.35); }
      if (y + sill + wh > top - 0.15) wh = top - 0.15 - y - sill;
      if (wh < 0.4) { panel(x, y, w, fh, 0, wk, null, h.tint); continue; }
      const full = h.strip && e.mode === 0;
      if (full) {                               // strip windows: one panel for the floor, glass per cell
        const a = i, run = () => { let j = i; while (j < n && !isC(j) && !(e.main && !e.shop && f === 0 && j === mid)) j++; return j; }, bEnd = run();
        const pad0 = a === 0 ? 0.35 : 0.18, pad1 = bEnd === n ? 0.35 : 0.18, W = (bEnd - a) * w;
        panel(x, y, W, fh, h.rev, wk, [pad0, sill, W - pad1, sill + wh], h.tint);
        for (let j = a; j < bEnd; j++) {
          const gx0 = j * w + (j === a ? pad0 : 0), gx1 = (j + 1) * w - (j === bEnd - 1 ? pad1 : 0);
          glass(gx0, y + sill, -h.rev + 0.02, gx1 - gx0, wh, 0, h.fr, 3, h.tr, sill);
        }
        i = bEnd - 1;
        continue;
      }
      panel(x, y, w, fh, h.rev, wk, [hx, sill, hx + ww, sill + wh], h.subL);
      glass(x + hx, y + sill, -h.rev + 0.02, ww, wh, h.mall ? 2 : 0, h.fr, e.mode === 3 && h.kind === 'shop' ? 1 : h.nx, h.tr, h.mall ? 0 : sill);
      if (h.spandrel) box(x + hx, x + hx + ww, y + 0.12, y + sill - 0.1, 0, 0.03, 4, h.accL);
      if (h.stripe && f > 0 && !bal && e.mode === 0 && Math.min(i, n - 1 - i) % 4 === 1) { box(x + hx, x + hx + ww, y, y + sill, 0, 0.012, 0, h.accL); box(x + hx, x + hx + ww, y + sill + wh, y + fh, 0, 0.012, 0, h.accL); }
      if (bal) porch(x, y, fh, i, f);
      else if (h.home && f === 0 && !e.shop && hashN(h.id + 3, e.i * 64 + i) < 0.62) grille(x + hx, y + sill, ww, wh);
      if (h.surround && (!h.home || e.street || f === 0)) {
        const t = 0.13, zt = 0.05;
        box(x + hx - t, x + hx, y + sill, y + sill + wh + t, 0, zt, 0, h.trim);
        box(x + hx + ww, x + hx + ww + t, y + sill, y + sill + wh + t, 0, zt, 0, h.trim);
        box(x + hx, x + hx + ww, y + sill + wh, y + sill + wh + t, 0, zt, 0, h.trim);
        if ((h.kind === 'inst' || h.rich) && f === 1) box(x + hx - 0.2, x + hx + ww + 0.2, y + sill + wh + t, y + sill + wh + t + 0.12, 0, 0.16, 0, h.trim);
      }
      const q = hashN(h.id + 7, e.i * 64 + i, f);
      if (q < (h.kind === 'school' || h.kind === 'kinder' || h.kind === 'poly' ? 0.05 : h.renew && e.street ? 0.07 : h.home ? 0.3 : 0.16) && !bal && w - hx - ww > 0.3 && !h.sun && !h.mall) {
        const ax = x + hx + ww - 0.85;
        box(ax, ax + 0.8, y + sill - 0.68, y + sill - 0.12, 0.05, 0.33, 9, lin([0.86, 0.86, 0.84]));
      }
    }
  }

  // ---- whole-edge ornament
  const long = e.mode === 0 && L > 5;
  const gBase = e.shop ? flr(1) : h.P;          // giant order starts above the shop row
  if (h.pil && e.mode !== 1 && e.mode !== 2 && h.mode !== 'glass') {
    for (let i = 0; i <= n; i++) {
      const cx = Math.max(h.pil, Math.min(L - h.pil, i * w)), po = h.pilOut;
      if (L < 2.6) break;
      box(cx - h.pil, cx + h.pil, gBase, top - (h.pitched ? 0.42 : 0), 0, po, wk === 1 ? 1 : 0, h.trim);
      if (h.kind === 'poly') box(cx - h.pil - 0.07, cx + h.pil + 0.07, top - 0.62, top - 0.42, 0, po + 0.06, 0, h.trim);
    }
  }
  if (h.sun && long) {                          // concrete sun-screen: fins and shelves
    for (let i = 0; i <= n; i++) { const cx = Math.max(0.07, Math.min(L - 0.07, i * w)); box(cx - 0.07, cx + 0.07, gBase, top + 0.1, 0, 0.62, 6, h.trim); }
    for (let f = e.shop ? 1 : 0; f <= h.levels; f++) { const y = f === h.levels ? top : flr(f); if (y >= gBase) box(0, L, y - 0.07, y + 0.07, 0, 0.66, 6, h.trim); }
  }
  if (h.belts || h.kind === 'poly') {
    if (h.levels > 1) band(flr(1) - 0.2, flr(1), 0.09, 0, h.trim);
    const m = L / Math.max(1, Math.round(L / 9));
    if (e.outer && !e.shop) for (let x = m; x < L - 1; x += m) drain(x + (h.pil ? h.pil + 0.2 : 0.12));
  }
  if (h.pitched) {                              // boxed cornice under the tin eave
    band(top - 0.42, top - 0.2, 0.18, 0, h.trim); band(top - 0.2, top, 0.42, 0, h.trim);
  } else if (h.high) {
    if (h.high === 2) { band(top - 0.5, top - 0.3, 0.2, 0, h.trim); band(top - 0.3, top + 0.02, 0.5, 0, h.trim); band(top, topY, 0.42, 0, h.trim); }
    else { band(topY - 0.1, topY + 0.05, 0.08, 4, lin([0.18, 0.18, 0.19])); if (h.led && e.outer) band(topY - 0.24, topY - 0.16, 0.1, 10, [1, 0.9, 0.72]); }
  } else if (h.mode !== 'glass') {
    band(topY - 0.12, topY + 0.03, 0.05, 4, h.kind === 'mall' || h.kind === 'biz' ? h.trim : lin([0.55, 0.55, 0.54]));
    if (h.pil) band(top - 0.05, top + 0.25, h.pilOut + 0.05, 0, h.trim);
  }
  if (h.home && !h.high && e.outer && !e.party) homeDress();
  if (e.mode === 2 && L > 7) {                  // painted end wall
    const mw = Math.min(3.3, L / 2 - 1.9), yy = h.P + 1.0, mh = Math.min(h.wallTop - yy - 0.8, mw * 1.5);
    if (mw > 1.6 && hashN(h.id, e.i, 8) < 0.75) box(0.6, 0.6 + mw, yy + 0.6, yy + 0.6 + mh, 0, 0.02, 8, WHITE, 40 + Math.floor(hashN(h.id, e.i, 9) * 4) + (h.kind === 'kinder' ? 0 : 4));
    if (hashN(h.id, e.i, 11) < 0.5) escape();
  }
  if (e.c1 >= e.c0 && e.c1 >= 0 && h.mode !== 'glass') curtain();
  if (e.main && !e.shop && !h.home && h.mode !== 'glass' && e.mode !== 1) entrance(mid * w + w / 2);
  if (h.mall) mallDress();
  if (!e.street && (h.kind === 'shop' || h.kind === 'mall' || h.kind === 'biz' || h.kind === 'ind') && L > 6) {   // service door
    const dx = L * (0.25 + 0.5 * id2(h, e)), big = h.kind === 'ind' || h.kind === 'mall';
    box(dx - (big ? 1.6 : 0.5), dx + (big ? 1.6 : 0.5), 0, big ? 3.3 : 2.1, 0, 0.05, 5, lin([0.42, 0.44, 0.46]));
    box(dx - (big ? 1.9 : 0.8), dx + (big ? 1.9 : 0.8), big ? 3.45 : 2.3, big ? 3.53 : 2.36, 0, 0.9, 4, lin([0.4, 0.4, 0.4]));
  }

  // a tower front: columns repeat from both ends (the far shader knows the same rule)
  function highEdge() {
    const dark = h.high === 1, tint = e.end ? h.sideL : h.tint, y1 = flr(1), col = (i) => (n < 3 || e.mode === 1 ? 0 : Math.min(i, n - 1 - i) % 3), dk = lin([0.13, 0.13, 0.14]), white = h.trim;
    // ground floor
    if (e.shop) shopRow();
    else if (e.mode === 1) panel(0, -0.6, L, y1 + 0.6, 0, 7, null, h.plinthL);
    else for (let i = 0; i < n; i++) {
      const x = i * w;
      if (e.doors.has(i)) lobby(x);
      else { const ww = Math.min(2.2, w - 0.8), a = (w - ww) / 2; panel(x, -0.6, w, y1 + 0.6, 0.2, 7, [a, 1.55, a + ww, 3.75], h.plinthL); glass(x + a, 0.95, -0.18, ww, 2.2, 0, h.fr, 2, 0, 0.95, 0.06); }
    }
    band(y1 - 0.42, y1, dark ? 0.35 : 0.22, dark ? 4 : 0, dark ? dk : white);
    if (e.mode === 1) { panel(0, y1, L, top - y1, 0, wk, null, tint); if (h.parapet > 0.6) panel(0, top, L, h.parapet, 0, wk, null, tint); return; }
    for (let f = 1; f < h.levels; f++) {
      const y = flr(f), fh = h.fh;
      for (let i = 0; i < n; i++) {
        const x = i * w, c = col(i), q = hashN(h.id, e.i * 64 + i, f);
        const log = dark ? c > 0 && !e.end : c === 2 && (!e.end || n > 4);
        if (log && dark) {                       // a column of closed balconies, glass from slab to slab; some stay open
          const open = q < 0.16, d = 0.95;
          panel(x, y, w, fh, open ? d : 0.12, 3, [0.08, 0.1, w - 0.08, fh - 0.16], tint, 0);
          if (open) {
            glass(x + 0.3, y + 0.12, -d + 0.03, w - 0.6, 2.3, 0, h.fr, 3, 0, 0, 0.06);
            box(x + 0.06, x + w - 0.06, y + 1.12, y + 1.17, -0.08, -0.03, 4, dk);
            for (let k = 0; k <= 14; k++) box(x + 0.08 + (k * (w - 0.18)) / 14, x + 0.1 + (k * (w - 0.18)) / 14, y + 0.12, y + 1.12, -0.07, -0.045, 4, dk);
          } else {
            box(x + 0.08, x + w - 0.08, y + 0.1, y + 0.95, -0.12, -0.03, 4, q < 0.75 ? dk : lin([0.24, 0.26, 0.28]));
            glass(x + 0.08, y + 0.95, -0.08, w - 0.16, fh - 1.11, 0, h.fr, 3, 0, 0.9, 0.05);
          }
          box(x, x + w, y - 0.1, y + 0.1, 0, 0.1, 4, dk);
          continue;
        }
        if (log) {                               // neoclassic: a bay 70 cm out of the wall
          const d = 0.7, a = 0.25, z = w - 0.25, up = Math.min(2.35, fh - 0.45);
          panel(x, y, w, fh, 0, wk, null, tint);
          box(x + a, x + z, y - 0.12, y + 0.9, 0, d, 0, tint); box(x + a - 0.05, x + z + 0.05, y + 0.84, y + 0.94, 0, d + 0.06, 0, white);
          glass(x + a, y + 0.94, d - 0.02, z - a, up - 0.6, 0, h.fr, 3, 0.72, 0.9, 0.06);
          for (const s of [a, z - 0.1]) box(x + s, x + s + 0.1, y + 0.94, y + 0.94 + up - 0.6, 0, d - 0.03, 4, h.fr);
          box(x + a, x + z, y + 0.34 + up, y + fh - 0.12, 0, d, 0, tint);
          if (f === h.levels - 1) box(x + a - 0.12, x + z + 0.12, y + fh - 0.12, y + fh + 0.12, 0, d + 0.15, 0, white);
          if (f === 1) box(x + a, x + z, y - 0.35, y - 0.12, 0, d * 0.6, 0, white);
          continue;
        }
        const nar = dark && !e.end, ww = nar ? Math.min(1.15, w - 0.9) : Math.min(h.win[0], w - 0.7), hx = (w - ww) / 2, sill = nar ? 0.3 : h.sill, wh = nar ? 2.3 : h.win[1], stairs = f > 0 && e.doors.has(i);
        panel(x, y, w, fh, h.rev, wk, [hx, sill, hx + ww, sill + wh], dark && e.end && c === 1 && n > 2 ? h.tint : tint);
        glass(x + hx, y + sill, -h.rev + 0.02, ww, wh, 0, h.fr, nar ? 1 : 2, 0, sill, 0.055);
        if (!dark) {
          const t = 0.14;
          box(x + hx - t, x + hx + ww + t, y + sill + wh, y + sill + wh + 0.2, 0, 0.07, 0, white); box(x + hx - t, x + hx + ww + t, y + sill - 0.14, y + sill, 0, 0.1, 0, white);
          box(x + hx - t, x + hx, y + sill, y + sill + wh, 0, 0.05, 0, white); box(x + hx + ww, x + hx + ww + t, y + sill, y + sill + wh, 0, 0.05, 0, white);
          if (f === 1 || f === h.levels - 2) box(x + hx - 0.24, x + hx + ww + 0.24, y + sill + wh + 0.2, y + sill + wh + 0.32, 0, 0.18, 0, white);
          if (c === 0 && f > 1 && f < h.levels - 1 && f % 3 !== 1) box(x + hx - 0.05, x + hx + ww + 0.05, y + 0.1, y + sill - 0.18, 0, 0.04, 0, white);
        }
        // cooling units stand in baskets of one colour on the new houses
        if (!stairs && q > 0.72 && !nar && w - hx - ww > 0.72) { const ax = x + hx + ww + 0.12, aw = Math.min(0.82, w - hx - ww - 0.16); if (aw > 0.55) { box(ax, ax + aw, y + 0.35, y + 0.95, 0, 0.36, 5, dark ? dk : tint); } }
      }
    }
    if (h.parapet > 0.6) panel(0, top, L, h.parapet, 0, wk, null, tint);
    if (dark && !e.end) for (let i = 0; i <= n; i++) {        // white ribs between the columns, past the roof line
      if (!(i < n && col(i) === 0) && !(i > 0 && col(i - 1) === 0)) continue;
      const cx = Math.max(0.16, Math.min(L - 0.16, i * w)); box(cx - 0.16, cx + 0.16, y1, topY + (i % 2 ? 0.35 : 0.05), -0.05, 0.42, 3, white);
    }
    if (dark && e.end) for (const s of [0.18, L - 0.18]) box(s - 0.18, s + 0.18, y1, topY + 0.05, -0.05, 0.12, 3, h.tint);
    if (!dark) {
      band(flr(3) - 0.14, flr(3) + 0.1, 0.16, 0, white); if (h.levels > 7) band(flr(h.levels - 2) - 0.14, flr(h.levels - 2) + 0.1, 0.16, 0, white);
      for (const [at, s] of [[0, 1], [L, -1]]) if (s > 0 ? e.cl : e.cr) for (let y = y1 + 0.05, k = 0; y < flr(3) - 0.5; y += 0.5, k++) { const l = k % 2 ? 0.4 : 0.66; box(Math.min(at, at + s * l) - (s > 0 ? 0.05 : 0), Math.max(at, at + s * l) + (s < 0 ? 0.05 : 0), y, y + 0.44, 0, 0.05, 0, white); }
      for (let i = 0; i < n; i++) if (col(i) === 0 && w > 2.6) {      // dormers in the mansard
        const x = i * w + w / 2, y = topY;
        box(x - 0.85, x + 0.85, y, y + 2.15, -1.9, -0.25, 0, tint); box(x - 1.0, x + 1.0, y + 2.15, y + 2.32, -2.2, -0.1, 4, h.tinL); glass(x - 0.62, y + 0.45, -0.24, 1.24, 1.45, 0, h.fr, 2, 0.7, 0.8, 0.07);
      }
    }
  }
  function lobby(x) {                           // glazed entrance of a new house: portal, wide steps, a lit slab
    const y1 = flr(1), dw = Math.min(2.2, w - 0.7), a = (w - dw) / 2, st = lin([0.60, 0.59, 0.57]), c = h.high === 1 ? lin([0.13, 0.13, 0.14]) : h.trim;
    panel(x, -0.6, w, y1 + 0.6, 0.35, 7, [a, 0.75, a + dw, 3.35], h.plinthL, 0);
    glass(x + a, 0.15, -0.33, dw, 2.6, 5, h.high === 1 ? lin([0.12, 0.12, 0.13]) : lin([0.32, 0.22, 0.15]), 2, 0.8, 0, 0.08, 0.95);
    box(x + a - 0.5, x + a + dw + 0.5, -0.3, 0.15, 0, 1.8, 7, st);
    box(x + a - 0.6, x + a + dw + 0.6, 2.95, 3.2, 0, 1.9, 4, c); box(x + a, x + a + dw, 2.91, 2.95, 0.2, 1.6, 10, [1, 0.93, 0.8]);
    for (const s of [x + a - 0.3, x + a + dw + 0.1]) box(s, s + 0.2, 0.15, 2.95, 0, 0.3, 7, c);
  }
  // street door of a stair: steel leaf, steps, a slab on brackets with a lamp, intercom, notices
  function stair(x, y, fh) {
    const dw = 1.15, dh = Math.min(2.15, fh - 0.3), a = (w - dw) / 2, y1 = Math.max(0, y - 0.0), q = hashN(h.id, e.i * 64 + Math.round(x), 5), c = lin(pick(q, [[0.34, 0.20, 0.14], [0.24, 0.34, 0.28], [0.36, 0.37, 0.39], [0.42, 0.18, 0.15], [0.26, 0.32, 0.42]]));
    panel(x, y, w, fh, 0.3, wk, [a, 0.02, a + dw, dh], h.tint, 0);
    box(x + a, x + a + dw, y + 0.02, y + dh, -0.3, -0.25, 4, c);
    box(x + a + dw - 0.18, x + a + dw - 0.14, y + 0.95, y + 1.2, -0.25, -0.2, 4, lin([0.7, 0.7, 0.7]));
    box(x + a + 0.1, x + a + 0.24, y + 1.35, y + 1.6, -0.25, -0.22, 4, lin([0.6, 0.62, 0.64]));
    const ns = Math.max(1, Math.round(y1 / 0.16)), st = lin([0.56, 0.55, 0.52]);
    box(x + a - 0.35, x + a + dw + 0.35, -0.3, y1, 0, 1.0, 6, st);
    for (let k = 1; k < ns; k++) box(x + a - 0.35, x + a + dw + 0.35, -0.3, y1 - k * (y1 / ns), 1.0 + (k - 1) * 0.28, 1.0 + k * 0.28, 6, st);
    const cy = y + dh + 0.28, cw = 1.15;
    if (q < 0.6) box(x + w / 2 - cw, x + w / 2 + cw, cy, cy + 0.14, 0, 1.3, 6, lin([0.60, 0.59, 0.56]));
    else tbox(x + w / 2 - cw, x + w / 2 + cw, cy + 0.12, 0.62, 0.05, 1.35, 0.32, 5, lin(pick(q * 2.5 - 1.5, [[0.42, 0.16, 0.13], [0.22, 0.34, 0.50], [0.24, 0.40, 0.30]])));
    for (const s of [-1, 1]) box(x + w / 2 + s * (cw - 0.1) - 0.025, x + w / 2 + s * (cw - 0.1) + 0.025, cy - 0.5, cy, 0, 0.05, 4, lin([0.3, 0.3, 0.3]));
    box(x + w / 2 - 0.12, x + w / 2 + 0.12, cy - 0.12, cy - 0.04, 0.05, 0.2, 10, [1, 0.9, 0.7]);
    if (a > 0.75) for (let k = 0; k < 4; k++) box(x + a + dw + 0.16 + k * 0.15, x + a + dw + 0.29 + k * 0.15, y + 1.2 + (k % 2) * 0.09, y + 1.42 + (k % 2) * 0.09, 0, 0.008, 4, lin(pick(hashN(h.id, k, 77), [[0.9, 0.9, 0.86], [0.92, 0.86, 0.45], [0.55, 0.72, 0.85], [0.9, 0.9, 0.86]])));
  }
  function grille(x, y, ww, wh) {              // welded bars of the ground floor
    const c = lin(hashN(h.id, 91) < 0.6 ? [0.88, 0.88, 0.85] : [0.16, 0.17, 0.18]), k = Math.round(ww / 0.17);
    for (let i = 0; i <= k; i++) box(x + (i * ww) / k - 0.008, x + (i * ww) / k + 0.008, y, y + wh, 0.03, 0.046, 4, c);
    for (const t of [0.04, 0.5, 0.96]) box(x - 0.02, x + ww + 0.02, y + wh * t - 0.012, y + wh * t + 0.012, 0.028, 0.05, 4, c);
  }
  function porch(x, y, fh, i, f) {             // balcony: slab, railing of its owner, often closed with glass
    const flat = hashN(h.id, e.i * 64 + i, f + 300), d = h.balc === 2 ? 1.15 : 0.95, bw = Math.min(w - 0.3, h.balc === 2 ? 2.9 : 2.3), x0 = x + (w - bw) / 2, x1 = x0 + bw, own = hashN(h.id, e.i * 64 + i, f + 320);
    const c = own < 0.62 ? h.accL : lin(pick((own - 0.62) / 0.38, RAILS)), conc = lin([0.70, 0.68, 0.64]);
    box(x0, x1, y - 0.1, y + 0.04, 0, d, 6, conc);
    if (h.balc !== 2) for (const s of [x0 + 0.2, x1 - 0.36]) { box(s, s + 0.16, y - 0.3, y - 0.1, 0, d * 0.7, 0, h.trim); box(s, s + 0.16, y - 0.5, y - 0.3, 0, d * 0.35, 0, h.trim); }
    const closed = !(h.renew && e.street) && flat < (h.balc === 2 ? 0.58 : 0.26), y1 = y + 1.02;
    if (closed || h.balc !== 0 || flat > 0.9) {
      const kd = flat * 7 % 1 < 0.35 ? 5 : 4;
      box(x0, x1, y + 0.04, y1, d - 0.05, d, kd, c); for (const s of [x0, x1 - 0.04]) box(s, s + 0.04, y + 0.04, y1, 0, d - 0.05, kd, c);
    } else {                                    // turned balusters: thin, 14 cm apart
      const k = Math.round(bw / 0.15), m = Math.round(d / 0.15);
      for (let j = 0; j <= k; j++) box(x0 + (j * (bw - 0.03)) / k, x0 + (j * (bw - 0.03)) / k + 0.026, y + 0.04, y1 - 0.04, d - 0.05, d - 0.024, 4, c);
      for (const s of [x0, x1 - 0.026]) for (let j = 0; j < m; j++) box(s, s + 0.026, y + 0.04, y1 - 0.04, (j * d) / m, (j * d) / m + 0.026, 4, c);
      box(x0 - 0.02, x1 + 0.02, y1 - 0.05, y1, d - 0.06, d, 4, c); for (const s of [x0 - 0.01, x1 - 0.03]) box(s, s + 0.04, y1 - 0.05, y1, 0, d, 4, c);
    }
    if (closed) {
      const fr = lin(pick(flat * 11 % 1, FRAMES)), yt = Math.min(y + 2.5, y + fh - 0.12);
      glass(x0 + 0.03, y1, d - 0.03, bw - 0.06, yt - y1, 0, fr, 4, 0, 0.9, 0.05);
      for (const s of [x0, x1 - 0.03]) { box(s, s + 0.03, y1, yt, 0.04, d - 0.05, 4, [0.045, 0.055, 0.06]); for (const z of [0, d * 0.5, d - 0.05]) box(s - 0.012, s + 0.042, y1, yt, z, z + 0.05, 4, fr); }
      box(x0 - 0.05, x1 + 0.05, yt, yt + 0.05, 0, d + 0.08, 5, lin([0.52, 0.53, 0.53]));
    } else if (own > 0.3 && own < 0.62) {       // washing
      let u = x0 + 0.15;
      box(x0, x1, y + 1.98, y + 1.99, d - 0.08, d - 0.07, 4, [0.2, 0.2, 0.2]);
      for (let k = 0; u < x1 - 0.4 && k < 6; k++) { const q = hashN(h.id + k, e.i * 64 + i, f + 340), cw = 0.22 + 0.35 * q; box(u, u + cw, y + 1.98 - 0.4 - 0.5 * (q * 3 % 1), y + 1.98, d - 0.085, d - 0.065, 0, lin(pick(q * 7 % 1, [[0.92, 0.92, 0.90], [0.30, 0.40, 0.60], [0.75, 0.30, 0.28], [0.88, 0.80, 0.50], [0.45, 0.50, 0.48], [0.92, 0.92, 0.90]]))); u += cw + 0.06; }
    }
  }
  function homeDress() {
    const tin = lin([0.62, 0.62, 0.61]);
    if (h.rich && L > 3) {
      if (h.pitched) for (let x = 0.12; x < L - 0.2; x += 0.52) box(x, x + 0.24, top - 0.62, top - 0.42, 0, 0.15, 0, h.trim);   // dentils
      const y0q = e.shop ? flr(1) : h.P;                    // quoins
      if (!h.pil) for (const [at, s] of [[0, 1], [L, -1]]) if (s > 0 ? e.cl : e.cr) for (let y = y0q, k = 0; y < top - 0.8; y += 0.46, k++) { const l = k % 2 ? 0.34 : 0.56; box(Math.min(at, at + s * l) - (s > 0 ? 0.045 : 0), Math.max(at, at + s * l) + (s < 0 ? 0.045 : 0), y + 0.03, y + 0.43, 0, 0.045, 0, h.trim); }
      if (h.levels > 2) band(h.floorY(h.levels - 1) - 0.12, h.floorY(h.levels - 1), 0.07, 0, h.trim);
    }
    if (e.mode === 1 || L < 6) return;
    if (!h.belts && L > 8) for (let x = 0.3; x < L; x += 14) drain(x);
    if (!e.street && h.levels > 1) {                        // the yellow gas pipe of every yard
      const c = lin(hashN(h.id, 93) < 0.7 ? [0.86, 0.66, 0.14] : [0.80, 0.80, 0.76]), y = flr(1) - 0.32;
      box(0.2, L - 0.2, y, y + 0.055, 0.06, 0.115, 4, c);
      for (let i = 0; i < n; i++) if (hashN(h.id, i, 95) < 0.35 && !isB(i, 1)) box((i + 1) * w - 0.12, (i + 1) * w - 0.08, y, top - 1.2, 0.06, 0.1, 4, c);
      box(0.2, 0.255, 0, y, 0.06, 0.115, 4, c);
    }
    if (hashN(h.id, e.i, 97) < 0.6) box(0, L, flr(1) + 0.16, flr(1) + 0.175, 0.02, 0.035, 4, [0.02, 0.02, 0.02]);    // telephone cable
    if (hashN(h.id, e.i, 98) < 0.5) { const x = w * (0.98 + Math.floor(n * 0.4)); box(x, x + 0.42, h.P + 0.6, h.P + 1.2, 0, 0.16, 4, tin); }
  }
  function drain(x) {
    const c = lin([0.62, 0.62, 0.61]);
    box(x, x + 0.1, 0.35, top - 0.3, 0.05, 0.15, 4, c);
    box(x, x + 0.1, 0.12, 0.35, 0.05, 0.4, 4, c);
  }
  function escape() {                           // steel fire escape on the end wall
    const x0 = L - 2.6, c = lin([0.36, 0.38, 0.38]);
    for (let f = 1; f < h.levels; f++) {
      const y = h.floorY(f);
      box(x0, x0 + 2.0, y - 0.05, y, 0, 1.0, 4, c);
      for (const z of [0.98]) { box(x0, x0 + 2.0, y + 0.95, y + 1.0, z - 0.03, z, 4, c); box(x0, x0 + 2.0, y + 0.48, y + 0.51, z - 0.03, z, 4, c); }
      for (const x of [x0, x0 + 1.96]) box(x, x + 0.04, 0, y + 1.0, 0.94, 0.98, 4, c);
      const yb = f === 1 ? 0.2 : h.floorY(f - 1), st = Math.round((y - yb) / 0.28);
      for (let k = 0; k < st; k++) box(x0 + 0.1 + (k / st) * 1.7, x0 + 0.38 + (k / st) * 1.7, yb + (k + 0.5) * (y - yb) / st, yb + (k + 0.5) * (y - yb) / st + 0.03, 0.15, 0.85, 4, c);
    }
  }
  function shopRow() {
    const yt = flr(1) < topY ? Math.min(flr(1), h.levels === 1 ? top : 1e9) : top, gh = Math.min(2.95, yt - 0.35);
    const pier = h.mall ? 0.3 : 0.22, pc = h.trim;
    const seg = h.kind === 'mall' ? n : Math.max(1, Math.round(n / 3));
    for (let i = 0; i < n; i++) {
      const x = i * w, isDoor = i === mid || (!h.mall && i % 3 === 1 && i !== mid + 1 && i !== mid - 1);
      if (isC(i) && h.mall) continue;
      if (e.doors.has(i)) { panel(x, -0.6, w, 0.6 + h.P, 0, 7, null, h.plinthL); stair(x, h.P, yt - h.P); continue; }
      panel(x, -0.6, w, yt + 0.6, 0.22, 7, [pier, 0.62, w - pier, 0.6 + gh], pc, 0);
      if (isDoor) {
        const dw = Math.min(1.9, w - 2 * pier - 0.5), a = w - 2 * pier - dw;
        glass(x + pier, 0.02, -0.2, dw, gh - 0.02, 5, h.fr, 2, 0.8, 0, 0.06, 0.9);
        if (a > 0.3) glass(x + pier + dw, 0.02, -0.2, a, gh - 0.02, 1, h.fr, 1, 0.8, 0, 0.06, 0.9);
        if (h.mall) box(x + 0.1, x + pier + dw + 0.2, -0.3, 0.12, 0, 0.9, 6, lin([0.52, 0.51, 0.49]));
      } else glass(x + pier, 0.02, -0.2, w - 2 * pier, gh - 0.02, 1, h.fr, w > 3 ? 3 : 2, 0.8, 0, 0.06, 0.9);
    }
    // fascia: coloured cassettes behind the signboards (which hang 12 cm off the wall)
    const fy0 = gh + 0.1, fy1 = Math.min(4.28, topY - 0.14);
    for (let s = 0; s < seg; s++) {
      const a = Math.round((s * n) / seg) * w, z = Math.round(((s + 1) * n) / seg) * w;
      const c = s === 0 || h.mall || h.kind === 'biz' ? h.accL : lin(pick(hashN(h.id, s, 41), [[0.72, 0.13, 0.12], [0.10, 0.42, 0.24], [0.12, 0.28, 0.58], [0.88, 0.66, 0.14], [0.22, 0.23, 0.26], [0.86, 0.84, 0.80]]));
      if (h.mall && isC(Math.floor((a + 0.1) / w)) && seg === n) continue;
      if (h.mall) { box(a, z, gh + 0.12, 4.1, 0, 0.08, 4, h.trim); continue; }
      box(a + 0.08, z - 0.08, fy0, fy1, 0, 0.08, 4, c);
      box(a + 0.08, z - 0.08, fy0 - 0.06, fy0, 0, 0.12, 10, [0.9, 0.85, 0.7]);
    }
  }
  function curtain() {                          // glass bay through all floors, framed
    const x0 = e.c0 * w, x1 = (e.c1 + 1) * w, c = h.mall ? h.trim : h.accL, k = Math.max(1, Math.round((x1 - x0) / 1.6)), cw = (x1 - x0 - 0.5) / k, out = h.mall ? 0.45 : 0.28;
    const yb = h.mall ? 0.05 : flr(1);
    if (!h.mall && !e.shop) return;
    for (let f = h.mall ? 0 : 1; f < h.levels; f++) {
      const y = f === 0 ? yb : flr(f), fh = f === 0 ? flr(1) - yb : flh(f);
      for (let j = 0; j < k; j++) glass(x0 + 0.25 + j * cw, y, out - 0.1, cw, fh, f === 0 ? (j === (k >> 1) ? 5 : 1) : 2, h.fr, 1, f === 0 ? 0.62 : 0, f === 0 ? 0 : 0.7, 0.035, f === 0 ? 0.95 : h.lit);
    }
    const y2 = topY + (h.mall ? 1.2 : 0.4), yb2 = h.mall ? -0.3 : yb;
    box(x0, x0 + 0.25, yb2, y2, -0.1, out, 3, c); box(x1 - 0.25, x1, yb2, y2, -0.1, out, 3, c);
    box(x0 + 0.25, x1 - 0.25, top - 0.05, y2, -0.1, out, 3, c);
    if (!h.mall) box(x0, x1, yb - 0.15, yb, 0, out, 3, c);
    if (h.label >= 0) {
      const W = Math.min(x1 - x0 - 0.8, h.mall ? 14 : 8), hh = W / 10.67 * 1.5, yc = (top + y2) / 2;
      if (e.main) box((x0 + x1 - W) / 2, (x0 + x1 + W) / 2, yc - hh / 2, yc + hh / 2, out, out + 0.12, 12, h.mall ? [0.95, 0.95, 0.93] : [0.93, 0.93, 0.92], h.label);
    }
  }
  function mallDress() {                        // colour fields, billboards and lamp line on the blind upper walls
    if (!e.street || L < 12) return;
    band(flr(1) - 0.35, flr(1) + 0.15, 0.14, 4, h.accL);
    const a = e.c0 === 0 ? (e.c1 + 1) * w : 0, z = e.c1 === n - 1 ? e.c0 * w : L, S = Math.max(1, Math.floor((z - a) / 13)), sw = (z - a) / S, y1 = flr(1) + 1.0, y2 = top - 0.5;
    for (let s = 0; s < S && e.mode === 4; s++) {
      const q = hashN(h.id, e.i * 16 + s, 51), x0 = a + s * sw + sw * 0.14, x1 = a + (s + 1) * sw - sw * 0.14, W = x1 - x0;
      if (q < 0.45) {
        const hh = Math.min(y2 - y1, W * 0.55);
        box(x0, x1, y2 - hh, y2, 0, 0.18, 4, s % 2 ? h.accL : lin(pick(q * 2.2, [[0.12, 0.13, 0.15], [0.86, 0.86, 0.84], [0.10, 0.30, 0.55]])));
        const lw = W * 0.86, lh = lw / 10.67 * 1.5;
        box((x0 + x1 - lw) / 2, (x0 + x1 + lw) / 2, y2 - hh / 2 - lh / 2, y2 - hh / 2 + lh / 2, 0.18, 0.24, 8, WHITE, pick(hashN(h.id, s, e.i + 52), [11, 12, 14, 16, 17, 23, 10, 9]));
      } else if (q < 0.75) {
        const k = Math.max(2, Math.round(W / 2.2)), cw = W / k;
        for (let f = 1; f < h.levels; f++) for (let j = 0; j < k; j++) glass(x0 + j * cw, flr(f) + 0.5, 0.05, cw, h.fh - 0.9, 2, h.fr, 1, 0, 0.01, 0.04);
      } else for (let j = 0; j < 9; j++) box(x0 + (j * W) / 9, x0 + (j * W) / 9 + 0.14, y1, y2, 0, 0.3, 4, h.trim);
    }
    const m = Math.max(1, Math.round((z - a) / 8));
    for (let i = 0; i < m; i++) { const x = a + ((i + 0.5) * (z - a)) / m; box(x - 0.2, x + 0.2, flr(1) - 0.55, flr(1) - 0.35, 0.05, 0.4, 10, [1, 0.95, 0.85]); }
    if (e.main && e.room > 1.2) {                // canopy over the pavement
      const cx = mid * w + w / 2, d = Math.min(3, e.room);
      box(cx - 5, cx + 5, 4.3, 4.6, 0, d, 4, h.accL); box(cx - 4.9, cx + 4.9, 4.26, 4.3, 0.1, d - 0.1, 10, [0.95, 0.93, 0.88]);
    }
  }
  function doorway(x, y, fh) {
    const dw = Math.min(h.kind === 'kinder' || h.levels < 2 ? 1.7 : 2.3, w - 0.5), dh = Math.min(2.65, fh - 0.4), a = (w - dw) / 2;
    panel(x, y, w, fh, 0.35, wk, [a, 0.02, a + dw, dh], h.tint, 0);
    glass(x + a, y + 0.02, -0.33, dw, dh - 0.02, 5, h.kind === 'poly' ? lin([0.36, 0.15, 0.11]) : h.kind === 'school' && h.seed < 0.5 ? lin([0.42, 0.26, 0.15]) : h.fr, dw > 2 ? 3 : 2, 0.78, 0, 0.09, 0.95);
  }
  function entrance(cx) {
    if (h.kind === 'poly' || L < 4) return;
    const room = e.room || 0, big = h.area > 500 && h.levels >= 3 && L > 14, W = Math.min(L - 0.6, big ? Math.min(9, w * 3 - 0.8) : 4.2), d = Math.max(0.9, Math.min(big ? 3.2 : 2.2, room)), dy = h.P;
    const x0 = Math.max(0.2, cx - W / 2), x1 = Math.min(L - 0.2, cx + W / 2), stone = lin(big ? [0.50, 0.48, 0.46] : [0.56, 0.55, 0.53]);
    const ns = Math.max(1, Math.round(dy / 0.15)), dl = Math.max(0.7, d - ns * 0.3 - 0.1);
    box(x0, x1, -0.3, dy, 0, dl, big ? 7 : 6, stone);
    for (let k = 1; k < ns; k++) box(x0, x1, -0.3, dy - k * (dy / ns), dl + (k - 1) * 0.3, dl + k * 0.3, big ? 7 : 6, stone);
    const cy = Math.min(dy + 3.0, flr(1) - 0.1), c = h.kind === 'kinder' || h.kind === 'school' ? h.accL : h.trim;
    box(x0 - 0.15, x1 + 0.15, cy, cy + 0.26, 0, dl + 0.35, 6, lin([0.74, 0.73, 0.70]));
    box(x0 - 0.18, x1 + 0.18, cy + 0.05, cy + 0.42, dl + 0.35, dl + 0.41, 4, c);
    for (const s of [0, 1]) box(s ? x1 + 0.12 : x0 - 0.18, s ? x1 + 0.18 : x0 - 0.12, cy + 0.05, cy + 0.42, 0, dl + 0.35, 4, c);
    if (dl > 1.1) {
      const nc = big ? 4 : 2;
      for (let k = 0; k < nc; k++) { const x = x0 + 0.25 + (k * (x1 - x0 - 0.5)) / (nc - 1); if (nc === 4 && (k === 1 || k === 2)) { if (x1 - x0 < 6) continue; } box(x - 0.14, x + 0.14, dy, cy, dl - 0.35, dl - 0.07, big ? 7 : 0, big ? stone : h.trim); }
    }
    box(cx - 0.5, cx + 0.5, cy - 0.05, cy, dl * 0.45, dl * 0.45 + 0.2, 10, [1, 0.93, 0.8]);
    for (const s of [-1, 1]) box(cx + s * 1.75 - 0.32, cx + s * 1.75 + 0.32, dy + 1.35, dy + 1.8, 0, 0.04, 4, lin(s < 0 ? [0.45, 0.10, 0.09] : [0.14, 0.22, 0.42]));
    if (h.label >= 0) {
      const lw = Math.min(x1 - x0, big ? 7.5 : 4.2), lh = lw / 10.67 * 1.35, ly = cy + 0.5;
      if (big) box(cx - lw / 2, cx + lw / 2, ly, ly + lh, dl + 0.2, dl + 0.26, 12, h.tint[0] + h.tint[1] > 0.7 ? [0.12, 0.05, 0.04] : [0.9, 0.86, 0.72], h.label);
      else box(cx - lw / 2, cx + lw / 2, ly, ly + lh, dl + 0.2, dl + 0.27, 8, WHITE, h.label);
    }
    if (h.kind === 'kinder' || h.kind === 'school') {   // pipe handrails, painted
      const rc = h.accL;
      for (const x of [x0 + 0.04, x1 - 0.08]) { box(x, x + 0.04, 0, dy + 0.9, dl + (ns - 1) * 0.3 - 0.05, dl + (ns - 1) * 0.3, 4, rc); box(x, x + 0.04, dy, dy + 0.95, dl - 0.05, dl, 4, rc); box(x, x + 0.04, dy + 0.9, dy + 0.95, 0.3, dl + (ns - 1) * 0.3, 4, rc); }
    }
  }
  function towerEdge() {
    const yt = top + h.parapet;
    if (e.mode === 1) { panel(0, -0.6, L, yt + 0.6, 0, 3, null, h.tint); return; }
    const ep = 0.35, k = Math.max(1, Math.round((L - 2 * ep) / 3)), cw = (L - 2 * ep) / k;
    box(0, ep, -0.6, yt, -0.3, 0.06, 3, h.tint); box(L - ep, L, -0.6, yt, -0.3, 0.06, 3, h.tint);
    for (let f = 0; f < h.levels; f++) {
      const y = f ? h.floorY(f) : 0.02, fh = f ? h.fh : h.floorY(1) - 0.02;
      const door = f === 0 && e.main;
      for (let i = 0; i < k; i++) {
        const isD = door && i === (k >> 1);
        glass(ep + i * cw, y, 0, cw, fh, f === 0 ? (isD ? 5 : 1) : 2, h.fr, f === 0 ? 2 : 2, f === 0 ? 0.62 : 0, f === 0 ? 0 : h.sill, 0.035, f === 0 ? 0.95 : h.lit);
      }
      if (f && h.bandsOut) box(0, L, y - 0.12, y + 0.12, 0, 0.22, 4, h.trim);
    }
    if (h.fins) for (let i = 0; i <= k; i++) { const x = ep + i * cw; box(x - 0.04, x + 0.04, h.floorY(1), yt - 0.2, 0, 0.3, 4, h.fr); }
    band(top - 0.05, yt, 0.12, 3, h.tint);
    band(h.floorY(1) - 0.35, h.floorY(1) + 0.05, 0.14, 3, h.tint);
    if (e.main) {
      const cx = ep + ((k >> 1) + 0.5) * cw, d = Math.max(0.9, Math.min(2.8, e.room || 0)), W = Math.min(L - 0.5, 7.5);
      box(cx - W / 2, cx + W / 2, 3.35, 3.6, 0, d, 4, h.fr); box(cx - W / 2 + 0.2, cx + W / 2 - 0.2, 3.31, 3.35, 0.2, d - 0.2, 10, [0.95, 0.93, 0.88]);
      box(cx - W / 2, cx + W / 2, -0.2, 0.1, 0, d, 7, h.plinthL);
      const lw = Math.min(L * 0.7, 11), lh = (lw / 10.67) * 1.35;
      box(cx - lw / 2, cx + lw / 2, yt + 0.02, yt + lh, -0.05, 0.05, 12, [0.93, 0.93, 0.92], h.label);
    }
  }
  return { P: P.pack(), B: B.pack(), G: G.pack() };
}

// ---------------------------------------------------------------- far quad of one edge: matrix + 6 vec4

const FK = 40;
function farEdge(e, out, o) {
  const h = e.h, yt = (h.pitched ? h.wallTop : h.wallTop + h.parapet) + 0.6, glassy = h.mode === 'glass';
  const w = glassy ? (e.L - 0.7) / Math.max(1, Math.round((e.L - 0.7) / 3)) : e.w, hx = (w - e.ww) / 2;
  out.set([e.X[0] * e.L, 0, e.X[1] * e.L, 0, 0, yt, 0, 0, e.nx, 0, e.nz, 0, e.ox, h.y0 - 0.6, e.oz, 1], o);
  const fl = (e.shop ? 1 : 0) + (h.strip ? 2 : 0) + (glassy ? 4 : 0) + (h.spandrel ? 8 : 0) + (h.sun ? 16 : 0) + (e.main && !h.home ? 32 : 0) + (h.mall ? 64 : 0) + (h.home && !h.high && e.mode === 0 && e.L > 7 ? 128 : 0) + (h.high ? 256 * h.high + (e.end ? 1024 : 0) : 0) + (h.stripe ? 2048 : 0);
  const sp = e.mode === 3 && h.kind === 'shop';
  out.set([w, h.fh, h.P + 0.6, h.levels,
    sp ? w / 2 - 0.55 : h.strip ? 0 : hx, sp ? 1.7 : h.sill, sp ? w / 2 + 0.55 : h.strip ? w : hx + e.ww, sp ? 2.5 : h.sill + h.win[1],
    e.mode, h.seed, fl, f0H(h, e),
    ...(e.end ? h.sideL : e.mode === 0 ? h.subL : h.tint), h.wallTop + 0.6, ...(h.pil ? h.trim : h.mall ? h.trim : h.pitched ? h.trim : h.tint), e.c0,
    ...h.accL, e.c1 + (h.pil > 0 ? 0.5 * Math.min(1, h.pil * 2) : 0)], o + 16);
}

// ---------------------------------------------------------------- roofs

class RoofBuf {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  tri(a, b, c, col, kind, up = null) {
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) return;
    nx /= l; ny /= l; nz /= l;
    if (up && nx * up[0] + ny * up[1] + nz * up[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    const hl = Math.hypot(nx, nz) || 1;
    for (const v of [a, b, c]) {
      this.pos.push(v[0], v[1], v[2]); this.nor.push(nx, ny, nz); this.col.push(col[0], col[1], col[2]);
      this.uv.push(hl > 0.05 ? (v[0] * -nz + v[2] * nx) / hl : v[0], kind);
    }
  }
  quad(a, b, c, d, col, kind, up) { this.tri(a, b, c, col, kind, up); this.tri(a, c, d, col, kind, up); }
  box(x, z, ux, uz, hx, hz, y0, y1, col, kind) {
    const P = (s, t, y) => [x + ux * s * hx - uz * t * hz, y, z + uz * s * hx + ux * t * hz];
    this.quad(P(-1, -1, y1), P(1, -1, y1), P(1, 1, y1), P(-1, 1, y1), col, kind, [0, 1, 0]);
    for (const [s0, t0, s1, t1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
      const ms = (s0 + s1) / 2, mt = (t0 + t1) / 2;
      this.quad(P(s0, t0, y0), P(s1, t1, y0), P(s1, t1, y1), P(s0, t0, y1), col, kind, [ux * ms - uz * mt, 0, uz * ms + ux * mt]);
    }
  }
}

// A rectilinear footprint as its maximal inscribed rectangles (in the frame of its longest side). Hip roofs of equal
// pitch over all of them intersect exactly like the hip roof of the whole outline: no straight skeleton needed.
function maximalRects(ring) {
  let best = 0, ang = 0;
  const nR = ring.length;
  for (let i = 0; i < nR; i++) { const p = ring[i], q = ring[(i + 1) % nR], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > best) { best = l; ang = Math.atan2(q[1] - p[1], q[0] - p[0]); } }
  const c = Math.cos(ang), s = Math.sin(ang), pts = ring.map((p) => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c]);
  const snap = (k) => {
    const v = pts.map((p) => p[k]).sort((a, b) => a - b), g = [[v[0]]];
    for (let i = 1; i < v.length; i++) (v[i] - g.at(-1)[0] < 1.0 ? g.at(-1) : (g.push([]), g.at(-1))).push(v[i]);
    return g.map((a) => a.reduce((x, y) => x + y, 0) / a.length);
  };
  for (let i = 0; i < nR; i++) {
    const p = pts[i], q = pts[(i + 1) % nR], du = Math.abs(q[0] - p[0]), dv = Math.abs(q[1] - p[1]);
    if (Math.min(du, dv) > 0.62 + 0.05 * Math.max(du, dv)) return null;
  }
  const U = snap(0), V = snap(1), nu = U.length - 1, nv = V.length - 1;
  if (nu < 1 || nv < 1 || nu > 18 || nv > 18) return null;
  const fill = (i, j) => inPoly((U[i] + U[i + 1]) / 2, (V[j] + V[j + 1]) / 2, pts), F = [];
  for (let i = 0; i < nu; i++) { F.push([]); for (let j = 0; j < nv; j++) F[i].push(fill(i, j)); }
  const full = (i0, i1, j0, j1) => { if (i0 < 0 || j0 < 0 || i1 > nu || j1 > nv) return false; for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if (!F[i][j]) return false; return true; };
  const out = [];
  for (let i0 = 0; i0 < nu; i0++) for (let i1 = i0 + 1; i1 <= nu; i1++) for (let j0 = 0; j0 < nv; j0++) for (let j1 = j0 + 1; j1 <= nv; j1++) {
    if (!full(i0, i1, j0, j1)) break;
    if (full(i0 - 1, i1, j0, j1) || full(i0, i1 + 1, j0, j1) || full(i0, i1, j0 - 1, j1) || full(i0, i1, j0, j1 + 1)) continue;
    out.push([U[i0], U[i1], V[j0], V[j1]]);
  }
  return { rects: out, c, s };
}

function pitchedRoof(h, R, mr) {
  const ov = 0.6, k = h.kind === 'poly' ? 0.34 : 0.38, y0 = h.y0 + h.wallTop + 0.02, col = h.tinL, one = mr.rects.length === 1, wall = h.tint;
  for (const [u0, u1, v0, v1] of mr.rects) {
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, long = u1 - u0 >= v1 - v0, a = (long ? u1 - u0 : v1 - v0) / 2 + ov, b = (long ? v1 - v0 : u1 - u0) / 2 + ov;
    if (b < 1.6) continue;
    const gable = one && h.seed < 0.35, rg = gable ? a - 0.25 : a - b, H = b * k;
    const P = (p, q, y) => { const u = cu + (long ? p : -q), v = cv + (long ? q : p); return [u * mr.c - v * mr.s, y0 + y, u * mr.s + v * mr.c]; };
    const A = P(-a, -b, 0), B = P(a, -b, 0), C = P(a, b, 0), D = P(-a, b, 0), r0 = P(-rg, 0, H), r1 = P(rg, 0, H), up = [0, 1, 0], t = 0.09;
    if (gable) {
      const G = (s) => [P(s * a, -b, 0), P(s * a, b, 0), P(s * a, 0, H)];
      R.quad(A, B, G(1)[2], G(-1)[2], col, 2, up); R.quad(C, D, G(-1)[2], G(1)[2], col, 2, up);
      for (const s of [-1, 1]) { const g = a - ov + 0.02, n = P(s, 0, 0), m = P(0, 0, 0); R.tri(P(s * g, -b + ov, 0), P(s * g, b - ov, 0), P(s * g, 0, H - 0.2), wall, 3, [n[0] - m[0], 0, n[2] - m[2]]); }
    } else { R.quad(A, B, r1, r0, col, 2, up); R.quad(C, D, r0, r1, col, 2, up); R.tri(B, C, r1, col, 2, up); R.tri(D, A, r0, col, 2, up); }
    // eave: fascia board and soffit
    const lo = [A, B, C, D].map((p) => [p[0], p[1] - t, p[2]]), hi = [A, B, C, D], ctr = P(0, 0, 0);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; R.quad(lo[i], lo[j], hi[j], hi[i], col, 1, [(hi[i][0] + hi[j][0]) / 2 - ctr[0], 0, (hi[i][2] + hi[j][2]) / 2 - ctr[2]]); }
    R.quad(lo[0], lo[1], lo[2], lo[3], [0.55, 0.53, 0.5], 3, [0, -1, 0]);
    // dormers and chimneys along the ridge
    const dm = Math.max(0, Math.floor(rg / 7));
    for (let i = 0; i < dm * 2; i++) {
      const s = i % 2 ? 1 : -1, p = -rg + ((i + 0.5) * 2 * rg) / (dm * 2), q = P(p, s * b * 0.45, 0), dir = long ? [mr.c, mr.s] : [-mr.s, mr.c];
      if (hashN(h.id, i, Math.round(cu)) < 0.45) continue;
      if (i % 3) R.box(q[0], q[2], dir[0], dir[1], 0.32, 0.32, y0 + H * 0.4, y0 + H + 0.5, lin([0.62, 0.42, 0.34]), 3);
      else R.box(q[0], q[2], dir[0], dir[1], 0.6, 0.75, y0 + H * 0.4, y0 + H * 0.55 + 0.75, col, 1);
    }
  }
}

// four steep metres of tin all round and a flat lid: works on any outline
function mansardRoof(h, R) {
  const ring = h.b.outer.map((p) => [p[0], p[1]]), n = ring.length, y0 = h.y0 + h.wallTop + h.parapet, H = 2.9, I = 1.15, sg = Math.sign(ringArea(ring)) || 1;
  const nrm = ring.map((p, i) => { const q = ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [((q[1] - p[1]) / l) * sg, (-(q[0] - p[0]) / l) * sg]; });
  const inn = ring.map((p, i) => { const a = nrm[(i + n - 1) % n], b = nrm[i], k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - ((a[0] + b[0]) / k) * I, p[1] - ((a[1] + b[1]) / k) * I]; });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = ring[i], b = ring[j], c = inn[j], d = inn[i];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) continue;
    R.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y0 + H, c[1]], [d[0], y0 + H, d[1]], h.tinL, 2, [nrm[i][0], 0.35, nrm[i][1]]);
  }
  const v = h.b.roof_v, lid = (k) => { let m = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.hypot(ring[i][0] - v[k * 2], ring[i][1] - v[k * 2 + 1]); if (d < bd) { bd = d; m = i; } } return [inn[m][0], y0 + H, inn[m][1]]; };
  for (let i = 0; i < h.b.roof_i.length; i += 3) R.tri(lid(h.b.roof_i[i]), lid(h.b.roof_i[i + 1]), lid(h.b.roof_i[i + 2]), [0.12, 0.10, 0.09], 0, [0, 1, 0]);
  const o = h.o, ux = Math.cos(o.ang), uz = Math.sin(o.ang);
  for (let i = 0; i < 3; i++) { const t = (i - 1) * o.L * 0.27, x = o.cx + ux * t, z = o.cz + uz * t; if (inPoly(x + 2, z + 2, ring) && inPoly(x - 2, z - 2, ring)) R.box(x, z, ux, uz, i === 1 ? 2.4 : 0.6, i === 1 ? 1.8 : 0.45, y0 + H, y0 + H + (i === 1 ? 2.2 : 1.3), h.tint, 3); }
}

// far houses of the centre come without a triangulated roof
function lidOf(b) {
  const V = (r) => r.map((p) => new THREE.Vector2(p[0], p[1])), o = V(b.outer), hs = (b.holes || []).map(V);
  if (!THREE.ShapeUtils.isClockWise(o)) o.reverse();
  for (const x of hs) if (THREE.ShapeUtils.isClockWise(x)) x.reverse();
  b.roof_i = THREE.ShapeUtils.triangulateShape(o, hs).flat(); b.roof_v = [o, ...hs].flat().flatMap((p) => [p.x, p.y]);
}

function flatRoof(h, R) {
  const b = h.b, y = h.y0 + h.wallTop, top = y + h.parapet, felt = h.mall || h.kind === 'biz' ? [0.36, 0.36, 0.35] : [0.075, 0.072, 0.07], T = 0.26;
  for (let i = 0; i < b.roof_i.length; i += 3) R.tri(...[0, 1, 2].map((k) => { const j = b.roof_i[i + k] * 2; return [b.roof_v[j], y + 0.05, b.roof_v[j + 1]]; }), felt, 0, [0, 1, 0]);
  const cop = lin([0.55, 0.55, 0.54]);
  for (const e of h.edges) {
    if (e.L < 0.7) continue;
    const a = [e.ox, e.oz], c = [e.ex, e.ez], q = (p, d, yy) => [p[0] + e.nx * d, yy, p[1] + e.nz * d];
    R.quad(q(a, -T, y), q(c, -T, y), q(c, -T, top), q(a, -T, top), h.tint, 3, [-e.nx, 0, -e.nz]);
    R.quad(q(a, 0.05, top + 0.03), q(c, 0.05, top + 0.03), q(c, -T - 0.03, top + 0.03), q(a, -T - 0.03, top + 0.03), cop, 1, [0, 1, 0]);
  }
  // stair exits, vents, cooling units on a loose row through the plan
  const o = h.o, ux = Math.cos(o.ang), uz = Math.sin(o.ang), n = Math.min(7, Math.max(1, Math.round(o.L / 9)));
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n - 0.5) * o.L, s = (hashN(h.id, i, 61) - 0.5) * o.D * 0.5, x = o.cx + ux * t - uz * s, z = o.cz + uz * t + ux * s, q = hashN(h.id, i, 62);
    const rad = q < 0.3 && h.levels > 2 ? 2.3 : 1.2;
    if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([p, w]) => !inPoly(x + ux * p * rad - uz * w * rad, z + uz * p * rad + ux * w * rad, h.rings[0]))) continue;
    if (rad > 2) { R.box(x, z, ux, uz, 1.5, 1.3, y, y + 2.5, h.tint, 3); R.box(x, z, ux, uz, 1.65, 1.45, y + 2.5, y + 2.6, cop, 1); }
    else if (q < 0.7) { R.box(x, z, ux, uz, 0.35, 0.5, y, y + 1.0, lin([0.6, 0.55, 0.5]), 3); R.box(x, z, ux, uz, 0.45, 0.6, y + 1.05, y + 1.1, cop, 1); }
    else if (h.levels > 1) R.box(x, z, ux, uz, 0.9, 0.6, y + 0.15, y + 1.25, [0.62, 0.63, 0.63], 3);
  }
}

// ---------------------------------------------------------------- module geometries

function geoFrom(attrs, idx) {
  const g = new THREE.BufferGeometry();
  for (const [k, [a, n]] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  g.setIndex(idx);
  return g;
}

// wall panel: 8 slices round the hole, 4 reveals, a sill. aSlice: column / row line 0..3, depth 0 / 1, part
function panelGeometry() {
  const sl = [], off = [], nr = [], ps = [], ix = [];
  const quad = (vs, n) => {
    const v = nr.length / 3;
    for (const q of vs) { sl.push(q[0], q[1], q[2], q[3]); off.push(q[4] || 0, q[5] || 0, q[6] || 0); nr.push(...n); ps.push(q[0], q[1], -q[2]); }
    ix.push(v, v + 1, v + 2, v, v + 2, v + 3);
  };
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (i !== 1 || j !== 1) quad([[i, j, 0, 0], [i + 1, j, 0, 0], [i + 1, j + 1, 0, 0], [i, j + 1, 0, 0]], [0, 0, 1]);
  quad([[1, 1, 0, 1], [1, 1, 1, 1], [1, 2, 1, 1], [1, 2, 0, 1]], [1, 0, 0]);
  quad([[2, 1, 1, 1], [2, 1, 0, 1], [2, 2, 0, 1], [2, 2, 1, 1]], [-1, 0, 0]);
  quad([[1, 1, 0, 1], [2, 1, 0, 1], [2, 1, 1, 1], [1, 1, 1, 1]], [0, 1, 0]);
  quad([[1, 2, 1, 1], [2, 2, 1, 1], [2, 2, 0, 1], [1, 2, 0, 1]], [0, -1, 0]);
  const e = 0.05, d = 0.1, s = -0.055;
  quad([[1, 1, 0, 2, -e, 0, d], [2, 1, 0, 2, e, 0, d], [2, 1, 0, 2, e, 0.012, 0], [1, 1, 0, 2, -e, 0.012, 0]], [0, 1, 0]);
  quad([[1, 1, 0, 2, -e, s, d], [2, 1, 0, 2, e, s, d], [2, 1, 0, 2, e, 0, d], [1, 1, 0, 2, -e, 0, d]], [0, 0, 1]);
  quad([[1, 1, 0, 2, -e, s, 0], [2, 1, 0, 2, e, s, 0], [2, 1, 0, 2, e, s, d], [1, 1, 0, 2, -e, s, d]], [0, -1, 0]);
  return geoFrom({ position: [ps, 3], normal: [nr, 3], aSlice: [sl, 4], aOff: [off, 3] }, ix);
}

// window: pane, outer frame with inner sides, up to 4 mullions and a transom, all placed by the vertex shader.
// aW: x = a*w + b*t, y = c*h + d*t; aV: z / depth, part (0 pane, 1 frame, 2 mullion k, 3 transom), k
function windowGeometry() {
  const A = [], V = [], N = [], ps = [], ix = [];
  const quad = (vs, n) => { const v = N.length / 3; for (const q of vs) { A.push(q[0], q[1], q[2], q[3]); V.push(q[4], q[5], q[6] || 0); N.push(...n); ps.push(q[0], q[2], q[4]); } ix.push(v, v + 1, v + 2, v, v + 2, v + 3); };
  quad([[0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0], [1, 0, 1, 0, 0, 0], [0, 0, 1, 0, 0, 0]], [0, 0, 1]);
  const F = [[[0, 0, 0, 0], [0, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 0]], [[1, -1, 0, 0], [1, 0, 0, 0], [1, 0, 1, 0], [1, -1, 1, 0]], [[0, 1, 0, 0], [1, -1, 0, 0], [1, -1, 0, 1], [0, 1, 0, 1]], [[0, 1, 1, -1], [1, -1, 1, -1], [1, -1, 1, 0], [0, 1, 1, 0]]];
  for (const f of F) quad(f.map((q) => [...q, 1, 1]), [0, 0, 1]);
  quad([[0, 1, 0, 0, 1, 1], [0, 1, 0, 0, 0, 1], [0, 1, 1, 0, 0, 1], [0, 1, 1, 0, 1, 1]], [1, 0, 0]);
  quad([[1, -1, 0, 0, 0, 1], [1, -1, 0, 0, 1, 1], [1, -1, 1, 0, 1, 1], [1, -1, 1, 0, 0, 1]], [-1, 0, 0]);
  quad([[0, 0, 0, 1, 1, 1], [1, 0, 0, 1, 1, 1], [1, 0, 0, 1, 0, 1], [0, 0, 0, 1, 0, 1]], [0, 1, 0]);
  quad([[0, 0, 1, -1, 0, 1], [1, 0, 1, -1, 0, 1], [1, 0, 1, -1, 1, 1], [0, 0, 1, -1, 1, 1]], [0, -1, 0]);
  for (let k = 1; k <= 4; k++) {
    quad([[0, -0.4, 0, 0, 0.8, 2, k], [0, 0.4, 0, 0, 0.8, 2, k], [0, 0.4, 1, 0, 0.8, 2, k], [0, -0.4, 1, 0, 0.8, 2, k]], [0, 0, 1]);
    quad([[0, -0.4, 0, 0, 0, 2, k], [0, -0.4, 0, 0, 0.8, 2, k], [0, -0.4, 1, 0, 0.8, 2, k], [0, -0.4, 1, 0, 0, 2, k]], [-1, 0, 0]);
    quad([[0, 0.4, 0, 0, 0.8, 2, k], [0, 0.4, 0, 0, 0, 2, k], [0, 0.4, 1, 0, 0, 2, k], [0, 0.4, 1, 0, 0.8, 2, k]], [1, 0, 0]);
  }
  quad([[0, 0, 0, -0.4, 0.85, 3], [1, 0, 0, -0.4, 0.85, 3], [1, 0, 0, 0.4, 0.85, 3], [0, 0, 0, 0.4, 0.85, 3]], [0, 0, 1]);
  quad([[0, 0, 0, 0.4, 0.85, 3], [1, 0, 0, 0.4, 0.85, 3], [1, 0, 0, 0.4, 0, 3], [0, 0, 0, 0.4, 0, 3]], [0, 1, 0]);
  return geoFrom({ position: [ps, 3], normal: [N, 3], aW: [A, 4], aV: [V, 3] }, ix);
}

// ---------------------------------------------------------------- sign / mural atlas: 2 x 12 labels, below them 8 murals

const AT = { w: 2048, h: 2048, lh: 80, my: 1024 };
function makeAtlas() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = AT.w; cv.height = AT.h;
  const g = cv.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  LABELS.forEach(([s, bg, fg], i) => {
    const x = (i % 2) * 1024, y = Math.floor(i / 2) * AT.lh;
    g.fillStyle = bg; g.fillRect(x, y, 1024, AT.lh);
    let px = 62;
    do { g.font = `bold ${px}px "DejaVu Sans", Arial, sans-serif`; px -= 3; } while (g.measureText(s).width > 960);
    g.fillStyle = fg; g.fillText(s, x + 512, y + AT.lh / 2 + 3);
  });
  const M = [['#8fd0ee', 0], ['#ffe08a', 1], ['#a7dfb0', 2], ['#f6b9a8', 3], ['#e9dcc0', 4], ['#28547c', 5], ['#7c2a20', 6], ['#d9c79a', 7]];
  M.forEach(([bg, k], i) => {
    const X = (i % 4) * 512, Y = AT.my + Math.floor(i / 4) * 512;
    g.save(); g.beginPath(); g.rect(X, Y, 512, 512); g.clip(); g.translate(X, Y);
    g.fillStyle = bg; g.fillRect(0, 0, 512, 512);
    const circ = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); };
    if (k < 4) {                                // kindergarten: sun, peaks, yurt, flowers, balloons
      for (let a = 0; a < 12; a++) { const t = (a / 12) * 6.283; poly('#f7a81b', [400 + Math.cos(t) * 100, 110 + Math.sin(t) * 100], [400 + Math.cos(t + 0.16) * 62, 110 + Math.sin(t + 0.16) * 62], [400 + Math.cos(t - 0.16) * 62, 110 + Math.sin(t - 0.16) * 62]); }
      circ(400, 110, 58, '#ffcf33');
      poly('#6d8fc4', [0, 380], [120, 150], [250, 380]); poly('#fff', [120, 150], [92, 205], [120, 192], [148, 210]);
      poly('#86a6d6', [170, 380], [300, 200], [440, 380]); poly('#fff', [300, 200], [276, 236], [300, 226], [324, 238]);
      g.fillStyle = '#5fae4a'; g.fillRect(0, 360, 512, 152);
      if (k % 2 === 0) { g.fillStyle = '#fff6e6'; g.fillRect(170, 350, 160, 80); poly('#fff6e6', [160, 350], [340, 350], [275, 290], [225, 290]); g.fillStyle = '#c0392b'; g.fillRect(170, 345, 160, 12); g.fillRect(232, 370, 36, 60); }
      else for (let b = 0; b < 3; b++) { circ(150 + b * 90, 250 - (b % 2) * 40, 34, ['#e23c4e', '#2f7fd0', '#f2a41b'][b]); g.strokeStyle = '#555'; g.lineWidth = 3; g.beginPath(); g.moveTo(150 + b * 90, 284 - (b % 2) * 40); g.lineTo(240, 420); g.stroke(); }
      for (let f = 0; f < 7; f++) { const x = 40 + f * 72, y = 455 + (f % 2) * 22; for (let a = 0; a < 5; a++) circ(x + Math.cos(a * 1.257) * 13, y + Math.sin(a * 1.257) * 13, 9, ['#e8507a', '#fff', '#f7c21b'][f % 3]); circ(x, y, 8, '#8a4b12'); }
    } else {                                    // school: ram-horn ornament or a 1970s mosaic of atom, book and peaks
      const fg = ['#8a2a1e', '#f2c84a', '#f0d9a0', '#24506e'][k - 4];
      g.strokeStyle = fg; g.fillStyle = fg; g.lineCap = 'round';
      if (k % 2 === 0) {
        g.lineWidth = 20; g.strokeRect(22, 22, 468, 468);
        for (const [cx, cy, s, sy] of [[256, 170, 1, 1], [256, 342, 1, -1]]) for (const m of [-1, 1]) {
          g.lineWidth = 24; g.beginPath(); g.moveTo(cx, cy + 70 * sy); g.bezierCurveTo(cx + m * 40 * s, cy - 90 * sy, cx + m * 190 * s, cy - 90 * sy, cx + m * 170 * s, cy + 15 * sy); g.bezierCurveTo(cx + m * 160, cy + 70 * sy, cx + m * 85, cy + 50 * sy, cx + m * 105, cy - 2 * sy); g.stroke();
        }
        poly(fg, [256, 216], [296, 256], [256, 296], [216, 256]);
      } else {
        g.lineWidth = 12;
        for (let a = 0; a < 3; a++) { g.save(); g.translate(256, 190); g.rotate((a * Math.PI) / 3); g.beginPath(); g.ellipse(0, 0, 150, 52, 0, 0, 7); g.stroke(); g.restore(); }
        circ(256, 190, 24, '#c8392b'); poly('#f4f0e2', [96, 400], [256, 440], [256, 340], [96, 300]); poly('#dcd6c2', [416, 400], [256, 440], [256, 340], [416, 300]);
      }
      g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 2;   // tesserae
      for (let t = 0; t <= 512; t += 16) { g.beginPath(); g.moveTo(t, 0); g.lineTo(t, 512); g.moveTo(0, t); g.lineTo(512, t); g.stroke(); }
    }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false;
  return t;
}

// ---------------------------------------------------------------- shaders

const VARY = 'varying vec3 vLoc;\nvarying vec4 vD;\nvarying vec4 vH;\nvarying vec4 vT;\nvarying vec4 vM;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying vec2 vPart;\n';
const WALL_VP = `#ifdef PUB_PANEL\nattribute vec4 aSlice;\nattribute vec3 aOff;\nattribute vec4 aDim;\nattribute vec4 aHole;\n#endif\nattribute vec4 aTint;\nattribute vec4 aMisc;\n${VARY}`;
const WALL_VB = /* glsl */ `
#ifdef PUB_PANEL
  float bx[4] = float[4](0.0, aHole.x, aHole.z, aDim.x);
  float by[4] = float[4](0.0, aHole.y, aHole.w, aDim.y);
  vec3 transformed = vec3(bx[int(aSlice.x + 0.5)], by[int(aSlice.y + 0.5)], -aSlice.z * aDim.z) + aOff;
  if (aSlice.w > 1.5 && aMisc.z < 0.5) transformed = vec3(0.0);
  vLoc = transformed; vD = aDim; vH = aHole; vPart = vec2(aSlice.w, aDim.w);
#else
  vec3 transformed = position;
  vD = vec4(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz), normal.z);
  vLoc = (position + 0.5) * vD.xyz; vH = vec4(0.0); vPart = vec2(0.0, aMisc.x);
#endif
  vT = aTint; vM = aMisc;
  vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  { mat3 im = mat3(instanceMatrix); vWN = normalize(mat3(modelMatrix) * (im * (normal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]))))); }
`;
// kinds: 0 plaster, 1 brick, 2 concrete panels, 3 composite cassettes, 4 painted metal, 5 ribbed sheet, 6 raw concrete, 7 stone tiles,
// 8 atlas sign, 9 AC unit, 10 light, 11 small ceramic tile, 12 cut-out letters, 13 awning, 14 -, 12 on panels = siding
const WALL_FP = /* glsl */ `
${NOISE_GLSL}
${MS_PARS}
uniform sampler2D tAtlas;
uniform float uNight;
uniform float uSnow;
${VARY}
float grid2(vec2 p, vec2 s, float j) {      // joint mask of a tile grid, faded out when it gets sub-pixel
  vec2 f = fract(p / s), d = min(f, 1.0 - f) * s, w = fwidth(p) + 1e-4;
  vec2 m = 1.0 - smoothstep(vec2(j), vec2(j) + w, d);
  return max(m.x * clamp(1.6 - w.x / s.x * 5.0, 0.0, 1.0), m.y * clamp(1.6 - w.y / s.y * 5.0, 0.0, 1.0));
}
void pubWall(out vec3 alb, out float rough, out float metal, out vec3 nW, out vec3 em) {
  vec3 N = normalize(vWN);
  bool side = abs(N.y) < 0.6;
  vec3 T = side ? normalize(cross(vec3(0.0, 1.0, 0.0), N)) : vec3(1.0, 0.0, 0.0);
  vec3 B = side ? vec3(0.0, 1.0, 0.0) : normalize(cross(N, T));
  vec2 uv = vec2(dot(vWP, T), dot(vWP, B));
  int k = int(vPart.y + 0.5), part = int(vPart.x + 0.5);
#ifdef PUB_PANEL
  float seed = vM.x, dirt = vT.a, gy = vWP.y - vM.w;
#else
  float seed = vM.z, dirt = 0.6, gy = vWP.y - vM.w;
#endif
  vec3 tint = vT.rgb;
  float big = fbm(uv * vec2(0.17, 0.28) + seed * 17.0), mid = vnoise(uv * 2.1 + seed * 5.0);
  vec3 tn = vec3(0.0, 0.0, 1.0);
  alb = tint; rough = 0.9; metal = 0.0; em = vec3(0.0);
  float bump = 0.0;
  if (part == 2) { alb = vec3(0.42, 0.43, 0.43) * (0.85 + 0.25 * mid); rough = 0.5; metal = 0.5; }
  else if (k == 0 || k == 6) {
    alb *= (0.88 + 0.22 * big) * (0.96 + 0.07 * mid); bump = k == 6 ? 1.3 : 0.9;
    if (k == 6) alb *= 0.93 + 0.12 * vnoise(uv * 9.0);
  } else if (k == 1) {
    alb *= 0.9 + 0.18 * big;
    if (side) msBrick(alb, tn, uv);
  } else if (k == 2) {
    alb *= (0.88 + 0.2 * big) * (0.95 + 0.1 * mid) * (0.97 + 0.06 * vnoise(uv * 13.0)); bump = 1.2;
#ifdef PUB_PANEL
    if (part == 0) {
      float e = min(min(vLoc.x, vD.x - vLoc.x), min(vLoc.y, vD.y - vLoc.y)), w = fwidth(e) + 1e-4;
      alb *= 1.0 - 0.65 * (1.0 - smoothstep(0.012, 0.018 + w, e)) * clamp(1.4 - w * 14.0, 0.0, 1.0);
      alb *= 1.0 - 0.14 * exp(-e / 0.12) * dirt;
    }
#endif
  } else if (k == 3) {
    vec2 ts = vec2(1.2, 0.8);
    alb *= (0.96 + 0.07 * h21(floor(uv / ts) + seed)) * (0.95 + 0.07 * big);
    alb = mix(alb, alb * 0.5, grid2(uv, ts, 0.006)); rough = 0.42; metal = 0.2;
  } else if (k == 4) { alb *= 0.94 + 0.09 * mid; rough = 0.48; metal = 0.1; }
  else if (k == 5) { float s = sin(uv.x * 6.2832 / 0.18); tn.x = s * 0.35 * clamp(1.0 - fwidth(uv.x) * 14.0, 0.0, 1.0); alb *= 0.9 + 0.1 * s * step(fwidth(uv.x), 0.05); rough = 0.5; metal = 0.3; }
  else if (k == 7) {
    vec2 ts = vec2(0.6, 0.45);
    alb *= (0.8 + 0.25 * h21(floor(uv / ts) + 7.0)) * (0.82 + 0.36 * vnoise(uv * 45.0) * clamp(1.0 - fwidth(uv.x) * 25.0, 0.0, 1.0));
    alb *= 1.0 - 0.5 * grid2(uv, ts, 0.004); rough = 0.4;
  } else if (k == 11) { alb *= (0.9 + 0.18 * big) * (0.95 + 0.1 * h21(floor(uv / vec2(0.12, 0.25)))); alb *= 1.0 - 0.35 * grid2(uv, vec2(0.12, 0.25), 0.004); rough = 0.45; }
#ifdef PUB_PANEL
  else if (k == 12) { float f = fract(uv.y / 0.2); alb *= (0.8 + 0.2 * smoothstep(0.0, 0.12, f)) * (0.93 + 0.1 * big); tn.y = (0.5 - f) * 0.35; rough = 0.55; }
#else
  else if (k == 8 || k == 12) {
    vec2 q = vLoc.xy / vD.xy; float id = vM.y;
    vec2 a = id < 39.5 ? vec2((mod(id, 2.0) + q.x) * 0.5, (floor(id / 2.0) + 1.0 - (k == 12 ? 0.04 + 0.92 * q.y : q.y)) * ${(AT.lh / AT.h).toFixed(6)})
      : vec2((mod(id - 40.0, 4.0) + 0.01 + 0.98 * q.x) * 0.25, 0.5 + (floor((id - 40.0) / 4.0) + 0.99 - 0.98 * q.y) * 0.25);
    if (vD.w > 0.5) {
      vec3 c = texture2D(tAtlas, a).rgb;
      if (k == 12) {
        vec3 bg = texture2D(tAtlas, vec2((floor(a.x * 2.0) + 0.006) * 0.5, a.y)).rgb;
        if (distance(c, bg) < 0.28) discard;
        em = tint * uNight * 0.9;
      } else { alb = c; em = id < 39.5 ? c * uNight * 0.7 : vec3(0.0); if (id > 39.5) alb = c * (0.72 + 0.25 * big); }
    } else if (k == 12) discard;
    rough = 0.5;
  } else if (k == 9) {
    rough = 0.5;
    if (vD.w > 0.5) { vec2 q = vLoc.xy / vD.xy; float rr = length((q - vec2(0.36, 0.5)) * vD.xy); alb *= 1.0 - 0.6 * step(rr, 0.21) * (0.6 + 0.4 * step(0.5, fract(rr / 0.035))); }
  } else if (k == 10) { alb = tint * 0.9; em = vec3(1.0, 0.86, 0.62) * uNight * 2.4; }
  else if (k == 13) { alb = mix(tint, vec3(0.82, 0.80, 0.75), step(0.5, fract(vLoc.x / 0.5))); rough = 0.85; }
#endif
  if (side && (k == 0 || k == 2 || k == 6)) { vec3 t0 = vec3(0.0); msConcrete(alb, t0, uv, k == 0 ? 0.6 : 0.85); tn.xy += t0.xy * bump; if (k != 6 && part == 0) msPeel(alb, tn, uv, dirt * 0.6); }
  bool wallish = k <= 3 || k == 6 || k == 7 || k == 11 || k == 12 && vPart.x >= 0.0;
#ifdef PUB_PANEL
  if (part == 0) {
    float up = max(vM.y - vWP.y, 0.0);        // rain wash under the roof edge
    alb *= 1.0 - 0.16 * dirt * exp(-up / 1.1) * (0.4 + 0.6 * vnoise(vec2(uv.x * 2.6, 0.5)));
    float hw = vH.z - vH.x;
    if (hw > 0.05 && vM.z > 0.5) {            // streaks below the sill
      float dx = (vLoc.x - vH.x) / hw, below = vH.y - vLoc.y;
      if (below > 0.0 && dx > -0.03 && dx < 1.03) {
        float ends = exp(-min(dx + 0.03, 1.03 - dx) * hw / 0.12);
        float s = exp(-below / (0.4 + 0.7 * vnoise(vec2(uv.x * 4.0, 3.5)))) * (0.2 + 0.8 * max(smoothstep(0.35, 0.8, vnoise(vec2(uv.x * 13.0, uv.y * 0.3))), ends));
        alb *= 1.0 - 0.32 * s * dirt;
      }
    }
  }
  if (part == 1) { alb *= mix(0.95, 0.6, clamp(-vLoc.z / max(vD.z, 0.01), 0.0, 1.0)); }
#endif
  if (side && (k <= 2 || k == 6) && part == 0) msAge(alb, uv, gy, 0.35 + 0.55 * dirt);
  else if (wallish) alb *= mix(vec3(0.78, 0.73, 0.66), vec3(1.0), smoothstep(0.0, 1.0, gy + 0.5 * vnoise(uv * vec2(3.0, 0.5))));
  float sn = uSnow * smoothstep(0.5, 0.8, N.y);
  alb = mix(alb, vec3(0.87, 0.89, 0.93), sn); rough = mix(rough, 0.9, sn);
  nW = normalize(T * tn.x + B * tn.y + N * tn.z);
}
`;

const GV = 'varying vec4 vG0;\nvarying vec4 vG1;\nvarying vec4 vG2;\nvarying vec4 vG3;\nvarying vec3 vP;\nvarying vec3 vWP;\nvarying vec3 vTx;\nvarying vec3 vNz;\nvarying vec3 vWN;\nvarying float vK;\n';
const GLASS_VP = `attribute vec4 aW;\nattribute vec3 aV;\nattribute vec4 aG0;\nattribute vec4 aG1;\nattribute vec4 aG2;\nattribute vec4 aG3;\n${GV}`;
const GLASS_VB = /* glsl */ `
  float t = aG1.w, dz = 0.055;
  vec3 transformed = vec3(aW.x * aG0.x + aW.y * t, aW.z * aG0.y + aW.w * t, aV.x * dz);
  if (aV.y > 1.5 && aV.y < 2.5) { transformed.x += aV.z / aG0.z * aG0.x; if (aV.z > aG0.z - 0.5) transformed = vec3(0.0); }
  if (aV.y > 2.5) { transformed.y += aG0.w * aG0.y; if (aG0.w < 0.01) transformed = vec3(0.0); }
  vG0 = aG0; vG1 = aG1; vG2 = aG2; vG3 = aG3; vP = transformed; vK = aV.y;
  vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vTx = normalize(mat3(modelMatrix) * instanceMatrix[0].xyz); vNz = normalize(mat3(modelMatrix) * instanceMatrix[2].xyz);
  vWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
`;
// styles: 0 room window, 1 shop window, 2 curtain wall (opaque below the sill height), 5 glass door
const GLASS_FP = /* glsl */ `
${MIRROR_PARS}
${NOISE_GLSL}
uniform float uNight;
${GV}
void pubGlass(out vec3 alb, out float rough, out float metal, out vec3 nW, out vec3 em) {
  nW = normalize(vWN); em = vec3(0.0); metal = 0.0;
  vec2 s = vG0.xy, p = vP.xy;
  int st = int(vG2.x + 0.5);
  float seed = vG2.y;
  if (vK > 0.5) {
    alb = vG1.rgb * (0.9 + 0.12 * vnoise(p * vec2(20.0, 3.0) + seed * 9.0)); rough = 0.45; metal = st == 2 || st == 1 ? 0.35 : 0.0;
    alb *= 0.8 + 0.2 * smoothstep(0.0, 0.05, vP.z);
    return;
  }
  float pane = floor(p.x / s.x * vG0.z) + (vG0.w > 0.01 && p.y > vG0.w * s.y ? 8.0 : 0.0);
  float h1 = h21(vec2(pane + 1.0, seed * 37.0)), h2 = h21(vec2(seed * 91.0, 2.0)), h3 = h21(vec2(seed * 53.0, 7.0));
  if (st == 2 && p.y < vG2.w) {               // spandrel
    alb = vG3.rgb * 1.6 + 0.012; rough = 0.12; metal = 0.0;
    alb *= 1.0 - 0.5 * smoothstep(0.03, 0.0, abs(p.y - vG2.w));
    return;
  }
  vec3 T = vTx, N = vNz;
  nW = normalize(N + (T * (h1 - 0.5) + vec3(0.0, h21(vec2(pane, seed)) - 0.5, 0.0)) * (st == 0 ? 0.045 : 0.018));
  alb = vG3.rgb; rough = 0.05 + 0.07 * step(0.75, h1); gMir = 1.0; gFace = N;
  vec3 V = normalize(vWP - cameraPosition), rd = vec3(dot(V, T), V.y, dot(V, N));
  float lit = step(h2, vG3.a), rW = max(vG2.z, s.x + 0.4), D = st == 1 ? 6.0 : st == 5 ? 5.0 : 5.0;
  float sill = st == 2 ? 0.1 : vG2.w, y0 = st == 2 ? 0.0 : -sill, y1 = st == 1 || st == 5 ? max(3.2, s.y + 0.1) : max(2.9, s.y + sill);
  if (st == 2) y1 = s.y - 0.3;
  if (st != 0) rW = 9.0;
  float x0 = s.x * 0.5 - rW * 0.5, x1 = x0 + rW;
  float tx = (rd.x > 0.0 ? x1 - p.x : x0 - p.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x), ty = (rd.y > 0.0 ? y1 - p.y : y0 - p.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), tz = D / max(-rd.z, 1e-3);
  if (ty < 0.0) ty = 0.0;
  float tt = min(tx, min(ty, tz));
  vec3 hp = vec3(p, 0.0) + rd * tt;
  vec3 wall = mix(vec3(0.62, 0.60, 0.52), mix(vec3(0.50, 0.58, 0.54), vec3(0.62, 0.52, 0.42), step(0.5, h3)), step(0.4, h3)), c;
  float lampy = 0.0;
  if (tt == tz) {
    c = wall * (hp.y - y0 < 1.3 ? 0.7 : 1.0);
    if (st == 0 && hp.y - y0 > 1.0 && hp.y - y0 < 2.1 && abs(hp.x - s.x * 0.5) < rW * 0.32) c = h3 < 0.35 ? vec3(0.05, 0.13, 0.09) : h3 < 0.7 ? vec3(0.32, 0.22, 0.14) : c;
    if (st == 1) { float sh = step(0.12, fract(hp.y / 0.42)); vec3 g = 0.25 + 0.6 * vec3(h21(floor(hp.xy * vec2(9.0, 2.38))), h21(floor(hp.xy * vec2(9.0, 2.38)) + 3.0), h21(floor(hp.xy * vec2(9.0, 2.38)) + 8.0)); c = hp.y < 2.1 ? mix(vec3(0.42), mix(vec3(dot(g, vec3(0.333))), g, 0.28) * vec3(1.0, 0.93, 0.82), sh) * (0.55 + 0.35 * vnoise(vec2(hp.x * 0.9, seed * 40.0))) : vec3(0.72); }
    if (st == 5) c = hp.y < 2.2 && abs(fract(hp.x / 2.6) - 0.5) < 0.2 ? vec3(0.10, 0.07, 0.05) : c;
  } else if (tt == ty) {
    if (rd.y > 0.0) { c = vec3(0.74); lampy = step(abs(fract(hp.x / 2.4) - 0.5), 0.09) * step(abs(fract(hp.z / 1.9) - 0.5), 0.36); }
    else c = (st == 0 ? vec3(0.27, 0.18, 0.11) : vec3(0.48, 0.46, 0.43)) * (0.9 + 0.1 * step(0.5, fract(hp.x * 1.6)));
  } else c = wall * 0.8;
  float dep = -hp.z, day = (1.0 - uNight) * (st == 1 || st == 5 ? 0.34 : 0.26) / (1.0 + 0.4 * dep), shopLit = st == 1 || st == 5 ? 1.0 : 0.0;
  vec3 lamp = shopLit > 0.5 ? vec3(1.0, 0.9, 0.74) : mix(vec3(0.92, 0.97, 1.0), vec3(1.0, 0.8, 0.52), step(0.45, h3));
  vec3 inn = c * (day + lamp * lit * (uNight * 0.95 + (1.0 - uNight) * (0.16 + 0.12 * shopLit))) + lampy * lamp * lit * (0.5 + 1.5 * uNight);
  if (st == 0) {                              // tulle, blinds, side curtains, or nothing
    float q = h21(vec2(seed * 29.0, 4.0)), u = p.x / s.x;
    vec3 cl = vec3(0.78, 0.77, 0.72) * ((1.0 - uNight) * 0.24 + lit * uNight * 0.75 * lamp);
    if (q < 0.34) inn = mix(inn, cl * (0.86 + 0.14 * sin(p.x * 44.0)), 0.62);
    else if (q < 0.56) { float sl = mix(0.8, 1.0, step(0.16, fract(p.x / 0.12))); inn = mix(inn, cl * (0.8 + 0.2 * h21(vec2(floor(p.x / 0.12), seed))), sl * 0.88 * step(h3 * 0.5, u)); }
    else if (q < 0.76) { float sd = max(1.0 - smoothstep(0.14, 0.17, u), smoothstep(0.83, 0.86, u)); inn = mix(inn, cl * mix(vec3(0.75, 0.4, 0.3), vec3(0.5, 0.62, 0.45), step(0.5, h3)) * (0.7 + 0.3 * sin(p.x * 36.0)), sd); }
  } else inn *= mix(vec3(1.0), vG3.rgb * 9.0 + 0.25, st == 2 ? 0.75 : 0.15);
  if (st == 5) { float cx = abs(fract(p.x / s.x * vG0.z) - 0.5); if (p.y > 0.9 && p.y < 1.35 && cx > 0.36 && cx < 0.41) { alb = vec3(0.6); rough = 0.3; metal = 0.7; inn = vec3(0.0); } }
  em = inn * smoothstep(-0.02, 0.10, min(min(p.x, s.x - p.x), s.y - p.y) + 0.03);
}
`;

const FV = 'varying vec4 vF0;\nvarying vec4 vF1;\nvarying vec4 vF2;\nvarying vec4 vF3;\nvarying vec4 vF4;\nvarying vec4 vF5;\nvarying vec2 vQ;\nvarying float vLen;\n';
const FAR_VP = `attribute vec4 aF0;\nattribute vec4 aF1;\nattribute vec4 aF2;\nattribute vec4 aF3;\nattribute vec4 aF4;\nattribute vec4 aF5;\n${FV}`;
const FAR_VB = `vec3 transformed = position;\nvF0 = aF0; vF1 = aF1; vF2 = aF2; vF3 = aF3; vF4 = aF4; vF5 = aF5;\nvLen = length(instanceMatrix[0].xyz);\nvQ = position.xy * vec2(vLen, length(instanceMatrix[1].xyz));\n`;
const FAR_FP = /* glsl */ `
${NOISE_GLSL}
${FARWALL_GLSL}
uniform float uNight;
${FV}
float rc(vec2 p, vec4 r) { return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
void pubFar(out vec3 alb, out float rough, out vec3 em) {
  float cw = vF0.x, fh = vF0.y, P = vF0.z, lv = vF0.w, fh0 = vF2.w, seed = vF2.y, top = vF3.w;
  int mode = int(vF2.x + 0.5), fl = int(vF2.z + 0.5);
  vec2 q = vQ;
  bool shop = (fl & 1) != 0, strip = (fl & 2) != 0, gl = (fl & 4) != 0, mall = (fl & 64) != 0;
  float xx = gl ? q.x - 0.35 : q.x, yy = q.y - P, ci = floor(xx / cw), f = yy < fh0 ? 0.0 : 1.0 + floor((yy - fh0) / fh), fy = yy < fh0 ? yy : yy - fh0 - (f - 1.0) * fh;
  vec2 c = vec2(xx - ci * cw, fy);
  float nC = floor(vLen / cw + 0.5), pil = fract(vF5.w + 0.001) > 0.02 && vF5.w > -1.0 ? fract(vF5.w + 0.001) : 0.0, c1 = floor(vF5.w + 0.001);
  if (vF5.w < 0.0) { c1 = -1.0; pil = vF5.w + 1.0; }
  float h1 = h21(vec2(ci, f) + seed * 19.0);
  vec3 wall = vF3.rgb * (0.9 + 0.18 * fbm(q * 0.16 + seed * 7.0));
  alb = wall; rough = 0.88; em = vec3(0.0);
  float win = 0.0, sp = 0.0, glz = 0.0;
  if (gl) {
    bool in0 = xx > 0.0 && xx < vLen - 0.7 && q.y > 0.6 && q.y < top;
    if (in0) { glz = 1.0; sp = f > 0.0 && fy < 0.95 ? 1.0 : 0.0; float m = min(abs(fract(c.x / (cw * 0.5) + 0.5) - 0.5) * cw * 0.5, min(abs(fy), abs(fy - 0.95))); if (m < 0.045) { glz = 0.0; alb = vF4.rgb * 0.8; } }
  } else if (yy < 0.0) alb = shop ? vec3(0.08) : wall * 0.45;
  else if (q.y > top) alb = shop && lv < 1.5 ? vF5.rgb : wall;
  else if (ci >= vF4.w && ci <= c1 && (mall || f > 0.0)) { glz = 1.0; sp = f > 0.0 && fy < 0.7 ? 1.0 : 0.0; float m = abs(fract(c.x / (cw / 3.0) + 0.5) - 0.5) * cw / 3.0; if (m < 0.05 || abs(fy) < 0.05) { glz = 0.0; alb = vF4.rgb; } }
  else if (shop && f < 0.5) { win = rc(c, vec4(0.25, -0.1, cw - 0.25, 2.8)); alb = fy > 2.85 && fy < 4.15 ? vF5.rgb : vec3(0.12); if (win > 0.5) { alb = vec3(0.07, 0.065, 0.06) * (0.6 + h1); rough = 0.1; em = vec3(1.0, 0.88, 0.7) * uNight * 0.55; } win = 0.0; }
  else {
    bool on = mode == 0 || (mode == 2 && abs(ci - floor(nC * 0.5)) < 0.5) || (mode == 3 && h1 < 0.5);
    if (f >= lv) on = false;
    if (on) win = rc(c, vF1);
    if (on && (fl & 8) != 0 && c.x > vF1.x && c.x < vF1.z && fy < vF1.y - 0.1 && fy > 0.12) alb = vF5.rgb;
    if (pil > 0.0) { if (mode == 0 && (min(c.x, cw - c.x) < pil)) { alb = vF4.rgb; win = 0.0; } }
    if ((fl & 16) != 0 && (min(c.x, cw - c.x) < 0.1 || fy < 0.12)) { alb = vF4.rgb; win = 0.0; }
    if ((fl & 768) != 0 && mode == 0 && nC > 2.5) {      // new towers: the columns of highEdge()
      bool dk = (fl & 256) != 0, en = (fl & 1024) != 0; float cc = mod(min(ci, nC - 1.0 - ci), 3.0);
      if (f > 0.0 && f < lv) {
        if (dk && !en && cc > 0.5) { alb = vec3(0.018); win = 0.0; if (fy > 0.95 && fy < fh - 0.16 && c.x > 0.1 && c.x < cw - 0.1) { alb = mix(vec3(0.03, 0.04, 0.05), vec3(0.10, 0.11, 0.12), h1); rough = 0.1; em = step(h1, 0.3) * uNight * vec3(0.9, 0.74, 0.5) * 0.6; } }
        else if (dk && !en) { win = rc(c, vec4(cw * 0.5 - 0.58, 0.3, cw * 0.5 + 0.58, 2.6)); }
        else if (!dk && cc > 1.5 && (!en || nC > 4.5)) { win = rc(c, vec4(0.3, 0.94, cw - 0.3, 2.7)); if (fy > 0.84 && fy < 0.94) alb = vF4.rgb; }
        else if (!dk && rc(c, vF1 + vec4(-0.14, -0.14, 0.14, 0.2)) > 0.5) { if (win < 0.5) alb = vF4.rgb; }
        else if (dk && en && cc > 0.5 && cc < 1.5) alb = win > 0.5 ? alb : vec3(0.06);
      }
      if (dk && !en && cc < 0.5 && f > 0.0 && min(c.x, cw - c.x) < 0.17) { alb = vF4.rgb; win = 0.0; }
      if (!dk && (f == 1.0 || f == 3.0 || f == lv - 2.0) && fy < 0.12) { alb = vF4.rgb; win = 0.0; }
    }
    if ((fl & 2048) != 0 && mode == 0 && f > 0.0 && f < lv && abs(mod(min(ci, nC - 1.0 - ci), 4.0) - 1.0) < 0.5 && c.x > vF1.x && c.x < vF1.z) alb = vF5.rgb;
    if ((fl & 128) != 0 && f > 0.0 && f < lv) {      // balconies: the rule of balcony()
      float bm = 3.0 + floor(fract(seed * 7.0) * 3.0), bk = floor(fract(seed * 13.0) * bm);
      if (abs(mod(min(ci, nC - 1.0 - ci), bm) - bk) < 0.5 && c.x > 0.3 && c.x < cw - 0.3) { if (fy < 1.02) { alb = fy < 0.06 ? vec3(0.42) : h1 < 0.62 ? vF5.rgb : mix(vF5.rgb, vec3(0.3), 0.5); win = 0.0; } else if (h1 > 0.5 && fy < 2.45) win = 1.0; }
    }
    if ((fl & 32) != 0 && !shop && f < 0.5 && abs(ci - floor(nC * 0.5)) < 0.5) win = rc(c, vec4(cw * 0.5 - 1.1, 0.0, cw * 0.5 + 1.1, 2.6));
  }
  if (win > 0.5) {
    float cur = h21(vec2(ci * 3.0, f) + seed);
    alb = mix(vec3(0.025, 0.03, 0.035), vec3(0.15, 0.15, 0.14), step(0.5, cur)); rough = 0.12;
    float e = min(min(c.x - vF1.x, vF1.z - c.x), min(c.y - vF1.y, vF1.w - c.y));
    if (e < 0.06 || abs(fract((c.x - vF1.x) / (vF1.z - vF1.x) * 2.0 + 0.5) - 0.5) < 0.05) alb = mix(alb, vec3(0.6), 0.8);
    if (c.y > vF1.w - 0.18) alb *= 0.4;
    em = step(h1, 0.22) * uNight * vec3(0.8, 0.72, 0.52) * 0.6;
  }
  if (glz > 0.5) { alb = vec3(0.02, 0.055, 0.075) * (sp > 0.5 ? 1.7 : 1.0); rough = 0.06; em = sp > 0.5 ? vec3(0.0) : step(h1, 0.4) * uNight * vec3(0.75, 0.78, 0.7) * 0.5; }
  alb *= mix(0.8, 1.0, smoothstep(0.5, 1.8, q.y));
  // sub-pixel grid -> its average
  vec2 px = fwidth(q);
  float fw = gl ? smoothstep(0.05, 0.14, length(px) / cw) : smoothstep(0.16, 0.36, length(px) / cw), lw = 0.0;
  vec3 avg = farWall(vec2(q.x, yy - fh0), px, cw, fh, vF1, (lv - 1.0) * fh + 0.8, vF3.rgb, seed, mode == 1 || mode == 4, lw);
  if (gl) { float m = ptrain(q.x, cw * 3.0, 0.0, 0.5, px.x), s = ptrain(yy - fh0, fh, 0.0, 0.95, px.y); avg = mix(mix(vec3(0.085, 0.12, 0.145), vec3(0.15, 0.185, 0.205), s), vec3(0.34, 0.36, 0.37), m); lw = 0.5 * (1.0 - s); }
  if (pil > 0.0 && !gl) avg = mix(avg, vF4.rgb, 0.85 * ptrain(q.x + pil, cw, 0.0, 2.0 * pil, px.x));
  if (yy < 0.0 || q.y > top) avg = alb;
  alb = mix(alb, avg, fw); rough = mix(rough, gl ? 0.35 : 0.7, fw); em = mix(em, lw * farLit(vec2(ci, f), seed, px, cw) * uNight * vec3(0.85, 0.72, 0.5) * 0.55, fw) + farFill(alb, length(vViewPosition), uNight);
}
`;

function patched(key, defs, shared, uni, vp, vb, fp, call, opt = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, ...opt });
  m.defines = { ...m.defines, ...defs };
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni, { uNight: shared.uNight, uSnow: shared.uSnow });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${vp}`).replace('#include <begin_vertex>', vb);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${fp}`)
      .replace('#include <map_fragment>', `vec3 pA; float pR; float pM = 0.0; vec3 pN = vec3(0.0); vec3 pE = vec3(0.0);\n${call}\ndiffuseColor.rgb = pA;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pM;')
      .replace('#include <normal_fragment_maps>', 'if (dot(pN, pN) > 0.1) normal = normalize((viewMatrix * vec4(pN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pE;');
  };
  if (key === 'pub-glass') { const f = m.onBeforeCompile; m.onBeforeCompile = (sh) => { f(sh); sh.fragmentShader = mirrorGlass(sh.fragmentShader, 'vWP', 'pN'); }; }
  return m;
}

function roofMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, vertexColors: true });
  m.customProgramCacheKey = () => 'pub-roof';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRU;\nvarying vec3 vRW;\nvarying float vUpN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRU = uv; vRW = (modelMatrix * vec4(position, 1.0)).xyz; vUpN = normal.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;\nvarying vec2 vRU;\nvarying vec3 vRW;\nvarying float vUpN;\nfloat pRf;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  { int k = int(vRU.y + 0.5); float n = fbm(vRW.xz * 0.35 + vRW.y); pRf = 0.85;
    if (k == 0) { diffuseColor.rgb *= 0.75 + 0.6 * n; float sm = min(abs(fract(vRW.x + 0.5) - 0.5), 1.0); diffuseColor.rgb *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.03 + fwidth(vRW.x), sm)) * step(fwidth(vRW.x), 0.2); }
    else if (k == 2) { float w = fwidth(vRU.x), rib = 1.0 - smoothstep(0.02, 0.035 + w, abs(fract(vRU.x / 0.55) - 0.5) * 0.55); diffuseColor.rgb *= (0.84 + 0.3 * n) * (1.0 - 0.38 * rib * clamp(1.3 - w * 5.0, 0.0, 1.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.23, 0.10, 0.05), smoothstep(0.62, 0.85, fbm(vRW.xz * 0.7 + 9.0)) * 0.55); pRf = 0.55; }
    else if (k == 1) { diffuseColor.rgb *= 0.9 + 0.15 * n; pRf = 0.5; }
    else diffuseColor.rgb *= 0.85 + 0.2 * n;
    float sn = uSnow * smoothstep(0.35, 0.7, vUpN); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), sn); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRf;');
  };
  return m;
}

// ---------------------------------------------------------------- LOD manager

// one InstancedMesh over interleaved per-instance floats (matrix first): chunks of ready arrays are copied in
class Inst {
  constructor(holder, name, geo, mat, names, cast, depth = null) { Object.assign(this, { holder, name, geo, mat: soften(mat), names, cast, depth, cap: 0, mesh: null, stride: 16 + names.length * 4 }); primeLater(() => { if (this.mesh) return null; this.alloc(1); return this.mesh; }); }
  alloc(n) {
    if (this.mesh) { this.holder.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); }
    this.cap = Math.max(256, Math.ceil(n * 1.4));
    const g = this.geo.clone();
    this.attrs = this.names.map((nm) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(nm, a); return a; });
    g.setAttribute('aF', this.fade = fadeAttr(this.cap));
    const m = this.mesh = new THREE.InstancedMesh(g, this.mat, this.cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.name = this.name; m.frustumCulled = false; m.castShadow = this.cast; m.receiveShadow = true; m.matrixAutoUpdate = false;
    if (this.depth) m.customDepthMaterial = this.depth;
    addTwin(m);
    this.holder.add(m);
  }
  set(chunks, fade = null) {      // fade: when each of them began to change (fade.js)
    const S = this.stride;
    let n = 0;
    for (const c of chunks) n += c.length / S;
    if (n > this.cap) this.alloc(n);
    if (!this.mesh) return;
    const M = this.mesh.instanceMatrix.array, A = this.attrs;
    let o = 0;
    for (const [q, c] of chunks.entries()) this.fade.array.fill(fade ? fade[q] : 0, o, o += c.length / S);
    o = 0;
    for (const c of chunks) for (let i = 0; i < c.length; i += S, o++) {
      for (let k = 0; k < 16; k++) M[o * 16 + k] = c[i + k];
      for (let a = 0; a < A.length; a++) { const T = A[a].array, q = i + 16 + a * 4, p = o * 4; T[p] = c[q]; T[p + 1] = c[q + 1]; T[p + 2] = c[q + 2]; T[p + 3] = c[q + 3]; }
    }
    this.mesh.count = n; this.mesh.visible = n > 0;
    for (const a of [this.mesh.instanceMatrix, ...A, this.fade]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}

class PublicSet {
  constructor(holder, houses, mats) {
    this.edges = houses.flatMap((h) => h.edges);
    this.near = new Set(); this.cache = new Map(); this.swaps = new Swaps(); this._x = this._z = 1e9;
    this.houses = houses.map((h) => ({ x: h.o.cx, z: h.o.cz, r: Math.hypot(h.o.L, h.o.D) / 2, edges: h.edges }));
    this.P = new Inst(holder, 'PubPanels', panelGeometry(), mats.panel, ['aDim', 'aHole', 'aTint', 'aMisc'], true, mats.depth);
    this.B = new Inst(holder, 'PubBoxes', new THREE.BoxGeometry(1, 1, 1), mats.box, ['aTint', 'aMisc'], true);
    this.G = new Inst(holder, 'PubWindows', windowGeometry(), mats.glass, ['aG0', 'aG1', 'aG2', 'aG3'], false);
    this.F = new Inst(holder, 'PubFar', new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), mats.far, ['aF0', 'aF1', 'aF2', 'aF3', 'aF4', 'aF5'], true);
    this.far = new Float32Array(this.edges.length * FK);
    this.edges.forEach((e, i) => { e.k = i; farEdge(e, this.far, i * FK); });
    this.F.set([this.far]);
  }

  // the far picture of a wall: there or not, and since when it has been changing
  _wall(e, on, f) {
    const M = this.F.mesh.instanceMatrix, A = this.F.fade, o = e.k * 16;
    if (M.array[o] === 0 && M.array[o + 2] === 0 ? on : !on) {
      for (const j of [0, 2, 5]) M.array[o + j] = on ? this.far[e.k * FK + j] : 0;
      M.addUpdateRange(o, 16); M.needsUpdate = true;
    }
    A.array[e.k] = f; A.addUpdateRange(e.k, 1); A.needsUpdate = true;
  }

  update(x, z) {
    if (this.swaps.rested()) this._fill();
    if (Math.abs(x - this._x) < 3 && Math.abs(z - this._z) < 3) return;
    const once = !SPAN || Math.abs(x - this._x) > 60 || Math.abs(z - this._z) > 60;      // a jump across the map: nobody has seen the old look
    this._x = x; this._z = z;
    const N = this.near, W = this.swaps;
    let changed = false;
    for (const h of this.houses) {
      const far = Math.hypot(x - h.x, z - h.z) - h.r > NEAR_OUT;
      for (const e of h.edges) {
        const is = N.has(e);
        if (far && !is) continue;
        const dx = x - e.ox, dz = z - e.oz, t = Math.max(0, Math.min(e.L, dx * e.X[0] + dz * e.X[1])), d = Math.hypot(dx - e.X[0] * t, dz - e.X[1] * t), front = dx * e.nx + dz * e.nz;
        const want = d < (is ? NEAR_OUT : NEAR_IN) && front > (is ? -7 : -4);
        if (want === is) continue;
        changed = true;
        if (want) N.add(e); else N.delete(e);
        if (once) { W.m.delete(e); this._wall(e, !want, 0); continue; }
        const f = W.start(e, is, want, { m: is ? this._mods(e) : null });
        this._wall(e, true, want ? -f.s : f.s);
      }
    }
    if (changed) this._fill();
  }
  _mods(e) {
    let m = this.cache.get(e);
    if (m) this.cache.delete(e); else m = genEdge(e);
    this.cache.set(e, m);
    return m;
  }
  _fill() {
    const N = this.near, P = [], B = [], G = [], T = [], put = (m, f) => { P.push(m.P); B.push(m.B); G.push(m.G); T.push(f); };
    this.swaps.sweep((e, f) => { if (f.to) this._wall(e, false, 0); });      // a wall that is gone leaves the shadow map too
    for (const e of N) put(this._mods(e), this.swaps.m.get(e)?.s || 0);
    for (const f of this.swaps.m.values()) if (f.m) put(f.m, -f.s);
    if (this.cache.size > 260) for (const k of this.cache.keys()) { if (this.cache.size <= 200) break; if (!N.has(k)) this.cache.delete(k); }
    this.P.set(P, T); this.B.set(B, T); this.G.set(G, T);
  }
}

// ---------------------------------------------------------------- entry

// distance from a facade to the nearest lane in front of it
function roadFinder(lanes) {
  const C = 24, grid = new Map(), key = (i, j) => i * 4099 + j;
  for (const l of lanes) for (let i = 1; i < l.pts.length; i++) {
    const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
    for (let k = 0; k < n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, g = key(Math.floor(x / C), Math.floor(z / C)); let a = grid.get(g); if (!a) grid.set(g, a = []); a.push(x, z); }
  }
  return (x, z, nx, nz) => {
    let best = 1e9;
    const gx = Math.floor(x / C), gz = Math.floor(z / C);
    for (let i = gx - 3; i <= gx + 3; i++) for (let j = gz - 3; j <= gz + 3; j++) {
      const a = grid.get(key(i, j));
      if (a) for (let k = 0; k < a.length; k += 2) { const dx = a[k] - x, dz = a[k + 1] - z, d = Math.hypot(dx, dz); if (d < best && dx * nx + dz * nz > 0.55 * d) best = d; }
    }
    return best;
  };
}

// up: Uptown (up.b = CityBuilder, up.root = holder group), list: claimed records
// what sticks out of the wall under a brand sign (brands.js): the sign box grows to stand in front of it
function proud(h, e, s) {
  const dx = s[1] - e.ox, dz = s[2] - e.oz;
  if (Math.abs(dx) > 400 || s[3] * e.nx + s[4] * e.nz < 0.95 || Math.abs(dx * e.nx + dz * e.nz) > 0.5) return;
  const x = dx * e.X[0] + dz * e.X[1], a = x - s[5] / 2, z = x + s[5] / 2;
  if (x < 0 || x > e.L) return;
  let d = 0;
  if (e.c1 >= e.c0 && h.mode !== 'glass' && (h.mall || e.shop) && z > e.c0 * e.w && a < (e.c1 + 1) * e.w) d = h.mall ? 0.45 : 0.28;
  if (h.pil && !e.shop && e.mode !== 1 && e.mode !== 2) d = Math.max(d, h.pilOut);
  if (h.sun && !e.shop && e.mode === 0) d = Math.max(d, 0.66);
  s.out = Math.max(s.out || 0, d);
}

export async function buildPublicHouses(up, list) {
  const b = up.b, sh = b.shared, road = roadFinder([...up.d.lanes, ...(b.data.lanes || [])]), chunks = new Map(), houses = [];
  const near = new Map(), walls = (x, z, me) => { for (const r of near.get(Math.floor(x / 40) * 10007 + Math.floor(z / 40)) || []) if (r !== me && r.top > me.top * 0.72 && inPoly(x, z, r.outer)) return true; return false; };      // a low neighbour does not make a tower blind
  for (const r of [...(b.data.buildings || []), ...(b.data.ctx_buildings || [])]) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of r.outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++) { const k = i * 10007 + j, a = near.get(k); if (a) a.push(r); else near.set(k, [r]); }
  }
  for (const rec of list) {
    if (!rec.roof_i) lidOf(rec);
    const h = describe(rec);
    buildEdges(h, road, (x, z) => b.physics.groundHeight(x, z), rec.town || HOMES.has(rec.type) ? (x, z) => walls(x, z, rec) : null);
    if (!rec.town) b.physics.addBuildingPoly(rec.outer, Number(rec.base), Math.max(Number(rec.top), h.wallTop + h.parapet));
    const ck = `${Math.floor(h.o.cx / 1700)},${Math.floor(h.o.cz / 1700)}`;
    let R = chunks.get(ck);
    if (!R) chunks.set(ck, R = new RoofBuf());
    let mr = null;
    if (h.pitched) {
      mr = maximalRects(h.rings[0]);
      if (!mr || !mr.rects.length || Math.max(...mr.rects.map((r) => Math.min(r[1] - r[0], r[3] - r[2]))) > 26) { mr = null; h.pitched = false; h.parapet = 0.6; }
    }
    if (mr) { h.parapet = 0; pitchedRoof(h, R, mr); } else if (h.mans && !rec.holes?.length) mansardRoof(h, R); else flatRoof(h, R);
    for (const e of h.edges) if (e.outer) for (const s of up.brands?.signs || []) proud(h, e, s);
    houses.push(h);
  }
  const L = b.texLoader || new THREE.TextureLoader();
  const uni = { ...MS, tAtlas: { value: makeAtlas() } }, wall = 'pubWall(pA, pR, pM, pN, pE);';
  const mats = {
    panel: patched('pub-panel', { PUB_PANEL: '' }, sh, uni, WALL_VP, WALL_VB, WALL_FP, wall),
    box: patched('pub-box', {}, sh, uni, WALL_VP, WALL_VB, WALL_FP, wall),
    glass: patched('pub-glass', {}, sh, {}, GLASS_VP, GLASS_VB, GLASS_FP, 'pubGlass(pA, pR, pM, pN, pE);', { envMapIntensity: 1.2 }),
    far: patched('pub-far', {}, sh, {}, FAR_VP, FAR_VB, FAR_FP, 'pubFar(pA, pR, pE);'),
    depth: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }),
  };
  mats.depth.defines = { PUB_PANEL: '' };
  mats.depth.customProgramCacheKey = () => 'pub-panel-depth';
  mats.depth.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WALL_VP}`).replace('#include <begin_vertex>', WALL_VB); };
  const holder = new THREE.Group();
  holder.name = 'PublicHouses';
  up.root.add(holder);
  const rm = roofMaterial(sh);
  for (const R of chunks.values()) {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', R.pos, 3], ['normal', R.nor, 3], ['color', R.col, 3], ['uv', R.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    const m = new THREE.Mesh(g, rm);
    m.name = 'PubRoofs'; m.receiveShadow = true;   // walls cast the outline already
    m.matrixAutoUpdate = false;
    holder.add(m);
  }
  const set = up.publicHouses = new PublicSet(holder, houses, mats);
  up.fields.push(set);
  b.stats.publicHouses = houses.length;
}
