/* health — how much more of it somebody can take. Everybody in the crowd has
   it, and nobody's shown it: there's no bar, and no number.

   Whatever hits them takes some of it: a jab a bit, a car most of it. With none
   left they go, there and then: to dust, from one side of them to the other, off
   on the wind (dust.ts is how that looks). They're still sent wherever it was
   sending them, and come apart on the way there, in the air or down along the
   ground (crowdSim.ts); but there's nothing of them to hit any more. A while later
   somebody else comes along, and has all of theirs.

   What's meant to go on for as long as you like (a flurry, or up and up through
   them) never takes the last of it: that's for whatever ends it.

   Plain numbers, kept on whoever they're about; crowdSim.ts goes through them. */

import type { Person } from './crowdSim';

export const FULL = 100;
/** How long all of it would take (s); and how far on it begins: any less, and there's nothing of them gone yet (dust.ts), which is
    a third of a second of nothing happening to somebody who's had it */
export const DUSTING = 1.5;
export const BEGINS = 0.18;

/** What each thing that isn't one of your blows takes: at so many m/s, by a car or whatever you're riding (all of it, by one
    that's really going); and somebody pulled out of a car, a snowball, being run into */
export const byCar = (speed: number) => Math.min(FULL, 8 + speed * 3.6);
export const DOOR = 12;
export const SNOWBALL = 5;
export const RUN_INTO = 5;
/** Coming down hard, at this many m/s */
export const byFall = (v: number) => Math.max(0, Math.min(45, (v - 6.5) * 2.4));

export const healthOf = (w: Person) => w.hp ?? FULL;
/** Going, or gone: there's nothing there to hit any more */
export const going = (w: Person) => w.dust !== undefined || w.away !== undefined;

/** What there still is of somebody who's had all of a flurry there is to have */
const LAST = 1;

/** Hit, for that much. Whether it's the end of them: and if it is, they're going from now. `spares`: it's one of those that isn't to be */
export function hurt(w: Person, much: number, spares = false): boolean {
  if (going(w) || w.aloft) return false;
  w.hp = Math.max(spares ? Math.min(LAST, healthOf(w)) : 0, healthOf(w) - much);
  if (w.hp > 0) return false;
  w.dust = BEGINS;
  // (there's no fight left in them)
  if (w.scrap) {
    w.scrap.angry = false;
    w.scrap.beaten = true;
  }
  return true;
}
