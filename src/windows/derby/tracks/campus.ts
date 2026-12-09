/* The Carnegie Circuit — the derby's first track, on the campus as it's
   mapped (world.ts): west along Forbes Avenue from the start, a hard left
   off the road and down the length of the Cut past Walking to the Sky, by
   the Fence (and the Regular's empty chess table), left along the car park
   road under the College of Fine Arts, up between the buildings to the
   tree-lined walk, onto the running track round Gesling Stadium's field,
   and back up the service road to Forbes. About 800 m, mostly downhill on
   the Cut and climbing back on the east side.

   The corners were checked against the campus's walls and posts
   (tests/track.test.ts keeps them clear). */

import type { TrackDef } from '../track';

export const CAMPUS_CIRCUIT: TrackDef = {
  id: 'campus',
  name: 'Carnegie Circuit',
  blurb: 'Forbes Avenue · down the Cut · past the Fence · round Gesling',
  // prettier-ignore
  line: [
    100, -134, 53, -145, 25, -152, -5, -157, // Forbes Avenue, westbound
    -14, -140, -18, -115, -22, -80, -24, -40, -22, 0, // down the Cut
    -25, 40, -32, 75, -33, 98, -24, 116, // by the Fence
    -9, 127, 30, 138, 67, 148, // the car park road under Fine Arts
    77, 132, 79, 122, 85, 110, 89, 96, 90, 80, 96, 64, 108, 54, 122, 46, // up the gap by the field's fence
    133, 32, 138, 12, 137, -20, 132, -55, // Gesling's running track, east of the light tower
    124, -80, 126, -101, 129, -116, 122, -131, // the service road back to Forbes
  ],
  half: 6,
  // the gap between the playing field's fence and the building: a squeeze
  pinch: [
    [79, 124, 3.6],
    [86, 106, 5],
  ],
  laps: 3,
  start: 12,
  scenery: 'campus',
};
