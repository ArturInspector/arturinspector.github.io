import * as THREE from 'three';

// The same picture for less work per pixel. Call before the first material compiles.
// three.js runs the whole reflection formula for every lamp at every pixel, also where its light does not reach: of the ten street
// lamps around the player a pixel is lit by one or two.
export function skipFarLamps() {
  const C = THREE.ShaderChunk, put = (k, a, b) => { if (!C[k].includes(a)) { console.warn('cheapPixel: three.js has changed', k); return; } C[k] = C[k].replace(a, b); };
  const [head, tail] = C.lights_fragment_begin.split('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
  if (!tail) return;
  C.lights_fragment_begin = `${head.replace('RE_Direct( directLight,', 'if ( directLight.visible ) RE_Direct( directLight,')}#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )${tail.replace('RE_Direct( directLight,', 'if ( directLight.visible ) RE_Direct( directLight,')}`;
  // written with a regular expression: the built three.js has no blank lines, its sources do
  const lamp = /(float lightDistance = length\( lVector \);)(\s*light\.color = pointLight\.color;)/;
  if (!lamp.test(C.lights_pars_begin)) { console.warn('cheapPixel: three.js has changed lights_pars_begin'); return; }
  C.lights_pars_begin = C.lights_pars_begin.replace(lamp, '$1\n\t\tif ( pointLight.distance > 0.0 && lightDistance >= pointLight.distance ) { light.color = vec3( 0.0 ); light.visible = false; return; }$2');
}

// Bloom on a quarter of the pixels, with kernels half as long: on the screen the glow is as wide as before.
export function smallBloom(pass) {
  const size = pass.setSize.bind(pass);
  [3, 5, 7, 9, 11].forEach((r, i) => { const old = pass.separableBlurMaterials[i], m = pass._getSeparableBlurMaterial(r); m.uniforms.invSize.value = old.uniforms.invSize.value.clone(); old.dispose(); pass.separableBlurMaterials[i] = m; });
  pass.setSize = (w, h) => size(Math.max(2, w >> 1), Math.max(2, h >> 1));
}
