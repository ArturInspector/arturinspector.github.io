import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TextureLoader } from 'three';
import { LIGHT, guard } from './comeback.js';
import { LITE } from './phoneMem.js';

// Texture memory of GLB models. Generated models carry three 2048 px maps each (22 MB per map on the GPU, the same again
// in RAM), the car library alone took 1.9 GB. Here every GLB that comes through GLTFLoader is
//   1. scaled down to what its size on screen can show, 2. shared when the same car file is loaded twice,
//   3. freed in RAM right after the upload to the GPU.
// [url test, longest side of the colour map, of the other maps]
const RULES = [
  [/camry70_player|\/characters\//, 2048, 1024],
  [/\/cars(_\w+)?\/|vehicle|sedan|suv/i, 1024, 512],
  [/\/landmarks\/|bishkek_hero/, 2048, 1024],
  [/./, 1024, 512],
];
// phones: a screen a hand wide, and one memory for everything (src/phoneMem.js). The same numbers are in tools/slim_build.py
const PHONE = [[/camry70_player/, 1024, 512], [/./, 512, 256]];
const COLOR = new Set(['map', 'emissiveMap']);
const shared = new Map();      // "url|texture index" -> Promise<Texture>
export const texStats = { count: 0, beforeMB: 0, afterMB: 0 };
const mb = (w, h) => w * h * 4 * 1.33 / 1e6;

async function shrink(tex, max) {
  const img = tex.image, w = img?.width || 0, h = img?.height || 0;
  if (!w || tex.isCompressedTexture || typeof createImageBitmap !== 'function') return tex;
  texStats.count++; texStats.beforeMB += mb(w, h);
  const k = Math.min(1, max / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  if (k < 1) {
    try {
      tex.image = await createImageBitmap(img, { resizeWidth: W, resizeHeight: H, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      tex.needsUpdate = true;
      img.close?.();
    } catch { /* keep the original */ }
  }
  texStats.afterMB += mb(tex.image.width, tex.image.height);
  if (tex.image.close) tex.onUpdate = () => { tex.onUpdate = null; tex.image.close(); };
  return tex;
}

async function budget(gltf, url) {
  const [cMax, oMax] = (LITE ? PHONE : RULES).find((r) => r[0].test(url)).slice(1).map((n) => (LIGHT ? n / 2 : n));
  const share = /\/cars(_\w+)?\//.test(url);
  const slots = new Map();     // Texture -> [[material, slot]]
  gltf.scene?.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      for (const [slot, t] of Object.entries(m)) {
        if (!t?.isTexture) continue;
        if (!slots.has(t)) slots.set(t, []);
        if (!slots.get(t).some((s) => s[0] === m && s[1] === slot)) slots.get(t).push([m, slot]);
      }
    }
  });
  await Promise.all([...slots].map(async ([t, uses]) => {
    const max = uses.some((s) => COLOR.has(s[1])) ? cMax : oMax;
    const id = share ? gltf.parser?.associations?.get(t)?.textures : undefined;
    if (id === undefined) { await shrink(t, max); return; }
    const key = `${url}|${id}|${t.colorSpace}`;
    if (!shared.has(key)) shared.set(key, shrink(t, max));
    const one = await shared.get(key);
    if (one === t) return;
    for (const [m, slot] of uses) m[slot] = one;
    t.image?.close?.();
  }));
}

export function installTexBudget(canvas) {
  const top = LITE ? (LIGHT ? 512 : 1024) : 1024;
  if (LIGHT || LITE) {      // after a reset of the video card: the big surface pictures at half size (PNGs are shader data, left alone)
    const pic = TextureLoader.prototype.load;
    TextureLoader.prototype.load = function (url, onLoad, onProgress, onError) {
      return pic.call(this, url, (t) => {
        const i = t.image, max = Math.max(i?.width || 0, i?.height || 0);
        if (max > top && /\.(jpe?g|webp)/i.test(url)) {
          const c = document.createElement('canvas'); c.width = i.width >> 1; c.height = i.height >> 1;
          c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true;
        }
        onLoad?.(t);
      }, onProgress, onError);
    };
  }
  const load = GLTFLoader.prototype.load;
  GLTFLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    return load.call(this, url, (gltf) => {
      budget(gltf, String(url)).catch((e) => console.warn('texture budget', url, e)).then(() => onLoad(gltf));
    }, onProgress, onError);
  };
  guard(canvas);
}
