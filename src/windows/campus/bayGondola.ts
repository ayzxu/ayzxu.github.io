/* bayGondola — the gondola up to the park on the Transit Center's roof
   (bayTerminal.ts), from the square at Mission and Fremont where the real
   one stands.

   One car on a cable. It waits at the foot, climbs to the mast on the roof's
   edge, crosses the parapet and comes down onto the lawn, waits there, and
   goes back the way it came. Nothing's asked of it: you walk in while it
   waits and walk out at the other end.

   Its floor is a floor like any other while you're on it (world.ts's
   `setLift`), with a drop beside it once it's off the ground, so you can't
   step out over the side on the way. Because it moves along as well as up,
   whoever's stood on it is carried with it (`carried`, asked each frame by
   the scene). Where it is comes from the world's clock alone, so it's the
   same for the floor, for the carrying and for what's drawn (Gondola.tsx). */

import { ROOF } from './bayTerminal';
import { sim } from './sim';
import { STEP, groundAt, setLift } from './world';

/** How far west of its own frame the city is set down */
const DX = 32768;

/** Its line, in the city's own metres: the foot in the square, the mast's
    head just outside the roof's edge, and where it sets down on the lawn */
export const FOOT: [number, number] = [2016, -1182];
export const CREST: [number, number] = [2023.6, -1177];
export const HEAD: [number, number] = [2031.2, -1172.1];
/** How far over the lawn the car clears the parapet, and how far over it its floor stops (m) */
export const OVER = 2.4;
const LAND = 0.12;
/** Half the car's floor, which is square (m) */
export const HALF = 1.45;
/** How long it waits at each end, climbs, and crosses the edge (s) */
export const WAIT = 8;
export const CLIMB = 15;
export const CROSS = 5;
const TRIP = CLIMB + CROSS;
export const ROUND = 2 * (WAIT + TRIP);

/** Where the car's floor is (its middle, in the game's frame) at a time on
    the world's clock, and how far up its line it is, 0 at the foot to 1 on
    the lawn */
export function carAt(time: number): { x: number; y: number; z: number; share: number } {
  const t = ((time % ROUND) + ROUND) % ROUND;
  // up, a wait, and down again: how far through the trip
  const u = t < WAIT ? 0 : t < WAIT + TRIP ? (t - WAIT) / TRIP : t < 2 * WAIT + TRIP ? 1 : 1 - (t - 2 * WAIT - TRIP) / TRIP;
  // (away and to a stop gently)
  const share = u * u * (3 - 2 * u);
  const y0 = groundAt(FOOT[0] - DX, FOOT[1]) + 0.25;
  const [y1, y2] = [ROOF + OVER, ROOF + LAND];
  const [l1, l2] = [Math.hypot(CREST[0] - FOOT[0], CREST[1] - FOOT[1], y1 - y0), Math.hypot(HEAD[0] - CREST[0], HEAD[1] - CREST[1], y2 - y1)];
  const d = share * (l1 + l2);
  const [a, b, ya, yb, k] = d <= l1 ? [FOOT, CREST, y0, y1, d / l1] : [CREST, HEAD, y1, y2, (d - l1) / l2];
  return { x: a[0] + (b[0] - a[0]) * k - DX, y: ya + (yb - ya) * k, z: a[1] + (b[1] - a[1]) * k, share };
}

/** Whether a point is over the car's floor, where the car is */
const over = (x: number, z: number, car: { x: number; z: number }) => Math.abs(x - car.x) < HALF && Math.abs(z - car.z) < HALF;

/** The car's floor under a point, if it's there and no more than a step above y (else null) */
export function carFloor(x: number, z: number, y: number): number | null {
  // (nowhere near it: nothing to work out)
  if (Math.abs(x + DX - CREST[0]) > 24 || Math.abs(z - CREST[1]) > 24) return null;
  const car = carAt(sim.time);
  return over(x, z, car) && car.y <= y + STEP ? car.y : null;
}

/** How far the car has carried whoever stood on it at (x, y, z) since `dt`
    seconds ago, and where its floor is now; or null if they weren't on it */
export function carried(x: number, y: number, z: number, dt: number): { dx: number; dz: number; y: number } | null {
  if (!(dt > 0) || Math.abs(x + DX - CREST[0]) > 24 || Math.abs(z - CREST[1]) > 24) return null;
  const was = carAt(sim.time - dt);
  if (!over(x, z, was) || Math.abs(y - was.y) > 0.6) return null;
  const now = carAt(sim.time);
  return { dx: now.x - was.x, dz: now.z - was.z, y: now.y };
}

setLift(carFloor);
