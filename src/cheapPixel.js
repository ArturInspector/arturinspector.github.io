import * as THREE from 'three';

export const steadyLamps = { on: false };   // the lamps of the evening are in the scene from the start

// The same picture for less work per pixel. Call before the first material compiles.
// three.js runs the whole reflection formula for every lamp at every pixel, also where its light does not reach: of the ten street
// lamps around the player a pixel is lit by one or two.
export function skipFarLamps() {
  const C = THREE.ShaderChunk;
  // A real loop instead of three.js writing the reflection formula out once per lamp: a shader is as quick to build with twelve lamps as
  // with one. So the lamps are there all day, dark (lamps by day cost one question each), and the evening finds every shader ready:
  // a changed number of lights makes three.js build all of them anew, that stopped the first evening for seconds. No lamp here casts shadows.
  for (const [kind, one] of [['POINT', 'Point'], ['SPOT', 'Spot']]) {
    const part = new RegExp(`(#if \\( NUM_${kind}_LIGHTS > 0 \\) && defined\\( RE_Direct \\))[\\s\\S]*?#pragma unroll_loop_end\\s*#endif`);
    if (!part.test(C.lights_fragment_begin)) { console.warn('cheapPixel: three.js has changed', kind); return; }
    C.lights_fragment_begin = C.lights_fragment_begin.replace(part, `$1
	for ( int i = 0; i < NUM_${kind}_LIGHTS; i ++ ) {
		if ( ${one.toLowerCase()}Lights[ i ].color == vec3( 0.0 ) ) continue;
		get${one}LightInfo( ${one.toLowerCase()}Lights[ i ], geometryPosition, directLight );
		if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
#endif`);
  }
  steadyLamps.on = true;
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
