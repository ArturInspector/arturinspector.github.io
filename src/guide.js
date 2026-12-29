import * as THREE from 'three';
import { NavSystem } from './nav.js';
import { DeliveryState } from './delivery.js';
import { clamp } from './config.js';

// Minimalist AR ground lane hints (next 55 m only — no loud yellow arrow spam!) + TriGIS lines.
const MAX_CHEVRONS = 16;
const AHEAD = 56.0;

export class RouteGuide {
  constructor(scene, physics, nav, delivery, player, dialogue, nearestStreetFn) {
    this.physics = physics;
    this.nav = nav;
    this.delivery = delivery;
    this.player = player;
    this.dialogue = dialogue;
    this.nearestStreet = nearestStreetFn;

    this.route = [];
    this.turn = { dist: 0, dir: 0, street: '' };
    this.remaining = 0;
    this._targetKey = '';
    this._mode = null;
    this.plan = [];
    this._seg = 0;
    this._t = 0;
    this._navCd = 0;
    this._saidArrive = false;
    this._saidTurn = null;
    this._reroutes = 0;
    this._navListeners = [];
    this.goal = null;

    // Subtle slim minimalist lane chevron "^" pointing along +Z
    const pos = [
      0, 0, 0.42, 0.48, 0, -0.18, 0.48, 0, -0.34,
      0, 0, 0.42, 0.48, 0, -0.34, 0, 0, 0.22,
      0, 0, 0.42, -0.48, 0, -0.34, -0.48, 0, -0.18,
      0, 0, 0.42, 0, 0, 0.22, -0.48, 0, -0.34,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffd126,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.im = new THREE.InstancedMesh(geo, this.mat, MAX_CHEVRONS);
    this.im.count = 0;
    this.im.frustumCulled = false;
    scene.add(this.im);
  }

  onNavLine(fn) { this._navListeners.push(fn); }

  _say(pool, extra = {}, force = false) {
    if (!this.dialogue || (this._navCd > 0 && !force)) return;
    const l = this.dialogue.pick(pool, extra);
    if (!l) return;
    this._navCd = 9.0;
    this._navListeners.forEach((fn) => fn(l.text));
  }

  // Nearest place on the planned line ahead: moves this._seg along, returns the distance to the line
  _track(px, pz) {
    const p = this.plan;
    if (!p || p.length < 2) return Infinity;
    let best = Infinity, seg = this._seg, acc = 0;
    for (let i = this._seg; i < p.length - 1 && acc < 45; i++) {
      const a = p[i], b = p[i + 1], abx = b[0] - a[0], abz = b[1] - a[1], l2 = abx * abx + abz * abz;
      const t = l2 > 1e-4 ? clamp(((px - a[0]) * abx + (pz - a[1]) * abz) / l2, 0, 1) : 0;
      const d = Math.hypot(px - a[0] - abx * t, pz - a[1] - abz * t);
      if (d < best - 0.05) { best = d; seg = i; }
      acc += Math.sqrt(l2);
    }
    this._seg = seg;
    return best;
  }

  // close by and nothing in between: straight there, the graph of paths may go round the whole block
  _clear(me, tp) {
    const dx = tp[0] - me.x, dz = tp[2] - me.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.6);
    if (d > 40) return false;
    for (let i = 1; i < n; i++) { const x = me.x + dx * i / n, z = me.z + dz * i / n, c = this.physics.resolveCircle(x, z, 0.5); if (Math.hypot(c.x - x, c.z - z) > 0.05) return false; }
    return true;
  }

  _pointAt(dist) {
    let acc = 0;
    for (let i = 1; i < this.route.length; i++) {
      const a = this.route[i - 1], b = this.route[i];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + l >= dist) {
        const t = l > 0.01 ? (dist - acc) / l : 0;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
      acc += l;
    }
    return this.route[this.route.length - 1] || [0, 0];
  }

  update(dt, timeSec) {
    const goal = this.delivery.disabled ? this.goal : null;   // прогулка (src/free.js)
    const tp = this.delivery.disabled ? goal?.pos : this.delivery.targetPos();
    if (!tp) {
      this.route = [];
      this.plan = [];
      this.turn = { dist: 0, dir: 0, street: '' };
      this.remaining = 0;
      this.im.count = 0;
      this._targetKey = '';
      return;
    }
    const me = this.player.getFocusPosition();
    const key = `${tp[0].toFixed(1)},${tp[2].toFixed(1)}`;
    const mode = this.player.driving ? true : (this.player.biking ? 'bike' : false);
    this._t -= dt;
    this._navCd = Math.max(0, this._navCd - dt);
    const line = goal?.path;                                     // a race: the way is given, nothing to find or to say
    const off = !line && this._track(me.x, me.z) > (this.player.driving ? 12 : 7) && this._t <= 0;

    if (line) { this.plan = line; this._seg = goal.seg; this._targetKey = ''; } else if (key !== this._targetKey) {
      this._saidArrive = false;
      this._saidTurn = null;
      if (goal) this._say('nav_go', { place: goal.label }, true);
      else this._say('nav_start');
    } else if (off && mode && mode === this._mode && this._navCd <= 0 && this.route.length > 1 && !this._offSaid) {
      this._offSaid = true;
      this._reroutes++;
      if (this._reroutes % 2 === 1) this._say('nav_reroute');
    }

    if (!line && (key !== this._targetKey || off || mode !== this._mode)) {
      this._targetKey = key;
      this._mode = mode;
      this._t = 1.5;
      this.nav.y = me.y;
      this.plan = mode !== true && this._clear(me, tp) ? [[me.x, me.z], [tp[0], tp[2]]] : this.nav.route(me.x, me.z, tp[0], tp[2], mode);
      this._seg = 0;
      this._offSaid = false;
    }

    // What is left of the plan: from the player to the end of the current piece and on
    this.route = [[me.x, me.z], ...this.plan.slice(this._seg + 1)];

    this.remaining = NavSystem.length(this.route);
    const nt = NavSystem.nextTurn(this.route);
    nt.street = nt.dir !== 0 ? this.nearestStreet(...this._pointAt(nt.dist + 15)) : '';
    this.turn = nt;

    // TriGIS callouts
    const dGoal = Math.hypot(me.x - tp[0], me.z - tp[2]);
    if (line) { /* silent */ } else if (dGoal < 28 && !this._saidArrive) {
      this._saidArrive = true;
      if (goal) {
        this._say('nav_here', { place: goal.label }, true);
        this.goal = null;
        this.onArrive?.(goal);
        return;
      }
      this._say('nav_arrive', {}, true);
    } else if (nt.dir !== 0) {
      const lo = this.player.driving ? 35 : 15;
      const hi = this.player.driving ? 160 : 60;
      if (nt.dist >= lo && nt.dist <= hi) {
        const at = this._pointAt(nt.dist);
        if (!this._saidTurn || Math.hypot(at[0] - this._saidTurn[0], at[1] - this._saidTurn[1]) > 20) {
          this._saidTurn = at;
          this._say('nav_turn', {
            dist: Math.round(nt.dist / 10) * 10,
            side: nt.dir > 0 ? 'направо' : 'налево',
            street: nt.street || 'Улица без названия, как и всё хорошее',
          }, true);
        }
      }
    }

    // Place subtle ground lane hints
    const step = this.player.driving ? 7.5 : (this.player.biking ? 6.0 : 4.8);
    const isPickup = Boolean(goal) || this.delivery.state === DeliveryState.TO_PICKUP;
    this.mat.color.setHex(isPickup ? 0xf5c838 : 0x4ae870);
    this.mat.opacity = 0.36 + 0.14 * Math.sin(timeSec * 2.8);

    const sc = this.player.driving ? 1.25 : (this.player.biking ? 0.95 : 0.68);
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(sc, sc, sc);
    const pos = new THREE.Vector3();
    let n = 0, acc = 0, nextAt = this.player.driving ? 8.0 : (this.player.biking ? 5.5 : 3.5);
    for (let i = 1; i < this.route.length && n < MAX_CHEVRONS; i++) {
      const a = this.route[i - 1], b = this.route[i];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.01) continue;
      const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
      q.setFromAxisAngle(up, yaw);
      while (nextAt <= acc + l && n < MAX_CHEVRONS) {
        const t = (nextAt - acc) / l;
        const px = a[0] + (b[0] - a[0]) * t;
        const pz = a[1] + (b[1] - a[1]) * t;
        if (Math.hypot(px - tp[0], pz - tp[2]) < 6.0 || nextAt > AHEAD) break;
        const y = this.physics.groundHeight(px, pz, Math.abs(Math.cos(yaw)) > 0.7 ? -9 : 0) + 0.07;   // along the street: under the bridges
        this.im.setMatrixAt(n++, new THREE.Matrix4().compose(pos.set(px, y, pz), q, s));
        nextAt += step;
      }
      acc += l;
      if (nextAt > AHEAD) break;
    }
    this.im.count = n;
    this.im.instanceMatrix.needsUpdate = true;
  }
}
