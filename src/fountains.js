// Water of the fountains: a foaming column that rises fast and hangs at the top, hundreds of drops flying their own arcs with
// the length of their speed, rings where they land. In the evening lamps under the water light it from below.
//   jets [x, y, z, height, width], sheets [ax, az, bx, bz, y0, y1] over an edge, drops [x, y, z, height, spread, n]
import * as THREE from 'three';
import { makeRng } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { lifted } from './terrain.js';

const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1';
const phase = (x, z) => Math.abs(Math.sin(x * 12.9 + z * 78.2)), HUES = [0x3a68f0, 0xd85ac0];
const hue = (x, z) => HUES[(phase(x, z) * 7) % 1 >= 0.5 ? 1 : 0];

// what the lit water gives to the ground around it (lampLight.js)
export const jetLamps = (jets, y = 0, min = 2.2) => jets.filter((j) => j[3] > min).map(([x, y0, z, h]) => ({ x, y: y + y0 + Math.min(2.2, h * 0.28), z, color: hue(x, z), intensity: 0.8 + h * 0.42, reach: 8 + h * 1.5, dark: true, summer: true }));

export function spray(shared, jets, sheets, drops) {
  const pos = [], q = [], p = [], w = [], idx = [], N = 8, rng = makeRng(8);
  const quad = (at, P, W) => { const k = pos.length / 3; for (const [s, t] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { pos.push(...at); q.push(s, t); p.push(...P); w.push(...W); } idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); };
  for (const [x, y, z, h, wd] of jets) {
    const ph = phase(x, z), k = pos.length / 3;
    quad([x, y, z], [h, ph, wd, 3], [0, 0, 0]);
    for (let i = 0; i <= N; i++) for (const s of [-1, 1]) { pos.push(x, y, z); q.push(s, i / N); p.push(h, ph, wd, 0); w.push(0, 0, 0); }
    for (let i = 0; i < N; i++) { const a = k + 4 + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    for (let i = 0, n = Math.round((9 + h * 8) * (LITE ? 0.4 : 1)); i < n; i++) quad([x, y, z], [h, ph, wd, 2], [rng.next(), rng.range(0, 6.283), rng.next()]);
  }
  for (const [ax, az, bx, bz, y0, y1] of sheets) {
    const k = pos.length / 3, L = Math.hypot(bx - ax, bz - az);
    for (const [x, y, z, s, t] of [[ax, y0, az, 0, 0], [bx, y0, bz, L, 0], [ax, y1, az, 0, 1], [bx, y1, bz, L, 1]]) { pos.push(x, y, z); q.push(s, t); p.push(0, 0, 0, 1); w.push(0, 0, 0); }
    idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2)); g.setAttribute('aP', new THREE.Float32BufferAttribute(p, 4)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 3)); g.setIndex(idx);
  const U = { uTime: shared.uTime, uNight: shared.uNight, uSnow: shared.uSnow };
  const light = 'vec3 lit(vec3 c, float id, float up) { vec3 n = mix(vec3(0.13, 0.30, 1.0), vec3(0.86, 0.20, 0.70), id); return mix(c, (n + 0.16) * mix(1.75, 0.55, up), uNight); }';
  const m = new THREE.Mesh(g, lifted(new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec2 aQ; attribute vec4 aP; attribute vec3 aW; varying vec2 vQ; varying vec4 vP; varying float vA; uniform float uTime;
void main() { vQ = aQ; vP = aP; vA = 1.0; vec3 p = position, eye = cameraPosition - position; float far = length(eye);
  if (aP.w < 0.5) { float t = aQ.y; vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), eye)); p += r * aQ.x * aP.z * (0.13 + 0.62 * pow(t, 1.6)); p.y += aP.x * t * (0.95 + 0.05 * sin(uTime * 3.0 + aP.y * 20.0)); p.x += 0.045 * aP.x * t * t; }
  else if (aP.w > 1.5 && aP.w < 2.5) {
    float H = aP.x * mix(0.62, 1.06, aW.z), v = sqrt(19.6 * H), T = v / 4.9, a = fract(uTime / T * 0.92 + aW.x), s = a * T, R = aP.z * (0.25 + 0.95 * fract(aW.z * 7.7));
    vec3 vel = vec3(cos(aW.y) * R / T + 0.05 * aP.x * a, v - 9.8 * s, sin(aW.y) * R / T); p += vec3(cos(aW.y) * R * a + 0.045 * aP.x * a * a, v * s - 4.9 * s * s, sin(aW.y) * R * a);
    vec3 ax = normalize(vel), sd = normalize(cross(ax, cameraPosition - p)); float L = 0.035 + 0.016 * length(vel), W = 0.012 + 0.030 * a * fract(aW.z * 13.1) + 0.0007 * far;
    p += ax * (aQ.y - 0.5) * 2.0 * L + sd * aQ.x * W; vA = smoothstep(0.0, 0.10, a) * smoothstep(1.0, 0.93, a) * mix(0.85, 0.45, smoothstep(20.0, 110.0, far)); vP.z = clamp((v * s - 4.9 * s * s) / aP.x, 0.0, 1.0); }
  else if (aP.w > 2.5) { p.xz += aQ.x * vec2(1.0, 0.0) * aP.z * 1.25 + (aQ.y - 0.5) * 2.0 * vec2(0.0, 1.0) * aP.z * 1.25; p.y += 0.035; vA = smoothstep(90.0, 40.0, far); }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${NOISE_GLSL}
varying vec2 vQ; varying vec4 vP; varying float vA; uniform float uTime; uniform float uNight; uniform float uSnow; ${light}
void main() { float a, up = 0.5; vec3 c = vec3(0.86, 0.90, 0.93);
  if (vP.w > 2.5) { vec2 k = vec2(vQ.x, vQ.y * 2.0 - 1.0); float r = length(k); if (r > 1.0) discard; float f = vnoise(k * 7.0 + uTime * 1.3) * vnoise(k * 17.0 - uTime * 1.9), w = 0.5 + 0.5 * sin(r * 26.0 - uTime * 9.0 + 3.0 * f); a = (smoothstep(0.12, 0.45, f) * smoothstep(1.0, 0.15, r) * 0.8 + 0.16 * w * smoothstep(1.0, 0.5, r) * smoothstep(0.1, 0.4, r)) * vA; up = 0.25; }
  else if (vP.w > 1.5) { float s = abs(vQ.x), t = abs(vQ.y * 2.0 - 1.0); a = (1.0 - s * s) * (1.0 - t * t) * vA; c = vec3(0.95, 0.98, 1.0); up = vP.z; }
  else if (vP.w > 0.5) { float s = vnoise(vec2(vQ.x * 13.0, vQ.y * 1.2 + uTime * 2.4)) * 0.55 + vnoise(vec2(vQ.x * 41.0, vQ.y * 2.6 + uTime * 4.4)) * 0.5; a = 0.16 + smoothstep(0.35, 0.95, s) * 0.5; c *= 0.82 + 0.2 * s; }
  else { float s = vQ.x, t = vQ.y, ph = vP.y, tt = (1.0 - sqrt(max(0.0, 1.0 - t))) * sqrt(vP.x) * 1.35, H = vP.x;
    float n = vnoise(vec2(s * 3.0 + ph * 9.0, tt * 3.2 - uTime * 3.2 + ph * 20.0)), n2 = vnoise(vec2(s * 10.0 - ph * 4.0, tt * 7.5 - uTime * 7.0)), n3 = vnoise(vec2(s * 23.0 + ph * 7.0, tt * 16.0 - uTime * 14.0));
    float edge = 1.0 - smoothstep(0.35 + 0.4 * n, 0.70 + 0.3 * n, abs(s));
    a = edge * mix(0.95, smoothstep(0.30, 0.78, n * 0.55 + n2 * 0.45 + n3 * 0.22), smoothstep(0.04, 0.5, t)) * (1.0 - smoothstep(0.62 + 0.36 * n, 1.0, t)); a = clamp(a, 0.0, 0.94); c *= 0.70 + 0.34 * n2 + 0.22 * n3; up = t; }
  a *= 1.0 - smoothstep(0.1, 0.4, uSnow); if (a < 0.012) discard; gl_FragColor = vec4(lit(c, step(0.5, fract(vP.y * 7.0)), up), a); }` })));
  m.name = 'AlaTooJets'; m.renderOrder = 3; m.frustumCulled = false;
  // fine drops that fall around the jets
  const o = [], v = [], h = [];
  for (const [x, y, z, H, spread, n] of drops) for (let i = 0; i < (LITE ? n / 2 : n); i++) { const a = rng.range(0, 6.283), r = Math.sqrt(rng.next()) * spread; o.push(x, y, z); v.push(rng.next(), Math.cos(a) * r, Math.sin(a) * r); h.push(H * rng.range(0.65, 1.0)); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(o, 3)); dg.setAttribute('aV', new THREE.Float32BufferAttribute(v, 3)); dg.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
  const pts = new THREE.Points(dg, lifted(new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aV; attribute float aH; uniform float uTime; varying float vA; varying float vT;
void main() { float t = fract(uTime * 0.62 + aV.x); vec3 p = position; p.y += aH * 4.0 * t * (1.0 - t) - t * t * 0.6; p.xz += aV.yz * t; vT = 4.0 * t * (1.0 - t); vA = 0.5 * smoothstep(0.0, 0.25, t); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(26.0 / max(1.0, -mv.z), 1.0, 4.0); vA *= clamp(60.0 / max(1.0, -mv.z), 0.15, 1.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying float vT; uniform float uNight; uniform float uSnow; ${light}
void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(lit(vec3(0.88, 0.93, 0.97), 0.0, vT), vA * smoothstep(0.5, 0.15, r) * (1.0 - smoothstep(0.1, 0.4, uSnow))); }` })));
  pts.frustumCulled = false; pts.renderOrder = 4; pts.name = 'AlaTooDrops';
  return [m, pts];
}
