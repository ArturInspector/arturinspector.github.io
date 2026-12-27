// Pictures to the video card without freezing the page. An <img> is decoded inside texSubImage2D, on the main thread (4 s for the
// city at the start); a blob is decoded by createImageBitmap on other threads. A few at a time, and the bitmap is dropped right
// after the upload, so the memory stays where it was. The texture keeps its <img> (somebody may draw it or send it again).
// In the hosted build the files of the start are asked for in advance (window.__EARLY__, scripts/web/build_static.mjs): fetch() gets
// them by itself, pictures are handed over here.
import * as THREE from 'three';

const AHEAD = 6;
const files = new WeakMap();   // <img> -> its file, until the texture is on the video card

// -> <img>, or null when the picture was not asked for in advance
export async function earlyPicture(url) {
  const file = await window.__EARLY__?.take(new URL(url, location.href))?.then((r) => r?.blob(), () => null);
  if (!file) return null;
  const img = new Image(), src = URL.createObjectURL(file);
  img.src = src;
  const ok = await new Promise((r) => { img.onload = () => r(true); img.onerror = () => r(false); });
  URL.revokeObjectURL(src);
  if (ok) files.set(img, file);
  return ok ? img : null;
}

export function installEarlyPictures() {
  if (!window.__EARLY__) return;
  const P = THREE.ImageLoader.prototype, load = P.load;
  P.load = function (url, onLoad, onProgress, onError) {
    const full = this.manager.resolveURL((this.path ?? '') + url);
    if (!window.__EARLY__.has(new URL(full, location.href))) return load.call(this, url, onLoad, onProgress, onError);
    this.manager.itemStart(full);
    earlyPicture(full).then((img) => { if (img) onLoad?.(img); else load.call(this, url, onLoad, onProgress, onError); this.manager.itemEnd(full); });
    return undefined;
  };
}

export async function uploadPictures(renderer, textures, step = () => {}) {
  const groups = new Map(), sent = (t) => renderer.properties.get(t).__version === t.version;
  for (const t of textures) { if (sent(t)) continue; const g = groups.get(t.source); if (g) g.push(t); else groups.set(t.source, [t]); }
  const list = [...groups], max = renderer.capabilities.maxTextureSize, ready = [];
  const decode = async ([source, ts]) => {
    const img = source.data, t = ts[0];
    if (!(img instanceof HTMLImageElement) || !(files.has(img) || img.src.startsWith(location.origin)) || Math.max(img.naturalWidth, img.naturalHeight) > max) return null;
    if (ts.some((o) => o.flipY !== t.flipY || o.premultiplyAlpha)) return null;
    try {
      const file = files.get(img) || await fetch(img.src).then((r) => (r.ok ? r.blob() : null));
      return file ? await createImageBitmap(file, { imageOrientation: t.flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null;
    } catch { return null; }   // then the slow way
  };
  let t0 = performance.now();
  for (let i = 0; i < list.length; i++) {
    for (let k = i; k < Math.min(list.length, i + AHEAD); k++) ready[k] ??= decode(list[k]);
    const [source, ts] = list[i], bmp = await ready[i], img = source.data;
    ready[i] = 0;
    if (bmp && bmp.width === img.naturalWidth && bmp.height === img.naturalHeight) source.data = bmp;
    for (const t of ts) renderer.initTexture(t);
    source.data = img;
    files.delete(img);
    bmp?.close();
    if (performance.now() - t0 > 30) { step((i + 1) / list.length); await new Promise((r) => { setTimeout(r, 0); }); t0 = performance.now(); }
  }
}
