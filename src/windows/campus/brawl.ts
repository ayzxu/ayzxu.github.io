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

import type { Blow } from './brawlPose';
import { hurtCar, carAt } from './trafficSim';
import { Act, cryOut, floored, knockPerson, people, punchPerson, type Person } from './crowdSim';
import { shove } from './falls';
import { J } from './fightBody';
import type { PlayerState } from './runner';
import { flung, lock, lockOn, seek, stepLock, wayTo } from './lock';
import { covers, hangBack, hitScrap, setOnIt, stepScraps } from './scrap';
import { sfx } from './sfx';
import { outOfPosts, solidAt } from './world';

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
/** Hit, and still being hit, they can't do anything about it for this long after each one (s) */
const HELD = 0.75;
/** The kick, onto somebody you're after: up, more than away, for you to go up after them (m/s) */
const POPS: [number, number] = [5, 7.8];
/** (each after that not so far up: it's them you want to stay with, not the clouds) */
const LOWER = 0.72;
/** and what you throw up there, only clicking: the last of them's the end of it */
const FLURRY: readonly Blow[] = ['nair', 'uair', 'nair', 'fair'];
/** Too far to step in from (m), you go to them first: how fast, along the ground and up through the air (m/s), and for how long at the most (s) */
const STEPS_IN = 1.9;
const REALLY_IN = 1.5;
const SPRINTS = 8.8;
const LEAPS = 19;
const CHASE = 0.7;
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

export type Hit = { x: number; y: number; z: number; /** which way it went */ dx: number; dz: number; /** 0 a jab … 1 the kick */ power: number; /** off something solid (or their arms), not them */ dull: boolean; /** the first of however many this one's hit */ first: boolean };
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
  /** going to them first: how much longer for (s; 0, you aren't), and how long you've been at it */
  chase: 0,
  chased: 0,
  /** how many you've thrown, this time up */
  airs: 0,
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

/** Being hit, and not over it */
export const dazed = () => brawl.hurt.t < DAZED;

/** Nothing going on (you're on something, or in the water, or a test's begun) */
export function endBrawl() {
  off.forEach(send);
  off.length = 0;
  Object.assign(brawl, { on: false, t: 0, step: 0, since: 9, asked: false, kept: false, up: false, chase: 0, chased: 0, airs: 0, at: null, landed: 0, open: 0, round: 0, leapt: false, float: 0, aloft: 0, idle: 0, count: 0, last: 9, rate: 1, slow: 1, hold: 0 });
  brawl.hurt.t = 9;
  lockOn(null);
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Someone who can be hit: there, near enough up or down, and not off round on the Ferris wheel */
const hittable = (w: Person, y: number) => w.far < 12 && !w.aloft && Math.abs(w.y + w.hop - y) < 1.5;

/** The middle of them, off the ground they're over (m) */
const middle = (w: Person) => w.y + w.hop + (w.limp ? 0.2 : w.kind === 'sit' ? 0.6 : 0.95 * w.look.size);

/** Whoever you'd be throwing it at: the nearest that's more or less that way (`way`, as PlayerState.facing), or the way
    you're looking or facing. In the air, whoever's up there with you first */
function pickOut(s: PlayerState, m: Moves, way: number | null): Person | null {
  // (it's them, if it can be)
  const it = lock.on;
  if (it && (m.air ? Math.hypot(it.x - s.x, it.z - s.z) < AIR_TARGET && Math.abs(middle(it) - s.y - m.high) < 3 && (flung(it) || !floored(it)) : hittable(it, s.y) && !floored(it) && Math.hypot(it.x - s.x, it.z - s.z) < 3.2)) return it;
  let best: Person | null = null;
  let score = Infinity;
  for (const w of people) {
    if (w.far > 12 || w.aloft) continue;
    const up = middle(w) - (s.y + m.high);
    // (for real, once they're going down they're done)
    if (brawl.real && floored(w)) continue;
    if (m.air ? Math.abs(up) > 2.6 || (floored(w) && w.hop < 0.35) : !hittable(w, s.y) || (floored(w) && w.hop < 0.35)) continue;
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

/** Which it is, in the air: Smash's rules. Nothing held, neutral; toward the way you're facing, or away from it; Jump
    held, up. Somebody right under you's stamped on, and with somebody over you nothing held's up too */
function aerial(s: PlayerState): Blow {
  const way = holding(s);
  // (after somebody that's up there with you, only clicking: one thing and then another, and a last one)
  const it = lock.on;
  if (it && flung(it) && !brawl.real && way === null && !s.keys.has('Space')) return FLURRY[Math.min(brawl.airs, FLURRY.length - 1)];
  const ahead = it && Math.hypot(it.x - s.x, it.z - s.z) > 0.5 ? wayTo(s, it) : s.facing;
  let over = false;
  let under = false;
  for (const w of people) {
    if (w.far > 6 || w.aloft || (floored(w) && w.hop < 0.35)) continue;
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    const up = middle(w) - s.y;
    if (d < 1.7 && up > 1.75 && up < 4.5) over = true;
    if (d < 0.75 && up < 0.2 && up > -2.2) under = true;
  }
  if (under && way === null) return 'dair';
  if (over && (way === null || s.keys.has('Space'))) return 'uair';
  if (way !== null) return Math.cos(wrap(way - ahead)) < -0.3 ? 'bair' : 'fair';
  return s.keys.has('Space') ? 'uair' : 'nair';
}

/** And the third of three, on the ground: round and round on your way at them, down round their ankles if you're
    holding away, or the kick */
function third(s: PlayerState): Blow {
  const way = holding(s);
  if (way === null) return 'kick';
  const k = Math.cos(wrap(way - brawl.face));
  return k > 0.5 ? 'whirl' : k < -0.5 ? 'sweep' : 'kick';
}

/** Still not over the third of three */
const reelingYet = (w: Person | null) => w?.react === Act.Stagger && !!w.rocked?.reels;
/** How near you like to be for it (m): not so near to somebody who's folded over, with their head out in front of them */
const nearTo = (m: Moves) => m.near - (brawl.real ? (m.send ? 0.06 : CLOSER) : 0) + (reelingYet(brawl.at) ? 0.24 : 0);

function begin(s: PlayerState, blow: Blow) {
  const m = BLOWS[blow];
  const way = m.behind ? s.facing + Math.PI : m.air ? holding(s) : null;
  const at = pickOut(s, m, way);
  if (at) lockOn(at);
  Object.assign(brawl, { on: true, chase: 0, blow, t: 0, n: brawl.n + 1, since: 0, kept: false, at, round: 0, leapt: false });
  const to = at ? Math.atan2(-(at.x - s.x), -(at.z - s.z)) : 0;
  const d = at ? Math.hypot(at.x - s.x, at.z - s.z) : 0;
  // (right on top of them there's no telling which way they are)
  brawl.face = !at || d < 0.3 ? (m.behind ? s.facing : (way ?? (m.air ? s.facing : s.yaw))) : m.behind ? to + Math.PI : to;
  // (following up on the third, you'll go a bit further for them)
  brawl.most = (at ? Math.max(m.most, 1.15) : m.most) + (reelingYet(at) ? 0.4 : 0);
  brawl.dash = at ? Math.max(-0.12, Math.min(brawl.most, d - nearTo(m))) : m.step;
  struck.clear();
  thumped = false;
  if (m.air) {
    brawl.idle++;
    brawl.airs++;
    reachFor(s, m, at);
  }
  sfx('swing', s.x, s.y + 1.3, s.z, blow === 'jab' ? 0.6 : blow === 'cross' || m.more ? 0.8 : 1.2);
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

/** Another one's landed: on with the count, or from one again */
function tally(m: Moves) {
  const b = brawl;
  b.count = b.last < GOING ? b.count + 1 : 1;
  if (b.count === 1) b.called = '';
  if (m.name) b.called = m.name;
  b.last = b.idle = 0;
  b.version++;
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
  const fist = blow === 'jab' || blow === 'cross';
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
  // off the way it was thrown, and a bit the way they were from you (all of it, if it was thrown all round)
  const d = Math.hypot(w.x - s.x, w.z - s.z) || 1;
  const out = m.wide < 0 && d > 0.25 ? 2.4 : 0.6;
  let dx = fx + ((w.x - s.x) / d) * out;
  let dz = fz + ((w.z - s.z) / d) * out;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const y = m.air || aloft ? Math.max(w.y + w.hop + 0.2, Math.min(w.y + w.hop + 1.6 * w.look.size, s.y + m.high)) : w.y + w.hop + (w.kind === 'sit' ? 0.75 : m.high * w.look.size);
  if (big && m.third && w.kind !== 'sit') {
    big = enough(w, blow);
    reeling = !big;
  }
  const hit: Hit = { x: w.x - dx * 0.2, y, z: w.z - dz * 0.2, dx, dz, power: big ? 1 : reeling ? 0.75 : blow === 'cross' ? 0.5 : 0.3, dull: false, first: struck.size === 1 };
  if (real && (fist || blow === 'rise')) faceOf(w, s.x, s.z, !fist, hit);
  brawl.hits.push(hit);
  slowFor(big || reeling || !m.send ? m.slow : [0.35, 0.03]);
  // (in the middle of being hit, there's nothing they can do about it)
  const held = helpless(w);
  if (w === lock.on) lock.since = 0;
  if (fist && !held && covers(w)) {
    // off their arms: they saw it coming
    hit.dull = true;
    // (and there's an end to that: back to the start, and a moment before you can; a click's kept till then)
    Object.assign(brawl, { step: 0, up: false, open: OPEN });
    w.scrap!.vx += dx * 0.9;
    w.scrap!.vz += dz * 0.9;
    sfx('bump', w.x, y, w.z, 0.9);
    return;
  }
  tally(m);
  if (fist && w.kind !== 'sit') big = enough(w, blow) && real && !aloft;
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
    const [v, up, at] = real ? REALLY[blow] : blow === 'kick' && w === lock.on && w.kind !== 'sit' ? POPS : m.send!;
    // (however fast you were going, on top)
    const run = Math.max(0, s.vx * dx + s.vz * dz) * 0.4;
    if (!w.limp) punchPerson(w, dx * 0.6, dz * 0.6, 1, 1);
    // (one put down is one put down, however many it took up there)
    hitScrap(w, !aloft);
    // (down onto the ground from on it is only down)
    off.push({ w, vx: dx * (v + (up > 7.5 ? 0 : run)), vz: dz * (v + (up > 7.5 ? 0 : run)), up: up > 0 ? up * (aloft ? tired * (w === lock.on && !real ? LOWER : 1) : 1) : aloft || real ? up : 1.2, at });
    sfx(real ? 'punch' : 'smash', w.x, y, w.z, real ? 1.3 : 1);
    if (real) sfx('bump', w.x, y, w.z, 1);
    cryOut(w, 9);
    brawl.nodV += real ? -0.5 : up < 0 ? -1 : 1.1;
    if (!real) brawl.punch = 1;
  } else if (aloft) {
    // (caught in it, and carried along)
    off.push({ w, vx: s.vx * 0.9 + dx * 0.8, vz: s.vz * 0.9 + dz * 0.8, up: 3.4 * tired });
    sfx('punch', w.x, y, w.z, 0.9);
  } else {
    const v = (reeling ? m.third![0] : blow === 'jab' ? 1.3 : blow === 'cross' ? 2.3 : 1.1) * (real ? 0.65 : 1);
    // (one of theirs is on its way, and it'll take more than that)
    const trade = fist && !held && setOnIt(w);
    // (going along with it, in one that keeps going)
    // (nor out of reach of the rest of it)
    const by = m.more && real ? 0.25 : 1;
    // (driven back ahead of it, and by the last of it not so far that that's an end to it)
    const carried = !m.leap ? 0 : reeling ? CARRIED * 0.35 : CARRIED;
    if (!trade) punchPerson(w, dx * v * by + s.vx * carried, dz * v * by + s.vz * carried, blow === 'cross' || brawl.round % 2 ? -1 : 1, blow === 'jab' ? 0.65 : 1, reeling ? m.third![1] : 0, blow === 'sweep');
    if (!trade) hitScrap(w, false);
    if (w.scrap && w === lock.on) w.scrap.wait = Math.max(w.scrap.wait, HELD);
    sfx(reeling && !real ? 'smash' : 'punch', w.x, y, w.z, reeling ? (real ? 1.2 : 0.6) : blow === 'jab' ? 0.7 : 1);
    if (blow !== 'jab') cryOut(w, 4);
    hangBack(reeling);
    if (reeling) {
      brawl.nodV += real ? -0.3 : 0.6;
      if (!real) brawl.punch = Math.max(brawl.punch, 0.55);
    } else brawl.tiltV += blow === 'jab' ? -0.22 : 0.34;
  }
}

/** Being hit by you, one after another: they can't get their hands up, or one of their own off */
const helpless = (w: Person) => w === lock.on && brawl.count > 0 && brawl.last < HELD;

/** Whoever it reaches, now. A fist finds one of them; a kick, all there are */
function reachOut(s: PlayerState) {
  const { blow } = brawl;
  const m = BLOWS[blow];
  const big = !!m.send;
  const sign = m.behind ? -1 : 1;
  const fx = -Math.sin(brawl.face) * sign;
  const fz = -Math.cos(brawl.face) * sign;
  let one: Person | null = null;
  let near = Infinity;
  for (const w of people) {
    if (struck.has(w) || w.far > 12 || w.aloft) continue;
    // (as high as it is: on the ground, whoever's on it too)
    if (m.air || s.airborne ? Math.abs(middle(w) - (s.y + m.high)) > (m.tall ?? 1.4) : !hittable(w, s.y)) continue;
    // (down on the ground they're left alone, but not if they're still on the way there)
    if (floored(w) && (!big || !w.limp || w.hop < 0.35)) continue;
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
  // (the last of a flurry's the end of it: on to somebody else)
  if (struck.size && blow === 'fair' && brawl.airs >= FLURRY.length) lockOn(null);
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
  if (h.t < SPARED) return false;
  const big = blow === 'kick';
  brawl.hits.push({ x: s.x - dx * 0.2, y: s.y + (big ? 1.15 : 1.5), z: s.z - dz * 0.2, dx, dz, power: big ? 1 : blow === 'cross' ? 0.5 : 0.3, dull: false, first: true });
  sfx(big ? 'smash' : 'punch', s.x, s.y + 1.4, s.z, blow === 'jab' ? 0.7 : 1);
  const v = blow === 'jab' ? 1.6 : 2.6;
  Object.assign(h, { t: 0, blow: blow === 'cross' ? 'cross' : 'jab', side: blow === 'cross' ? -1 : 1, vx: dx * v, vz: dz * v });
  Object.assign(brawl, { on: false, since: 0, step: 0, kept: false, up: false, asked: false });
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
  stepScraps(s, dt * b.rate, able);
  clock += dt;
  // (your shoulders going into it, and back)
  const fist = b.on && (b.blow === 'jab' || b.blow === 'cross');
  if (fist) b.side = b.blow === 'jab' ? -1 : 1;
  const into = fist && b.t > BLOWS[b.blow].hit[0] * 0.25 && b.t < BLOWS[b.blow].hit[1] + 0.03;
  const down = b.on && ((b.blow === 'sweep' && b.t < 0.5) || (b.blow === 'rise' && b.t < 0.09));
  b.duck += ((down ? 1 : 0) - b.duck) * Math.min(1, dt * (down ? 13 : 8));
  b.put += ((into ? 1 : 0) - b.put) * Math.min(1, dt * (into ? 16 : 9));
  b.hurt.t += dt;
  b.open = Math.max(0, b.open - dt);
  if (!able) {
    if (b.on || b.asked || b.since < 9 || off.length) endBrawl();
    return;
  }
  b.float = s.airborne ? Math.max(0, b.float - dt) : 0;
  if (!s.airborne && !(b.on && b.leapt)) b.aloft = b.idle = b.airs = 0;
  if ((b.last += dt) > GOING) b.count = 0;
  stepLock(s, dt);
  const next = () => {
    if (!b.up) {
      whom(s);
      if (tooFar(s)) {
        Object.assign(b, { on: false, kept: false, since: 0, chase: CHASE, chased: 0 });
        return;
      }
    }
    fire();
  };
  const fire = () => {
    const blow = s.airborne ? aerial(s) : b.up ? 'rise' : b.step === 2 ? third(s) : COMBO[b.step];
    begin(s, blow);
    b.up = false;
    b.step = blow === 'jab' ? 1 : blow === 'cross' ? 2 : 0;
  };
  // jumping, with somebody just hit: that's the way up, and them with you
  if (s.jump && !s.airborne && !s.jet.equipped && b.landed > 0 && (b.on ? b.blow !== 'rise' : b.since < LINK) && !dazed()) {
    s.jump = false;
    b.asked = b.up = true;
  }
  // (whenever it's clicked, it's thrown: now, or as soon as it can be)
  if (b.asked && !dazed()) {
    b.asked = false;
    b.kept = true;
  }
  if (b.chase > 0) {
    // (there, or as near as you're getting)
    if (go(s, dt)) fire();
    return;
  }
  if (!b.on && b.kept && b.open <= 0) next();
  if (b.chase > 0) return;
  if (!b.on) {
    if ((b.since += dt) > LINK) b.step = b.landed = 0;
    return;
  }
  const m = BLOWS[b.blow];
  const was = b.t;
  b.t += dt * b.rate;
  // (still turning to them as you step in)
  if (b.at && b.t < m.hit[0] && Math.hypot(b.at.x - s.x, b.at.z - s.z) > 0.3) b.face += wrap(Math.atan2(-(b.at.x - s.x), -(b.at.z - s.z)) + (m.behind ? Math.PI : 0) - b.face) * Math.min(1, dt * 14);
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
      sfx('swing', s.x, s.y + 1, s.z, 0.8);
    }
    const n = struck.size;
    reachOut(s);
    if (struck.size > n) b.landed++;
  });
  // down again, one thrown in the air's over
  if ((m.air || b.leapt) && !s.airborne && b.t > 0.05) b.t = Math.max(b.t, m.len);
  // (and out of the one that goes round and round, once you're down: from up there it'd be something else)
  if (b.kept && b.t >= nextAt() && b.open <= 0 && !(m.third && s.airborne)) next();
  else if (b.t >= m.len) {
    b.on = false;
    b.since = 0;
  }
}

/** When the next can cut into this one (s): sooner out of a kick that's put them up in the air */
const nextAt = () => (brawl.blow === 'kick' && !brawl.real && lock.on && flung(lock.on) ? 0.54 : BLOWS[brawl.blow].next);

/** Who it's for: whoever you're after already, unless you're holding off to one side of them, at somebody else; or whoever's nearest */
function whom(s: PlayerState) {
  const way = holding(s);
  // (that's them done: on to the next)
  if (lock.on && floored(lock.on) && (brawl.real || !flung(lock.on))) lockOn(null);
  const it = lock.on;
  if (it) {
    const off = way === null ? 0 : Math.abs(wrap(way - wayTo(s, it)));
    const other = off > 0.8 && off < 2.35 ? seek(s, way, it, !brawl.real) : null;
    lockOn(other ?? it);
    return;
  }
  // (up in the air, which way you're holding is which one it is: whoever that finds)
  if (s.airborne && way !== null) return;
  const up = !brawl.real;
  const w = (way !== null ? seek(s, way, null, up) : null) ?? seek(s, null, null, up);
  if (w) lockOn(w);
}

/** Whether they're further off than you can step in from: along the ground, or up in the air with you or without */
function tooFar(s: PlayerState): boolean {
  const w = lock.on;
  if (!w) return false;
  const d = Math.hypot(w.x - s.x, w.z - s.z);
  if (flung(w)) return !brawl.real && !s.jet.equipped && brawl.airs < FLURRY.length && (!s.airborne || d > 1.5 || Math.abs(middle(w) - s.y - 0.95) > 1.2);
  return !floored(w) && !s.airborne && d > (brawl.real ? REALLY_IN : STEPS_IN);
}

/** On by dt toward them. True once you're there (or it's no good, and it's thrown from here) */
function go(s: PlayerState, dt: number): boolean {
  const b = brawl;
  const w = lock.on;
  b.chase -= dt;
  b.chased += dt;
  b.since = 0;
  const way = holding(s);
  // (think better of it)
  if (!w || dazed() || (way !== null && Math.abs(wrap(way - wayTo(s, w))) > 2.4)) {
    b.chase = 0;
    return false;
  }
  lock.since = 0;
  const d = Math.hypot(w.x - s.x, w.z - s.z) || 1e-3;
  if (d > 0.3) b.face = wayTo(s, w);
  if (!flung(w)) {
    // (round a post, not into it)
    const [fx, fz] = [-Math.sin(b.face), -Math.cos(b.face)];
    const post = d > 1 ? (outOfPosts(s.x + fx * 0.9, s.z + fz * 0.9, 0.5, s.y) ?? outOfPosts(s.x + fx * 0.4, s.z + fz * 0.4, 0.5, s.y)) : null;
    if (post) b.face += post[0] * -fz + post[1] * fx > 0 ? -0.9 : 0.9;
    if (floored(w)) b.chase = 0;
    return !floored(w) && (d < (b.real ? REALLY_IN : STEPS_IN) - 0.3 || b.chase <= 0);
  }
  // up after them: at where they're about to be, a bit this side of it
  const body = w.limp?.doll.bodies[0];
  const [vx, vy, vz] = body ? [body.vx, body.vy, body.vz] : [w.vx, 0, w.vz];
  const x = w.x + vx * 0.06 - ((w.x - s.x) / d) * 0.8 - s.x;
  const y = middle(w) + vy * 0.06 - 0.95 - s.y;
  const z = w.z + vz * 0.06 - ((w.z - s.z) / d) * 0.8 - s.z;
  const far = Math.hypot(x, y, z);
  if (far < 0.55 || b.chase <= 0) {
    b.chase = 0;
    return far < 2;
  }
  if (!s.airborne) {
    s.airborne = true;
    sfx('jump', s.x, s.y, s.z, 1.2);
  }
  // (tired, you don't get up there so quickly)
  const v = Math.min(LEAPS * (0.5 + 0.5 * left()), far / 0.08);
  const k = 1 - Math.exp(-dt * 22);
  s.vx += ((x / far) * v + vx * 0.7 - s.vx) * k;
  s.vz += ((z / far) * v + vz * 0.7 - s.vz) * k;
  s.vy += (Math.max(-9, Math.min(11, (y / far) * v + vy * 0.5)) - s.vy) * k;
  return false;
}

/** How much of the ground's pull there is on you: hanging there, throwing one, or just after one's landed */
export const pull = () => (brawl.idle > 1 ? 1 : 1 - (brawl.on && (BLOWS[brawl.blow].air || brawl.leapt) ? 1 - HANG : brawl.float > 0 ? 0.5 : 0) * left() * (brawl.real && brawl.blow !== 'whirl' ? 0.35 : 1));

/** With your hands up: throwing one, only just done, or somebody's squared up to you */
export const squaredUp = (wary: boolean) => brawl.on || brawl.hurt.t < 0.6 || brawl.since < (wary ? WARY : LINK);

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
  if (b.hurt.t < 0.4) {
    // (knocked back by it, a pace)
    const k = stride(b.hurt.t / 0.4) * 0.5;
    return { vx: b.hurt.vx * k, vz: b.hurt.vz * k, keep: 0.2 };
  }
  if (b.chase > 0) {
    // (at them, flat out)
    const v = Math.min(SPRINTS, 5 + b.chased * 45);
    return { vx: -Math.sin(b.face) * v, vz: -Math.cos(b.face) * v, keep: 0 };
  }
  if (!b.on) return null;
  const m = BLOWS[b.blow];
  if (m.air) return null;
  const within = stepTime(m);
  const v = (b.dash / within) * stride(b.t / within) * b.rate;
  return { vx: -Math.sin(b.face) * v, vz: -Math.cos(b.face) * v, keep: (b.at ? m.keep * 0.4 : m.keep) * b.rate };
}
