/* seats — somebody who's sat down, got up off it, and sat down again.

   Someone sat on the grass, at a café's table or on a bench who's bumped
   into (or worse) isn't going to be put back there like a chess piece. They
   get up, their feet where they were; do whatever they've to do about it;
   walk back; turn round, and sit down.

   While they're up they're somebody standing (`kind`), to everything else
   there is; `afoot` is what's to become of them. Sat, where they are is the
   middle of them; stood, it's their feet: so getting up moves it that far
   ahead (feetAhead), and crowdPose.ts's offSeat brings the rest of them after
   it. This is where they go; that's how it looks. */

import type { Person } from './crowdSim';

export type Afoot = {
  /** how far up they are: 0 sat … 1 stood */
  u: number;
  /** back where they were, and going down onto it */
  down: boolean;
  /** which side of the chair they're coming in by, at a table (0: not decided) */
  side: 1 | -1 | 0;
};

/** Sat with the knees up; otherwise the legs are out in front of them, leaning back on their hands */
export const kneesUp = (w: Person) => Math.floor(w.seed * 13) % 2 === 0;
/** How they're tipped, sat (rad, + forward): on a chair, the knees up, the legs out */
export const SAT = { chair: -0.06, knees: 0.1, out: -0.38 };
/** How far behind their feet their hips are as they start to get up (m, for somebody of size 1): off the ground, off a chair, and off one that's pulled up to a table */
export const BEHIND = { ground: 0.47, chair: 0.42, table: 0.2 };
/** A hip's height (m, size 1): crowdPose.ts HIP */
const HIP = 0.935;

export const satLean = (w: Person) => (w.seat !== undefined ? SAT.chair : kneesUp(w) ? SAT.knees : SAT.out);
export const behindOf = (w: Person) => (w.seat === undefined ? BEHIND.ground : w.tucked ? BEHIND.table : BEHIND.chair);
/** From where they're sat to where their feet are, stood up out of it (m) */
export const feetAhead = (w: Person) => (behindOf(w) + Math.sin(satLean(w)) * HIP) * w.look.size;

/** How long it takes to get up, with nobody hurrying them, and in a hurry; and to sit down (s): off the ground, and off a chair */
const UP = { ground: 1, chair: 0.75 };
const HURRY = 0.5;
const DOWN = { ground: 1.1, chair: 0.85 };
/** Going back: how fast (m/s); near enough to turn round (m); how quickly they do (rad/s); and near enough to square to sit down (rad) */
const WALK = 1.35;
const THERE = 0.05;
const TURNS = 3;
const SQUARE = 0.06;
/** Room to one side of a chair at a table, to come in by (m) */
const BESIDE = 0.62;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Up off it: `u` 0, from sat; 1, they're on their feet already (or on their back) */
export function getUp(w: Person, u: 0 | 1 = 0) {
  w.kind = 'stand';
  w.afoot = { u, down: false, side: 0 };
  if (u) return;
  const d = feetAhead(w);
  w.ox += Math.sin(w.yaw) * d;
  w.oz += Math.cos(w.yaw) * d;
}

/** Sat where they belong, however they were */
export function satDown(w: Person) {
  if (!w.afoot) return;
  w.kind = 'sit';
  w.afoot = undefined;
  w.ox = w.oz = 0;
  w.yaw = w.home[2];
}

/**
 * On by dt, somebody who's up: `busy`, there's something they've to see to
 * first (or they're still being pushed about, or can't go back yet), and
 * `hurry`, it's not a time for taking their time. Moves them (ox, oz, yaw), and sets how fast their legs are going.
 */
export function stepAfoot(w: Person, dt: number, busy: boolean, hurry: boolean) {
  const a = w.afoot!;
  const chair = w.seat !== undefined;
  const [, , face] = w.home;
  const [fx, fz] = [Math.sin(face), Math.cos(face)];
  // where their feet go, to sit down there (from their spot)
  const ahead = feetAhead(w);
  const tx = fx * ahead;
  const tz = fz * ahead;
  const off = Math.hypot(tx - w.ox, tz - w.oz);
  w.gait = 0;
  if (a.down && (busy || off > 0.25)) a.down = false;
  if (a.down) {
    a.u -= dt / (chair ? DOWN.chair : DOWN.ground);
    // (and exactly there, by the time they are)
    const k = Math.min(1, dt * 6);
    w.ox += (tx - w.ox) * k;
    w.oz += (tz - w.oz) * k;
    w.yaw += wrap(face - w.yaw) * k;
    if (a.u <= 0) satDown(w);
    return;
  }
  if (a.u < 1) {
    a.u = Math.min(1, a.u + dt / (hurry ? HURRY : chair ? UP.chair : UP.ground));
    return;
  }
  if (busy) return;
  // back to it; at a table, in from one side of the chair (the nearer), not through what's on it
  let gx = tx;
  let gz = tz;
  if (w.tucked && off > 0.12) {
    if (!a.side) a.side = (w.ox - tx) * fz - (w.oz - tz) * fx > 0 ? 1 : -1;
    const across = ((w.ox - tx) * fz - (w.oz - tz) * fx) * a.side;
    const along = (w.ox - tx) * fx + (w.oz - tz) * fz;
    // (till they're beside it)
    if (Math.abs(along) > 0.1 || across > BESIDE + 0.1 || across < -0.1) {
      gx += fz * a.side * BESIDE;
      gz -= fx * a.side * BESIDE;
    }
  }
  const dx = gx - w.ox;
  const dz = gz - w.oz;
  const d = Math.hypot(dx, dz);
  if (d > THERE) {
    // (the last of it's a step or two back, or to the side, and already coming round)
    const to = d > 0.45 ? Math.atan2(dx, dz) : face;
    // (round to it first, and then off)
    const facing = d > 0.45 ? Math.max(0.12, Math.cos(wrap(to - w.yaw))) : 1;
    const pace = Math.min(WALK, 0.35 + d * 2.4) * facing;
    const step = Math.min(d, pace * dt);
    w.ox += (dx / d) * step;
    w.oz += (dz / d) * step;
    w.gait = Math.max(pace, 0.4);
    w.yaw += clamp(wrap(to - w.yaw) * 6, -TURNS * 1.6, TURNS * 1.6) * dt;
    return;
  }
  if (off > THERE * 2) return;
  const round = wrap(face - w.yaw);
  if (Math.abs(round) < SQUARE) {
    a.down = true;
    return;
  }
  const turn = clamp(round * 5, -TURNS, TURNS);
  w.yaw += turn * dt;
  // (stepping round, and not on a turntable)
  w.gait = Math.min(0.6, 0.2 + Math.abs(turn) * 0.16);
}
