/* health — how much more of it somebody can take. Everybody in the crowd has
   it, and nobody's shown it: there's no bar, and no number.

   Whatever hits them takes some of it: a jab a bit, a car most of it. With none
   left they're finished; but not in the middle of anything. You can go on hitting
   somebody for as long as you like (a flurry, or up and up through them), and it's
   once they're let go of that they go: to dust, from one side of them to the
   other, off on the wind (dust.ts is how that looks). A while later somebody
   else comes along, and has all of theirs.

   Plain numbers, kept on whoever they're about; crowdSim.ts goes through them. */

import type { Person } from './crowdSim';
import { sfx } from './sfx';

export const FULL = 100;
/** With none left, how long after the last thing to hit them they go (s); and for somebody still up in the air */
const LET_GO = 0.7;
const ALOFT = 1.6;
/** How long it takes to (s) */
export const DUSTING = 1.9;

/** What each thing that isn't one of your blows takes: at so many m/s, by a car or whatever you're riding (all of it, by one
    that's really going); and somebody pulled out of a car, a snowball, being run into */
export const byCar = (speed: number) => Math.min(FULL, 8 + speed * 3.6);
export const DOOR = 12;
export const SNOWBALL = 5;
export const RUN_INTO = 5;
/** Coming down hard, at this many m/s */
export const byFall = (v: number) => Math.max(0, Math.min(45, (v - 6.5) * 2.4));

export const healthOf = (w: Person) => w.hp ?? FULL;
/** None left (they're on their way out, or already going) */
export const finished = (w: Person) => w.hp === 0;
/** Going, or gone: there's nothing there to hit any more */
export const going = (w: Person) => w.dust !== undefined || w.away !== undefined;

/** Hit, for that much. `now`: and if that's the end of them, it's at once. Whether it is the end of them */
export function hurt(w: Person, much: number, now = false): boolean {
  if (going(w) || w.aloft) return false;
  w.hp = Math.max(0, healthOf(w) - much);
  w.left = now ? 9 : 0;
  if (w.hp > 0) return false;
  // (there's no fight left in them)
  if (w.scrap) {
    w.scrap.angry = false;
    w.scrap.beaten = true;
  }
  return true;
}

/** On by dt for somebody with none left: whether it's now that they go */
export function lapse(w: Person, dt: number): boolean {
  w.left = (w.left ?? 0) + dt;
  const up = w.hop > 0.35;
  // (over in one piece, too far off to be anything else: once they're down)
  if (w.left < (up ? ALOFT : LET_GO) || (up && !w.limp)) return false;
  w.dust = 0;
  sfx('dust', w.x, w.y + w.hop + 0.8, w.z, 1);
  return true;
}
