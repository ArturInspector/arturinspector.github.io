import * as THREE from 'three';
import { capGeometry } from './kalpak.js';
import { KALPAKS } from './spots.js';
import { t } from './i18n.js';

// Golden kalpaks hidden about the city, as every such city has something hidden. Found ones are remembered.
const KEY = 'bishkek_kalpaks_v1', PAY = 150, ALL = 10000, SHOW = 170;

export class Treasure {
  constructor(o) {
    Object.assign(this, o);                              // scene physics player delivery dialogue hud audio chaos guide
    this.got = new Set(); try { for (const i of JSON.parse(localStorage.getItem(KEY) || '[]')) if (i >= 0 && i < KALPAKS.length) this.got.add(i); } catch { /* ignore */ }
    const g = capGeometry().clone(), n = g.attributes.position.count, gold = new THREE.Color(0xffb52e), dark = new THREE.Color(0x8a4a08), c = g.attributes.color, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const l = c ? (c.getX(i) + c.getY(i) + c.getZ(i)) / 3 : 1, q = gold.clone().lerp(dark, Math.max(0, 1 - l * 1.6)); col.set([q.r, q.g, q.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.95, side: THREE.DoubleSide, emissive: 0xff8a10, emissiveIntensity: 0.35 }), 6); this.mesh.name = 'GoldKalpaks'; this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0; this.scene.add(this.mesh);
    // a column of light, bright in the middle and with no edges
    const h = new THREE.CylinderGeometry(0.40, 0.46, 3.2, 28, 1, true).translate(0, 1.6, 0), m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float vA; varying vec3 vN; varying vec3 vP; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vec3 n = normalize((modelViewMatrix * instanceMatrix * vec4(normal, 0.0)).xyz); vA = position.y / 3.2; vA = pow(max(0.0, 1.0 - vA), 1.4); vN = n; vP = p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying float vA; varying vec3 vN; varying vec3 vP; void main() { float f = abs(dot(normalize(vN), normalize(vP))); gl_FragColor = vec4(vec3(1.0, 0.62, 0.16) * 1.1, 0.34 * vA * f * f * f); }' });
    this.beam = new THREE.InstancedMesh(h, m, 6); this.beam.frustumCulled = false; this.beam.count = 0; this.scene.add(this.beam);
    this.o = new THREE.Object3D(); this.t = 0; this.tick = 0; this.near = [];
  }
  get left() { return KALPAKS.length - this.got.size; }

  update(dt) {
    this.t += dt; const me = this.player.getFocusPosition();
    if ((this.tick -= dt) <= 0) {
      this.tick = 0.4; this.near = []; if (!this.physics.indoors) KALPAKS.forEach(([x, z], i) => { if (this.got.has(i)) return; const d = Math.hypot(x - me.x, z - me.z); if (d < SHOW) this.near.push({ i, x, z, d, y: this.physics.surface(x, z, 0.3) }); });
      this.near.sort((a, b) => a.d - b.d).splice(6); this.mesh.visible = this.beam.visible = this.near.length > 0; if (!this.near.length) { this.mesh.count = this.beam.count = 0; return; }
    }
    if (!this.near.length) return; const o = this.o; let n = 0, took = null;
    for (const k of this.near) {
      const d = Math.hypot(k.x - me.x, k.z - me.z); if (d < 1.6 && Math.abs(me.y - k.y) < 2.2) { took = k; continue; } o.position.set(k.x, k.y + 0.95 + Math.sin(this.t * 2 + k.i) * 0.08, k.z); o.rotation.set(0.12, this.t * 1.7 + k.i, 0); o.scale.setScalar(2.1); o.updateMatrix(); this.mesh.setMatrixAt(n, o.matrix);
      o.position.y = k.y + 0.05; o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); this.beam.setMatrixAt(n++, o.matrix); if (d < 90) this.hud.blips.push({ x: k.x, z: k.z, c: '#ffc21a', big: 1 });
    }
    this.mesh.count = this.beam.count = n; this.mesh.instanceMatrix.needsUpdate = this.beam.instanceMatrix.needsUpdate = true; if (took) this._take(took);
  }
  _take(k) {
    this.got.add(k.i); this.near = this.near.filter((q) => q !== k); try { localStorage.setItem(KEY, JSON.stringify([...this.got])); } catch { /* ignore */ }
    const n = this.got.size, all = n === KALPAKS.length, pay = all ? ALL : PAY; this.delivery.spend(-pay); this.audio.play('coins', -2); this.chaos.sfx.gold?.(); this.hud.banner?.(t(all ? 'Все калпаки твои' : 'Золотой калпак'), `${n} ${t('из')} ${KALPAKS.length} · +${pay} ${t('сом')}`, '', 3); if (all || n === 1 || n % 5 === 0) this.dialogue.bark(all ? 'kalpak_all' : 'kalpak', true);
  }
}
