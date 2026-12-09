/* Midway at Night — the Mall after dark, with Spring Carnival up: the
   booths lit, the Ferris wheel turning, the lamps on. From the line in the
   middle of the midway, west between the two rows of booths, round the
   north of the wheel, out along the lawn past the jump to the hairpin
   under Hamerschlag Hall, back east south of the wheel, squeezed between
   the backs of the booths and the buildings, and round by the Fence into
   the midway again. Short and tight: three laps. */

import type { TrackDef } from '../track';

export const MIDWAY: TrackDef = {
  id: 'midway',
  name: 'Midway at Night',
  blurb: 'Spring Carnival · between the booths · round the Ferris wheel · under Hamerschlag',
  // prettier-ignore
  line: [
    -95, 134, -135, 134, -172, 134, // down the midway
    -186, 121, -205, 110, -255, 104, -280, 105, // round the wheel, along the north lawn
    -291, 113, -287, 122, // the hairpin under Hamerschlag
    -265, 123, -235, 128, -215, 138, -200, 148, -180, 153, -140, 153, -110, 153, -80, 155, // behind the booths
    -55, 150, -50, 140, -62, 134, // by the Fence, back into the midway
  ],
  half: 5,
  pinch: [
    [-289, 117, 4.5],
    [-160, 153, 4.4],
    [-120, 153, 4.4],
  ],
  laps: 3,
  start: 30,
  scenery: 'campus',
  time: 'night',
  features: [
    { kind: 'boost', x: -150, z: 134 },
    { kind: 'ramp', x: -240, z: 104.5 },
    { kind: 'boost', x: -250, z: 125.5 },
  ],
};
