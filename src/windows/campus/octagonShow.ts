/* octagonShow — where the cameras are at a fight. */

import { arena } from './arena';
import { CAGE, toWorld } from './octagon';
import { facingCam, fight } from './octagonState';

/** The cameras on by dt (after the fight's own step): where the picture's taken from, and which way the keys go in it */
export function stepShow(_dt: number) {
  const [a, b] = fight.fighters;
  const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
  const [x, z] = toWorld(mx, mz + 4.2);
  const [lx, lz] = toWorld(mx, mz);
  Object.assign(arena.cam, { x, y: CAGE.y + 1.6, z, lx, ly: CAGE.y + 1.1, lz, fov: 42 });
  Object.assign(facingCam, { rx: 1, rz: 0, ux: 0, uz: -1 });
}
export function endShow() {}
