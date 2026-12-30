import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Batched InstancedMesh port of ChuySignals.gd:
// Cuts 1,741 individual draw calls -> ~14 draw calls while keeping working two-phase
// green-wave traffic lights, pedestrian heads, road signs, and stopDistance() for AI traffic!
const GREEN = [22.0, 18.0];
const AMBER = 3.0;
const ALL_RED = 2.0;
const VIEW = 300;   // m
// sheet of road signs, 4 x 2 cells: the first four come from road_signs.png, the rest are drawn here
const SIGN = { crossing: 0, main: 1, giveway: 2, bus: 3, park: 4, nostop: 5, stop: 6, ahead: 7 };
const ARM = 3.2;    // m, the arm as modelled; stretched to the width of the street

// A light in Bishkek (Toktogul, Chuy, street photos of August 2025): a grey round pole, an arm over the kerb lane with a curved strut
// under it, a black head at its end, a smaller one at the height of a man, the yellow diamond and the blue crossing sign on the same pole.
function headGeo(n, r, w, step) {
  const parts = [new THREE.BoxGeometry(w, step * n, 0.19).toNonIndexed()];
  for (let k = 0; k < n; k++) {
    const y = ((n - 1) / 2 - k) * step, hood = new THREE.CylinderGeometry(r * 1.22, r * 1.12, r * 1.9, 12, 1, true, Math.PI * -0.72, Math.PI * 1.44);
    hood.rotateX(Math.PI / 2); hood.rotateZ(Math.PI); hood.translate(0, y, 0.095 + r * 0.95);   // open below, like the peak of a cap
    parts.push(hood.toNonIndexed());
    const rim = new THREE.TorusGeometry(r * 1.12, 0.012, 5, 14); rim.translate(0, y, 0.1); parts.push(rim.toNonIndexed());
  }
  return mergeGeometries(parts);
}
function armGeo() {
  const V = (x, y) => new THREE.Vector3(x, y, 0);
  const top = new THREE.QuadraticBezierCurve3(V(0, 0), V(-ARM * 0.5, 0.16), V(-ARM, 0.26)), strut = new THREE.QuadraticBezierCurve3(V(0, -1.05), V(-0.12, -0.12), V(-ARM * 0.42, 0.13));
  return mergeGeometries([new THREE.TubeGeometry(top, 6, 0.045, 7), new THREE.TubeGeometry(strut, 8, 0.024, 6), new THREE.CylinderGeometry(0.085, 0.085, 0.16, 8)].map((g) => g.toNonIndexed()));
}

export class SignalsSystem {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.group = new THREE.Group();
    this.group.name = 'Signals';
    scene.add(this.group);
    this.junctions = [];
    this.lensIm = null;
    this.lensSlots = []; // { ji, grp, isPed, kind }
    this._all = [];
    this._vx = this._vz = 1e9;
    this._t = 0;
    this._last = -1;
    this._tmpCol = new THREE.Color();
  }

  _im(name, geo, mat, xfs, castShadow = false, cells = null) {
    if (!xfs.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, xfs.length);
    im.name = name;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    for (let i = 0; i < xfs.length; i++) im.setMatrixAt(i, xfs[i]);
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.group.add(im);
    if (cells) im.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 1));
    this._all.push({ im, mats: im.instanceMatrix.array.slice(), pick: null, cells });
    this._vx = 1e9;   // a sheet that loads later (road signs) joins the current view
    return im;
  }

  // Only what stands within VIEW of the camera is sent to the GPU: the big city has 4x the signals of the Chuy strip,
  // and a head is 3 px tall at that distance.
  view(x, z) {
    if (Math.abs(x - this._vx) < 20 && Math.abs(z - this._vz) < 20) return;
    this._vx = x; this._vz = z;
    for (const a of this._all) {
      const M = a.mats, out = a.im.instanceMatrix.array, pick = a.pick = [];
      for (let i = 0; i * 16 < M.length; i++) {
        const o = i * 16, dx = M[o + 12] - x, dz = M[o + 14] - z;
        if (dx * dx + dz * dz > VIEW * VIEW) continue;
        out.set(M.subarray(o, o + 16), pick.length * 16);
        if (a.cells) a.im.geometry.attributes.aCell.array[pick.length] = a.cells[i];
        pick.push(i);
      }
      a.im.count = pick.length;
      a.im.visible = pick.length > 0;
      a.im.instanceMatrix.needsUpdate = true;
      if (a.cells) a.im.geometry.attributes.aCell.needsUpdate = true;
      if (pick.length) a.im.computeBoundingSphere();
    }
    this._applyStates();
  }

  setup(data, parked = []) {
    this.junctions = data.junctions || [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x85888a, metalness: 0.25, roughness: 0.6 });
    const black = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.7, side: THREE.DoubleSide });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const poleXfs = [];
    const armXfs = [];
    const vehBoxXfs = [];
    const signXfs = [], signCells = [];
    const pedBoxXfs = [];
    const lensXfs = [];

    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();

    const pushPole = (x, y, z, h, r) => {
      poleXfs.push(new THREE.Matrix4().compose(pos.set(x, y + h * 0.5, z), q.identity(), sc.set(r, h, r)));
      this.physics.addCircle(x, z, r + 0.04, h);
    };
    const pushLocal = (parentM, lx, ly, lz, rotX = 0) => {
      const lm = new THREE.Matrix4();
      if (rotX) lm.makeRotationX(rotX);
      lm.setPosition(lx, ly, lz);
      return parentM.clone().multiply(lm);
    };
    const pushVehHead = (x, y, z, yaw, ji, grp, k0 = 1) => {
      q.setFromAxisAngle(up, yaw);
      m.compose(pos.set(x, y, z), q, sc.set(k0, k0, k0));
      vehBoxXfs.push(m.clone());
      for (let k = 0; k < 3; k++) {
        lensXfs.push(pushLocal(m, 0, 0.32 - k * 0.32, 0.105, Math.PI * 0.5));
        this.lensSlots.push({ ji, grp, isPed: false, kind: k });
      }
    };
    const pushSign = (x, y, z, yaw, kind, size) => {
      signXfs.push(new THREE.Matrix4().compose(pos.set(x + Math.sin(yaw) * 0.09, y, z + Math.cos(yaw) * 0.09), q.setFromAxisAngle(up, yaw), sc.set(size, size, 1)));
      signCells.push(SIGN[kind] ?? 0);
    };
    const pushPedHead = (x, y, z, yaw, ji, grp) => {
      q.setFromAxisAngle(up, yaw);
      m.compose(pos.set(x, y, z), q, sc.set(1, 1, 1));
      pedBoxXfs.push(m.clone());
      for (let k = 0; k < 2; k++) {
        lensXfs.push(pushLocal(m, 0, k === 0 ? 0.13 : -0.13, 0.095, Math.PI * 0.5));
        this.lensSlots.push({ ji, grp, isPed: true, kind: k });
      }
    };

    // lanes in cells of 32 m: nothing is planted on the road
    const grid = new Map(), key = (x, z) => Math.floor(x / 32) * 65536 + Math.floor(z / 32);
    for (const l of data.lanes || []) for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
      for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, c = key(x, z); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(x, z); }
    }
    const onRoad = (x, z) => {
      for (let i = -1; i < 2; i++) for (let k = -1; k < 2; k++) { const P = grid.get(key(x + i * 32, z + k * 32)); if (P) for (let n = 0; n < P.length; n += 2) if ((P[n] - x) ** 2 + (P[n + 1] - z) ** 2 < 5.3) return true; }
      return false;
    };
    const cars = new Set(), cell = (x, z) => Math.round(x / 1.5) * 65536 + Math.round(z / 1.5);
    for (const [x, z, yaw] of parked) for (let k = -2; k <= 2; k++) for (const e of [-0.7, 0.7]) cars.add(cell(x + Math.sin(yaw) * k * 1.15 + Math.cos(yaw) * e, z + Math.cos(yaw) * k * 1.15 - Math.sin(yaw) * e));
    const taken = [];

    for (let ji = 0; ji < this.junctions.length; ji++) {
      const j = this.junctions[ji];
      if (!j.sig) continue;
      const [cx, cz] = j.c;
      for (const lg of j.legs || []) {
        const [ux, uz] = lg.u;
        const g = lg.grp;
        const rx = uz, rz = -ux;
        const half = lg.w * 0.5;
        const yaw = Math.atan2(ux, uz);
        if (lg.pole) {
          const [px, pz] = lg.pole;
          const len = half < 5 ? 2.1 : Math.min(half * 0.45, 4.4), H = 5.25;
          pushPole(px, 0.15, pz, H, 0.075);
          armXfs.push(new THREE.Matrix4().compose(pos.set(px, H + 0.05, pz), q.setFromAxisAngle(up, yaw), sc.set(len / ARM, 1, 1)));
          pushVehHead(px - rx * (len + 0.05) + ux * 0.1, H + 0.12, pz - rz * (len + 0.05) + uz * 0.1, yaw, ji, g);
          pushVehHead(px - rx * 0.26, 2.95, pz - rz * 0.26, yaw, ji, g, 0.78);
          pushSign(px, H - 0.28, pz, yaw, g === 0 ? 'main' : 'giveway', 0.78);
          pushSign(px + rx * 0.36, 2.85, pz + rz * 0.36, yaw, 'crossing', 0.68);
          taken.push([px, pz]);
          const sx = px + ux * 3.4, sz = pz + uz * 3.4;                        // the white plate at the stop line
          if (!onRoad(sx, sz)) { pushPole(sx, 0.15, sz, 2.25, 0.028); pushSign(sx, 2.32, sz, yaw, 'stop', 0.95); }
        }
        const zcx = cx + ux * lg.rz, zcz = cz + uz * lg.rz;
        for (const e of lg.ped || []) {
          pushPole(e[0], 0.15, e[1], 2.6, 0.05);
          pushPedHead(e[0], 2.5, e[1], Math.atan2(zcx - e[0], zcz - e[1]), ji, g);
        }
      }
    }

    // Road signs. The old strip has its own; every other crossing gets the blue one on the right-hand side of both directions,
    // some with parking behind the crossing or no stopping before it
    for (const [x, z, yaw, t] of data.signs || []) {
      if (taken.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < 30)) continue;
      pushPole(x, 0.15, z, 2.75, 0.03); pushSign(x, 2.5, z, yaw, t, t === 'main' ? 0.75 : 0.7); taken.push([x, z]);
    }
    const old = taken.slice(), near = (P, x, z, d) => P.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d);
    for (const [x, z, yaw, w] of data.crossings || []) for (const sg of [1, -1]) {
      const dx = Math.sin(yaw) * sg, dz = Math.cos(yaw) * sg, px = x - dz * (w / 2 + 0.95), pz = z + dx * (w / 2 + 0.95), face = Math.atan2(-dx, -dz);
      const h = Math.abs(Math.sin(px * 12.9898 + pz * 78.233) * 43758.5453) % 1;
      const put = (along, kind, H, size, second) => {
        const sx = px + dx * along, sz = pz + dz * along; if (onRoad(sx, sz) || cars.has(cell(sx, sz))) return;
        pushPole(sx, 0.15, sz, H + 0.3, 0.03); pushSign(sx, H, sz, face, kind, size); if (second) pushSign(sx, H - 0.72, sz, face, second, size);
      };
      if (!near(old, px, pz, 13)) put(-2.7, h < 0.12 && w > 9 ? 'ahead' : 'crossing', h < 0.12 && w > 9 ? 3.1 : 2.5, 0.7, h < 0.12 && w > 9 ? 'crossing' : null);
      if (w > 7.5 && h > 0.62) put(15, 'park', 2.6, 0.95); else if (w > 9 && h > 0.34) put(-17, 'nostop', 2.5, 0.8);
    }

    this._im('SigPoles', new THREE.CylinderGeometry(0.85, 1.0, 1.0, 8), poleMat, poleXfs, true);
    this._im('SigArms', armGeo(), poleMat, armXfs, true);
    this._im('SigVehBox', headGeo(3, 0.105, 0.31, 0.32), black, vehBoxXfs, true);
    this._im('SigPedBox', headGeo(2, 0.092, 0.27, 0.27), black, pedBoxXfs, false);

    if (lensXfs.length) {
      this.lensIm = this._im('SigLenses', new THREE.CylinderGeometry(0.1, 0.1, 0.02, 14), lensMat, lensXfs, false);
      this.lensIm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(lensXfs.length * 3), 3);
    }
    this._buildSigns(signXfs, signCells);
    this._applyStates();
  }

  _buildSigns(xfs, cells) {
    if (!xfs.length) return;
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
    const c = cv.getContext('2d'), at = (n) => c.setTransform(1, 0, 0, 1, (n % 4) * 256, Math.floor(n / 4) * 256);
    const plate = (x, y, w, h, col, edge = '#f4f4f0') => { c.fillStyle = edge; c.beginPath(); c.roundRect(x, y, w, h, 14); c.fill(); c.fillStyle = col; c.beginPath(); c.roundRect(x + 7, y + 7, w - 14, h - 14, 9); c.fill(); };
    c.textAlign = 'center'; c.textBaseline = 'middle';
    at(SIGN.park); plate(44, 4, 168, 168, '#1450a8'); c.fillStyle = '#fff'; c.font = 'bold 142px Arial, sans-serif'; c.fillText('P', 131, 95);
    plate(44, 180, 168, 70, '#f4f4f0', '#22252a'); c.fillStyle = '#1b1d20'; c.font = 'bold 44px Arial, sans-serif'; c.fillText('8 – 20', 128, 218);
    at(SIGN.nostop); for (const [r, col] of [[122, '#f4f4f0'], [116, '#c8161d'], [90, '#1450a8']]) { c.fillStyle = col; c.beginPath(); c.arc(128, 128, r, 0, 7); c.fill(); }
    c.strokeStyle = '#c8161d'; c.lineWidth = 25; for (const k of [1, -1]) { c.beginPath(); c.moveTo(128 - 70, 128 - 70 * k); c.lineTo(128 + 70, 128 + 70 * k); c.stroke(); }
    at(SIGN.stop); plate(3, 82, 250, 92, '#f4f4f0', '#22252a'); c.fillStyle = '#15171a'; c.font = 'bold 62px Arial, sans-serif'; c.letterSpacing = '5px'; c.fillText('СТОП', 130, 132); c.letterSpacing = '0px';
    at(SIGN.ahead); plate(8, 8, 240, 240, '#1450a8'); c.fillStyle = '#fff'; c.beginPath(); for (const [x, y] of [[128, 34], [196, 112], [152, 112], [152, 222], [104, 222], [104, 112], [60, 112]]) c.lineTo(x, y); c.fill();
    c.setTransform(1, 0, 0, 1, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
    new THREE.ImageLoader().load('/assets/chuy/tex/road_signs.png', (img) => { c.drawImage(img, 0, 0); tex.needsUpdate = true; });
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'road-signs-sheet';
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCell;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (uv + vec2(mod(aCell, 4.0), 1.0 - floor(aCell / 4.0))) * vec2(0.25, 0.5);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.30, 0.31, 0.32);')   // bare metal behind
        .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, diffuseColor.rgb * 0.8);\n#include <opaque_fragment>');   // a street lamp a metre away burnt the plate out white
    };
    this._im('RoadSigns', new THREE.PlaneGeometry(1, 1), mat, xfs, false, cells);
  }

  _cycleLen() {
    return GREEN[0] + GREEN[1] + 2 * (AMBER + ALL_RED);
  }

  state(ji, grp) {
    const j = this.junctions[ji];
    if (!j || !j.sig) return 2;
    const L = this._cycleLen();
    const off = j.c[0] / 11.0;
    const t = (((this._t - off) % L) + L) % L;
    const g0End = GREEN[0];
    const a0End = g0End + AMBER;
    const r0End = a0End + ALL_RED;
    const g1End = r0End + GREEN[1];
    const a1End = g1End + AMBER;
    if (grp === 0) return t < g0End ? 2 : t < a0End ? 1 : 0;
    if (t < r0End) return 0;
    return t < g1End ? 2 : t < a1End ? 1 : 0;
  }

  _applyStates() {
    if (!this.lensIm) return;
    const vehOn = [0xff2a1e, 0xffa624, 0x22ff9a];
    const vehOff = [0x1f0605, 0x241404, 0x052414];
    const pedOn = [0xff281a, 0x33ff99];
    const pedOff = [0x1f0605, 0x052414];
    const pick = this._all.find((a) => a.im === this.lensIm)?.pick, n = pick ? pick.length : this.lensSlots.length;
    for (let i = 0; i < n; i++) {
      const s = this.lensSlots[pick ? pick[i] : i];
      const st = this.state(s.ji, s.grp);
      if (s.isPed) {
        const walk = st === 0 && this.state(s.ji, 1 - s.grp) === 2;
        const on = s.kind === 0 ? !walk : walk;
        this._tmpCol.setHex(on ? pedOn[s.kind] : pedOff[s.kind]);
      } else {
        this._tmpCol.setHex(st === s.kind ? vehOn[s.kind] : vehOff[s.kind]);
      }
      this.lensIm.setColorAt(i, this._tmpCol);
    }
    this.lensIm.instanceColor.needsUpdate = true;
  }

  update(dt) {
    this._t += dt;
    if (Math.abs(this._t - this._last) > 0.25) {
      this._last = this._t;
      this._applyStates();
    }
  }

  // The junction whose stop line lies 0..max m ahead of the bumper at (px, pz): { x, z, r, ahead }, or null
  boxAhead(px, pz, fx, fz, max = 10) {
    for (const j of this.junctions) {
      const dx = px - j.c[0], dz = pz - j.c[1];
      if (dx * dx + dz * dz > 1600) continue;
      for (const lg of j.legs || []) {
        if (!lg.in) continue;
        const [ux, uz] = lg.u;
        if (-fx * ux - fz * uz < 0.75) continue;
        const ahead = dx * ux + dz * uz - lg.rs, lat = Math.abs(dx * uz - dz * ux);
        if (ahead > -0.5 && ahead < max && lat < lg.w * 0.5 + 1) return { x: j.c[0], z: j.c[1], r: lg.rs, ahead: Math.max(0, ahead) };
      }
    }
    return null;
  }

  // A street with two carriageways has two crossings, but the map gives a light to one of them only. Cars that come to the
  // other one from outside obey the same light; those between the two just leave.
  twinRed(b, px, pz, fx, fz) {
    const j = this.junctions[b.twin], [cx, cz] = j.c;
    if ((px - cx) * (b.x - cx) + (pz - cz) * (b.z - cz) < (b.x - cx) ** 2 + (b.z - cz) ** 2 - 4 && Math.abs((px - cx) * (b.z - cz) - (pz - cz) * (b.x - cx)) / Math.hypot(b.x - cx, b.z - cz) < 8) return false;
    let g = null, best = 0.75;
    for (const lg of j.legs || []) { const d = Math.abs(fx * lg.u[0] + fz * lg.u[1]); if (d > best) { best = d; g = lg; } }
    if (!g) return false;
    const st = this.state(b.twin, g.grp);
    return st === 0 || (st === 1 && b.ahead > 9);
  }

  stopDistance(px, pz, fx, fz) {
    let best = Infinity;
    const fl = Math.hypot(fx, fz) || 1;
    const fnx = fx / fl, fnz = fz / fl;
    for (let ji = 0; ji < this.junctions.length; ji++) {
      const j = this.junctions[ji];
      if (!j.sig) continue;
      const [cx, cz] = j.c;
      const ddx = px - cx, ddz = pz - cz;
      if (ddx * ddx + ddz * ddz > 4900) continue;
      for (const lg of j.legs || []) {
        if (!lg.in || lg.inner) continue;
        const [ux, uz] = lg.u;
        const incx = -ux, incz = -uz;
        if (fnx * incx + fnz * incz < 0.75) continue;
        const st = this.state(ji, lg.grp);
        if (st === 2) continue;
        const sx = cx + ux * lg.rs, sz = cz + uz * lg.rs;
        const ahead = (sx - px) * incx + (sz - pz) * incz;
        if (ahead < -0.5 || ahead > 45.0) continue;
        if (st === 1 && ahead < 9.0) continue;
        const rx = -incz, rz = incx;
        const lat = (px - cx) * rx + (pz - cz) * rz;
        const half = lg.w * 0.5;
        const lo = lg.oneway ? -half : -0.5;
        if (lat < lo || lat > half + 1.0) continue;
        if (ahead < best) best = ahead;
      }
    }
    return best;
  }
}
