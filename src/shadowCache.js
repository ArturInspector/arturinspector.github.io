import * as THREE from 'three';

// Shadows on phones. The sun's map used to be drawn anew every other frame with every house and tree in it, though only the cars
// and people move: such a frame cost twice its neighbour, and the ride jerked. Here everything that stands still (roots under
// holdStill) is drawn once per GRID metres of the way and kept; each frame takes a copy and draws only what moves over it.
export const GRID = 6;
const REST = 2.5;   // s; what fell over or came by streaming gets its shadow by then

export class ShadowCache {
  constructor(renderer, scene, sun, extra) {
    Object.assign(this, { renderer, scene, sun, extra, key: '', at: -1e9, movers: [], stats: { still: 0, frames: 0 } });
    this.stub = new THREE.Group();   // a scene of the movers alone, for the shadow pass only
    this.flags = []; scene.traverse((o) => { if (o.name === 'StateFlag') this.flags.push(o); });
    const map = renderer.shadowMap, draw = map.render, gl = renderer.getContext();
    map.render = (lights, sc, camera) => {
      // the city-wide map of sunlight.js is drawn rarely and by itself; then the casters are put back and the near map goes its usual way
      if (!this.off && sc === scene && lights.length === 2 && lights[0] === sun && lights[1] === extra?.light) {
        if (extra.light.shadow.needsUpdate || !extra.light.shadow.map) { map.needsUpdate = true; draw.call(map, [extra.light], sc, camera); extra.end(); map.needsUpdate = true; this.stats.far = (this.stats.far || 0) + 1; }
        lights = [sun];
      }
      if (this.off || sc !== scene || lights.length !== 1 || lights[0] !== sun) { draw.call(map, lights, sc, camera); return; }
      if (!map.enabled || !(map.autoUpdate || map.needsUpdate)) return;
      const c = sun.shadow.camera, now = performance.now() / 1000;
      const key = [sun.position.x, sun.position.y, sun.position.z, c.right, sun.shadow.mapSize.x].map((v) => v.toFixed(2)).join();
      const fresh = key !== this.key || now - this.at > REST;
      this.stats.frames++;
      if (fresh) {
        this.key = key; this.at = now; this.stats.still++;
        this.movers = scene.children.filter((o) => o.stillFor === undefined && !o.isLight && !o.isCamera);
        const seen = [...this.movers, ...this.flags].filter((o) => o.visible);
        for (const o of seen) o.visible = false;
        draw.call(map, lights, sc, camera);
        for (const o of seen) o.visible = true;
        this.copy(gl, sun.shadow.map, this.kept(sun.shadow.map));
      }
      this.stub.children = [...this.movers, ...this.flags.filter((f) => { for (let o = f.parent; o; o = o.parent) if (!o.visible) return false; return true; })];
      const clear = renderer.clear;
      renderer.clear = () => { if (!fresh) this.copy(gl, this.keep, sun.shadow.map); };   // the standing city instead of an empty map
      map.needsUpdate = sun.shadow.needsUpdate = true;   // the first pass has cleared both
      try { draw.call(map, lights, this.stub, camera); } finally { renderer.clear = clear; this.stub.children = []; }
    };
  }

  // a second map of the same size and format
  kept(like) {
    if (this.keep?.width === like.width) return this.keep;
    this.keep?.depthTexture.dispose(); this.keep?.dispose();
    const t = this.keep = new THREE.WebGLRenderTarget(like.width, like.height, { format: like.texture.format }), d = t.depthTexture = new THREE.DepthTexture(like.width, like.height, like.depthTexture.type);
    d.format = like.depthTexture.format; d.minFilter = d.magFilter = THREE.NearestFilter;
    this.renderer.initRenderTarget(t);
    return t;
  }

  copy(gl, from, to) {
    const { state, properties } = this.renderer, a = properties.get(from).__webglFramebuffer, b = properties.get(to).__webglFramebuffer;
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, a); state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b);
    gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, null); state.bindFramebuffer(gl.FRAMEBUFFER, b);
  }
}
