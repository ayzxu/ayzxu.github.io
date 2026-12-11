/* The Carnegie Circuit — the derby's first track, on the campus as it's
   mapped (world.ts). From the start, west along Forbes Avenue over a boost
   pad; a hard left off the road onto the Cut, then a choice:
   - the main way swings through the middle of the Cut in an S, past
     Walking to the Sky, over a boost pad on the way out;
   - the West Cut runs straight down the lawn beside the walk, with a ramp
     halfway down.
   They meet again by the Fence, and choose again:
   - the main way goes round the Fence (and the Regular's empty chess
     table) and down the Midway, the aisle between the Carnival booths on
     the car park under the College of Fine Arts;
   - the Shortcut dives through the trees, off a ramp, and drops in at
     the top of the Midway.
   Then through the squeeze between the courts' fence and the building, out
   onto the tree-lined walk, off the jump on Gesling's running track and
   back up the service road to Forbes. About 850 m.

   Every route was checked against the campus's walls, fences and stands
   (tests/sim.test.ts keeps them clear). */

import type { TrackDef } from '../track';

export const CAMPUS_CIRCUIT: TrackDef = {
  id: 'campus',
  name: 'Carnegie Circuit',
  blurb: 'Forbes Avenue · the Cut · down the Midway · round Gesling',
  // prettier-ignore
  line: [
    100, -134, 53, -145, 25, -152, -5, -157, // Forbes Avenue, westbound
    -20, -140, -24, -115, // off the road onto the Cut
    -14, -92, 0, -72, 8, -48, 10, -24, 6, 0, -8, 22, -22, 42, // the S through the middle of the Cut
    -32, 72, -33, 98, -27.4, 115.9, // by the Fence
    -16.9, 123.1, -3.5, 127, 27.4, 135.5, 60.2, 144.4, 68, 146, // down the Midway, between the booths on the car park under Fine Arts
    77, 132, 79, 122, 85, 110, 89, 96, 90, 80, 96, 64, 108, 54, 122, 46, // up the gap by the courts' fence
    133, 32, 138, 12, 137, -20, 132, -55, // Gesling's running track, east of the light tower
    124, -80, 126, -101, 129, -116, 122, -131, // the service road back to Forbes
  ],
  half: 6,
  // the Midway's aisle between the Carnival booths, then the gap between
  // the courts' fence and the building: squeezes
  pinch: [
    [-5.4, 126.5, 3.3],
    [6.1, 129.7, 3.3],
    [17.7, 132.8, 3.3],
    [29.3, 136, 3.3],
    [40.9, 139.1, 3.3],
    [52.5, 142.3, 3.3],
    [62.1, 144.9, 3.3],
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
      line: [-28, 58, -16, 70, -3, 87, -12, 103, -19, 115, -16.9, 123.1],
      half: 4.5,
      pinch: [],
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
