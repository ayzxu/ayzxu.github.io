/* A hand that's put on something is on it, whatever the arm was doing before: how it was swung, and how far the
   forearm was rolled over. (A spike's rolls it well over, and that once left the palm as much as a hand's length off the ball.) */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { reachRig } from '../contact';
import { buildRunner, poseArena } from '../runner';

describe('an arm sent to a point', () => {
  it('gets there out of any of a spike, the forearm rolled over or not', () => {
    const rig = buildRunner();
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    const palm = new THREE.Vector3();
    for (const t of [-0.3, -0.1, -0.03, 0, 0.02, 0.1])
      for (const [x, y, z] of [
        [-0.2, 0.45, 0.15],
        [-0.1, 0.4, 0.3],
        [-0.3, 0.2, 0.4],
        [0, 0.35, 0.2],
      ]) {
        poseArena(rig, 'spike', t, { speed: 0, air: 1, run: 0 });
        rig.root.updateMatrixWorld(true);
        rig.shoulder[1].getWorldPosition(from);
        reachRig(rig.shoulder[1], rig.elbow[1], -1, -rig.hands[1].position.y, to.copy(from).add(palm.set(x, y, z)), 1, 1.15);
        rig.root.updateMatrixWorld(true);
        // (the skin of the palm's three centimetres off the bones of it)
        expect(rig.hands[1].getWorldPosition(palm).distanceTo(to), `${t}: ${x}, ${y}, ${z}`).toBeLessThan(0.04);
      }
    rig.dispose();
  });
});
