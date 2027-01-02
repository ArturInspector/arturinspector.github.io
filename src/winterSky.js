import * as THREE from 'three';

// Cloudless winter sky as an equirect radiance map: deep blue zenith, pale smoky horizon, warm glow round a low sun,
// snow below the horizon (it lights the shaded walls from underneath). The sun disc itself is the directional light.
// grey: how far the map is pulled to neutral (walls and snow bounce most of the light in a yard, the eye adapts to the rest)
export function winterSky(sun, grey = 0) {
  const W = 1024, H = 512, a = new Uint16Array(W * H * 4), hf = THREE.DataUtils.toHalfFloat, mix = (p, q, t) => p + (q - p) * t, st = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = ((j + 0.5) / H - 0.5) * Math.PI, u = ((i + 0.5) / W - 0.5) * Math.PI * 2, y = Math.sin(v), c = Math.cos(v), x = Math.cos(u) * c, z = Math.sin(u) * c, d = Math.max(0, x * sun.x + y * sun.y + z * sun.z), o = (j * W + i) * 4, k = Math.max(0, y);
    let r, g, b;
    if (y >= 0) {
      const t = 1 - Math.exp(-k * 5.2), t2 = st(0.25, 1, k);
      r = mix(0.78, 0.100, t); g = mix(0.79, 0.310, t); b = mix(0.86, 0.86, t);
      r = mix(r, 0.035, t2 * 0.8); g = mix(g, 0.150, t2 * 0.8); b = mix(b, 0.56, t2 * 0.8);
      const w = Math.exp(-k * 9) * (0.35 + 0.65 * d); r += 0.42 * w; g += 0.20 * w; b -= 0.06 * w;
      const gl = d ** 24 * 0.9 + d ** 220 * 3.5; r += gl; g += gl * 0.82; b += gl * 0.55;
    } else { const t = st(0, -0.12, y) || Math.min(1, -y / 0.12); r = mix(0.76, 0.44, t); g = mix(0.77, 0.47, t); b = mix(0.84, 0.54, t); }   // white ground throws the light back up
    const l = r * 0.3 + g * 0.55 + b * 0.15; r = mix(r, l * 1.02, grey); g = mix(g, l, grey); b = mix(b, l * 0.99, grey);
    a[o] = hf(r); a[o + 1] = hf(g); a[o + 2] = hf(b); a[o + 3] = hf(1);
  }
  const t = new THREE.DataTexture(a, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true;
  return t;
}
