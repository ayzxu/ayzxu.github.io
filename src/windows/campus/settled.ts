/* settled — where everything is, worked out only for what's moved.

   Every frame three.js works out where each thing in the scene is, from
   where it's put and what it's in: some fourteen hundred of them, on the campus, all but a
   couple of dozen of which are just where they were. A thing that hasn't been
   moved, in something that hasn't either, needs nothing done; and what's in something that isn't to be
   seen can wait till it is.

   `settle` has a scene do it that way, and says how to have it as it was. */

import * as THREE from 'three';

/** where it was put when it was last worked out (a place, a turn, a size), and in what; and whether what it's in has moved since, while it wasn't to be seen */
type Put = THREE.Object3D & { __put?: Float64Array; __in?: THREE.Object3D | null; __stale?: boolean };

/** Whether it's been put somewhere else since last time (and noted) */
function moved(o: Put): boolean {
  const { position: p, quaternion: q, scale: s } = o;
  let w = o.__put;
  if (!w) o.__put = w = new Float64Array(10).fill(NaN);
  if (w[0] === p.x && w[1] === p.y && w[2] === p.z && w[3] === q.x && w[4] === q.y && w[5] === q.z && w[6] === q.w && w[7] === s.x && w[8] === s.y && w[9] === s.z) return false;
  w[0] = p.x;
  w[1] = p.y;
  w[2] = p.z;
  w[3] = q.x;
  w[4] = q.y;
  w[5] = q.z;
  w[6] = q.w;
  w[7] = s.x;
  w[8] = s.y;
  w[9] = s.z;
  return true;
}

const usual = THREE.Object3D.prototype.updateMatrixWorld;

function walk(o: Put, force: boolean) {
  // (a camera, a light's helper, a body with bones: they've more to do than this, and do it themselves)
  if (o.updateMatrixWorld !== usual) {
    o.updateMatrixWorld(force);
    return;
  }
  if (!o.visible) {
    // (it, and all that's in it, as soon as it's there to be seen)
    // (a note of our own: anybody who works it out for themselves meanwhile puts three.js's down again, and not what's in it)
    if (force) o.__stale = true;
    return;
  }
  if (o.__stale || o.__in !== o.parent) {
    o.__stale = false;
    o.__in = o.parent;
    force = true;
  }
  // (`pivot`: turned about somewhere else, which isn't in what's noted)
  if (o.matrixAutoUpdate && (moved(o) || (o as { pivot?: unknown }).pivot)) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) {
    if (o.matrixWorldAutoUpdate) {
      if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    force = true;
  }
  const { children } = o;
  for (let i = 0; i < children.length; i++) walk(children[i], force);
}

/** From now on, for this scene; what's returned has it done the usual way again */
export function settle(scene: THREE.Scene): () => void {
  scene.updateMatrixWorld = function (this: THREE.Scene, force = false) {
    if (this.matrixAutoUpdate && moved(this)) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      this.matrixWorld.copy(this.matrix);
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    for (const c of this.children) walk(c, force);
  };
  return () => {
    delete (scene as { updateMatrixWorld?: unknown }).updateMatrixWorld;
  };
}
