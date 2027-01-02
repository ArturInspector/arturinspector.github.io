import { height } from './terrain.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { draco } from './draco.js';
import { PLAYER_CFG, lerp, lerpAngle, clamp } from './config.js';
import { createCarShadowMaterial } from './shaders.js';
import { eyeOf } from './seat.js';
import { cleanMintIdleClip, rebindMintToStandingFrame, fixMintLegWeights } from './peds.js';

export const PLAYER_SKINS = [
  { id: 'rb_male_17', label: 'Курьер', file: '/web-assets/characters/rocketbox/Male_Adult_17.glb?v=2', flip: 0, rig: 'rb', height: 1.78 },
  { id: 'rb_male_10', label: 'Спорт', file: '/web-assets/characters/rocketbox/Male_Adult_10.glb?v=2', flip: 0, rig: 'rb', height: 1.76 },
  { id: 'rb_delivery', label: 'Фланель', file: '/web-assets/characters/rocketbox/Delivery_Male_01.glb?v=2', flip: 0, rig: 'rb', height: 1.79 },
  { id: 'rb_male_04', label: 'Худи', file: '/web-assets/characters/rocketbox/Male_Adult_04.glb?v=2', flip: 0, rig: 'rb', height: 1.77 },
  { id: 'rb_female_11', label: 'Девушка', file: '/web-assets/characters/rocketbox/Female_Adult_11.glb?v=2', flip: 0, rig: 'rb', height: 1.67 },
  { id: 'nurik', label: 'Нурик', file: '/web-assets/characters/courier_nurik.glb', flip: Math.PI, rig: 'mixamo', height: 1.74 },
];

const RIDE_TARGETS = {
  // Exact directions in avatarYaw space (+Z forward, +Y up, +X left) matched to scooter GLB
  lThigh: new THREE.Vector3(0.31, -0.44, 0.84).normalize(),
  rThigh: new THREE.Vector3(-0.31, -0.44, 0.84).normalize(),
  lShin: new THREE.Vector3(-0.02, -0.96, -0.29).normalize(),
  rShin: new THREE.Vector3(0.02, -0.96, -0.29).normalize(),
  lUpperArm: new THREE.Vector3(0.58, -0.44, 0.68).normalize(),
  rUpperArm: new THREE.Vector3(-0.58, -0.44, 0.68).normalize(),
  lForeArm: new THREE.Vector3(0.04, -0.22, 0.97).normalize(),
  rForeArm: new THREE.Vector3(-0.04, -0.22, 0.97).normalize(),
  spine: new THREE.Vector3(0.0, 0.96, 0.28).normalize(),
};

function styleMintSkin(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map((m) => {
      if (!m) return m;
      const cm = m.clone();
      cm.roughness = Math.max(cm.roughness ?? 0.82, 0.78);
      cm.metalness = 0.0;
      cm.envMapIntensity = 0.75;
      return cm;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
  });
}

function measureObjectBounds(root, localSpace = false) {
  root.updateMatrixWorld(true);
  const bb = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    if (localSpace && !o.isSkinnedMesh) return;
    const pos = o.geometry.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / 2500));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i);
      if (!localSpace) v.applyMatrix4(o.matrixWorld);
      bb.expandByPoint(v);
    }
  });
  return bb;
}

// Grounded modern Bishkek courier (ped_bishkek_1 clothed human rig + beveled insulated thermal backpack)
function styleCourier(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map((m) => {
      if (!m) return m;
      const cm = m.clone();
      const nm = (cm.name || '').toLowerCase();
      if (nm.includes('jacket')) {
        cm.color.setHex(0xb88e22); // grounded mustard-ochre courier windbreaker (never neon)
        cm.roughness = 0.88;
        cm.metalness = 0.0;
      } else if (nm.includes('pants')) {
        cm.color.setHex(0x21242b);
        cm.roughness = 0.90;
        cm.metalness = 0.0;
      } else if (nm.includes('shoe')) {
        cm.color.setHex(0x24262b);
        cm.roughness = 0.82;
        cm.metalness = 0.0;
      } else if (nm.includes('skin')) {
        cm.color.setHex(0xb88a68);
        cm.roughness = 0.78;
        cm.metalness = 0.0;
      } else if (nm.includes('hair')) {
        cm.color.setHex(0x181310);
        cm.roughness = 0.88;
        cm.metalness = 0.0;
      } else if (nm.includes('cap')) {
        cm.color.setHex(0x1d2026);
        cm.roughness = 0.94;
        cm.metalness = 0.0;
      }
      return cm;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
  });
}

// Sculpted beveled thermal courier backpack (no primitive flat BoxGeometry cube!)
function buildThermalBackpack() {
  const bag = new THREE.Group();
  bag.name = 'CourierBackpack';
  const nylon = new THREE.MeshStandardMaterial({ color: 0xc2951e, roughness: 0.88, metalness: 0.0 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.82, metalness: 0.08 });
  const refl = new THREE.MeshStandardMaterial({ color: 0xcfd4d9, roughness: 0.35, metalness: 0.45 });

  // Rounded main shell using beveled ExtrudeGeometry
  const s = new THREE.Shape();
  const w = 0.19, h = 0.21, r = 0.045;
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
  const bodyGeo = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 3 });
  bodyGeo.center();
  const body = new THREE.Mesh(bodyGeo, nylon);
  body.castShadow = true;
  bag.add(body);

  // Dark padded top lid flap & seam lip
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.045, 0.265), trim);
  lid.position.set(0, 0.20, 0);
  bag.add(lid);
  // Reflective safety band across back + vertical buckle straps
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.405, 0.038, 0.012), refl);
  band.position.set(0, 0.04, -0.135);
  bag.add(band);
  for (const sx of [-0.11, 0.11]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.40, 0.018), trim);
    strap.position.set(sx, 0.0, -0.135);
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.34, 0.16), trim);
    shoulder.position.set(sx, 0.05, 0.14);
    shoulder.rotation.x = 0.25;
    bag.add(strap, shoulder);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 6, 12, Math.PI), trim);
  handle.position.set(0, 0.225, 0);
  bag.add(handle);
  return bag;
}
// where the wrists are when the hands lie on the grips of the scooter, metres from its middle
const GRIP = { x: 0.39, y: 1.15, z: 0.215 };
const BAR_O = new THREE.Vector3(0, 1.083, 0.353), BAR_AX = new THREE.Vector3(0, 0.946, -0.325).normalize();

const SEAT_NEAR = 0.14;      // from the driver's seat the wheel and the door are an arm away

export class PlayerController {
  constructor(scene, camera, physics) {
    this.scene = scene;
    this.camera = camera;
    this.physics = physics;

    this.root = new THREE.Group();
    this.root.name = 'Player';
    scene.add(this.root);

    this.position = this.root.position;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.onFloor = true;
    this.yaw = 0;
    this.camYaw = Math.PI;
    this.camPitch = -0.16;
    this.driving = false;
    this.biking = false;
    this.car = null;
    this.bike = null;
    this.carrying = false;
    this.shotLock = false;
    this._mouseMovedAt = 0;
    this.view = 0; this._near = camera.near;      // cycleView(): behind, further, bonnet, cabin
    this._springCur = PLAYER_CFG.camSpringFoot;
    this._zoomOffset = 0;
    this._pivPos = new THREE.Vector3();
    this._pivInit = false;
    this._shake = 0;

    this.avatar = null;
    this.avatarYaw = null;
    this.mixer = null;
    this.actions = {};
    this.curAnim = '';
    this.bag = null;
    this.skinId = 'rb_male_17';
    this._skinRig = 'rb';
    this._skinCache = new Map();
    this.lookSens = 1;
    this._skinSeq = 0;
    this._loader = new GLTFLoader();
    this._loader.setDRACOLoader(draco());
    this._tmpV1 = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpV3 = new THREE.Vector3();
    this._tmpQ1 = new THREE.Quaternion();
    this._tmpQ2 = new THREE.Quaternion();
    this._tmpQ3 = new THREE.Quaternion();
    this._tmpQ4 = new THREE.Quaternion();
    this.listeners = { enter: [], exit: [], enterBike: [], exitBike: [] };
  }

  onEnterCar(fn) { this.listeners.enter.push(fn); }
  onExitCar(fn) { this.listeners.exit.push(fn); }
  onEnterBike(fn) { this.listeners.enterBike.push(fn); }
  onExitBike(fn) { this.listeners.exitBike.push(fn); }

  _collectBones(root, rig) {
    const bones = {};
    root.traverse((o) => {
      if (!o.isBone) return;
      const n = o.name;
      if (rig === 'rb') {
        // GLTFLoader sanitizes spaces to '_' ('Bip01 L Thigh' -> 'Bip01_L_Thigh')
        if (/Pelvis$/i.test(n)) bones.hips = o;
        else if (/Spine1$/i.test(n)) bones.spine = o;
        else if (/Neck$/i.test(n)) bones.neck = o;
        else if (/Head$/i.test(n)) bones.head = o;
        else if (/L_Thigh$/i.test(n)) bones.lUpLeg = o;
        else if (/L_Calf$/i.test(n)) bones.lLeg = o;
        else if (/L_Foot$/i.test(n)) bones.lFoot = o;
        else if (/R_Thigh$/i.test(n)) bones.rUpLeg = o;
        else if (/R_Calf$/i.test(n)) bones.rLeg = o;
        else if (/R_Foot$/i.test(n)) bones.rFoot = o;
        else if (/L_UpperArm$/i.test(n)) bones.lArm = o;
        else if (/L_Forearm$/i.test(n)) bones.lFore = o;
        else if (/L_Hand$/i.test(n)) bones.lHand = o;
        else if (/R_UpperArm$/i.test(n)) bones.rArm = o;
        else if (/R_Forearm$/i.test(n)) bones.rFore = o;
        else if (/R_Hand$/i.test(n)) bones.rHand = o;
      } else if (rig === 'ped') {
        // GLTFLoader strips '.' via PropertyBinding.sanitizeNodeName ('UpperLeg.L' -> 'UpperLegL')!
        if (/^Hips$/i.test(n)) bones.hips = o;
        else if (/^Torso$/i.test(n)) bones.spine = o;
        else if (/^Neck$/i.test(n)) bones.neck = o;
        else if (/^UpperLeg\.?L$/i.test(n)) bones.lUpLeg = o;
        else if (/^LowerLeg\.?L$/i.test(n)) bones.lLeg = o;
        else if (/^Foot\.?L$/i.test(n)) bones.lFoot = o;
        else if (/^UpperLeg\.?R$/i.test(n)) bones.rUpLeg = o;
        else if (/^LowerLeg\.?R$/i.test(n)) bones.rLeg = o;
        else if (/^Foot\.?R$/i.test(n)) bones.rFoot = o;
        else if (/^UpperArm\.?L$/i.test(n)) bones.lArm = o;
        else if (/^LowerArm\.?L$/i.test(n)) bones.lFore = o;
        else if (/^Palm\.?L$/i.test(n)) bones.lHand = o;
        else if (/^UpperArm\.?R$/i.test(n)) bones.rArm = o;
        else if (/^LowerArm\.?R$/i.test(n)) bones.rFore = o;
        else if (/^Palm\.?R$/i.test(n)) bones.rHand = o;
      } else {
        if (/LeftUpLeg$/i.test(n)) bones.lUpLeg = o;
        else if (/RightUpLeg$/i.test(n)) bones.rUpLeg = o;
        else if (/LeftLeg$/i.test(n)) bones.lLeg = o;
        else if (/RightLeg$/i.test(n)) bones.rLeg = o;
        else if (/LeftArm$/i.test(n)) bones.lArm = o;
        else if (/RightArm$/i.test(n)) bones.rArm = o;
        else if (/LeftForeArm$/i.test(n)) bones.lFore = o;
        else if (/RightForeArm$/i.test(n)) bones.rFore = o;
        else if (/Spine$/i.test(n)) bones.spine = o;
        else if (/Hips$/i.test(n)) bones.hips = o;
      }
    });
    return bones;
  }

  async _loadSkinEntry(def) {
    if (this._skinCache.has(def.id)) return this._skinCache.get(def.id);
    const gltf = await this._loader.loadAsync(def.file);
    const root = gltf.scene;
    if (def.rig === 'ped') {
      const rawIdle = gltf.animations.find((c) => /idle/i.test(c.name));
      rebindMintToStandingFrame(root, rawIdle);
      fixMintLegWeights(root);
    }
    root.rotation.y = def.flip;
    if (def.rig === 'rb' || def.rig === 'ped') styleMintSkin(root);
    else styleCourier(root);

    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    for (const clip of gltf.animations) {
      const nm = clip.name.toLowerCase();
      let key = null;
      if (/ride/.test(nm)) key = 'ride';
      else if (/sit/.test(nm)) key = 'sit';
      else if (/run/.test(nm)) key = 'run';
      else if (/walk/.test(nm)) key = 'walk';
      else if (/idle/.test(nm)) key = 'idle';
      if (key && !actions[key]) {
        const useClip = (key === 'idle' && def.rig === 'ped') ? cleanMintIdleClip(clip) : clip;
        const act = mixer.clipAction(useClip);
        act.setLoop(THREE.LoopRepeat, Infinity);
        actions[key] = act;
      }
    }
    if (actions.idle) {
      actions.idle.reset().setEffectiveWeight(1.0).play();
      mixer.setTime(0);
    }

    let baseX = 0;
    let baseY = 0;
    let baseZ = 0;
    const bones = this._collectBones(root, def.rig);
    let hipRestY = 0.84;
    if (def.rig === 'rb' || def.rig === 'ped') {
      // Both Rocketbox Bip01 (scale 0.01) and Mint.gg PedRig (scale 100) encode armature scale cancelled
      // by inverseBindMatrices; measure raw SkinnedMesh positions to avoid scale collapse/blowup!
      const bb = measureObjectBounds(root, true);
      const h = Math.max(0.2, bb.max.y - bb.min.y);
      const targetH = def.height || 1.76;
      const norm = targetH / h;
      root.scale.multiplyScalar(norm);
      baseX = -((bb.min.x + bb.max.x) * 0.5) * norm;
      baseY = -bb.min.y * norm;
      baseZ = -((bb.min.z + bb.max.z) * 0.5) * norm;
      root.position.set(baseX, baseY, baseZ);
      root.updateMatrixWorld(true);
      if (bones.hips) {
        const pH = bones.hips.getWorldPosition(new THREE.Vector3());
        hipRestY = clamp(pH.y, 0.55, 1.15);
      }
    }

    const entry = { def, root, mixer, actions, bones, baseX, baseY, baseZ, hipRestY };
    this._skinCache.set(def.id, entry);
    return entry;
  }

  async setSkin(id, save = true) {
    const def = PLAYER_SKINS.find((s) => s.id === id) || PLAYER_SKINS[0];
    const seq = ++this._skinSeq;
    let entry;
    try {
      entry = await this._loadSkinEntry(def);
    } catch (err) {
      console.warn('skin load failed:', def.id, err);
      if (def.id !== 'nurik') return this.setSkin('nurik', false);
      return false;
    }
    if (seq !== this._skinSeq) return false;

    if (this.avatar && this.avatar !== entry.root && this.avatarYaw) {
      this.avatar.visible = false;
    }
    if (!entry.root.parent && this.avatarYaw) {
      this.avatarYaw.add(entry.root);
    }
    entry.root.visible = true;
    entry.root.position.set(entry.baseX, entry.baseY, entry.baseZ);

    this.skinId = def.id;
    this._skinRig = def.rig;
    this._skinEntry = entry;
    this.avatar = entry.root;
    this.mixer = entry.mixer;
    this.actions = entry.actions;
    this.bones = entry.bones;
    this.curAnim = '';
    this._play(this.biking && this.actions.ride ? 'ride' : 'idle', true);
    if (this.mixer) this.mixer.update(0.016);
    if (this.biking && (def.rig === 'ped' || def.rig === 'rb')) this._applyPedRidePose();
    if (save) {
      try { localStorage.setItem('bishkek_skin_v2', def.id); } catch { /* ignore */ }
    }
    return true;
  }

  _aimBone(bone, child, desiredAvatarDir) {
    if (!bone || !child || !bone.parent || !this.avatarYaw) return;
    const qAvatar = this.avatarYaw.getWorldQuaternion(this._tmpQ1);
    const desiredW = this._tmpV3.copy(desiredAvatarDir).applyQuaternion(qAvatar).normalize();
    const p0 = bone.getWorldPosition(this._tmpV1);
    const p1 = child.getWorldPosition(this._tmpV2);
    const curW = p1.sub(p0);
    if (curW.lengthSq() < 1e-6) return;
    curW.normalize();
    const dq = this._tmpQ2.setFromUnitVectors(curW, desiredW);
    const curWorldQ = bone.getWorldQuaternion(this._tmpQ3);
    const newWorldQ = dq.multiply(curWorldQ);
    const parentInv = bone.parent.getWorldQuaternion(this._tmpQ4).invert();
    bone.quaternion.copy(parentInv.multiply(newWorldQ));
    bone.updateMatrixWorld(true);
  }

  // An arm that ends on the grip of the handlebar: the elbow bends as far as it has to, the fingers close round the bar.
  // side: 1 the left hand (+x of the avatar), -1 the right one
  _holdBar(arm, fore, hand, side) {
    if (!arm || !fore || !hand) return;
    const T = (this._bar ??= { m: new THREE.Matrix4(), s: new THREE.Vector3(), e: new THREE.Vector3(), w: new THREE.Vector3(), t: new THREE.Vector3(), d: new THREE.Vector3(), n: new THREE.Vector3(), a: new THREE.Vector3(), c: new THREE.Vector3(), x: new THREE.Vector3(), q: new THREE.Quaternion(), p: new THREE.Quaternion(), m1: new THREE.Matrix4(), m2: new THREE.Matrix4() });
    this.avatarYaw.updateWorldMatrix(true, false); T.m.copy(this.avatarYaw.matrixWorld).invert();
    const at = (o, v) => o.getWorldPosition(v).applyMatrix4(T.m);
    at(arm, T.s); at(fore, T.e); at(hand, T.w);
    const l1 = T.s.distanceTo(T.e), l2 = T.e.distanceTo(T.w);
    const M = this.bike?.moto, H = M && this.bike.spec.hand;
    if (H) T.t.set(side * H[0], H[1], H[2]); else T.t.set(side * GRIP.x, GRIP.y, GRIP.z);
    // the grips go round with the handlebar
    if (this.bike?.steer) { const o = M ? M.bars.position : BAR_O; T.t.sub(o).applyAxisAngle(M ? this.bike._ax : BAR_AX, this.bike.steer).add(o); }
    T.d.subVectors(T.t, T.s);
    const d = Math.min(T.d.length(), (l1 + l2) * 0.995), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    T.d.normalize(); T.n.set(side * 0.55, -0.8, -0.2); T.n.addScaledVector(T.d, -T.n.dot(T.d)).normalize();      // elbows out and down
    this._aimBone(arm, fore, T.a.copy(T.d).multiplyScalar(k).addScaledVector(T.n, h).normalize());
    at(fore, T.e); this._aimBone(fore, hand, T.a.subVectors(T.t, T.e).normalize());
    const f = (hand.userData.fingers ??= this._fingers(hand)); if (!f) return;
    // the palm lies on the bar: knuckles along it, fingers forward
    const basis = (m, z, x) => { z.normalize(); x.addScaledVector(z, -x.dot(z)).normalize(); return m.makeBasis(x, T.c.crossVectors(z, x), z); };
    at(hand, T.w); at(f[2][0], T.a).sub(T.w); at(f[4][0], T.x).sub(at(f[1][0], T.n)); basis(T.m1, T.a, T.x);
    basis(T.m2, T.a.set(0, -0.22, 0.97), T.x.set(side, -0.08, 0.12));
    T.q.setFromRotationMatrix(T.m2.multiply(T.m1.transpose())); this.avatarYaw.getWorldQuaternion(T.p);
    T.q.premultiply(T.p).multiply(T.p.invert());
    hand.quaternion.copy(hand.parent.getWorldQuaternion(this._tmpQ4).invert().multiply(T.q.multiply(hand.getWorldQuaternion(this._tmpQ3)))); hand.updateMatrixWorld(true);
    for (let i = 1; i < 5; i++) { this._aimBone(f[i][0], f[i][1], T.a.set(0, -0.72, 0.69)); this._aimBone(f[i][1], f[i][2], T.a.set(0, -0.8, -0.6)); f[i][2].quaternion.copy(f[i][1].quaternion); }
    this._aimBone(f[0][0], f[0][1], T.a.set(-side * 0.45, -0.55, 0.7)); this._aimBone(f[0][1], f[0][2], T.a.set(side * 0.25, -0.75, 0.6));
  }

  _fingers(hand) {
    const by = {}; hand.traverse((o) => { const m = /Finger(\d)(\d?)$/.exec(o.name); if (m) (by[m[1]] ??= [])[Number(m[2] || 0)] = o; });
    return [0, 1, 2, 3, 4].every((i) => by[i]?.[2]) && by;
  }

  // On a motorcycle: the pelvis exactly on the saddle, feet on the pegs, the back as far forward as this machine wants it. The body hangs
  // into the bend, tucks down behind the screen at speed, the head stays level and looks where the road goes.
  _rideMoto(e, b, B, F, s, lean, still) {
    const S = B.spec, T = (this._mo ??= { m: new THREE.Matrix4(), h: new THREE.Vector3(), k: new THREE.Vector3(), a: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), n: new THREE.Vector3(), q: new THREE.Quaternion(), X: new THREE.Vector3(1, 0, 0) }), a = T.a;
    e.baseQ ??= e.root.quaternion.clone();
    F.foot += (still - F.foot) * (still ? 0.1 : 0.2); const f = F.foot * F.foot * (3 - 2 * F.foot), fast = clamp((s - 6) / 26, 0, 1);
    const want = lerp(S.back[0], S.back[1], fast) - clamp((B.ride.ax || 0) * 0.02, -0.12, 0.10); F.z += (want - F.z) * 0.09;
    const tip = Math.atan(F.z), hip = tip * 0.42;                           // the pelvis takes a part of the bow, the spine the rest
    e.root.quaternion.copy(T.q.setFromAxisAngle(T.X, hip)).multiply(e.baseQ); e.root.position.set(e.baseX, e.baseY, e.baseZ);
    this.avatarYaw.updateWorldMatrix(true, true); T.m.copy(this.avatarYaw.matrixWorld).invert();
    const at = (o, v) => o.getWorldPosition(v).applyMatrix4(T.m), hang = clamp(lean, -0.8, 0.8);
    at(b.hips, T.h); e.root.position.x += hang * 0.10 - T.h.x; e.root.position.y += S.hips[0] - 0.02 * fast - T.h.y; e.root.position.z += S.hips[1] - 0.05 * fast - T.h.z;
    this.avatarYaw.updateWorldMatrix(true, true);
    this._aimBone(b.spine, b.neck, a.set(hang * 0.26, 1, F.z + Math.abs(B.steer) * 0.2).normalize());
    if (b.head) this._aimBone(b.neck, b.head, a.set(clamp(-lean * 0.62, -0.5, 0.5), 1, 0.12 + F.z * 0.28).normalize());
    this._legTo(b.lUpLeg, b.lLeg, b.lFoot, 1, T.c.set(lerp(S.foot[0], 0.34, f), lerp(S.foot[1], 0.10, f), lerp(S.foot[2], S.hips[1] + 0.30, f)), S.knee + Math.max(0, hang) * 0.5, at, T);
    this._legTo(b.rUpLeg, b.rLeg, b.rFoot, -1, T.c.set(-S.foot[0], S.foot[1], S.foot[2]), S.knee + Math.max(0, -hang) * 0.5, at, T);
    this._holdBar(b.lArm, b.lFore, b.lHand, 1); this._holdBar(b.rArm, b.rFore, b.rHand, -1);
    // the box of the courier rides on his back
    if (this.bag) { at(b.spine, T.h); at(b.neck, T.k); T.d.subVectors(T.k, T.h).normalize(); const t = Math.atan2(T.d.z, T.d.y); this.bag.visible = true; this.bag.rotation.set(t, 0, -Math.asin(clamp(T.d.x, -1, 1))); this.bag.position.copy(T.h).addScaledVector(T.d, 0.15); this.bag.position.y += Math.sin(t) * 0.25; this.bag.position.z -= Math.cos(t) * 0.25; }
  }

  // hip -> ankle at `to`, the knee forward and out by `out`; the sole stays nearly level
  _legTo(up, low, foot, side, to, out, at, T) {
    if (!up || !low || !foot) return;
    at(up, T.h); at(low, T.k); const l1 = T.h.distanceTo(T.k), l2 = T.k.distanceTo(at(foot, T.n));
    T.d.subVectors(to, T.h); const d = Math.min(T.d.length(), (l1 + l2) * 0.998), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)); T.d.normalize();
    T.n.set(side * out, 0.35, 1); T.n.addScaledVector(T.d, -T.n.dot(T.d)).normalize();
    this._aimBone(up, low, T.a.copy(T.d).multiplyScalar(k).addScaledVector(T.n, h).normalize());
    at(low, T.k); this._aimBone(low, foot, T.a.subVectors(to, T.k).normalize());
    const toe = foot.userData.toe ??= foot.children.find((o) => o.isBone) || false; if (toe) this._aimBone(foot, toe, T.a.set(side * 0.16, -0.42, 0.9).normalize());
  }

  _applyPedRidePose() {
    const e = this._skinEntry;
    if (!e || !this.avatarYaw) return;
    const b = e.bones;
    if (e.def.rig === 'rb') {
      // Rocketbox Bip01 studio A-pose rig has clean shoulder/hip weights -> crisp scooter Ride pose!
      // e.baseY - 0.14 seats Bip01_Pelvis at ~0.75m (scooter seat) and Bip01_Head at ~1.48m clearly above the bag!
      e.root.position.set(e.baseX, e.baseY - 0.08, e.baseZ - 0.06);
      this.avatarYaw.updateMatrixWorld(true);
      if (e.baseQ) e.root.quaternion.copy(e.baseQ);
      // the rider is alive: leans in, tucks down at speed, braces under the brakes, keeps the head level, puts a foot down at the lights
      const B = this.bike, s = Math.abs(B?.speed || 0), lean = -(B?._lean || 0), a = this._aim ??= new THREE.Vector3();
      const F = this._pose ??= { foot: 0, z: 0.28 }, still = s < 0.7 && !(B?.ride.pedal > 0.05) ? 1 : 0;
      if (B?.moto) { this._rideMoto(e, b, B, F, s, lean, still); return; }
      F.foot += (still - F.foot) * (still ? 0.1 : 0.2); F.z += (0.26 + clamp(s / 19, 0, 1) * 0.2 - clamp((B?.ride.ax || 0) * 0.018, -0.09, 0.06) - F.z) * 0.12;
      const f = F.foot * F.foot * (3 - 2 * F.foot);
      this._aimBone(b.spine, b.neck, a.set(lean * 0.24, 0.96, F.z + Math.abs(B?.steer || 0) * 0.32).normalize());
      if (b.head) this._aimBone(b.neck, b.head, a.set(clamp(-lean * 0.75, -0.5, 0.5), 0.97, 0.1).normalize());
      this._aimBone(b.lUpLeg, b.lLeg, a.set(lerp(0.22, 0.55, f), lerp(-0.45, -0.72, f), lerp(0.86, 0.42, f)).normalize());
      this._aimBone(b.lLeg, b.lFoot, a.set(lerp(-0.02, 0.1, f), -0.96, lerp(-0.26, -0.12, f)).normalize());
      this._aimBone(b.rUpLeg, b.rLeg, new THREE.Vector3(-0.22, -0.45, 0.86).normalize());
      this._aimBone(b.rLeg, b.rFoot, new THREE.Vector3(0.02, -0.96, -0.26).normalize());
      this._holdBar(b.lArm, b.lFore, b.lHand, 1);
      this._holdBar(b.rArm, b.rFore, b.rHand, -1);
      return;
    }
    if (e.def.rig !== 'ped') return;
    e.root.position.set(e.baseX, e.baseY - 0.04, e.baseZ - 0.05);
    this.avatarYaw.updateMatrixWorld(true);
    this._aimBone(b.spine, b.neck, new THREE.Vector3(0.0, 0.985, 0.17).normalize());
    this._holdBar(b.lArm, b.lFore, b.lHand, 1);
    this._holdBar(b.rArm, b.rFore, b.rHand, -1);
  }

  async setup(spawn, initialSkin = 'rb_male_17') {
    this.avatarYaw = new THREE.Group();
    this.root.add(this.avatarYaw);

    // Tight ground contact AO quad under player feet
    const aoGeo = new THREE.PlaneGeometry(0.85, 0.85);
    aoGeo.rotateX(-Math.PI * 0.5);
    this.footAO = new THREE.Mesh(aoGeo, createCarShadowMaterial(0.68));
    this.footAO.position.y = 0.02;
    this.root.add(this.footAO);

    await this.setSkin(initialSkin, false);

    // Realistic beveled insulated thermal courier backpack on courier's ACTUAL back (-Z in avatarYaw!)
    this.bag = buildThermalBackpack();
    this.bag.position.set(0, 1.24, -0.22);
    this.bag.visible = true;
    this.avatarYaw.add(this.bag);

    const gy = this.physics.groundHeight(spawn.x, spawn.z);
    this.root.position.set(spawn.x, gy, spawn.z);
    this.yaw = spawn.yaw;
    this.avatarYaw.rotation.y = this.yaw;
    this.camYaw = this.yaw + Math.PI;
  }

  attachCar(car) {
    this.car = car;
  }

  attachBike(bike) {
    this.bike = bike;
  }

  onWheelDelta(deltaY) {
    this._zoomOffset = clamp(this._zoomOffset + Math.sign(deltaY) * 0.55, -1.2, 3.6);
  }

  setCarrying(on) {
    this.carrying = on;
    if (this.bag) this.bag.visible = on;
  }

  _play(name, instant = false) {
    if (this.curAnim === name || !this.actions[name]) return;
    const next = this.actions[name];
    const prev = this.actions[this.curAnim];
    if (instant) {
      next.reset().setEffectiveWeight(1.0).play();
      if (prev) prev.stop();
    } else {
      // heroMotion.js: between a walk and a run the same foot goes on leading, nothing starts from its first frame
      const gait = (n) => n === 'walk' || n === 'run';
      if (prev && gait(name) && gait(this.curAnim) && this.motion?.sync(this.curAnim, name, prev, next.reset())) next.fadeIn(0.2).play();
      else next.reset().fadeIn(0.22).play();
      if (prev) prev.fadeOut(0.22);
    }
    this.curAnim = name;
  }

  addShake(amount = 0.25) {
    this._shake = Math.min(0.45, Math.max(this._shake, amount));
  }

  onMouseDelta(dx, dy) {
    this.camYaw -= dx * PLAYER_CFG.mouseSens * this.lookSens;
    this.camPitch = clamp(this.camPitch - dy * PLAYER_CFG.mouseSens * this.lookSens, -0.95, 0.42);
    // A hand that only rests on the mouse or a palm on the trackpad moves it by a pixel now and then: that is no wish to look round,
    // and the camera behind the car must not let go of it for that.
    const now = performance.now(); if (now - (this._nudgeAt || 0) > 160) this._nudge = 0;
    this._nudge = (this._nudge || 0) + Math.abs(dx) + Math.abs(dy); this._nudgeAt = now;
    if (this._nudge > 5 || !(this.driving || this.biking)) this._mouseMovedAt = now;
  }

  // The views from a car: behind it, further behind, over the bonnet, from the driver's eyes. On a motorcycle the first two.
  cycleView(step = 1) {
    const n = this.driving ? 5 : 3; this.view = ((this.view || 0) % n + step + n) % n; this._pivInit = false;
    this._cine = null;
    this.camera.fov = this.driving && this.view === 3 ? 70 : this.driving && this.view === 2 ? 60 : PLAYER_CFG.camFov; this.camera.updateProjectionMatrix();      // a cut, not a zoom
    if (this.driving && this.car) { this.camYaw = this.car.yaw + Math.PI; this.camPitch = this.view === 3 ? 0.01 : this.view === 2 ? -0.09 : -0.14; }
    return (this.driving ? ['Камера: сзади', 'Камера: издалека', 'Камера: с капота', 'Камера: из кабины', 'Камера: кино'] : ['Камера: сзади', 'Камера: издалека', 'Камера: кино'])[this.view];
  }
  get filming() { return this.view === (this.driving ? 4 : 2) && (this.driving || this.biking); }
  get inCabin() { return this.driving && this.view === 3 && Boolean(this._seated); }

  // The film: the drive seen from the roadside, from a wheel, from a crane. Every shot lasts a few seconds, ends sooner when a house
  // comes between, and never follows one of its own kind.
  _filmCamera(dt, v) {
    const cam = this.camera, p = v.position, len = v.size?.len || 2.2, spd = Math.abs(v.speed), s = Math.sin(v.yaw), c = Math.cos(v.yaw), ty = p.y + (len > 7 ? 1.7 : 0.85);
    const clear = (x, y, z) => { const dx = x - p.x, dy = y - ty, dz = z - p.z, l = Math.hypot(dx, dy, dz) || 1; return this.physics.cameraClearDist(p.x, ty, p.z, dx / l, dy / l, dz / l, l) >= l - 0.5; };
    let F = this._cine; if (F) F.t += dt;
    if (F) { F.hid = clear(cam.position.x, cam.position.y, cam.position.z) ? 0 : (F.hid || 0) + dt; if (F.t > F.T || F.hid > 0.25 || (F.kind === 0 && F.t > 1 && Math.hypot(p.x - F.x, p.z - F.z) > 75)) F = null; }
    if (!F) {
      const was = this._cine?.kind ?? -1, kinds = (spd > 4 ? [0, 1, 2, 3] : [2, 3]).filter((k) => k !== was).sort(() => Math.random() - 0.5);
      for (const kind of kinds) for (let n = 0; n < 5 && !F; n++) {
        const side = Math.random() < 0.5 ? 1 : -1, q = { kind, side, t: 0, T: [6, 5, 7, 6][kind] };
        if (kind === 0) { const f = 16 + spd * (1.1 + Math.random() * 0.7), w = side * (4.5 + Math.random() * 5); q.x = p.x + s * f + c * w; q.z = p.z + c * f - s * w; q.y = this.physics.groundHeight(q.x, q.z, p.y + 1) + 0.5 + Math.random() * Math.random() * 4; if (!clear(q.x, q.y, q.z)) continue; }
        if (kind === 2) q.a = Math.random() * 6.28;
        F = q;
      }
      F ??= { kind: 3, side: 1, t: 0, T: 3 }; this._cine = F;
    }
    const e = (this._filmAt ??= new THREE.Vector3()), to = (this._filmTo ??= new THREE.Vector3()); let fov = 40;
    const at = (x, y, z) => e.set(p.x + c * x + s * z, p.y + y, p.z - s * x + c * z);
    to.set(p.x + s * len * 0.1, ty, p.z + c * len * 0.1);
    if (F.kind === 0) { e.set(F.x, F.y, F.z); fov = clamp(2 * Math.atan((len * 1.15) / Math.max(4, e.distanceTo(p))) * 57.3, 14, 58); }      // stands by the road and zooms
    else if (F.kind === 1) { at(F.side * ((v.size?.wid || 0.9) / 2 + 0.55), 0.42, -len * 0.5 - 0.7); to.set(p.x + s * 14, p.y + 0.8, p.z + c * 14); fov = 62; }                  // low by the rear wheel
    else if (F.kind === 2) { const a = F.a + F.side * F.t * 0.22, r = len * 1.5 + 2.2; e.set(p.x + Math.sin(a) * r, p.y + 1.1 + F.t * 0.12, p.z + Math.cos(a) * r); fov = 42; }      // goes round it
    else { at(F.side * (3 + F.t * 0.5), 5.5 + len * 0.5 + F.t * 0.35, -len * 1.4 - 4); to.x += s * 5; to.z += c * 5; fov = 46; }                                                    // from a crane
    const g = this.physics.groundHeight(e.x, e.z, e.y) + 0.3; if (e.y < g) e.y = g;
    cam.position.copy(e); cam.up.set(0, 1, 0); cam.lookAt(to.x, to.y + height(to.x, to.z) - height(e.x, e.z), to.z);
    if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = F.t < 0.05 ? fov : lerp(cam.fov, fov, 1 - Math.exp(-5 * dt)); cam.updateProjectionMatrix(); }
    this._pivInit = false;
  }

  // The view from the car itself. The camera is screwed to the body: the body stands still in the picture and the street leans and
  // dives. The mouse or the right stick turns the head, left alone it looks ahead again, a little into the bend.
  _seatCamera(dt, c, turned, now) {
    const I = c.hero?.info || {}, cabin = this.view === 3 && I.seat, len = I.length || 4.6, hgt = I.height || 1.45, cam = this.camera, node = c.bodyTilt || c.root;
    const at = (this._seatAt ??= new THREE.Vector3()), to = (this._seatTo ??= new THREE.Vector3());
    if (cabin) eyeOf(c, at);
    else if (I.bus) at.set(0, hgt * 0.62, len / 2 + 0.15);      // a bus has no bonnet: from its flat face
    else at.set(0, hgt * 0.80 + 0.05, I.seat ? I.seat[2] + 1.18 : len * 0.215);      // over the bonnet, just ahead of the windscreen
    const idle = now - this._mouseMovedAt > 1200; this.camYaw += turned;
    let rel = Math.atan2(Math.sin(this.camYaw - c.yaw - Math.PI), Math.cos(this.camYaw - c.yaw - Math.PI));
    if (idle) { const k = 1 - Math.exp(-7 * dt); rel += ((c.drive?.hands || 0) * (cabin ? 0.16 : 0.08) - rel) * k; this.camPitch += ((cabin ? 0.01 + (c.cabTilt || 0) : -0.09) - this.camPitch) * k; }
    rel = clamp(rel, -2.5, 2.5); this.camYaw = c.yaw + Math.PI + rel;
    const el = clamp(this.camPitch, -0.7, 0.42), ce = Math.cos(el);
    to.set(at.x + Math.sin(rel) * ce * 20, at.y + Math.sin(el) * 20, at.z + Math.cos(rel) * ce * 20);
    node.updateWorldMatrix(true, false);
    at.applyMatrix4(node.matrixWorld); to.applyMatrix4(node.matrixWorld);
    if (this._shake > 0.004) { at.x += (Math.random() - 0.5) * this._shake * 0.4; at.y += (Math.random() - 0.5) * this._shake * 0.4; this._shake *= Math.exp(-8.5 * dt); } else this._shake = 0;
    cam.up.set(0, 1, 0).transformDirection(node.matrixWorld); cam.position.copy(at); cam.lookAt(to);
    const spd = Math.abs(c.speed), fov = (cabin ? 70 : 60) + clamp(spd * 0.3, 0, PLAYER_CFG.camFovBoost * 0.8), next = lerp(cam.fov, fov, 1 - Math.exp(-3.6 * dt));
    if (Math.abs(next - cam.fov) > 0.02 || cam.near !== SEAT_NEAR) { cam.fov = next; cam.near = SEAT_NEAR; cam.updateProjectionMatrix(); }
    this._pivInit = false; this._seated = true;
  }

  enterCar() {
    if (!this.car || this.driving) return;
    if (this.biking) this.exitBike();
    this.driving = true;
    this.root.visible = false;
    this.car.setActive(true);
    this.camYaw = this.car.yaw + Math.PI;
    this.camPitch = -0.14;
    this._zoomOffset = 0;
    this._pivInit = false; this._cine = null;
    this.listeners.enter.forEach((fn) => fn());
  }

  exitCar() {
    if (!this.car || !this.driving) return;
    this.driving = false;
    this.car.setActive(false);
    // out of the driver's door, on the left; by the other one when a wall or another car stands there
    const c = Math.cos(this.car.yaw), s = Math.sin(this.car.yaw), P = this.car.position, w = (this.car.size?.wid || 1.84) / 2 + 0.55; let ex, ez;
    for (const k of [1, -1, 1.5]) { ex = P.x + c * w * k + s * 0.25; ez = P.z - s * w * k + c * 0.25; if (!this.physics.resolveCircle(ex, ez, 0.3, P.y).hit) break; }
    const gy = this.physics.surface(ex, ez, this.root.position.y);
    this.root.position.set(ex, gy + 0.05, ez);
    if (this.avatarYaw) {
      this.avatarYaw.position.set(0, 0, 0);
      this.avatarYaw.rotation.set(0, this.yaw, 0); this.avatarYaw.scale.setScalar(1);
    }
    this.vx = this.vy = this.vz = 0;
    this.root.visible = true;
    this._zoomOffset = 0;
    this.listeners.exit.forEach((fn) => fn());
  }

  enterBike() {
    if (!this.bike || this.biking) return;
    if (this.driving) this.exitCar();
    this.biking = true;
    this.bike.setActive(true);
    this.root.visible = true;
    this.camYaw = this.bike.yaw + Math.PI;
    this.camPitch = -0.15;
    this._zoomOffset = 0;
    this._pivInit = false;
    this._play(this.actions.ride ? 'ride' : 'idle', true);
    if (this.mixer) this.mixer.update(0.016);
    this.listeners.enterBike.forEach((fn) => fn());
  }

  exitBike() {
    if (!this.bike || !this.biking || this.fallen) return;
    this.biking = false;
    this.bike.setActive(false);
    const sx = -Math.cos(this.bike.yaw);
    const sz = Math.sin(this.bike.yaw);
    const ex = this.bike.position.x + sx * 1.05;
    const ez = this.bike.position.z + sz * 1.05;
    const gy = this.physics.surface(ex, ez, this.root.position.y);
    this.root.position.set(ex, gy + 0.04, ez);
    if (this.avatarYaw) {
      this.avatarYaw.position.set(0, 0, 0);
      this.avatarYaw.rotation.set(0, this.bike.yaw, 0); this.avatarYaw.scale.setScalar(1);
    }
    if (this._skinEntry) this._skinEntry.root.position.set(this._skinEntry.baseX, this._skinEntry.baseY, this._skinEntry.baseZ);
    this.vx = this.vy = this.vz = 0;
    this.root.visible = true;
    this._zoomOffset = 0;
    this.listeners.exitBike.forEach((fn) => fn());
  }

  getFocusPosition() {
    if (this.driving && this.car) return this.car.position;
    if (this.biking && this.bike) return this.bike.position;
    return this.root.position;
  }

  getFocusYaw() {
    if (this.driving && this.car) return this.car.yaw;
    if (this.biking && this.bike) return this.bike.yaw;
    return this.yaw;
  }

  getHorizontalSpeed() {
    if (this.driving && this.car) return Math.abs(this.car.speed);
    if (this.biking && this.bike) return Math.abs(this.bike.speed);
    return Math.hypot(this.vx, this.vz);
  }

  lockCamera(pos, look) {
    this.shotLock = true;
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.camera.lookAt(look[0], look[1] + height(look[0], look[2]) - height(pos[0], pos[2]), look[2]);
    this.camera.fov = PLAYER_CFG.camFov;
    this.camera.updateProjectionMatrix();
  }

  unlockCamera() {
    this.shotLock = false;
  }

  update(dt, keys) {
    if (this.driving && this.car) {
      this.root.position.copy(this.car.position);
      this._updateCamera(dt);
      return;
    }
    if (this.fallen) {   // chaos.js has the bones
      this._updateCamera(dt);
      return;
    }
    if (this.biking && this.bike) {
      this.root.position.copy(this.bike.position);
      this.yaw = this.bike.yaw;
      if (this.bag) this.bag.visible = false; // scooter already carries the real thermal bag!
      if (this.footAO) this.footAO.visible = false;
      if (this.avatarYaw) {
        this.avatarYaw.rotation.order = 'YXZ';
        this.avatarYaw.rotation.set(this.bike.tilt.rotation.x, this.bike.yaw, this.bike._lean);
        this.avatarYaw.position.set(0, this.bike.tilt.position.y, 0);
      }
      // Keep 'idle' pose (never Rocketbox 'sit', which drops Bip01_Pelvis by -30.4cm inside the yellow box!)
      this._play(this.actions.ride ? 'ride' : 'idle', true);
      if (this.mixer) this.mixer.update((this._skinRig === 'ped' || this._skinRig === 'rb') ? 0 : dt);
      if (this._skinRig === 'ped' || this._skinRig === 'rb') this._applyPedRidePose();
      this._updateCamera(dt);
      return;
    }
    if (this._skinEntry && this._skinEntry.root.position.z !== this._skinEntry.baseZ) {
      this._skinEntry.root.position.set(this._skinEntry.baseX, this._skinEntry.baseY, this._skinEntry.baseZ);
      if (this._skinEntry.baseQ) this._skinEntry.root.quaternion.copy(this._skinEntry.baseQ);
    }
    if (this.bag && this.bag.rotation.x) { this.bag.rotation.set(0, 0, 0); this.bag.position.set(0, 1.24, -0.22); }
    if (this.bag) this.bag.visible = true;
    if (this.footAO) this.footAO.visible = true;

    const inX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const inZ = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const running = keys.has('ShiftLeft') || keys.has('ShiftRight');

    // Camera-relative movement (Godot: basis_cam * (inX, 0, inZ))
    const sinY = Math.sin(this.camYaw), cosY = Math.cos(this.camYaw);
    let dx = cosY * inX + sinY * inZ;
    let dz = -sinY * inX + cosY * inZ;
    const dl = Math.hypot(dx, dz);
    if (dl > 1) { dx /= dl; dz /= dl; }
    const targetSpd = (running ? PLAYER_CFG.run : PLAYER_CFG.walk) * Math.min(1, dl);
    const wx = dl > 0.01 ? (dx / Math.max(dl, 1e-4)) * targetSpd * Math.min(1, dl) : 0;
    const wz = dl > 0.01 ? (dz / Math.max(dl, 1e-4)) * targetSpd * Math.min(1, dl) : 0;

    // Move toward target velocity; led (theft.js): to the door of a car, whatever the keys say
    const L = this.led, lx = L ? L.x - this.root.position.x : 0, lz = L ? L.z - this.root.position.z : 0, ld = Math.hypot(lx, lz) || 1, lv = L ? Math.min(5, ld * 7) / ld : 0;
    const step = PLAYER_CFG.accel * dt * (L ? 3 : 1);
    const dvx = (L ? lx * lv : wx) - this.vx, dvz = (L ? lz * lv : wz) - this.vz;
    const dvl = Math.hypot(dvx, dvz);
    if (dvl <= step) { this.vx += dvx; this.vz += dvz; }
    else { this.vx += (dvx / dvl) * step; this.vz += (dvz / dvl) * step; }

    let nx = this.root.position.x + this.vx * dt;
    let nz = this.root.position.z + this.vz * dt;
    const col = this.physics.resolveCircle(nx, nz, PLAYER_CFG.radius, this.root.position.y);
    nx = col.x; nz = col.z;
    // nothing with wheels is walked through (main.js): the traffic, patrol cars, his own car and moped at the kerb
    const car = this.solid?.(nx, nz, PLAYER_CFG.radius, this.root.position.y);
    if (car?.hit) {
      const w = this.physics.resolveCircle(car.x, car.z, PLAYER_CFG.radius, this.root.position.y); nx = w.x; nz = w.z;
      const vn = this.vx * car.nx + this.vz * car.nz; if (vn < 0) { this.vx -= vn * car.nx; this.vz -= vn * car.nz; }
    }

    const targetGround = this.physics.surface(nx, nz, this.root.position.y);
    if (this.onFloor) {
      if (keys.has('Space')) {
        this.vy = PLAYER_CFG.jump;
        this.onFloor = false;
      } else if (targetGround - this.root.position.y <= PLAYER_CFG.stepH) {
        this.root.position.y = lerp(this.root.position.y, targetGround, 1 - Math.exp(-18 * dt));
        this.vy = 0;
      } else {
        this.onFloor = false;
      }
    }
    if (!this.onFloor) {
      this.vy -= PLAYER_CFG.gravity * dt;
      this.root.position.y += this.vy * dt;
      if (this.root.position.y <= targetGround) {
        this.root.position.y = targetGround;
        this.vy = 0;
        this.onFloor = true;
      }
    }
    this.root.position.x = nx;
    this.root.position.z = nz;

    const spd = Math.hypot(this.vx, this.vz);
    if (this.avatarYaw) {
      if (L && ld < 0.35) { this.yaw = lerpAngle(this.yaw, L.yaw, 1 - Math.exp(-14 * dt)); this.avatarYaw.rotation.y = this.yaw; this._play('idle'); }
      else if (spd > 0.2) {
        const face = Math.atan2(this.vx, this.vz);
        this.yaw = lerpAngle(this.yaw, face, 1 - Math.exp(-12 * dt));
        this.avatarYaw.rotation.y = this.yaw;
        const wantRun = spd > 3.0;
        if (wantRun && this.actions.run) {
          this._play('run');
          if (this.actions.walk) this.actions.walk.timeScale = 1.0;
        } else {
          this._play('walk');
          if (this.actions.walk) this.actions.walk.timeScale = wantRun ? 1.55 : 1.0;
        }
      } else {
        if (this.actions.walk) this.actions.walk.timeScale = 1.0;
        this._play('idle');
      }
    }
    if (this.face != null && this.avatarYaw) { this.yaw = lerpAngle(this.yaw, this.face, 1 - Math.exp(-26 * dt)); this.avatarYaw.rotation.y = this.yaw; }   // fists.js: looks at whom he hits
    if (this.mixer) this.mixer.update(dt);
    this.motion?.update(dt);          // heroMotion.js: lean, bank, landing
    this.over?.();
    this._updateCamera(dt);
  }

  // late: the call of the frame (main.js), after what is drawn has been put between the last two steps of the physics
  _updateCamera(dt, late = false) {
    if (this.shotLock || (this.camLate && !late)) return;
    const now = performance.now();
    if (this._seated) { this._seated = false; this.camera.up.set(0, 1, 0); this.camera.near = this._near; this.camera.updateProjectionMatrix(); }
    const sinY = Math.sin(this.camYaw), cosY = Math.cos(this.camYaw);
    let tgtX, tgtY, tgtZ, pitch, targetDist, targetFov, dampRate;

    if (this.driving && this.car) {
      const spd = Math.abs(this.car.speed), c = this.car;
      // how far the car has turned since the last frame (nothing after a pause or when it was set down elsewhere)
      const turned = now - (this._carSeenAt || 0) < 250 ? clamp(Math.atan2(Math.sin(c.yaw - this._carYawWas), Math.cos(c.yaw - this._carYawWas)), -0.12, 0.12) : 0;
      this._carYawWas = c.yaw; this._carSeenAt = now;
      if (this.filming && !this.lookBack) { this.camYaw = c.yaw + Math.PI; this._filmCamera(dt, c); return; }
      if (this.view > 1 && this.view < 4 && !this.lookBack && !c.tumble?.on && !c.dead) { this._seatCamera(dt, c, turned, now); return; }
      const far = this.view === 1 ? 1 : 0;
      if (now - this._mouseMovedAt > 1200 && spd > 1.2) {
        // half way between where the car points and where it goes: a slide is seen from the side
        const vf = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw), vl = c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw);
        const off = vf > 4 ? clamp(Math.atan2(vl, vf), -0.9, 0.9) * 0.6 : 0;
        // Half of every turn the camera makes with the car at once, the other half it comes round a little later: the turn is seen and
        // the car shows its side in a bend, but the road ahead stays in the picture and the view is still again soon after the bend.
        this.camYaw += turned * 0.5;
        this.camYaw = lerpAngle(this.camYaw, c.yaw + off + Math.PI, 1 - Math.exp(-(3.0 + Math.min(1.0, spd * 0.03)) * dt));
      } else if (spd > 1.2) this.camYaw += turned;      // looking round with the mouse: the view turns with the car and does not stay behind in the street
      // GTA V style low heroic chase framing: Camry anchors lower third, horizon at upper 35-40%
      const ahead = clamp(spd * 0.14, 0.0, 2.2);
      tgtX = this.car.position.x + Math.sin(this.car.yaw) * ahead;
      const big = Math.max(0, (this.car.size?.len || 4.6) - 5.6);      // a bus: the camera stands further back and higher, or it would sit among the seats
      tgtY = this.car.position.y + 1.56 + big * 0.28 + far * 0.55;
      tgtZ = this.car.position.z + Math.cos(this.car.yaw) * ahead;
      pitch = clamp(this.camPitch, -0.38, 0.12) - 0.02 - far * 0.07;
      targetDist = clamp(PLAYER_CFG.camSpringCar + this._zoomOffset, 4.8, 10.5) + big * 1.15 + far * 3.4;
      targetFov = PLAYER_CFG.camFov + clamp(spd * 0.42, 0, PLAYER_CFG.camFovBoost);
      dampRate = 9.5;
    } else if (this.biking && this.bike) {
      const spd = Math.abs(this.bike.speed);
      if (this.filming && !this.lookBack && !this.fallen) { this.camYaw = this.bike.yaw + Math.PI; this._filmCamera(dt, this.bike); return; }
      if (!this.fallen && now - this._mouseMovedAt > 1000 && spd > 0.8) {
        this.camYaw = lerpAngle(this.camYaw, this.bike.yaw - this.bike.ride.slide * 0.6 + Math.PI, 1 - Math.exp(-3.8 * dt));
      }
      const ahead = clamp(spd * 0.10, 0.0, 1.3);
      tgtX = this.bike.position.x + Math.sin(this.bike.yaw) * ahead;
      tgtY = this.bike.position.y + 1.48;
      tgtZ = this.bike.position.z + Math.cos(this.bike.yaw) * ahead;
      pitch = clamp(this.camPitch, -0.42, 0.16) - 0.02;
      targetDist = clamp(PLAYER_CFG.camSpringBike + this._zoomOffset, 3.2, 6.8) + (this.view === 1 ? 2.6 : 0);
      if (this.fallen && this.fallAt) { tgtX = this.fallAt.x; tgtY = this.fallAt.y + 0.75; tgtZ = this.fallAt.z; pitch = clamp(this.camPitch, -0.5, 0.1) - 0.1; targetDist = 5; }
      targetFov = PLAYER_CFG.camFov + clamp(spd * 0.65, 0, 10.0);
      dampRate = 10.5;
    } else {
      const spd = Math.hypot(this.vx, this.vz);
      // Clean right-shoulder framing with subtle motion look-ahead
      const room = this.physics.indoors, sh = room ? 0.16 : 0.36;      // a staircase (podezd.js) is narrow
      tgtX = this.root.position.x + cosY * sh + this.vx * 0.06;
      tgtY = this.root.position.y + 1.48;
      tgtZ = this.root.position.z - sinY * sh + this.vz * 0.06;
      pitch = clamp(this.camPitch, -0.58, 0.32);
      targetDist = room ? 1.9 : clamp(PLAYER_CFG.camSpringFoot + this._zoomOffset, 2.4, 5.4);
      targetFov = PLAYER_CFG.camFov + (room ? 12 : spd > 3.2 ? 3.5 : 0);
      dampRate = 12.0;
    }

    if (this._cine) { this._cine = null; this.camera.fov = PLAYER_CFG.camFov; this.camera.updateProjectionMatrix(); }      // out of the film
    const T = this._pivTgt ??= new THREE.Vector3();
    if (!this._pivInit || !(dt > 0)) {
      this._pivPos.set(tgtX, tgtY, tgtZ);
      this._springCur = targetDist;
      this._pivInit = true;
    } else {
      // The pivot trails what it follows by speed / dampRate metres, whatever the length of the frame: a plain step towards
      // the target trailed by half a frame more or less, and at 120 km/h uneven frames shook the car against the picture.
      const g = Math.exp(-dampRate * dt), P = this._pivPos, most = this.driving ? 1.6 : 1.2;
      for (const k of ['x', 'y', 'z']) {
        const to = k === 'x' ? tgtX : k === 'y' ? tgtY : tgtZ, lag = -clamp((to - T[k]) / dt, -200, 200) / dampRate;
        P[k] = to + clamp(lag + (P[k] - T[k] - lag) * g, -most, most);
      }
    }
    T.set(tgtX, tgtY, tgtZ);

    // the key held: what is behind
    const back = this.lookBack && (this.driving || this.biking), look = back ? (this.driving ? this.car : this.bike).yaw : this.camYaw;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const dirX = Math.sin(look) * cp;
    const dirY = -sp;
    const dirZ = Math.cos(look) * cp;
    const clear = this.physics.cameraClearDist(this._pivPos.x, this._pivPos.y, this._pivPos.z, dirX, dirY, dirZ, targetDist);
    // Pull in fast on collision, relax smoothly back out
    const sk = clear < this._springCur ? 18 : 6;
    this._springCur = this.physics.indoors && clear < this._springCur ? clear : lerp(this._springCur, clear, 1 - Math.exp(-sk * dt));      // never through the wall of a staircase

    if (this.avatarYaw) this.avatarYaw.visible = !(this.physics.indoors && this._springCur < 0.72);      // back to the wall: do not look out of one's own head
    let shX = 0, shY = 0;
    if (this._shake > 0.004) {
      shX = (Math.random() - 0.5) * this._shake;
      shY = (Math.random() - 0.5) * this._shake;
      this._shake *= Math.exp(-8.5 * dt);
    } else {
      this._shake = 0;
    }
    this.camera.position.set(
      this._pivPos.x + dirX * this._springCur + shX,
      Math.max(this.physics.indoors ? -Infinity : this.physics.groundHeight(this._pivPos.x + dirX * this._springCur, this._pivPos.z + dirZ * this._springCur, this._pivPos.y + dirY * this._springCur) + 0.35, this._pivPos.y + dirY * this._springCur + shY),      // indoors the flight overhead would count as ground; cameraClearDist knows the floors there
      this._pivPos.z + dirZ * this._springCur,
    );
    const cam = this.camera.position;   // the relief lifts what is drawn, not the pivot: aim at where it is drawn
    this.camera.lookAt(this._pivPos.x, this._pivPos.y + height(this._pivPos.x, this._pivPos.z) - height(cam.x, cam.z), this._pivPos.z);
    // the horizon tips a little with the rider, the picture trembles a little at speed
    const roll = this.biking && !this.fallen ? -(this.bike?._lean || 0) * 0.13 : this.driving && this.car ? clamp((this.car.drive?.ay || 0) * 0.0032, -0.03, 0.03) : 0;
    this._roll = lerp(this._roll || 0, roll, 1 - Math.exp(-5 * dt));
    if (Math.abs(this._roll) > 0.0005) this.camera.rotateZ(this._roll);
    const nextFov = lerp(this.camera.fov, targetFov, 1 - Math.exp(-3.6 * dt));
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
