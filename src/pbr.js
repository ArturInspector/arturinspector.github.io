// CC0 PBR surface sets from web-three/assets/materials (ambientCG, Poly Haven; see assets/CREDITS.md).
// Each set: albedo.webp (sRGB), normal.webp (OpenGL), orm.webp (AO, roughness, metal). ?pbr=0 turns them off.
import { earlyPicture } from './pictures.js';
import * as THREE from 'three';
import { FX_CFG } from './config.js';
import { LITE } from './phoneMem.js';

const BASE = '/web-assets/materials/';

function loadImage(file) {
  const url = THREE.DefaultLoadingManager.resolveURL(file);   // phones have smaller copies (main.js)
  return earlyPicture(url).then((early) => early || new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  }));
}

function setupRepeat(tex, srgb, aniso) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

// One set as three plain repeat textures. Missing files resolve to null (the shaders keep their old path).
async function loadSet(name, aniso, maps = ['albedo', 'normal', 'orm']) {
  const out = {};
  await Promise.all(maps.map(async (m) => {
    const img = await loadImage(`${BASE}${name}/${m}.webp`);
    out[m] = img ? setupRepeat(new THREE.Texture(img), m === 'albedo', aniso) : null;
  }));
  return out;
}

// Several sets of one map kind stacked into a sampler2DArray (same 1K size), rows flipped so v grows upward.
const loadArray = (names, map, aniso) => loadLayers(names.map((n) => `${n}/${map}`), aniso, map === 'albedo');
export async function loadLayers(files, aniso, srgb = false) {
  const imgs = await Promise.all(files.map((n) => loadImage(`${BASE}${n}.webp`)));
  if (imgs.some((i) => !i)) return null;
  const w = imgs[0].width, h = imgs[0].height;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(w * h * 4 * imgs.length);
  imgs.forEach((img, i) => {
    ctx.setTransform(1, 0, 0, -1, 0, h);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    data.set(ctx.getImageData(0, 0, w, h).data, i * w * h * 4);
  });
  const tex = new THREE.DataArrayTexture(data, w, h, imgs.length);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  setupRepeat(tex, srgb, aniso);
  if (LITE) tex.onUpdate = () => { tex.onUpdate = null; tex.image.data = null; };
  return tex;
}

export const FACADE_LAYERS = ['plaster_painted', 'brick_red', 'concrete_panel', 'granite_tile'];

// Everything builder.js needs; null when ?pbr=0 or the files are missing.
export async function loadPbrPack(aniso = 8) {
  if (!FX_CFG.pbr) return null;
  let meta = {};
  try { meta = await (await fetch(`${BASE}materials.json`)).json(); } catch { return null; }
  const [asph, grass, curb, fAlb, fNrm, fOrm] = await Promise.all([
    loadSet('asphalt_cracked', aniso),
    loadSet('grass_lawn', aniso, ['albedo']),
    loadSet('curb_concrete', aniso),
    loadArray(FACADE_LAYERS, 'albedo', aniso),
    loadArray(FACADE_LAYERS, 'normal', aniso),
    loadArray(FACADE_LAYERS, 'orm', aniso),
  ]);
  const mean = (n) => new THREE.Vector3(...(meta[n]?.mean_linear || [0.5, 0.5, 0.5]));
  const size = (n) => meta[n]?.size_m || 2.0;
  return {
    asphalt: asph.albedo && asph.normal ? { ...asph, mean: mean('asphalt_cracked'), size: size('asphalt_cracked') } : null,
    grass: grass.albedo ? { ...grass, mean: mean('grass_lawn'), size: size('grass_lawn') } : null,
    curb: curb.albedo && curb.normal && curb.orm ? { ...curb, mean: mean('curb_concrete'), size: size('curb_concrete') } : null,
    facade: fAlb && fNrm && fOrm ? {
      albedo: fAlb, normal: fNrm, orm: fOrm,
      means: FACADE_LAYERS.map(mean),
      sizes: new THREE.Vector4(...FACADE_LAYERS.map(size)),
    } : null,
  };
}
