/* dodge — getting out of the way of one. A step back, or to one side, or in past
   them, whichever way you're holding; low, and quick, and for most of it there's
   nothing that lands on you.

   Do it with one already on its way at you and it's more than that: whoever threw it goes
   stumbling on past where you were, wide open, and everybody else seems to slow down
   for a moment while you do something about it (scrap.ts has them; brawl.ts, what
   you do to somebody who's open).

   Plain numbers: brawlPose.ts is how it looks. */

import type { PlayerState } from './runner';
import { sfx } from './sfx';

export type Way = 'back' | 'left' | 'right' | 'on';

export const dodge = {
  /** how long since the last of them began (s) */
  t: 9,
  /** which way it goes, in the world, and as you're facing */
  dx: 0,
  dz: 0,
  way: 'back' as Way,
  asked: false,
  /** how long yet everybody else has slowed down for (s) */
  slows: 0,
  /** how many of them have been only just */
  neat: 0,
  n: 0,
};

/** How long one takes (s), and how much of it there's nothing can land on you; how long before you can do another */
export const LONG = 0.4;
const SAFE = 0.3;
const AGAIN = 0.46;
/** With one that would have landed this soon after you'd moved, it's only just (s) */
export const NEAT = 0.24;
/** How far it takes you (m) */
const FAR: Record<Way, number> = { back: 1.9, left: 1.75, right: 1.75, on: 2.1 };
/** How long they're slowed down for, and how much (s) */
const SLOWS = 1.25;
export const SLOWED = 0.3;

export const dodging = () => dodge.t < LONG;
/** Nothing lands on you */
export const missed = () => dodge.t < SAFE;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Away it goes, if it can: `held`, the way you're holding (as PlayerState.facing), or null; `face`, the way you're squared up */
export function startDodge(s: PlayerState, held: number | null, face: number): boolean {
  if (dodge.t < AGAIN) return false;
  const off = held === null ? Math.PI : wrap(held - face);
  const way: Way = Math.abs(off) > 2.2 ? 'back' : Math.abs(off) < 0.75 ? 'on' : off > 0 ? 'left' : 'right';
  const to = held ?? face + Math.PI;
  Object.assign(dodge, { t: 0, way, dx: -Math.sin(to), dz: -Math.cos(to), n: dodge.n + 1 });
  sfx('dodge', s.x, s.y + 1, s.z, 1);
  return true;
}

/** Quick away, and easing up (m/s, for however far into it) */
export function dodgeSpeed(): number {
  if (dodge.t >= LONG) return 0;
  const u = dodge.t / LONG;
  // (all of it done in the first two thirds, near enough)
  return ((FAR[dodge.way] * 3) / LONG) * (1 - u) * (1 - u);
}

/** One that was meant for you's gone by. Whether that was only just */
export function gotAway(s: PlayerState): boolean {
  if (dodge.t > NEAT) return false;
  dodge.neat++;
  dodge.slows = SLOWS;
  sfx('dodge', s.x, s.y + 1, s.z, 2);
  return true;
}

/** On by dt (yours, however slowly it's all going) */
export function stepDodge(dt: number) {
  dodge.t += dt;
  dodge.slows = Math.max(0, dodge.slows - dt);
}
/** How fast it's going for everybody else (1 as ever) */
export const paceOfThem = () => (dodge.slows <= 0 ? 1 : dodge.slows < 0.25 ? 1 - (1 - SLOWED) * (dodge.slows / 0.25) : SLOWED);

export function endDodge() {
  Object.assign(dodge, { t: 9, asked: false, slows: 0 });
}
