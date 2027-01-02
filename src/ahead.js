// Shaders and pictures made ready before they are needed, in pieces of a few milliseconds, so that the page stays alive meanwhile.
// early(): while the city is still being built the video card has nothing to do, so what already stands near the start gets its shaders then.
// need(): what the start waits for: the things in sight that are near. What is far away is not drawn until its shaders are there: behind the
// menu that goes on at full speed, during the ride only for what comes near, one shader at a time.
import * as THREE from 'three';
import { uploadPictures } from './pictures.js';

const NEAR = 220, AHEAD = 320;   // m
const SMALL = /^(Dogs|Pigeons|Rooks|Contrail|Airliner|Crane|Drains|Manholes|Litter|Sparks|SkidMarks|WheelFx|EternalFlame)/;   // seen a little later, missed by nobody
const drawn = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;
const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };      // as in WebGLShadowMap
const breath = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });

export class Ahead {
  constructor({ renderer, scene, camera, target, pictures }) { Object.assign(this, { renderer, scene, camera, target, pictures }); this.settled = new WeakSet(); this.built = new WeakSet(); this.busy = 0; this.playing = false; this.hidden = new Map();
    // OpenGL builds shaders one after another whatever is asked; the other video systems, iPhones among them, build several at once
    const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); this.room = /OpenGL/.test(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '') ? 2 : 8;
  }

  // metres from the camera to the nearest point of a thing
  far(o, from = this.camera.position) {
    if (!o.frustumCulled) return 0;      // it is wherever the camera is
    if (o.isInstancedMesh && !o.boundingSphere && o.count) o.computeBoundingSphere(); else if (!o.isInstancedMesh && o.geometry && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const s = o.isInstancedMesh ? o.boundingSphere : o.boundingSphere || o.geometry?.boundingSphere; if (!s || !(s.radius >= 0)) return 0;
    const p = this._p ||= new THREE.Vector3(); p.copy(s.center).applyMatrix4(o.matrixWorld); return Math.max(0, p.distanceTo(from) - s.radius * o.matrixWorld.getMaxScaleOnAxis());
  }

  // everything near that is in the picture when the camera stands as it stands now; wide: and a good deal to the sides
  seen(wide = false, out = new Set()) {
    const { scene } = this, camera = wide ? this.camera.clone() : this.camera;
    if (wide) { camera.fov = Math.max(70, Math.min(110, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(1.13) / camera.aspect)))); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    scene.traverseVisible((o) => { if (drawn(o) && o.count !== 0 && o.material && !SMALL.test(o.name) && (!o.frustumCulled || (o.isSprite ? f.intersectsSprite(o) : f.intersectsObject(o))) && this.far(o) < NEAR) out.add(o); });
    return out;
  }

  // what is drawn now and has no shader yet waits unseen
  hide() { const own = new Set(); this.scene.traverseVisible((o) => { if (this.built.has(o)) for (const m of [o.material].flat()) own.add(m); }); this.scene.traverseVisible((o) => { if (drawn(o) && o.material && !this.built.has(o) && !this.hidden.has(o) && ![o.material].flat().every((m) => own.has(m))) { this.hidden.set(o, o.layers.mask); o.layers.mask = 0; } }); }
  show(o) { if (this.hidden.has(o)) { o.layers.mask = this.hidden.get(o); this.hidden.delete(o); } }

  // The video card may take the work of the page strictly one after another, and any question to it then waits for all of it: 17 s with a frozen page.
  // So a few programs are sent, then a flag, and nothing is asked before the flag is through.
  flag() { const gl = this.renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return f; }

  async through(ms = 12, f = this.flag()) {
    const gl = this.renderer.getContext();
    for (let n = 0; f && n < 1500; n++) { await breath(ms); if (gl.isContextLost() || gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) break; }
    gl.deleteSync(f);
  }

  finished(p) {
    const gl = this.renderer.getContext(); this.settled.add(p);
    if (p.program && gl.getProgramParameter(p.program, gl.LINK_STATUS)) p.getUniforms();
  }

  // programs of a list of objects, `room` at a time, with those of their shadows
  async build(things, { room = this.room, step = () => {}, lights = () => [], built = this.built, wait = true, over = () => false } = {}) {
    const { renderer, camera, scene } = this, programs = renderer.info.programs, first = new Map(), more = []; let i = 0, n = 0;
    for (const o of things) { const k = [o.material].flat().map((m) => m.uuid).join(); if (first.has(k)) more.push(o); else first.set(k, o); }
    const list = [...first.values(), ...more], kinds = first.size || 1;      // one of each material first: they bring the new shaders, so the time left can be told from them
    while (i < list.length && !over()) {
      const was = programs.length, rt = renderer.getRenderTarget(), lamps = lights(); let t = 0;      // asked for each portion: the real lamps may have come since
      const part = { traverseVisible(f) { lamps.forEach(f); }, traverse(f) { t = performance.now(); while (i < list.length && performance.now() - t < 5 * room && programs.length - was < room) { const o = list[i++]; if (!built.has(o)) { built.add(o); f(o); if (o.castShadow && o.isMesh) cast.push(o); } } } }, cast = [];
      renderer.setRenderTarget(this.target());      // the program depends on the render target, so the one in use
      renderer.compile(part, camera, scene); if (cast.length) this.shadows(cast, lamps); renderer.setRenderTarget(rt);
      const fresh = programs.slice(was); n += fresh.length;
      if (fresh.length && !wait) await this.sent(fresh, over);
      if (fresh.length && wait) await this.settle(fresh); else await breath();
      step(Math.min(1, i / kinds));
    }
    return n;
  }

  // The shadow map is drawn with materials of its own, made inside the renderer; the same shader is asked for here with a like one
  shadows(cast, lights) {
    const { renderer, scene, camera } = this, own = this.depth ||= new Map(), list = [];
    for (const o of cast) for (const m of [o.material].flat()) {
      const side = m.shadowSide ?? SHADOW_SIDE[m.side]; let d = o.customDepthMaterial;
      if (d) d.side = side; else {
        const k = [side, m.map ? m.map.channel : '', m.alphaMap ? m.alphaMap.channel : '', m.alphaTest > 0].join(); d = own.get(k);
        if (!d) own.set(k, d = new THREE.MeshDepthMaterial({ side, map: m.map || null, alphaMap: m.alphaMap || null, alphaTest: m.alphaTest }));
      }
      list.push(Object.create(o, { material: { value: d } }));
    }
    const bare = this.bare ||= { isScene: true, fog: null, environment: null, traverseVisible: (f) => scene.traverseVisible(f) };
    renderer.compile({ traverseVisible: (f) => lights.forEach(f), traverse: (f) => list.forEach(f) }, camera, bare);
  }

  // The work on the finished picture: glow, colours, sharpness. passes: [material, does it go to the screen]
  async after(passes) {
    const { renderer, camera } = this, q = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal'), programs = renderer.info.programs, dark = { isScene: true, fog: null, environment: null, traverseVisible() {} };      // these are drawn without lamps and fog
    for (const [m, screen] of passes) {
      const o = new THREE.Mesh(q, m), was = programs.length, rt = renderer.getRenderTarget();
      renderer.setRenderTarget(screen ? null : this.target()); renderer.compile({ traverseVisible() {}, traverse: (f) => f(o) }, camera, dark); renderer.setRenderTarget(rt);
      await this.sent(programs.slice(was), () => this.enough);
    }
    q.dispose();
  }

  // Sent and left alone, but never more than a few at a time: any question to the video card, by whoever builds the city, waits for all of them
  async sent(fresh, over) {
    const gl = this.renderer.getContext(), open = this.open ||= [], max = this.room * 3; let n = 0;
    if (fresh.length) { (this.pile ||= []).push(fresh); open.push([this.flag(), fresh.length]); }
    do { await breath(n++ ? 15 : 0); while (open.length && gl.getSyncParameter(open[0][0], gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(open.shift()[0]); } while (open.reduce((k, a) => k + a[1], 0) >= max && !over());
  }

  async settle(fresh) { await this.through(); for (const p of fresh) { for (let k = 0; k < 500 && !p.isReady(); k++) await breath(8); this.finished(p); await breath(); } }

  // lights(): stand-ins for the lamps that are not there yet: their number is part of every shader. A material may still be changed by those
  // who build the city, so nothing is taken for granted afterwards: need() asks again for everything, and gets at once what is ready.
  async early(from, lights, passes) {
    const mine = new WeakSet(), kinds = new Set(), was = this.was = new Map(); let n = 0;
    const kind = (o) => [[o.material].flat().map((m) => m.uuid).join(), o.isInstancedMesh, Boolean(o.instanceColor), o.isSkinnedMesh, Boolean(o.geometry?.attributes.tangent), o.geometry?.attributes.color?.itemSize].join();
    while (!this.enough) {
      const list = [];
      this.scene.traverseVisible((o) => {
        if (!drawn(o) || !o.material || o.count === 0 || mine.has(o) || SMALL.test(o.name)) return; const k = kind(o); if (kinds.has(k)) { mine.add(o); return; }
        o.updateWorldMatrix(true, false); if (this.far(o, from) < NEAR) { kinds.add(k); list.push(o); } else mine.add(o);
      });
      for (const o of list) for (const m of [o.material].flat()) if (!was.has(m)) was.set(m, [m.onBeforeCompile, m.customProgramCacheKey]);
      for (let i = 0; i < list.length && !this.enough; i += 6) {      // a few at a time: the lamps and the finishing passes may appear in between
        const last = passes(); if (last.length) { passes = () => []; await this.after(last); }
        n += await this.build(list.slice(i, i + 6), { lights, built: mine, wait: false, over: () => this.enough });
      }
      if (!list.length) await breath(60);
    }
    this.note(`early: ${kinds.size} kinds, ${n} programs`);
  }

  async endEarly(tell = () => {}) {
    this.enough = true; await this.first; let n = 0; const pile = this.pile || []; this.pile = null;
    for (const [i, fresh] of pile.entries()) { await this.settle(fresh); tell((i + 1) / pile.length); }
    for (const [m, [f, k]] of this.was || []) if (m.onBeforeCompile !== f || m.customProgramCacheKey !== k) { m.dispose(); n++; }      // it was changed afterwards: its shader is made anew
    if (n) this.note(`changed since: ${n}`); this.was = null;
  }

  textures(list) {
    const out = new Set(), add = (t) => { if (t?.isTexture && !t.isRenderTargetTexture && t.version > 0 && t.image) out.add(t); };
    for (const o of list) for (const m of [o.material, o.customDepthMaterial].flat()) { if (!m) continue; for (const v of Object.values(m)) add(v);
      for (const u of Object.values(this.renderer.properties.get(m).uniforms || m.uniforms || {})) for (const v of [u?.value].flat()) add(v); }      // the renderer knows the uniforms of the built shader, also those added in onBeforeCompile
    return out;
  }

  async need(objects, { shaders = () => {}, pictures = () => {} } = {}) {
    this.busy++;
    try {
      const list = [...objects], n = await this.build(list, { step: shaders });
      let sent = 0; const all = this.textures(list); for (const t of all) { await uploadPictures(this.renderer, [t]); if (++sent % 4 === 0) { await this.through(4); pictures(sent / all.size); } }
      this.note(`need: ${list.length} things, ${n} programs, ${all.size} pictures`);
    } finally { this.busy--; }
  }

  // Shadows and everything else that only a real picture asks for: the picture is drawn in slices, each with a part of the things in it
  async slices(draw, count, step) {
    const by = new Map(), every = []; this.scene.traverseVisible((o) => { if (!drawn(o) || !o.material || !o.layers.mask) return; every.push([o, o.layers.mask]); const k = [o.material].flat().map((m) => m.uuid).join() + o.castShadow + Boolean(o.isInstancedMesh); const g = by.get(k); if (g) g.push(o); else by.set(k, [o]); });
    const groups = [...by.values()];
    try {
      for (let s = 0; s < count; s++) {
        for (const [o] of every) o.layers.mask = 0; groups.forEach((g, i) => { if (i % count === s) for (const o of g) o.layers.mask = 1; });
        draw(); await this.through(); step((s + 1) / count);
      }
    } finally { for (const [o, m] of every) o.layers.mask = m; }
    this.note(`slices: ${groups.length} kinds`);
  }

  note(what) { const n = this.renderer.info.programs.length; (this.log ||= []).push(`${(performance.now() / 1000).toFixed(1)} ${what}, programs ${n}`); }

  // What is left of the city. During the ride: what comes near first, and of that the things that bring a shader nobody has built yet; the
  // thousandth fence of a known kind costs nothing when it comes into view. When all that is near is ready, the far quarters get their
  // shaders too, slowly (their pictures only on the way there, video memory is dear): before, they stood still at the border of each quarter.
  async rest() {
    let left = [], owed = []; const kinds = new Set(), kind = (o) => this.kindOf(o);
    this.scene.traverse((o) => { if (drawn(o) && o.material) { if (this.built.has(o)) kinds.add(kind(o)); else left.push(o); } });
    const pictures = async (list) => { if (this.pictures) for (const x of this.textures(list)) { await uploadPictures(this.renderer, [x]); if (this.playing) await breath(60); } };
    while (left.length || owed.length) {
      while (this.busy) await breath(100);
      if (this.playing) await breath(150);
      const t = performance.now(), play = this.playing, all = left.map((o) => [this.far(o), o, kinds.has(kind(o)) ? 1 : 0]);
      if (play && owed.length) { const due = owed.filter((o) => this.far(o) < AHEAD).slice(0, 4); if (due.length) { owed = owed.filter((o) => !due.includes(o)); await pictures(due); continue; } }
      let near = all.filter((a) => !play || a[0] < AHEAD || (!this.hidden.has(a[1]) && a[0] < NEAR)); const far = !near.length;
      if (far) near = all;
      if (!near.length) { await breath(1500); continue; }      // only pictures of far places are left
      near = near.sort((a, b) => (play ? a[2] - b[2] : 0) || a[0] - b[0]).slice(0, play ? (near.some((a) => !a[2]) ? 4 : 24) : 60).map((a) => a[1]);
      await this.build(near, { room: play ? Math.min(2, this.room >> 2) || 1 : this.room });
      if (far && play) { if (this.pictures) owed.push(...near); } else await pictures(near);
      for (const o of near) { this.show(o); kinds.add(kind(o)); }
      const gone = new Set(near); left = left.filter((o) => !gone.has(o) && o.parent); owed = owed.filter((o) => o.parent);
      if (play) await breath(Math.min(2500, (performance.now() - t) * 1.5) + (far ? 200 : 0));      // a slow video card gets longer pauses between
      if (!left.length && !this.told) { this.told = true; this.note('rest: shaders'); }
    }
    this.note('rest'); for (const o of [...this.hidden.keys()]) this.show(o);
  }

  kindOf(o) { return [[o.material].flat().map((m) => m.uuid).join(), o.isInstancedMesh, Boolean(o.instanceColor), o.isSkinnedMesh, o.receiveShadow, o.castShadow, Boolean(o.geometry?.attributes.tangent), o.geometry?.attributes.color?.itemSize].join(); }
}
