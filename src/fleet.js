import { lighter, shade } from './lod.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCarpaintMaterial, NOISE_GLSL } from './shaders.js';
import { CAR_GLSL, chrome } from './carShade.js';
import { drawPlate, plateParts } from './plates.js';

// Real street cars made by scripts/blender/build_fleet.py. No textures: colour, roughness and metal live in the vertices,
// so every model shares the same materials and is drawn in instances. Per car: dirt, window tint, plate, lit lamps.
const URL = '/web-assets/fleet/';
const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1';
const NEAR = 11 * 11, MID = 32 * 32;
export const PLATES = 64;

const HEAD_V = `
#ifdef FLEET_LIT
attribute vec4 aCar;
attribute vec4 aLit;
#endif
varying vec4 vCar;
varying vec4 vLit;
varying vec2 vRM;
varying vec3 vLc;
varying vec3 vNl;
varying vec3 vNw;
varying vec3 vWp;
varying float vAO;
float flH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
const BODY_V = `
#ifdef FLEET_LIT
vCar = aCar; vLit = aLit;
#else
vec2 _cp = floor(instanceMatrix[3].xz * 4.0);
vCar = vec4(flH(_cp), flH(_cp + 17.0), floor(flH(_cp + 41.0) * ${PLATES}.0), 0.0); vLit = vec4(0.0);
#endif
vRM = vec2(uv.x, 1.0 - uv.y); vLc = position; vNl = objectNormal;
vNw = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal); vWp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
#ifdef USE_COLOR_ALPHA
vAO = color.r;
#else
vAO = 1.0;
#endif
`;
const HEAD_F = 'varying vec4 vCar;\nvarying vec4 vLit;\nvarying vec2 vRM;\nvarying vec3 vLc;\nvarying vec3 vNl;\nvarying vec3 vNw;\nvarying vec3 vWp;\nvarying float vAO;\n#define COAT_AO vAO\n';

export const cabinLight = { value: 0 };      // the view from the driver's seat: the dashboard is not a black hole (cockpit.js)
// A door that has been torn off: aCar.w of the player's car says which (1 left, 2 right) and where its seat is, and the body, the
// pane and the lining are cut out there. The pillars, the sill and the roof stay.
const DOOR = (x) => `
#ifdef FLEET_LIT
if (vCar.w > 131000.0) {
  float _dw = floor(vCar.w + 0.5), _db = floor(_dw / 131072.0); _dw -= _db * 131072.0; float _dz = floor(_dw / 256.0), _dy = (_dw - _dz * 256.0) * 0.01; _dz = _dz / 32.0 - 8.0;
  if (abs(vLc.x) > ${x} && (vLc.x > 0.0 ? mod(_db, 2.0) > 0.5 : _db > 1.5) && vLc.z > _dz - 0.22 && vLc.z < _dz + 0.8 - 0.55 * max(0.0, vLc.y - _dy + 0.25) && vLc.y > 0.3 && vLc.y < _dy + 0.13) discard;
}
#endif
`;
const doorCode = (bits, [, y, z]) => (bits ? bits * 131072 + Math.round((z + 8) * 32) * 256 + Math.min(255, Math.round(y * 100)) : 0);

function patch(mat, name, lit, edit) {
  const before = mat.onBeforeCompile;
  if (lit) mat.defines = { ...mat.defines, FLEET_LIT: '' };
  mat.customProgramCacheKey = () => `fleet-${name}-${lit ? 1 : 0}`;
  mat.onBeforeCompile = (sh, r) => {
    before?.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${HEAD_V}`).replace('#include <begin_vertex>', `#include <begin_vertex>${BODY_V}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD_F}`);
    edit(sh);
    const cut = { paint: '0.52', paint2: '0.52', trim: '0.66', glass: '0.42' }[name.split('-')[0]];
    if (lit && cut) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${DOOR(cut)}`);
  };
  return mat;
}

function plateTexture() {
  const N = LITE ? 1024 : 2048, W = N / 4, H = N / 16;   // phones: a quarter of the memory
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
  for (let i = 0; i < PLATES; i++) drawPlate(g, (i % 4) * W, Math.floor(i / 4) * H, W, H, i + 5);   // + 5: the player's Camry (7) is of Bishkek
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// Route signs of the marshrutkas: number, street and the places on the way. One row per route: behind the windscreen, by the door
export const ROUTES = [
  { n: '164', by: 'по КИЕВСКОЙ', edge: '#f4c81c', at: ['УЛАН', 'КОК-ЖАР', 'ТАШРАБАТ', 'БИШКЕК ГАЗ', 'ТЕХНОПАРК', 'ГОР ГАИ', 'ЮГ-2', 'МОССОВ', 'BISHKEK PARK', 'ПЛОЩАДЬ', 'ОШ'] },
  { n: '200', by: 'по АХУНБАЕВА', edge: '#f08a1c', at: ['БЕШ-КУНГОЙ', 'АК-ОРГО', 'ОНКОЛОГИЯ', 'УЛАН', 'БГУ', 'МЕД.АКАД', 'ПОЛИТЕХ', 'ASIA MALL', 'ГОСРЕГ', 'ШЛАГБ', 'ОШ'] },
  { n: '138', by: 'по ЧУЙ', edge: '#2f9e44', at: ['АВТОРЫНОК', 'КОК-ЖАР', 'УЛАН', 'МАДИНА', 'ВОСТОК-5', 'ЦУМ', 'ПЛОЩАДЬ'] },
  { n: '290', by: '', edge: '#f4c81c', at: ['КИРКОМСТРОМ', 'ЗАРЯ', 'Д-МОТОРС', 'ШЛАГБ', 'ОШ'] },
];
function signTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const g = cv.getContext('2d'), F = '"DejaVu Sans Condensed", "Arial Narrow", Arial', RED = '#c4161c', BLUE = '#17318f';
  g.textBaseline = 'middle'; g.textAlign = 'center';
  // text stretched to fill its box, as the sign makers do
  const fit = (t, x, y, w, h, color) => {
    g.save(); g.font = `bold 100px ${F}`; g.fillStyle = color; g.translate(x + w / 2, y + h / 2); g.scale(Math.min(w / g.measureText(t).width, (h / 74) * 1.15), h / 74); g.fillText(t, 0, 4); g.restore();
  };
  ROUTES.forEach((r, i) => {
    const y = i * 256;
    // the front one: a blue field with the number, the places in two columns
    g.fillStyle = r.edge; g.fillRect(0, y, 640, 256); g.fillStyle = '#f7f7f2'; g.fillRect(9, y + 9, 622, 238);
    g.fillStyle = BLUE; g.fillRect(9, y + 9, 250, 238); fit(r.n, 24, y + 34, 220, r.by ? 130 : 180, '#fff');
    if (r.by) { g.fillStyle = '#ffe02e'; g.fillRect(9, y + 190, 250, 57); fit(r.by, 18, y + 203, 232, 32, RED); }
    const two = r.at.length > 7, rows = two ? Math.ceil(r.at.length / 2) : r.at.length, h = 232 / rows, w = two ? 178 : 356;
    r.at.forEach((t, k) => fit(t, 268 + (two && k >= rows ? w + 4 : 0), y + 13 + (k % rows) * h + h * 0.13, w - 4, h * 0.72, k % 2 ? BLUE : RED));
    // the one by the door
    g.fillStyle = r.edge; g.fillRect(660, y, 213, 256); g.fillStyle = '#f7f7f2'; g.fillRect(666, y + 6, 201, 244);
    g.fillStyle = BLUE; g.fillRect(666, y + 6, 201, 104); fit(r.n, 690, y + 20, 153, 76, '#fff');
    const few = r.at.slice(-6), s = 134 / few.length;
    few.forEach((t, k) => fit(t, 676, y + 114 + k * s + s * 0.14, 181, s * 0.72, k % 2 ? BLUE : RED));
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const paintEdit = (sh) => {
  // solid white and black carry little metal flake; the rest is metallic
  sh.vertexShader = sh.vertexShader.replace('vPaint = vec4(instanceColor, 0.72);', 'vPaint = vec4(instanceColor, mix(0.72, 0.12, smoothstep(0.45, 0.65, min(instanceColor.r, min(instanceColor.g, instanceColor.b)))));');
  sh.fragmentShader = sh.fragmentShader.replaceAll('* uDust', '* uDust * (0.35 + 1.9 * vCar.x * vCar.x)')
    .replace('diffuseColor.rgb = _pcol;', 'diffuseColor.rgb = _pcol * smoothstep(-0.12, 0.42, vAO);');
};

// the police livery: a blue band along the doors that rises to the tail, letters on the doors, the bonnet and the boot
function liveryTexture() {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const g = cv.getContext('2d'), B = '#1440b4', F = '"DejaVu Sans Condensed", "Arial Narrow", Arial';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [y0, back] of [[0, 0], [512, 1]]) {      // 0: the left side, the nose on the left. 1: the right side, the nose on the right
    g.save(); g.beginPath(); g.rect(0, y0, 2048, 512); g.clip(); g.translate(back ? 2048 : 0, y0); if (back) g.scale(-1, 1);
    const band = (a, b, c, d) => { g.beginPath(); g.moveTo(0, a); g.lineTo(1300, a); g.bezierCurveTo(1560, a, 1700, b, 2048, b); g.lineTo(2048, d); g.bezierCurveTo(1700, d, 1560, c, 1300, c); g.lineTo(0, c); g.fill(); };
    g.fillStyle = B; band(196, 120, 322, 300); g.fillStyle = '#e8b21c'; band(332, 312, 344, 326); g.restore();
    g.fillStyle = '#fff'; g.font = `bold 112px ${F}`; g.fillText('МИЛИЦИЯ', back ? 2048 - 1010 : 1010, y0 + 262, 640); g.font = `bold 74px ${F}`; g.fillText('102', back ? 2048 - 1690 : 1690, y0 + 216);
  }
  return Object.assign(new THREE.CanvasTexture(cv), { colorSpace: THREE.SRGBColorSpace, anisotropy: 16 });
}
function wordTexture() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#1440b4'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 190px "DejaVu Sans Condensed", "Arial Narrow", Arial'; g.fillText('МИЛИЦИЯ', 512, 138, 980);
  return Object.assign(new THREE.CanvasTexture(cv), { colorSpace: THREE.SRGBColorSpace, anisotropy: 16 });
}
let _police = null, _shared = null;
export function policePaint() {
  if (_police) return _police;
  const m = createCarpaintMaterial(null, null, true, _shared), side = { value: liveryTexture() }, word = { value: wordTexture() }; m.vertexColors = true; m.side = THREE.FrontSide;
  return (_police = patch(m, 'police', true, (sh) => {
    paintEdit(sh); sh.uniforms.uSide = side; sh.uniforms.uWord = word;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSide;\nuniform sampler2D uWord;').replace('float _fl =', `{
  float _s = step(0.0, vLc.x), _v = (vLc.y - 0.36) / 0.72, _u = (2.44 - vLc.z) / 4.885;
  vec2 _uv = _s > 0.5 ? vec2(_u, 0.5 + _v * 0.5) : vec2(1.0 - _u, _v * 0.5);
  vec4 _l = texture2D(uSide, _uv) * step(0.02, _v) * step(_v, 0.98);
  float _a = _l.a * smoothstep(0.35, 0.6, abs(vNl.x));
  _pbase = mix(_pbase, _l.rgb / max(_l.a, 0.01), _a);
  vec2 _h = vec2(vLc.x / 1.0 + 0.5, (1.93 - vLc.z) / 0.27);
  vec2 _b = vec2(0.5 - vLc.x / 0.62, (vLc.y - 0.925) / 0.13);
  vec4 _w = vNl.y > 0.6 && vLc.z > 1.0 ? texture2D(uWord, _h) * step(0.0, min(min(_h.x, 1.0 - _h.x), min(_h.y, 1.0 - _h.y))) : vNl.z < -0.5 && vLc.z < -2.0 ? texture2D(uWord, _b) * step(0.0, min(min(_b.x, 1.0 - _b.x), min(_b.y, 1.0 - _b.y))) : vec4(0.0);
  _pbase = mix(_pbase, _w.rgb / max(_w.a, 0.01), _w.a);
}
float _fl =`);
  }));
}

// a car in two colours: the green of its vertices says where the second one lies, the edge between them stays sharp at any distance
let _two = null;
const _fixed = new Map();
function twoMade(shared, at, lit) {
  const m = createCarpaintMaterial(null, null, true, shared); m.userData.second = at; m.vertexColors = true; m.side = THREE.FrontSide;
  return patch(m, 'paint2', lit, (sh) => {
    paintEdit(sh); sh.uniforms.uSecond = at;
    sh.vertexShader = sh.vertexShader.replace('varying float vAO;', 'varying float vAO;\nvarying float vTwo;').replace('vAO = color.r;', 'vAO = color.r; vTwo = color.g;');
    sh.fragmentShader = sh.fragmentShader.replace('varying float vAO;', 'varying float vAO;\nvarying float vTwo;\nuniform vec3 uSecond;').replace('float _fl =', '{ float _w = max(fwidth(vTwo), 0.02); _pbase = mix(_pbase, uSecond, smoothstep(0.5 - _w, 0.5 + _w, vTwo)); }\nfloat _fl =');
  });
}
function twoPaint(shared, second) {
  _two ||= twoMade(shared, { value: new THREE.Vector3() }, true);
  _two.userData.second.value.set(...second);
  return _two;
}
// the same for a whole kind in the traffic (the city bus): the second colour is one for all of them
function twoFixed(shared, second, lit) {
  const k = `${second.join()}|${lit}`; if (!_fixed.has(k)) _fixed.set(k, twoMade(shared, { value: new THREE.Vector3(...second) }, lit));
  return _fixed.get(k);
}

const _mats = new Map();
let _plateTex = null, _signTex = null;
function materials(shared, lit) {
  if (_mats.has(lit)) return _mats.get(lit);
  _shared = shared;
  const snow = shared?.uSnow || { value: 0 }, night = shared?.uNight || { value: 0 };
  const paint = createCarpaintMaterial(null, null, true, shared);
  paint.vertexColors = true; paint.side = THREE.FrontSide;
  patch(paint, 'paint', lit, paintEdit);
  const trim = patch(new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 1.15 }), 'trim', lit, (sh) => {
    sh.uniforms.uSnow = snow; sh.uniforms.uNight = night; sh.uniforms.uCabin = cabinLight;
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef FLEET_LIT
if (uCabin > 0.0) totalEmissiveRadiance += (min(diffuseColor.rgb, vec3(0.07)) * 0.5 + 0.012) * uCabin * (0.7 + 0.5 * vNl.y - 0.25 * vNl.z);
#endif
`).replace('#include <common>', '#include <common>\nuniform float uCabin;');
    // passengers carry the number of their seat in the alpha (0.05, 0.10 ...): every car leaves some seats empty
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#ifdef USE_COLOR_ALPHA
float _seat = floor(color.a * 20.0 + 0.5);
if (_seat < 19.0 && flH(vec2(_seat * 3.7, vCar.z + 1.3)) > 0.35 + 0.6 * vCar.x) transformed = vec3(0.0, 1.0, 0.0);
#endif
#include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;\nuniform float uNight;\n${CAR_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float _mud = smoothstep(0.75, 0.05, vLc.y) * (0.12 + 0.6 * vCar.x * vCar.x);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.165, 0.135), _mud);
#ifdef FLEET_LIT
// rubber (the only thing with this roughness) of a wheel turning about its own middle: grooves and blocks of the tread, rings on the side
if (abs(vRM.x - 0.86) < 0.004 && diffuseColor.r < 0.03 && vCar.w < 0.5) {
  float _td = 1.0 - smoothstep(3.0, 9.0, distance(cameraPosition, vWp)), _tr = length(vLc.yz), _ta = atan(vLc.y, vLc.z);
  if (_td > 0.01) { float _sd = smoothstep(0.55, 0.8, abs(vNl.x)), _gx = abs(fract(vLc.x * 26.0 + 0.5) - 0.5), _row = floor(vLc.x * 26.0 + 0.5), _gb = abs(fract(_ta * 11.5 + _row * 0.37 + vLc.x * 5.0) - 0.5);
    float _tread = max(smoothstep(0.37, 0.43, _gx), smoothstep(0.42, 0.46, _gb) * 0.8), _ring = 0.5 + 0.5 * sin(_tr * 900.0), _let = smoothstep(0.35, 0.65, vnoise(vec2(_ta * 13.0, _tr * 60.0))) * step(fract(_ta * 0.95), 0.34);
    diffuseColor.rgb *= mix(1.0, mix(1.0 - 0.75 * _tread, 0.86 + 0.16 * _ring + 0.35 * _let, _sd), _td); } }
#endif
float _ts = uSnow * smoothstep(0.75, 0.95, vNw.y) * smoothstep(0.5, 0.75, vLc.y) * step(vLc.y, 0.95) * 0.7;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), _ts);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vRM.x, 0.95, max(_mud, _ts));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y * (1.0 - max(_mud, _ts));');
    chrome(sh, 'vWp', 'vNw', '1.0');
  });
  const glass = patch(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.05, metalness: 0, envMapIntensity: 1.5 }), 'glass', lit, (sh) => {
    sh.uniforms.uSnow = snow; sh.uniforms.uNight = night; sh.uniforms.uCabin = cabinLight;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;\nuniform float uCabin;\nuniform float uNight;\n${CAR_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
float _k = vRM.x;
if (_k < 0.12) {
  float _ws = smoothstep(0.3, 0.6, vNl.z) * step(0.2, vNl.y);                      // the windscreen is never tinted, the sides often are
  diffuseColor.a = mix(mix(0.50, 0.95, smoothstep(0.25, 0.8, vCar.y)), 0.30, _ws);
  float _dst = 0.10 * vCar.x * smoothstep(1.35, 0.95, vLc.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.22, 0.18), _dst);
} else {
  // lamps: the inside of the lens is moulded in small prisms, a coloured one is deeper at the rim than over the bulb
  float _ld = 1.0 - smoothstep(4.0, 11.0, distance(cameraPosition, vWp)); vec2 _lq = vLc.xy * 78.0 + vLc.z * vec2(31.0, 0.0), _lf = abs(fract(_lq) - 0.5);
  if (_k > 0.37) { float _pr = 1.0 - 2.0 * max(_lf.x, _lf.y); diffuseColor.rgb *= mix(1.0, 0.62 + 0.95 * _pr * _pr + 0.08 * h21(floor(_lq)), _ld); }
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float _turn = vLc.x > 0.0 ? vLit.z : vLit.w, _back = step(1.5, vLit.y), _tail = vLit.y - 2.0 * _back;      // tail of 2 and more: the reversing lamps too (car.js)
if (_k > 0.62) { totalEmissiveRadiance += vec3(1.0, 0.34, 0.02) * _turn * 1.8; diffuseColor.a = mix(diffuseColor.a, 1.0, _turn); }
else if (_k > 0.37) { totalEmissiveRadiance += vec3(1.0, 0.006, 0.004) * _tail * 1.3; diffuseColor.a = mix(diffuseColor.a, 1.0, _tail); }
else if (_k > 0.12) {
  if (vLc.z > 0.0) { totalEmissiveRadiance += vec3(1.0, 0.95, 0.86) * vLit.x * (0.08 + 2.0 * vRM.y * vRM.y); diffuseColor.a = mix(diffuseColor.a, 0.9, vLit.x * smoothstep(0.0, 0.6, vRM.y)); }
  else { float _rv = _back * (1.0 - _turn); totalEmissiveRadiance += vec3(1.0, 0.34, 0.02) * _turn * 1.5 + vec3(1.0, 0.97, 0.92) * _rv * 1.5; diffuseColor.a = mix(diffuseColor.a, 0.9, max(_turn, _rv)); }
}`)
      // the street in the pane: a reflection stays bright however clear the glass is
      .replace('#include <opaque_fragment>', `vec3 _rf = reflectedLight.directSpecular + reflectedLight.indirectSpecular; float _gn = carNear(vWp);
{ vec3 _gv = normalize(vWp - cameraPosition), _gw = normalize(vNw); float _gc = clamp(abs(dot(_gv, _gw)), 0.0, 1.0), _F = (_k < 0.12 ? 0.075 : 0.05) + 0.925 * pow(1.0 - _gc, 5.0), _a0 = diffuseColor.a;
  vec3 _gm = carMirror(vWp, _gw, 1.0) * (_k < 0.12 ? 1.0 : 0.85), _own = totalDiffuse + totalEmissiveRadiance + reflectedLight.directSpecular;
  float _a1 = mix(_a0, 1.0, _F), _sp = clamp(max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.b), 0.0, 1.0);
  vec3 _nearC = (_own * _a0 * (1.0 - _F) + _gm * _F + reflectedLight.directSpecular * (1.0 - _a0)) / max(max(_a1, _sp), 0.02);
  outgoingLight = mix(outgoingLight, _nearC, _gn);
  diffuseColor.a = mix(max(_a0, clamp(max(_rf.r, max(_rf.g, _rf.b)), 0.0, 1.0)), max(_a1, _sp), _gn); }
#ifdef FLEET_LIT
if (uCabin > 0.0 && _k < 0.12 && distance(cameraPosition, vWp) < 2.4) diffuseColor.a *= 0.3;      // from the driver's seat a pane is clear
#endif
#include <opaque_fragment>`);
  });
  _plateTex ||= plateTexture();
  const plate = patch(new THREE.MeshStandardMaterial({ map: _plateTex, roughness: 0.45 }), 'plate', lit, (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef FLEET_LIT
float _pi = aCar.z;
#else
float _pi = floor(flH(floor(instanceMatrix[3].xz * 4.0) + 41.0) * ${PLATES}.0);
#endif
vMapUv = vec2((mod(_pi, 4.0) + uv.x) * 0.25, 1.0 - (floor(_pi * 0.25) + 1.0 - uv.y) / 16.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.14), 0.45 * vCar.x * vCar.x);');
  });
  const sign = patch(new THREE.MeshStandardMaterial({ map: _signTex ||= signTexture(), roughness: 0.6 }), 'sign', lit, (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef FLEET_LIT
float _ri = mod(aCar.z, ${ROUTES.length}.0);
#else
float _ri = 0.0;
#endif
vMapUv = vec2(uv.x, 1.0 - (_ri + 1.0 - uv.y) / 4.0);`);
  });
  const m = { paint, trim, glass, plate, sign };
  _mats.set(lit, m);
  return m;
}

function floats(g) {
  for (const n of Object.keys(g.attributes)) {
    const a = g.attributes[n], out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(n, new THREE.BufferAttribute(out, a.itemSize));
  }
  return g;
}

function tinted(g, rgb, rough) {
  const n = g.attributes.position.count, c = new Float32Array(n * 4), u = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { c.set([...rgb, 1], i * 4); u.set([rough, 1], i * 2); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  return g;
}

// somebody behind the wheel: head, hair, shoulders and arms are all one sees through the glass
function driver([x, y, z]) {
  const S = (r, sx, sy, sz, px, py, pz, rgb, rough = 0.85) => tinted(new THREE.SphereGeometry(r, 12, 9).scale(sx, sy, sz).translate(x + px, y + py, z + pz), rgb, rough);
  const arm = (s) => tinted(new THREE.CapsuleGeometry(0.045, 0.36, 3, 7).rotateX(1.15).rotateY(-s * 0.18).translate(x + s * 0.17, y - 0.33, z + 0.24), [0.03, 0.035, 0.05], 0.9);
  return mergeGeometries([S(0.1, 0.8, 1.12, 0.95, 0, 0, 0, [0.33, 0.215, 0.155], 0.6), S(0.108, 0.86, 1.02, 1.0, 0, 0.042, -0.012, [0.012, 0.01, 0.009]), S(0.045, 1, 1.5, 1, 0, -0.12, -0.02, [0.3, 0.195, 0.14]),
    S(0.2, 1.08, 1.35, 0.6, 0, -0.42, -0.04, [0.03, 0.035, 0.05]), arm(1), arm(-1)]);
}

const plates = ([fz, fy, rz, ry], ...body) => plateParts(body, [[1, fy, fz], [-1, ry, -rz]]);

// the route: low behind the windscreen on the passenger's side, and on the body by the sliding door
function signs() {
  const q = (w, h, u0, u1) => { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u0 + (u1 - u0) * u.getX(i)); return g; };
  return mergeGeometries([q(0.62, 0.25, 0, 0.625).rotateX(-0.818).rotateY(-0.1).translate(-0.42, 1.53, 1.742), q(0.30, 0.36, 660 / 1024, 873 / 1024).rotateY(-Math.PI / 2).translate(-0.962, 1.17, 0.47)]);
}

export async function loadFleet(loader, shared) {
  const db = await (await fetch(`${URL}fleet.json`)).json();
  return new Map(await Promise.all(Object.entries(db).filter(([, i]) => i.load !== false && (!LITE || i.phone !== false)).map(async ([name, info]) => {      // a phone keeps fewer kinds in memory
    const g = await loader.loadAsync(`${URL}${name}.glb`), G = {};
    g.scene.traverse((o) => { if (o.isMesh) G[o.name] = floats(o.geometry); });
    const plate = plates(info.plate, G.L0_paint, G.L0_trim), sign = info.sign && signs(), man = info.seat && driver(info.seat), L1 = materials(shared, true), S1 = materials(shared, false);
    const lit = info.second ? { ...L1, paint: twoFixed(shared, info.second, true) } : L1, still = info.second ? { ...S1, paint: twoFixed(shared, info.second, false) } : S1;
    const wheels = (L) => info.hubs.map(([x, y, z, rr]) => { const w = G[`${L}_wheel`].clone().scale(rr / info.r, rr / info.r, rr / info.r); if (x < 0) w.rotateY(Math.PI); return w.translate(x, y, z); });
    // moving: wheels apart. standing: wheels are part of the trim
    const move = ['L0', 'L1', 'L2'].map((L, i) => [
      ['paint', G[`${L}_paint`]], ['trim', man && i < 2 ? mergeGeometries([G[`${L}_trim`], man]) : G[`${L}_trim`]], ['glass', G[`${L}_glass`]], ...(i < 2 ? [['plate', plate]] : []), ...(sign ? [['sign', sign]] : []),
    ].map(([k, geometry]) => ({ geometry, material: lit[k], paint: k === 'paint', cast: k === 'paint' || k === 'trim' })).concat({ geometry: G[`${L}_wheel`], material: lit.trim, wheel: true, cast: false }));
    const park = ['L0', 'L1', 'L2'].map((L, i) => [
      { geometry: G[`${L}_paint`], material: still.paint }, { geometry: mergeGeometries([G[`${L}_trim`], ...wheels(L)]), material: still.trim }, { geometry: G[`${L}_glass`], material: still.glass }, ...(i < 2 ? [{ geometry: plate, material: still.plate }] : []),
    ]);
    // near ones throw the shadow of the simplest model
    const dark = shade(park[2], still.trim), near = (P) => P.map((p) => ({ ...p, cast: false }));
    return [name, {
      name, info, move, glows: glows(G.L1_glass),
      levels: [{ parts: near(park[0]), shade: dark, maxDist: 9, castShadow: true }, { parts: near(park[1]), shade: dark, maxDist: 26, castShadow: true }, { parts: near(park[2]), shade: dark, maxDist: 38, castShadow: true }, { parts: park[2], maxDist: 60 }],
    }];
  })));
}

// centres of the lit lenses, for the soft halo in front of them: kind 1 brake, 0 turn
function glows(g) {
  const u = g.attributes.uv, p = g.attributes.position, S = {};
  for (let i = 0; i < u.count; i++) {
    const k = u.getX(i), z = p.getZ(i), kind = k > 0.62 ? 0 : k > 0.37 ? 1 : -1;
    if (kind < 0 || p.getY(i) < 0.55) continue;
    const s = S[`${kind}${z > 0}${p.getX(i) > 0}`] ||= { kind, side: p.getX(i) > 0 ? 1 : -1, n: 0, x: 0, y: 0, z: 0, f: z > 0 ? 1 : -1 };
    s.n++; s.x += p.getX(i); s.y += p.getY(i); s.z += z;
  }
  const out = Object.values(S);
  for (const s of out.filter((q) => q.kind === 1)) if (!out.some((q) => q.kind === 0 && q.f < 0 && q.side === s.side)) out.push({ ...s, kind: 0 });
  return out.map((s) => ({ kind: s.kind, side: s.side, m: new THREE.Matrix4().makeRotationY(s.f > 0 ? 0 : Math.PI).setPosition(s.x / s.n, s.y / s.n, s.z / s.n + s.f * 0.06) }));
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _w = new THREE.Matrix4();

// moving cars: three levels, each part of a model is one draw call
export class FleetDraw {
  constructor(group, cars) {
    this.models = new Map();
    for (const c of cars) if (c.fleet) { const M = this.models.get(c.fleet) || { cars: [], lv: null }; M.cars.push(c); this.models.set(c.fleet, M); }
    for (const [f, M] of this.models) {
      M.lv = f.move.map((parts, li) => ({ n: 0, ims: parts.map((p) => {
        const cap = M.cars.length * (p.wheel ? 4 : 1), g = p.geometry.clone(), im = new THREE.InstancedMesh(g, p.material, cap);
        for (const n of ['aCar', 'aLit']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (p.paint) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        im.frustumCulled = false; im.castShadow = p.cast && li < 2; im.receiveShadow = true; im.count = 0; im.visible = false;
        im.name = `Fleet_${f.name}_L${li}`; im.userData.part = p;
        group.add(im);
        return im;
      }) }));
    }
  }

  step(fp, night, now) {
    for (const [f, M] of this.models) {
      for (const L of M.lv) L.n = 0;
      for (const c of M.cars) {
        if (c.lane < 0 || c.far || !c.node.visible) continue;
        const o = c.node.position, d = (o.x - fp.x) ** 2 + (o.z - fp.z) ** 2, L = M.lv[d < NEAR ? 0 : d < MID ? 1 : 2], i = L.n++;
        const hz = c.hazard > now, on = (now * 1.5 + c.vmax) % 1 < 0.5, side = c.style > 0.12 ? c.side : 0;
        c.lit[0] = night ? 0.9 : 0; c.lit[1] = c.braking ? 1 : night ? 0.28 : 0; c.lit[2] = on && (hz || side > 0) ? 1 : 0; c.lit[3] = on && (hz || side < 0) ? 1 : 0;
        c.node.updateMatrix();
        c.vis.updateMatrix();
        _m.multiplyMatrices(c.node.matrix, c.vis.matrix);
        for (const im of L.ims) {
          const a = im.geometry.attributes, p = im.userData.part;
          if (!p.wheel) {
            im.setMatrixAt(i, _m); a.aCar.array.set(c.look, i * 4); a.aLit.array.set(c.lit, i * 4);
            if (p.paint) c.paint.toArray(im.instanceColor.array, i * 3);
          } else for (let k = 0; k < 4; k++) {
            const [x, y, z, rr] = f.info.hubs[k], s = x < 0 ? -1 : 1;
            _e.set(c.wheelSpin * s, (z > 0 ? c.steer : 0) + (s < 0 ? Math.PI : 0), 0);
            _w.compose(_p.set(x, y + c.gy[k] - c.ground, z), _q.setFromEuler(_e), _s.setScalar(rr / f.info.r));
            im.setMatrixAt(i * 4 + k, _w.premultiply(c.node.matrix)); a.aCar.array.set(c.look, (i * 4 + k) * 4);
          }
        }
      }
      for (const L of M.lv) for (const im of L.ims) {
        im.count = L.n * (im.userData.part.wheel ? 4 : 1); im.visible = L.n > 0;
        if (!L.n) continue;
        im.instanceMatrix.needsUpdate = im.geometry.attributes.aCar.needsUpdate = im.geometry.attributes.aLit.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }
  }
}

// the one the player drives: the same materials on the nearly undecimated mesh, wheels as separate nodes
// The last few stay in memory: a car taken from the street has to be there at once.
const _hero = new Map();
export function heroGeo(loader, name, info) {
  let got = _hero.get(name); _hero.delete(name);
  if (!got) { got = readHero(loader, name, info); got.catch(() => _hero.delete(name)); }
  _hero.set(name, got); while (_hero.size > (LITE ? 2 : 4)) _hero.delete(_hero.keys().next().value);
  return got.then((G) => Object.fromEntries(Object.entries(G).map(([k, g]) => { const c = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) c.setAttribute(n, a); c.setIndex(g.index); c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox; return [k, c]; })));      // each car has its own dirt and lamps on the shared shape
}
export const heroSoon = async (loader, name) => { if (!_hero.has(name)) await heroGeo(loader, name, (await fleetDb())[name]); };
let _db = null; const fleetDb = () => (_db ??= fetch(`${URL}fleet.json`).then((r) => r.json()));
async function readHero(loader, name, info) {
  const g = await loader.loadAsync(`${URL}${name}${info.hero === false ? '' : '_h'}.glb`), G = {};
  g.scene.traverse((o) => { if (o.isMesh) G[o.name] = floats(o.geometry); });
  if (info.hero === false) return { H_paint: G.L0_paint, H_trim: G.L0_trim, H_glass: G.L0_glass, H_wheel: G.L0_wheel };   // a light model: its finest level is all there is
  // what cannot be seen on them from a few metres: 2-5 mm
  G.H_trim = lighter(G.H_trim, 0.35, 0.0005, 0.1, true); G.H_glass = lighter(G.H_glass, 0.35, 0.0005, 0.1, true); G.H_wheel = lighter(G.H_wheel, 0.35, 0.001, 0.1, true);
  return G;
}
// the same mesh as parts, with somebody at the wheel (films)
export async function heroParts(loader, name) {
  const info = (await (await fetch(`${URL}fleet.json`)).json())[name], G = await heroGeo(loader, name, info), m = _mats.get(true);
  return [['paint', G.H_paint], ['trim', mergeGeometries([G.H_trim, driver(info.seat)])], ['glass', G.H_glass], ['plate', plates(info.plate, G.H_paint, G.H_trim)]].map(([key, geometry]) => ({ key, geometry, material: m[key] })).concat({ wheel: true, geometry: G.H_wheel, material: m.trim });
}

// A motorcycle: the body, what turns with the handlebar (about `stem`), two wheels. Made of the same paint, metal and glass as the cars.
export async function heroBike(loader, shared, id, paint, look, low = false) {
  const [db, gl] = await Promise.all([fetch(`${URL}bikes.json`).then((r) => r.json()), loader.loadAsync(`${URL}mo_${id}${low ? '_l' : ''}.glb`)]), info = db[id], mats = materials(shared, true), lits = [], painted = [], coats = [], P = { B: new THREE.Group(), S: new THREE.Group(), F: new THREE.Group(), R: new THREE.Group() }, geos = {};
  gl.scene.traverse((o) => {
    const m = /^[HL]_([BSFR])_(paint|trim|glass)$/.exec(o.name); if (!o.isMesh || !m) return;
    const g = floats(o.geometry), l = new THREE.InstancedBufferAttribute(new Float32Array(4), 4); if (m[1] === 'S') g.translate(...info.stem);    // mud goes by the height above the road
    const im = new THREE.InstancedMesh(g, mats[m[2]], 1); im.setMatrixAt(0, _w.identity());
    const coat = new THREE.InstancedBufferAttribute(new Float32Array(look), 4); coats.push(coat); g.setAttribute('aCar', coat); g.setAttribute('aLit', l); lits.push(l);
    if (m[2] === 'paint') { im.setColorAt(0, paint); painted.push(im); }
    im.frustumCulled = false; im.castShadow = m[2] !== 'glass'; im.receiveShadow = true; im.name = `Moto_${o.name}`; geos[o.name.slice(2)] = g;
    if (m[1] === 'S') im.position.set(-info.stem[0], -info.stem[1], -info.stem[2]);
    P[m[1]].add(im);
  });
  P.S.position.set(...info.stem); P.F.position.set(0, info.front[0] - info.stem[1], info.front[1] - info.stem[2]); P.R.position.set(0, info.rear[0], info.rear[1]); P.S.add(P.F);
  return { body: P.B, bars: P.S, wheels: [P.F, P.R], info, geos, recolor: (c) => { for (const im of painted) { im.setColorAt(0, c); im.instanceColor.needsUpdate = true; } }, dirty: (k) => { for (const a of coats) { a.array[0] = k; a.needsUpdate = true; } }, light: lamps(lits) };
}
// the light version for the street: paint, metal and glass in one piece each, the bars turned to the lock
export async function motoParts(loader, shared, id, merge) {
  const [db, gl] = await Promise.all([fetch(`${URL}bikes.json`).then((r) => r.json()), loader.loadAsync(`${URL}mo_${id}_l.glb`)]), info = db[id], got = { paint: [], trim: [], glass: [] }, m = new THREE.Matrix4(), t = new THREE.Matrix4();
  const k = info.rake * Math.PI / 180, turn = new THREE.Matrix4().makeTranslation(...info.stem).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, Math.cos(k), -Math.sin(k)), 0.5)).multiply(t.makeTranslation(-info.stem[0], -info.stem[1], -info.stem[2]));
  gl.scene.traverse((o) => {
    const p = /^[HL]_([BSFR])_(paint|trim|glass)$/.exec(o.name); if (!o.isMesh || !p) return;
    const g = floats(o.geometry); if (p[1] === 'S') g.translate(...info.stem); else if (p[1] === 'F') g.translate(0, info.front[0], info.front[1]); else if (p[1] === 'R') g.translate(0, info.rear[0], info.rear[1]);
    if (p[1] === 'S' || p[1] === 'F') g.applyMatrix4(m.copy(turn)); got[p[2]].push(g.index ? g.toNonIndexed() : g);
  });
  return { info, mats: materials(shared, true), parts: Object.fromEntries(Object.entries(got).filter((e) => e[1].length).map(([n, l]) => [n, l.length > 1 ? merge(l) : l[0]])) };
}
const lamps = (lits) => (head, tail, left, right) => { for (const l of lits) { const a = l.array; if (a[0] === head && a[1] === tail && a[2] === left && a[3] === right) continue; a[0] = head; a[1] = tail; a[2] = left; a[3] = right; l.needsUpdate = true; } };

// where its headlamps are: the middle of the clear lenses at the front
function lampAt(g) {
  const u = g.attributes.uv, p = g.attributes.position; let n = 0, x = 0, y = 0, z = 0;
  for (let i = 0; i < u.count; i++) { const k = u.getX(i); if (k < 0.12 || k > 0.37 || p.getZ(i) < 0.6 || p.getY(i) < 0.4) continue; n++; x += Math.abs(p.getX(i)); y += p.getY(i); z = Math.max(z, p.getZ(i)); }
  return n ? [x / n, y / n, z] : null;
}

export async function heroCar(loader, shared, name, paint, look, second) {
  const db = await fleetDb(), info = db[name], G = await heroGeo(loader, name, info), mats = materials(shared, true);
  const body = new THREE.Group(), lits = [], coats = [], one = (geometry, k) => {
    const im = new THREE.InstancedMesh(geometry, k === 'paint' && info.second ? twoPaint(shared, second || info.second) : mats[k], 1), l = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
    im.setMatrixAt(0, _w.identity()); if (k === 'paint') im.setColorAt(0, paint);
    const coat = new THREE.InstancedBufferAttribute(new Float32Array(look), 4); coats.push(coat);
    geometry.setAttribute('aCar', coat); geometry.setAttribute('aLit', l); lits.push(l);
    im.frustumCulled = false; im.receiveShadow = true;
    return im;
  };
  body.add(one(G.H_paint, 'paint'), one(G.H_trim, 'trim'), one(G.H_glass, 'glass'), one(plates(info.plate, G.H_paint, G.H_trim), 'plate')); if (info.sign) body.add(one(signs(), 'sign'));
  const wheels = info.hubs.map(([x, y, z, rr]) => { const n = new THREE.Group(), w = one(G.H_wheel.clone(), 'trim'); if (x < 0) w.rotation.y = Math.PI; w.scale.setScalar(rr / info.r); n.add(w); n.position.set(x, y, z); return n; });
  const recolor = (c, two) => { const im = body.children[0]; im.setColorAt(0, c); im.instanceColor.needsUpdate = true; if (info.second) twoPaint(shared, two || info.second); };
  // the first three coats are the body, the lining and the panes; the wheels keep their own
  const doors = (bits) => { for (const a of coats.slice(0, 3)) { a.array[3] = doorCode(bits, info.seat); a.needsUpdate = true; } };
  return { body, wheels, info, recolor, doors: info.seat && !info.bus ? doors : null, coat: (look) => { for (const a of coats) { a.array.set(look); a.needsUpdate = true; } }, lamp: lampAt(G.H_glass), geos: [G.H_paint, G.H_trim], dirty: (k) => { for (const a of coats) { a.array[0] = k; a.needsUpdate = true; } }, light: lamps(lits) };
}
