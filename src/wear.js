// The surface of small painted things: nothing on a street is one even colour. The paint fades and chips off down to rusty iron,
// rain leaves streaks, dust lies on what looks up, dirt climbs from the ground, planks have a grain. It is worked out from the
// place on the model (and where it stands), so one material serves every little thing; beyond fifty metres nothing of it is seen.
// Roughness and metal of a vertex lie in uv.x and uv.y; uv.x also says what the wind does: +2 swings on a bar, +4 hangs on a line,
// +6 is grass.
const N = /* glsl */`
float wrH(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wrN(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(wrH(i), wrH(i + vec2(1.0, 0.0)), f.x), mix(wrH(i + vec2(0.0, 1.0)), wrH(i + 1.0), f.x), f.y); }`;

export const WEAR = {
  vertex: (s) => s.replace('#include <common>', '#include <common>\nvarying vec3 vOb; varying vec3 vOn; varying float vOs; uniform float uTime;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vOb = position; vOn = normal; vOs = 0.0;
#ifdef USE_INSTANCING
vOs = fract(sin(dot(floor(instanceMatrix[3].xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453);
#endif
if (uv.x > 5.5) {   // tall grass
  float _g = position.y * position.y * (0.10 + 0.30 * sin(uTime * 1.7 + vOs * 60.0) + 0.12 * sin(uTime * 4.3 + position.x * 9.0 + vOs * 30.0)); transformed.x += _g; transformed.z += _g * 0.6;
} else if (uv.x > 3.5) {   // washing on a line
  float _d = max(0.0, 2.06 - position.y), _w = uTime * 1.9 + position.x * 2.3 + vOs * 40.0;
  transformed.z += (sin(_w) * 0.10 + sin(_w * 2.3 + position.x * 5.0) * 0.035 + 0.05) * _d;
} else if (uv.x > 1.5) {   // the seat of a swing, about the bar over it
  float _a = sin(uTime * 2.05 + position.x * 1.1 + vOs * 40.0) * (0.10 + 0.22 * fract(vOs * 7.0 + position.x * 0.37)), _c = cos(_a), _s = sin(_a); vec2 _q = vec2(position.y - 2.2, position.z + 3.1);
  transformed.yz = vec2(2.2, -3.1) + vec2(_c * _q.x - _s * _q.y, _s * _q.x + _c * _q.y);
}`),
  fragment: (s) => s.replace('#include <common>', `#include <common>\nvarying vec3 vOb; varying vec3 vOn; varying float vOs;\n${N}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
float wrRough = 0.0; float wrK = 1.0 - smoothstep(22.0, 52.0, length(vViewPosition));
if (wrK > 0.0 && vUv.y < 1.05) {
  vec3 wrA = abs(vOn), wrC = diffuseColor.rgb; bool wrUp = wrA.y > 0.6; vec2 wrP = wrUp ? vOb.xz : wrA.x > wrA.z ? vOb.zy : vOb.xy; vec2 wrQ = wrP + vOs * 19.0;
  float wrB = wrN(wrQ * 2.7), wrM = wrN(wrQ * 11.0), wrF = wrN(wrQ * 43.0), wrL = dot(wrC, vec3(0.3, 0.6, 0.1));
  float wrWood = step(wrC.g * 1.25, wrC.r) * step(wrC.b * 1.3, wrC.g) * step(wrL, 0.30) * step(vUv.y, 0.05);
  wrC *= 0.84 + 0.20 * wrB + 0.10 * wrM + 0.06 * wrF;
  if (wrWood > 0.5) { float g = wrN(vec2(wrQ.x * 3.0 + wrB, wrQ.y * 60.0)) * 0.6 + wrN(vec2(wrQ.x * 9.0, wrQ.y * 130.0)) * 0.4; wrC *= 0.72 + 0.52 * g; }
  if (!wrUp) wrC *= 1.0 - 0.20 * smoothstep(0.45, 0.9, wrN(vec2(wrQ.x * 17.0, wrQ.y * 0.9))) * step(vUv.x, 1.5);
  if (vUv.y > 0.12) {   // painted iron: chips with a pale rim and rust under them, more of it low down
    float c = wrM * 0.55 + wrF * 0.25 + wrB * 0.35 + 0.10 * smoothstep(0.5, 0.0, vOb.y), e = smoothstep(0.80, 0.83, c), h = smoothstep(0.84, 0.88, c);
    wrC = mix(mix(wrC, wrC * 1.5 + 0.03, e * 0.5), vec3(0.105, 0.045, 0.02) * (0.6 + 0.9 * wrF), h * 0.9); wrRough = h * 0.4;
  }
  wrC = mix(wrC, vec3(0.27, 0.225, 0.16), (wrUp ? 0.10 + 0.24 * wrB : 0.0) + 0.42 * smoothstep(0.34, 0.0, vOb.y) * (0.3 + 0.7 * wrB) * step(vUv.x, 1.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, wrC, wrK);
}`),
};
