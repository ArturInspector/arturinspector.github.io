import { height } from './terrain.js';
import { room } from './phoneMem.js';
import { CRASHES } from './comeback.js';
import * as THREE from 'three';
import { Kalpaks } from './kalpak.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { draco } from './draco.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inApron } from './square.js';
import { RICH } from './phone.js';
import { lighter } from './lod.js';
import { SIDEWALK_Y, MANAS_POS, makeRng, lerpAngle } from './config.js';
import { PedNav } from './pedNav.js';
import { POSES, POSE_FRAMES, makePoses } from './poses.js';
import { Held } from './held.js';
import { bend } from './limbs.js';

// Crowd of the Chuy strip (T-036): a few hundred pedestrians around the camera.
//  - near (<= NEAR_R, at most NEAR_MAX): real skinned clones, one merged mesh (1 draw) per person, real shadows;
//  - the rest: one InstancedMesh per model, walk / idle / sit baked into float textures (vertex animation
//    textures) and blended per instance, so 300 people cost ~10 draws; a soft blob shadow under each.
// Clothes are tinted per person from a palette that follows the season (summer shirts, autumn jackets,
// winter puffer coats and knit hats). Walkers follow data.ped_paths, others wait at bus stops, sit on
// benches, stand in small groups and fill the Ala-Too square.
// Models: Quaternius (CC0) from Poly Pizza, see assets/CREDITS.md.

const MODELS = [
  { id: '9kF7eTDbhO', sex: 'f' }, // Animated Woman
  { id: 'nIItLV9nxS', sex: 'f' }, // Animated Woman
  { id: 'qJ2gsTUBHL', sex: 'f' }, // Animated Woman
  { id: 'HMnuH5geEG', sex: 'm' }, // Man
  { id: 'mQnGoME1ez', sex: 'm' }, // Man in Suit
  { id: 'JFrLIKqvCH', sex: 'm' }, // Business Man
  { id: 'kZ3DmIoGip', sex: 'm' }, // Casual Character
  { id: 'gKLBoRsyKe', sex: 'm' }, // Hoodie Character
  // V-11: 'DgOCW9ZCRJ' (Character Animated) dropped: chibi proportions, and its hair and eyes are a
  // rigid mesh on the head bone, so it came out as a bald faceless yellow mannequin
  { id: 'c3Ibh9I3udk', sex: 'm' }, // Animated Human
  // V-10/V-14: Microsoft Rocketbox Avatar Library (MIT) — studio-rigged Bip01 A-pose humans (6.8k tris,
  // packed 1024x512/1024 albedo+normal WebP atlases, native Idle/Walk/Run/Sit mocap, ZERO weight bleed!)
  // act: these also run, ride and talk (poses.js)
  { id: 'Male_Adult_17', sex: 'm', dir: 'rocketbox', tex: true, rb: true, act: true, w: 0.7 },
  { id: 'Male_Adult_10', sex: 'm', dir: 'rocketbox', tex: true, rb: true, w: 3 },
  { id: 'Male_Adult_04', sex: 'm', dir: 'rocketbox', tex: true, rb: true, act: true, w: 0.35 },
  { id: 'Male_Adult_02', sex: 'm', dir: 'rocketbox', tex: true, rb: true, act: true },
  { id: 'Male_Adult_03', sex: 'm', dir: 'rocketbox', tex: true, rb: true, act: true, suit: 0.3, w: 1.2 },
  { id: 'Male_Adult_05', sex: 'm', dir: 'rocketbox', tex: true, rb: true },
  { id: 'Business_Male_01', sex: 'm', dir: 'rocketbox', tex: true, rb: true, suit: 0.8, w: 0.7 },
  { id: 'Delivery_Male_01', sex: 'm', dir: 'rocketbox', tex: true, rb: true, act: true, w: 0.5 },
  { id: 'Female_Adult_07', sex: 'f', dir: 'rocketbox', tex: true, rb: true, act: true, boots: true },
  { id: 'Female_Adult_09', sex: 'f', dir: 'rocketbox', tex: true, rb: true },
  { id: 'Female_Adult_11', sex: 'f', dir: 'rocketbox', tex: true, rb: true, act: true, boots: true, dress: true, w: 3 },
  { id: 'Female_Adult_02', sex: 'f', dir: 'rocketbox', tex: true, rb: true },
  { id: 'Business_Female_01', sex: 'f', dir: 'rocketbox', tex: true, rb: true, suit: 0.7, w: 0.4 },
];

// Phones start with a few people of each kind; the others are downloaded and baked in small pieces after the start button (loadLate)
const Q = new URLSearchParams(location.search), FIRST = new Set(['HMnuH5geEG', 'mQnGoME1ez', 'nIItLV9nxS', 'Male_Adult_10', 'Male_Adult_02', 'Female_Adult_11', 'Female_Adult_09']);
const MOST = [13, 9, 7][Math.min(CRASHES, 2)];     // kinds of people on a phone: 6-8 MB each
const FEW = Q.get('lite') === '1' && !Q.has('cam') && Q.get('early') !== '0';
const CAP_FITS = /^(?:Business_Male_01|Male_Adult_(?:02|05|10))$/;   // the others wear a cap or big hair already
const THRIFT = new URLSearchParams(location.search).get('lite') === '1' && new URLSearchParams(location.search).get('thrift') !== '0';   // phones: whoever is beyond 40 m moves every other frame, for two
const TOTAL = Number(new URLSearchParams(location.search).get('peds')) || 170;   // ?peds=N (phones: 56). Was 640, then 380: still a crowd on every pavement
const REAL_SHARE = Number(new URLSearchParams(location.search).get('real') ?? 1);
const NEAR_MAX = TOTAL > 300 ? 44 : 32;
// V-12: the near tier is only Mint people; a low-poly Quaternius walker turns into one before it gets
// close (out of view, or at the edge of the near ring), and a Mint far away out of view turns back
const SWAP_IN = 40;
const SWAP_OUT = 100;
const MIX_R = 16;      // no two same Mint people within this radius
const SEP_R = 0.95;    // personal space so pedestrians never clip inside each other
const WALL_R = 0.58;   // clearance from building footprints
const NEAR_R = 28;
const SHADOW_R = 22;
const VIS_R = 220;
const REGION = 520;     // half size of the walking graph kept round the camera on the big map
const RING = 240;
const RECYCLE_FAR = 275;
// V-9: keep the street around the player busy: at least NEAR_TARGET people within NEAR_RING m;
// the farthest ones are moved in, out of sight, a few per frame
const NEAR_RING = 60;
const NEAR_TARGET = Math.max(8, Math.min(56, Math.round(TOTAL * 0.1)));      // was 96 and 42, then 56 and 30
const APART = 6.5;        // nobody is put down closer than this to another: people are spread, not heaped
const POST_R = 150;       // chairs, benches and counters within this are taken first
const WALK_F = 16;
const IDLE_F = 8;
const SIT_F = 1;
const VAT_W = 2048;

// part ids written into the merged geometry
const P_KEEP = 0, P_TOP = 1, P_BOT = 2, P_LEGSKIN = 3, P_HAIR = 4, P_SKIN = 5;

const PALETTE = {
  summer: {
    top: [0xf2f0ea, 0xe8e4da, 0x1c1c1f, 0x9fb8d8, 0x2f4a78, 0xc3ccc0, 0xb23a3a, 0x6f8f5a, 0xe2b04a, 0x8a8f99, 0x7d8894, 0x3d6d8c],
    bot: [0x2b3a55, 0x3b4c6b, 0x1d1d22, 0xcbbd9e, 0x5b5f66, 0xeeeeea, 0x6c5a46, 0x24324a],
    hat: [0xf4f2ec, 0x1b1b1b],
    hatP: 0.05, puff: 0.0,
  },
  autumn: {
    top: [0x2a2a2e, 0x5a4a38, 0x7a6a4f, 0x3e4a3a, 0x6e2c2c, 0x2f3b52, 0x8a7f6c, 0x47423d, 0xb09a78],
    bot: [0x22252d, 0x2b3a55, 0x3a3631, 0x4b4f57, 0x1b1b1f],
    hat: [0x2a2a2a, 0x5c4b3c, 0x8a2f2f],
    hatP: 0.18, puff: 0.012,
  },
  winter: {
    top: [0x151618, 0x1f2024, 0x2b2d33, 0x3a3027, 0x4a2025, 0x1f2a3f, 0x3d4237, 0x5b5148, 0x6b6e75, 0x7a1f2a],
    bot: [0x17181c, 0x22252d, 0x2b3a55, 0x303035],
    hat: [0x1a1a1c, 0x3a3a40, 0x6b1d24, 0x24324f, 0xd8d4cc, 0x5a4a3a],
    hatP: 0.62, puff: 0.03,
  },
};

function classifyPart(meshName, matName) {
  const m = (matName || '').toLowerCase();
  const n = (meshName || '').toLowerCase();
  if (/skin/.test(m)) return P_SKIN;
  if (/eye|pupil|brow|teeth|mouth|lash/.test(m)) return P_KEEP;
  if (/hair/.test(m)) return P_HAIR;
  if (/sock|shoe|boot|feet|sole/.test(m)) return P_KEEP;
  if (/pant|trouser|jean|leg|skirt/.test(m)) return P_BOT;
  if (/shirt|suit|jacket|hood|coat|top|dress|undershirt|sweater/.test(m)) return P_TOP;
  if (/tie|detail|belt|gold|black$|white$/.test(m) && !/body/.test(n)) return P_KEEP;
  if (/legs|pants/.test(n)) return P_BOT;
  if (/feet|shoe/.test(n)) return P_KEEP;
  if (/head|hair/.test(n)) return P_KEEP;
  if (/body|torso|top/.test(n)) return P_TOP;
  return P_KEEP;
}

function findClip(anims, re, not) {
  return anims.find((a) => re.test(a.name.split('|').pop()) && !(not && not.test(a.name))) || null;
}

// All 12 Mint.gg PedRig GLBs bake a broken stand-up crouch transition (Z-shaped knees) in frames 1..10 of Idle_PedRig;
// trim to the clean standing half (t >= 56%) so neither near clones, VAT crowds, nor the player ever squat/deform.
export function cleanMintIdleClip(clip) {
  if (!clip || clip.duration <= 0.1) return clip;
  const t0 = clip.duration * 0.56;
  const outTracks = [];
  for (const tr of clip.tracks) {
    const stride = tr.getValueSize();
    const times = tr.times;
    const vals = tr.values;
    const keepT = [];
    const keepV = [];
    for (let i = 0; i < times.length; i++) {
      if (times[i] >= t0 - 1e-4) {
        keepT.push(Math.max(0, times[i] - t0));
        const off = i * stride;
        for (let k = 0; k < stride; k++) keepV.push(vals[off + k]);
      }
    }
    if (!keepT.length) continue;
    if (keepT.length === 1) {
      keepT.push(0.5);
      for (let k = 0; k < stride; k++) keepV.push(keepV[k]);
    }
    outTracks.push(new tr.constructor(tr.name, keepT, keepV));
  }
  return outTracks.length ? new THREE.AnimationClip(clip.name, Math.max(0.4, clip.duration - t0), outTracks) : clip;
}

// Root-cause fix for all 12 Mint.gg GLBs: rig_mint_ped.py bound the straight-standing mesh onto PedRig's
// crouched f1 pose instead of the true standing pose (f12..f21). Recomputing boneInverses at f15 makes
// Idle render the exact un-deformed standing mesh and Walk swing straight legs naturally with zero Z-bend!
export function rebindMintToStandingFrame(root, rawIdleClip) {
  if (!rawIdleClip) return;
  const tmpMixer = new THREE.AnimationMixer(root);
  const act = tmpMixer.clipAction(rawIdleClip);
  act.reset().play();
  tmpMixer.setTime(rawIdleClip.duration * 0.72);
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton) return;
    const sk = o.skeleton;
    for (let i = 0; i < sk.bones.length; i++) {
      sk.boneInverses[i].copy(sk.bones[i].matrixWorld).invert();
    }
    sk.update();
  });
  tmpMixer.stopAllAction();
  tmpMixer.uncacheRoot(root);
}

// All 12 Mint.gg GLBs have 90..1,000+ calf/ankle/skirt vertices accidentally glued to Fingers/MiddleHand/Palm
// by DATA_TRANSFER POLYINTERP_NEAREST in rig_mint_ped.py (because Quaternius hands hung next to calves in f1).
// Reassign arm/hand weights below 31% height cleanly to LowerLeg.L/R (or Foot.L/R below 4%).
export function fixMintLegWeights(root) {
  const armRe = /^(Fingers|MiddleHand|Thumb|Palm|LowerArm|UpperArm|Shoulder)/i;
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton || !o.geometry?.attributes?.skinIndex || !o.geometry?.attributes?.skinWeight) return;
    const bones = o.skeleton.bones;
    // Note: GLTFLoader sanitizes bone names by stripping '.' (e.g. 'LowerLeg.L' -> 'LowerLegL')!
    const isArmBone = bones.map((b) => armRe.test(b.name));
    const idxOf = (re) => bones.findIndex((b) => re.test(b.name));
    const llL = idxOf(/^LowerLeg\.?L$/i);
    const llR = idxOf(/^LowerLeg\.?R$/i);
    const ftL = idxOf(/^Foot\.?L$/i);
    const ftR = idxOf(/^Foot\.?R$/i);
    if (llL < 0 || llR < 0) return;
    const pos = o.geometry.attributes.position;
    const si = o.geometry.attributes.skinIndex;
    const sw = o.geometry.attributes.skinWeight;
    o.geometry.computeBoundingBox();
    const minY = o.geometry.boundingBox.min.y;
    const h = Math.max(0.2, o.geometry.boundingBox.max.y - minY);
    const yCut = minY + h * 0.31;
    const yFoot = minY + h * 0.04;
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const px = pos.getX(i);
      // Below 31% height = calves/ankles (always strip arm weights); 31..44% only inside inner thighs (|x| < 0.28)
      const inInnerThigh = py < minY + h * 0.44 && Math.abs(px) < 0.28;
      if (py >= yCut && !inInnerThigh) continue;
      const legBone = (py < yFoot && ftL >= 0 && ftR >= 0) ? (px >= 0 ? ftL : ftR) : (px >= 0 ? llL : llR);
      for (let k = 0; k < 4; k++) {
        const bi = si.getComponent(i, k);
        if (sw.getComponent(i, k) > 0 && isArmBone[bi]) {
          si.setComponent(i, k, legBone);
          changed = true;
        }
      }
    }
    if (changed) si.needsUpdate = true;
  });
}

// shared GLSL for both tiers: clothes tint and the winter "puff"
const TINT_VERT = /* glsl */`
float pedPuff(float part, float puff, float hatOn) {
  if (part > 0.5 && part < 1.5) return puff;
  if (part > 1.5 && part < 2.5) return puff * 0.35;
  if (part > 3.5 && part < 4.5) return hatOn * (0.012 + puff * 0.6);
  return 0.0;
}
vec3 pedTint(vec3 base, float part, vec3 top, vec3 bot, vec4 hat, float puff) {
  float l = dot(base, vec3(0.3, 0.55, 0.15));
  float k = clamp(0.75 + l * 0.6, 0.7, 1.15);
  if (part > 0.5 && part < 1.5) return top * k;
  if (part > 1.5 && part < 2.5) return bot * k;
  if (part > 3.5 && part < 4.5 && hat.w > 0.5) return hat.rgb;
  if (part > 2.5 && part < 3.5 && puff > 0.005) return bot * 0.55;   // tights / trousers over bare legs in the cold
  return base;
}
`;

// textured (Mint) people: recolour the clothes zones over the texture, keep its shading; skin texels untouched.
// summer: a light tint for variety; cold seasons (puff > 0): dark coats on top, hat on the hair zone
const TEX_VERT = /* glsl */`
varying float vRecol;
float pedRecol(float part, float puff, float hatOn) {
  float cold = step(0.005, puff);
  if (part > 0.5 && part < 1.5) return mix(0.10 + max(0.0, -puff), 0.88, cold);
  if (part > 1.5 && part < 2.5) return mix(0.06 + max(0.0, -puff) * 0.8, 0.65, cold);
  if (part > 3.5 && part < 4.5) return hatOn * 0.90;
  return 0.0;
}
`;
const TEX_FRAG_HEAD = 'varying float vRecol;';
const TEX_FRAG = /* glsl */`
vec3 tx = diffuseColor.rgb;
float lum = dot(tx, vec3(0.299, 0.587, 0.114));
float skin = smoothstep(0.03, 0.09, tx.r - tx.g) * smoothstep(0.015, 0.06, tx.g - tx.b) * smoothstep(0.06, 0.16, tx.r) * step(tx.b * 1.15, tx.g);
vec3 rec = vColor.rgb * clamp(0.35 + lum * 2.2, 0.3, 1.35);
vec3 tan = vec3(1.42, 0.86, 0.53) * (0.10 + 0.74 * pow(max(lum, 0.0), 0.72));   // the light tan of Central Asia instead of the skin of the stock models
diffuseColor.rgb = mix(mix(tx, tan, mix(0.8, 0.35, step(0.05, vRecol)) * skin), rec, vRecol * (1.0 - skin));
`;

// two seats on a bench
export const benchPosts = (x, z, yaw) => [-0.45, 0.45].map((o) => ({ x: x + Math.cos(yaw) * o - Math.sin(yaw) * 0.12, z: z - Math.sin(yaw) * o - Math.cos(yaw) * 0.12, yaw, kind: 'sit' }));
// Rocketbox people come in one set of clothes each, all of it for October. Here every one of them gets colours of their own over the folds and
// seams of the texture, and in summer the sleeves end above the elbow (August in Bishkek: +35). Read from the colour attribute, set in _wardrobe():
// x = 1 / mean brightness of that piece of clothing, y = way along the arm (1 elbow, 2 wrist); hat.w = where the sleeve ends; top.r < 0 = as painted
const RB_VERT = (top, bot, hat, m) => `vColor.rgb = part < 1.5 ? ${top} : ${bot};\nvRecol = step(0.5, part) * ${m.def.sex === 'm' ? '2.0' : '1.0'};\nvRb = vec4(color.rgb, ${hat}.w);`;
const RB_FRAG_HEAD = 'varying float vRecol;\nvarying vec4 vRb;\nuniform vec3 uSkin;';
const RB_FRAG = /* glsl */`
vec3 tx = diffuseColor.rgb;
float lum = dot(tx, vec3(0.299, 0.587, 0.114));
float skin = smoothstep(1.38, 1.62, tx.r / max(tx.g, 0.004)) * smoothstep(0.10, 0.16, tx.r) * step(tx.b * 1.1, tx.g);
float fold = clamp(lum * vRb.x, 0.38, 1.7);
if (vColor.r >= 0.0) diffuseColor.rgb = mix(tx, vColor.rgb * fold, min(vRecol, 1.0) * (1.0 - skin * step(vRecol, 1.5)));   // 2 = nothing but cloth there
float bare = step(vRb.w, vRb.y);
diffuseColor.rgb = mix(diffuseColor.rgb, uSkin * (0.82 + 0.18 * fold) * (1.0 - 0.45 * smoothstep(0.09, 0.0, vRb.y - vRb.w)), bare);
`;

export class Crowd {
  constructor(scene, camera, shared, physics = null) {
    this.scene = scene;
    this.camera = camera;
    this.shared = shared;
    this.physics = physics;
    this.group = new THREE.Group();
    this.group.name = 'Crowd';
    scene.add(this.group);
    this.rng = makeRng(4242);
    this.models = [];
    this.peds = [];
    this.season = 'summer';
    this.stats = { total: 0, near: 0, drawn: 0, ring: 0 };
    this._frustum = new THREE.Frustum();
    this._pm = new THREE.Matrix4();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._cam = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._ahead = new THREE.Vector3(0, 0, 1); this._q2 = new THREE.Quaternion();
    this._center = new THREE.Vector2(1e9, 1e9);
    this._nearCreated = 0;
  }

  async setup(data, season = 'summer') {
    this.season = season;
    this.regional = Boolean(data.uptown_map);
    this._paths = data.ped_paths || [];
    this._lanes = data.lanes || [];
    this._indexPaths(this._paths, this._lanes);
    this.busStops = (data.bus_stops || []).map((b) => ({ x: b.x, z: b.z, yaw: b.yaw || 0 }));
    this.posts = new Map(); this.nearPosts = [];
    this.addPosts((data.benches || []).flatMap((b) => benchPosts(b[0], b[1], b[2] || 0)));
    const loader = this._loader = new GLTFLoader();
    // Mint people are packed with Draco + WebP (scripts/blender/pack_ped.py)
    loader.setDRACOLoader(draco());
    const first = FEW ? MODELS.filter((m) => FIRST.has(m.id)) : MODELS;
    this._later = MODELS.filter((m) => !first.includes(m));
    const res = await Promise.allSettled(first.map((m) => this._load(m)));
    for (const [i, r] of res.entries()) {
      if (r.status !== 'fulfilled') { console.warn('ped model failed', first[i].id, r.reason); continue; }
      try { this.models.push(await this._prepModel(r.value, first[i])); } catch (e) { console.warn('ped prep failed', first[i].id, e); }
    }
    if (!this.models.length || (!this.segs.length && !this.regional)) return;
    this._sort();
    this._blobInit();
    const cam = this.camera.getWorldPosition(new THREE.Vector3());
    this._refreshCandidates(cam.x, cam.z);
    for (let i = 0; i < TOTAL; i++) this.peds.push(this._newPed());
    for (const p of this.peds) this._spawn(p, cam.x, cam.z, true);
    this._pairUp();
    this._last = new THREE.Vector2(cam.x, cam.z);
    this.stats.total = this.peds.length;
    window.__CROWD__ = this; // debug / shots
  }

  _load(m) { return this._loader.loadAsync(`/web-assets/characters/${m.dir || 'peds'}/${m.id}.glb${m.rb ? '?v=2' : ''}`); }

  _sort() {
    this.sitModels = this.models.filter((m) => m.hasSit);
    this.sitReal = REAL_SHARE > 0 ? this.sitModels.filter((m) => m.def.tex) : [];
    // ?real=0 turns the Mint people off (A/B)
    this.realModels = REAL_SHARE > 0 ? this.models.filter((m) => m.def.tex) : [];
    this.lowModels = this.models.filter((m) => !m.def.tex);
  }

  // The rest of the people, one after another. prime: sends pictures and shaders to the video card before anybody is drawn
  async loadLate(prime = async () => {}) {
    if (!this.peds.length) return;
    let t = performance.now();
    const rest = async () => { if (performance.now() - t > 3) { await new Promise((r) => { requestAnimationFrame(r); }); t = performance.now(); } };
    for (const def of this._later.splice(0)) {
      if (FEW && (this.models.length >= MOST || !room(0.85))) break;
      try {
        const g = await this._load(def); t = 0;
        const m = await this._prepModel(g, def, rest);
        await prime(m.inst, [m.vatPos, m.vatNrm, m.normalMap]);
        this.models.push(m); this._sort();
      } catch (e) { console.warn('ped model failed', def.id, e); }
    }
    // whoever nobody sees now may become somebody else
    for (const p of this.peds) if (!p.vis && !p.near && !p.rag && p.mode !== 'sit' && !p.bench && !p.m.def.tex) this._setModel(p, this.lowModels[this.rng.int(0, this.lowModels.length - 1)]);
  }

  // Places somebody takes and keeps: a seat, a counter, a queue. { x, z, yaw, kind: 'sit' | 'stand', still: stands among props, nothing pushes him out }
  addPosts(list) {
    for (const q of list) { const k = Math.floor(q.x / 60) * 10007 + Math.floor(q.z / 60); q.used = 0; if (!this.posts.has(k)) this.posts.set(k, []); this.posts.get(k).push(q); }
    this._center.set(1e9, 1e9);
  }

  _postsRound(cx, cz) {
    const out = this.nearPosts = [], r = Math.ceil(POST_R / 60), gx = Math.floor(cx / 60), gz = Math.floor(cz / 60);
    for (let i = gx - r; i <= gx + r; i++) for (let j = gz - r; j <= gz + r; j++) for (const q of this.posts.get(i * 10007 + j) || []) if (!(q.summer && this.season === 'winter') && Math.hypot(q.x - cx, q.z - cz) < POST_R) out.push(q);
    this.nearSellers = out.filter((q) => q.seller); this.nearActs = out.filter((q) => q.step || q.must);
  }

  _takePost(p, q) {
    this.riders?.drop(p);
    if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
    if (q.act) { const L = this.models.filter((m) => m.clips.pedal && (!q.sex || m.def.sex === q.sex)); if (!L.length) return false; p.m = L[this.rng.int(0, L.length - 1)]; this._dress(p); if (q.h) p.h = q.h * (q.exact ? 1 : 0.96 + this.rng.next() * 0.08); }
    else if (q.kind === 'sit') { const L = this.sitReal.length ? this.sitReal : this.sitModels; if (!L.length) return false; p.m = L[this.rng.int(0, L.length - 1)]; if (p.m.def.rb) { p.hat.w = 0; p.puff = 0; } this._dress(p); }
    else if (q.sex) { const S = this.models.filter((m) => m.def.sex === q.sex && m.def.tex), A = q.as ? S.filter((m) => q.as.includes(m.def.id)) : S, L = A.length ? A : S; if (L.length) { p.m = L[this.rng.int(0, L.length - 1)]; this._dress(p); } }   // a bride and a groom
    p.follow = null; p.e = null; p.bench = q; q.used = 1; p.fixed = Boolean(q.still);
    if (q.cup) { p.cupT = this.rng.next() * 9; p.over = (s, o) => bend(s, o, (L) => L.sip(this._now + o.cupT)); }      // limbs.js: a cup goes up to the mouth now and then
    if (q.kalpak) p.kalpak = true;
    p.pose = q.pose || null; p.phase = this.rng.next(); if (q.tint) p.top.setHex(q.tint); if (q.dye !== undefined) p.puff = -(p.dye = q.dye);
    p.mode = q.step ? 'act' : q.kind === 'sit' ? 'sit' : 'stand'; p.idleT = 1e9; p.yaw = q.yaw; p.y = q.y ?? SIDEWALK_Y; p.gait = 0; p.v = 0;
    p.sepX = p.sepZ = p.dodgeX = p.dodgeZ = 0; p.x = p.bx = q.x; p.z = p.bz = q.z;
    return true;
  }

  // ---------------------------------------------------------------- models
  // rest: called between small pieces of work once the game runs; without it everything is done in one go
  async _prepModel(gltf, def, rest = null) {
    const root = gltf.scene;
    this._texMap = null;
    this._texNrm = null;
    if (def.tex && !def.rb) {
      const rawIdlePre = findClip(gltf.animations, /^(idle_neutral|man_standing)$/i) || findClip(gltf.animations, /^(idle|man_idle)$/i) || findClip(gltf.animations, /idle/i, /gun|sword|attack/i);
      rebindMintToStandingFrame(root, rawIdlePre);
      fixMintLegWeights(root);
    }
    root.updateMatrixWorld(true);
    const skinned = [];
    root.traverse((o) => {
      if (o.isSkinnedMesh && !/dagger|sword|gun|knife|weapon/i.test(o.name + (o.parent?.name || ''))) skinned.push(o);
    });
    if (!skinned.length) throw new Error('no skinned mesh');
    const s0 = skinned[0];
    const bones0 = s0.skeleton.bones;
    const inv0 = s0.bindMatrix.clone().invert();
    const geos = [];
    const tmpC = new THREE.Color();
    for (const sm of skinned) {
      const g = sm.geometry;
      const n = g.attributes.position.count;
      const mat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
      const xf = inv0.clone().multiply(sm.bindMatrix);
      const nx = new THREE.Matrix3().getNormalMatrix(xf);
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
      const col = new Float32Array(n * 3), part = new Float32Array(n);
      const sIdx = new Uint16Array(n * 4), sW = new Float32Array(n * 4);
      const v = new THREE.Vector3();
      const pc = classifyPart(sm.name + ' ' + (sm.parent?.name || ''), mat?.name);
      const sampler = mat?.map && !def.tex ? this._texSampler(mat.map) : null;
      if (def.tex && mat?.map) this._texMap = mat.map;
      if (def.rb && mat?.normalMap) this._texNrm = mat.normalMap;
      const remap = sm.skeleton.bones.map((b) => Math.max(0, bones0.indexOf(b)));
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(xf);
        pos.set([v.x, v.y, v.z], i * 3);
        if (g.attributes.normal) v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nx).normalize();
        else v.set(0, 1, 0);
        nrm.set([v.x, v.y, v.z], i * 3);
        tmpC.copy(mat?.color || new THREE.Color(1, 1, 1));
        if (rest && (i & 511) === 511) await rest();
        if (sampler && g.attributes.uv) {
          const [r, gg, b] = sampler(g.attributes.uv.getX(i), g.attributes.uv.getY(i));
          tmpC.multiply(new THREE.Color().setRGB(r, gg, b, THREE.SRGBColorSpace));
        }
        col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
        part[i] = pc;
        for (let k = 0; k < 4; k++) {
          sIdx[i * 4 + k] = remap[g.attributes.skinIndex.getComponent(i, k)] || 0;
          sW[i * 4 + k] = g.attributes.skinWeight.getComponent(i, k);
        }
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      out.setAttribute('color', new THREE.BufferAttribute(col, 3));
      out.setAttribute('part', new THREE.BufferAttribute(part, 1));
      out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
      out.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
      if (def.tex && g.attributes.uv) out.setAttribute('uv', g.attributes.uv.clone());
      if (g.index) out.setIndex(g.index.clone());
      geos.push(out);
      if (rest) await rest();
    }
    const merged = mergeGeometries(geos, false);
    if (!merged.index) {
      const idx = new Uint32Array(merged.attributes.position.count);
      for (let i = 0; i < idx.length; i++) idx[i] = i;
      merged.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    const nearMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });
    const body = new THREE.SkinnedMesh(merged, nearMat);
    body.name = 'PedBody';
    s0.parent.add(body);
    body.position.copy(s0.position); body.quaternion.copy(s0.quaternion); body.scale.copy(s0.scale);
    body.updateMatrixWorld(true);
    body.bind(s0.skeleton, s0.bindMatrix);
    for (const sm of skinned) sm.parent.remove(sm);
    const drop = [];
    root.traverse((o) => { if (o.isMesh && o !== body) drop.push(o); });
    for (const o of drop) o.parent?.remove(o);

    const anims = gltf.animations;
    const walk = findClip(anims, /^(walk|walking|man_walk)$/i) || findClip(anims, /walk/i);
    const rawIdle = findClip(anims, /^(idle_neutral|man_standing)$/i) || findClip(anims, /^(idle|man_idle)$/i) || findClip(anims, /idle/i, /gun|sword|attack/i);
    const idle = (def.tex && !def.rb && rawIdle) ? cleanMintIdleClip(rawIdle) : rawIdle;
    const sit = findClip(anims, /^(sit|sitidle|man_sitting|sitting)$/i);
    const clips = { walk, idle: idle || walk, sit };
    if (def.act && (TOTAL > 200 || (RICH && FIRST.has(def.id)))) {   // phones: a man and a woman ride and run, the poses of all seven would take 40 MB
      const run = findClip(anims, /^run$/i); if (run) clips.run = run; Object.assign(clips, makePoses(root, clips)); if (!clips.pedal || !run) for (const k in POSES) delete clips[k]; }

    // bake walk / idle / sit into vertex animation textures
    const N = merged.attributes.position.count;
    const rows = Math.ceil(N / VAT_W);
    const frames = WALK_F + IDLE_F + SIT_F + (clips.pedal ? POSE_FRAMES : 0);
    const P = new Float32Array(VAT_W * rows * frames * 4);
    const Nn = new Float32Array(VAT_W * rows * frames * 4);
    const mixer = new THREE.AnimationMixer(root);
    const bake = async (clip, f0, count, loop) => {
      mixer.stopAllAction();
      const act = mixer.clipAction(clip);
      act.reset().play();
      for (let f = 0; f < count; f++) {
        const t = clip ? (loop ? (f / count) * clip.duration : clip.duration * 0.5) : 0;
        mixer.setTime(t);
        root.updateMatrixWorld(true);
        await this._skinFrame(body, P, Nn, (f0 + f) * rows * VAT_W, rest);
      }
    };
    await bake(clips.walk, 0, WALK_F, true);
    await bake(clips.idle, WALK_F, IDLE_F, true);
    await bake(clips.sit || clips.idle, WALK_F + IDLE_F, SIT_F, false);
    if (clips.pedal) for (const k in POSES) await bake(clips[k], POSES[k].from, POSES[k].n, POSES[k].n > 1);
    mixer.stopAllAction();
    mixer.setTime(0);

    // height and feet from the first idle frame
    let minY = 1e9, maxY = -1e9;
    const o0 = WALK_F * rows * VAT_W * 4;
    for (let i = 0; i < N; i++) { const y = P[o0 + i * 4 + 1]; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    const h = Math.max(0.3, maxY - minY);
    const norm = 1.0 / h;
    for (let i = 0; i < P.length; i += 4) { P[i] *= norm; P[i + 1] = (P[i + 1] - minY) * norm; P[i + 2] *= norm; }

    // mannequin-style models (one material): cut clothes by height on the idle pose
    const partA = merged.attributes.part, colA = merged.attributes.color;
    let clothed = false;
    for (let i = 0; i < N; i++) if (partA.getX(i) === P_TOP || partA.getX(i) === P_BOT) { clothed = true; break; }
    for (let i = 0; i < N; i++) {
      if (partA.getX(i) !== P_SKIN) continue;
      partA.setX(i, P[o0 + i * 4 + 1] < 0.5 ? P_LEGSKIN : P_KEEP);
    }
    if (def.tex) {
      // V-12: textured Mint people: one material, so the recolour zones are cut by height on the idle pose;
      // the fragment shader keeps skin-coloured texels as they are
      for (let i = 0; i < N; i++) {
        const fy = P[o0 + i * 4 + 1];
        partA.setX(i, fy > 0.935 ? P_HAIR : fy > 0.82 ? P_KEEP : fy > 0.47 ? P_TOP : fy > 0.06 ? P_BOT : P_KEEP);
        colA.setXYZ(i, 1, 1, 1);
      }
    }
    const skinTone = def.rb ? this._wardrobe(merged, s0.skeleton, def) : null;
    if (!clothed && !def.tex) {
      const skin = new THREE.Color(0xc39a78), hair = new THREE.Color(0x17120e), shoe = new THREE.Color(0x1e1e20), cloth = new THREE.Color(0x8a8a8a);
      let cx = 0;
      for (let i = 0; i < N; i++) cx += P[o0 + i * 4];
      cx /= N;
      for (let i = 0; i < N; i++) {
        const fy = P[o0 + i * 4 + 1], fx = Math.abs(P[o0 + i * 4] - cx);
        let pt = P_TOP, c = cloth;
        if (fy > 0.935) { pt = P_HAIR; c = hair; }
        else if (fy > 0.84) { pt = P_KEEP; c = skin; }
        else if (fy > 0.36 && fy < 0.58 && fx > 0.16) { pt = P_KEEP; c = skin; }
        else if (fy > 0.47) pt = P_TOP;
        else if (fy > 0.055) pt = P_BOT;
        else { pt = P_KEEP; c = shoe; }
        partA.setX(i, pt);
        colA.setXYZ(i, c.r, c.g, c.b);
      }
    }

    if (rest) await rest();
    await this._weld(merged, P, Nn, rows, frames, rest);
    const mkTex = (arr) => {
      // half floats: 1 mm on a person's height, and half the memory; the copy in RAM goes after the upload (4 bytes x 17 million)
      const half = typeof Float16Array === 'function' ? new Uint16Array(Float16Array.from(arr).buffer) : null;
      const t = new THREE.DataTexture(half || arr, VAT_W, rows * frames, THREE.RGBAFormat, half ? THREE.HalfFloatType : THREE.FloatType);
      t.onUpdate = () => { t.onUpdate = null; t.image.data = null; };
      t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    };
    const m = {
      def, root, body, clips, rows, minY, norm, hasSit: Boolean(sit), geoH: (() => { merged.computeBoundingBox(); const v = new THREE.Vector3(); merged.boundingBox.getSize(v); return Math.max(v.x, v.y, v.z); })(),
      vatPos: mkTex(P), vatNrm: mkTex(Nn),
      nearFree: [], nearAll: [],
      map: def.tex ? this._texMap || null : null,
      normalMap: def.rb ? this._texNrm || null : null, skin: { value: skinTone },
    };
    if (rest) await rest();
    this._makeInstanced(m, merged);
    return m;
  }

  // which vertex is which piece of clothing, by the bone that moves it
  _wardrobe(g, sk, def) {
    const n = g.attributes.position.count, part = g.attributes.part, col = g.attributes.color, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const tex = this._texSampler(this._texMap), inv = sk.boneInverses.map((m) => m.clone().invert()), names = sk.bones.map((b) => b.name.replace(/_/g, ' '));
    const at = (re) => { const i = names.findIndex((x) => re.test(x)); return new THREE.Vector3().setFromMatrixPosition(inv[i]); };
    const arm = {}; for (const c of ['L', 'R']) arm[c] = [at(new RegExp(`${c} ?UpperArm$`)), at(new RegExp(`${c} ?Forearm$`)), at(new RegExp(`${c} ?Hand$`))];
    const legs = {}; for (const c of ['L', 'R']) legs[c] = [at(new RegExp(`${c} ?Thigh$`)), at(new RegExp(`${c} ?Calf$`))];
    const bare = new Uint8Array(n), rgb = new Float32Array(n * 3), down = new Float32Array(n);
    const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), zone = new Uint8Array(n), way = new Float32Array(n), L = new Float32Array(n), sum = [0, 0, 0, 0], cnt = [0, 0, 0, 0], skin = [0, 0, 0, 0], p = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      let b = 0, w = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > w) { w = sw.getComponent(i, k); b = si.getComponent(i, k); }
      const name = names[b], [R, G, B] = tex ? tex(uv.getX(i), uv.getY(i)).map(lin) : [0.5, 0.5, 0.5], isSkin = R / Math.max(G, 0.004) > 1.5 && R > 0.13; L[i] = 0.299 * R + 0.587 * G + 0.114 * B;
      let z = 0;                                                    // 1 top, 2 trousers or skirt, 3 below the knee
      if (/Spine|Clavicle|UpperArm|Forearm/.test(name)) z = 1; else if (/Pelvis|Thigh/.test(name)) z = def.dress ? 1 : 2; else if (/Calf/.test(name)) z = def.boots ? 3 : 2;
      const a = /(L|R) ?(UpperArm|Forearm)/.exec(name);
      if (a) { const [A, E, H] = arm[a[1]], up = a[2] === 'UpperArm', s0 = up ? A : E, s1 = up ? E : H; p.fromBufferAttribute(g.attributes.position, i); d.copy(s1).sub(s0); way[i] = Math.max(0.01, Math.min(1, p.sub(s0).dot(d) / d.lengthSq())) + (up ? 0 : 1); }
      if (/Hand/.test(name) && isSkin) { skin[0] += R; skin[1] += G; skin[2] += B; skin[3]++; }
      zone[i] = z; bare[i] = isSkin ? 1 : 0; rgb[i * 3] = R; rgb[i * 3 + 1] = G; rgb[i * 3 + 2] = B;
      // how far down the leg: 0 the hip, 1 the knee
      const leg = /(L|R) ?(Thigh|Calf)/.exec(name), [H0, K0] = legs[leg ? leg[1] : 'L']; p.fromBufferAttribute(g.attributes.position, i); d.copy(K0).sub(H0); down[i] = /Calf/.test(name) ? 1.5 : /Pelvis|Thigh/.test(name) ? p.sub(H0).dot(d) / d.lengthSq() : -1;
    }
    // The hem of a jacket or a long shirt hangs from the pelvis and the thighs, and by the bone alone it was painted as trousers: a
    // white jacket went blue below the belt. What the cloth is there is told by its own colour: nearer to the chest or to the shins.
    if (!def.dress) {
      const mt = [0, 0, 0, 0], mb = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) { if (bare[i]) continue; const m = zone[i] === 1 ? mt : zone[i] === 2 && down[i] > 0.55 ? mb : null; if (m) { m[0] += rgb[i * 3]; m[1] += rgb[i * 3 + 1]; m[2] += rgb[i * 3 + 2]; m[3]++; } }
      if (mt[3] > 20 && mb[3] > 20) {
        for (let k = 0; k < 3; k++) { mt[k] /= mt[3]; mb[k] /= mb[3]; }
        const far = (i, m) => Math.hypot(rgb[i * 3] - m[0], rgb[i * 3 + 1] - m[1], rgb[i * 3 + 2] - m[2]);
        if (Math.hypot(mt[0] - mb[0], mt[1] - mb[1], mt[2] - mb[2]) > 0.05) for (let i = 0; i < n; i++) if (zone[i] === 2 && down[i] >= -0.5 && down[i] < 0.45 && !bare[i] && far(i, mt) < far(i, mb) * 0.6) zone[i] = 1;
      }
    }
    for (let i = 0; i < n; i++) if (!bare[i]) { sum[zone[i]] += L[i]; cnt[zone[i]]++; }
    for (let i = 0; i < n; i++) {
      const z = zone[i]; part.setX(i, z === 1 ? P_TOP : z ? P_BOT : P_KEEP);
      col.setXYZ(i, z && cnt[z] ? cnt[z] / Math.max(sum[z], 1e-4) : 1, z === 3 && def.dress ? 1.2 : way[i], 0);   // boots under a dress: bare legs in summer
    }
    return new THREE.Color(...(skin[3] ? skin.slice(0, 3).map((v) => v / skin[3]) : [0.52, 0.29, 0.18]));
  }

  _texSampler(tex) {
    const img = tex.image;
    if (!img || !img.width) return null;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    return (u, v) => {
      const x = Math.min(c.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * c.width)));
      const yv = tex.flipY ? 1 - v : v;
      const y = Math.min(c.height - 1, Math.max(0, Math.floor((yv - Math.floor(yv)) * c.height)));
      const k = (y * c.width + x) * 4;
      return [d[k] / 255, d[k + 1] / 255, d[k + 2] / 255];
    };
  }

  async _skinFrame(mesh, P, Nn, off, rest = null) {
    const g = mesh.geometry;
    const sk = mesh.skeleton;
    sk.update();
    const bm = sk.boneMatrices;
    const pos = g.attributes.position, nrm = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const pre = new THREE.Matrix4().copy(mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
    const bind = mesh.bindMatrix;
    const v = new THREE.Vector3(), nv = new THREE.Vector3(), acc = new THREE.Vector3(), accN = new THREE.Vector3();
    const tv = new THREE.Vector3(), tn = new THREE.Vector3();
    const M = new THREE.Matrix4();
    const e = M.elements;
    for (let i = 0; i < pos.count; i++) {
      if (rest && (i & 511) === 511) await rest();
      v.fromBufferAttribute(pos, i).applyMatrix4(bind);
      nv.fromBufferAttribute(nrm, i).transformDirection(bind);
      acc.set(0, 0, 0); accN.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        if (w <= 0) continue;
        const b = si.getComponent(i, k) * 16;
        for (let q = 0; q < 16; q++) e[q] = bm[b + q];
        tv.copy(v).applyMatrix4(M);
        tn.copy(nv).transformDirection(M);
        acc.addScaledVector(tv, w);
        accN.addScaledVector(tn, w);
      }
      acc.applyMatrix4(pre);
      accN.transformDirection(pre);
      const o = off * 4 + i * 4;
      P[o] = acc.x; P[o + 1] = acc.y; P[o + 2] = acc.z; P[o + 3] = 1;
      Nn[o] = accN.x; Nn[o + 1] = accN.y; Nn[o + 2] = accN.z; Nn[o + 3] = 0;
    }
  }

  // The puff of a winter coat needs one direction per point: the models are split along uv seams and hard edges, and pushing the
  // copies of a point along their own normals tears the cloth open. Attribute weld = mean normal of all copies in the bind pose +
  // the least puffed part among them; the same mean for every baked frame goes octahedral into the free w of both textures.
  async _weld(g, P, Nn, rows, frames, rest = null) {
    const pos = g.attributes.position, nor = g.attributes.normal, part = g.attributes.part, n = pos.count, ids = new Int32Array(n), map = new Map();
    g.computeBoundingBox();
    const b = g.boundingBox, q = 20000 / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, 1e-6);
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(pos.getX(i) * q)},${Math.round(pos.getY(i) * q)},${Math.round(pos.getZ(i) * q)}`;
      let id = map.get(k);
      if (id === undefined) map.set(k, id = map.size);
      ids[i] = id;
      if (rest && (i & 511) === 511) await rest();
    }
    const rank = (p) => (p === P_TOP ? 3 : p === P_BOT ? 2 : p === P_HAIR ? 1 : 0), acc = new Float32Array(map.size * 3), low = new Float32Array(map.size).fill(-1), out = new Float32Array(n * 4);
    const mean = (get) => {
      acc.fill(0);
      for (let i = 0; i < n; i++) get(i, ids[i] * 3);
      for (let i = 0; i < acc.length; i += 3) { const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]) || 1; acc[i] /= l; acc[i + 1] /= l; acc[i + 2] /= l; }
    };
    mean((i, o) => { acc[o] += nor.getX(i); acc[o + 1] += nor.getY(i); acc[o + 2] += nor.getZ(i); });
    for (let i = 0; i < n; i++) { const p = part.getX(i), d = ids[i]; if (low[d] < 0 || rank(p) < rank(low[d])) low[d] = p; }
    for (let i = 0; i < n; i++) { const d = ids[i]; out.set([acc[d * 3], acc[d * 3 + 1], acc[d * 3 + 2], low[d]], i * 4); }
    g.setAttribute('weld', new THREE.BufferAttribute(out, 4));
    for (let f = 0; f < frames; f++) {
      if (rest) await rest();
      const o0 = f * rows * VAT_W * 4;
      mean((i, o) => { const k = o0 + i * 4; acc[o] += Nn[k]; acc[o + 1] += Nn[k + 1]; acc[o + 2] += Nn[k + 2]; });
      for (let i = 0; i < n; i++) {
        const d = ids[i] * 3, l = Math.abs(acc[d]) + Math.abs(acc[d + 1]) + Math.abs(acc[d + 2]) || 1;
        let x = acc[d] / l, y = acc[d + 1] / l;
        if (acc[d + 2] < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
        P[o0 + i * 4 + 3] = x; Nn[o0 + i * 4 + 3] = y;
      }
    }
  }

  _makeInstanced(m, merged) {
    const g = new THREE.BufferGeometry();
    g.setIndex(lighter(merged, merged.index.count > 9000 ? 0.25 : 0.45, 0.04, m.def.rb ? 0.4 : 0.05, !m.def.rb).index);   // seen from 28 m on
    g.setAttribute('position', merged.attributes.position);
    g.setAttribute('normal', merged.attributes.normal);
    g.setAttribute('color', merged.attributes.color);
    g.setAttribute('part', merged.attributes.part);
    g.setAttribute('weld', merged.attributes.weld);
    if (merged.attributes.uv) g.setAttribute('uv', merged.attributes.uv);
    const cap = TOTAL;
    const iAnim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    const iTop = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    const iBot = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    const iHat = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    for (const a of [iAnim, iTop, iBot, iHat]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iAnim', iAnim); g.setAttribute('iTop', iTop); g.setAttribute('iBot', iBot); g.setAttribute('iHat', iHat);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.0, map: m.map });
    const uni = {
      uVatPos: { value: m.vatPos }, uVatNrm: { value: m.vatNrm },
      uVatRows: { value: m.rows }, uVatNorm: { value: m.norm }, uVatMinY: { value: m.minY },
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
uniform highp sampler2D uVatPos; uniform highp sampler2D uVatNrm; uniform int uVatRows; uniform float uVatNorm; uniform float uVatMinY;
attribute vec4 iAnim; attribute vec3 iTop; attribute vec3 iBot; attribute vec4 iHat; attribute float part;
${TINT_VERT}
vec3 vatAt(highp sampler2D t, float f, int id) {
  int y = int(f) * uVatRows + id / ${VAT_W};
  return texelFetch(t, ivec2(id % ${VAT_W}, y), 0).xyz;
}
attribute vec4 weld;
vec3 weldAt(float f, int id) {
  ivec2 c = ivec2(id % ${VAT_W}, int(f) * uVatRows + id / ${VAT_W});
  vec2 e = vec2(texelFetch(uVatPos, c, 0).w, texelFetch(uVatNrm, c, 0).w);
  vec3 v = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (v.z < 0.0) v.xy = (1.0 - abs(v.yx)) * vec2(v.x < 0.0 ? -1.0 : 1.0, v.y < 0.0 ? -1.0 : 1.0);
  return normalize(v);
}`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(mix(vatAt(uVatNrm, iAnim.x, gl_VertexID), vatAt(uVatNrm, iAnim.y, gl_VertexID), fract(iAnim.z)));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(1.0, 0.0, 0.0);
#endif`)
        .replace('#include <begin_vertex>', `vec3 transformed = mix(vatAt(uVatPos, iAnim.x, gl_VertexID), vatAt(uVatPos, iAnim.y, gl_VertexID), fract(iAnim.z));${m.def.rb ? '' : '\ntransformed += weldAt(fract(iAnim.z) < 0.5 ? iAnim.x : iAnim.y, gl_VertexID) * pedPuff(weld.w, iAnim.w, iHat.w) / 1.7;'}`)
        .replace('#include <color_vertex>', `#include <color_vertex>
${m.def.rb ? RB_VERT('iTop', 'iBot', 'iHat', m) : `vColor.rgb = pedTint(color.rgb, part, iTop, iBot, iHat, iAnim.w);${m.map ? '\nvRecol = pedRecol(part, iAnim.w, iHat.w);' : ''}`}`);
      if (m.map) {
        sh.uniforms.uSkin = m.skin;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (m.def.rb ? 'varying float vRecol;\nvarying vec4 vRb;' : TEX_VERT));
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (m.def.rb ? RB_FRAG_HEAD : TEX_FRAG_HEAD)).replace('#include <color_fragment>', m.def.rb ? RB_FRAG : TEX_FRAG);
      }
    };
    mat.customProgramCacheKey = () => (m.def.rb ? `chuy-ped-vat-rb-${m.def.sex}` : m.map ? 'chuy-ped-vat-tex' : 'chuy-ped-vat');
    const im = new THREE.InstancedMesh(g, mat, cap);
    im.name = `Peds_${m.def.id}`;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = true;
    im.count = 0;
    this.group.add(im);
    m.inst = im;
    m.iAnim = iAnim; m.iTop = iTop; m.iBot = iBot; m.iHat = iHat;
  }

  _nearSlot(m) {
    if (m.nearFree.length) return m.nearFree.pop();
    if (this._nearCreated >= NEAR_MAX * 2) return null;
    this._nearCreated++;
    const root = SkeletonUtils.clone(m.root);
    let body = null;
    root.traverse((o) => { if (o.isSkinnedMesh) body = o; });
    const u = { uTop: { value: new THREE.Color() }, uBot: { value: new THREE.Color() }, uHat: { value: new THREE.Vector4() }, uPuff: { value: 0 }, uPuffScale: { value: (m.def.rb || m.def.id === '9kF7eTDbhO') ? 0 : m.geoH / 1.7 } };
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: m.def.rb ? 0.78 : 0.82,
      metalness: 0.0,
      map: m.map,
      normalMap: m.normalMap || null,
      normalScale: new THREE.Vector2(0.65, 0.65),
    });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
uniform vec3 uTop; uniform vec3 uBot; uniform vec4 uHat; uniform float uPuff; uniform float uPuffScale; attribute float part; attribute vec4 weld;
${TINT_VERT}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed += weld.xyz * pedPuff(weld.w, uPuff, uHat.w) * uPuffScale;`)
        .replace('#include <color_vertex>', `#include <color_vertex>
${m.def.rb ? RB_VERT('uTop', 'uBot', 'uHat', m) : `vColor.rgb = pedTint(color.rgb, part, uTop, uBot, uHat, uPuff);${m.map ? '\nvRecol = pedRecol(part, uPuff, uHat.w);' : ''}`}`);
      if (m.map) {
        sh.uniforms.uSkin = m.skin;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (m.def.rb ? 'varying float vRecol;\nvarying vec4 vRb;' : TEX_VERT));
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (m.def.rb ? RB_FRAG_HEAD : TEX_FRAG_HEAD)).replace('#include <color_fragment>', m.def.rb ? RB_FRAG : TEX_FRAG);
      }
    };
    mat.customProgramCacheKey = () => (m.def.rb ? `chuy-ped-near-rb-${m.def.sex}` : m.map ? 'chuy-ped-near-tex' : 'chuy-ped-near');
    body.material = mat;
    body.frustumCulled = false;
    body.castShadow = true;
    body.receiveShadow = true;
    const holder = new THREE.Group();
    root.scale.setScalar(m.norm);
    root.position.y = -m.minY * m.norm;
    holder.add(root);
    holder.visible = false;
    this.group.add(holder);
    const mixer = new THREE.AnimationMixer(root);
    const acts = {};
    for (const k of ['walk', 'idle', 'sit', ...Object.keys(POSES)]) {
      if (!m.clips[k]) continue;
      acts[k] = mixer.clipAction(m.clips[k]);
      acts[k].play();
      acts[k].setEffectiveWeight(0);
    }
    const slot = { holder, body, mixer, acts, u };
    m.nearAll.push(slot);
    return slot;
  }

  _blobInit() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)');
    gr.addColorStop(0.5, 'rgba(0,0,0,0.3)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.blob = new THREE.InstancedMesh(geo, mat, TOTAL);
    this.blob.name = 'PedBlobs';
    this.blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blob.frustumCulled = false;
    this.blob.renderOrder = 1;
    this.blob.count = 0;
    this.group.add(this.blob);
  }

  // ---------------------------------------------------------------- placement
  _indexPaths(paths, lanes) {
    // walking density: busier on Chuy and around the Ala-Too square
    const K = { primary: 2.6, secondary: 2.0, tertiary: 1.3 }, near = new Map(), C = 24;
    for (const l of lanes) { const k = K[l.hw]; if (!k) continue; for (let i = 1; i < l.pts.length; i++) { const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 12); for (let j = 0; j <= n; j++) { const q = Math.floor((ax + (bx - ax) * j / n) / C) * 10007 + Math.floor((az + (bz - az) * j / n) / C); if (!(near.get(q) >= k)) near.set(q, k); } } }
    const street = (x, z) => { let m = 0.6; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) m = Math.max(m, near.get((Math.floor(x / C) + i) * 10007 + Math.floor(z / C) + j) || 0); return m; };
    const weight = (mx, mz, len) => {
      len *= street(mx, mz);   // people keep to the shopping streets, not to the lanes between houses
      const chuyZ = 33.12 + (mx + 397.27) * 0.0425;
      let w = len;
      if (Math.abs(mz - chuyZ) < 32) w *= 2.2;
      if (Math.hypot(mx - MANAS_POS[0], mz - MANAS_POS[2]) < 90) w *= 3.0;
      return w;
    };
    if (this.regional) {
      this._weight = weight;
      const c = this.camera.getWorldPosition(new THREE.Vector3());
      this._startRegion(c.x, c.z);
      while (!this._region.nav.job.next().done);
      this._takeRegion();
      return;
    }
    this._useNav(new PedNav(paths, this.physics, lanes, weight));
  }

  _useNav(nav) {
    this.nav = nav;
    this.stats.nav = this.nav.stats;
    this.segs = [];
    this.cells = new Map();
    for (const e of this.nav.edges) {
      const seg = { e, len: e.len, w: e.w, mx: e.mx, mz: e.mz };
      const key = `${Math.floor(e.mx / 60)},${Math.floor(e.mz / 60)}`;
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(seg);
      this.segs.push(seg);
    }
  }

  // Big city: the walking graph covers REGION metres round the camera and is rebuilt ahead of the traveller.
  _startRegion(x, z) {
    const near = (p) => Math.abs(p[0] - x) < REGION && Math.abs(p[1] - z) < REGION;
    const cut = (lines) => {
      const out = [];
      for (const pl of lines) {
        let run = [];
        const push = () => { if (run.length > 1) { run.low = pl.low; out.push(run); } };
        for (let i = 0; i < pl.length; i++) {
          if (near(pl[i]) || (i + 1 < pl.length && near(pl[i + 1])) || (i > 0 && near(pl[i - 1]))) run.push(pl[i]);
          else { push(); run = []; }
        }
        push();
      }
      return out;
    };
    const lanes = cut(this._lanes.map((l) => l.pts)).map((pts) => ({ pts }));
    this._region = { x, z, nav: new PedNav(cut(this._paths), this.physics, lanes, this._weight, true) };
  }

  _takeRegion() {
    this._useNav(this._region.nav);
    this._at = this._region;
    this._region = null;
    this._center.set(1e9, 1e9);
  }

  _stepRegion(cx, cz, jump) {
    const off = Math.max(Math.abs(cx - this._at.x), Math.abs(cz - this._at.z));
    if (off > REGION - 60 && jump > 60) {          // teleport out of the region: build it now
      this._startRegion(cx, cz);
      while (!this._region.nav.job.next().done);
      this._takeRegion();
      return;
    }
    if (!this._region && off > 120) this._startRegion(cx, cz);
    if (!this._region) return;
    const t0 = performance.now();
    do { if (this._region.nav.job.next().done) { this._takeRegion(); return; } } while (performance.now() - t0 < 1.5);
  }

  // put a walker on edge e at t, keeping to the right of its way
  _putOnEdge(p, e, t) {
    p.e = e; p.t = t; p.fwd = this.rng.next() < 0.5; p.waitT = 0;
    p.lane = 0.2 + this.rng.next() * 0.8;
    const sg = p.fwd ? 1 : -1;
    p.r = (sg > 0 ? e.wPos : e.wNeg) * p.lane;
    p.bx = e.a.x + (e.b.x - e.a.x) * t + e.nx * sg * p.r;
    p.bz = e.a.z + (e.b.z - e.a.z) * t + e.nz * sg * p.r;
    p.x = p.bx; p.z = p.bz; p.y = e.low ? this.physics.under.bottom(p.x, p.z) : inApron(p.x, p.z) ? 0.006 : SIDEWALK_Y;
    p.yaw = Math.atan2(e.ux * sg, e.uz * sg);
  }

  // final position = base + personal space + dodge, pushed out of walls, props, parked and moving cars
  _place(p, bx, bz) {
    let x = bx + p.sepX + p.dodgeX, z = bz + p.sepZ + p.dodgeZ;
    if (p.d < 130 && !p.fixed) {
      const w = this._resolveWall(x, z, 0.4, p.y); x = w.x; z = w.z;
      const c = this._resolveCars(x, z, 0.42, p.y); x = c.x; z = c.z;
    }
    p.x = x; p.z = z;
    if (!p.road) p.y = p.bench?.y ?? (p.e?.low ? this.physics.under.bottom(x, z) : inApron(x, z) ? 0.006 : SIDEWALK_Y);
  }

  // health check: walkers within 130 m standing in a wall or a car (should be 0)
  health() {
    let inWall = 0, inCar = 0, waiting = 0, n = 0;
    for (const p of this.peds) {
      if (p.d > 130 || p.mode === 'sit' || p.fixed) continue;
      n++;
      if (this._resolveWall(p.x, p.z, 0.15, p.y).hit) inWall++;
      if (this._resolveCars(p.x, p.z, 0.05, p.y).hit) inCar++;
      if (p.waitT > 0) waiting++;
    }
    return { n, inWall, inCar, waiting };
  }

  _cars() { return this._carsNear || (this.life && this.life.cars ? this.life.cars : null); }

  _resolveCars(x, z, r, y = 0) {
    const cars = this._cars();
    if (!cars) return { x, z, hit: false };
    let hit = false;
    for (const c of cars) {
      if (c.lane < 0 || !c.node || !c.node.visible || Math.abs(c.y - y) > 3.3) continue;
      const dx = x - c.node.position.x, dz = z - c.node.position.z;
      const hl = c.len * 0.5 + r, hw = c.width * 0.5 + r;
      if (dx * dx + dz * dz > (hl + 0.5) * (hl + 0.5)) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const lo = dx * fx + dz * fz, la = dx * fz - dz * fx;
      if (Math.abs(lo) >= hl || Math.abs(la) >= hw) continue;
      const pl = hl - Math.abs(lo), pw = hw - Math.abs(la);
      if (pw < pl) { const k = la >= 0 ? pw : -pw; x += fz * k; z -= fx * k; }
      else { const k = lo >= 0 ? pl : -pl; x += fx * k; z += fz * k; }
      hit = true;
    }
    return { x, z, hit };
  }

  // nobody steps onto a carriageway edge while a car is about 3 s away from it
  _clearToCross(e) {
    const cars = this._cars();
    if (!cars) return true;
    const ax = e.a.x, az = e.a.z, dx = e.b.x - ax, dz = e.b.z - az, L2 = e.len * e.len;
    for (const c of cars) {
      if (c.lane < 0 || !c.node || !c.node.visible || c.y < -3.3) continue;
      const cx = c.node.position.x, cz = c.node.position.z;
      let t = ((cx - ax) * dx + (cz - az) * dz) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - cx, qz = az + dz * t - cz;
      const d = Math.hypot(qx, qz);
      const v = Math.abs(c.v || 0);
      if (d > 3.5 + v * 3.0) continue;
      if (d > 3.5 && (v < 0.5 || Math.sin(c.yaw) * qx + Math.cos(c.yaw) * qz < 0)) continue;
      return false;
    }
    return true;
  }

  _carAhead(p) {
    const cars = this._cars();
    if (!cars) return false;
    const e = p.e, sg = p.fwd ? 1 : -1;
    for (const c of cars) {
      if (c.lane < 0 || !c.node || !c.node.visible || Math.abs(c.y - p.y) > 3.3) continue;
      const dx = c.node.position.x - p.x, dz = c.node.position.z - p.z;
      const reach = c.len * 0.5 + 1.8;
      if (dx * dx + dz * dz > reach * reach) continue;
      if (dx * e.ux * sg + dz * e.uz * sg > 0) return true;
    }
    return false;
  }

  _refreshCandidates(cx, cz) {
    this._center.set(cx, cz);
    this._postsRound(cx, cz);
    const r = Math.ceil(RING / 60) + 1;
    const gx = Math.floor(cx / 60), gz = Math.floor(cz / 60);
    const cand = [];
    let tot = 0;
    for (let ix = gx - r; ix <= gx + r; ix++) {
      for (let iz = gz - r; iz <= gz + r; iz++) {
        const list = this.cells.get(`${ix},${iz}`);
        if (!list) continue;
        for (const s of list) {
          const d = Math.hypot(s.mx - cx, s.mz - cz);
          if (d > RING) continue;
          // denser near the camera, where it is seen
          tot += s.w * (1 + 3.0 * Math.max(0, 1 - d / 100));
          cand.push([tot, s]);
        }
      }
    }
    this.cand = cand;
    this.candTot = tot;
  }

  _pickSeg() {
    if (!this.cand.length && !this.segs.length) return null;
    if (!this.cand.length) return this.segs[this.rng.int(0, this.segs.length - 1)];
    const r = this.rng.next() * this.candTot;
    let lo = 0, hi = this.cand.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.cand[mid][0] < r) lo = mid + 1; else hi = mid; }
    return this.cand[lo][1];
  }

  _newPed() {
    // V-10: a share of the crowd are the realistic Mint people (textured, ~19k tris each)
    const low = this.models.filter((x) => !x.def.tex);
    const pool = low.length ? low : this.models;
    const m = pool[this.rng.int(0, pool.length - 1)];
    const p = {
      m, mode: 'walk', path: null, e: null, fwd: true, r: 0, lane: 0.5, bx: 0, bz: 0, y: SIDEWALK_Y, waitT: 0, i: 0, t: 0, dir: 1, speed: 1.2, side: 0,
      x: 0, z: 0, yaw: 0, phase: this.rng.next(), pauseT: 0, idleT: 0,
      top: new THREE.Color(), bot: new THREE.Color(), hat: new THREE.Vector4(), puff: 0,
      h: 1.7, near: null, dodgeX: 0, dodgeZ: 0, dodgeT: 0, sepX: 0, sepZ: 0, follow: null, bench: null, vis: false, d: 0, walkW: 1,
    };
    this._dress(p);
    return p;
  }

  _dress(p) {
    const pal = PALETTE[this.season] || PALETTE.summer;
    const pick = (arr) => arr[this.rng.int(0, arr.length - 1)];
    p.top.setHex(pick(pal.top));
    p.bot.setHex(pick(pal.bot));
    const jitter = 0.88 + this.rng.next() * 0.24;
    p.top.multiplyScalar(jitter);
    const hatOn = (!p.m?.def?.rb && this.rng.next() < pal.hatP) ? 1 : 0;
    const hc = new THREE.Color(pick(pal.hat));
    p.hat.set(hc.r, hc.g, hc.b, hatOn);
    p.kalpak = this.rng.next() < 0.13;
    p.puff = p.m?.def?.rb ? 0 : pal.puff * (0.6 + this.rng.next() * 0.8);
    this._sleeves(p);
    this._height(p);
  }

  // Rocketbox: where the sleeves end (9 = long); people in a suit keep it
  _sleeves(p) {
    const d = p.m?.def; if (!d?.rb) return;
    p.puff = 0; const hot = this.season === 'summer', suit = this.rng.next() < (d.suit || 0);
    p.hat.w = hot && !suit && this.rng.next() < 0.92 ? (d.sex === 'f' && this.rng.next() < 0.35 ? 0.22 : 0.5 + this.rng.next() * 0.25) : 9;
    if (suit) p.top.setRGB(-1, 0, 0), p.bot.setRGB(-1, 0, 0);
    else if (p.top.r < 0) { const pal = PALETTE[this.season] || PALETTE.summer; p.top.setHex(pal.top[this.rng.int(0, pal.top.length - 1)]); p.bot.setHex(pal.bot[this.rng.int(0, pal.bot.length - 1)]); }
  }

  _height(p) {
    const f = p.m.def.sex === 'f';
    p.h = (f ? 1.63 : 1.76) * (1 + (this.rng.next() - 0.5) * 0.1);
  }

  _setModel(p, m) {
    if (!m || m === p.m) return;
    if (p.rag) this.chaos.release(p);
    if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
    p.m = m;
    if (m.def.rb) this._sleeves(p); else if (p.top.r < 0) this._dress(p); else if (p.hat.w > 0) p.hat.w = 0;
    this._height(p);
  }

  _resolveWall(x, z, r = WALL_R, y = 0) {
    return this.physics ? this.physics.resolveCircle(x, z, r, y) : { x, z, hit: false };
  }

  _tooClose(x, z, minD, skipPed = null) {
    const m2 = minD * minD;
    for (const q of this.peds) {
      if (q === skipPed || q.d > RING) continue;
      const dx = q.x - x, dz = q.z - z;
      if (dx * dx + dz * dz < m2) return true;
    }
    return false;
  }

  // someone who got up after a crash finds the nearest pavement and walks on
  _homeEdge(p) {
    let best = null, bd = 30;
    for (let k = 0; k < 60; k++) {
      const e = this._pickSeg()?.e;
      if (!e || e.road || e.low) continue;
      const dx = e.b.x - e.a.x, dz = e.b.z - e.a.z, t = Math.max(0, Math.min(1, ((p.x - e.a.x) * dx + (p.z - e.a.z) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(p.x - e.a.x - dx * t, p.z - e.a.z - dz * t);
      if (d < bd) { bd = d; best = [e, t]; }
    }
    if (!best) { p.sore = 3; return; }
    if (bd > 6 && p.vis) { p.sore = 2; return; }
    this._putOnEdge(p, best[0], best[1]); p.mode = 'walk';
  }

  _separateNear(dt) {
    const cell = 2.0;
    const grid = new Map();
    const active = [];
    for (const p of this.peds) {
      if (p.d > 65 || p.mode === 'sit' || p.fixed) {
        p.sepX *= Math.exp(-4 * dt);
        p.sepZ *= Math.exp(-4 * dt);
        continue;
      }
      active.push(p);
      const gx = Math.floor(p.x / cell), gz = Math.floor(p.z / cell);
      const k = `${gx},${gz}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(p);
    }
    const min2 = SEP_R * SEP_R;
    const pushRate = Math.min(1, dt * 6.5);
    const decay = Math.exp(-2.8 * dt);
    for (const p of active) {
      let tx = 0, tz = 0;
      const gx = Math.floor(p.x / cell), gz = Math.floor(p.z / cell);
      const px = p.x, pz = p.z;
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          const bucket = grid.get(`${ix},${iz}`);
          if (!bucket) continue;
          for (const q of bucket) {
            if (q === p) continue;
            const dx = px - q.x, dz = pz - q.z;
            const d2 = dx * dx + dz * dz;
            if (d2 >= min2) continue;
            const d = Math.sqrt(d2);
            const ov = (SEP_R - d) * 0.55;
            if (d > 0.001) { tx += (dx / d) * ov; tz += (dz / d) * ov; }
            else {
              const ang = (p.phase * 6.28318);
              tx += Math.cos(ang) * ov; tz += Math.sin(ang) * ov;
            }
          }
        }
      }
      if (tx !== 0 || tz !== 0) {
        p.sepX += tx * pushRate;
        p.sepZ += tz * pushRate;
      } else {
        p.sepX *= decay;
        p.sepZ *= decay;
      }
      const mag = Math.hypot(p.sepX, p.sepZ);
      if (mag > 0.95) { p.sepX = (p.sepX / mag) * 0.95; p.sepZ = (p.sepZ / mag) * 0.95; }
    }
  }

  // a Mint person nobody within MIX_R metres already is
  _pickReal(p) {
    const used = new Set();
    for (const q of this.peds) {
      if (q === p || !q.m.def.tex) continue;
      const dx = q.x - p.x, dz = q.z - p.z;
      if (dx * dx + dz * dz < MIX_R * MIX_R) used.add(q.m);
    }
    const free = this.realModels.filter((m) => !used.has(m));
    const pool = free.length ? free : this.realModels;
    let t = 0; for (const m of pool) t += m.def.w || 1;
    t *= this.rng.next(); for (const m of pool) if ((t -= m.def.w || 1) <= 0) return m;
    return pool[0];
  }

  setSeason(season) {
    if (!PALETTE[season]) season = 'summer';
    if ((season === 'winter') !== (this.season === 'winter')) { this._center.set(1e9, 1e9); this._refill = true; }   // the summer trade opens or closes: everyone finds a new place
    this.season = season;
    for (const p of this.peds) this._dress(p);
  }

  _inView(x, z, cam) {
    const dx = x - cam.x, dz = z - cam.z;
    if (dx * dx + dz * dz > VIS_R * VIS_R) return false;
    this._p.set(x, SIDEWALK_Y + 0.9 + height(x, z) - height(cam.x, cam.z), z);
    return this._frustum.containsPoint(this._p) || dx * dx + dz * dz < 4;
  }

  // an unposed copy of the person, for the soul (chaos.js)
  cloneBody(p) {
    const root = SkeletonUtils.clone(p.m.root);
    root.scale.setScalar(p.m.norm); root.position.y = -p.m.minY * p.m.norm;
    const g = new THREE.Group(); g.add(root);
    if (p.m.clips.idle) { const x = new THREE.AnimationMixer(root); x.clipAction(p.m.clips.idle).play(); x.update(0.1); }
    return g;
  }

  _spawn(p, cx, cz, initial) {
    if (p.rag) this.chaos.release(p);
    this.riders?.drop(p); p.pose = null; p.follow = null; p.over = p.role = p.fight = null; p.stride = p.thief = p.bold = false; p.panic = 0;
    if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
    if (p.bench) { p.bench.used = 0; p.bench = null; }
    p.fixed = false;
    const cam = { x: cx, z: cz };
    if (this.riders?.take(p, cx, cz, initial)) return;
    const roll = this.rng.next();
    for (let k = 0; k < 14 && this.nearActs?.length && roll > 0.6; k++) { const q = this.nearActs[this.rng.int(0, this.nearActs.length - 1)], d = Math.hypot(q.x - cx, q.z - cz); if (!q.used && (initial || d > 120 || (d > 25 && !this._inView(q.x, q.z, cam))) && this._takePost(p, q)) return; }
    // keep re-spawns out of sight so nobody pops in
    const ok = (x, z) => {
      const d = Math.hypot(x - cx, z - cz);
      if (d > RING) return false;
      if (this._resolveWall(x, z, WALL_R).hit) return false;
      if (this._tooClose(x, z, APART, p)) return false;
      if (initial) return true;
      return d > 150 || (!this._inView(x, z, cam) && d > 25);
    };
    if (roll < 0.34 && this.nearPosts.length) {
      for (let k = 0; k < 10; k++) {
        const L = k < 5 && this.nearSellers.length ? this.nearSellers : this.nearPosts, q = L[this.rng.int(0, L.length - 1)];   // no stall without its seller
        if (q.used) continue;
        const d = Math.hypot(q.x - cx, q.z - cz);
        if (!initial && d < 120 && (d < 25 || this._inView(q.x, q.z, cam))) continue;
        if (this._takePost(p, q)) return;
      }
    }
    if (roll < 0.40 && this.busStops.length) {
      for (let k = 0; k < 6; k++) {
        const b = this.busStops[this.rng.int(0, this.busStops.length - 1)];
        const x = b.x + (this.rng.next() - 0.5) * 7.0, z = b.z + (this.rng.next() - 0.5) * 2.2;
        if (!ok(x, z)) continue;
        p.mode = 'stand'; p.e = null;
        p.x = x; p.z = z; p.bx = x; p.bz = z;
        p.yaw = b.yaw + Math.PI * 0.5 + (this.rng.next() - 0.5) * 1.4;
        p.idleT = 1e9;
        return;
      }
    }
    for (let k = 0; k < 24; k++) {
      const e = this._pickSeg()?.e;
      if (!e) continue;
      const t = this.rng.next();
      const x = e.a.x + (e.b.x - e.a.x) * t, z = e.a.z + (e.b.z - e.a.z) * t;
      if (!ok(x, z)) continue;
      this._putOnEdge(p, e, t);
      p.speed = 1.05 + this.rng.next() * 0.5;
      if (roll < 0.48) {
        // small groups standing and talking on the sidewalk
        p.mode = 'stand';
        p.idleT = 6 + this.rng.next() * 30;
        p.yaw += (this.rng.next() - 0.5) * 3.0;
      } else {
        p.mode = 'walk'; this.riders?.mount(p);
      }
      return;
    }
    // nowhere to go: park it far away until the next recycle
    p.mode = 'stand'; p.e = null; p.x = p.bx = cx + 5000; p.z = p.bz = cz; p.idleT = 1e9;
  }

  _pairUp() {
    // ~25% of walkers walk side by side with someone (wider 0.95m spacing, never identical clones!)
    let n = 0;
    for (let k = 0; k + 1 < this.peds.length; k += 2) {
      const a = this.peds[k], b = this.peds[k + 1];
      if (a.mode !== 'walk' || b.mode !== 'walk' || a.follow || b.follow || a.gear || b.gear) continue;
      if (this.rng.next() > 0.3) continue;
      if (a.m === b.m && this.realModels.length > 1) {
        const alt = this.realModels.find((x) => x !== a.m);
        if (alt) this._setModel(b, alt);
      }
      b.follow = a;
      b.e = a.e; b.t = a.t; b.fwd = a.fwd; b.r = a.r; b.waitT = 0;
      b.lane = a.lane > 0.55 ? a.lane - 0.45 : a.lane + 0.45;
      n++;
    }
    return n;
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    this._now = (this._now || 0) + dt;
    this._carsNear = this.life?.cars ? this.life.cars.filter((c) => c.lane >= 0 && c.node?.visible) : null;
    if (!this.peds.length) return;
    const camObj = this.camera;
    camObj.updateMatrixWorld();
    this._pm.multiplyMatrices(camObj.projectionMatrix, camObj.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._pm);
    const cam = camObj.getWorldPosition(this._cam);
    const cx = cam.x, cz = cam.z;
    const jump = this._last ? Math.hypot(cx - this._last.x, cz - this._last.y) : 0;
    this._last = new THREE.Vector2(cx, cz);
    if (this.regional) this._stepRegion(cx, cz, jump);
    if (Math.hypot(cx - this._center.x, cz - this._center.y) > 30) this._refreshCandidates(cx, cz);
    if (jump > 60 || this._refill) {
      this._refill = false;
      // camera teleported (shot, story cut, respawn): fill the new place at once
      for (const p of this.peds) this._spawn(p, cx, cz, true);
      this._pairUp();
    }

    const step = dt; let odd = this._odd = (this._odd || 0) ^ 1;
    for (const p of this.peds) {
      if (p.rag && p.pose) { if (p.gear) this.riders.fell(p); p.pose = null; }
      if (THRIFT) {
        odd ^= 1; dt = step;
        if (odd && !p.owed && p.d > 40 && !p.rag && !p.hop && jump < 1) { p.owed = step; continue; }
        dt += p.owed || 0; p.owed = 0;
      }
      if (p.mode === 'walk') this._walk(p, dt);
      else if (p.mode === 'road') this.riders.drive(p, dt);
      else if (p.mode === 'act') p.bench.step(p, dt, this);
      else if (p.mode === 'stand') {
        p.idleT -= dt;
        p.phase = (p.phase + dt * (p.pose ? 0.16 : 0.25)) % 1;
        if (p.idleT <= 0 && p.e) p.mode = 'walk';
        this._place(p, p.bx, p.bz);
      }
      if (p.sore > 0 && (p.sore -= dt) <= 0) this._homeEdge(p);
      if (p.hop) {
        const k = Math.min(dt, p.hop.t) / 0.3;
        p.dodgeX += p.hop.x * k; p.dodgeZ += p.hop.z * k; p.dodgeT = 1.6;
        if ((p.hop.t -= dt) <= 0) p.hop = null;
      } else if (p.dodgeT > 0) {
        p.dodgeT -= dt;
        const dec = Math.exp(-2.2 * dt);
        p.dodgeX *= dec; p.dodgeZ *= dec;
      }
      const dx = p.x - cx, dz = p.z - cz;
      p.d = Math.sqrt(dx * dx + dz * dz);
      if (p.d > RECYCLE_FAR) this._spawn(p, cx, cz, false);
      p.vis = Boolean(p.rag) || this._inView(p.x, p.z, cam);
      if (this.realModels.length && p.mode !== 'sit' && !p.rag && !p.pose && p.mode !== 'act') {
        if (p.bench?.sex) { /* the bride stays the bride */ } else if (!p.m.def.tex && p.d < SWAP_IN && (!p.vis || p.d < NEAR_R + 3)) this._setModel(p, this._pickReal(p));
        else if (p.m.def.tex && p.d > SWAP_OUT && !p.vis && this.lowModels.length) this._setModel(p, this.lowModels[this.rng.int(0, this.lowModels.length - 1)]);
      }
    }

    dt = step;
    this._separateNear(dt);
    this._fillRing(cx, cz, cam);

    // nearest visible ones get a real skeleton
    const want = this.peds.filter((p) => p.rag || (p.vis && p.d < NEAR_R)).sort((a, b) => (a.rag ? -1 : a.d) - (b.rag ? -1 : b.d)).slice(0, Math.min(NEAR_MAX, this.nearMax || NEAR_MAX));
    const wantSet = new Set(want);
    for (const p of this.peds) {
      if (p.near && !wantSet.has(p)) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
    }
    for (const p of want) if (!p.near) p.near = this._nearSlot(p.m);

    for (const m of this.models) m._n = 0;
    let blobs = 0, drawn = 0, near = 0;
    this.kalpaks ??= new Kalpaks(this.group);
    this.kalpaks.begin(); (this.held ??= new Held(this.group)).begin(); this.riders?.begin();
    for (const p of this.peds) {
      if (!p.vis) continue;
      drawn++;
      const x = p.x, z = p.z;   // already resolved against walls and cars in _place
      const sc = p.h;
      const tw = p.mode === 'walk' || p.stride || (p.gait && p.mode === 'act') ? 1 : 0;
      p.walkW += (tw - p.walkW) * Math.min(1, dt * 6);
      if (p.gear) this.riders.put(p);
      if (p.near) {
        near++;
        const s = p.near;
        s.holder.visible = true;
        if (p.rag) { s.body.castShadow = true; continue; }   // chaos.js moves the bones
        s.holder.position.set(x, p.y, z);
        s.holder.rotation.y = p.yaw; s.holder.rotation.z = p.roll || 0;
        s.holder.scale.setScalar(sc);
        s.u.uTop.value.copy(p.top); s.u.uBot.value.copy(p.bot); s.u.uHat.value.copy(p.hat); s.u.uPuff.value = p.puff;
        const A = s.acts;
        const act = p.pose && A[p.pose], sitW = act || (p.mode === 'sit' && A.sit) ? 1 : 0;
        for (const k in POSES) if (A[k]) { const w = A[k] === act ? 1 : 0; if (A[k].getEffectiveWeight() !== w) A[k].setEffectiveWeight(w); if (w) A[k].time = p.phase * A[k].getClip().duration; }
        if (A.walk) { A.walk.setEffectiveWeight(p.walkW * (1 - sitW)); A.walk.time = p.phase * A.walk.getClip().duration; }
        if (A.idle) { A.idle.setEffectiveWeight((1 - p.walkW) * (1 - sitW)); A.idle.time = p.phase * A.idle.getClip().duration; }
        if (A.sit) { A.sit.setEffectiveWeight(act ? 0 : sitW); A.sit.time = A.sit.getClip().duration * 0.5; }
        s.mixer.update(0);
        if (p.over) p.over(s, p); else s.limbs?.undo();   // limbs.js: fists, a waving hand, a medic
        if (p.kalpak && CAP_FITS.test(p.m.def.id)) this.kalpaks.put(p);
        if (act) this.held.put(p); else if (p.bench?.cup && p.over && s.limbs) this.held.cup(p, s.limbs.b.rHand); else if (p.gun && s.limbs) this.held.gun(p, s.limbs.b.rHand);
        const cast = p.d < SHADOW_R;
        if (s.body.castShadow !== cast) s.body.castShadow = cast;
        if (cast) continue;
      } else {
        const m = p.m;
        const k = m._n++;
        this._q.setFromAxisAngle(this._up, p.yaw); if (p.roll) this._q.multiply(this._q2.setFromAxisAngle(this._ahead, p.roll));
        this._m.compose(this._p.set(x, p.y, z), this._q, this._s.set(sc, sc, sc));
        m.inst.setMatrixAt(k, this._m);
        let fa, fb, bl;
        const P = p.pose && m.clips.pedal && POSES[p.pose];
        if (P) { const f = p.phase * P.n; fa = P.from + (Math.floor(f) % P.n); fb = P.from + ((Math.floor(f) + 1) % P.n); bl = f - Math.floor(f); }
        else if (p.mode === 'sit') { fa = fb = WALK_F + IDLE_F; bl = 0; }
        else if (p.walkW > 0.5) { const f = p.phase * WALK_F; fa = Math.floor(f) % WALK_F; fb = (fa + 1) % WALK_F; bl = f - Math.floor(f); }
        else { const f = p.phase * IDLE_F; fa = WALK_F + (Math.floor(f) % IDLE_F); fb = WALK_F + ((Math.floor(f) + 1) % IDLE_F); bl = f - Math.floor(f); }
        m.iAnim.setXYZW(k, fa, fb, bl, p.puff);
        m.iTop.setXYZ(k, p.top.r, p.top.g, p.top.b);
        m.iBot.setXYZ(k, p.bot.r, p.bot.g, p.bot.b);
        m.iHat.setXYZW(k, p.hat.x, p.hat.y, p.hat.z, p.hat.w);
        if (p.kalpak && CAP_FITS.test(m.def.id) && p.d < 120) this.kalpaks.put(p);
        if (P) this.held.put(p);
      }
      const r = p.mode === 'sit' ? 0.9 : 0.75;
      this._q.identity();
      this._m.compose(this._p.set(x, p.y + 0.012, z), this._q, this._s.set(r, 1, r));
      this.blob.setMatrixAt(blobs++, this._m);
    }
    for (const m of this.models) {
      m.inst.count = m._n;
      if (m._n) {
        m.inst.instanceMatrix.needsUpdate = true;
        m.iAnim.needsUpdate = true; m.iTop.needsUpdate = true; m.iBot.needsUpdate = true; m.iHat.needsUpdate = true;
      }
      m.inst.visible = m._n > 0;
    }
    this.kalpaks.end(); this.held.end(); this.riders?.end(dt);
    this.blob.count = blobs;
    this.blob.instanceMatrix.needsUpdate = true;
    this.stats.near = near;
    // V-12 check: visible low-poly people inside the near ring (only bench sitters should be there)
    this.stats.lowClose = this.peds.filter((p) => p.vis && p.d < NEAR_R && !p.m.def.tex).map((p) => p.mode);
    this.stats.realNear = this.peds.filter((p) => p.d < SWAP_IN && p.m.def.tex).length;
    this.stats.drawn = drawn;
  }

  _fillRing(cx, cz, cam) {
    let inRing = 0;
    for (const p of this.peds) if (p.d < NEAR_RING) inRing++;
    this.stats.ring = inRing;
    if (inRing >= NEAR_TARGET) return;
    // donors: farthest first, never anyone the camera sees
    const donors = this.peds.filter((p) => !p.vis && p.d > 110 && !p.bench && !p.road).sort((a, b) => b.d - a.d);
    let moved = 0;
    for (const p of donors) {
      if (moved >= (TOTAL > 300 ? 8 : 4) || inRing + moved >= NEAR_TARGET) break;
      if (this._spawnNear(p, cx, cz, cam)) moved++;
    }
  }

  _spawnNear(p, cx, cz, cam) {
    if (this.nearPosts.length && this.rng.next() < 0.45) for (let k = 0; k < 8; k++) {
      const A = k < 6 && this.nearActs.length ? this.nearActs : this.nearPosts, q = A[this.rng.int(0, A.length - 1)], d = Math.hypot(q.x - cx, q.z - cz);
      if (!q.used && d > 10 && d < NEAR_RING + 30 && !this._inView(q.x, q.z, cam) && this._takePost(p, q)) { p.d = d; return true; }
    }
    for (let k = 0; k < 30; k++) {
      const s = this._pickSeg();
      if (!s) return;
      if (Math.hypot(s.mx - cx, s.mz - cz) > NEAR_RING + 10) continue;
      const e = s.e;
      const t = this.rng.next();
      const x = e.a.x + (e.b.x - e.a.x) * t, z = e.a.z + (e.b.z - e.a.z) * t;
      const d = Math.hypot(x - cx, z - cz);
      if (d < 10 || d > NEAR_RING || this._inView(x, z, cam)) continue;
      if (this._resolveWall(x, z, WALL_R).hit || this._tooClose(x, z, APART, p)) continue;
      if (p.near) { p.near.holder.visible = false; p.m.nearFree.push(p.near); p.near = null; }
      p.follow = null;
      this._putOnEdge(p, e, t);
      if (!p.gear) p.speed = 1.05 + this.rng.next() * 0.5;
      p.d = d;
      p.mode = this.rng.next() < 0.15 && !p.gear ? 'stand' : 'walk'; if (p.mode === 'walk' && !p.gear) { p.pose = null; this.riders?.mount(p); }
      p.idleT = 5 + this.rng.next() * 20;
      return true;
    }
    return false;
  }

  _walk(p, dt) {
    if (p.follow) {
      const L = p.follow;
      if (L.mode !== 'walk' || !L.e) p.follow = null;
      else { p.e = L.e; p.t = L.t; if (p.fwd !== L.fwd) { p.fwd = L.fwd; p.r = -p.r; } p.speed = L.speed; p.pauseT = L.pauseT; }
    }
    let e = p.e;
    if (!e) { p.mode = 'stand'; p.idleT = 1e9; return; }
    if (p.pauseT > 0) { p.pauseT -= dt; p.phase = (p.phase + dt * 0.3) % 1; }
    else if (!p.follow) {
      let t = p.t + ((p.fwd ? 1 : -1) * p.speed * (p.gear ? p.ease ?? 1 : 1) * dt) / e.len;
      if (t > 1 || t < 0) {
        const n = t > 1 ? e.b : e.a;
        let ne = this.nav.next(e, n, this.rng);
        if (ne !== e && ne.road && !p.bold && !this._clearToCross(ne)) {
          // wait at the kerb; after ~8 s give up and turn back
          p.waitT += 0.5;
          if (p.waitT > 8) ne = e;
          else { t = t > 1 ? 1 : 0; p.pauseT = 0.5; ne = null; }
        }
        if (ne === e) {
          p.fwd = !p.fwd; p.r = -p.r; p.waitT = 0;
          t = t > 1 ? 1 : 0;
          p.pauseT = 0.6 + this.rng.next() * 2.5;
        } else if (ne) {
          const over = Math.min(ne.len, Math.abs(t > 1 ? t - 1 : t) * e.len);
          p.e = e = ne; p.fwd = ne.a === n; p.waitT = 0;
          t = p.fwd ? over / ne.len : 1 - over / ne.len;
        }
      } else if (e.road && this._carAhead(p)) {
        t = p.t; p.pauseT = 0.35;
      }
      p.t = t < 0 ? 0 : t > 1 ? 1 : t;
    }
    if (p.gear) { p.phase = (p.phase + dt * p.cad * (p.pauseT > 0 ? 0 : p.ease ?? 1)) % 1; this.riders.walk(p, dt); }
    else if (p.pauseT <= 0) p.phase = (p.phase + dt * p.speed / ((p.pose === 'run' ? 2.4 : 1.45) * p.h / 1.72)) % 1;
    // keep right of the way, inside this edge's free width, eased round corners
    const sg = p.fwd ? 1 : -1;
    const wR = sg > 0 ? e.wPos : e.wNeg, wL = sg > 0 ? e.wNeg : e.wPos;
    p.r += (wR * p.lane - p.r) * Math.min(1, dt * 1.6);
    p.r = Math.max(-wL, Math.min(wR, p.r));
    const rx = e.nx * sg, rz = e.nz * sg;
    p.bx = e.a.x + (e.b.x - e.a.x) * p.t + rx * p.r;
    p.bz = e.a.z + (e.b.z - e.a.z) * p.t + rz * p.r;
    this._place(p, p.bx, p.bz);
    if (p.pauseT <= 0 || p.waitT > 0) p.yaw = lerpAngle(p.yaw, Math.atan2(e.ux * sg, e.uz * sg), 0.15);
  }

  // vehicle near people: they jump aside; returns the result of life.resolveDynamic, updated with a hit
  // soft: a patrol car, an ambulance: people get out of its way, it throws nobody (that was counted as his crime)
  react(res, x, z, r, vx, vz, y = 0, soft = false) {
    const spd = Math.hypot(vx, vz);
    if (spd < 0.3) return res;
    const ux = vx / spd, uz = vz / spd;
    for (const p of this.peds) {
      if (p.d > 60 || Math.abs(p.y - y) > 2 || p.rag) continue;
      const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
      if (d2 > 7 * 7) continue;
      const d = Math.sqrt(d2) || 0.01, ahead = dx * ux + dz * uz, side = dx * -uz + dz * ux;
      if (this.chaos && spd > 2.8 && !soft) {
        // the first touch throws him: nobody is pushed along by the bumper
        if (d < r + 0.55 || (ahead > 0 && ahead < r + 0.75 && Math.abs(side) < r * 0.75)) { if (this.chaos.knock(p, vx, vz, spd)) res.knocked = (res.knocked || 0) + 1; continue; }
        // some see it coming and jump clear once, in good time; the others stare at the headlight
        if (ahead < 0 || Math.abs(side) > r + 0.7) continue;
        if (!(p.seenT > this._now)) {
          p.seenT = this._now + 3;
          if (p.mode !== 'sit' && Math.random() < 0.4 && ahead / spd > 0.3) { const s = Math.sign(side) || 1, k = r + 1.1 - Math.abs(side); p.hop = { x: -uz * s * k, z: ux * s * k, t: 0.3 }; }
        }
        p.pauseT = Math.max(p.pauseT, 0.6);
        continue;
      }
      // walking pace: moved aside no further than the touch itself
      const pen = r + 0.35 - d;
      if (pen > 0) { p.dodgeX += (dx / d) * pen; p.dodgeZ += (dz / d) * pen; p.dodgeT = 1.6; p.pauseT = Math.max(p.pauseT, 0.9); }
    }
    return res;
  }
}
