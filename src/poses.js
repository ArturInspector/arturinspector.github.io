import * as THREE from 'three';

// Poses the models of the crowd came without: hands on a handlebar, feet on pedals, sitting on the grass, talking with the hands.
// They are worked out once from the idle clip by bending arms and legs to where they have to be (metres from the ground under
// the person, +z ahead, +x to his left) and kept as ordinary clips, so the near skeleton and the baked far people use the same ones.
//   from: first frame in the baked textures (after 16 of walking, 8 of standing, 1 of sitting), n: frames
export const POSES = { run: { from: 25, n: 8 }, pedal: { from: 33, n: 8 }, talk: { from: 41, n: 8 }, moped: { from: 49, n: 1 }, kick: { from: 50, n: 1 }, floor: { from: 51, n: 1 }, phone: { from: 52, n: 1 }, pull: { from: 53, n: 8 }, sweep: { from: 61, n: 8 } };
export const POSE_FRAMES = 44;
// a broom in the hands: its top and its tip for the phase k of `sweep`, metres before the person (held.js draws it there)
export const broomAt = (k) => { const u = Math.sin(k * Math.PI * 2), v = Math.max(0, Math.cos(k * Math.PI * 2)); return [[-0.16 - 0.05 * u, 1.34, 0.20], [0.10 + 0.50 * u, 0.05 + 0.07 * v * v, 0.86 - 0.10 * Math.abs(u)]]; };
export const PHONE = [-0.075, 1.235, 0.335];

const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), e = V(), p = V(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

// turns the bone so that what looked along `from` looks along `to` (both in the world)
function turn(bone, from, to) { spin(bone, q0.setFromUnitVectors(from.normalize(), to.normalize())); }
export function spin(bone, q) {
  bone.parent.getWorldQuaternion(q1).invert(); bone.getWorldQuaternion(q2);
  bone.quaternion.copy(q1.multiply(q).multiply(q2)); bone.updateMatrixWorld(true);
}
// upper bone A, lower B, end C goes to `t`; the joint between them points along `pole`
export function reach(A, B, C, t, pole) {
  A.getWorldPosition(a); B.getWorldPosition(b); C.getWorldPosition(c);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c), D = THREE.MathUtils.clamp(a.distanceTo(t), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.998);
  d.subVectors(t, a).normalize(); const k = (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), h = Math.sqrt(Math.max(0, 1 - k * k));
  p.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); e.copy(a).addScaledVector(d, l1 * k).addScaledVector(p, l1 * h);
  const goal = V().copy(a).addScaledVector(d, D);
  turn(A, b.sub(a), V().subVectors(e, a)); B.getWorldPosition(b); C.getWorldPosition(c); turn(B, c.sub(b), goal.sub(b));
}

export function makePoses(root, clips) {
  const by = {}; root.traverse((o) => { if (o.isBone || /^Bip01/.test(o.name)) by[o.name.replace(/^Bip01_?/, '')] = o; });
  const S = { L: 1, R: -1 }, need = ['Pelvis', 'Spine', 'Neck', 'L_Thigh', 'L_Calf', 'L_Foot', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_Thigh', 'R_Calf', 'R_Foot', 'R_UpperArm', 'R_Forearm', 'R_Hand'];
  if (!clips.idle || need.some((n) => !by[n])) return {};
  const all = []; root.traverse((o) => { if (o !== root && !o.isMesh) all.push(o); });
  const keep = () => all.map((o) => [o.position.clone(), o.quaternion.clone()]), back = (s) => { all.forEach((o, i) => { o.position.copy(s[i][0]); o.quaternion.copy(s[i][1]); }); root.updateMatrixWorld(true); };
  const was = keep(), mix = new THREE.AnimationMixer(root); mix.clipAction(clips.idle).play(); mix.setTime(clips.idle.duration * 0.3); root.updateMatrixWorld(true);
  const base = keep(), hip = by.Pelvis.getWorldPosition(V()), ankle = by.L_Foot.getWorldPosition(V()).y, sole = { L: by.L_Foot.getWorldQuaternion(new THREE.Quaternion()), R: by.R_Foot.getWorldQuaternion(new THREE.Quaternion()) };
  const pole = V(), t = V();
  const leg = (s, x, y, z, out = 0.25, toe = 0) => { reach(by[`${s}_Thigh`], by[`${s}_Calf`], by[`${s}_Foot`], t.set(S[s] * x, y + ankle, z), pole.set(S[s] * out, 0.35, 1).normalize()); const f = by[`${s}_Foot`]; f.parent.getWorldQuaternion(q1).invert(); f.quaternion.copy(q1.multiply(q0.setFromAxisAngle(X, toe)).multiply(sole[s])); f.updateMatrixWorld(true); };
  const arm = (s, x, y, z, out = 0.8, down = -0.7, behind = -0.35) => reach(by[`${s}_UpperArm`], by[`${s}_Forearm`], by[`${s}_Hand`], t.set(S[s] * x, y, z), pole.set(S[s] * out, down, behind).normalize());
  const seat = (y, z) => { by.Pelvis.position.copy(by.Pelvis.parent.worldToLocal(t.set(hip.x, y, z))); by.Pelvis.updateMatrixWorld(true); };
  const lean = (k, head = 0.8) => { spin(by.Spine, q0.setFromAxisAngle(X, k)); spin(by.Neck, q0.setFromAxisAngle(X, -k * head)); };
  const clip = (name, n, make) => {
    const pos = all.map(() => []), rot = all.map(() => []), at = [];
    for (let i = 0; i <= n; i++) { back(base); make((i % n) / n); at.push(i / n); all.forEach((o, k) => { pos[k].push(...o.position.toArray()); rot[k].push(...o.quaternion.toArray()); }); }
    const T = []; all.forEach((o, k) => { if (o === by.Pelvis) T.push(new THREE.VectorKeyframeTrack(`${o.name}.position`, at, pos[k])); if (o.isBone) T.push(new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, at, rot[k])); });
    return new THREE.AnimationClip(name, 1, T);
  };
  const out = {
    pedal: clip('pedal', POSES.pedal.n, (k) => {   // busy.js draws the bicycle: saddle, crank and grips are where its frame has them
      seat(0.985, -0.25); lean(0.46);
      for (const s of ['L', 'R']) { const w = (k + (s === 'L' ? 0 : 0.5)) * Math.PI * 2; leg(s, 0.09, 0.32 + Math.cos(w) * 0.165, -0.15 + Math.sin(w) * 0.165, 0.1, 0.12 + 0.2 * Math.sin(w)); arm(s, 0.225, 1.02, 0.20); }
    }),
    moped: clip('moped', 1, () => { seat(0.80, -0.20); lean(0.10); leg('L', 0.12, 0.30, 0.20, 0.3); leg('R', 0.12, 0.30, 0.20, 0.3); arm('L', 0.36, 1.14, 0.215); arm('R', 0.36, 1.14, 0.215); }),
    kick: clip('kick', 1, () => { seat(hip.y + 0.13, -0.10); lean(0.07); leg('L', 0.035, 0.175, 0.04, 0.12); leg('R', 0.045, 0.175, -0.25, 0.12); arm('L', 0.21, 1.17, 0.26, 0.55, -0.8); arm('R', 0.21, 1.17, 0.26, 0.55, -0.8); }),
    floor: clip('floor', 1, () => { seat(0.12, 0); lean(0.16); leg('L', 0.13, 0.0, 0.46, 0.2, 0.05); leg('R', 0.20, 0.0, 0.34, 0.5, 0.05); arm('L', 0.17, 0.50, 0.30, 0.7, -0.4); arm('R', 0.24, 0.42, 0.26, 0.7, -0.4); }),
    phone: clip('phone', 1, () => { seat(hip.y - 0.01, hip.z); spin(by.Neck, q0.setFromAxisAngle(X, 0.42)); leg('L', 0.12, 0, 0.06, 0.2); leg('R', 0.10, 0, -0.04, 0.2); arm('R', -PHONE[0] + 0.012, PHONE[1] - 0.075, PHONE[2] - 0.03, 0.45, -0.9); arm('L', 0.20, 0.86, 0.10, 0.6, -0.4, -0.6); }),
    pull: clip('pull', POSES.pull.n, (k) => {   // up fast, down slowly, legs crossed behind
      const w = k < 0.4 ? 0.5 - 0.5 * Math.cos(k / 0.4 * Math.PI) : 0.5 + 0.5 * Math.cos((k - 0.4) / 0.6 * Math.PI), y = hip.y + 0.36 + 0.36 * w, sway = 0.03 * Math.sin(k * Math.PI * 2);
      seat(y, -0.06 + sway); lean(-0.05 - 0.08 * w, 1.2); leg('L', 0.06, y - 0.80, -0.36 + sway, 0.1, -0.7); leg('R', 0.03, y - 0.77, -0.44 + sway, 0.1, -0.7); arm('L', 0.29, 2.30, 0.02, 0.9, -0.5, -0.25); arm('R', 0.29, 2.30, 0.02, 0.9, -0.5, -0.25);
    }),
    sweep: clip('sweep', POSES.sweep.n, (k) => {
      const [T, P] = broomAt(k), u = Math.sin(k * Math.PI * 2), at = (f) => T.map((v, i) => v + (P[i] - v) * f), a = at(0.07), b = at(0.42); seat(hip.y - 0.03, hip.z - 0.03); lean(0.24, 0.3); spin(by.Spine, q0.setFromAxisAngle(Y, u * 0.16)); leg('L', 0.15, 0, 0.12, 0.3); leg('R', 0.13, 0, -0.12, 0.3);
      arm('R', -a[0], a[1], a[2] - 0.04, 0.8, -0.5); arm('L', b[0], b[1] + 0.03, b[2] - 0.05, 0.7, -0.7);
    }),
    talk: clip('talk', POSES.talk.n, (k) => {   // one hand explains, the other joins in at the end of the phrase; weight goes from foot to foot
      const w = k * Math.PI * 2, u = Math.sin(w), v = Math.max(0, Math.sin(w - 1.4));
      seat(hip.y - 0.015, hip.z); spin(by.Spine, q0.setFromAxisAngle(Y, u * 0.07)); for (const s of ['L', 'R']) leg(s, 0.11, 0, s === 'L' ? 0.05 : -0.03, 0.15);
      arm('R', 0.20 + 0.10 * u, 1.10 + 0.10 * Math.sin(2 * w), 0.36 + 0.05 * v, 0.6, -0.8); arm('L', 0.24, 0.92 + 0.22 * v, 0.20 + 0.14 * v, 0.6, -0.8);
    }),
  };
  mix.stopAllAction(); mix.uncacheRoot(root); back(was);
  return out;
}
