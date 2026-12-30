import { ERK_GLSL } from './erkindik.js';
import { SQUARE_GLSL } from './square.js';
import * as THREE from 'three';
import { DITCH } from './greenery.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SIDEWALK_Y } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { ARYK, LAWN_GLSL, lawnUniforms, preciseNoise, WINTER, WINTER_GLSL, winterUniforms } from './lawn.js';
import { Field } from './field.js';

// Reference courtyard of the 12th microdistrict (?yard=0 = before): blade grass that follows the ground splat, a concrete
// aryk that waters one strip and runs dry further on, desire paths, leaf litter, tree shade past the shadow map.
// The lawn rules live in lawn.js, shared by the ground shader and the blades, so both always agree on what grows where.

const TILE = 8;
const PRECISE_NOISE = preciseNoise(NOISE_GLSL);

// tuft of n blades, 2 segments + tip each. position = (lateral, 0..1 height, 0), aB = (root x, root z, yaw, random)
function tuft(n, spread, rng) {
  const pos = [], bl = [], idx = [];
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(rng()) * spread, a = rng() * 6.283, b = [Math.cos(a) * r, Math.sin(a) * r, rng() * 6.283, rng()], o = pos.length / 3;
    for (const [x, y] of [[-1, 0], [1, 0], [-0.78, 0.5], [0.78, 0.5], [0, 1]]) { pos.push(x, y, 0); bl.push(...b); }
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(bl, 4));
  g.setIndex(idx);
  return g;
}

// wild flowers: a thin stalk (as a blade) with a flat head on it; aH: metres from the stalk, what it is (0 stalk, 1 petal, 2 heart)
function bloom(n, spread, rng) {
  const pos = [], bl = [], hd = [], idx = [];
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(rng()) * spread, a = rng() * 6.283, b = [Math.cos(a) * r, Math.sin(a) * r, rng() * 6.283, rng()], put = (x, y, u, v, k) => { pos.push(x, y, 0); bl.push(...b); hd.push(u, v, k); return pos.length / 3 - 1; };
    const s = put(-1, 0, 0, 0, 0); put(1, 0, 0, 0, 0); put(0, 0.99, 0, 0, 0); idx.push(s, s + 1, s + 2);
    const m = put(0, 1.0, 0, 0, 2); for (let k = 0; k <= 10; k++) { const q = k / 10 * 6.283, R = k % 2 ? 1 : 0.74; put(0, k % 2 ? 0.97 : 1.0, Math.cos(q) * R, Math.sin(q) * R, 1); if (k) idx.push(m, m + k, m + k + 1); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(bl, 4)); g.setAttribute('aH', new THREE.Float32BufferAttribute(hd, 3)); g.setIndex(idx);
  return g;
}

// Where grass can stand at all, one byte per STEP metres, worked out from the ground maps by the graphics card and read back
// once per district: squares of tufts over roads and paving are left out before they are drawn. Generous on purpose, the
// exact line is the shader's business. (Not a 2D canvas: the maps use alpha for data, and a canvas wipes colour where it is 0.)
const STEP = 2;
const _maps = new WeakMap();
function grassMap(q, renderer) {
  const old = _maps.get(q), of = `${q.splat?.version} ${q.aux?.version}`;
  if (!renderer || !q.splat?.image?.width || !q.aux?.image?.width) return old || null;
  if (old?.of === of) return old;
  const [x, z, w, h] = q.rect, W = Math.ceil(w / STEP), H = Math.ceil(h / STEP), rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uS: { value: q.splat }, uA: { value: q.aux }, uP: { value: new THREE.Vector2(0.25 / W, 0.25 / H) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uS, uA; uniform vec2 uP;
void main() {
  float on = 0.0;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    vec2 u = vUv + vec2(i, j) * uP; vec4 s = textureLod(uS, u, 0.0);
    if (s.g > 0.10 && s.r < 0.62 && s.b < 0.52 && textureLod(uA, u, 0.0).r > 0.045) on = 1.0;
  }
  gl_FragColor = vec4(on);
}` }));
  const was = renderer.getRenderTarget(), px = new Uint8Array(W * H * 4), on = new Uint8Array(W * H);
  renderer.setRenderTarget(rt); quad.render(renderer); renderer.readRenderTargetPixels(rt, 0, 0, W, H, px); renderer.setRenderTarget(was);
  rt.dispose(); quad.material.dispose(); quad.dispose();
  for (let i = 0; i < on.length; i++) on[i] = px[i * 4];
  const m = { of, x, z, W, H, sx: W / w, sz: H / h, on };
  _maps.set(q, m);
  return m;
}
function grows(m, x, z, r) {
  if (!m) return true;
  const i0 = Math.max(0, Math.floor((x - r - m.x) * m.sx)), i1 = Math.min(m.W - 1, Math.floor((x + r - m.x) * m.sx)), j1 = Math.min(m.H - 1, Math.floor((z + r - m.z) * m.sz));
  for (let j = Math.max(0, Math.floor((z - r - m.z) * m.sz)); j <= j1; j++) for (let i = i0; i <= i1; i++) if (m.on[j * m.W + i]) return true;
  return false;
}

// The grid of tufts moves with the camera in whole cells; every tuft is a pure function of its world cell, so nothing swims.
class GrassLayer {
  constructor(root, shared, zoneU, o) {
    Object.assign(this, o);
    let s = 7 + o.blades; const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const g = (o.flower ? bloom : tuft)(o.blades, o.cell * 0.75, rng), n = Math.ceil((o.R * 2) / o.cell), c = [];
    this.tiles = [];   // squares of TILE x TILE tufts, those out of view are left out: x, z of the middle, from, to
    for (let I = 0; I < n; I += TILE) for (let J = 0; J < n; J += TILE) {
      const from = c.length;
      for (let i = I; i < Math.min(n, I + TILE); i++) for (let j = J; j < Math.min(n, J + TILE); j++) { const x = i - n / 2, y = j - n / 2; if (x * x + y * y <= (n * n) / 4) c.push(x, y); }
      if (c.length > from) this.tiles.push([(I + TILE / 2 - n / 2) * o.cell, (J + TILE / 2 - n / 2) * o.cell, from, c.length]);
    }
    this.all = new Float32Array(c);
    this.at = new THREE.InstancedBufferAttribute(this.all.slice(), 2).setUsage(THREE.DynamicDrawUsage);
    this.seen = null;
    this.rad = o.cell * (TILE * 0.7072 + 1.4) + 1.2;   // of a tile, with the spread of a tuft and the bend and height of its blades
    g.setAttribute('aC', this.at);
    g.instanceCount = c.length / 2;
    this.u = { uBase: { value: new THREE.Vector2() }, uEye: { value: new THREE.Vector2() } };
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
    mat.customProgramCacheKey = () => `real-grass-${o.name}`;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, zoneU, { uTime: shared.uTime, uSnow: shared.uSnow, uAutumn: shared.uAutumn, uSunDir: shared.uSunDir });
      lawnUniforms(sh.uniforms); winterUniforms(sh.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
${PRECISE_NOISE}
${LAWN_GLSL}
${WINTER_GLSL}
${ERK_GLSL}
${SQUARE_GLSL}
attribute vec2 aC; attribute vec4 aB;${o.flower ? ' attribute vec3 aH;' : ''}
uniform vec2 uBase, uEye; uniform float uTime, uSnow, uAutumn, uLush, uGroundY;
uniform sampler2D uSplat, uAux, uDitch; uniform vec4 uRect, uDitchR;
varying vec3 vTint; varying float vH;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vec2 _cell = uBase + aC;
vec2 _w = (_cell + 0.5 + (h22(_cell) - 0.5) * 0.9) * ${o.cell.toFixed(3)} + aB.xy;
vec2 _uv = (_w - uRect.xy) / uRect.zw;
vec4 _sp = texture2D(uSplat, _uv), _ax = texture2D(uAux, _uv);
float _n2 = vnoise(_w * 2.3);
float _grow = smoothstep(0.38, 0.62, _sp.g + (fbm3(_w * 0.6) - 0.5) * 0.55) * (1.0 - smoothstep(0.40, 0.52, _sp.r + (_n2 - 0.5) * 0.18)) * (1.0 - smoothstep(0.3, 0.5, _sp.b)) * (1.0 - step(0.4, _sp.a));
_grow *= smoothstep(0.42, 0.6, _ax.r * 8.0) * smoothstep(0.08, 0.2, _ax.g * 6.0) * step(arykCut(_w), -0.03) * step(erkKind(_w), 0.5) * (inApron(_w) || slabbed(_w) ? 0.0 : 1.0);
vec2 _dv = (_w - uDitchR.xy) / uDitchR.zw; if (_dv.x > 0.0 && _dv.y > 0.0 && _dv.x < 1.0 && _dv.y < 1.0) _grow *= 1.0 - step(0.3, texture2D(uDitch, _dv).r);
_grow *= step(0.0, _uv.x) * step(_uv.x, 1.0) * step(0.0, _uv.y) * step(_uv.y, 1.0);
${o.flower ? '_grow *= smoothstep(0.42, 0.66, vnoise(_w * 0.17 + 3.7)) * (0.8 - 0.4 * uLush);   // they come in patches' : ''}
bool _on = h21(_cell + aB.zw) <= _grow;   // most blades of a street do not grow: they skip the rest
vec4 _s = _on ? lawnState(_w, _ax.g * 6.0) : vec4(0.0);
_s.x = max(_s.x, uLush * 0.55); _s.yz *= 1.0 - uLush * vec2(0.45, 0.75);   // lawns of the centre are watered and mown
float _r = aB.w, _d = distance(_w, uEye);
float _hgt = ${o.flower ? 'mix(0.09, 0.27, _r * vnoise(_w * 1.3)) * (1.0 - uLush * 0.55)' : o.weed ? 'mix(0.28, 0.75, _r * vnoise(_w * 1.9)) * step(0.35, _s.w)' : 'mix(0.045, 0.085, _r) * mix(1.0, 1.9, _s.x) * mix(1.0, 0.75, _s.z) * (0.7 + 0.8 * vnoise(_w * 1.7))'};
_hgt *= step(h21(_cell + aB.zw), _grow * (1.0 - _s.y * 1.05)) * ${o.weed ? '(1.0 - uSnow * 0.35) * (winterCut(_w) && uSnow > 0.5 ? 0.0 : 1.0)' : '(1.0 - step(0.5, uSnow))'}${o.flower ? ' * (1.0 - 0.8 * step(0.35, uAutumn))' : ''} * (winterCut(_w) ? step(0.55, texture2D(uYardMask, (_w - uYardOrg) / 112.0).r) : 1.0);   // lawn grass lies under the snow, tall weeds stick out
_hgt *= ${o.near ? `smoothstep(${(o.near * 0.75).toFixed(1)}, ${o.near.toFixed(1)}, _d) * ` : ''}(1.0 - smoothstep(${(o.R * 0.72).toFixed(1)}, ${o.R.toFixed(1)}, distance(_w, uBase * ${o.cell.toFixed(3)})));
vec3 _t = _on ? lawnTint(_w, _s) * (1.0 + 0.5 * uLush) : vec3(0.0);
float _straw = step(h21(_cell * 1.7 + aB.wz), ${o.weed ? '0.55' : '0.10 + 0.35 * _s.z'} + uAutumn * 0.4);
vTint = mix(_t * 1.25, vec3(0.30, 0.245, 0.125), _straw * 0.8) * (0.75 + 0.5 * _r);
vH = position.y;
${o.flower ? `float _kind = vnoise(_w * 0.11 + 9.1) + (h21(_cell + aB.wx) - 0.5) * 0.22;   // chicory, dandelion, camomile, poppy
vec3 _petal = _kind < 0.36 ? vec3(0.20, 0.22, 0.72) : _kind < 0.53 ? vec3(0.86, 0.62, 0.03) : _kind < 0.70 ? vec3(0.80, 0.80, 0.76) : vec3(0.72, 0.05, 0.02);
vec3 _heart = _kind < 0.36 ? vec3(0.42, 0.40, 0.75) : _kind < 0.53 ? vec3(0.70, 0.42, 0.02) : _kind < 0.70 ? vec3(0.80, 0.52, 0.03) : vec3(0.03, 0.02, 0.03);
if (aH.z > 0.5) vTint = (aH.z > 1.5 ? _heart : _petal * (0.8 + 0.3 * _r)) * 0.85;` : ''}
float _cs = cos(aB.z), _sn = sin(aB.z);
vec2 _side = vec2(_cs, _sn), _fwd = vec2(-_sn, _cs);
objectNormal = normalize(vec3(_fwd.x * 0.35, 1.0, _fwd.y * 0.35));`)
        .replace('#include <begin_vertex>', `float _bend = (0.35 + 0.6 * _r) * position.y * position.y;
float _gust = (vnoise(_w * 0.22 + uTime * vec2(0.55, 0.3)) - 0.35) * position.y * position.y * ${o.weed ? '0.28' : '0.5'};
vec3 transformed = vec3(_w.x, uGroundY, _w.y);
float _wd = ${o.width.toFixed(4)} * (0.7 + 0.6 * _r) * step(0.001, _hgt);
transformed.xz += _side * position.x * _wd + _fwd * _bend * _hgt + vec2(0.8, 0.5) * _gust * _hgt;
transformed.y += position.y * _hgt * (1.0 - 0.3 * _bend) - 0.005;${o.flower ? '\ntransformed.xz += aH.xy * mix(0.024, 0.046, _r) * step(0.001, _hgt);' : ''}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vH; uniform vec3 uSunDir; uniform float uSnow;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vTint * mix(0.42, 1.25, vH), vec3(0.34, 0.27, 0.16), uSnow * 0.8);')
        // lit as part of the lawn, not as a wall: no back-face flip
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('#include <emissivemap_fragment>', `float _thru = pow(max(dot(normalize(vViewPosition), -normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)), 0.0), 3.0);
totalEmissiveRadiance = vTint * vH * _thru * 0.5;`);
    };
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = `RealGrass_${o.name}`;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    root.add(this.mesh);
  }

  update(x, z, fx, fz, planes, map) {
    const k = this.R * 0.8;   // the disc sits ahead of the camera: tufts behind it are never drawn
    this.u.uBase.value.set(Math.floor((x + fx * k) / this.cell), Math.floor((z + fz * k) / this.cell));
    this.u.uEye.value.set(x, z);
    const bx = this.u.uBase.value.x * this.cell, bz = this.u.uBase.value.y * this.cell, T = this.tiles, r = this.rad;
    let key = '';
    const pick = [];
    for (let i = 0; i < T.length; i++) {
      const tx = bx + T[i][0], tz = bz + T[i][1];
      let ok = true;
      for (const p of planes) if (p.normal.x * tx + p.normal.y * SIDEWALK_Y + p.normal.z * tz + p.constant < -r) { ok = false; break; }
      if (ok && grows(map, tx, tz, this.cell * (TILE / 2 + 1))) { pick.push(T[i]); key += String.fromCharCode(i); }
    }
    if (key === this.seen) return;
    this.seen = key;
    let n = 0;
    for (const t of pick) { this.at.array.set(this.all.subarray(t[2], t[3]), n); n += t[3] - t[2]; }
    this.at.clearUpdateRanges(); this.at.addUpdateRange(0, n);
    this.at.needsUpdate = true;
    this.mesh.geometry.instanceCount = n / 2;
  }
}

// Precast tray: walls, silt bottom, water that thins out towards the dry end, slab over the crossing.
function buildAryk(root, builder) {
  const { a, b, hw, slab } = ARYK, len = Math.hypot(b[0] - a[0], b[1] - a[1]), z = 0, top = SIDEWALK_Y, bot = SIDEWALK_Y - 0.5, bw = hw * 0.68;
  const runs = [[0, slab[0] - slab[1]], [slab[0] + slab[1], len]], pos = [], nor = [], uv = [], idx = [];
  const quad = (p, n) => { const o = pos.length / 3; for (const q of p) { pos.push(...q); nor.push(...n); uv.push(q[0], q[1] + q[2]); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const lip = 0.09, h = 0.035;
  const [x0, x1] = [0, len], ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  const world = (u, v) => [a[0] + ux * u - uz * v, a[1] + uz * u + ux * v];
  const frame = new THREE.Group();
  frame.position.set(a[0], 0, a[1]); frame.rotation.y = -Math.atan2(uz, ux); root.add(frame);
  for (const s of [-1, 1]) {
    const zi = z + s * hw, zb = z + s * bw, zo = z + s * (hw + lip);
    quad([[x0, top + h, zi], [x1, top + h, zi], [x1, bot, zb], [x0, bot, zb]], [0, 0.35, -s * 0.94]);
    quad([[x0, top + h, zo], [x1, top + h, zo], [x1, top + h, zi], [x0, top + h, zi]], [0, 1, 0]);
    quad([[x0, top + h, zo], [x1, top + h, zo], [x1, top - 0.05, zo], [x0, top - 0.05, zo]], [0, 0, s]);
  }
  quad([[x0, bot, z - bw], [x1, bot, z - bw], [x1, bot, z + bw], [x0, bot, z + bw]], [0, 1, 0]);
  for (const [x, n] of [[x0, 1], [x1, -1]]) quad([[x, top + h, z - hw], [x, top + h, z + hw], [x, bot, z + bw], [x, bot, z - bw]], [n, 0, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const tray = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, side: THREE.DoubleSide });
  tray.customProgramCacheKey = () => 'real-aryk';
  tray.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PRECISE_NOISE}\nvarying vec3 vW;`)
      .replace('#include <color_fragment>', `float _dep = (${top.toFixed(3)} - vW.y) / 0.5, _t = (vW.x - ${x0.toFixed(1)}) / ${(x1 - x0).toFixed(1)};
vec3 _c = vec3(0.30, 0.285, 0.255) * (0.72 + 0.5 * fbm3(vW.xz * 5.0 + vW.y * 7.0));
float _j = smoothstep(0.03, 0.012, abs(fract(vW.x / 1.5) - 0.5) * 1.5);          // 1.5 m trays
_c *= 1.0 - _j * 0.6;
_c = mix(_c, vec3(0.085, 0.095, 0.05), smoothstep(0.35, 0.8, _dep + (vnoise(vW.xz * 6.0) - 0.5) * 0.4) * smoothstep(0.2, 0.55, _t));
_c = mix(_c, vec3(0.17, 0.135, 0.09) * (0.7 + 0.6 * vnoise(vW.xz * 11.0)), smoothstep(0.9, 1.0, _dep));
vec2 _lv = voronoiFast(vW.xz * 13.0);
_c = mix(_c, mix(vec3(0.24, 0.14, 0.05), vec3(0.30, 0.25, 0.09), fract(_lv.y * 9.0)), smoothstep(0.42, 0.3, _lv.x) * step(0.55, _lv.y) * step(0.95, _dep));
diffuseColor.rgb = _c * mix(1.0, 0.55, clamp(_dep, 0.0, 1.0));`);
  };
  const m = new THREE.Mesh(g, tray);
  m.name = 'RealAryk'; m.receiveShadow = true;
  frame.add(m);
  const wg = new THREE.PlaneGeometry(x1 - x0, bw * 2 + 0.1).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, bot + 0.09, z);
  const water = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false });
  water.customProgramCacheKey = () => 'real-aryk-water';
  water.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = builder.shared.uTime; sh.uniforms.uSnow = builder.shared.uSnow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PRECISE_NOISE}\nvarying vec3 vW; uniform float uTime, uSnow;`)
      .replace('#include <color_fragment>', `float _t = (vW.x - ${x0.toFixed(1)}) / ${(x1 - x0).toFixed(1)};
vec2 _f = vec2(vW.x + uTime * 0.55, vW.z);
diffuseColor = vec4(vec3(0.075, 0.066, 0.042), 0.82 * smoothstep(0.30, 0.42, _t + (vnoise(vW.xz * 3.0) - 0.5) * 0.1) * (1.0 - uSnow));`)
      .replace('#include <normal_fragment_maps>', `vec2 _g = vec2(vnoise(_f * vec2(4.0, 9.0)) - vnoise(_f * vec2(4.0, 9.0) + vec2(0.35, 0.0)), vnoise(_f * vec2(5.0, 11.0)) - vnoise(_f * vec2(5.0, 11.0) + vec2(0.0, 0.35)));
normal = normalize((viewMatrix * vec4(_g.x * 0.12, 1.0, _g.y * 0.12, 0.0)).xyz);`);
  };
  const w = new THREE.Mesh(wg, water);
  w.name = 'RealArykWater'; w.receiveShadow = true;
  frame.add(w);
  const sl = new THREE.Mesh(new THREE.BoxGeometry(slab[1] * 2, 0.1, hw * 2 + 0.5), builder.mats.concrete || builder.mats.curb);
  sl.position.set(slab[0], top + 0.03, z); sl.castShadow = sl.receiveShadow = true; sl.name = 'RealArykSlab';
  frame.add(sl);
  // the player really steps down into it
  const ph = builder.physics;
  for (const [p, q] of runs) {
    const ring = [world(p, -hw), world(q, -hw), world(q, hw), world(p, hw)], [mx, mz] = world((p + q) / 2, 0);
    for (const br of ph.blockRings) if (mx > br.minX && mx < br.maxX && mz > br.minZ && mz < br.maxZ) br.holes.push(ring);
    const X = ring.map((r) => r[0]), Z = ring.map((r) => r[1]);
    ph.arykRings.push({ outer: ring, minX: Math.min(...X), maxX: Math.max(...X), minZ: Math.min(...Z), maxZ: Math.max(...Z) });
  }
}

// Soft crown shadows where the shadow map ends (60 m): one multiply quad per tree.
export function treeShade(up, name, M, shared, h, wide) {
  const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.customProgramCacheKey = () => `real-shade-${h}-${wide}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSunDir = shared.uSunDir; sh.uniforms.uNight = shared.uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunDir; varying vec2 vQ; varying vec2 vWp; varying float vDs;')
      .replace('#include <project_vertex>', `vec3 _o = instanceMatrix[3].xyz; float _sy = length(instanceMatrix[1].xyz), _sx = length(instanceMatrix[0].xyz);
vec2 _dir = -normalize(uSunDir.xz); float _k = min(length(uSunDir.xz) / max(uSunDir.y, 0.15), 3.0);
float _rad = ${wide.toFixed(2)} * _sx, _len = _rad + ${(h * 0.3).toFixed(2)} * _sy * _k;
vec2 _pp = _o.xz + _dir * ${(h * 0.6).toFixed(2)} * _sy * _k + _dir * position.z * _len + vec2(-_dir.y, _dir.x) * position.x * _rad;
vQ = position.xz; vWp = _pp; vDs = distance(_o.xz, cameraPosition.xz);
vec4 mvPosition = viewMatrix * vec4(_pp.x, ${(SIDEWALK_Y + 0.09).toFixed(3)}, _pp.y, 1.0);
gl_Position = projectionMatrix * terrainLift(mvPosition);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PRECISE_NOISE}\nvarying vec2 vQ; varying vec2 vWp; varying float vDs; uniform float uNight;`)
      .replace('#include <color_fragment>', `float _e = 1.0 - smoothstep(0.55, 1.0, length(vQ) + (vnoise(vWp * 0.8) - 0.5) * 0.35);
diffuseColor.a = _e * (0.38 + 0.22 * vnoise(vWp * 1.6)) * smoothstep(48.0, 62.0, vDs) * (1.0 - smoothstep(190.0, 260.0, vDs)) * (1.0 - uNight);`);
  };
  const f = new Field(up.leafy, name, M, [{ parts: [], maxDist: 46 }, { parts: [{ geometry: g, material: mat }], maxDist: 260 }], { step: 8 });
  return f;
}

// Clear-day light of the yard: open shade is about a fifth of the sun, so leaf shadows read. Blends in within 420 m of the
// playground; a value changed by LookSystem (evening, rain) becomes the new base.
class YardLight {
  constructor(scene, shared) {
    this.scene = scene; this.night = shared.uNight; this.smog = shared.uSmog; this.snow = shared.uSnow; this.slots = null;
  }
  _slots() {
    const s = [{ o: this.scene, k: 'environmentIntensity', mul: 0.9 }];
    this.scene.traverse((o) => { if (o.isDirectionalLight && o.intensity > 1) s.push({ o, k: 'intensity', mul: 1.08 }); else if (o.isHemisphereLight) s.push({ o, k: 'intensity', mul: 0.8 }); });
    return s;
  }
  update(x, z) {
    this.slots ??= this._slots();
    const f = (1 - THREE.MathUtils.smoothstep(Math.hypot(x - 2607, z - 7044), 220, 420)) * (1 - this.night.value) * (1 - Math.min(1, this.smog.value)) * (this.snow.value > 0.5 ? 0 : 1);
    for (const s of this.slots) {
      if (s.o[s.k] !== s.set) s.base = s.o[s.k];
      s.set = s.o[s.k] = s.base * (1 + (s.mul - 1) * f);
    }
  }
}

export function installRealYard(up, zones) {
  const root = new THREE.Group();
  root.name = 'RealYard';
  up.root.add(root);
  const zu = { uDitch: DITCH.map, uDitchR: DITCH.rect, uSplat: { value: null }, uAux: { value: null }, uRect: { value: new THREE.Vector4() }, uLush: { value: 0 }, uGroundY: { value: SIDEWALK_Y } };
  const shared = up.b.shared, mk = (o) => new GrassLayer(root, shared, zu, o);
  const layers = [
    mk({ name: 'near', cell: 0.13, R: 8, blades: 9, width: 0.0046 }),
    mk({ name: 'mid', cell: 0.36, R: 24, near: 9, blades: 8, width: 0.0125 }),
    mk({ name: 'weed', cell: 0.55, R: 20, blades: 9, width: 0.0055, weed: true }),
    mk({ name: 'flower', cell: 0.5, R: 17, blades: 2, width: 0.0035, flower: true }),
  ];
  buildAryk(root, up.b);
  const light = new YardLight(up.b.scene, up.b.shared);
  let inZone = false, map = null;
  const dir = new THREE.Vector3(), list = Object.values(zones);
  // per frame, not per LOD step: the disc follows the view direction. Before the scene is sorted, so that the tufts picked here
  // are the ones drawn in this frame
  const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), sc = up.b.scene, before = sc.onBeforeRender;
  sc.onBeforeRender = function (r, s, cam, ...rest) {
    before.call(this, r, s, cam, ...rest);
    if (!cam.isPerspectiveCamera || !inZone) return;
    cam.getWorldDirection(dir);
    const l = Math.hypot(dir.x, dir.z) || 1, p = cam.position;
    fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const sides = [fr.planes[0], fr.planes[1]];   // left and right: enough, and the relief does not matter for them
    for (const y of layers) if ((y.mesh.visible = Boolean(y.weed) || shared.uSnow.value < 0.5)) y.update(p.x, p.z, dir.x / l, dir.z / l, sides, map);
    light.update(p.x, p.z);
  };
  const pick = (x, z) => {
    const q = list.find(({ rect: [a, b, w, h] }) => x >= a && z >= b && x < a + w && z < b + h);
    inZone = Boolean(q); map = q ? grassMap(q, up.b.renderer) : null;
    for (const y of layers) y.mesh.visible = inZone;
    if (!q) { light.update(x, z); return; }
    zu.uSplat.value = q.splat; zu.uAux.value = q.aux; zu.uRect.value.set(...q.rect); zu.uLush.value = q === zones.strip || q.lush ? 1 : 0; zu.uGroundY.value = q.y ?? SIDEWALK_Y;
  };
  pick(up.b.data?.start?.x ?? 0, up.b.data?.start?.z ?? 0);
  up.fields.push({ update: pick });
}
