/* brawl — with no snow to throw, a click's a punch. Click again and it's the
   other fist, and a third time, quickly, and it's a kick that rocks whoever's
   in front of you back a step, winded, and still in reach: click on, and it's
   round again. Enough of that, and the kick at the end of it sends them flying.

   It's put together the way a fighting game does it. A blow has a moment it
   can land in, and a moment after which the next one can cut in, so three
   clicks run into each other and one's only a jab. A click that's early is
   kept till then: there's none that comes to nothing. You step in as you swing, toward whoever you're looking at,
   so it reaches them. And as it lands the two of you slow right down for a few
   hundredths of a second, and come out of it again: that's what makes it
   feel like it hit something. (Slow, and not stopped: a stop's a jolt.)

   Holding toward them, the third's a kick that goes round and round on its way
   at them, and holding away it's a sweep round everyone's ankles; and Jump,
   instead, is a fist going up with you after it, and them with the both of
   you. Up there it goes by which way you're holding, the way it does in Smash
   (aerial, below), and each one that lands holds the two of you up a bit
   longer, for the next. This has the timing, who it hits and what
   becomes of them, and of you, when they hit you back (scrap.ts has them
   doing it); brawlPose.ts is how it looks, BrawlFx.tsx the sparks. */

import { grounds, type Blow, type Rush } from './brawlPose';
import { hurtCar, carAt } from './trafficSim';
import { Act, cryOut, floored, knockPerson, people, punchPerson, type Person } from './crowdSim';
import { carry, shove } from './falls';
import { J } from './fightBody';
import type { PlayerState } from './runner';
import { healthOf, hurt } from './health';
import { forgetWave, hado, letGo, stepHado, watchWave, waved, waving } from './hado';
import { HOLDS, FILLS, endKame, fadeKame, firing, gather, gathering, kame, release, standing } from './kame';
import { SKY, climb, endLadder, height, isRung, kickOff, ladder, overhead, sendOn, stepLadder, type Rung } from './ladder';
import { covers, hangBack, hitScrap, isOpen, reads, setOnIt, slipped, stepScraps } from './scrap';
import { dodge, dodgeSpeed, dodging, endDodge, missed, paceOfThem, startDodge, stepDodge } from './dodge';
import { handy, scraps } from './scrapList';
import { sfx } from './sfx';
import { solidAt } from './world';

export type { Blow } from './brawlPose';

type Span = [from: number, till: number];
type Moves = {
  /** how far above or below that it still gets them (m) */
  tall?: number;
  /** when it can land, from and till, and again after that if it goes round more than once; how long it goes on; and when the next can cut in (s) */
  hit: Span;
  more?: readonly Span[];
  len: number;
  next: number;
  /** how far from you it gets (m), and how wide: the cosine of the most to either side (−1: all round you) */
  reach: number;
  wide: number;
  /** how high up them it lands (thrown in the air: how high up you), how far you step into it if there's nobody there, the furthest you'll go to reach somebody, and how near you like to be (m) */
  high: number;
  step: number;
  most: number;
  near: number;
  /** how long the step in takes (s: it can land before it's over), and how much of a run you keep up through it */
  in: number;
  keep: number;
  /** how slow it all goes as it lands, and for how long (s) */
  slow: [rate: number, time: number];
  /** what it sends them off at, the last time it lands: away, and up (m/s; − down). (Without it: only rocked back) */
  send?: [number, number];
  /** the third of three: they're only sent off by it once they've had enough (TAKES). Till then, how fast they go back from it (m/s), and how long it has them reeling (s) */
  third?: [back: number, reels: number];
  /** thrown in the air; out behind you; and up off the ground with it: when, how fast up and on (s, m/s) */
  air?: true;
  behind?: true;
  leap?: [number, number, number];
  /** what it's called, once it's worth calling something */
  name?: string;
};

export const BLOWS: Record<Blow, Moves> = {
  jab: { hit: [0.085, 0.15], len: 0.42, next: 0.21, reach: 1.15, wide: 0.6, high: 1.43, step: 0.16, most: 0.6, near: 0.86, in: 0.2, keep: 0.6, slow: [0.3, 0.035] },
  cross: { hit: [0.15, 0.22], len: 0.55, next: 0.31, reach: 1.2, wide: 0.55, high: 1.42, step: 0.24, most: 0.85, near: 0.88, in: 0.23, keep: 0.5, slow: [0.22, 0.05] },
  kick: { hit: [0.29, 0.38], len: 0.95, next: 0.66, reach: 1.5, wide: 0.3, high: 1.2, step: 0.45, most: 1.5, near: 1.08, in: 0.34, keep: 0.12, slow: [0.1, 0.085], send: [11.5, 7.2], third: [2.5, 0.9], name: 'Roundhouse' },
  // the third of them, holding toward them, and away
  whirl: { hit: [0.2, 0.3], more: [[0.38, 0.48], [0.56, 0.68]], len: 0.95, next: 0.82, reach: 1.45, wide: -1, high: 1.15, step: 0.2, most: 0.5, near: 1, in: 0.14, keep: 0.2, slow: [0.3, 0.04], send: [10.5, 6.6], third: [1.6, 0.95], leap: [0.12, 3.3, 3.4], name: 'Hurricane kick' },
  sweep: { hit: [0.21, 0.45], len: 0.8, next: 0.6, reach: 1.5, wide: -1, high: 0.3, step: 0.1, most: 0.6, near: 0.95, in: 0.16, keep: 0.05, slow: [0.2, 0.06], send: [2.6, 4.2], third: [1.4, 0.95], name: 'Spinning sweep' },
  // and jumping out of the first two: up, and them with you
  rise: { hit: [0.13, 0.26], len: 0.6, next: 0.36, reach: 1.25, wide: 0.1, high: 1.35, step: 0.2, most: 0.9, near: 0.8, in: 0.15, keep: 0, slow: [0.16, 0.06], send: [0.9, 8.6], leap: [0.12, 8, 0.5], name: 'Spinning uppercut' },
  nair: { hit: [0.07, 0.17], more: [[0.27, 0.4]], len: 0.5, next: 0.42, reach: 1.4, wide: -1, high: 0.95, step: 0, most: 0, near: 0.85, in: 0.2, keep: 1, slow: [0.3, 0.035], send: [4.5, 5.6], air: true, name: 'Neutral air' },
  fair: { hit: [0.11, 0.42], len: 0.55, next: 0.46, reach: 1.4, wide: 0.35, high: 1.05, step: 0, most: 0, near: 0.95, in: 0.2, keep: 1, slow: [0.14, 0.07], send: [11, 4.8], air: true, name: 'Forward air' },
  bair: { hit: [0.12, 0.34], len: 0.52, next: 0.42, reach: 1.5, wide: 0.35, high: 1.05, step: 0, most: 0, near: 1, in: 0.2, keep: 1, slow: [0.1, 0.08], send: [13, 4.4], air: true, behind: true, name: 'Back air' },
  uair: { hit: [0.09, 0.26], len: 0.5, next: 0.38, reach: 1.3, wide: -1, high: 1.75, tall: 2.3, step: 0, most: 0, near: 0.35, in: 0.2, keep: 1, slow: [0.2, 0.05], send: [0.6, 8], air: true, name: 'Up air' },
  dair: { hit: [0.13, 0.34], len: 0.5, next: 0.42, reach: 0.95, wide: -1, high: -0.1, step: 0, most: 0, near: 0.05, in: 0.2, keep: 1, slow: [0.12, 0.08], send: [0.8, -13], air: true, name: 'Stomp' },
  // the flurry: with the button held, one after another of these for as long as it is (RUSH)
  flickL: { hit: [0.085, 0.13], len: 0.38, next: 0.165, reach: 1.25, wide: 0.3, high: 1.45, step: 0.04, most: 0.7, near: 0.86, in: 0.11, keep: 0.5, slow: [0.8, 0.012] },
  flickR: { hit: [0.085, 0.13], len: 0.38, next: 0.165, reach: 1.25, wide: 0.3, high: 1.45, step: 0.04, most: 0.7, near: 0.86, in: 0.11, keep: 0.5, slow: [0.8, 0.012] },
  hookR: { hit: [0.095, 0.15], len: 0.42, next: 0.185, reach: 1.25, wide: 0.2, high: 1.48, step: 0.04, most: 0.7, near: 0.82, in: 0.11, keep: 0.5, slow: [0.65, 0.02] },
  ribL: { hit: [0.095, 0.15], len: 0.42, next: 0.185, reach: 1.2, wide: 0.3, high: 1.12, step: 0.04, most: 0.7, near: 0.8, in: 0.11, keep: 0.5, slow: [0.7, 0.016] },
  ribR: { hit: [0.095, 0.15], len: 0.42, next: 0.185, reach: 1.2, wide: 0.3, high: 1.12, step: 0.04, most: 0.7, near: 0.8, in: 0.11, keep: 0.5, slow: [0.7, 0.016] },
  chinL: { hit: [0.095, 0.15], len: 0.42, next: 0.19, reach: 1.2, wide: 0.3, high: 1.42, step: 0.04, most: 0.7, near: 0.8, in: 0.11, keep: 0.5, slow: [0.6, 0.022] },
  spun: { hit: [0.245, 0.31], len: 0.55, next: 0.345, reach: 1.35, wide: 0, high: 1.48, step: 0.05, most: 0.7, near: 0.9, in: 0.18, keep: 0.4, slow: [0.45, 0.035] },
  // letting go of it; and the one with both hands (hado.ts has it from there)
  finish: { hit: [0.29, 0.38], len: 1, next: 0.8, reach: 1.55, wide: 0.35, high: 1.38, step: 0.5, most: 1.4, near: 1, in: 0.22, keep: 0.1, slow: [0.08, 0.1], send: [13.5, 6.6], name: 'Haymaker' },
  // up through somebody who's up there, and through them again (ladder.ts has where to be, and who's got)
  twist: { hit: [0.07, 0.12], more: [[0.14, 0.2], [0.25, 0.3]], len: 0.62, next: 0.42, reach: 0, wide: -1, high: 1.6, step: 0, most: 0, near: 0, in: 0.2, keep: 1, slow: [0.35, 0.025], air: true, name: 'Corkscrew' },
  burner: { hit: [0.07, 0.13], more: [[0.25, 0.3]], len: 0.62, next: 0.42, reach: 0, wide: -1, high: 1.6, step: 0, most: 0, near: 0, in: 0.2, keep: 1, slow: [0.35, 0.025], air: true, name: 'Afterburner' },
  meteor: { hit: [0.34, 0.4], len: 0.85, next: 0.75, reach: 0, wide: -1, high: 0.2, step: 0, most: 0, near: 0, in: 0.2, keep: 1, slow: [0.06, 0.12], air: true, name: 'Heel drop' },
  // held on to up there, and let go of (kame.ts has it from there)
  kame: { hit: [0.42, 0.46], len: 1.05, next: 1, reach: 0, wide: 1, high: 1.2, step: 0, most: 0, near: 1, in: 0.3, keep: 0, slow: [1, 0], air: true, name: 'Kamehameha' },
  hado: { hit: [0.4, 0.44], len: 1, next: 0.82, reach: 0, wide: 1, high: 1.2, step: 0.1, most: 0.1, near: 1, in: 0.3, keep: 0, slow: [1, 0], name: 'Hadouken' },
};

/**
 * And in your own eyes, where it's a fight and not a cartoon of one (brawl.real): what
 * each sends them off at, away and up (m/s), and how high up them it takes them
 * (m: the rest of them only goes after that). Neither a punch nor the third does, till they've had enough of them.
 */
const REALLY: Record<Blow, [away: number, up: number, at: number]> = {
  jab: [1.6, 0.1, 1.5],
  cross: [2.4, 0.2, 1.5],
  kick: [3.3, 0.5, 1.3],
  whirl: [3, 0.5, 1.3],
  sweep: [3.2, 0.5, 0.15],
  rise: [1.5, 1.9, 1.5],
  nair: [2.6, 0.3, 1.1],
  fair: [3.8, 0.6, 1.25],
  bair: [3.8, 0.6, 1.25],
  uair: [1.2, 1.8, 1.4],
  dair: [0.6, -2.5, 1.5],
  flickL: [1, 0.1, 1.5],
  flickR: [1, 0.1, 1.5],
  hookR: [1, 0.1, 1.5],
  ribL: [1, 0.1, 1.2],
  ribR: [1, 0.1, 1.2],
  chinL: [1, 0.1, 1.5],
  spun: [1.4, 0.1, 1.5],
  finish: [4.2, 0.6, 1.45],
  hado: [5.4, 1.5, 1.2],
  kame: [9, 3, 1.2],
  // (not in your own eyes)
  twist: [1.2, 1.8, 1.4],
  burner: [1.2, 1.8, 1.4],
  meteor: [0.6, -2.5, 1.5],
};
/** What each takes out of whoever it lands on, every time it does (health.ts: they've 100) */
const TAKES_OUT: Record<Blow, number> = {
  jab: 5, cross: 7, kick: 12, whirl: 5, sweep: 11, rise: 10, nair: 6, fair: 14, bair: 17, uair: 9, dair: 15,
  flickL: 1.6, flickR: 1.6, hookR: 2.4, ribL: 2, ribR: 2, chinL: 2.4, spun: 4, finish: 18, twist: 2.5, burner: 2.5, meteor: 16, hado: 24, kame: 0,
};
/** and you're in closer than that to throw one that's to be seen to land (m), and there sooner */
const CLOSER = 0.16;
const SOONER = 0.62;
/** How much somebody can take, one after another, and still be stood there for the next: a jab, a cross and a kick are 3 of
    it. So it's the third time round that sends them off, or in your own eyes the second. And how long till they're over it (s) */
const TAKES = 8.4;
const REALLY_TAKES = 5.4;
const HURTS: Partial<Record<Blow, number>> = { jab: 0.7, cross: 1.1 };
const OVER_IT = 5;
const taken = new WeakMap<Person, { much: number; at: number }>();
let clock = 0;
/** Another one: is that them done? */
function enough(w: Person, blow: Blow): boolean {
  const had = taken.get(w);
  const much = (had && clock - had.at < OVER_IT ? had.much : 0) + (HURTS[blow] ?? 1.2);
  taken.set(w, { much, at: clock });
  return much >= (brawl.real ? REALLY_TAKES : TAKES);
}

/** How far out from the middle of a head the front of it is, and how far up from where they bend it is (m) */
const FACE = 0.11;
const UPPER = 0.6;

/** Where a fist gets them, coming from (x, z): the near side of the face, or the chin */
export function faceOf(w: Person, x: number, z: number, chin: boolean, to: { x: number; y: number; z: number }) {
  if (w.head && !w.limp) {
    // (as they're drawn: ducked, doubled over, whatever they are)
    const [hx, hy, hz] = w.head;
    const l = Math.hypot(x - hx, z - hz) || 1;
    to.x = hx + ((x - hx) / l) * FACE * w.look.size;
    to.y = hy + (chin ? -0.06 : 0.01) * w.look.size;
    to.z = hz + ((z - hz) / l) * FACE * w.look.size;
    return to;
  }
  const d = Math.hypot(x - w.x, z - w.z) || 1;
  // (stood, sat, or on the way over: as high as there's any of them to hit)
  const size = w.look.size;
  to.x = w.x + ((x - w.x) / d) * FACE * size;
  const neck = w.neck ?? 1.47 * size;
  to.y = w.y + w.hop + (w.limp ? 0.25 : w.kind === 'sit' ? 1.12 * size : neck + (chin ? 0.08 : 0.14) * size);
  to.z = w.z + ((z - w.z) / d) * FACE * size;
  // (folded over a kick, or half off their legs: it's down there, and out in front of them)
  const b = w.scrap?.left && !w.limp ? w.scrap.body : null;
  const over = b ? Math.max(0, b.at[J.Bend] + b.at[J.Tip]) * w.scrap!.left : 0;
  if (over > 0.2) {
    const u = Math.min(1, (over - 0.2) / 0.3);
    const k = u * u * (3 - 2 * u);
    to.x += Math.sin(w.yaw) * Math.sin(over) * UPPER * size * k;
    to.y -= ((1 - Math.cos(over)) * UPPER + b!.low * w.scrap!.left) * size * k;
    to.z += Math.cos(w.yaw) * Math.sin(over) * UPPER * size * k;
  }
  return to;
}

const spans = (m: Moves): readonly Span[] => (m.more ? [m.hit, ...m.more] : [m.hit]);
/** The last moment it can land */
export const lastOf = (blow: Blow) => Math.max(...spans(BLOWS[blow]).map((q) => q[1]));
/** One after another of these, clicked quickly enough */
const COMBO: readonly Blow[] = ['jab', 'cross', 'kick'];
/** Still in it this long after the last one's over (s): the hands are up, and the next click is the next blow */
export const LINK = 0.45;
/** and up for as long as there's somebody squared up to you, more or less */
const WARY = 20;
/** Which arm it's thrown with (left, right), for those that are */
export const ARM: Partial<Record<Blow, 0 | 1>> = { jab: 0, cross: 1, rise: 1, flickL: 0, flickR: 1, hookR: 1, ribL: 0, ribR: 1, chinL: 0, spun: 1, finish: 1 };
/** What the flurry is, over and over: mostly one hand and then the other, and something to look at every so often */
export const RUSH: readonly Rush[] = ['flickL', 'flickR', 'flickL', 'hookR', 'ribL', 'ribR', 'flickL', 'flickR', 'chinL', 'hookR', 'flickL', 'flickR', 'flickL', 'flickR', 'flickL', 'spun'];
/** and in your own eyes, where a fist in the ribs is off the bottom of what you can see, and there's no turning your back: these for those */
const SEEN: Partial<Record<Rush, Rush>> = { ribL: 'flickL', ribR: 'flickR', spun: 'hookR' };
const nextRush = (): Rush => {
  const blow = RUSH[brawl.rush % RUSH.length];
  return (brawl.real && SEEN[blow]) || blow;
};
const isRush = (blow: Blow): blow is Rush => (RUSH as readonly Blow[]).includes(blow);
/** Held this long, a punch turns into it (s); how many it is before it's as quick as it gets, and how much quicker than it started that is */
const HELD = 0.24;
const WARMS = 18;
const QUICKER = 0.35;
/** Let go of after this many, it ends with one that sends them off; and with this many gone by, the others have stopped waiting their turn */
const ENOUGH = 5;
const TIRED_OF_IT = 24;
/** Let go of sooner than this, up there, it was a blow; still held, it's the kamehameha, and nothing else first (s). (Whichever blow it was
    has had that long already: it lands no later for the waiting) */
const TAP = 0.13;
/** Going up through them again is another press, with Jump held, as you come out over the top: no sooner than this into the last, and
    for so long; a bit less for each it's been, down to this (s). Miss it and that's the end of it, this time up */
const TIMED = 0.26;
const FOR = 0.2;
const LESS = 0.012;
const LEAST = 0.09;
/** and the first of them's out of the uppercut, between these (s) */
const OFF_RISE: Span = [0.2, 0.55];
/** Hands at your hip, this far into it (s); and it's gone from them */
const CUPPED = 0.3;
const PUSHED = 0.46;
/** The ball's ready to go this far into it (s), and held on to, it grows for this long */
const GATHERED = 0.3;
const GROWS = 1.1;
/** Near enough to be stepped in at (m), and no more than this far off the way you're looking (rad) */
const TARGET = 2.7;
const OFF_LINE = 1.3;
/** How much of the ground's pull there is on you, throwing one in the air, and for a while after one's landed (s) */
const HANG = 0.42;
const FLOAT = 0.55;
/** One landing in the air holds you up (m/s), and them; less, each time, till you're both down */
const LIFT = 3;
const TIRES = 0.86;
/** How much of all that there still is in you, this time up: 1, and less with each that lands */
const left = () => TIRES ** brawl.aloft;
/** How long between one landing and the next is still the same go (s) */
const GOING = 1.5;
/** Hit, you can't do anything about it for this long (s), and nobody hits you again for this long */
const DAZED = 0.26;
const SPARED = 0.24;
/** and one of yours taken on somebody's arms, you can't throw another for this long (s) */
const OPEN = 0.34;
/** How much of your going at them they're driven back at, by one that goes round and round */
const CARRIED = 1.4;

export type Hit = { x: number; y: number; z: number; /** which way it went */ dx: number; dz: number; /** 0 a jab … 1 the kick */ power: number; /** off something solid (or their arms), not them */ dull: boolean; /** the first of however many this one's hit */ first: boolean; /** one of a flurry: there's another where that came from, so no more of it than a flash */ small?: boolean };
/** Somebody just sent off, for the trail behind them */
export type Flying = { w: Person; t: number };

export const brawl = {
  /** one's being thrown now: which, how far into it (s), and how many there have been */
  on: false,
  blow: 'jab' as Blow,
  t: 0,
  n: 0,
  /** in your own eyes: it lands, and they fall, the way it would (REALLY) */
  real: false,
  /** thrown down, at somebody lying on the ground: a fist driven down into them, or a foot (brawlPose.ts GROUND) */
  ground: false,
  /** how much of you is behind the punch you're throwing (0 … 1), and which arm: the view goes with your shoulders */
  put: 0,
  /** and how far down you are, for one that's thrown from down there (0 … 1) */
  duck: 0,
  side: 1 as 1 | -1,
  /** which comes next, and how long since the last was over (s) */
  step: 0,
  since: 9,
  /** a click, not dealt with yet; and one kept for when this blow's far enough along */
  asked: false,
  kept: false,
  /** (and it's Jump: up off the ground, and them with you) */
  up: false,
  /** how fast it's all going for you (1 as ever … nearly 0), how slow it's to be, and for how much longer (s) */
  rate: 1,
  slow: 1,
  hold: 0,
  /** how long the button's been held for (s), if it was pressed for this; how many of the flurry that's been; and how quickly it's all going (1 as ever) */
  held: 0,
  mine: false,
  /** (and if you were off the ground when it was; and in time to go up through them again, ladder.ts) */
  high: false,
  linked: false,
  /** how long you've been waiting to see whether it'd be let go of (s) */
  waited: 0,
  rush: 0,
  pace: 1,
  /** it's been let go of, and there's the last one to come; and it's the ball that's been asked for */
  ends: false,
  ball: false,
  /** which way you're throwing it (as PlayerState.facing), and at whom, and how far you're stepping into it (m) */
  face: 0,
  at: null as Person | null,
  dash: 0,
  /** and the furthest you'd go for them */
  most: 0,
  /** how fast you're running all the same (m/s): what your legs go by, not the step */
  ran: 0,
  /** how many in a row have landed on someone; and one's been taken on somebody's arms: you've left yourself open, for this much longer (s) */
  landed: 0,
  open: 0,
  /** which time round it is, for one that lands more than once; whether you've left the ground with it; and how much longer you're hanging there (s) */
  round: 0,
  leapt: false,
  float: 0,
  /** how many in a row, this go, the last thing worth a name in it, how many of them you've been off the ground for, and how long since (s) */
  count: 0,
  called: '',
  aloft: 0,
  last: 9,
  /** and how many you've thrown up there since one landed: you don't hang about up there for swinging at nothing */
  idle: 0,
  version: 0,
  /** hit: how long since (s), by what, which way your head went, and which way that pushes you (m/s) */
  hurt: { t: 9, blow: 'jab' as 'jab' | 'cross', side: 1 as 1 | -1, vx: 0, vz: 0 },
  /** blows landed since they were last drawn (BrawlFx.tsx takes them), and whoever's been sent flying */
  hits: [] as Hit[],
  flying: [] as Flying[],
  /** the view gives a little, as it's landed (or you're hit): up, over, and how fast; and in a touch, for a kick (0 … 1) */
  nod: 0,
  nodV: 0,
  tilt: 0,
  tiltV: 0,
  punch: 0,
};
/** Who this blow's hit already; and who's to go, once it's sunk in */
const struck = new Set<Person>();
type Off = { w: Person; vx: number; vz: number; up: number; /** where it took them (REALLY) */ at?: number };
const off: Off[] = [];
let thumped = false;

/** A click (or F, or Punch): a blow, or the next one */
export function askBlow() {
  brawl.asked = true;
}

/** Q (or the other button, or Dodge): out of the way */
export function askDodge() {
  dodge.asked = true;
  wants = 0;
}
/** How long since it was asked for: early, it's kept, but not for ever (s) */
let wants = 0;
const KEPT = 0.22;

/** One of theirs has only just missed you */
export function neat() {
  tally({ ...BLOWS.jab, name: 'Perfect dodge' });
  brawl.count--;
  brawl.tiltV += dodge.way === 'left' ? 0.5 : dodge.way === 'right' ? -0.5 : 0;
  brawl.punch = Math.max(brawl.punch, brawl.real ? 0 : 0.5);
}

/** How much of one of yours gets through to them: less, if they know what they're doing; more, if they've left themselves open */
const TOUGH = 0.62;
const WIDE = 1.7;
const through = (w: Person) => (handy(w) ? TOUGH : 1) * (isOpen(w) ? WIDE : 1);

/** Being hit, and not over it */
export const dazed = () => brawl.hurt.t < DAZED;

/** Nothing going on (you're on something, or in the water, or a test's begun) */
export function endBrawl() {
  off.forEach(send);
  off.length = 0;
  Object.assign(brawl, { on: false, ground: false, t: 0, step: 0, since: 9, asked: false, kept: false, up: false, held: 0, mine: false, rush: 0, pace: 1, ends: false, ball: false, at: null, landed: 0, open: 0, round: 0, leapt: false, float: 0, aloft: 0, idle: 0, count: 0, last: 9, rate: 1, slow: 1, hold: 0, high: false, linked: false, waited: 0 });
  brawl.hurt.t = 9;
  hado.charge = 0;
  forgetWave();
  endLadder();
  endKame();
  endDodge();
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Someone who can be hit: there, near enough up or down, and not off round on the Ferris wheel */
const hittable = (w: Person, y: number) => w.far < 12 && !w.aloft && Math.abs(w.y + w.hop - y) < 1.5;

/** A ragdoll, in the air or lying where they fell: still there to be hit (till they start to get up) */
const loose = (w: Person) => !!w.limp && w.react !== Act.GetUp;
/** and of those, one that's down there in a heap */
const heaped = (w: Person) => loose(w) && w.hop < 0.35;
/** Down on the ground, and left alone: gone over in one piece, or on their way up again */
const lying = (w: Person) => floored(w) && !loose(w) && w.hop < 0.35;

/** The middle of them, off the ground they're over (m) */
const middle = (w: Person) => w.y + w.hop + (w.limp ? 0.2 : w.kind === 'sit' ? 0.6 : 0.95 * w.look.size);

/** Whoever you'd be throwing it at: the nearest that's more or less that way (`way`, as PlayerState.facing), or the way
    you're looking or facing. In the air, whoever's up there with you first */
function pickOut(s: PlayerState, m: Moves, way: number | null): Person | null {
  let best: Person | null = null;
  let score = Infinity;
  for (const w of people) {
    if (w.far > 12 || w.aloft) continue;
    const up = middle(w) - (s.y + m.high);
    if (m.air ? Math.abs(up) > 2.6 || lying(w) : !hittable(w, s.y) || lying(w)) continue;
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    if (d > (m.air ? AIR_TARGET : TARGET)) continue;
    const to = Math.atan2(-(w.x - s.x), -(w.z - s.z));
    const aside = d < 0.4 || m.wide < 0 ? 0 : way !== null ? Math.abs(wrap(to - way)) : Math.min(Math.abs(wrap(to - s.yaw)), Math.abs(wrap(to - s.facing)) + 0.25);
    if (aside > OFF_LINE) continue;
    // (one that's come at you before one who's only stood there; the one you're in the middle of hitting before them; one you've got in the air before any)
    const k = d + aside * 1.2 + (m.air ? Math.abs(up) * 0.5 : 0) - (w.react === Act.Fight ? 0.7 : w === brawl.at && w.react === Act.Stagger ? 1.4 : 0) - (m.air && w.hop > 0.4 ? 1.5 : 0);
    if (k < score) {
      score = k;
      best = w;
    }
  }
  return best;
}
const AIR_TARGET = 3;

/** The way you're holding, as PlayerState.facing, or null: from the keys, or the stick */
function holding(s: PlayerState): number | null {
  const on = (...codes: string[]) => codes.some((c) => s.keys.has(c));
  const fwd = +on('KeyW', 'ArrowUp') - +on('KeyS', 'ArrowDown') - s.joy.y;
  const side = +on('KeyD', 'ArrowRight') - +on('KeyA', 'ArrowLeft') + s.joy.x;
  return Math.hypot(fwd, side) < 0.35 ? null : wrap(s.yaw + Math.atan2(-side, fwd));
}

/** Somebody up there to go up through, and nothing held but Jump (or nothing at all): the next of those, one and then the
    other. In the middle of it, holding away's the end of it; and so's being as high as it goes */
function rungFor(s: PlayerState, way: number | null): Rung | null {
  if (!brawl.linked || brawl.real || s.jet.equipped || ladder.bumped) return null;
  const jump = s.keys.has('Space');
  // (the first time, they've to be over you, or you're asking for up; from then on it's wherever they've got to)
  if (!overhead(s, ladder.n || jump ? -0.4 : 1.25, brawl.at)) return null;
  if (ladder.n && way !== null && !jump) return Math.cos(wrap(way - s.yaw)) < -0.3 ? 'meteor' : null;
  if (way !== null && !jump) return null;
  return height(s) > SKY ? 'meteor' : ladder.n % 2 ? 'burner' : 'twist';
}

/** Pressed just now, up in the air in the middle of one: is that the next of those? In time, and asking for it (Jump held; or away, for the heel) */
function links(s: PlayerState): boolean {
  const b = brawl;
  if (!b.on || !s.airborne || b.real) return false;
  const jump = s.keys.has('Space');
  if (b.blow === 'rise') return jump && b.landed > 0 && b.t >= OFF_RISE[0] && b.t <= OFF_RISE[1];
  if (!isRung(b.blow) || b.blow === 'meteor') return false;
  const way = holding(s);
  const heel = !jump && way !== null && Math.cos(wrap(way - s.yaw)) < -0.3;
  if ((jump || heel) && b.t >= TIMED && b.t <= TIMED + Math.max(LEAST, FOR - LESS * ladder.n)) return true;
  ladder.bumped = true;
  return false;
}

/** Which it is, in the air: Smash's rules. Nothing held, neutral; toward the way you're facing, or away from it; Jump
    held, up. Somebody right under you's stamped on, and with somebody over you nothing held's up too */
function aerial(s: PlayerState): Blow {
  const way = holding(s);
  const rung = rungFor(s, way);
  if (rung) return rung;
  let over = false;
  let under = false;
  for (const w of people) {
    if (w.far > 6 || w.aloft || lying(w)) continue;
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    const up = middle(w) - s.y;
    if (d < 1.7 && up > 1.75 && up < 4.5) over = true;
    if (d < 0.75 && up < 0.2 && up > -2.2) under = true;
  }
  if (under && way === null) return 'dair';
  if (over && (way === null || s.keys.has('Space'))) return 'uair';
  if (way !== null) return Math.cos(wrap(way - s.facing)) < -0.3 ? 'bair' : 'fair';
  return s.keys.has('Space') ? 'uair' : 'nair';
}

/** And the third of three, on the ground: round and round on your way at them, down round their ankles if you're
    holding away, or the kick */
function third(s: PlayerState): Blow {
  // (somebody lying there: it's a foot down on them, whatever you're holding)
  const at = pickOut(s, BLOWS.kick, null);
  if (at && heaped(at)) return 'kick';
  // (back and forward, for the ball: it isn't the kick that wants it)
  if (waving()) return 'kick';
  const way = holding(s);
  if (way === null) return 'kick';
  const k = Math.cos(wrap(way - brawl.face));
  return k > 0.5 ? 'whirl' : k < -0.5 ? 'sweep' : 'kick';
}

/** Still not over the third of three */
const reelingYet = (w: Person | null) => w?.react === Act.Stagger && !!w.rocked?.reels;
/** How near you like to be for it (m): not so near to somebody who's folded over, with their head out in front of them */
const nearTo = (m: Moves) => (brawl.ground ? (m.send ? STOOD_OVER[1] : STOOD_OVER[0]) : m.near - (brawl.real ? (m.send ? 0.06 : CLOSER) : 0) + (reelingYet(brawl.at) ? 0.24 : 0));
/** and to somebody lying on the ground: stood over them to hit them, and nearer still to tread on them (m, from the middle of them) */
const STOOD_OVER = [0.62, 0.5];
/** What a foot down on them sends them off at, once they've had enough: not far, and up off the grass (m/s) */
const TRODDEN: [number, number] = [1.4, 5.2];

function begin(s: PlayerState, blow: Blow) {
  const m = BLOWS[blow];
  const way = m.behind ? s.facing + Math.PI : m.air ? holding(s) : null;
  const at = blow === 'kame' ? null : isRung(blow) ? overhead(s, -1, brawl.at) : pickOut(s, m, way);
  // (from outside: in your own eyes there's no bending over them to see)
  const ground = !!at && heaped(at) && !brawl.real && grounds(blow);
  Object.assign(brawl, { on: true, blow, t: 0, n: brawl.n + 1, since: 0, kept: false, at, round: 0, leapt: false, ground });
  const to = at ? Math.atan2(-(at.x - s.x), -(at.z - s.z)) : 0;
  const d = at ? Math.hypot(at.x - s.x, at.z - s.z) : 0;
  // (right on top of them there's no telling which way they are)
  brawl.face = !at || d < 0.3 ? (m.behind ? s.facing : (way ?? (m.air ? s.facing : s.yaw))) : m.behind ? to + Math.PI : to;
  // (following up on the third, you'll go a bit further for them)
  brawl.most = m.most + (reelingYet(at) ? 0.4 : 0);
  brawl.dash = at ? Math.max(-0.12, Math.min(brawl.most, d - nearTo(m))) : m.step;
  struck.clear();
  thumped = false;
  if (at && !m.air && blow !== 'hado') reads(at, s, isRush(blow));
  if (isRung(blow)) {
    if (at) brawl.face = kickOff(s, at);
    brawl.idle = 0;
    sfx('rung', s.x, s.y + 1, s.z, ladder.n);
    return;
  }
  if (blow === 'kame') {
    brawl.face = s.yaw;
    brawl.idle = 0;
    gather(s.yaw, s.pitch);
    return;
  }
  if (m.air) {
    brawl.idle++;
    reachFor(s, m, at);
  }
  if (blow === 'hado') sfx('hadoGather', s.x, s.y + 1, s.z, 1);
  else sfx('swing', s.x, s.y + 1.3, s.z, isRush(blow) ? 0.42 : blow === 'jab' ? 0.6 : blow === 'cross' || m.more ? 0.8 : 1.2);
}

/** Thrown in the air: you go to them for it, up or down as well as along, as far as a body could */
function reachFor(s: PlayerState, m: Moves, at: Person | null) {
  const T = (m.hit[0] + m.hit[1]) / 2;
  const [fx, fz] = [-Math.sin(brawl.face), -Math.cos(brawl.face)];
  if (!at) {
    // (nobody there: a bit of go in it, all the same)
    if (m.wide > 0 && !m.behind) {
      const more = Math.max(0, 5 - (fx * s.vx + fz * s.vz));
      s.vx += fx * more;
      s.vz += fz * more;
    }
    if (!s.jet.equipped && brawl.idle < 2) s.vy = Math.max(s.vy, 1.4);
    return;
  }
  const b = at.limp?.doll.bodies[0];
  const [vx, vy, vz] = b ? [b.vx, b.vy, b.vz] : [0, 0, 0];
  const x = at.x + vx * T;
  const z = at.z + vz * T;
  const d = Math.hypot(x - s.x, z - s.z) || 1e-3;
  const aloft = at.hop > 0.4;
  // (up under them; or if they're on the ground, not on top of them)
  const go = Math.max(-3, Math.min(8, (d - (aloft ? m.near : Math.max(m.near, m.send![1] < 0 ? 0 : 0.8))) / T));
  s.vx = ((x - s.x) / d) * go;
  s.vz = ((z - s.z) / d) * go;
  const rise = middle(at) + (aloft ? vy * T - 0.5 * 9.81 * T * T : 0) - (s.y + m.high);
  const fall = 0.5 * G * HANG * T;
  if (aloft) s.vy = Math.max(-7, Math.min(8 * left(), rise / T + fall));
  // (at somebody who's stood there: down to where it'll get them in the head)
  else if (m.send![1] > 0) s.vy = Math.max(-4.5, Math.min(3, (at.y + 1.4 * at.look.size - Math.min(m.high, 1.05) - s.y) / T + fall));
}
/** What you fall at (m/s²: CampusScene.tsx's) */
const G = 20;

/** It's sunk in: off they go */
function send({ w, vx, vz, up, at }: Off) {
  if (w.limp) shove(w, vx, up, vz);
  else knockPerson(w, vx, vz, true, false, 'kick', up, at);
  if (up > 0 && !at) brawl.flying.push({ w, t: 0 });
  if (brawl.flying.length > 6) brawl.flying.shift();
}

/** Everything slows as it lands */
function slowFor([rate, time]: [number, number]) {
  // (in your own eyes it only sticks a moment)
  if (brawl.real) [rate, time] = [0.55, Math.min(time, 0.022)];
  brawl.slow = Math.min(brawl.hold > 0 ? brawl.slow : 1, rate);
  brawl.hold = Math.max(brawl.hold, time);
}

/** What going up and up is called, by how many it's been */
const CLIMB: readonly [number, string][] = [[20, 'Leaving orbit'], [13, 'Is that a plane?'], [8, 'Stairway'], [3, 'Sky ladder']];

/** What a flurry's called, by how long it's been going on */
const FLURRY: readonly [number, string][] = [[100, 'Is anyone counting?'], [60, 'Unstoppable'], [30, 'Relentless'], [0, 'Flurry']];

/** Another one's landed: on with the count, or from one again */
function tally(m: Moves) {
  const b = brawl;
  b.count = b.last < GOING ? b.count + 1 : 1;
  if (b.count === 1) b.called = '';
  const going = isRung(b.blow) && b.blow !== 'meteor' && CLIMB.find(([n]) => ladder.n >= n);
  if (going) b.called = going[1];
  else if (m.name) b.called = m.name;
  else if (b.rush > 2) b.called = FLURRY.find(([n]) => b.count >= n)![1];
  b.last = b.idle = 0;
  b.version++;
  listeners.forEach((f) => f());
}
/** Said out loud, up where it's counted */
function say(what: string) {
  brawl.called = what;
  brawl.version++;
  listeners.forEach((f) => f());
}
const listeners = new Set<() => void>();
/** For whoever says how many it's been (BrawlHud.tsx) */
export function subscribeBrawl(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

function land(s: PlayerState, w: Person) {
  const { blow } = brawl;
  const m = BLOWS[blow];
  const rush = isRush(blow);
  const fist = rush || blow === 'jab' || blow === 'cross';
  // (one that goes round and round only sends them off the last time)
  const last = brawl.round === (m.more?.length ?? 0);
  const { real } = brawl;
  let big = !!m.send && last;
  // (the third of three: they're rocked by it, and it's on to the next, unless that's them had enough)
  let reeling = false;
  const sign = m.behind ? -1 : 1;
  const fx = -Math.sin(brawl.face) * sign;
  const fz = -Math.cos(brawl.face) * sign;
  struck.add(w);
  const aloft = w.hop > 0.35 || !!w.limp;
  // (lying there in a heap)
  const prone = !!w.limp && w.hop < 0.35;
  // off the way it was thrown, and a bit the way they were from you (all of it, if it was thrown all round)
  const d = Math.hypot(w.x - s.x, w.z - s.z) || 1;
  const out = m.wide < 0 && d > 0.25 ? 2.4 : 0.6;
  let dx = fx + ((w.x - s.x) / d) * out;
  let dz = fz + ((w.z - s.z) / d) * out;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const y = prone ? w.y + w.hop + 0.25 : m.air || aloft ? Math.max(w.y + w.hop + 0.2, Math.min(w.y + w.hop + 1.6 * w.look.size, s.y + m.high)) : w.y + w.hop + (w.kind === 'sit' ? 0.75 : m.high * w.look.size);
  if (big && m.third && w.kind !== 'sit') {
    // (nor are they, with nothing left after it)
    big = enough(w, blow) || healthOf(w) <= TAKES_OUT[blow] * through(w);
    reeling = !big;
  }
  const hit: Hit = { x: w.x - dx * 0.2, y, z: w.z - dz * 0.2, dx, dz, power: big ? 1 : reeling ? 0.75 : blow === 'cross' || blow === 'spun' ? 0.5 : rush ? 0.22 : 0.3, dull: false, first: struck.size === 1, small: rush && blow !== 'spun' };
  if (real && (fist || blow === 'rise' || blow === 'finish')) faceOf(w, s.x, s.z, !fist || blow === 'chinL', hit);
  brawl.hits.push(hit);
  if (rush) {
    // (over and over: it only catches)
    brawl.slow = Math.min(brawl.hold > 0 ? brawl.slow : 1, m.slow[0]);
    brawl.hold = Math.max(brawl.hold, m.slow[1]);
  } else slowFor(big || reeling || !m.send ? m.slow : [0.35, 0.03]);
  if (fist && !w.limp && covers(w)) {
    // off their arms: they saw it coming
    hit.dull = true;
    // (and there's an end to that: back to the start, and a moment before you can; a click's kept till then)
    Object.assign(brawl, { step: 0, up: false, open: OPEN });
    w.scrap!.vx += dx * 0.9;
    w.scrap!.vz += dz * 0.9;
    sfx('bump', w.x, y, w.z, 0.9);
    return;
  }
  const wide = isOpen(w);
  const done = hurt(w, TAKES_OUT[blow] * through(w), rush);
  // (they left themselves open to it)
  tally(wide && fist && !rush ? { ...m, name: 'Counter' } : brawl.ground && m.send ? { ...m, name: 'Stomp' } : m);
  // (the flurry's for as long as you like: it isn't what puts them down)
  if (fist && !rush && w.kind !== 'sit') big = (enough(w, blow) || done) && real && !aloft;
  // (up there, it keeps the both of you up, a bit less each time)
  const tired = left();
  if (real) {
    if (blow === 'dair' && s.airborne) s.vy = Math.max(s.vy, 2.4);
    // (that's stopped you: you don't come down on top of them)
    else if (m.air) {
      s.vx = -dx * 0.8;
      s.vz = -dz * 0.8;
    }
  } else if (s.airborne && !s.jet.equipped) {
    brawl.aloft++;
    brawl.float = FLOAT;
    if (blow !== 'rise' && blow !== 'whirl') s.vy = Math.max(s.vy, (blow === 'dair' ? 6 : LIFT) * tired);
  }
  if (big) {
    taken.delete(w);
    const [v, up, at] = real ? REALLY[blow] : brawl.ground && prone ? TRODDEN : m.send!;
    // (however fast you were going, on top)
    const run = Math.max(0, s.vx * dx + s.vz * dz) * 0.4;
    if (!w.limp) punchPerson(w, dx * 0.6, dz * 0.6, 1, 1);
    // (one put down is one put down, however many it took up there)
    hitScrap(w, !aloft);
    // (from up there, it's into the ground they go)
    if (s.airborne) w.driven = true;
    // (down onto the ground from on it is only down)
    off.push({ w, vx: dx * (v + (up > 7.5 ? 0 : run)), vz: dz * (v + (up > 7.5 ? 0 : run)), up: up > 0 ? up * (aloft ? tired : 1) : aloft || real ? up : 1.2, at });
    sfx(real ? 'punch' : 'smash', w.x, y, w.z, real ? 1.3 : 1);
    if (real) sfx('bump', w.x, y, w.z, 1);
    cryOut(w, 9);
    brawl.nodV += real ? -0.5 : up < 0 ? -1 : 1.1;
    if (!real) brawl.punch = 1;
  } else if (prone) {
    // (where they lie: it jolts them along the ground a bit, and they're not up while you're at it)
    const j = rush ? (blow === 'spun' ? 1 : 0.6) : blow === 'jab' ? 0.8 : blow === 'cross' ? 1.2 : 1.8;
    // (driven down into them, it's into the ground more than along it)
    const [k, along] = [real ? 0.6 : 1, brawl.ground ? 0.5 : 1.5];
    off.push({ w, vx: dx * j * along * k, vz: dz * j * along * k, up: j * (brawl.ground ? 1.1 : 1.5) * k });
    sfx('punch', w.x, y, w.z, rush ? 0.55 : blow === 'jab' ? 0.7 : 0.9);
  } else if (aloft) {
    // (caught in it, and carried along)
    off.push({ w, vx: s.vx * 0.9 + dx * 0.8, vz: s.vz * 0.9 + dz * 0.8, up: 3.4 * tired });
    sfx('punch', w.x, y, w.z, 0.9);
  } else {
    const v = (reeling ? m.third![0] : rush ? (blow === 'spun' ? 1.1 : 0.55) : blow === 'jab' ? 1.3 : blow === 'cross' ? 2.3 : 1.1) * (real ? 0.65 : 1);
    // (one of theirs is on its way, and it'll take more than that)
    const trade = fist && setOnIt(w);
    // (going along with it, in one that keeps going)
    // (nor out of reach of the rest of it)
    const by = m.more && real ? 0.25 : 1;
    // (driven back ahead of it, and by the last of it not so far that that's an end to it)
    const carried = !m.leap ? 0 : reeling ? CARRIED * 0.35 : CARRIED;
    if (!trade) punchPerson(w, dx * v * by + s.vx * carried, dz * v * by + s.vz * carried, (fist ? ARM[blow] === 1 : brawl.round % 2) ? -1 : 1, blow === 'jab' || (rush && blow !== 'spun') ? 0.65 : 1, reeling ? m.third![1] : 0, blow === 'sweep', blow === 'ribL' || blow === 'ribR');
    if (!trade) hitScrap(w, false);
    sfx(reeling && !real ? 'smash' : 'punch', w.x, y, w.z, reeling ? (real ? 1.2 : 0.6) : rush ? 0.55 : blow === 'jab' ? 0.7 : 1);
    if (rush ? brawl.rush % 7 === 0 : blow !== 'jab') cryOut(w, 4);
    if (!rush || brawl.rush < TIRED_OF_IT) hangBack(reeling);
    if (reeling) {
      brawl.nodV += real ? -0.3 : 0.6;
      if (!real) brawl.punch = Math.max(brawl.punch, 0.55);
    } else brawl.tiltV += (ARM[blow] === 0 ? -0.22 : 0.34) * (rush ? 0.3 : 1);
  }
}

/** Going up through them: the first of it, on the way through, or (`last`) as you're out over the top */
function goThrough(w: Person, last: boolean) {
  const { blow } = brawl;
  if (!isRung(blow) || !w.limp) return;
  const m = BLOWS[blow];
  const heel = blow === 'meteor';
  const y = w.y + w.hop + 0.2;
  struck.add(w);
  brawl.landed++;
  tally(m);
  // (up the way you're going, or down it; and nothing to see for the ones in the middle of it, there's so many)
  const [dx, dz] = [-Math.sin(brawl.face), -Math.cos(brawl.face)];
  // (it's the heel that ends it, or the ground)
  hurt(w, TAKES_OUT[blow] * through(w), !heel);
  if (last) brawl.hits.push({ x: w.x, y: heel ? y + 0.3 : y, z: w.z, dx, dz, power: heel ? 0.8 : 0.3, dull: false, first: true, small: !heel });
  if (last) {
    slowFor(m.slow);
    sendOn(w, blow);
    w.driven = true;
    brawl.nodV += heel ? -1 : 0.2;
    if (heel) brawl.punch = Math.max(brawl.punch, 0.7);
    brawl.float = FLOAT;
    if (heel || ladder.n % 4 === 1) cryOut(w, 9);
  }
  sfx(heel ? 'smash' : 'punch', w.x, y, w.z, heel ? 1 : last ? 0.8 : 0.5);
}

/** Thrown at somebody, or near enough: the way they are, if that's only a hair off it (rad, m) */
function inLine(s: PlayerState, face: number): number {
  let best = face;
  let least = 0.13;
  for (const w of people) {
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    if (w.far > 22 || d < 1 || w.aloft || floored(w)) continue;
    const to = Math.atan2(-(w.x - s.x), -(w.z - s.z));
    const off = Math.abs(wrap(to - face));
    if (off < least) [least, best] = [off, to];
  }
  return best;
}

/** Caught by the ball, or near where it's gone off (hado.ts): `k` how much of it (0 … 1) */
function blasted(w: Person, dx: number, dz: number, k: number, power: number) {
  const aloft = w.hop > 0.35 || !!w.limp;
  tally(BLOWS.hado);
  hurt(w, TAKES_OUT.hado * k * (1 + power));
  taken.delete(w);
  if (!w.limp) punchPerson(w, dx * 0.6, dz * 0.6, 1, 1);
  hitScrap(w, !aloft);
  const [v, up, at] = brawl.real ? REALLY.hado : [12.5, 6.8, undefined];
  const f = k * (0.85 + 0.35 * power);
  send({ w, vx: dx * v * f, vz: dz * v * f, up: up * (0.6 + 0.4 * f), at });
  cryOut(w, 9);
}

/** Somebody in the beam (kame.ts): `much` more of it */
function burnt(w: Person, much: number, first: boolean) {
  hurt(w, much);
  const { dx, dy, dz } = kame;
  if (first) {
    taken.delete(w);
    w.driven = false;
    cryOut(w, 9);
    tally(BLOWS.kame);
    if (standing(w)) {
      punchPerson(w, dx, dz, 1, 1);
      hitScrap(w, true);
      send({ w, vx: dx * 11, vz: dz * 11, up: Math.max(2.4, dy * 11 + 2.5) });
      return;
    }
  }
  // (along with it, and up off the ground if it's going along that)
  carry(w, dx * 14, dy * 14 + (dy > -0.25 ? 1.2 : 0), dz * 14, 0.16);
}

/** What's to come after this one, if there's anything kept (for the body to be on its way to it already) */
export function upNext(s: PlayerState): Blow | null {
  const b = brawl;
  // (not till this one's got there: in the flurry, as it does, so there's always the one arm going out as the other comes back)
  const quick = isRush(b.blow);
  const { hit } = BLOWS[b.blow];
  if (!b.on || b.t < (quick ? hit[0] + 0.02 : hit[1] + 0.03)) return null;
  if (b.ball) return 'hado';
  if (b.ends) return 'finish';
  if (isRung(b.blow) && s.airborne) return b.t > 0.34 && b.kept ? rungFor(s, holding(s)) : null;
  if (b.held > HELD && (quick || b.blow === 'jab' || b.blow === 'cross')) return nextRush();
  if (!b.kept || s.airborne || b.up) return null;
  return b.blow === 'jab' ? 'cross' : b.blow === 'cross' ? third(s) : null;
}

/** Whoever it reaches, now. A fist finds one of them; a kick, all there are */
function reachOut(s: PlayerState) {
  const { blow } = brawl;
  const m = BLOWS[blow];
  // (it's the ball that does)
  if (blow === 'hado' || blow === 'kame') return;
  const big = !!m.send;
  const sign = m.behind ? -1 : 1;
  const fx = -Math.sin(brawl.face) * sign;
  const fz = -Math.cos(brawl.face) * sign;
  let one: Person | null = null;
  let near = Infinity;
  for (const w of people) {
    if (struck.has(w) || w.far > 12 || w.aloft || slipped(w)) continue;
    // (thrown down at somebody lying there, it's only them it's for)
    if (brawl.ground && !heaped(w)) continue;
    // (as high as it is: on the ground, whoever's on it too)
    if (m.air || s.airborne ? Math.abs(middle(w) - (s.y + m.high)) > (m.tall ?? 1.4) : !hittable(w, s.y)) continue;
    // (down on the ground they're left alone, unless it's a ragdoll that's down there: that's hit for as long as you like)
    // (in your own eyes nobody's juggled: on their way down it's only a kick that gets them, as it ever was)
    if (floored(w) && (!loose(w) || (brawl.real && !big && w.hop >= 0.35))) continue;
    const dx = w.x - s.x;
    const dz = w.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d > m.reach + 0.27 * w.look.size * w.look.girth) continue;
    if (d > 0.35 && (dx * fx + dz * fz) / d < m.wide) continue;
    if (big) land(s, w);
    else if (d < near) {
      near = d;
      one = w;
    }
  }
  if (one && !struck.size) land(s, one);
  if (struck.size || thumped || m.wide < 0) return;
  // nobody there: a wall's a wall, and a car's a car
  const hx = s.x + fx * (m.reach - 0.25);
  const hz = s.z + fz * (m.reach - 0.25);
  const hy = s.y + m.high;
  const car = carAt(hx, hz, 0.1, s.y);
  if (!car && !solidAt(hx, hy, hz)) return;
  thumped = true;
  slowFor([0.35, m.slow[1] * 0.6]);
  brawl.hits.push({ x: hx - fx * 0.15, y: car ? s.y + 0.8 : hy, z: hz - fz * 0.15, dx: -fx, dz: -fz, power: big ? 0.6 : 0.2, dull: true, first: true });
  if (car) {
    sfx('carHit', hx, s.y + 0.8, hz, big ? 0.7 : 0.35);
    if (big) hurtCar(car, 2.5, hx, hz);
  } else sfx('bump', hx, hy, hz, 1);
}

/**
 * One of theirs has reached you, going (dx, dz). A punch rocks you, and
 * whatever you were in the middle of is off; a kick (true's returned) puts you
 * off your feet, which is the caller's to do. False: it hasn't, you'd only just been hit.
 */
export function hitYou(s: PlayerState, blow: Blow, dx: number, dz: number): boolean {
  const h = brawl.hurt;
  if (h.t < SPARED || missed()) return false;
  const big = !!BLOWS[blow].send;
  brawl.hits.push({ x: s.x - dx * 0.2, y: s.y + (big ? 1.15 : 1.5), z: s.z - dz * 0.2, dx, dz, power: big ? 1 : blow === 'cross' ? 0.5 : 0.3, dull: false, first: true });
  const light = blow === 'jab' || isRush(blow);
  sfx(big ? 'smash' : 'punch', s.x, s.y + 1.4, s.z, light ? 0.7 : 1);
  const v = light ? 1.6 : 2.6;
  Object.assign(h, { t: 0, blow: blow === 'cross' ? 'cross' : 'jab', side: blow === 'cross' ? -1 : 1, vx: dx * v, vz: dz * v });
  Object.assign(brawl, { on: false, since: 0, step: 0, kept: false, up: false, asked: false, rush: 0, ends: false, ball: false });
  hado.charge = 0;
  endKame();
  // (still facing it)
  brawl.face = Math.atan2(dx, dz);
  slowFor(blow === 'cross' ? [0.35, 0.04] : [0.45, 0.03]);
  brawl.nodV += blow === 'jab' ? 0.5 : 0.8;
  brawl.tiltV += h.side * (blow === 'jab' ? 0.35 : 0.6);
  return true;
}

/** A view's give, let go of like a door on a closer */
const give = (x: number, v: number, dt: number): [number, number] => {
  const w = 13;
  const e = Math.exp(-w * dt);
  const j = v + w * x;
  return [(x + j * dt) * e, (v - w * j * dt) * e];
};

/** Off the ground with it, and going at them */
function drive(s: PlayerState, m: Moves) {
  const v = m.leap![2] * (brawl.real ? 0.2 : 1);
  s.vx = -Math.sin(brawl.face) * v;
  s.vz = -Math.cos(brawl.face) * v;
}

/** On by dt. `able`: on your feet (or in the air), and nothing else going on */
export function stepBrawl(s: PlayerState, dt: number, able: boolean) {
  const b = brawl;
  b.punch *= Math.exp(-dt * 7);
  [b.nod, b.nodV] = give(b.nod, b.nodV, dt);
  [b.tilt, b.tiltV] = give(b.tilt, b.tiltV, dt);
  for (let i = b.flying.length - 1; i >= 0; i--) if ((b.flying[i].t += dt) > 1.1) b.flying.splice(i, 1);
  // how fast it's all going: down in a couple of frames, and up again in a few more
  b.hold -= dt;
  const to = b.hold > 0 ? b.slow : 1;
  b.rate += (to - b.rate) * (1 - Math.exp(-dt * (to < b.rate ? 60 : 20)));
  if (b.hold <= 0 && b.rate > 0.4 && off.length) {
    off.forEach(send);
    off.length = 0;
  }
  // (the dodge is yours: it's only them it all slows down for)
  stepDodge(dt);
  stepScraps(s, dt * b.rate * paceOfThem(), able);
  clock += dt;
  stepHado(dt, blasted);
  // (whatever's put a stop to it)
  if (kame.phase !== 'off' && !(b.on && b.blow === 'kame')) {
    if (kame.phase === 'gather') endKame();
    else kame.phase = 'off';
  }
  fadeKame(dt);
  const down = stepLadder(s, dt);
  if (down) {
    // (all that way: you'd hear it)
    b.hits.push({ x: down.x, y: down.y + 0.3, z: down.z, dx: 0, dz: 0, power: 0.5, dull: false, first: true });
    sfx('smash', down.x, down.y, down.z, 1);
  }
  // (your shoulders going into it, and back)
  const fist = b.on && ARM[b.blow] !== undefined && b.blow !== 'rise';
  if (fist) b.side = ARM[b.blow] === 0 ? -1 : 1;
  const into = fist && b.t > BLOWS[b.blow].hit[0] * 0.25 && b.t < BLOWS[b.blow].hit[1] + 0.03;
  const low = b.on && ((b.blow === 'sweep' && b.t < 0.5) || (b.blow === 'rise' && b.t < 0.09));
  b.duck += ((low ? 1 : 0) - b.duck) * Math.min(1, dt * (low ? 13 : 8));
  b.put += ((into ? 1 : 0) - b.put) * Math.min(1, dt * (into ? 16 : 9));
  b.hurt.t += dt;
  b.open = Math.max(0, b.open - dt);
  if (dodge.asked && ((wants += dt) > KEPT || s.airborne)) dodge.asked = false;
  if (!able) {
    if (b.on || b.asked || b.since < 9 || off.length) endBrawl();
    return;
  }
  b.float = s.airborne ? Math.max(0, b.float - dt) : 0;
  if (!s.airborne && !(b.on && b.leapt)) b.aloft = b.idle = 0;
  if ((b.last += dt) > GOING) b.count = 0;
  const pressed = s.keys.has('Mouse0') || s.keys.has('KeyF');
  b.held = pressed && b.mine ? b.held + dt : 0;
  if (!pressed) b.mine = b.high = false;
  watchWave(+(s.keys.has('KeyW') || s.keys.has('ArrowUp')) - +(s.keys.has('KeyS') || s.keys.has('ArrowDown')) - s.joy.y, dt);
  const next = () => {
    const blow = s.airborne ? aerial(s) : b.ball ? 'hado' : b.up ? 'rise' : b.step === 2 ? third(s) : COMBO[b.step];
    begin(s, blow);
    // (it's been this long coming, while there was no telling whether it'd be let go of)
    if (BLOWS[blow].air && !isRung(blow)) b.t = Math.max(0, Math.min(b.waited, BLOWS[blow].hit[0] - 0.035));
    b.up = b.ball = b.ends = b.linked = false;
    b.rush = b.waited = 0;
    b.pace = 1;
    b.step = blow === 'jab' ? 1 : blow === 'cross' ? 2 : 0;
  };
  // jumping, with somebody just hit: that's the way up, and them with you
  if (s.jump && !s.airborne && !s.jet.equipped && b.landed > 0 && (b.on ? b.blow !== 'rise' : b.since < LINK) && !dazed()) {
    s.jump = false;
    b.asked = b.up = true;
  }
  // out of the way: out of the middle of anything but the moment it lands
  if (dodge.asked && !dazed()) {
    const q = b.on ? BLOWS[b.blow] : null;
    if (!q || b.t < q.hit[0] - 0.02 || b.t > lastOf(b.blow) || b.rush) {
      const foe = scraps.reduce<Person | null>((a, w) => (w.scrap?.angry && w.far < 5 && (!a || w.far < a.far) ? w : a), null);
      const face = foe ? Math.atan2(-(foe.x - s.x), -(foe.z - s.z)) : b.on || b.since < LINK ? b.face : s.facing;
      if (startDodge(s, holding(s), face)) {
        dodge.asked = false;
        Object.assign(b, { on: false, face, since: 0, step: 0, kept: false, up: false, ends: false, ball: false, rush: 0, pace: 1, held: 0, mine: false, open: 0, n: b.n + 1 });
        hado.charge = 0;
        if (b.real) b.tiltV += dodge.way === 'left' ? 0.35 : dodge.way === 'right' ? -0.35 : 0;
      }
    }
  }
  // (whenever it's clicked, it's thrown: now, or as soon as it can be)
  if (b.asked && !dazed() && dodge.t > 0.2) {
    b.asked = false;
    b.kept = b.mine = true;
    b.linked = links(s);
    b.high = s.airborne && !b.linked;
    b.waited = 0;
    if (!s.airborne && !b.up && waved()) b.ball = true;
  }
  // held on to: it's one after another after another
  const rushing = pressed && b.held > HELD && !s.airborne && b.open <= 0 && !dazed() && !b.ball && !b.up;
  const rush = () => {
    b.ends = b.kept = false;
    b.pace = 1 + QUICKER * Math.min(1, b.rush / WARMS);
    begin(s, nextRush());
    b.rush++;
    b.step = 0;
  };
  if (!b.on && rushing) rush();
  // pressed up there: let go of, it's a blow; held on to, it's both hands and everything you've got. Till it's one or the other, you wait to see
  const calls = pressed && b.high && s.airborne && !dazed() && !s.jet.equipped && !(b.on && b.blow === 'kame') && height(s) > 0.12;
  const unsure = calls && b.kept && b.held <= TAP;
  if (unsure && !b.on) {
    b.waited += dt;
    // (you've stopped falling already)
    s.vy = Math.max(s.vy, -0.5);
  }
  if (calls && b.held > TAP && (!b.on || b.t > lastOf(b.blow))) {
    begin(s, 'kame');
    // (the once: it's to be let go of, and pressed again, for another)
    Object.assign(b, { kept: false, high: false, rush: 0, pace: 1, step: 0 });
  }
  // (and let go of, there's the one that it was all leading up to: or the ball, if that's what you've asked for)
  if (!pressed && b.rush && b.on && isRush(b.blow) && !b.ends) {
    if (b.rush >= ENOUGH) {
      b.ends = true;
      b.ball ||= waved();
    } else b.rush = 0;
  }
  if (!b.on && b.kept && b.open <= 0 && !unsure) next();
  if (!b.on) {
    if ((b.since += dt) > LINK) b.step = b.landed = 0;
    b.rush = 0;
    b.pace = 1;
    return;
  }
  const m = BLOWS[b.blow];
  const was = b.t;
  b.t += dt * b.rate * b.pace;
  if (isRung(b.blow)) {
    const way = holding(s);
    const g = dt * b.rate;
    const t = b.at && s.airborne ? climb(s, b.at, b.blow, b.t, g, way === null ? 0 : -Math.sin(way), way === null ? 0 : -Math.cos(way)) : null;
    // (nobody there any more, or something over your head)
    if (t === null) {
      if (ladder.bumped && b.t < m.next) sfx('bump', s.x, s.y + 1.9, s.z, 1);
      b.t = Math.max(b.t, m.next);
    }
    else b.t = t;
  }
  if (b.blow === 'hado') {
    // gathering it; held on to, it grows, and then waits till you've somewhere to send it; and away it goes, the way you're looking by then
    if (was < m.hit[0]) b.face += wrap(s.yaw - b.face) * Math.min(1, dt * 14);
    Object.assign(hado, { x: s.x - Math.sin(b.face) * 0.95, y: s.y + (b.real ? 1.34 : 1.14), z: s.z - Math.cos(b.face) * 0.95 });
    if (was < GATHERED && b.t >= GATHERED && pressed) b.t = GATHERED - 1e-4;
    if (b.t < GATHERED) hado.charge = b.t < GATHERED - 0.01 ? Math.max(hado.charge, 0.3 * (b.t / GATHERED)) : Math.min(1, hado.charge + (0.7 * dt) / GROWS);
    if (was < m.hit[0] && b.t >= m.hit[0]) {
      const power = Math.max(0, (hado.charge - 0.3) / 0.7);
      // (level, from behind you; and where you're looking, in your own eyes)
      letGo(hado.x, hado.y, hado.z, inLine(s, b.face), b.real ? Math.max(-0.7, Math.min(0.7, s.pitch)) : 0, power);
      b.nodV += b.real ? 0.4 : 0.8;
      if (!b.real) b.punch = 0.6 + 0.4 * power;
    }
  } else if (hado.charge) hado.charge = 0;
  if (b.blow === 'kame') {
    const g = dt * b.rate;
    b.face += wrap(s.yaw - b.face) * (1 - Math.exp(-g * (kame.phase === 'fire' ? 7 : 14)));
    // (hung there over nothing: a hair higher, all the while; and pushed back by it)
    const back = kame.phase === 'fire' ? 1.1 + 1.9 * kame.power : 0;
    const e = Math.exp(-g * 7);
    s.vx = -kame.dx * back + (s.vx + kame.dx * back) * e;
    s.vz = -kame.dz * back + (s.vz + kame.dz * back) * e;
    s.vy = 0.14 - kame.dy * back * 0.4 + (s.vy - 0.14 + kame.dy * back * 0.4) * e;
    const [hx, hz] = [Math.sin(b.face), Math.cos(b.face)];
    if (b.t < PUSHED) Object.assign(kame, { x: s.x - hx * 0.1, y: s.y + 1.05, z: s.z - hz * 0.1 });
    if (kame.phase === 'gather') {
      const word = gathering(g, s.yaw, s.pitch);
      if (word) say(word);
      // held on to: and let go of, or it's more than you can hold
      if (was < CUPPED && b.t >= CUPPED && ((pressed && kame.t < FILLS + HOLDS) || kame.t < 0.4)) b.t = CUPPED - 1e-4;
      if (b.t >= m.hit[0]) {
        Object.assign(kame, { x: s.x + kame.dx * 0.75, y: s.y + 1.3 + kame.dy * 0.75, z: s.z + kame.dz * 0.75 });
        release();
        say('Kamehameha!');
        b.nodV += 0.9;
      }
    } else if (kame.phase === 'fire') {
      if (firing(g, s.yaw, s.pitch, burnt)) b.t = Math.min(b.t, PUSHED);
      b.last = 0;
    }
  }
  // (still turning to them as you step in)
  if (b.at && b.blow !== 'hado' && !isRung(b.blow) && b.t < m.hit[0] && Math.hypot(b.at.x - s.x, b.at.z - s.z) > 0.3) b.face += wrap(Math.atan2(-(b.at.x - s.x), -(b.at.z - s.z)) + (m.behind ? Math.PI : 0) - b.face) * Math.min(1, dt * 14);
  // (and going after them, if they're still on their way back from the last one: or it'd fall short)
  const u = b.t / stepTime(m);
  if (b.at && !m.air && !b.leapt && u < 0.65 && b.dash > 0) b.dash = Math.max(b.dash, Math.min(b.most, (Math.hypot(b.at.x - s.x, b.at.z - s.z) - nearTo(m)) / (1 - strode(u))));
  if (m.leap && !b.leapt && b.t >= m.leap[0]) {
    // up off the ground with it
    b.leapt = true;
    Object.assign(s, { airborne: true, vy: b.real ? Math.min(m.leap[1], b.blow === 'whirl' ? 2.3 : 3.3) : m.leap[1] });
    drive(s, m);
    sfx('jump', s.x, s.y, s.z, 1);
  }
  spans(m).forEach(([from, till], k) => {
    if (b.t < from || was >= till) return;
    if (k !== b.round) {
      // round again, and it can get the same ones again
      b.round = k;
      struck.clear();
      // (and on at them, having been brought up short by the last)
      if (b.leapt) drive(s, m);
      if (!isRung(b.blow)) sfx('swing', s.x, s.y + 1, s.z, 0.8);
    }
    if (isRung(b.blow)) {
      if (b.at && !struck.size) goThrough(b.at, k === (m.more?.length ?? 0));
      return;
    }
    const n = struck.size;
    reachOut(s);
    if (struck.size > n) b.landed++;
  });
  // down again, one thrown in the air's over
  if ((m.air || b.leapt) && !s.airborne && b.t > 0.05) b.t = Math.max(b.t, m.len);
  // (and out of the one that goes round and round, once you're down: from up there it'd be something else)
  if (b.ball && b.blow !== 'hado' && b.t >= m.hit[0] + 0.02 && !s.airborne) next();
  else if (rushing && ARM[b.blow] !== undefined && b.blow !== 'rise' && b.blow !== 'finish' && b.t >= m.next) rush();
  else if (b.ends && b.t >= m.next) {
    begin(s, 'finish');
    Object.assign(b, { ends: false, kept: false, rush: 0, pace: 1, step: 0 });
  } else if (b.kept && b.t >= m.next && b.open <= 0 && !unsure && !(m.third && s.airborne)) next();
  else if (b.t >= m.len) {
    b.on = false;
    b.since = 0;
  }
}

/** How much of the ground's pull there is on you: hanging there, throwing one, or just after one's landed */
export const pull = () => (brawl.on && (isRung(brawl.blow) || brawl.blow === 'kame') ? 0 : brawl.idle > 1 ? 1 : 1 - (brawl.on && (BLOWS[brawl.blow].air || brawl.leapt) ? 1 - HANG : brawl.float > 0 ? 0.5 : 0) * left() * (brawl.real && brawl.blow !== 'whirl' ? 0.35 : 1));

/** With your hands up: throwing one, only just done, or somebody's squared up to you */
export const squaredUp = (wary: boolean) => brawl.on || dodge.t < 0.7 || brawl.hurt.t < 0.6 || brawl.since < (wary ? WARY : LINK);

/** A step's speed, `u` of the way (0 … 1) through it: from nothing, and back to nothing */
const stride = (u: number) => (u <= 0 || u >= 1 ? 0 : 30 * u * u * (1 - u) * (1 - u));
/** how much of it's done by then */
const strode = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u));
/** and how long the step in takes (s) */
const stepTime = (m: Moves) => (brawl.real ? m.in * SOONER : m.in);

/** As near as you get to whoever you're hitting, from the middle of you to the middle of them (m) */
const ARMS_LENGTH = 0.8;
/** Still holding toward them, you don't walk right into them: there'd be no room to throw anything, and the one of you would
    be stood inside the other. (Up in the air it's another matter: reachFor) */
export function armsLength(s: PlayerState) {
  const { at, on, blow, since } = brawl;
  if (!at || floored(at) || (on ? BLOWS[blow].air : since > LINK) || Math.abs(at.y + at.hop - s.y) > 1.2) return;
  const [dx, dz] = [at.x - s.x, at.z - s.z];
  const d = Math.hypot(dx, dz);
  if (d > ARMS_LENGTH || d < 1e-3) return;
  const into = (s.vx * dx + s.vz * dz) / d;
  if (into <= 0) return;
  s.vx -= (dx / d) * into;
  s.vz -= (dz / d) * into;
}

/** Where a blow has your feet going (m/s), and how much of what you're asking for it lets you have;
    null when there isn't one */
export function brawlPush(): { vx: number; vz: number; keep: number } | null {
  const b = brawl;
  if (dodging()) {
    const v = dodgeSpeed();
    return { vx: dodge.dx * v, vz: dodge.dz * v, keep: 0 };
  }
  if (b.hurt.t < 0.4) {
    // (knocked back by it, a pace)
    const k = stride(b.hurt.t / 0.4) * 0.5;
    return { vx: b.hurt.vx * k, vz: b.hurt.vz * k, keep: 0.2 };
  }
  if (!b.on) return null;
  const m = BLOWS[b.blow];
  if (m.air) return null;
  const within = stepTime(m);
  const v = (b.dash / within) * stride(b.t / within) * b.rate * b.pace;
  return { vx: -Math.sin(b.face) * v, vz: -Math.cos(b.face) * v, keep: (b.at ? m.keep * 0.4 : m.keep) * b.rate };
}
