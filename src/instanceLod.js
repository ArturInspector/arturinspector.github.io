import * as THREE from 'three';
import { send } from './field.js';
import { lod, watchLod } from './lodBias.js';

// A level's `shade` part is drawn into the shadow map only (apart from `parts`, which others read as what the thing looks like): a car near the camera has 30-56 thousand
// triangles and its shadow needs a tenth of them. three.js has no such switch, so the draw range is open only during the shadow pass.
export function shadowOnly(mesh) {
  const g = mesh.geometry;
  g.setDrawRange(0, 0);
  mesh.castShadow = true;
  mesh.onBeforeShadow = () => g.setDrawRange(0, Infinity);
  mesh.onAfterShadow = () => g.setDrawRange(0, 0);
}

// Per-instance distance LOD for instanced props (trees, parked cars, street furniture).
//
// Every level has its own grid of square cells (level.cell metres; 0 = one mesh for the whole set):
// small cells for the detailed near level, so frustum culling drops what is behind the camera,
// big ones for cheap far levels, so they cost a draw call or two. Each (level, cell, part) owns one
// InstancedMesh with room for all instances of that cell; update() moves each instance into the
// level its distance to the camera picks and sets the counts. Bounding spheres are computed once
// over all of a cell's instances, so culling stays valid whatever the counts are.
//
//   levels: [{ parts: [{ geometry, material }], maxDist, castShadow, cell }]   nearest first
//   colors: optional THREE.Color[] per instance, applied to parts with material.userData.isCarPaint
//           or to every part when tintAll is set
export class InstanceLodSet {
  constructor(holder, name, xfs, levels, { cell = 120, colors = null, tintAll = false, receiveShadow = true } = {}) {
    this.name = name;
    this.levels = levels;
    this.n = xfs.length;
    this._lastX = 1e9;
    this._lastZ = 1e9;
    this._sig = '';
    const n = this.n;
    this.pos = new Float32Array(n * 2);
    this.mats = new Float32Array(n * 16);
    this.cols = colors ? new Float32Array(n * 3) : null;
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.setFromMatrixPosition(xfs[i]);
      this.pos[i * 2] = p.x; this.pos[i * 2 + 1] = p.z;
      xfs[i].toArray(this.mats, i * 16);
      if (colors) colors[i].toArray(this.cols, i * 3);
    }
    this.pick = new Int8Array(n).fill(-2);
    watchLod(this);
    // per level: cell id of each instance + the cell meshes
    this.lv = levels.map((L, li) => {
      const size = L.cell ?? cell;
      const cellOf = new Int32Array(n);
      const keys = new Map();
      const members = [];
      for (let i = 0; i < n; i++) {
        const key = size > 0 ? `${Math.floor(this.pos[i * 2] / size)},${Math.floor(this.pos[i * 2 + 1] / size)}` : '0';
        let c = keys.get(key);
        if (c === undefined) { c = members.length; keys.set(key, c); members.push([]); }
        cellOf[i] = c;
        members[c].push(i);
      }
      const cells = members.map((idx) => [...L.parts, ...(L.shade ? [L.shade] : [])].map((part) => {
        const im = new THREE.InstancedMesh(part.geometry, part.material, idx.length);
        im.name = `${name}_L${li}`;
        im.castShadow = Boolean(L.castShadow) && part.cast !== false;
        im.receiveShadow = receiveShadow;
        if (part.shadowOnly) shadowOnly(im);
        const tint = Boolean(colors && (tintAll || part.material?.userData?.isCarPaint));
        for (let k = 0; k < idx.length; k++) {
          im.setMatrixAt(k, xfs[idx[k]]);
          if (tint) im.setColorAt(k, colors[idx[k]]);
        }
        im.computeBoundingSphere();          // over all instances of the cell: conservative
        im.count = 0;
        im.visible = false;
        im.userData.lodTint = tint;
        holder.add(im);
        return im;
      }));
      return { cellOf, cells, fill: new Int32Array(cells.length) };
    });
  }

  // Re-bucket around (x, z). Skips unless the camera moved `step` metres, and skips the uploads
  // unless some instance changed level.
  rebias() { this._lastX = 1e9; }

  update(x, z, step = 3.0) {
    if (Math.abs(x - this._lastX) < step && Math.abs(z - this._lastZ) < step) return;
    this._lastX = x; this._lastZ = z;
    const L = this.levels, nL = L.length;
    const lim2 = L.map((l, i) => (l.maxDist * (i === nL - 1 ? lod.far : lod.k)) ** 2);
    let changed = false;
    for (let i = 0; i < this.n; i++) {
      const ex = this.pos[i * 2] - x, ez = this.pos[i * 2 + 1] - z;
      const d2 = ex * ex + ez * ez;
      let li = 0;
      while (li < nL && d2 > lim2[li]) li++;
      const v = li < nL ? li : -1;
      if (v !== this.pick[i]) { this.pick[i] = v; changed = true; }
    }
    if (!changed) return;
    for (const lv of this.lv) lv.fill.fill(0);
    const pick = this.pick;
    for (let i = 0; i < this.n; i++) {
      const li = pick[i];
      if (li < 0) continue;
      const lv = this.lv[li];
      const c = lv.cellOf[i];
      const w = lv.fill[c]++;
      const parts = lv.cells[c];
      for (const im of parts) {
        im.instanceMatrix.array.set(this.mats.subarray(i * 16, i * 16 + 16), w * 16);
        if (im.userData.lodTint) {
          const ca = im.instanceColor.array;
          ca[w * 3] = this.cols[i * 3]; ca[w * 3 + 1] = this.cols[i * 3 + 1]; ca[w * 3 + 2] = this.cols[i * 3 + 2];
        }
      }
    }
    for (const lv of this.lv) {
      for (let c = 0; c < lv.cells.length; c++) {
        const w = lv.fill[c];
        for (const im of lv.cells[c]) {
          if (im.count === 0 && w === 0) continue;
          im.count = w;
          im.visible = w > 0;
          if (!w) continue;
          send(im.instanceMatrix, w * 16);
          if (im.userData.lodTint) send(im.instanceColor, w * 3);
        }
      }
    }
  }
}

// Billboard impostor of a model: renders it once from the side into a texture (alpha cut-out)
// and returns two crossed quads using it, base at y = 0. `parts` are { geometry, material }
// in model space; `renderer` is the game's renderer (rendered into a private target).
export function makeImpostor(renderer, parts, { size = 256, tint = 1.0, light = null, shared = null } = {}) {
  const sc = new THREE.Scene();
  const box = new THREE.Box3();
  for (const p of parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.frustumCulled = false;
    sc.add(m);
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox);
  }
  sc.add(new THREE.AmbientLight(0xffffff, light?.ambient ?? 1.1));
  const sun = new THREE.DirectionalLight(0xfff1dc, light?.sun ?? 1.6);
  sun.position.set(0.4, 1.0, 0.8);
  sc.add(sun);
  const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const h = box.max.y - Math.min(0, box.min.y);
  const half = Math.max(w, h) / 2;
  const cy = Math.min(0, box.min.y) + h / 2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 200);
  cam.position.set((box.min.x + box.max.x) / 2, cy, 100);
  cam.lookAt((box.min.x + box.max.x) / 2, cy, 0);
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevTone = renderer.toneMapping;
  const prevShadow = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(sc, cam);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  renderer.toneMapping = prevTone;
  renderer.shadowMap.enabled = prevShadow;
  // copy into a plain texture with mipmaps (render targets have none)
  const px = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
  rt.dispose();
  // bleed colour into transparent texels so mip levels do not halo dark
  bleed(px, size);
  const tex = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  const x0 = cam.position.x - half, s = half * 2;
  const y0 = cy - half;
  const quad = (rot) => {
    const g = new THREE.PlaneGeometry(s, s);
    g.translate(x0 + half, y0 + half, 0);
    g.rotateY(rot);
    // lit from above like a crown, not like a vertical wall facing one way
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    return g;
  };
  const geo = mergeQuads([quad(0), quad(Math.PI / 2)]);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1.0, metalness: 0.0,
    color: new THREE.Color(tint, tint, tint),
  });
  mat.customProgramCacheKey = () => `impostor${shared ? '-season' : ''}`;
  mat.onBeforeCompile = (sh) => {
    // both sides of a card are lit from above: a flipped back face is a black tree
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;');
    if (!shared) return;
    // the picture was baked in summer: autumn and snow follow the leaf material
    sh.uniforms.uSnow = shared.uSnow; sh.uniforms.uAutumn = shared.uAutumn; sh.uniforms.uSunDir = shared.uSunDir;
    // a crown always has a side towards the sun, also when it is low
    sh.fragmentShader = sh.fragmentShader.replace('normal = normalize(vNormal);', 'normal = normalize(normalize(vNormal) + 0.8 * (1.0 - 0.9 * uSnow) * (viewMatrix * vec4(normalize(uSunDir), 0.0)).xyz);');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTreeId;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vTreeId = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5);
#else
vTreeId = 0.5;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform float uAutumn;\nuniform vec3 uSunDir;\nvarying float vTreeId;')
      .replace('#include <map_fragment>', `#include <map_fragment>
float _leaf = smoothstep(0.0, 0.006, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
float _lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.00, 0.90, 0.58), _leaf * (1.0 - uSnow));   // far crowns are olive, not mint
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62, 0.50, 0.14), vec3(0.56, 0.28, 0.07), step(0.7, vTreeId)) * (0.25 + _lum * 3.0), _leaf * clamp(uAutumn * 1.4 - 0.5 + (vTreeId - 0.5) * 0.5, 0.0, 1.0));
if (uSnow > 0.5 && _leaf > 0.3) {      // the picture has summer leaves: in winter a thin grey-brown crown with snow on some twigs
  float _tw = fract(sin(dot(floor(vMapUv * vec2(46.0, 60.0)), vec2(127.1, 311.7)) + vTreeId * 40.0) * 43758.5);
  if (_tw < 0.40) discard;
  diffuseColor.rgb = mix(vec3(0.125, 0.108, 0.095) * (0.7 + 2.0 * _lum), vec3(0.80, 0.83, 0.89), smoothstep(0.58, 0.95, _tw) * 0.85);
}`);
  };
  return { geometry: geo, material: mat };
}

function mergeQuads(gs) {
  const pos = [], nor = [], uv = [], idx = [];
  let off = 0;
  for (const g of gs) {
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    uv.push(...g.attributes.uv.array);
    for (const i of g.index.array) idx.push(i + off);
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

function bleed(px, size) {
  for (let pass = 0; pass < 4; pass++) {
    const src = px.slice();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        if (src[i + 3] > 8) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          const j = (yy * size + xx) * 4;
          if (src[j + 3] > 8) { r += src[j]; g += src[j + 1]; b += src[j + 2]; n++; }
        }
        if (n) { px[i] = r / n; px[i + 1] = g / n; px[i + 2] = b / n; px[i + 3] = 1; }
      }
    }
  }
}

// Low car silhouette for parked rows beyond ~60 m: body, cabin, glass band and wheels in one
// 72-triangle mesh with vertex colours (white body tinted by instance colour, dark glass/tyres).
export function makeCarProxy(length = 4.6, width = 1.82, height = 1.46) {
  const parts = [];
  const add = (sx, sy, sz, x, y, z, c) => {
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
    g.translate(x, y, z);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const L = length, W = width, H = height;
  const body = [1, 1, 1], glass = [0.06, 0.07, 0.08], tyre = [0.03, 0.03, 0.03];
  add(W, H * 0.42, L, 0, 0.18 + H * 0.21, 0, body);                     // lower body
  add(W * 0.86, H * 0.32, L * 0.48, 0, H * 0.42 + 0.18 + H * 0.15, -L * 0.04, glass); // glasshouse
  add(W * 0.84, 0.05, L * 0.42, 0, H - 0.02, -L * 0.04, body);          // roof
  for (const sz of [-1, 1]) add(W + 0.02, 0.5, 0.62, 0, 0.3, sz * L * 0.31, tyre);  // axles (wheel pairs)
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 });
  mat.userData.isCarPaint = true;
  return { geometry: geo, material: mat };
}
