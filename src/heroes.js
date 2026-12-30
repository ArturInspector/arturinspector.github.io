// The well-known buildings that come as models: White House, opera, Russian theatre, KRSU, TSUM, museum of fine arts and the old
// corners of Chuy. The models give the shape, the skin is laid here in metres: marble, travertine and granite slabs with bevels and
// their own gloss, blue glass panels. In the evening lamps at the foot wash the walls, worked out in the wall itself.
import * as THREE from 'three';
import { clad } from './cladding.js';
import { MIRROR_GLSL } from './mirror.js';
import { mallGlass } from './mallGlass.js';

const f = (v) => Number(v).toFixed(3), v3 = (c) => `vec3(${c.map(f).join(', ')})`;
/** cones of light from lamps in the ground, one every `per` metres; needs a (metres along the wall), h (metres up), n (world normal), out gl */
export const wash = ({ per = 6, power = 1, col = [1, 0.80, 0.56], reach = 0.2, top = 0 } = {}) => `{ float wy = max(h, 0.0), ws = abs(fract(a / ${f(per)}) - 0.5) * ${f(per)}, wr = 0.40 + wy * ${f(reach)}, up = 1.0 - smoothstep(0.35, 0.75, abs(n.y));
  gl += ${v3(col)} * ${f(power)} * up * (exp(-ws * ws / (wr * wr)) * 1.7 / (0.7 + wy * ${f(reach * 1.25)}) * smoothstep(-0.2, 0.35, wy) + 0.10);
  gl += ${v3(col)} * ${f(power)} * max(-n.y, 0.0) * 0.55 * exp(-wy * 0.05);${top ? ` gl += ${v3(col)} * ${f(power * 0.9)} * up * exp(-max(${f(top)} - wy, 0.0) / 2.2);` : ''} }`;
const cladWash = (y0, o) => `{ float a = P.x, h = vW.y - ${f(y0)}; vec3 n = cN; ${wash(o)} }`;

const MARBLE = { w: 1.2, h: 0.6, shift: 0.5, joint: 0.003, bevel: 0.009, dark: 0.42, tones: [0xc3c0b7, 0xcfccc4, 0xb3b0a8], rare: 0.05, grain: 0.10, gloss: [0.30, 0.52], tilt: 0.014, streak: 0.35, bounce: 0.10,
  code: 'if (s1 > 0.0) { float vn = vnoise(P * 2.1 + 3.0 * vnoise(P * 0.9 + k * 30.0) + k * 50.0); c *= 1.0 - 0.13 * s1 * (1.0 - smoothstep(0.0, 0.06, abs(vn - 0.5))); }' };
const GRANITE = { w: 1.2, h: 0.6, shift: 0.5, tones: [0x5c5a58, 0x74716e, 0x4a4847], grain: 1, gloss: [0.16, 0.30], tilt: 0.01, streak: 0.2, foot: 0.3 };
const TRAVERTINE = { w: 1.1, h: 0.55, shift: 0.5, joint: 0.003, bevel: 0.008, tones: [0xcbb794, 0xd9c8a8, 0xbfa984], rare: 0.04, grain: 0.14, gloss: [0.5, 0.7], streak: 0.45, bounce: 0.12,
  code: 'if (s1 > 0.0) { float tb = vnoise(vec2(L16.x * 0.9 + k * 9.0, L16.y * 26.0 + k * 40.0)), tp = vnoise(vec2(L8.x * 13.0, L8.y * 70.0 + k * 9.0)); c *= 1.0 + 0.26 * (tb - 0.5) * s1; c *= 1.0 - 0.45 * smoothstep(0.80, 0.90, tp) * s2; cRough += 0.15 * smoothstep(0.80, 0.90, tp) * s2; }' };
const PANEL = { w: 1.5, h: 0.75, shift: 0, joint: 0.006, bevel: 0.012, tones: [0xd8d8d4, 0xe2e2de, 0xcfcfcb], rare: 0.03, grain: 0.04, gloss: [0.28, 0.40], tilt: 0.02, streak: 0.25 };
// tinted mirror glass: what one sees is the street and the sky in it, every sheet a little out of line with its neighbours
const BLUEGLASS = { w: 1.25, h: 1.6, shift: 0, joint: 0.009, bevel: 0.012, dark: 0, tones: [0x0a2038, 0x0e2947, 0x081a2e], rare: 0.1, grain: 0, gloss: [0.05, 0.09], tilt: 0.02, streak: 0, bounce: 0, params: { envMapIntensity: 0.55 },
  head: `${MIRROR_GLSL}\nvec3 cMi = vec3(0.0);`, emit: '\ntotalEmissiveRadiance += cMi;',
  code: `if (wall > 0.5) { vec3 v = normalize(vW - cameraPosition), rn = normalize(wN + T * ((k - 0.5) * 0.030 * near + (vnoise(P * 0.55) - 0.5) * 0.020) + B * ((k2 - 0.5) * 0.030 * near + (vnoise(P * 0.6 + 9.0) - 0.5) * 0.018)); float F = 0.62 + 0.38 * pow(1.0 - abs(dot(v, wN)), 4.0);
  vec3 m = cityMirror(reflect(v, rn), vW); cMi = m * mix(vec3(0.34, 0.51, 0.74), vec3(0.85, 0.92, 1.0), pow(1.0 - abs(dot(v, wN)), 3.0)) * F * (0.94 + 0.12 * k * near) * mix(1.0, 0.9, uNight) * (1.0 - jt);
  float lit = step(0.80, h21(vec2(floor(id.x / 4.0), floor(id.y / 2.0)))) * uNight; cMi += vec3(0.62, 0.74, 0.90) * 0.16 * lit * (1.0 - jt) * (0.6 + 0.5 * fr.y); c = mix(c, vec3(0.075, 0.095, 0.12), jt); cRough = mix(cRough, 0.4, jt); }` };

const WARM = [1, 0.79, 0.54], GOLD = [1, 0.68, 0.38], IVORY = [1, 0.86, 0.68], COOL = [0.72, 0.84, 1];
const HERO = {
  white_house: { light: { per: 6.2, power: 0.62, col: IVORY, reach: 0.15, top: 30 }, skin: { stone_white: MARBLE, granite_grey: GRANITE }, rooms: ['glass_dark'] },
  opera_ballet: { light: { per: 4.6, power: 0.60, col: GOLD }, skin: { opera_granite: GRANITE } },
  russian_drama: { light: { per: 5, power: 0.50, col: IVORY }, skin: { drama_concrete: MARBLE, drama_white: PANEL, drama_stone: GRANITE } },
  krsu_main: { light: { per: 6, power: 0.55, col: WARM }, skin: { krsu_travertine: TRAVERTINE, krsu_granite: { ...GRANITE, tones: [0x6e5a55, 0x86706a, 0x574540] } } },
  fine_arts_museum: { light: { per: 7, power: 0.42, col: IVORY }, skin: { fam_concrete: { ...PANEL, w: 3, h: 1.5, tones: [0xb6b2a8, 0xc6c2b8, 0xaaa69c], grain: 0.4, gloss: [0.7, 0.85], streak: 0.6, tilt: 0.01 }, fam_marble: MARBLE } },
  tsum_aichurek: { light: { per: 5.4, power: 0.50, col: COOL }, skin: { panel_white: PANEL, glass_blue: BLUEGLASS, fascia_dark: { ...PANEL, tones: [0x202225, 0x26282b, 0x1b1d1f], w: 1.8, h: 0.9, gloss: [0.30, 0.38], params: { polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 6 } }, glass_dark: 'mall' } },
  abdr175_corner: { light: { per: 4.2, power: 0.45, col: GOLD } }, abdr175a_brick: { light: { per: 4.2, power: 0.6, col: GOLD } }, chuy98_corner: { light: { per: 4.2, power: 0.45, col: GOLD } },
  telecom_clock_tower: { light: { per: 4.8, power: 0.85, col: IVORY, reach: 0.07, top: 39 } }, telecom_complex: { light: { per: 6, power: 0.34, col: COOL } },
  ala_too_cinema: { light: { per: 5, power: 0.5, col: IVORY } }, artists_house_chuy: { light: { per: 5, power: 0.42, col: WARM } }, bishkek2_station: { light: { per: 5, power: 0.5, col: GOLD } },
};
HERO.fine_arts_museum_west = HERO.fine_arts_museum;

/** the letters on the roof are lit from inside */
export function heroSign(o, shared) {
  const m = o.material; if (!/sign_letters/.test(m?.name || '') || m.userData.lit) return; m.userData.lit = true; m.emissive.set(0xffffff); m.onBeforeCompile = (s) => { s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vec3(1.0, 0.95, 0.86) * 0.95 * uNight;'); }; m.customProgramCacheKey = () => 'hero-sign'; m.needsUpdate = true;
}

/** the evening light of a landmark for the plaster shader (src/shopGlass.js), or '' */
export const heroWash = (name) => (HERO[name]?.light ? wash(HERO[name].light) : '');
/** panes of this material get rooms behind them although the model has a picture of glass there */
export const heroRooms = (name, mat) => { const h = HERO[name]; if (!h?.rooms?.includes(mat.name)) return null; mat.map = null; return { trade: Boolean(h.trade) }; };

const made = new Map();
/** the new skin of one mesh of a landmark; false: it keeps what it has */
export function heroSkin(name, o, shared, y0) {
  const h = HERO[name], s = h?.skin?.[o.material?.name]; if (!s) return false;
  if (s === 'mall') { o.material = mallGlass(shared); return true; }
  const key = `hero-${name}-${o.material.name}`; let m = made.get(key);
  if (!m) { m = clad(shared, key, { y0, glow: h.light ? cladWash(y0, h.light) : '', ...s }, { vertexColors: false, side: o.material.side, ...s.params }); m.name = `${o.material.name}_laid`; made.set(key, m); }
  o.material = m; return true;
}
