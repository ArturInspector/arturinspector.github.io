// Pictures live in the video memory as raw RGBA: 4 bytes a pixel, 22 MB for one 2048 px map. Here the video card packs them itself
// into BC7 (1 byte a pixel, no visible loss), behind the loading screen. Nothing new to download; without BC7 (phones) all stays as is.
// three.js does not know: its handle of the texture stays, and the calls that use it get the packed one.
const SRGB8_A8 = 0x8C43, BC7_SRGB = 0x8E8D, MIN = 256 * 256;

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;

// One 4x4 block -> 128 bits, BC7 mode 6: two RGBA ends (7 bits + a shared one) and sixteen steps between them
const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D t; uniform int level; out uvec4 o;
const float W[16] = float[16](0., 4., 9., 13., 17., 21., 26., 30., 34., 38., 43., 47., 51., 55., 60., 64.);
vec4 px[16];
void ends(vec4 v, bool solid, out uvec4 q, out uint p) {
  v = clamp(v, 0.0, 255.0);
  vec4 q0 = clamp(floor(v * 0.5 + 0.5), 0.0, 127.0), q1 = clamp(floor((v - 1.0) * 0.5 + 0.5), 0.0, 127.0), d0 = q0 * 2.0 - v, d1 = q1 * 2.0 + 1.0 - v;
  if (solid || dot(d1, d1) < dot(d0, d0)) { q = uvec4(q1); p = 1u; } else { q = uvec4(q0); p = 0u; }
}
float fit(vec4 a, vec4 b, bool solid, out uvec4 qa, out uint pa, out uvec4 qb, out uint pb, out uint idx[16]) {
  ends(a, solid, qa, pa); ends(b, solid, qb, pb);
  vec4 A = vec4(qa * 2u + pa), B = vec4(qb * 2u + pb), d = B - A; float l = max(dot(d, d), 1e-4), err = 0.0;
  for (int i = 0; i < 16; i++) {
    float s = clamp(dot(px[i] - A, d) / l, 0.0, 1.0) * 64.0; int k = clamp(int(s * 15.0 / 64.0 + 0.5), 0, 15);
    if (k > 0 && abs(W[k - 1] - s) < abs(W[k] - s)) k--; else if (k < 15 && abs(W[k + 1] - s) < abs(W[k] - s)) k++;
    idx[i] = uint(k); vec4 e = floor((A * (64.0 - W[k]) + B * W[k] + 32.0) / 64.0) - px[i]; err += dot(e, e);
  }
  return err;
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 4, top = textureSize(t, level) - 1;
  vec4 mean = vec4(0.0), lo = vec4(255.0), hi = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    vec4 c = texelFetch(t, min(at + ivec2(i & 3, i >> 2), top), level);
    c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c.rgb));   // the sampler has made it linear: back
    px[i] = floor(c * 255.0 + 0.5); mean += px[i]; lo = min(lo, px[i]); hi = max(hi, px[i]);
  }
  mean /= 16.0; bool solid = lo.a > 254.5;
  mat4 cov = mat4(0.0); for (int i = 0; i < 16; i++) { vec4 d = px[i] - mean; cov += outerProduct(d, d); }
  vec4 ax = hi - lo; { int m = 0; for (int i = 1; i < 4; i++) if (cov[i][i] > cov[m][m]) m = i; ax = cov[m]; }
  for (int i = 0; i < 6; i++) { vec4 n = cov * ax; float m = max(max(abs(n.x), abs(n.y)), max(abs(n.z), abs(n.w))); if (m > 1e-6) ax = n / m; }
  float L = dot(ax, ax); ax = L > 1e-6 ? ax / sqrt(L) : vec4(0.0);
  float a = 0.0, b = 0.0; for (int i = 0; i < 16; i++) { float s = dot(px[i] - mean, ax); a = min(a, s); b = max(b, s); }
  uvec4 qa, qb, ra, rb; uint pa, pb, sa, sb, id[16], jd[16];
  float err = fit(mean + ax * a, mean + ax * b, solid, qa, pa, qb, pb, id);
  // the best ends for the steps chosen (least squares); kept only when better
  float aa = 0.0, ab = 0.0, bb = 0.0; vec4 xa = vec4(0.0), xb = vec4(0.0);
  for (int i = 0; i < 16; i++) { float w = W[id[i]] / 64.0, v = 1.0 - w; aa += v * v; ab += v * w; bb += w * w; xa += px[i] * v; xb += px[i] * w; }
  float det = aa * bb - ab * ab;
  if (det > 1e-3) {
    float e2 = fit((xa * bb - xb * ab) / det, (xb * aa - xa * ab) / det, solid, ra, sa, rb, sb, jd);
    if (e2 < err) { qa = ra; qb = rb; pa = sa; pb = sb; id = jd; }
  }
  if (id[0] > 7u) { uvec4 q = qa; qa = qb; qb = q; uint p = pa; pa = pb; pb = p; for (int i = 0; i < 16; i++) id[i] = 15u - id[i]; }
  o = uvec4(64u | qa.r << 7 | qb.r << 14 | qa.g << 21 | qb.g << 28, qb.g >> 4 | qa.b << 3 | qb.b << 10 | qa.a << 17 | qb.a << 24 | pa << 31, pb | id[0] << 1, 0u);
  for (int i = 1; i < 8; i++) o.z |= id[i] << (i * 4);
  for (int i = 8; i < 16; i++) o.w |= id[i] << ((i - 8) * 4);
}`;

export function installCompressor(renderer) {
  const gl = renderer.getContext(), T2 = gl.TEXTURE_2D;
  const none = { step: () => false, stats: { count: 0, beforeMB: 0, afterMB: 0 } };
  if (!gl.getExtension('EXT_texture_compression_bptc')) return none;
  const raw = {}; for (const k of ['bindTexture', 'deleteTexture', 'texStorage2D', 'texSubImage2D']) raw[k] = gl[k].bind(gl);
  const queue = new Set(), stats = { count: 0, beforeMB: 0, afterMB: 0 }; let refused = 0, now = null, prog = null, fb = null, locs = null;
  gl.bindTexture = (target, t) => { if (target === T2) now = t; raw.bindTexture(target, t?.packed || t); };
  gl.deleteTexture = (t) => { if (!t) return; queue.delete(t); if (t.packed) { raw.deleteTexture(t.packed); t.packed = null; } raw.deleteTexture(t); };
  gl.texStorage2D = (target, levels, format, w, h) => {
    if (target === T2 && now && format === SRGB8_A8 && w * h >= MIN && !(w % 4) && !(h % 4)) now.room = { levels: Math.floor(levels), w, h, sent: 0 };      // three.js counts log2(1536) + 1 = 11.58 of them
    raw.texStorage2D(target, levels, format, w, h);
  };
  gl.texSubImage2D = (...a) => {
    const r = a[0] === T2 && a[1] === 0 && now?.room;
    if (r) {
      r.sent++;
      if (now.packed) { raw.deleteTexture(now.packed); now.packed = plain(r, now); }       // the picture changes after all: raw again, for good
      if (r.sent === 1) queue.add(now); else queue.delete(now);
    }
    raw.texSubImage2D(...a);
  };
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), PARAMS = [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER, ...(aniso ? [aniso.TEXTURE_MAX_ANISOTROPY_EXT] : [])];
  const like = (from, to) => {
    raw.bindTexture(T2, from); const v = PARAMS.map((p) => gl.getTexParameter(T2, p));
    raw.bindTexture(T2, to); PARAMS.forEach((p, i) => (i > 3 ? gl.texParameterf(T2, p, v[i]) : gl.texParameteri(T2, p, v[i])));
  };
  const plain = (r, old) => { const t = gl.createTexture(); like(old, t); raw.texStorage2D(T2, r.levels, SRGB8_A8, r.w, r.h); return t; };

  const build = () => {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('gpuCompress', gl.getProgramInfoLog(prog)); return false; }
    locs = { t: gl.getUniformLocation(prog, 't'), level: gl.getUniformLocation(prog, 'level') }; fb = gl.createFramebuffer(); return true;
  };
  const pack = (t) => {
    const { levels, w, h } = t.room, out = gl.createTexture(), grid = gl.createTexture(), buf = gl.createBuffer(), bw = w >> 2, bh = h >> 2;
    gl.activeTexture(gl.TEXTURE0);
    like(t, out); raw.texStorage2D(T2, levels, BC7_SRGB, w, h);
    raw.bindTexture(T2, grid); raw.texStorage2D(T2, 1, gl.RGBA32UI, bw, bh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T2, grid, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, bw * bh * 16, gl.STREAM_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.CULL_FACE]) gl.disable(c);
    gl.colorMask(true, true, true, true); gl.bindVertexArray(null); gl.useProgram(prog); gl.uniform1i(locs.t, 0); gl.bindSampler(0, null);
    for (let l = 0; l < levels; l++) {
      const W = Math.max(1, w >> l), H = Math.max(1, h >> l), x = (W + 3) >> 2, y = (H + 3) >> 2;
      raw.bindTexture(T2, t); gl.uniform1i(locs.level, l); gl.viewport(0, 0, x, y); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.readPixels(0, 0, x, y, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, buf); raw.bindTexture(T2, out);
      gl.compressedTexSubImage2D(T2, l, 0, 0, W, H, BC7_SRGB, x * y * 16, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); raw.deleteTexture(grid); gl.deleteBuffer(buf); raw.bindTexture(T2, null);
    return out;
  };
  // Packs up to n pictures; call between frames. true: there is more to do
  const step = (n = 1) => {
    if (!queue.size || (!prog && !build())) return false;
    const unpack = [gl.PACK_ROW_LENGTH, gl.PACK_SKIP_PIXELS, gl.PACK_SKIP_ROWS, gl.UNPACK_ROW_LENGTH, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_IMAGES].map((p) => [p, gl.getParameter(p)]);
    for (const [p] of unpack) gl.pixelStorei(p, 0);
    while (gl.getError()) { /* not ours */ }
    for (const t of queue) {
      if (n-- <= 0) break;
      queue.delete(t);
      const out = pack(t), mb = (t.room.w * t.room.h * (t.room.levels > 1 ? 4 / 3 : 1)) / 1e6;
      if (gl.getError()) {      // this one stays as it is; three in a row: the card cannot do it at all
        raw.deleteTexture(out); console.warn(`gpuCompress: refused by the video card ${t.room.w}x${t.room.h}`); if (++refused > 2) { queue.clear(); break; } continue;
      }
      refused = 0;
      raw.deleteTexture(t); t.packed = out; stats.count++; stats.beforeMB += mb * 4; stats.afterMB += mb;
    }
    for (const [p, v] of unpack) gl.pixelStorei(p, v);
    now = null; renderer.resetState();
    return queue.size > 0;
  };
  return { step, stats, queue };
}
