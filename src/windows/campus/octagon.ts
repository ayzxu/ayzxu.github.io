/* octagon — the cage on the lawn in front of the College of Fine Arts: where it is, and how big. Its floor's a
   stage, chest high, thirty feet across with a fence round it, and over it stand four great claws, after the one on the
   White House's lawn. OctagonScene.tsx builds it; the fights in it are octagonGame.ts's.

   Everything about a fight is in the cage's own frame: the middle of the canvas is 0, 0, x to the right and z toward you as the
   main camera has it, looking at the College's front (so −z is toward the College), y up from the canvas. Ways to face are as the crowd's are: ahead is
   (sin yaw, cos yaw).

   Pure: no drawing. */

import { groundAt } from './world';

/** Its middle, on the lawn; and the way out from the College's front, which is the frame's +z */
const X = -68;
const Z = 187.5;
const OUT = Math.atan2(-0.963, -0.27);

export const CAGE = {
  x: X,
  z: Z,
  /** the frame's turn about the vertical (a group's rotation.y) */
  yaw: OUT,
  /** the canvas, over the sea */
  y: groundAt(X, Z) + 1.2,
  /** how high the canvas is off the lawn */
  stage: 1.2,
  /** from the middle to each of its eight sides, inside the fence (m): one faces each of ±x and ±z, and four between */
  apothem: 4.57,
  /** the fence, over the canvas */
  fence: 1.75,
  /** the walkway outside it, all the way round */
  walk: 1.2,
  /** the panels the gates are in: panel k faces (sin, cos) of k × 45°: yours at −x, theirs at +x */
  gates: [6, 2] as const,
};
/** Half the length of a side, and out to a corner */
export const HALF_SIDE = CAGE.apothem * Math.tan(Math.PI / 8);
export const CORNER = CAGE.apothem / Math.cos(Math.PI / 8);

const [S, C] = [Math.sin(OUT), Math.cos(OUT)];
/** Out of the cage's frame, and into it */
export const toWorld = (x: number, z: number): [number, number] => [X + x * C + z * S, Z - x * S + z * C];
export const toCage = (x: number, z: number): [number, number] => [(x - X) * C - (z - Z) * S, (x - X) * S + (z - Z) * C];
/** A way to face (crowd's yaw) in the cage, in the world; and the other way about */
export const yawOut = (yaw: number) => yaw + OUT;

/** How far a point is outside the fence's line (m, under 0 inside), and the panel it's nearest (0 … 7) */
export function outside(x: number, z: number): { by: number; panel: number } {
  let by = -Infinity;
  let panel = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const d = x * Math.sin(a) + z * Math.cos(a) - CAGE.apothem;
    if (d > by) {
      by = d;
      panel = k;
    }
  }
  return { by, panel };
}
/** Kept `r` in from the fence */
export function keepIn(x: number, z: number, r: number): [number, number] {
  for (let turn = 0; turn < 3; turn++) {
    const { by, panel } = outside(x, z);
    if (by <= -r) break;
    const a = (panel * Math.PI) / 4;
    x -= Math.sin(a) * (by + r);
    z -= Math.cos(a) * (by + r);
  }
  return [x, z];
}

/** Near enough to it, on foot, to ask for a fight */
export const NEAR_CAGE = 16;
export const nearCage = (x: number, z: number) => Math.hypot(x - X, z - Z) < NEAR_CAGE;

/** For whoever draws the fence: how much of each panel's not to be seen (0 … 1), because the camera's looking in through it. The
    cameras say (octagonShow.ts) */
export const unseen = new Float32Array(8);
