/* The Carnegie Circuit — the derby's first track, on the campus as it's
   mapped (world.ts). From the start, west along Forbes Avenue over a boost
   pad; a hard left off the road onto the Cut, then a choice:
   - the main way swings through the middle of the Cut in an S, past
     Walking to the Sky, over a boost pad on the way out;
   - the West Cut runs straight down the lawn beside the walk, with a ramp
     halfway down.
   They meet again by the Fence, and choose again:
   - the main way goes round the Fence (and the Regular's empty chess
     table) and onto the car park road under the College of Fine Arts;
   - the Shortcut dives through the trees, off a ramp into the dip by the
     tennis courts, straight onto the car park road.
   Then through the squeeze between the courts' fence and the building, out
   onto the tree-lined walk, off the jump on Gesling's running track and
   back up the service road to Forbes. About 850 m.

   Every route was checked against the campus's walls, fences and stands
   (tests/sim.test.ts keeps them clear). */

import type { TrackDef } from '../track';

export const CAMPUS_CIRCUIT: TrackDef = {
  id: 'campus',
  name: 'Carnegie Circuit',
  blurb: 'Forbes Avenue · the Cut · past the Fence · round Gesling',
  // prettier-ignore
  line: [
    100, -134, 53, -145, 25, -152, -5, -157, // Forbes Avenue, westbound
    -20, -140, -24, -115, // off the road onto the Cut
    -14, -92, 0, -72, 8, -48, 10, -24, 6, 0, -8, 22, -22, 42, // the S through the middle of the Cut
    -32, 72, -33, 98, -24, 116, // by the Fence
    -9, 127, 30, 138, 67, 148, // the car park road under Fine Arts
    77, 132, 79, 122, 85, 110, 89, 96, 90, 80, 96, 64, 108, 54, 122, 46, // up the gap by the courts' fence
    133, 32, 138, 12, 137, -20, 132, -55, // Gesling's running track, east of the light tower
    124, -80, 126, -101, 129, -116, 122, -131, // the service road back to Forbes
  ],
  half: 6,
  // the gap between the courts' fence and the building: a squeeze
  pinch: [
    [79, 124, 3.6],
    [86, 106, 5],
  ],
  laps: 3,
  start: 12,
  scenery: 'campus',
  branches: [
    {
      name: 'West Cut',
      // prettier-ignore
      line: [-24, -115, -25, -95, -24, -70, -25, -45, -26, -15, -24, 15, -22, 32, -22, 42],
      half: 5,
    },
    {
      name: 'Shortcut',
      // prettier-ignore
      line: [-28, 58, -16, 70, -3, 87, 10, 106, 21, 125, 30, 138],
      half: 4.5,
    },
  ],
  features: [
    { kind: 'boost', x: 40, z: -149 },
    { kind: 'boost', x: 9, z: -36 },
    { kind: 'ramp', x: -25, z: -45 },
    { kind: 'ramp', x: -1, z: 90, height: 1.2 },
    { kind: 'boost', x: 48, z: 143 },
    { kind: 'boost', x: 112, z: 52 },
    { kind: 'ramp', x: 137.5, z: -4, height: 1.6, length: 6 },
  ],
};
