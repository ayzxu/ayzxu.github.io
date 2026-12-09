/* Sweepstakes — the buggy course CMU has raced every Spring Carnival since
   1920 (trialState.ts has it for the campus's time trial), driven as a
   loop at golden hour. From the line on Frew Street, east and up past the
   back of the campus to the top of Schenley Drive, then the long fall:
   down Schenley Drive round the park, off the jump on the straight, a
   climb, and down again to the Chute, the hairpin at the bottom, where
   the buggies have to brake. Back up Frew Street over the boost pads.
   About 1.7 km, and 25 m from top to bottom, so two laps. */

import type { TrackDef } from '../track';

export const SWEEPSTAKES: TrackDef = {
  id: 'sweepstakes',
  name: 'Sweepstakes',
  blurb: 'The buggy course · down Schenley Drive · the Chute · up Frew Street',
  // prettier-ignore
  line: [
    -300, 204.6, -152, 243.2, -148.9, 244, -126.6, 249.6, -114.9, 252.7, -54.8, 269.3, -15.4, 280.2, 34.4, 295, 41.5, 297.1, // Frew Street, climbing east
    54.9, 304.9, 49.3, 325.8, 46.3, 337.4, 33.5, 334, 21.3, 333.5, 13.3, 334, 5.4, 335.2, -3.2, 337.5, -14.3, 341.6, // over the top onto Schenley Drive
    -23.5, 346.5, -33.3, 353.2, -40.2, 359.7, -46.3, 366.6, -60.3, 388.2, -78.6, 411.2, -97.1, 436, -99.7, 439.5, // the fall round the park
    -111.2, 454.7, -119.6, 463, -130, 470.8, -138.8, 475.7, -148.6, 479.9, -163.7, 484.9, -209, 497.3, -227.5, 501.1,
    -235.6, 502.2, -244.6, 502.5, -254.2, 501.7, -272.7, 493.8, -288.5, 487, -300, 479, -308.1, 473.2, -314.6, 465.9,
    -319.3, 454.4, -326.8, 433.6, -330.8, 421.5, -334.6, 405.6, -336.8, 396.5, -335.1, 391.4, -333.8, 385.1, -336.4, 373.3,
    -339.8, 361.2, -343.5, 349.7, -347.5, 340.7, -352.9, 332.7, -359.5, 327.8, -377, 314.1, -429.3, 278.7, -448.9, 267, // down to the Chute
    -456.7, 266.5, -446.5, 254.7, -434, 241.5, -413.1, 222.4, -394.9, 202.6, -379.6, 189.8, -370.4, 187.6, -362, 187.5, // and round it
    -355.8, 188.2, -317.3, 200.1,
  ],
  half: 6,
  laps: 2,
  start: 150,
  scenery: 'campus',
  time: 'golden',
  features: [
    { kind: 'ramp', x: -70, z: 400, height: 1.5, length: 6 },
    { kind: 'ramp', x: -322, z: 444 },
    { kind: 'boost', x: -230, z: 222 },
    { kind: 'boost', x: -60, z: 267.5 },
    { kind: 'boost', x: -425, z: 232 },
  ],
};
