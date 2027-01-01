import * as THREE from 'three';

// The beam of a dipped headlamp instead of the round cone of three.js: dark above a level edge, brightest right under it, the edge climbs towards the
// kerb on the right so that the pavement and the signs are seen, a wide weak fan at the sides. The only spot lights of the city are the two lamps of
// what the player rides, so the shape is the same for every spot light. Worked out from the angles, no texture and no shadow map.
export function patchHeadlamps() {
  const C = THREE.ShaderChunk, at = 'float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );';
  if (!C.lights_pars_begin.includes(at)) { console.warn('headlamp: three.js has changed'); return; }
  C.lights_pars_begin = C.lights_pars_begin.replace(at, `float spotAttenuation = 0.0;
		if ( angleCos > spotLight.coneCos && spotLight.color.g > 0.0 ) {
			vec3 lampR = normalize( cross( - spotLight.direction, viewMatrix[ 1 ].xyz ) ), lampU = cross( lampR, - spotLight.direction );
			vec2 a = - vec2( dot( light.direction, lampR ), dot( light.direction, lampU ) ) / angleCos;
			float under = 0.017 + 0.16 * clamp( a.x - 0.012, 0.0, 0.11 ) - a.y, side = a.x * a.x;
			float edge = smoothstep( - 0.007, 0.012, under );
			under = max( under, 0.0 );
			spotAttenuation = ( edge * ( 3.4 * exp( - under * 15.0 - side * 17.0 ) + 1.05 * exp( - under * 3.6 - side * 2.1 ) ) + 0.05 * exp( - side * 4.0 - max( a.y, 0.0 ) * 5.0 ) )
				* smoothstep( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		}`);
  evenHeadlamps();
}
// The road takes the light at a grazing angle and is black, a car ahead stands square to it and is white: the eye evens that out, so does this.
// cheapPixel.js writes the loop over the spot lights anew and this line goes with the old one, so main.js calls it once more after that.
export function evenHeadlamps() {
  const C = THREE.ShaderChunk, line = 'directLight.color /= 1.0 + 8.0 * clamp( dot( geometryNormal, directLight.direction ), 0.0, 1.0 );';
  if (C.lights_fragment_begin.includes(line)) return;
  const to = ['getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLights[ i ], geometryPosition, directLight );'].find((t) => C.lights_fragment_begin.includes(t));
  if (!to) { console.warn('headlamp: three.js has changed the loop of the spot lights'); return; }
  C.lights_fragment_begin = C.lights_fragment_begin.replace(to, `${to}
		directLight.color /= 1.0 + 8.0 * clamp( dot( geometryNormal, directLight.direction ), 0.0, 1.0 );`);
}
patchHeadlamps();

const WARM = new THREE.Color(1.0, 0.80, 0.55), COOL = new THREE.Color(1.0, 0.97, 0.92), OLD = new Set(['nexia', 'p930', 'mustang', 'scooter', 'ybr']);
export const lampColor = (name) => (OLD.has(name) ? WARM : COOL);      // halogen or light diodes
