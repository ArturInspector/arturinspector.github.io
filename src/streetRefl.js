import * as THREE from 'three';

// The sky picture has nothing on the horizon, a street has: houses and trees cover it to some ten degrees up, the road
// lies below. Without them every car door, shop window and strip of asphalt far away mirrors bright bare sky.
// The outline is made of whole waves round the horizon (no seam) and slides with the point it is seen from.
export const STREET_GLSL = /* glsl */ `
vec3 streetRefl( vec3 sky, vec3 r, float rough, vec3 wp ) {
	float a = atan( r.z, r.x ), soft = 0.018 + 0.55 * rough * rough;
	float s1 = sin( a * 7.0 + wp.x * 0.13 - wp.z * 0.09 ), s2 = sin( a * 17.0 - wp.x * 0.21 + wp.z * 0.17 ), s3 = sin( a * 43.0 + wp.x * 0.4 + wp.z * 0.3 );
	float top = 0.17 + 0.065 * s1 + 0.04 * s2 + 0.012 * s3;
	float cover = 1.0 - smoothstep( top - soft, top + soft, r.y );
	vec3 side = mix( vec3( 0.17, 0.205, 0.12 ), vec3( 0.50, 0.46, 0.41 ), smoothstep( -0.2, 0.3, s1 + 0.5 * s2 ) );
	vec3 road = vec3( 0.40, 0.38, 0.35 );
	return sky * mix( vec3( 1.0 ), mix( road, side, smoothstep( - 0.03 - soft, 0.02 + soft, r.y ) ), cover );
}
`;

// Must run before the first material compiles
export function patchStreet() {
  const C = THREE.ShaderChunk, src = C.envmap_physical_pars_fragment;
  const at = 'return envMapColor.rgb * envMapIntensity;', fn = src.indexOf('vec3 getIBLRadiance'), i = src.indexOf(at, fn), g = src.lastIndexOf('vec3 getIBLIrradiance', fn);
  if (fn < 0 || i < 0 || g < 0) { console.warn('streetRefl: another three.js version, chunk not patched'); return; }
  C.envmap_physical_pars_fragment = `${src.slice(0, g)}${STREET_GLSL}
	${src.slice(g, i)}#ifdef STANDARD
			envMapColor.rgb = streetRefl( envMapColor.rgb, reflectVec, roughness, cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz );
			#endif
			${at}${src.slice(i + at.length)}`;
}
