import * as THREE from 'three';

// The city stands still, yet three.js multiplies the matrices of its thousands of objects again every frame. A still root is
// walked only after something was added inside it (streamed shops) and once a second, for whatever moved a thing by hand.
const add = THREE.Object3D.prototype.add;
THREE.Object3D.prototype.add = function (...a) { for (let o = this; o; o = o.parent) if (o.stillFor !== undefined) o.stillFor = 60; return add.apply(this, a); };

export function holdStill(root) {
  if (!root || root.stillFor !== undefined) return;
  root.stillFor = 60;
  const walk = THREE.Object3D.prototype.updateMatrixWorld;
  root.updateMatrixWorld = function (force) { if (!force && ++this.stillFor < 60) return; this.stillFor = Math.floor(Math.random() * 8); walk.call(this, force); };
}
