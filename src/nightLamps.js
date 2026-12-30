// Street lamps beyond the ten real lights that follow the player: a glow on every lamp head and a pool of light under it,
// two draw calls for the whole city. The wet road mirrors the glows (src/wet.js).
import * as THREE from 'three';
import { lifted } from './terrain.js';
import { LAMPS } from './cityLight.js';

// colour is added, the alpha of the picture (how wet the road is) is left alone
const BLEND = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

export class NightLamps {
  constructor(scene) {
    this.scene = scene;
    this.count = 0;
  }

  // some lamps burn only in one season (the tea places are put away for the winter)
  refresh() { this.count = 0; }

  update(spots, night) {
    if (night > 0.5 && spots.length !== this.count) this._build(spots);
    if (this.glow) { this.glow.visible = night > 0.5; this.pool.visible = night > 0.5 && !LAMPS; }
  }

  _build(spots) {
    for (const o of [this.glow, this.pool]) if (o) { this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    this.count = spots.length; spots = spots.filter((s) => !s.dark);   // dark = only what it lights is seen
    const pos = new Float32Array(spots.length * 3), col = new Float32Array(spots.length * 3), c = new THREE.Color();
    spots.forEach((s, i) => { pos.set([s.x, s.y, s.z], i * 3); c.setHex(s.color).multiplyScalar(s.off ? 0 : s.small || 1); col.set([c.r, c.g, c.b], i * 3); });

    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    gg.setAttribute('tint', new THREE.BufferAttribute(col, 3));
    this.glow = new THREE.Points(gg, lifted(new THREE.ShaderMaterial({
      ...BLEND,
      vertexShader: `attribute vec3 tint; varying vec3 vC; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float d = max(1.0, -mv.z);
          vC = tint; vA = smoothstep(900.0, 300.0, d) * smoothstep(2.0, 9.0, d);
          gl_PointSize = d > 900.0 ? 0.0 : clamp(1100.0 / d, 5.0, 64.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float k = 1.0 - r;
          gl_FragColor = vec4(vC * (0.35 * k * k + 5.0 * smoothstep(0.32, 0.08, r)), vA);
        }`,
    })));

    const quad = new THREE.PlaneGeometry(22, 22, 4, 4).rotateX(-Math.PI / 2), pg = new THREE.InstancedBufferGeometry();
    pg.index = quad.index; pg.setAttribute('position', quad.attributes.position); pg.setAttribute('uv', quad.attributes.uv);
    pg.setAttribute('at', new THREE.InstancedBufferAttribute(pos, 3));
    pg.setAttribute('tint', new THREE.InstancedBufferAttribute(col, 3));
    pg.instanceCount = spots.length;
    this.pool = new THREE.Mesh(pg, lifted(new THREE.ShaderMaterial({
      ...BLEND, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12,
      vertexShader: `attribute vec3 at; attribute vec3 tint; varying vec3 vC; varying vec2 vUv; varying float vA;
        void main() {
          vUv = uv; vC = tint;
          vec4 mv = modelViewMatrix * vec4(position + vec3(at.x, 0.17, at.z), 1.0);
          float d = length(mv.xyz);
          vA = smoothstep(45.0, 80.0, d) * smoothstep(420.0, 260.0, d);   // nearer ones have a real light
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vC; varying vec2 vUv; varying float vA;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          if (r > 1.0 || vA < 0.01) discard;
          gl_FragColor = vec4(vC * 0.22 * pow(max(1.0 - r * r, 0.0), 2.2), vA);
        }`,
    })));
    for (const o of [this.glow, this.pool]) { o.frustumCulled = false; o.renderOrder = 3; this.scene.add(o); }
    this.glow.name = 'LampGlow'; this.pool.name = 'LampPools';
  }
}
