// The light of every lamp, as a map. Ten lamps used to be real lights: each lit thing on the screen worked out all ten, and the
// eleventh lamp gave nothing. Here the video card works out once, square by square, how much lamp light reaches each metre of
// ground, in which colour and from where (houses and crowns in between take their share), and all materials read that. So the
// whole street is lit, with real gloss on wet asphalt, granite and paint, and an evening frame got cheaper.
//   lampSpots of the builder: { x, y, z, color, intensity, reach? (m), dark? (no glow of its own), summer? / winter? (burns only then) }
//   ?lampmap=0  the ten lights as before
import * as THREE from 'three';

const MAX = 56, TOP = 9.0;                      // lamps a tile, brightest value the bytes can keep
const g = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));

// the map as a light: colour at the point, direction to it in view space
export const lampPars = (N, first, reach) => `
uniform vec4 uLampK;
vec3 lampLight( vec3 view, out vec3 dir, out float focus ) {
  vec3 p = cameraPosition + view * mat3( viewMatrix ); vec2 d = abs( p.xz - uCity.xy ), q = p.xz / ${g(N)};
  dir = vec3( 0.0, 1.0, 0.0 ); focus = 0.0; float f = uLampK.x * ( 1.0 - smoothstep( ${g(reach - 70)}, ${g(reach)}, max( d.x, d.y ) ) );
  if ( f <= 0.0 ) return vec3( 0.0 );
  vec4 a = texture( cityTex, vec3( q, ${g(first)} ) ); if ( a.r + a.g + a.b < 0.012 ) return vec3( 0.0 );
  vec4 b = texture( cityTex, vec3( q, ${g(first + 1)} ) );
  vec2 o = ( b.rg - 0.5 ) * 56.0; float H = b.b * 16.0, k = o.x * o.x + o.y * o.y + 1.2; focus = a.a;
  vec3 l = vec3( o.x, H - max( p.y, 0.0 ), o.y ); float dd = l.x * l.x + l.y * l.y + l.z * l.z + 1.2;
  f *= min( ( k + H * H ) / dd, 7.0 ) * mix( 0.10, 1.0, smoothstep( H + 1.4, H - 0.2, p.y ) ) * ( 1.0 - 0.75 * smoothstep( H + 2.0, H + 9.0, p.y ) );   // the head of a lamp has a hat
  dir = normalize( mat3( viewMatrix ) * l );
  return a.rgb * a.rgb * ${g(TOP)} * f;
}
`;
export const LAMP_LIGHT = `
#if defined( CITY_LIGHT ) && defined( RE_Direct )
if ( uLampK.x > 0.0 ) {
  float _lf; vec3 _lc = lampLight( - vViewPosition, directLight.direction, _lf );
  if ( _lc.r + _lc.g + _lc.b > 0.002 ) {
    vec3 _was = reflectedLight.directSpecular; reflectedLight.directSpecular = vec3( 0.0 );
    directLight.color = _lc * ( 0.35 + 0.65 * _lf ); directLight.visible = true;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    vec3 _s = reflectedLight.directSpecular; reflectedLight.directSpecular = _was + _s / ( 1.0 + 0.55 * max( 0.0, max( _s.r, max( _s.g, _s.b ) ) - 0.35 ) );
    reflectedLight.directDiffuse += _lc * diffuseColor.rgb * ( 0.085 + 0.13 * ( 1.0 - _lf ) ) * ( 0.75 - 0.25 * dot( geometryNormal, directLight.direction ) );   // from the other lamps and off the ground
  }
}
#endif`;

export class LampTiles {
  constructor({ map, first, T, TX, M, RING, raw, u, city }) {
    Object.assign(this, { map, first, T, TX, RING, city });
    this.have = new Array(RING * RING).fill(''); this.cells = new Map(); this.n = -1; this.spots = null; this.rev = 0;
    this.A = Array.from({ length: MAX }, () => new THREE.Vector4()); this.B = Array.from({ length: MAX }, () => new THREE.Vector4());
    this.uL = { value: 0 }; this.uN = { value: 0 };
    this.mat = raw(`uniform vec4 uTile; uniform vec4 uA[ ${MAX} ]; uniform vec4 uB[ ${MAX} ]; uniform int uN, uL; out vec4 o;
void main() {
  vec2 p = uTile.xy + vUv * ${g(T)};
  if ( at( p ).r > 0.6 ) { bool ok = false; for ( int i = 0; i < 16 && ! ok; i ++ ) { float a = float( i & 7 ) * 0.7854; vec2 c = p + 1.1 * float( i / 8 + 1 ) * vec2( cos( a ), sin( a ) ); if ( at( c ).r <= 0.6 ) { p = c; ok = true; } } if ( ! ok ) { o = vec4( 0.0 ); return; } }
  vec3 sum = vec3( 0.0 ); vec4 way = vec4( 0.0 ); vec3 dirs = vec3( 0.0 );
  for ( int i = 0; i < uN; i ++ ) {
    vec4 A = uA[ i ], B = uB[ i ]; vec2 d = A.xy - p; float r2 = dot( d, d ), R = A.w; if ( r2 > R * R ) continue;
    float win = 1.0 - r2 / ( R * R ), H = max( A.z, 0.6 ), dd = r2 + H * H + 1.2, w = win * win / dd, tr = 1.0;
    for ( int s = 0; s < 9 && tr > 0.02; s ++ ) { float t = ( float( s ) + 0.5 ) / 10.0; vec3 h = at( p + d * t ); float y = H * t + 0.2; if ( y < h.r ) tr = 0.0; else if ( y < h.g && y > 64.0 - h.b ) tr *= 0.90; }
    w *= tr; if ( w <= 0.0 ) continue;
    vec3 c = B.rgb * w; float l = dot( c, vec3( 0.33 ) ); sum += c; way += vec4( d, H, 1.0 ) * l; dirs += vec3( d.x, H, d.y ) / sqrt( dd ) * l;
  }
  if ( uL == 0 ) o = vec4( sqrt( min( sum / ${g(TOP)}, vec3( 1.0 ) ) ), length( dirs ) / max( way.w, 1e-6 ) );
  else { vec3 v = way.xyz / max( way.w, 1e-6 ); o = way.w > 0.0 ? vec4( v.xy / 56.0 + 0.5, v.z / 16.0, 1.0 ) : vec4( 0.5, 0.5, 0.35, 1.0 ); }
}`, { ...u, uA: { value: this.A }, uB: { value: this.B }, uN: this.uN, uL: this.uL });
  }

  touch() { this.n = -1; }

  _sort(spots) {
    this.spots = spots; this.n = spots.length; const { T } = this; this.cells = new Map();
    for (const s of spots) {
      if (s.off || !(s.intensity > 0.05)) continue;
      const R = s.reach || 27, k0 = Math.floor((s.x - R) / T), k1 = Math.floor((s.x + R) / T), l0 = Math.floor((s.z - R) / T), l1 = Math.floor((s.z + R) / T);
      for (let a = k0; a <= k1; a++) for (let b = l0; b <= l1; b++) { const k = `${a},${b}`, o = this.cells.get(k) ?? this.cells.set(k, { l: [], h: 0 }).get(k); o.l.push(s); o.h = (o.h * 31 + Math.round(s.x * 7 + s.z * 13 + s.intensity * 5 + (s.color & 255))) | 0; }
    }
    this.done = '';
  }

  _tile(ix, iz, cell) {
    const { r, quad, cam, tri } = this.city, m = (v) => ((v % this.RING) + this.RING) % this.RING, X = (ix + 0.5) * this.T, Z = (iz + 0.5) * this.T, c = LampTiles.C;
    let l = cell?.l || []; if (l.length > MAX) l = [...l].sort((a, b) => b.intensity / (900 + (b.x - X) ** 2 + (b.z - Z) ** 2) - a.intensity / (900 + (a.x - X) ** 2 + (a.z - Z) ** 2)).slice(0, MAX);
    l.forEach((s, i) => { c.setHex(s.color).multiplyScalar(s.intensity * 5.2); this.A[i].set(s.x, s.z, Math.min(15.5, s.y), s.reach || 27); this.B[i].set(c.r, c.g, c.b, 0); });
    this.uN.value = l.length; if (l.length) this.city._heights(ix, iz); else this.city.uTile.value.set(ix * this.T, iz * this.T, this.T, 0);
    this.map.viewport.set(m(ix) * this.TX, m(iz) * this.TX, this.TX, this.TX); this.map.scissor.copy(this.map.viewport); this.map.scissorTest = true; tri.material = this.mat;
    for (let i = 0; i < 2; i++) { this.uL.value = i; this.mat.uniformsNeedUpdate = true; r.setRenderTarget(this.map, this.first + i); r.render(quad, cam); }
  }

  // squares that miss their lamps, nearest first; n at a time
  update(x, z, spots, n = 1) {
    if (spots.length !== this.n || spots !== this.spots) this._sort(spots);
    const { T, RING } = this, H = RING / 2, cx = Math.floor(x / T), cz = Math.floor(z / T), key = `${Math.round(x / T)},${Math.round(z / T)}`; if (key === this.done) return 0;
    const todo = [];
    for (let iz = cz - H + (z / T - cz > 0.5 ? 1 : 0), e = iz + RING; iz < e; iz++) for (let ix = cx - H + (x / T - cx > 0.5 ? 1 : 0), f = ix + RING; ix < f; ix++) {
      const s = (((iz % RING) + RING) % RING) * RING + (((ix % RING) + RING) % RING), cell = this.cells.get(`${ix},${iz}`), k = `${ix},${iz},${cell ? cell.h : 0}`;
      if (this.have[s] !== k) todo.push([(ix + 0.5 - x / T) ** 2 + (iz + 0.5 - z / T) ** 2, ix, iz, s, k, cell]);
    }
    if (!todo.length) { this.done = key; return 0; }
    todo.sort((a, b) => a[0] - b[0]);
    this.city._guard(() => { for (const [, ix, iz, s, k, cell] of todo.slice(0, n)) { this._tile(ix, iz, cell); this.have[s] = k; } });
    return Math.max(0, todo.length - n);
  }
}
LampTiles.C = new THREE.Color();
