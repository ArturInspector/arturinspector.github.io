import { CAR_CFG, clamp, lerp } from './config.js';

// What a tyre stands on -> how well it holds. s: shares of the ground from underfoot.js { pave, grass, soil } (the rest is asphalt), null: unknown,
// then anything above the level of the road counts as a lawn. off 0..1: what tyres and locks for bad roads are worth.
// mu: grip; kp, ap: slip at which it is best, along and across; C: shape of the curve (1.5: a tyre that slides on asphalt lets go; 1.2: on earth
// it digs in and goes on holding); rr: rolling resistance; loose 0..1: how soft the ground is; grass, soil, mud: for tracks, clods and sound
const soft = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function tyreOn(o, s, h, snow, wet, ice = 0, off = 0) {
  const w = soft(0.2, 0.85, wet), sn = soft(0.05, 0.8, snow), up = h > 0.05;
  const grass = s ? s.grass : up ? 0.8 : 0, soil = s ? s.soil : up ? 0.2 : 0, pave = s ? s.pave : 0, e = clamp(grass + soil, 0, 1), k = e ? soil / (grass + soil) : 0;
  const hard = lerp(1.03, 0.74, w) * (1 - pave * lerp(0.06, 0.14, w)), earth = lerp(lerp(0.60, 0.40, w), lerp(0.70, 0.43, w), k) * (1 + 0.2 * off);
  o.mu = lerp(lerp(hard, earth, e), lerp(up ? 0.27 : 0.34, 0.12, ice) * (1 + 0.25 * off * (1 - ice)), sn);
  o.loose = Math.max(e * (1 - 0.35 * sn), sn * 0.6 * (1 - ice));
  o.kp = lerp(lerp(0.1, 0.17, e), 0.2, sn); o.ap = lerp(lerp(0.135, 0.21, e), 0.2, sn);
  o.C = lerp(1.5, 1.24, o.loose); o.B = Math.tan(Math.PI / 2 / o.C);
  o.rr = CAR_CFG.crr + (e * lerp(lerp(0.050, 0.075, w), lerp(0.035, 0.110, w), k) + sn * (up ? 0.045 : 0.008)) * (1 - 0.35 * off);
  o.grass = grass * (1 - sn); o.soil = soil * (1 - sn); o.mud = e * w * (1 - sn);
  return o;
}

// the ground off the road is never level: a few centimetres of humps for the springs
export const humps = (x, z) => 0.011 * (Math.sin(x * 2.9 + 1.3 * Math.sin(z * 1.7)) * Math.sin(z * 3.3 + 0.7) + 0.7 * Math.sin(x * 5.7 + z * 4.1) + 0.8 * Math.sin(x * 1.1 - z * 1.3));
