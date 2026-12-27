import * as THREE from 'three';
import { SIGN_UV } from './config.js';

// Batched InstancedMesh port of ChuySignals.gd:
// Cuts 1,741 individual draw calls -> ~14 draw calls while keeping working two-phase
// green-wave traffic lights, pedestrian heads, road signs, and stopDistance() for AI traffic!
const GREEN = [22.0, 18.0];
const AMBER = 3.0;
const ALL_RED = 2.0;
const VIEW = 300;   // m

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

  _im(name, geo, mat, xfs, castShadow = false) {
    if (!xfs.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, xfs.length);
    im.name = name;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    for (let i = 0; i < xfs.length; i++) im.setMatrixAt(i, xfs[i]);
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.group.add(im);
    this._all.push({ im, mats: im.instanceMatrix.array.slice(), pick: null });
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
        pick.push(i);
      }
      a.im.count = pick.length;
      a.im.visible = pick.length > 0;
      a.im.instanceMatrix.needsUpdate = true;
      if (pick.length) a.im.computeBoundingSphere();
    }
    this._applyStates();
  }

  setup(data) {
    this.junctions = data.junctions || [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5c5e61, metalness: 0.6, roughness: 0.55 });
    const black = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.7 });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const poleXfs = [];
    const beamXfs = [];
    const backWhiteXfs = [];
    const backBlackXfs = [];
    const vehBoxXfs = [];
    const visorXfs = [];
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
    const pushBeam = (a, b, r) => {
      const d = b.clone().sub(a);
      const len = d.length();
      const bq = new THREE.Quaternion().setFromUnitVectors(up, d.normalize());
      beamXfs.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), bq, sc.set(r, len, r)));
    };
    const pushLocal = (parentM, lx, ly, lz, rotX = 0) => {
      const lm = new THREE.Matrix4();
      if (rotX) lm.makeRotationX(rotX);
      lm.setPosition(lx, ly, lz);
      return parentM.clone().multiply(lm);
    };
    const pushVehHead = (x, y, z, yaw, ji, grp) => {
      q.setFromAxisAngle(up, yaw);
      m.compose(pos.set(x, y, z), q, sc.set(1, 1, 1));
      backWhiteXfs.push(pushLocal(m, 0, 0, -0.13));
      backBlackXfs.push(pushLocal(m, 0, 0, -0.105));
      vehBoxXfs.push(m.clone());
      for (let k = 0; k < 3; k++) {
        const ly = 0.32 - k * 0.32;
        lensXfs.push(pushLocal(m, 0, ly, 0.115, Math.PI * 0.5));
        this.lensSlots.push({ ji, grp, isPed: false, kind: k });
        visorXfs.push(pushLocal(m, 0, ly + 0.13, 0.19));
      }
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
          pushPole(px, 0.15, pz, 3.4, 0.065);
          pushVehHead(px, 3.05, pz, yaw, ji, g);
          if (half >= 6.0) {
            const armLen = Math.min(half * 0.75, 7.0);
            const tx = px - rx * armLen, tz = pz - rz * armLen;
            pushPole(px, 0.15, pz, 6.0, 0.11);
            pushBeam(new THREE.Vector3(px, 5.95, pz), new THREE.Vector3(tx, 5.95, tz), 0.07);
            pushVehHead(tx, 5.3, tz, yaw, ji, g);
          }
        }
        const zcx = cx + ux * lg.rz, zcz = cz + uz * lg.rz;
        for (const e of lg.ped || []) {
          pushPole(e[0], 0.15, e[1], 2.6, 0.05);
          pushPedHead(e[0], 2.5, e[1], Math.atan2(zcx - e[0], zcz - e[1]), ji, g);
        }
      }
    }

    // Road sign poles batched in same poleInstancedMesh
    const signs = data.signs || [];
    const signBuckets = new Map();
    for (const s of signs) {
      const [x, z, yaw, t] = s;
      pushPole(x, 0.15, z, 2.75, 0.03);
      const sz = t === 'main' ? 0.75 : 0.7;
      q.setFromAxisAngle(up, yaw);
      const sm = new THREE.Matrix4().compose(pos.set(x, 2.5, z), q, sc.set(sz, sz, 1));
      const off = new THREE.Matrix4().makeTranslation(0, 0, 0.035);
      sm.multiply(off);
      const key = SIGN_UV[t] !== undefined ? t : 'crossing';
      if (!signBuckets.has(key)) signBuckets.set(key, []);
      signBuckets.get(key).push(sm);
    }

    this._im('SigPoles', new THREE.CylinderGeometry(0.8, 1.0, 1.0, 8), poleMat, poleXfs, true);
    this._im('SigBeams', new THREE.CylinderGeometry(1.0, 1.0, 1.0, 6), poleMat, beamXfs, false);
    this._im('SigBackW', new THREE.BoxGeometry(0.56, 1.22, 0.03), white, backWhiteXfs, false);
    this._im('SigBackB', new THREE.BoxGeometry(0.50, 1.16, 0.04), black, backBlackXfs, false);
    this._im('SigVehBox', new THREE.BoxGeometry(0.30, 0.98, 0.22), black, vehBoxXfs, false);
    this._im('SigVisors', new THREE.BoxGeometry(0.26, 0.02, 0.16), black, visorXfs, false);
    this._im('SigPedBox', new THREE.BoxGeometry(0.26, 0.56, 0.18), black, pedBoxXfs, false);

    if (lensXfs.length) {
      this.lensIm = this._im('SigLenses', new THREE.CylinderGeometry(0.095, 0.095, 0.03, 10), lensMat, lensXfs, false);
      this.lensIm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(lensXfs.length * 3), 3);
    }
    this._buildSigns(signBuckets);
    this._applyStates();
  }

  _buildSigns(signBuckets) {
    if (!signBuckets.size) return;
    new THREE.TextureLoader().load('/assets/chuy/tex/road_signs.png', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = true;
      tex.anisotropy = 16;
      const geo = new THREE.PlaneGeometry(1, 1);
      for (const [key, xfs] of signBuckets.entries()) {
        const idx = SIGN_UV[key] ?? 0;
        const mt = tex.clone();
        mt.needsUpdate = true;
        mt.offset.set(idx * 0.25, 0);
        mt.repeat.set(0.25, 1);
        const mat = new THREE.MeshStandardMaterial({
          map: mt, alphaTest: 0.5, roughness: 0.45, side: THREE.DoubleSide,
        });
        this._im(`RoadSigns_${key}`, geo, mat, xfs, false);
      }
    });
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
