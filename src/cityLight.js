// Light that knows the city. For every square metre around the camera, at four heights, the video card works out how much sky is
// open, how much sun comes back off the ground and off the walls, and whether the sun itself gets there. All lit materials
// read it: houses, asphalt, crowns, cars and people. It fills in what a frame cannot trace: dark arches and blue shade under
// the trees, warm light on a wall opposite a sunny one, and shadows of houses and trees beyond the shadow map (66 m).
//   patchCityLight()   before the first material compiles
//   new CityLight()    after the city is built; update() every frame works out the squares that came into reach, one at a time
import * as THREE from 'three';
import { LampTiles, LAMP_LIGHT, lampPars } from './lampLight.js';

const CROWNS = 256;                                                  // side of a square of trees, metres
// phones get a smaller map of 2 m a texel, both bounces in one layer, and a tile now and then: a sixteenth of the memory, a quarter of the work a tile
const SMALL = typeof location !== 'undefined' && /[?&]lite=1/.test(location.search);
const N = SMALL ? 512 : 1024, T = 64, M = SMALL ? 2 : 1, TX = T / M, RING = N / T, PAD = 64, SRC = SMALL ? 128 : 256;      // side of the map and of a tile in metres, metres a texel, texels a tile, tiles across, margin seen round a tile, its height picture
const LAYERS = SMALL ? 3 : 4, SUN = LAYERS - 1;                        // sky, bounce (ground, walls), sun
export const LAMPS = typeof location !== 'undefined' && !/[?&](lampmap|citylight)=0/.test(location.search);      // two more layers: the lamps of the evening (src/lampLight.js)
const LEVELS = [0.5, 4, 10, 20], REACH = (RING / 2 - 1) * T;         // metres above the ground; where the map is surely ready
const same = (o) => { o.clone = () => o; return o; };                // three.js clones the uniforms of every material: these stay one object

const map = new THREE.WebGLArrayRenderTarget(N / M, N / M, LAYERS + (LAMPS ? 2 : 0), { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false });
map.texture.isRenderTargetTexture = false;                            // else cloneUniforms() drops it
same(map.texture);
export const cityUniforms = { cityTex: { value: map.texture }, uCity: { value: same(new THREE.Vector4(0, 0, 0, 1)) }, uLampK: { value: same(new THREE.Vector4(0, 0, 0, 0)) } };   // x, z of the camera, strength, bounce

export const cityOn = { yes: false, small: SMALL };   // for look.js, before the map itself is there

export function patchCityLight() {
  const C = THREE.ShaderChunk; cityOn.yes = true;
  for (const k of ['standard', 'physical', 'lambert', 'phong']) Object.assign(THREE.ShaderLib[k].uniforms, cityUniforms);
  C.lights_pars_begin += `
#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )
#define CITY_LIGHT
uniform highp sampler2DArray cityTex;
uniform vec4 uCity;
// x: open sky against what the normal alone would tell, y: light off the ground, z: light off the walls, w: sun
vec4 cityLight( vec3 view, vec3 n ) {
  if ( uCity.z <= 0.0 ) return vec4( 1.0, 0.0, 0.0, 1.0 );
  vec3 p = cameraPosition + view * mat3( viewMatrix ), w = n * mat3( viewMatrix );
  vec2 d = abs( p.xz - uCity.xy );
  float f = uCity.z * ( 1.0 - smoothstep( ${(REACH - 70).toFixed(1)}, ${REACH.toFixed(1)}, max( d.x, d.y ) ) ) * ( 1.0 - smoothstep( 24.0, 46.0, p.y ) );
  if ( f <= 0.0 ) return vec4( 1.0, 0.0, 0.0, 1.0 );
  vec2 q = ( p.xz + w.xz * 1.5 ) / ${N.toFixed(1)};
  vec3 a = clamp( ( vec3( p.y ) - vec3( ${LEVELS.slice(0, 3).map((v) => v.toFixed(1)).join(', ')} ) ) / vec3( ${[0, 1, 2].map((i) => (LEVELS[i + 1] - LEVELS[i]).toFixed(1)).join(', ')} ), 0.0, 1.0 );
  vec4 h = vec4( 1.0 - a.x, a.x - a.y, a.y - a.z, a.z );
  ${SMALL ? `vec4 r = vec4( dot( texture( cityTex, vec3( q, 0.0 ) ), h ), 0.0, dot( texture( cityTex, vec3( q, 1.0 ) ), h ) * ( 1.0 - 0.5 * max( w.y, 0.0 ) ), dot( texture( cityTex, vec3( q, 2.0 ) ), h ) );`
    : 'vec4 r = vec4( dot( texture( cityTex, vec3( q, 0.0 ) ), h ), dot( texture( cityTex, vec3( q, 1.0 ) ), h ), dot( texture( cityTex, vec3( q, 2.0 ) ), h ), dot( texture( cityTex, vec3( q, 3.0 ) ), h ) );'}
  float up = smoothstep( 0.0, 0.9, w.y );
  r.x = clamp( r.x / mix( 0.56, 0.96, up ), 0.10, 1.12 );            // half of the sky of a wall is taken by its own house
  r.y *= 0.5 - 0.5 * w.y;
  return mix( vec4( 1.0, 0.0, 0.0, 1.0 ), r, f );
}
${LAMPS ? lampPars(N, LAYERS, REACH) : ''}#endif
`;
  let b = C.lights_fragment_begin;
  b = b.replace('IncidentLight directLight;', `#ifdef CITY_LIGHT\n\tvec4 cityL = cityLight( - vViewPosition, geometryNormal );\n#endif\nIncidentLight directLight;${LAMPS ? LAMP_LIGHT : ''}`);
  // beyond the shadow map the sun of the city map takes over
  const at = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (!b.includes(at) || !b.includes('cityL')) { console.warn('cityLight: three.js has changed'); return; }
  if (!b.includes('CITY_LIGHT   // cityLight.js')) b = b.replace(at, `${at}   // sunlight.js brings this line itself
		#if defined( CITY_LIGHT ) && defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		{ vec3 cs = abs( vDirectionalShadowCoord[ i ].xyz / vDirectionalShadowCoord[ i ].w - 0.5 ); directLight.color *= mix( 1.0, cityL.w, smoothstep( 0.455, 0.495, max( cs.x, max( cs.y, cs.z ) ) ) ); }
		#endif`);
  C.lights_fragment_begin = b;
  C.aomap_fragment = `${C.aomap_fragment}
#ifdef CITY_LIGHT
	reflectedLight.indirectDiffuse *= cityL.x;
	#ifdef STANDARD
		reflectedLight.indirectSpecular *= mix( 0.25, 1.0, clamp( cityL.x, 0.0, 1.0 ) );
	#endif
	#if NUM_DIR_LIGHTS > 0
		reflectedLight.indirectDiffuse += directionalLights[ 0 ].color * diffuseColor.rgb * uCity.w * ( cityL.y * vec3( 1.04, 1.0, 0.90 ) + cityL.z * vec3( 1.06, 1.0, 0.86 ) );
	#endif
#endif
`;
}

const VERT = 'out vec2 vUv; void main() { vUv = vec2( ( gl_VertexID << 1 ) & 2, gl_VertexID & 2 ); gl_Position = vec4( vUv * 2.0 - 1.0, 0.0, 1.0 ); }';
const HEAD = `precision highp float; precision highp int; in vec2 vUv;
uniform sampler2D tH; uniform vec4 uSrc; uniform vec3 uSun; uniform float uLeaf; const vec4 LV = vec4( ${LEVELS.map((v) => v.toFixed(1)).join(', ')} );
vec3 at( vec2 p ) { return textureLod( tH, ( p - uSrc.xy ) * uSrc.z, 0.0 ).rgb; }
float leaves( vec3 t, float y, float ds ) { return y < t.g && y > 64.0 - t.b ? exp( - 0.26 * uLeaf * ds ) : 1.0; }
`;
const raw = (frag, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false });

export class CityLight {
  // polys: { ring, base, top }; trees: [x, z, radius, height, bottom of the crown]
  constructor(renderer, polys, trees) {
    this.r = renderer; this.have = new Array(RING * RING).fill(''); this.sun = new THREE.Vector3(); this.stats = { tiles: 0 };
    const near = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };
    this.src = new THREE.WebGLRenderTarget(SRC, SRC, { ...near, type: THREE.HalfFloatType });
    this.lit = new THREE.WebGLRenderTarget(SRC, SRC, near);
    this.rays = new THREE.WebGLRenderTarget(TX + 2, TX + 2, { ...near, count: 3, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    this.uSrc = { value: new THREE.Vector4() }; this.uTile = { value: new THREE.Vector4() }; this.uSun = { value: this.sun }; this.uLayer = { value: 0 };
    this._shapes(polys, trees);
    this.uLeaf = { value: 1 };                                        // 1 full crowns, 0.2 bare ones
    const u = { tH: { value: this.src.texture }, uSrc: this.uSrc, uSun: this.uSun, uTile: this.uTile, uLeaf: this.uLeaf };
    this.mLit = raw(`out vec4 o;
void main() {
  vec2 p = uSrc.xy + vUv / uSrc.z; vec2 dir = normalize( uSun.xz ); float k = uSun.y / max( length( uSun.xz ), 0.05 ); vec4 res = vec4( 1.0 );
  for ( int j = 0; j < 4; j ++ ) {
    float tr = at( p ).r > LV[ j ] ? 0.0 : 1.0, s = 0.5, ds = 0.7;
    for ( int i = 0; i < 30 && tr > 0.02; i ++ ) { s += ds; float y = LV[ j ] + s * k; if ( y > 62.0 ) break; vec3 t = at( p + dir * s ); if ( y < t.r ) { tr = 0.0; break; } tr *= leaves( t, y, ds / uSun_len() ); ds *= 1.075; }
    res[ j ] = tr;
  }
  o = res;
}`.replace('uSun_len()', 'max( length( uSun.xz ), 0.2 )'), u);
    this.mRays = raw(`uniform sampler2D tL; uniform vec4 uTile;
layout( location = 0 ) out vec4 oSky; layout( location = 1 ) out vec4 oLow; layout( location = 2 ) out vec4 oWall;
float lit( vec2 p, float y ) { vec4 l = textureLod( tL, ( p - uSrc.xy ) * uSrc.z, 0.0 ); vec3 a = clamp( ( vec3( y ) - LV.xyz ) / ( LV.yzw - LV.xyz ), 0.0, 1.0 ); return dot( l, vec4( 1.0 - a.x, a.x - a.y, a.y - a.z, a.z ) ); }
void main() {
  ivec2 ip = ivec2( gl_FragCoord.xy ); vec2 p0 = uTile.xy + ( vec2( ip ) - 0.5 ) * ${M.toFixed(1)};
  float turn = ( float( ( ip.x & 1 ) + 2 * ( ip.y & 1 ) ) + 0.5 ) * 0.25 * 0.6981;
  vec2 sunH = uSun.xz / max( length( uSun ), 0.01 ); vec4 rSky = vec4( 0.5 ), rLow = vec4( 0.0 ), rWall = vec4( 0.0 );
  for ( int j = 0; j < 4; j ++ ) {
    float h = LV[ j ]; vec2 p = p0;
    if ( at( p ).r > h ) {                                        // inside a house: take the nearest place outside, so that nothing dark leaks through a wall
      bool ok = false;
      for ( int i = 0; i < 24 && ! ok; i ++ ) { float a = float( i & 7 ) * 0.7854, r = 1.2 * float( i / 8 + 1 ); vec2 c = p0 + r * vec2( cos( a ), sin( a ) ); if ( at( c ).r <= h ) { p = c; ok = true; } }
      if ( ! ok ) continue;
    }
    vec3 wUp = j == 0 ? vec3( 0.17, 0.42, 0.41 ) : vec3( 0.32, 0.41, 0.27 );
    float sky = 0.0, wall = 0.0, low = 0.0;
    for ( int a = 0; a < 9; a ++ ) {
      float az = float( a ) * 0.6981 + turn; vec2 d = vec2( cos( az ), sin( az ) );
      for ( int e = 0; e < 3; e ++ ) {
        float k = e == 0 ? 0.21 : e == 1 ? 0.75 : 2.3, tr = 1.0, s = 0.35, ds = 0.9; vec2 q0 = p;
        for ( int i = 0; i < 9; i ++ ) {
          s += ds; float y = h + s * k; if ( y > 62.0 ) break;
          vec2 q = p + d * s; vec3 t = at( q );
          if ( y < t.r ) { if ( s > 2.4 ) wall += wUp[ e ] * tr * lit( q0, y ) * max( 0.0, dot( - d, sunH ) + 0.08 ) * 0.34; tr = 0.0; break; }
          tr *= leaves( t, y, min( ds, 6.0 ) * sqrt( 1.0 + k * k ) ); q0 = q; ds *= 1.55;
        }
        sky += wUp[ e ] * tr;
      }
      // down to the ground
      for ( int e = 0; e < 2; e ++ ) { float s = h * ( e == 0 ? 0.55 : 2.1 ) + 0.4; vec2 q = p + d * s; float free = at( p + d * s * 0.5 ).r > h * 0.5 || at( q ).r > 0.5 ? 0.0 : 1.0; low += free * lit( q, 0.5 ) * uSun.y * 0.17 * 0.5; }
    }
    rSky[ j ] = sky / 9.0; rWall[ j ] = wall / 9.0 * 2.0; rLow[ j ] = low / 9.0 * 2.0;      // light is kept doubled: more steps for the dark end
  }
  oSky = rSky; oLow = ${SMALL ? 'rLow * 0.5 + rWall' : 'rLow'}; oWall = rWall;
}`, { ...u, tL: { value: this.lit.texture } });
    const copy = (n) => raw(`uniform sampler2D tR; uniform vec4 uTile; uniform int uLayer; out vec4 o;
void main() { ivec2 c = ivec2( vUv * ${TX.toFixed(1)} ) + 1;
  if ( uLayer == ${SUN} ) { o = textureLod( tH, ( uTile.xy + vUv * ${T.toFixed(1)} - uSrc.xy ) * uSrc.z, 0.0 ); return; }
  o = vec4( 0.0 ); for ( int y = - 1; y < 2; y ++ ) for ( int x = - 1; x < 2; x ++ ) o += texelFetch( tR, c + ivec2( x, y ), 0 ) * float( ( 2 - abs( x ) ) * ( 2 - abs( y ) ) ) / 16.0; }`,
    { ...u, tH: { value: n < SUN ? null : this.lit.texture }, tR: { value: this.rays.textures[Math.min(n, 2)] }, uLayer: { value: n } });
    this.mCopy = Array.from({ length: LAYERS }, (_, n) => copy(n));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.tri = new THREE.Mesh(g, this.mLit); this.tri.frustumCulled = false; this.quad = new THREE.Scene(); this.quad.add(this.tri); this.quad.matrixWorldAutoUpdate = false;
    renderer.initRenderTarget(map);
    this.lamps = LAMPS ? new LampTiles({ map, first: LAYERS, T, TX, M, RING, raw, u, city: this }) : null;
  }

  // roofs and crowns seen from above, highest wins
  _shapes(polys, trees) {
    const P = [], I = [];
    for (const { ring, base, top } of polys) {
      if (top - (base || 0) < 2 || (base || 0) > 3 || ring.length < 3) continue;
      const v = ring.map((p) => new THREE.Vector2(p[0], p[1])), b = P.length / 3; if (v[0].distanceTo(v[v.length - 1]) < 1e-3) v.pop();
      let f; try { f = THREE.ShapeUtils.triangulateShape(v, []); } catch { continue; }
      for (const p of v) P.push(p.x, top, p.y); for (const t of f) I.push(b + t[0], b + t[1], b + t[2]);
    }
    const max = { depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, glslVersion: THREE.GLSL3 };
    const vp = 'precision highp float; uniform vec4 uSrc; ', pos = (p) => `gl_Position = vec4( ( ${p} - uSrc.xy ) * uSrc.z * 2.0 - 1.0, 0.0, 1.0 );`;
    const roofs = new THREE.BufferGeometry(); roofs.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); roofs.setIndex(I);
    const mr = new THREE.RawShaderMaterial({ ...max, uniforms: { uSrc: this.uSrc }, vertexShader: `${vp}in vec3 position; out float vT; void main() { vT = position.y; ${pos('position.xz')} }`, fragmentShader: 'precision highp float; in float vT; out vec4 o; void main() { o = vec4( vT, 0.0, 0.0, 1.0 ); }' });
    const square = new THREE.BufferGeometry(); square.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); square.setIndex([0, 1, 2, 0, 2, 3]);
    const mc = new THREE.RawShaderMaterial({ ...max, uniforms: { uSrc: this.uSrc }, vertexShader: `${vp}in vec3 position; in vec4 aT; in float aB; out vec2 vQ; out vec2 vH; void main() { vQ = position.xy; vH = vec2( aB, aT.w ); ${pos('( aT.xy + position.xy * aT.z )')} }`,
      fragmentShader: 'precision highp float; in vec2 vQ; in vec2 vH; out vec4 o; void main() { float r = dot( vQ, vQ ); if ( r > 1.0 ) discard; float e = sqrt( 1.0 - r ) * ( vH.y - vH.x ) * 0.5, m = ( vH.x + vH.y ) * 0.5; o = vec4( 0.0, m + e, 64.0 - m + e, 1.0 ); }' });
    this.shapes = new THREE.Scene(); const put = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.shapes.add(o); return o; };
    put(roofs, mr);
    // 100 000 crowns: a tile draws those of the squares it touches and no others
    const by = new Map(); this.crowns = new Map(); this.near = [];
    for (const t of trees) { const k = `${Math.floor(t[0] / CROWNS)},${Math.floor(t[1] / CROWNS)}`; if (by.has(k)) by.get(k).push(t); else by.set(k, [t]); }
    for (const [k, l] of by) {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', square.attributes.position); g.setIndex(square.index); g.instanceCount = l.length;
      g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap((t) => [t[0], t[1], t[2], t[3]])), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(l.map((t) => t[4])), 1));
      const o = put(g, mc); o.visible = false; this.crowns.set(k, o);
    }
    this.stats.roofs = I.length / 3; this.stats.trees = trees.length;
  }

  _tile(ix, iz) {
    const r = this.r, draw = (mat, rt, layer) => { this.tri.material = mat; r.setRenderTarget(rt, layer); r.render(this.quad, this.cam); };
    this._heights(ix, iz);
    draw(this.mLit, this.lit); draw(this.mRays, this.rays);
    const m = (v) => ((v % RING) + RING) % RING; map.viewport.set(m(ix) * TX, m(iz) * TX, TX, TX); map.scissor.copy(map.viewport); map.scissorTest = true;
    for (let i = 0; i < LAYERS; i++) draw(this.mCopy[i], map, i);
    this.stats.tiles++;
  }

  // the picture of roofs and crowns round a tile
  _heights(ix, iz) {
    const r = this.r;
    this.uTile.value.set(ix * T, iz * T, T, 0); this.uSrc.value.set(ix * T - PAD, iz * T - PAD, 1 / (T + 2 * PAD), 0);
    for (const o of this.near) o.visible = false;
    this.near = []; const c = (v) => Math.floor(v / CROWNS), x0 = ix * T - PAD - 12, z0 = iz * T - PAD - 12, w = T + 2 * PAD + 24;      // 12 m: the widest crown
    for (let a = c(x0); a <= c(x0 + w); a++) for (let b = c(z0); b <= c(z0 + w); b++) { const o = this.crowns.get(`${a},${b}`); if (o) { o.visible = true; this.near.push(o); } }
    r.setRenderTarget(this.src); r.clear(); r.render(this.shapes, this.cam);
  }

  // n: how many squares to work out now
  update(x, z, sun, n = 1, leaf = this.uLeaf.value) {
    const U = cityUniforms.uCity.value; U.x = x; U.y = z;
    if (leaf !== this.uLeaf.value) { this.uLeaf.value = leaf; this.v = (this.v || 0) + 1; }
    if (this.sun.angleTo(sun) > 0.03 || !this.sun.lengthSq()) { this.sun.copy(sun).normalize(); this.v = (this.v || 0) + 1; }
    const cx = Math.floor(x / T), cz = Math.floor(z / T), H = RING / 2;
    const key = `${Math.round(x / T)},${Math.round(z / T)},${this.v}`; if (key === this.done) return 0;
    const todo = [];
    for (let iz = cz - H + (z / T - cz > 0.5 ? 1 : 0), e = iz + RING; iz < e; iz++) for (let ix = cx - H + (x / T - cx > 0.5 ? 1 : 0), f = ix + RING; ix < f; ix++) {
      const s = (((iz % RING) + RING) % RING) * RING + (((ix % RING) + RING) % RING), k = `${ix},${iz},${this.v}`;
      if (this.have[s] !== k) todo.push([(ix + 0.5 - x / T) ** 2 + (iz + 0.5 - z / T) ** 2, ix, iz, s, k]);
    }
    if (!todo.length) { this.done = key; return 0; }
    if (SMALL && n === 1 && todo.length < 40 && (this.skip = (this.skip || 0) + 1) % 4) return todo.length;
    todo.sort((a, b) => a[0] - b[0]);
    this._guard(() => { for (const [, ix, iz, s, k] of todo.slice(0, todo.length > 60 && !SMALL ? Math.max(n, 6) : n)) { this._tile(ix, iz); this.have[s] = k; } });
    return todo.length;
  }

  // own passes between the frames: the renderer gets everything back as it was
  _guard(work) {
    const r = this.r, rt = r.getRenderTarget(), layer = r.getActiveCubeFace(), auto = r.autoClear, col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(), tone = r.toneMapping, sh = r.shadowMap.enabled;
    r.autoClear = false; r.setClearColor(0x000000, 0); r.shadowMap.enabled = false;
    work();
    r.setRenderTarget(rt, layer); r.autoClear = auto; r.setClearColor(col, al); r.toneMapping = tone; r.shadowMap.enabled = sh;
  }

  // the lamps of the evening: night 0..1, n squares now
  night(x, z, spots, night, n = 1) {
    if (!this.lamps) return 0;
    cityUniforms.uLampK.value.x = night;
    return night > 0 ? this.lamps.update(x, z, spots, n) : 0;
  }
}

// crowns of every tree that the city has placed
export function cityTrees(data, up) {
  const out = [], put = (x, z, h, r, low) => out.push([x, z, r, h, low]);
  for (const t of data.trees || []) put(t[0], t[1], t[2], t[2] > 17 && t[4] === undefined ? t[2] * 0.26 : t[2] * 0.37, t[2] * 0.24);
  for (const t of data.ctx_trees || []) put(t[0], t[1], t[2], t[2] * 0.35, t[2] * 0.24);
  if (up && !up.d.trees) console.error('cityLight: the trees of the upper city are gone already');
  for (const t of up?.d.trees || []) put(t[0], t[1], t[2], t[2] * 0.33 * (t[5] ? t[5] * 0.8 : 1), t[2] * 0.24);
  console.log(`City light: ${out.length} crowns`);
  return out;
}
