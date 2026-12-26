import * as THREE from 'three';
import { FLAT } from './terrain.js';
import { makeRng } from './config.js';
import { Field } from './field.js';

// Leafless winter trees. A small recursive grower makes the skeleton; limbs are tubes, twigs are ribbons that the vertex shader
// turns to the viewer and never lets get thinner than a pixel (coverage goes to alpha instead), so crowns stay lace, not noise.
function grow(seed, poplar) {
  const r = makeRng(seed), segs = [], up = new THREE.Vector3(0, 1, 0), H = poplar ? 18 : 16;
  const rand = (a, b) => a + (b - a) * r.next();
  const branch = (p, dir, len, rad, lvl) => {
    const n = lvl < 2 ? 5 : lvl < 4 ? 3 : 2, d = dir.clone(), pts = [[p.clone(), rad]], ax = new THREE.Vector3();
    for (let i = 1; i <= n; i++) {
      ax.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
      d.addScaledVector(ax, lvl ? 0.24 : 0.05).addScaledVector(up, poplar ? 0.22 : lvl < 2 ? 0.05 : lvl > 3 ? -0.05 : 0.08).normalize();
      pts.push([pts[i - 1][0].clone().addScaledVector(d, len / n), rad * (1 - (lvl ? 0.75 : 0.62) * i / n)]);
    }
    for (let i = 0; i < n; i++) segs.push([pts[i][0], pts[i + 1][0], pts[i][1], pts[i + 1][1], lvl]);
    const max = poplar ? 4 : 5; if (lvl >= max) return;
    const kids = poplar ? [44, 9, 5, 3][lvl] : [11, 6, 5, 4, 3][lvl];
    const spin = rand(0, 6.28), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let k = 0; k < kids; k++) {
      const t0 = lvl ? 0.18 : poplar ? 0.12 : 0.24, t = Math.min(0.99, t0 + (1 - t0) * (k + rand(0.2, 0.9)) / kids), f = t * n, i = Math.min(n - 1, Math.floor(f)), q = pts[i][0].clone().lerp(pts[i + 1][0], f - i), pr = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (f - i);
      const ax0 = pts[i + 1][0].clone().sub(pts[i][0]).normalize();
      a.crossVectors(ax0, Math.abs(ax0.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize(); b.crossVectors(ax0, a);
      const an = spin + k * 2.4 + rand(-0.4, 0.4), sp = poplar ? rand(0.32, 0.5) : lvl === 0 ? rand(0.55, 1.05) : rand(0.5, 0.95);
      const nd = ax0.clone().multiplyScalar(Math.cos(sp)).addScaledVector(a, Math.cos(an) * Math.sin(sp)).addScaledVector(b, Math.sin(an) * Math.sin(sp)).normalize();
      const L = poplar ? (lvl === 0 ? len * 0.24 * (1.15 - t * 0.75) : len * rand(0.4, 0.62)) : (lvl === 0 ? len * rand(0.52, 0.72) * (1.15 - t * 0.5) : len * rand(0.42, 0.66));
      branch(q, nd, L, Math.min(pr * 0.72, L * 0.022 + 0.0025), lvl + 1);
    }
  };
  branch(new THREE.Vector3(), up.clone(), H * (poplar ? 0.97 : 0.62), poplar ? 0.17 : 0.24, 0);
  return { segs, h: Math.max(...segs.map((s) => s[1].y)) };
}

// thick: tubes; thin: ribbons with (tangent, signed half width)
function geos({ segs }, keep) {
  const tp = [], tn = [], tu = [], ti = [], rp = [], rt = [], ri = [], a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3(), x = new THREE.Vector3(1, 0, 0), y = new THREE.Vector3(0, 1, 0);
  segs.forEach(([p, q, r0, r1, lvl], i) => {
    t.subVectors(q, p).normalize();
    if (lvl < 2) {
      const n = lvl ? 5 : 9, o = tp.length / 3; a.crossVectors(t, Math.abs(t.y) > 0.9 ? x : y).normalize(); b.crossVectors(t, a);
      for (let k = 0; k <= n; k++) for (const [c, r, v] of [[p, r0, 0], [q, r1, 1]]) { const f = lvl === 0 && c.y < 0.5 ? 1 + (0.5 - c.y) * 0.8 : 1, ca = Math.cos(k / n * 6.2832), sa = Math.sin(k / n * 6.2832), nx = a.x * ca + b.x * sa, ny = a.y * ca + b.y * sa, nz = a.z * ca + b.z * sa; tp.push(c.x + nx * r * f, c.y + ny * r * f, c.z + nz * r * f); tn.push(nx, ny, nz); tu.push(k / n, c.y * 0.5 + v * 0.001); }
      for (let k = 0; k < n; k++) { const e = o + k * 2; ti.push(e, e + 1, e + 2, e + 2, e + 1, e + 3); }
    } else {
      const m = keep(lvl, i); if (!m) return;
      const o = rp.length / 3;
      for (const [c, r] of [[p, r0], [q, r1]]) for (const s of [-1, 1]) { rp.push(c.x, c.y, c.z); rt.push(t.x, t.y, t.z, s * Math.max(r, 0.003) * m); }
      ri.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
    }
  });
  const T = new THREE.BufferGeometry(); T.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); T.setAttribute('normal', new THREE.Float32BufferAttribute(tn, 3)); T.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2)); T.setIndex(ti);
  const R = new THREE.BufferGeometry(); R.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); R.setAttribute('normal', new THREE.Float32BufferAttribute(rp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); R.setAttribute('aT', new THREE.Float32BufferAttribute(rt, 4)); R.setIndex(ri);
  return [T, R];
}

const RIBBON = (eye) => `#include <begin_vertex>
mat4 _im = mat4(1.0);
#ifdef USE_INSTANCING
_im = instanceMatrix;
#endif
vec4 _c = modelMatrix * _im * vec4(position, 1.0); vec3 _tw = normalize(mat3(_im) * aT.xyz), _v = ${eye}; float _dist = length(_v), _sc = length(_im[1].xyz), _hw = abs(aT.w) * _sc, _mn = ${eye === 'uSunDir' ? '0.016' : '_dist * uPix * 0.62'};
vec3 _sd = normalize(cross(_tw, _v) + vec3(1e-5)); float _use = max(_hw, _mn); vCov = clamp(_hw / _use * 1.25, 0.0, 1.0); vY = position.y;
vec3 _wp = _c.xyz + _sd * sign(aT.w) * _use; vWn = normalize(normalize(_v) * 0.6 + vec3(0.0, 0.35, 0.0) + _sd * sign(aT.w) * 0.6);`;
const PROJECT = 'vec4 mvPosition = viewMatrix * vec4(_wp, 1.0); gl_Position = projectionMatrix * terrainLift(mvPosition);';
const PROJECT_FLAT = 'vec4 mvPosition = viewMatrix * vec4(_wp, 1.0); gl_Position = projectionMatrix * mvPosition;';   // shadows live in the flat world

function twigMaterial(shared, pix) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide, alphaToCoverage: true });
  m.customProgramCacheKey = () => 'bare-twig';
  m.onBeforeCompile = (s) => {
    s.uniforms.uPix = pix;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aT; uniform float uPix; varying float vCov, vY; varying vec3 vWn;')
      .replace('#include <begin_vertex>', RIBBON('cameraPosition - _c.xyz')).replace('#include <project_vertex>', PROJECT)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(_wp, 1.0);').replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCov, vY; varying vec3 vWn;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(0.095, 0.076, 0.060), vec3(0.150, 0.112, 0.084), smoothstep(3.0, 14.0, vY)); diffuseColor.a = vCov;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(vWn, 0.0)).xyz); vec3 nonPerturbedNormal = normal;');
  };
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  d.customProgramCacheKey = () => 'bare-twig-depth';
  d.onBeforeCompile = (s) => {
    s.uniforms.uSunDir = shared.uSunDir;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aT; uniform vec3 uSunDir; varying float vCov, vY; varying vec3 vWn;').replace('#include <begin_vertex>', RIBBON('uSunDir')).replace('#include <project_vertex>', PROJECT_FLAT).replace(FLAT, PROJECT_FLAT);
  };
  return [m, d];
}

// far: a picture of the near tree on a card that turns round Y
function card(renderer, parts, h, w, shared) {
  const rt = new THREE.WebGLRenderTarget(512, 1024, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); rt.texture.anisotropy = 4;
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-w, w, h * 1.02, 0, 1, 200), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), old = renderer.getRenderTarget(), tm = renderer.toneMapping, sm = renderer.shadowMap.autoUpdate;
  cam.position.set(0, 0, 100);
  const mk = (g, c) => { const l = g.attributes.aT; if (!l) return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c })); const q = g.clone(), p = q.attributes.position, t = q.attributes.aT; for (let i = 0; i < p.count; i++) { const tx = t.getX(i), ty = t.getY(i), n = Math.hypot(tx, ty) || 1, s = Math.sign(t.getW(i)) * Math.max(Math.abs(t.getW(i)), 0.009); p.setXY(i, p.getX(i) + ty / n * s, p.getY(i) - tx / n * s); } return new THREE.Mesh(q, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); };
  sc.add(mk(parts[0], new THREE.Color(0.10, 0.08, 0.065)), mk(parts[1], new THREE.Color(0.17, 0.125, 0.09)));
  renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(new THREE.Color(0.16, 0.12, 0.09), 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam);
  renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.toneMapping = tm; renderer.shadowMap.autoUpdate = sm;
  const g = new THREE.PlaneGeometry(w * 2, h * 1.02).translate(0, h * 0.51, 0), m = new THREE.MeshLambertMaterial({ map: rt.texture, transparent: true, depthWrite: false });
  m.customProgramCacheKey = () => 'bare-card';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `vec3 _o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec2 _f = normalize(cameraPosition.xz - _o.xz + 1e-4);
vec3 _wp = _o + vec3(_f.y, 0.0, -_f.x) * position.x * length(instanceMatrix[0].xyz) + vec3(0.0, position.y * length(instanceMatrix[1].xyz), 0.0);
vNormal = normalize((viewMatrix * vec4(_f.x, 0.5, _f.y, 0.0)).xyz); ${PROJECT}`).replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(_wp, 1.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 _t = texture2D(map, vMapUv); diffuseColor = vec4(_t.rgb / max(_t.a, 0.05) * 0.95, clamp(_t.a * 1.35, 0.0, 1.0)); if (_t.a < 0.02) discard;');
  };
  return { geometry: g, material: m };
}

// lists: [{ M: Float32Array n * 16, h: prototype height, poplar }]. Returns a field-like object with its own holder.
export function bareTrees(root, builder, lists) {
  const holder = new THREE.Group(); holder.name = 'BareTrees'; root.add(holder); holder.visible = false;
  const pix = { value: 0.001 }, [twig, depth] = twigMaterial(builder.shared, pix), fields = [];
  lists.forEach(({ M, h, poplar }, k) => {
    const t = grow(911 + k * 37, poplar), s = h / t.h; for (const q of t.segs) { for (const j of [0, 1]) if (!q[j].done) { q[j].multiplyScalar(s); q[j].done = true; } q[2] *= s; q[3] *= s; }
    const near = geos(t, () => 1), mid = geos(t, (l, i) => (l < 4 ? 1.2 : (i % 4 === 0 ? 2.6 : 0)));
    const w = Math.max(...t.segs.map((q) => Math.hypot(q[1].x, q[1].z))) * 1.05, far = card(builder.renderer, near, h, w, builder.shared), bark = builder.mats.bark;
    const P = (g) => [{ geometry: g[0], material: bark }, { geometry: g[1], material: twig, depth }];
    fields.push(new Field(holder, `BareTree${k}`, M, [{ parts: P(near), maxDist: 42, castShadow: true }, { parts: P(mid), maxDist: 95, castShadow: true }, { parts: [far], maxDist: 1000 }], { step: 5 }));
  });
  return { holder, update(x, z) {
    if (!holder.visible) return;
    const r = builder.renderer; pix.value = 1.15 / (r.domElement.height || 900);        // tan(fov / 2) * 2 / height
    for (const f of fields) f.update(x, z);
  } };
}
