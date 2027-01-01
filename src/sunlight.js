import * as THREE from 'three';
import { LITE } from './phone.js';
import { thinShadow } from './phoneMem.js';

// Sunlight of the city: how strong the sky is against the sun, and sun shadows as far as the eye can see.
// Both ride on a second directional light that is never evaluated as a light. Its colour is the tint of the diffuse sky
// light (LOOK_CFG *.fill): reflections keep the full sky, while open shade gets as dark as it is outdoors.
// Its shadow map is the second cascade: HALF metres each way instead of 66 m round the player. The city stands still, so
// the map is drawn again only after STEP metres of travel, on a frame in which the near map rests. The lighting chunk
// evaluates light 0 only and takes its shadow from the near map, fading into the far one towards the edge of the box.
//   ?farsh=0  no second cascade
const HALF = 340, STEP = LITE ? 120 : 64, SIZE = LITE ? 1536 : 2048;   // phones: a smaller map, drawn half as often
export const farShadow = { on: false };

// Must run before the first material compiles. The text of getDirectionalLightInfo(...) stays: winterYard.js looks for it.
export function patchSunlight(cascade) {
  const C = THREE.ShaderChunk, src = C.lights_fragment_begin;
  const a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < a) { console.warn('farShadow: another three.js version, chunk not patched'); return; }
  // shadows of drifting clouds. No uniform reaches every material, so the far light carries it in its unused shadow strength:
  // whole part = drift in decimetres, fraction = how dark
  C.shadowmap_pars_fragment += `
float cloudHash( vec2 p ) { p = fract( mod( p, 32.0 ) * vec2( 0.1031, 0.1137 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x * 7.13 ); }
float cloudNoise( vec2 p ) { vec2 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( cloudHash( i ), cloudHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( cloudHash( i + vec2( 0.0, 1.0 ) ), cloudHash( i + 1.0 ), f.x ), f.y ); }
float cloudShade( vec2 p, float k ) { float a = fract( k ); if ( a < 0.02 ) return 1.0; p = ( p + vec2( floor( k ) * 0.1, floor( k ) * 0.05 ) ) / 256.0; return 1.0 - a * smoothstep( 0.50, 0.72, cloudNoise( p ) * 0.72 + cloudNoise( p * 2.0 + 7.0 ) * 0.28 ); }
`;
  const near = (i) => `getShadow( directionalShadowMap[ ${i} ], directionalLightShadows[ ${i} ].shadowMapSize, directionalLightShadows[ ${i} ].shadowIntensity, directionalLightShadows[ ${i} ].shadowBias, directionalLightShadows[ ${i} ].shadowRadius, vDirectionalShadowCoord[ ${i} ] )`;
  const bounce = new URLSearchParams(window.location.search).get('bounce') !== '0';
  // Up to here only lamps and headlights have been added. A lamp two metres from wet paint would burn a white hole in it.
  const soft = (v) => `${v} /= 1.0 + 0.55 * max( 0.0, max( ${v}.r, max( ${v}.g, ${v}.b ) ) - 0.35 );`;
  C.lights_fragment_begin = `${src.slice(0, a)}#if defined( RE_Direct ) && ( NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0 )
	${soft('reflectedLight.directSpecular')}
	#ifdef USE_CLEARCOAT
	${soft('clearcoatSpecularDirect')}
	#endif
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight = directionalLights[ 0 ];
	getDirectionalLightInfo( directionalLight, directLight );
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	if ( receiveShadow ) {
		#if NUM_DIR_LIGHT_SHADOWS > 1
		vec2 _edge = abs( vDirectionalShadowCoord[ 0 ].xy - 0.5 ) * 2.0;
		float _far = smoothstep( 0.84, 0.97, max( _edge.x, _edge.y ) ), _sh = 1.0;
		if ( _far < 1.0 ) _sh = ${near(0)};
		#ifdef SHADOWMAP_TYPE_PCF
		// one look instead of five: far off the soft edge is not seen, and this stands in every one of 250 shaders
		if ( _far > 0.0 ) { vec3 _q = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w; _q.z += directionalLightShadows[ 1 ].shadowBias; vec3 _in = abs( _q - 0.5 ); _sh = mix( _sh, max( _in.x, _in.y ) < 0.5 && _q.z <= 1.0 ? texture( directionalShadowMap[ 1 ], _q ) : 1.0, _far ); }
		#else
		if ( _far > 0.0 ) _sh = mix( _sh, ${near(1).replace(/directionalLightShadows\[ 1 \]\.shadowIntensity/, '1.0')}, _far );
		#endif
		#else
		float _sh = ${near(0)};
		#endif
		#ifdef CITY_LIGHT   // cityLight.js: beyond the last shadow map the sun of its map takes over
		{ vec4 _cs = vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS - 1 ]; vec3 _ce = abs( _cs.xyz / _cs.w - 0.5 ); _sh *= mix( 1.0, cityL.w, smoothstep( 0.455, 0.495, max( _ce.x, max( _ce.y, _ce.z ) ) ) ); }
		#endif
		#ifdef LEAF_LIGHT
		_sh = 0.30 + 0.70 * _sh;   // a crown is not a solid body: some light always gets through the leaves
		#endif
		#if NUM_DIR_LIGHT_SHADOWS > 1
		if ( _sh > 0.01 ) _sh *= cloudShade( (vec4( - vViewPosition, 0.0 ) * viewMatrix).xz + cameraPosition.xz, directionalLightShadows[ 1 ].shadowIntensity );
		#endif
		directLight.color *= _sh;
	}
	#endif
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
${bounce ? `#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_IndirectDiffuse )
	vec3 bouncedSun = vec3( 0.0 );
	{	// light thrown back by the sunlit ground, strongest near it, and by the sunlit fronts across the street
		vec3 _l = ( vec4( directionalLights[ 0 ].direction, 0.0 ) * viewMatrix ).xyz, _n = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz;
		float _h = max( 0.0, cameraPosition.y - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).y );
		float _g = max( _l.y, 0.0 ) * ( 0.5 - 0.5 * _n.y ) * 0.20 * mix( 0.45, 1.0, exp( - _h / 9.0 ) );
		float _w = max( 0.0, - dot( _n.xz, _l.xz ) ) * 0.055 * exp( - _h / 16.0 );
		bouncedSun = directionalLights[ 0 ].color * ( vec3( 1.0, 0.92, 0.80 ) * _g + vec3( 1.0, 0.94, 0.86 ) * _w );
		#ifdef CITY_LIGHT   // near by the city map knows better what comes back off the ground and the walls
		vec2 _cd = abs( ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xz + cameraPosition.xz - uCity.xy );
		bouncedSun *= max( 1.0 - uCity.z, smoothstep( 378.0, 448.0, max( _cd.x, _cd.y ) ) );
		#endif
	}
#endif
` : ''}${src.slice(b)}`;
  C.lights_fragment_maps = C.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );',
    `iblIrradiance += getIBLIrradiance( geometryNormal )
			#if NUM_DIR_LIGHTS > 1
			* directionalLights[ 1 ].color
			#endif
			;`);
  if (bounce) C.lights_fragment_end = C.lights_fragment_end.replace('RE_IndirectDiffuse( irradiance,', `
	#if NUM_DIR_LIGHTS > 0
	irradiance += bouncedSun;
	#endif
	RE_IndirectDiffuse( irradiance,`);
  farShadow.on = cascade && new URLSearchParams(window.location.search).get('farsh') !== '0';
}

// what casts into the far map on top of the usual casters: distant levels of detail that carry no shadow of their own
const EXTRA = /^(?:Layout|Up|Context|Bare)?Tree(?:s|Far)?\d*_L\d|^Typical_.*_L[12]|^(?:Walls|Roofs)_|^PrivateHouses|^PubFar/;
const SKIP = /^(?:Parked|Fleet|UpCar|Traffic|Peds|WheelCabs)/;   // cars carry their own soft patch

export class SunExtra {
  constructor(look) {
    this.look = look;
    const l = this.light = new THREE.DirectionalLight(0xffffff, 1);
    l.castShadow = this.active = farShadow.on;
    const s = l.shadow, c = s.camera;
    s.mapSize.set(SIZE, SIZE); s.radius = 1.4; s.bias = -0.00025; s.normalBias = 0.45;
    s.autoUpdate = false; s.needsUpdate = true;
    c.left = c.bottom = -HALF; c.right = c.top = HALF; c.near = 10; c.far = 2000;
    if (LITE) thinShadow(THREE, s);
    look.scene.add(l, l.target);
    this.reset();
  }

  fill(rgb) { this.light.color.setRGB(...rgb); }

  // k: how dark the shadow of a cloud is, 0 = none
  drift(k) { this.light.shadow.intensity = (Math.floor(performance.now() * 0.055) % 163840) + Math.min(0.9, k); }

  reset() { this.x = this.z = 1e9; this.due = true; }

  follow(x, z, dir) {
    if (Math.max(Math.abs(x - this.x), Math.abs(z - this.z)) > STEP) { this.x = Math.round(x / 16) * 16; this.z = Math.round(z / 16) * 16; this.due = true; }
    if (!this.due) return;
    this.dir = dir;
  }

  // before the frame: true when the far map is drawn in it
  begin() {
    if (!this.active || !this.due || !this.dir) return false;
    this.due = false;
    const { light: l, dir: d } = this;
    l.target.position.set(this.x, 0, this.z); l.target.updateMatrixWorld();
    l.position.set(this.x + d.x * 1000, d.y * 1000, this.z + d.z * 1000); l.updateMatrixWorld();
    const on = this.lent = [], off = this.held = [];
    this.look.scene.traverseVisible((o) => {
      if (!o.isMesh) return;
      if (o.castShadow) { if (SKIP.test(o.name)) { off.push(o); o.castShadow = false; } return; }
      if (!EXTRA.test(o.name)) return;
      const m = o.material;
      if (m.transparent) return;
      if (!o.customDepthMaterial && this.leaf && /foliage/.test(m.customProgramCacheKey?.() || '')) o.customDepthMaterial = this.leaf;
      o.castShadow = true; on.push(o);
    });
    l.shadow.needsUpdate = true;
    return true;
  }

  end() {
    for (const o of this.lent || []) o.castShadow = false;   // shadowCache.js may have ended it already
    for (const o of this.held || []) o.castShadow = true;
    this.lent = this.held = null;
  }
}
