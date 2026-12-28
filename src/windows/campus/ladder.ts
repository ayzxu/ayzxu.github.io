/* ladder — up through them, and up through them again. Somebody who's in the air
   already isn't only knocked a bit higher: you go up from under them, round and
   round or feet first, right through and out over the top, and they're sent up past
   you as you do; so there they are over your head again, for the next. It's one to
   be earned: out of an uppercut, and each after that is another press, just as you come
   out over the top of them, with less and less time for it (brawl.ts). Away, and there's
   a heel that brings them all the way down.

   What's here is where the two of you are to be: how fast you're going and how
   fast they are, every frame of it, so it's as sure the twentieth time as the first.
   Plain numbers: brawlPose.ts is how it looks, LadderFx.tsx the puff of air under each. */

import { people, type Person } from './crowdSim';
import { carry, shove } from './falls';
import { going } from './health';
import type { PlayerState } from './runner';
import { groundAt, solidAt } from './world';

/** Round and round on the way up; feet first, over from one side of them to the other; and the heel that ends it */
export type Rung = 'twist' | 'burner' | 'meteor';
export const isRung = (blow: string): blow is Rung => blow === 'twist' || blow === 'burner' || blow === 'meteor';

/** Where each was kicked off from, and how long ago (s) */
export type Mark = { x: number; y: number; z: number; t: number };

export const ladder = {
  /** how many of them it's been, this time up */
  n: 0,
  /** you've hit your head on something, or pressed too soon or too late: that's as far as it goes, this time up */
  bumped: false,
  /** how long you've been on your way to them, if they'd got a long way ahead (s) */
  waits: 0,
  /** which side of them you've come from (from them to you) */
  sx: 0,
  sz: 1,
  marks: [] as Mark[],
  /** on their way down from the end of it, till they get there */
  slam: null as Person | null,
  /** how long since you were back on the ground yourself (s), and how far you came down (m) */
  down: 9,
  fell: 0,
  /** the highest you've been, this time up (m, as y) */
  top: 0,
};

/** When you get to them, and when you're out over the top (s into it: brawl.ts BLOWS has them land between the two) */
export const MEETS = 0.07;
export const THROUGH = 0.28;
/** and when the heel lands */
export const HEEL = 0.34;
/** They're taken up with you at this while you go through (m/s), and off ahead of you at this as you're out */
const TAKEN = 6.5;
const AHEAD = 13.5;
/** and brought down at this */
const SLAMMED = 27;
/** How far over the middle of them your feet are as you come out (m), and how far under it to begin with */
const OVER = 0.35;
const UNDER = 1.45;
/** As fast as you go after them (m/s), and for as long (s) */
const QUICK = 21;
const CHASES = 0.8;
/** How far off, up and along, somebody can be and you'll still go for them (m) */
const HIGHER = 9;
const ALONG = 3.6;
/** As high as it goes (m off the ground): that's quite high enough */
export const SKY = 150;
/** Holding a direction, the whole of it goes that way (m/s) */
const DRIFTS = 3;
/** A mark's there this long (s), and there are never more than this many */
export const MARKED = 0.4;
export const MARKS = 4;

/** The middle of somebody who's off their feet, up in the air (m, as y) */
const middle = (w: Person) => w.y + w.hop + 0.2;

/** Whoever's up there to be gone up through, if there's anybody: over you, or on the way there (`least`, how far over your feet) */
export function overhead(s: PlayerState, least: number, had: Person | null): Person | null {
  let best: Person | null = null;
  let score = Infinity;
  for (const w of people) {
    if (!w.limp || w.aloft || w.hop < 0.5 || going(w)) continue;
    const up = middle(w) - s.y;
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    if (up < least || up > HIGHER || d > ALONG) continue;
    const k = d + up * 0.3 - (w === had ? 3 : 0);
    if (k < score) [best, score] = [w, k];
  }
  return best;
}

/** How high up you are (m) */
export const height = (s: PlayerState) => Math.max(0, s.y - groundAt(s.x, s.z));

/** Another one: from here, at `w`. Which way you're going across them's returned (as PlayerState.facing) */
export function kickOff(s: PlayerState, w: Person): number {
  const l = ladder;
  const [dx, dz] = [s.x - w.x, s.z - w.z];
  const d = Math.hypot(dx, dz);
  // (right under them, it's from behind you)
  [l.sx, l.sz] = d > 0.2 ? [dx / d, dz / d] : [Math.sin(s.facing), Math.cos(s.facing)];
  l.n++;
  l.waits = 0;
  l.marks.push({ x: s.x, y: s.y - 0.05, z: s.z, t: 0 });
  if (l.marks.length > MARKS) l.marks.shift();
  return Math.atan2(l.sx, l.sz);
}

/** Going, going, and there: what's left of it goes as this power of the time that's left, so it's quick away and eases in */
const EASES = 1.5;

/**
 * A frame of it, `t` into it (s): how fast you're going (s.vx, vy, vz) and
 * how fast they are. (hx, hz): the way you're holding (0 … 1 each way). What's
 * returned is how far into it to be, which is no further while they're still out of reach;
 * or null if there's no more of it: something's in the way, or they've got away.
 */
export function climb(s: PlayerState, w: Person, blow: Rung, t: number, dt: number, hx: number, hz: number): number | null {
  const to = go(s, w, blow, t, dt, hx, hz);
  // (your head's as far up as there's room for it: and it's down from there, the both of you)
  if (to !== null && s.vy > 0 && solidAt(s.x, s.y + 1.95 + s.vy * dt, s.z)) {
    ladder.bumped = true;
    s.vx = s.vy = s.vz = 0;
    carry(w, 0, 0, 0, 1);
    return null;
  }
  return to;
}

function go(s: PlayerState, w: Person, blow: Rung, t: number, dt: number, hx: number, hz: number): number | null {
  const l = ladder;
  const h = w.limp?.doll.bodies[0];
  if (!h || w.limp!.doll.settled) return null;
  l.top = Math.max(l.top, s.y);
  const up = middle(w) - s.y;
  const [gx, gz] = [hx * DRIFTS, hz * DRIFTS];
  const heel = blow === 'meteor';
  if (t < MEETS) {
    // up to under them
    const ahead = up - UNDER;
    const off = Math.hypot(s.x - w.x, s.z - w.z);
    const left = Math.max(MEETS - t, dt);
    // (never down again to get under them: you wait for them to be over you)
    s.vy = Math.max(0.4, Math.min(QUICK, ahead / left + h.vy * 0.8));
    const near = heel ? 0.5 : 0.75;
    const v = Math.min(12, Math.max(0, off - near) / left);
    s.vx = h.vx - l.sx * v;
    s.vz = h.vz - l.sz * v;
    if (t + dt < MEETS || (ahead < 0.4 && off < near + 0.4)) return t;
    return (l.waits += dt) > CHASES ? null : MEETS - dt - 1e-4;
  }
  const till = heel ? HEEL : THROUGH;
  if (t < till) {
    // through them, and out over the top on the other side
    const left = Math.max(till - t, dt);
    const taken = heel ? 3 : TAKEN;
    const over = heel ? 0.95 : OVER;
    const across = heel ? 0.3 : blow === 'burner' ? 0.95 : 0.5;
    const k = Math.min(1 / dt, EASES / left);
    s.vy = (up + over) * k + taken;
    s.vx = (w.x - l.sx * across - s.x) * k + gx;
    s.vz = (w.z - l.sz * across - s.z) * k + gz;
    carry(w, gx, taken, gz, 1 - Math.exp(-dt * 40));
    return t;
  }
  // and hanging there, over nothing
  const e = Math.exp(-dt * 13);
  s.vx = gx + (s.vx - gx) * e;
  s.vz = gz + (s.vz - gz) * e;
  s.vy = 0.6 + (Math.min(s.vy, 5) - 0.6) * e;
  return t;
}

/** Out over the top: they're off up past you, or all the way down */
export function sendOn(w: Person, blow: Rung) {
  const h = w.limp?.doll.bodies[0];
  if (!h) return;
  if (blow === 'meteor') {
    shove(w, 0, -SLAMMED, 0);
    ladder.slam = w;
  } else shove(w, h.vx * 0.5, AHEAD, h.vz * 0.5);
}

/** On by dt. Returned: whoever's just got to the bottom of it, once */
export function stepLadder(s: PlayerState, dt: number): Person | null {
  const l = ladder;
  for (let i = l.marks.length - 1; i >= 0; i--) if ((l.marks[i].t += dt) > MARKED) l.marks.splice(i, 1);
  l.down += dt;
  if (!s.airborne && l.n) {
    // back on the ground, the quick way
    l.fell = l.top - s.y;
    l.down = 0;
    l.n = l.top = 0;
    l.bumped = false;
  }
  const w = l.slam;
  if (!w) return null;
  const h = w.limp?.doll.bodies[0];
  if (h && w.hop > 0.35 && h.vy < -4) return null;
  l.slam = null;
  return h ? w : null;
}

export function endLadder() {
  Object.assign(ladder, { n: 0, bumped: false, waits: 0, slam: null, down: 9, fell: 0, top: 0 });
  ladder.marks.length = 0;
}
