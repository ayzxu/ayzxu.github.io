/* sendOnly — so many of a sort, drawn: only as many as there are sent to the
   graphics card, and none at all if there aren't any.

   Instances have room for the most there could ever be, and three.js sends the
   lot whenever any of it's changed: the traffic had room for hundreds of wheels, and
   sent them all, sixty times a second, for the dozen that were to be seen. */

import type * as THREE from 'three';

function only(a: THREE.InstancedBufferAttribute, n: number) {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * a.itemSize);
  a.needsUpdate = true;
}

/** The first `n` of them are as they're to be drawn (`each`: whatever else there is to each one). With none, there's nothing to it: not a draw, nor anything sent */
export function sendOnly(mesh: THREE.InstancedMesh, n: number, ...each: THREE.InstancedBufferAttribute[]) {
  mesh.count = n;
  mesh.visible = n > 0;
  if (!n) return;
  only(mesh.instanceMatrix, n);
  if (mesh.instanceColor) only(mesh.instanceColor, n);
  for (const a of each) only(a, n);
}
