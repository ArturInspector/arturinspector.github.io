import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y, hash2, lerp } from './config.js';
import { MeshBuf } from './meshBuf.js';
import { Field, putXf } from './field.js';

// Abdrakhmanov street dives under two streets and the railway (numbers: scripts/underpass.py). The city is flat with one
// height per point; here there are two: the ground with its bridges, drawn by the ordinary tiles, and the bottom of the cutting.
//   install()   before anything asks for heights: physics.groundHeight(x, z, y) answers for the level that y is on
//   build()     carriageway, walls, pavements, stairs, bridges from below, railings
// Coordinates: z along the street, o metres across it (east is +).
const LEVEL = -1.2;                 // whoever is lower than this is under the bridges
const SLAB = 0.85;                  // thickness of a bridge
const STAIR = 2.0;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Underpass {
  constructor(d) {
    Object.assign(this, d);
    this.n = d.x.length;
    for (const q of this.decks) {
      const [ax, az] = q.a, [bx, bz] = q.b, L = Math.hypot(bx - ax, bz - az);
      Object.assign(q, { ax, az, ux: (bx - ax) / L, uz: (bz - az) / L });
    }
    // down from the edge of a bridge to the pavement below, along the outer wall
    this.stairs = [];
    for (const q of this.decks) for (const way of q.rail ? [] : [-1, 1]) for (const side of [-1, 1]) {
      let z = q.az;
      for (let i = 0; i < 4; i++) z = this.edge(q, way, this.at(side * (this.out - STAIR / 2), z)[0]);
      const len = ((SIDEWALK_Y - this.shelfY(z + way * 7)) / 0.16) * 0.31;
      this.stairs.push({ z, way, side, len });
    }
  }

  X(z) { const t = (z - this.z0) / this.step, i = Math.max(0, Math.min(this.n - 2, Math.floor(t))); return lerp(this.x[i], this.x[i + 1], t - i); }
  tan(z) { return (this.X(z + 2) - this.X(z - 2)) / 4; }
  // point o metres across at z, and the direction across
  at(o, z) { const k = Math.hypot(1, this.tan(z)); return [this.X(z) + o * k, z]; }
  across(x, z) { return (x - this.X(z)) / Math.hypot(1, this.tan(z)); }

  // how deep: a ramp with rounded ends
  depth(z) {
    const t = clamp01(z < this.full[0] ? (z - this.z0) / (this.full[0] - this.z0) : (this.z1 - z) / (this.z1 - this.full[1])), e = 0.28, k = 1 / (1 - e);
    return this.deep * (t < e ? (k * t * t) / (2 * e) : t > 1 - e ? 1 - (k * (1 - t) ** 2) / (2 * e) : k * (t - e / 2));
  }
  shelfY(z) { return SIDEWALK_Y - this.shelf * this.depth(z); }
  halfAt(z) {
    const a = clamp01((z - this.z0) / 40), b = clamp01((this.z1 - z) / 40);
    return lerp(a < 1 ? this.ends[0] : this.ends[1], this.half, Math.min(a, b));
  }

  // z of the edge of a bridge at x; way -1 north, 1 south
  edge(q, way, x) { return q.az + ((x - q.ax) * q.uz + way * q.w) / q.ux; }
  onDeck(x, z) { return this.decks.some((q) => Math.abs((x - q.ax) * -q.uz + (z - q.az) * q.ux) <= q.w); }
  inside(x, z) { return z >= this.z0 && z <= this.z1 && Math.abs(this.across(x, z)) <= this.out; }

  bottom(x, z) {
    const o = this.across(x, z), a = Math.abs(o);
    if (a < this.halfAt(z)) return -this.depth(z);
    if (a > this.out - STAIR) for (const s of this.stairs) {
      const t = (z - s.z) * s.way / s.len;
      if (o * s.side > 0 && t >= -0.02 && t < 1) return lerp(SIDEWALK_Y, this.shelfY(s.z + s.way * s.len), clamp01(t));
    }
    return this.shelfY(z);
  }

  install(ph) {
    ph.under = this;
    const flat = ph.groundHeight.bind(ph);
    ph.groundHeight = (x, z, y = 0) => (!this.inside(x, z) || (y > LEVEL && this.onDeck(x, z)) ? flat(x, z, y) : this.bottom(x, z));
    const wall = (ax, az, bx, bz, lo, hi, w = 0.24) => {
      ph.addBox((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) + 0.1, w, -Math.atan2(bz - az, bx - ax), hi, lo);
      ph.boxes.at(-1).lv = true;
    };
    this.rails = [];                        // [ax, ay, az, bx, by, bz]: also what is drawn
    const rail = (ax, ay, az, bx, by, bz, h = 1.05) => { this.rails.push([ax, ay, az, bx, by, bz]); wall(ax, az, bx, bz, Math.min(ay, by), Math.max(ay, by) + h); };
    for (let z = this.z0; z < this.z1 - 0.1; z += 4) {
      const m = z + 2, y = this.shelfY(m), d = this.depth(m);
      for (const s of [-1, 1]) {
        const [ax, az] = this.at(s * this.out, z), [bx, bz] = this.at(s * this.out, z + 4);
        if (y < -0.3) {
          wall(ax, az, bx, bz, -9, SIDEWALK_Y - 0.1);
          if (!this.onDeck(ax, az) || !this.onDeck(bx, bz)) rail(ax, SIDEWALK_Y, az, bx, SIDEWALK_Y, bz);
        }
        if (y + d > 0.45) {
          const [cx, cz] = this.at(s * (this.halfAt(z) + 0.18), z), [ex, ez] = this.at(s * (this.halfAt(z + 4) + 0.18), z + 4);
          wall(cx, cz, ex, ez, -9, y, 0.36);
          rail(cx, this.shelfY(z), cz, ex, this.shelfY(z + 4), ez);
        }
      }
      if (this.barrier(m)) wall(...this.at(0, z), ...this.at(0, z + 4), -d - 0.3, -d + 0.8, 0.5);
    }
    for (const q of this.decks) for (const way of [-1, 1]) {
      const pts = [-this.out, -this.out + STAIR, -8, 0, 8, this.out - STAIR, this.out].map((o) => { let z = q.az; for (let i = 0; i < 4; i++) z = this.edge(q, way, this.at(o, z)[0]); return this.at(o, z); });
      for (let i = q.rail ? 0 : 1; i < pts.length - (q.rail ? 1 : 2); i++) rail(pts[i][0], SIDEWALK_Y, pts[i][1], pts[i + 1][0], SIDEWALK_Y, pts[i + 1][1]);
    }
    for (const s of this.stairs) {          // the open side of the stairs
      const o = s.side * (this.out - STAIR), n = 4;
      for (let i = 0; i < n; i++) {
        const za = s.z + (s.way * s.len * i) / n, zb = s.z + (s.way * s.len * (i + 1)) / n, e = this.shelfY(s.z + s.way * s.len);
        rail(this.at(o, za)[0], lerp(SIDEWALK_Y, e, i / n), za, this.at(o, zb)[0], lerp(SIDEWALK_Y, e, (i + 1) / n), zb);
      }
    }
    for (const [x, z] of this.pillars()) { ph.addCircle(x, z, 0.42, 0); ph.circles.at(-1).lv = [-9, -SLAB]; }
  }

  barrier(z) { return z > this.z0 + 28 && z < this.z1 - 28; }

  // columns in the median and on the walls, under every bridge
  pillars() {
    if (this._pil) return this._pil;
    const out = [];
    for (const q of this.decks) {
      const n = Math.max(3, Math.round((q.w * 2) / 6));
      for (let i = 0; i < n; i++) for (const o of [0, -this.half - 0.55, this.half + 0.55]) {
        const z = q.az + (this.X(q.az) - q.ax) * q.uz / q.ux - q.w + ((i + 0.5) * 2 * q.w) / n;
        out.push([...this.at(o, z), o]);
      }
    }
    return (this._pil = out);
  }

  build(up, m) {
    const root = this.root = new THREE.Group(), b = up.b, zs = [];
    root.name = 'Underpass'; up.root.add(root);
    for (let z = this.z0; z <= this.z1 + 0.01; z += 4) zs.push(z);
    const add = (geo, mat, name, cast) => { const q = new THREE.Mesh(geo, mat); q.name = name; q.receiveShadow = true; q.castShadow = Boolean(cast); q.matrixAutoUpdate = false; root.add(q); return q; };
    // a sheet along the street: its cross-section as [o, y] at every z; uv in metres of the map, as the tiles have it
    const sheet = (cols) => {
      const pos = [], uv = [], idx = [], w = cols(zs[0]).length;
      zs.forEach((z, j) => cols(z).forEach(([o, y], i) => {
        const [x] = this.at(o, z);
        pos.push(x, y, z); uv.push(x, z);
        if (i && j) { const a = j * w + i, c = a - w; idx.push(c - 1, a - 1, a, c - 1, a, c); }
      }));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    add(sheet((z) => [-1, -0.5, 0, 0.5, 1].map((t) => [t * this.halfAt(z), -this.depth(z)])), m.road, 'UnderRoad');
    for (const s of [-1, 1]) add(sheet((z) => (s < 0 ? [this.out, this.bed, this.halfAt(z)] : [this.halfAt(z), this.bed, this.out]).map((o) => [s * o, this.shelfY(z)])), m.ground, 'UnderWalks');

    const con = new MeshBuf(), dark = new MeshBuf(), paint = new MeshBuf();
    const face = (mb, a, c, y0a, y1a, y0c, y1c, n, u = 0) => {       // upright quad from a to c, metres in uv
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      mb.quad([a[0], y0a, a[1]], [c[0], y0c, c[1]], [c[0], y1c, c[1]], [a[0], y1a, a[1]], n, [(c[0] - a[0]) / L, 0, (c[1] - a[1]) / L], [u, y0a], [u + L, y0c], [u + L, y1c], [u, y1a]);
    };
    const flat = (mb, a, bb, c, d, y, up1 = 1) => mb.quad([a[0], y[0], a[1]], [bb[0], y[1], bb[1]], [c[0], y[2], c[1]], [d[0], y[3], d[1]], [0, up1, 0], [1, 0, 0], [a[0], a[1]], [bb[0], bb[1]], [c[0], c[1]], [d[0], d[1]]);
    for (let j = 0; j + 1 < zs.length; j++) {
      const z = zs[j], y = z + 4, dA = -this.depth(z), dB = -this.depth(y), sA = this.shelfY(z), sB = this.shelfY(y), hA = this.halfAt(z), hB = this.halfAt(y);
      for (const s of [-1, 1]) {
        const lip = Math.min(1, Math.max(0, (sA - dA - 0.2) * 3)) * 0.14, lipB = Math.min(1, Math.max(0, (sB - dB - 0.2) * 3)) * 0.14;
        face(con, this.at(s * hA, z), this.at(s * hB, y), dA, sA + lip, dB, sB + lipB, [-s, 0, 0], z);
        flat(con, this.at(s * hA, z), this.at(s * hB, y), this.at(s * (hB + 0.36), y), this.at(s * (hA + 0.36), z), [sA + lip + 0.004, sB + lipB + 0.004, sB + lipB + 0.004, sA + lip + 0.004]);
        face(con, this.at(s * (hA + 0.36), z), this.at(s * (hB + 0.36), y), sA, sA + lip, sB, sB + lipB, [s, 0, 0], z);
        face(con, this.at(s * this.out, z), this.at(s * this.out, y), sA, SIDEWALK_Y - 0.01, sB, SIDEWALK_Y - 0.01, [-s, 0, 0], z);
        const O = this.at(s * this.out, z), N = this.at(s * this.out, y);
        if (!this.onDeck(...O) && !this.onDeck(...N)) flat(con, O, N, this.at(s * (this.out + 0.3), y), this.at(s * (this.out + 0.3), z), Array(4).fill(SIDEWALK_Y + 0.02));
      }
      if (this.barrier(z + 2)) {
        for (const s of [-1, 1]) for (const [o0, y0, o1, y1] of [[0.3, 0, 0.18, 0.28], [0.18, 0.28, 0.1, 0.8]]) {
          con.quad([this.at(s * o0, z)[0], dA + y0, z], [this.at(s * o0, y)[0], dB + y0, y], [this.at(s * o1, y)[0], dB + y1, y], [this.at(s * o1, z)[0], dA + y1, z], [s, 0.2, 0], [0, 0, 1], [z, y0], [y, y0], [y, y1], [z, y1]);
        }
        flat(con, this.at(-0.1, z), this.at(-0.1, y), this.at(0.1, y), this.at(0.1, z), [dA + 0.8, dB + 0.8, dB + 0.8, dA + 0.8]);
      } else for (const o of [-0.14, 0.14]) this._line(paint, o, z, y);
      if (j % 3 === 0) for (const s of [-1, 1]) this._line(paint, (s * hA) / 2, z, z + 3);
      for (const s of [-1, 1]) this._line(paint, s * (hA - 0.35), z, y);
    }
    // bridges: soffit, beams, faces
    for (const q of this.decks) {
      const col = [-this.out, -this.out / 2, 0, this.out / 2, this.out], E = [-1, 1].map((way) => col.map((o) => { let z = q.az; for (let i = 0; i < 4; i++) z = this.edge(q, way, this.at(o, z)[0]); return this.at(o, z); }));
      for (let i = 0; i < 4; i++) {
        flat(dark, E[0][i], E[0][i + 1], E[1][i + 1], E[1][i], Array(4).fill(-SLAB), -1);
        for (const w of [0, 1]) face(con, E[w][i], E[w][i + 1], -SLAB, SIDEWALK_Y + 0.06, -SLAB, SIDEWALK_Y + 0.06, [0, 0, w ? 1 : -1], i * 9);
      }
      const nB = Math.round((q.w * 2) / 2.2);
      for (let k = 0; k <= nB; k++) {
        const t = 0.02 + (0.96 * k) / nB, a = [lerp(E[0][0][0], E[1][0][0], t), lerp(E[0][0][1], E[1][0][1], t)], c = [lerp(E[0][4][0], E[1][4][0], t), lerp(E[0][4][1], E[1][4][1], t)];
        for (const w of [-1, 1]) face(con, [a[0], a[1] + w * 0.22], [c[0], c[1] + w * 0.22], -SLAB - 0.32, -SLAB, -SLAB - 0.32, -SLAB, [0, 0, w]);
        flat(dark, [a[0], a[1] - 0.22], [c[0], c[1] - 0.22], [c[0], c[1] + 0.22], [a[0], a[1] + 0.22], Array(4).fill(-SLAB - 0.32), -1);
      }
    }
    // stairs
    for (const s of this.stairs) {
      const n = Math.round(s.len / 0.31), e = this.shelfY(s.z + s.way * s.len), oi = s.side * (this.out - STAIR), oo = s.side * this.out;
      for (let i = 0; i < n; i++) {
        const za = s.z + (s.way * s.len * i) / n, zb = s.z + (s.way * s.len * (i + 1)) / n, y = lerp(SIDEWALK_Y, e, (i + 1) / n), y0 = lerp(SIDEWALK_Y, e, i / n);
        flat(con, this.at(oi, za), this.at(oi, zb), this.at(oo, zb), this.at(oo, za), Array(4).fill(y));
        face(con, this.at(oi, za), this.at(oo, za), y, y0, y, y0, [0, 0, s.way]);
        face(con, this.at(oi, za), this.at(oi, zb), this.shelfY(za), y, this.shelfY(zb), y, [-s.side, 0, 0]);
      }
    }
    const tex = concreteTex(), wall = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93, side: THREE.DoubleSide });
    snowed(wall, b.shared);
    add(con.toGeometry(), wall, 'UnderWalls', true);
    add(dark.toGeometry(), new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 1, side: THREE.DoubleSide }), 'UnderSoffit', true);
    add(paint.toGeometry(), b.mats.marking, 'UnderPaint');

    const P = this.pillars(), pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.4, 1, 14).translate(0, 0.5, 0), wall, P.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3();
    P.forEach(([x, z, o], i) => { const y = Math.abs(o) < 1 ? -this.depth(z) : this.shelfY(z); pm.setMatrixAt(i, M.compose(V.set(x, y, z), Q, S.set(1, -SLAB - 0.3 - y, 1))); });
    pm.name = 'UnderPillars'; pm.castShadow = pm.receiveShadow = true; root.add(pm);

    // railing: panels that follow the slope
    const R = new Float32Array(this.rails.length * 32), panels = [], X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3();
    for (const [ax, ay, az, bx, by, bz] of this.rails) {
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2));
      for (let i = 0; i < n; i++) panels.push([ax, ay, az, bx, by, bz].map((_, k) => (k < 3 ? lerp([ax, ay, az][k], [bx, by, bz][k], i / n) : lerp([ax, ay, az][k - 3], [bx, by, bz][k - 3], (i + 1) / n))));
    }
    const all = new Float32Array(panels.length * 16);
    panels.forEach(([ax, ay, az, bx, by, bz], i) => {
      X.set(bx - ax, by - ay, bz - az); Z.set(-(bz - az), 0, bx - ax).normalize();
      M.makeBasis(X, Y, Z).setPosition(ax, ay, az).toArray(all, i * 16);
    });
    const bar = (w, h, d, x, y) => new THREE.BoxGeometry(w, h, d).translate(x, y, 0), steel = new THREE.MeshStandardMaterial({ color: 0x4d6f5c, roughness: 0.6, metalness: 0.25 });
    const full = mergeGeometries([bar(1, 0.055, 0.06, 0.5, 1.03), bar(1, 0.035, 0.035, 0.5, 0.16), bar(0.03, 1.05, 0.06, 0, 0.52), ...Array.from({ length: 13 }, (_, i) => bar(0.008, 0.86, 0.016, (i + 0.5) / 13, 0.59))]);
    const thin = mergeGeometries([bar(1, 0.055, 0.06, 0.5, 1.03), bar(1, 0.035, 0.035, 0.5, 0.16), bar(0.03, 1.05, 0.06, 0, 0.52)]);
    up.fields.push(new Field(root, 'UnderRails', all, [{ parts: [{ geometry: full, material: steel }], maxDist: 70, castShadow: true }, { parts: [{ geometry: thin, material: steel }], maxDist: 420 }], { step: 8 }));

    // lamps on the lower pavements, one more row than the street has above
    const L = [];
    for (let z = this.z0 + 14; z < this.z1 - 8; z += 33) for (const s of [-1, 1]) { const [x] = this.at(s * (this.bed + 0.3), z); if (!this.onDeck(x, z - 1.5) && !this.onDeck(x, z + 1.5)) L.push([x, this.shelfY(z), z, s < 0 ? Math.PI / 2 : -Math.PI / 2]); }
    const lm = new Float32Array(L.length * 16);
    L.forEach(([x, y, z, yaw], i) => { putXf(lm, i, x, y, z, yaw); b.lampSpots.push({ x: x + Math.sin(yaw) * 1.9, y: y + 7.2, z, color: 0xf2ebdb, intensity: 28 }); });
    up.fields.push(new Field(root, 'UnderLamps', lm, [{ parts: [b.lampProto], maxDist: 45, castShadow: true }, { parts: [b.lampProto], maxDist: 340 }], { step: 8 }));

    // before the first bridge on either side: height plate and hazard stripes
    const sign = signTex(), stripe = stripeTex(), first = [[this.decks[0], -1], [this.decks.at(-1), 1]];
    for (const [q, way] of first) for (const s of [-1, 1]) {
      const o = (s * this.half) / 2; let z = q.az;
      for (let i = 0; i < 4; i++) z = this.edge(q, way, this.at(o, z)[0]);
      const [x] = this.at(o, z), ry = way < 0 ? Math.PI : 0, near = way * s > 0;       // plate over the lanes that drive in
      const st = add(new THREE.PlaneGeometry(this.half - 0.6, 0.34).rotateY(ry).translate(x, -SLAB + 0.2, z + way * 0.05), stripe, 'UnderStripe');
      st.updateMatrix();
      if (near) add(new THREE.CircleGeometry(0.42, 28).rotateY(ry).translate(x, -0.22, z + way * 0.08), sign, 'UnderHeight');
    }
  }

  _line(mb, o, z0, z1) {
    const y0 = -this.depth(z0) + 0.025, y1 = -this.depth(z1) + 0.025;
    mb.quad([this.at(o - 0.06, z0)[0], y0, z0], [this.at(o - 0.06, z1)[0], y1, z1], [this.at(o + 0.06, z1)[0], y1, z1], [this.at(o + 0.06, z0)[0], y0, z0], [0, 1, 0], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  }
}

function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// cast concrete: joints every 4 m, streaks of water, patches of fresh grey paint over graffiti. 1 tile = 8 x 4 m
function concreteTex() {
  const t = canvas(1024, 512, (g) => {
    g.fillStyle = '#a8a49a'; g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 2600; i++) { const a = hash2(i, 1), k = hash2(i, 2), v = hash2(i, 3) * 60 + 120; g.fillStyle = `rgba(${v},${v - 3},${v - 10},0.10)`; g.fillRect(a * 1024, k * 512, 4 + hash2(i, 4) * 40, 2 + hash2(i, 5) * 16); }
    for (let i = 0; i < 70; i++) { const x = hash2(i, 7) * 1024, l = 90 + hash2(i, 8) * 330, q = g.createLinearGradient(0, 0, 0, l); q.addColorStop(0, 'rgba(66,60,52,0.16)'); q.addColorStop(1, 'rgba(52,48,42,0)'); g.fillStyle = q; g.fillRect(x, 0, 8 + hash2(i, 9) * 44, l); }
    for (const [x, y, w, h] of [[90, 250, 170, 90], [610, 290, 240, 80]]) { g.fillStyle = 'rgba(150,152,150,0.55)'; g.fillRect(x, y, w, h); }
    g.fillStyle = 'rgba(48,45,40,0.75)'; for (const x of [0, 512]) g.fillRect(x, 0, 5, 512); g.fillStyle = 'rgba(48,45,40,0.3)'; g.fillRect(0, 254, 1024, 3);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 8, 1 / 4);
  return t;
}
const signTex = () => new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvas(256, 256, (g) => {
  g.fillStyle = '#c4161c'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(128, 128, 98, 0, 7); g.fill();
  g.fillStyle = '#111'; g.font = 'bold 74px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('3,5 м', 128, 130, 150);
  for (const s of [0, 1]) { g.save(); g.translate(128, 128); if (s) g.scale(1, -1); g.beginPath(); g.moveTo(-20, -84); g.lineTo(20, -84); g.lineTo(0, -52); g.fill(); g.restore(); }
}) });
const stripeTex = () => { const t = canvas(512, 32, (g) => { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, 512, 32); g.fillStyle = '#c4161c'; for (let x = -32; x < 512; x += 64) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 32, 32); g.lineTo(x + 64, 0); g.lineTo(x + 32, 0); g.fill(); } }); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }); };
function snowed(m, shared) {
  m.customProgramCacheKey = () => 'underpass-wall';
  m.onBeforeCompile = (s) => {
    s.uniforms.uSnow = shared.uSnow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTop;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTop = normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow; varying float vTop;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), uSnow * smoothstep(0.6, 0.9, vTop) * 0.85);');
  };
}
