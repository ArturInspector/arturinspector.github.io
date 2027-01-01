// A phone has one memory for everything, and Safari kills a page that asks for too much, without a word to the page. So in phone
// mode the game counts what it has given to the video card and keeps below a ceiling: what is near comes first, more is fetched on
// the way only while there is room, and what is far behind is given back (builder.js, peds.js). ?ceil=MB sets the ceiling by hand.
import { CRASHES } from './comeback.js';

const Q = new URLSearchParams(globalThis.location?.search);
export const LITE = Q.get('lite') === '1' && !Q.has('cam');
export const CEIL = (Number(Q.get('ceil')) || [680, 500, 340][Math.min(CRASHES, 2)]) * 1e6;      // lower after every crash of this tab
const n = { tex: 0, buf: 0, rb: 0 };
export const used = () => n.tex + n.buf + n.rb;
export const room = (share = 1) => !LITE || used() < CEIL * share;
export const memory = { get MB() { return { pictures: Math.round(n.tex / 1e6), meshes: Math.round(n.buf / 1e6), screens: Math.round(n.rb / 1e6), ceiling: CEIL / 1e6 }; } };

export function countMemory(gl) {
  if (!LITE) return;
  const one = new Set([gl.R8, gl.RED, gl.ALPHA, gl.LUMINANCE]), two = new Set([gl.RG8, gl.R16F, gl.DEPTH_COMPONENT16, gl.RGB565, gl.RGBA4]), eight = new Set([gl.RGBA16F, gl.RG32F, gl.RGBA16UI, gl.DEPTH32F_STENCIL8]), sixteen = new Set([gl.RGBA32F, gl.RGBA32UI]);
  const bytes = (f) => (one.has(f) ? 1 : two.has(f) ? 2 : eight.has(f) ? 8 : sixteen.has(f) ? 16 : 4);
  const size = new WeakMap(), T0 = gl.TEXTURE0, CUBE = gl.TEXTURE_CUBE_MAP, FACE = gl.TEXTURE_CUBE_MAP_POSITIVE_X, INDEX = gl.ELEMENT_ARRAY_BUFFER;
  const kind = (t) => (t === gl.TEXTURE_2D ? 0 : t === CUBE || (t >= FACE && t < FACE + 6) ? 1 : t === gl.TEXTURE_2D_ARRAY ? 2 : 3);
  const bound = [], buffers = new Map();       // what is bound now: these two are called hundreds of times a frame, so no strings and no lists there
  let unit = 0, rb = null;
  const active = gl.activeTexture.bind(gl), bindT = gl.bindTexture.bind(gl), bindB = gl.bindBuffer.bind(gl), bindV = gl.bindVertexArray.bind(gl);
  gl.activeTexture = (u) => { unit = (u - T0) * 4; active(u); };
  gl.bindTexture = (t, o) => { bound[unit + kind(t)] = o; bindT(t, o); };
  gl.bindBuffer = (t, o) => { buffers.set(t, o); bindB(t, o); };
  gl.bindVertexArray = (o) => { buffers.delete(INDEX); bindV(o); };
  const wrap = (k, before) => { const raw = gl[k].bind(gl); gl[k] = (...a) => { before(...a); return raw(...a); }; };
  const set = (sort, o, part, b) => { if (!o) return; let m = size.get(o); if (!m) size.set(o, m = new Map()); n[sort] += b - (m.get(part) || 0); m.set(part, b); };
  const free = (sort) => (o) => { const m = o && size.get(o); if (!m) return; for (const b of m.values()) n[sort] -= b; size.delete(o); };
  const mips = (levels, w, h, d, flat) => { let s = 0; for (let i = 0; i < levels; i++) s += Math.max(1, w >> i) * Math.max(1, h >> i) * (flat ? d : Math.max(1, d >> i)); return s; };
  const at = (t) => bound[unit + kind(t)];
  wrap('texStorage2D', (t, levels, f, w, h) => set('tex', at(t), 0, mips(Math.floor(levels), w, h, t === CUBE ? 6 : 1, true) * bytes(f)));
  wrap('texStorage3D', (t, levels, f, w, h, d) => set('tex', at(t), 0, mips(Math.floor(levels), w, h, d, t === gl.TEXTURE_2D_ARRAY) * bytes(f)));
  wrap('texImage2D', (...a) => { const i = a[5]; set('tex', at(a[0]), `${a[0]}|${a[1]}`, (a.length >= 9 ? a[3] * a[4] : (i?.width || 0) * (i?.height || 0)) * bytes(a[2])); });
  wrap('compressedTexImage2D', (...a) => set('tex', at(a[0]), `${a[0]}|${a[1]}`, a[6]?.byteLength || 0));
  wrap('deleteTexture', free('tex'));
  wrap('bufferData', (t, d) => set('buf', buffers.get(t), 0, typeof d === 'number' ? d : d?.byteLength || 0));
  wrap('deleteBuffer', free('buf'));
  wrap('bindRenderbuffer', (t, o) => { rb = o; });
  wrap('renderbufferStorage', (t, f, w, h) => set('rb', rb, 0, w * h * bytes(f)));
  wrap('renderbufferStorageMultisample', (t, s, f, w, h) => set('rb', rb, 0, w * h * bytes(f) * Math.max(1, s)));
  wrap('deleteRenderbuffer', free('rb'));
}

// What stands still, after its last reader and before the first frame. The video card gets a copy of its own, so the one in memory goes
// right after the upload (uptown.js does the same on a computer), and that copy is packed: a direction needs four bytes, not twelve
const gone = function () { this.array = null; };
export function dropArrays(THREE, roots) {
  const packed = new Map(), groups = new Map(), DIR = { normal: 3, aTan: 4 };
  const pack = (name, a) => {
    if (packed.has(a)) return packed.get(a);                 // the cells of a wide mesh share their vertices (split.js)
    let b = a;
    if (a.isBufferAttribute && !a.isInstancedBufferAttribute && a.array instanceof Float32Array) {
      const S = a.itemSize, A = a.array, n = a.count;
      if (DIR[name] === S) { const o = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < S; k++) o[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, A[i * S + k])) * 127); b = new THREE.BufferAttribute(o, 4, true); }
      else if (name === 'aCol' && S === 4 && A.every((v) => v >= 0 && v <= 1)) { const o = new Uint16Array(n * 4); for (let i = 0; i < o.length; i++) o[i] = Math.round(A[i] * 65535); b = new THREE.BufferAttribute(o, 4, true); }
      else if (name === 'color' && S === 3 && A.every((v) => v >= 0 && v <= 1)) {      // still three numbers for the shader, the fourth byte only keeps the step even
        const o = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = Math.round(A[i * 3 + k] * 255);
        b = new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(o, 4), 3, 0, true);
      }
    }
    packed.set(a, b);
    return b;
  };
  for (const root of roots) root?.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.geometry.isInstancedBufferGeometry) return;
    const g = o.geometry, flat = () => [...Object.values(g.attributes), g.index].filter(Boolean).map((a) => a.data || a);
    if (flat().some((a) => a.usage !== THREE.StaticDrawUsage || !a.array)) return;        // the flag is written every frame
    if (!g.boundingSphere) g.computeBoundingSphere();
    for (const [name, a] of Object.entries(g.attributes)) g.setAttribute(name, pack(name, a));
    const p = g.attributes.position; if (!groups.has(p)) groups.set(p, []); groups.get(p).push(g);
  });
  for (const list of groups.values()) {
    weld(THREE, list);
    for (const g of list) for (const a of [...Object.values(g.attributes), g.index]) if (a) (a.data || a).onUpload(gone);
  }
}

// Walls and rails built in code are loose triangles: every corner is written three to six times. Here equal corners become one and
// the triangles only name them. list: geometries over the same vertices (the cells of split.js), or one alone
function weld(THREE, list) {
  const A = list[0].attributes, names = Object.keys(A), n = A.position.count, uses = list.reduce((s, g) => s + (g.index ? g.index.count : n), 0);
  if (n < 3000 || uses > n * 1.3) return;                       // shares its corners already
  if (list.some((g) => g.morphAttributes.position || Object.keys(g.attributes).length !== names.length || names.some((k) => g.attributes[k] !== A[k]))) return;
  const src = names.map((k) => { const a = A[k], t = (a.data || a).array, bytes = t.byteLength / n; return { k, a, t, w: bytes / 4, u: bytes % 4 || t.byteOffset % 4 ? null : new Uint32Array(t.buffer, t.byteOffset, t.byteLength / 4) }; });
  if (src.some((s) => !s.u)) return;
  const size = 2 ** Math.ceil(Math.log2(n * 1.6)), slot = new Int32Array(size).fill(-1), to = new Uint32Array(n), keep = new Uint32Array(n); let m = 0;
  for (let i = 0; i < n; i++) {
    let h = 0; for (const { u, w } of src) for (let j = i * w, e = j + w; j < e; j++) { h = Math.imul(h ^ u[j], 0x9E3779B1); h ^= h >>> 15; }
    let q = h & (size - 1);
    for (;; q = (q + 1) & (size - 1)) {
      const at = slot[q]; if (at < 0) { slot[q] = m; keep[m] = i; to[i] = m++; break; }
      const o = keep[at]; let same = true;
      for (let s = 0; same && s < src.length; s++) { const { u, w } = src[s]; for (let j = 0; j < w; j++) if (u[i * w + j] !== u[o * w + j]) { same = false; break; } }
      if (same) { to[i] = at; break; }
    }
  }
  const T = m > 65535 ? Uint32Array : Uint16Array, each = src.reduce((s, q) => s + q.w * 4, 0), was = n * each + list.reduce((s, g) => s + (g.index?.array.byteLength || 0), 0);
  if (m * each + uses * T.BYTES_PER_ELEMENT > was * 0.92) return;
  const now = {};
  for (const { k, a, t, w, u } of src) {
    const o = new Uint32Array(m * w); for (let i = 0; i < m; i++) for (let j = 0; j < w; j++) o[i * w + j] = u[keep[i] * w + j];
    const v = new t.constructor(o.buffer);
    now[k] = a.isInterleavedBufferAttribute ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(v, a.data.stride), a.itemSize, a.offset, a.normalized) : new THREE.BufferAttribute(v, a.itemSize, a.normalized);
  }
  for (const g of list) {
    const I = g.index?.array, o = new T(I ? I.length : n); for (let i = 0; i < o.length; i++) o[i] = to[I ? I[i] : i];
    g.setIndex(new THREE.BufferAttribute(o, 1)); for (const k of names) g.setAttribute(k, now[k]);
  }
}

// The map of a shadow is its depth alone; three.js adds a colour picture of the same size that nobody reads, and 24 bits of depth.
// On a phone: a byte of colour and 16 bits (8 mm over the 500 m of the sun's box). 42 MB less for two maps of 2048
export function thinShadow(THREE, shadow) {
  const { x, y } = shadow.mapSize, m = shadow.map = new THREE.WebGLRenderTarget(x, y, { format: THREE.RedFormat }), d = m.depthTexture = new THREE.DepthTexture(x, y, THREE.UnsignedShortType);
  d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
  shadow.camera.updateProjectionMatrix();
}

// A sheet painted once at the start (signs, posters) no larger than a phone can show
export function fit(c, max = 1024) {
  const k = max / Math.max(c.width, c.height); if (!LITE || k >= 1) return c;
  const d = document.createElement('canvas'); d.width = Math.round(c.width * k); d.height = Math.round(c.height * k);
  const g = d.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, d.width, d.height); c.width = c.height = 0;
  return d;
}

// The pictures a model brought itself, and nobody else draws. Asked right after loading, before materials are swapped for shared ones
export function own(root) {
  const t = root.userData.own = new Set();
  root.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture) t.add(v); });
  return root;
}
// A model nobody will see for a while: its pictures and meshes are given back; the next time it is loaded again
export function discard(root) {
  root.parent?.remove(root);
  root.traverse((o) => o.geometry?.dispose());
  for (const t of root.userData.own || []) drop(t);
}
// The same for pictures its new materials do not use (heroes.js): never drawn, so nothing else would ever let them go
export function trim(root) {
  const used = new Set();
  root.traverse((o) => { for (const m of [o.material, o.customDepthMaterial].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture) used.add(v); });
  root.traverse((o) => { for (const t of o.userData.own || []) if (!used.has(t)) { drop(t); o.userData.own.delete(t); } });
}
const drop = (t) => { t.image?.close?.(); t.dispose(); };       // an unpacked picture that was not sent yet stays in memory until it is closed
