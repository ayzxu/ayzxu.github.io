/* lock — who you're fighting. The first you throw picks whoever's nearest
   (more or less the way you're looking; and one that's come at you before one
   who's only stood there), and it's them you're after till they're down, or
   away, or you've done with it: everything you throw goes to them, wherever
   they've been knocked to (brawl.ts), and the view comes round to keep them in
   it, unless you're looking about for yourself. */

import { Act, floored, people, type Person } from './crowdSim';
import type { PlayerState } from './runner';
import { solidAt } from './world';

export const lock = {
  on: null as Person | null,
  /** how long since you last threw anything at them, or it landed; and since it's been them (s) */
  since: 9,
  fresh: 9,
  /** how long they've been down (s) */
  down: 0,
  /** how fast the view's going round after them, and tipping (rad/s) */
  round: 0,
  tip: 0,
};

/** How far off anyone's worth going for (m), up in the air less so; and how far they can get before you've lost them */
const SEEK = 6;
const LEAP = 4.5;
const LOST = 10;
/** How long it's still them, with nothing thrown (s) */
const FORGOT = 2.2;
/** The furthest round from where you're looking somebody can be to be picked, minding their own business (rad); and from the way you're holding */
const ASIDE = 1.9;
const THAT_WAY = 0.75;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Which way somebody is from you, as PlayerState.facing */
export const wayTo = (s: { x: number; z: number }, w: { x: number; z: number }) => Math.atan2(-(w.x - s.x), -(w.z - s.z));

/** Off the ground, and still to be had */
export const flung = (w: Person) => w.hop > 0.35 && floored(w);

/** Nothing solid between you and them */
function clear(s: PlayerState, w: Person): boolean {
  for (let k = 1; k <= 5; k++) {
    const u = k / 6;
    if (solidAt(s.x + (w.x - s.x) * u, s.y + 1.1 + (w.y + w.hop - s.y) * u, s.z + (w.z - s.z) * u)) return false;
  }
  return true;
}

/** Whoever's nearest: the way you're holding (`way`, as PlayerState.facing), or the way you're looking. `but`: not them. `up`: or somebody who's been sent up in the air */
export function seek(s: PlayerState, way: number | null, but: Person | null = null, up = true): Person | null {
  let best: Person | null = null;
  let score = Infinity;
  const most = s.airborne ? LEAP : SEEK;
  for (const w of people) {
    if (w === but || w.far > 12 || w.aloft || (floored(w) && !(up && flung(w))) || Math.abs(w.y + w.hop - s.y) > (flung(w) ? 4 : 1.5)) continue;
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    if (d > most) continue;
    const aside = d < 0.5 ? 0 : Math.abs(wrap(wayTo(s, w) - (way ?? s.yaw)));
    const angry = w.react === Act.Fight;
    if (aside > (way !== null ? THAT_WAY : angry ? Math.PI : ASIDE)) continue;
    const k = d + aside * (way !== null ? 2 : 0.9) - (angry ? 1.6 : 0);
    if (k < score && clear(s, w)) [score, best] = [k, w];
  }
  return best;
}

/** It's them, now (or nobody) */
export function lockOn(w: Person | null) {
  if (w !== lock.on) Object.assign(lock, { on: w, fresh: 0, down: 0 });
  lock.since = w ? 0 : 9;
}

/** On by dt: let go of once they're down, or away, or it's all gone quiet, or you've run off */
export function stepLock(s: PlayerState, dt: number) {
  const w = lock.on;
  lock.since += dt;
  lock.fresh += dt;
  if (!w) return;
  lock.down = floored(w) && !flung(w) ? lock.down + dt : 0;
  const d = Math.hypot(w.x - s.x, w.z - s.z);
  if (lock.down > 0.3 || w.aloft || w.far > 14 || d > LOST || lock.since > (s.speed > 4 && !s.airborne ? 0.8 : FORGOT)) lockOn(null);
}

const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** The quickest it goes round (rad/s): in your own eyes; from behind; and with them up over your head, going every which way */
const QUICKEST = [7, 2.4, 1.1] as const;
/** How far round from the middle of the view they can be before it comes after them, from behind you (rad) */
const LOOSE = 0.5;
/** and in close, no nearer the middle than this, or your own back's in the way */
const PAST_YOU = 0.36;

/**
 * The view round to them: how much to turn it and tip it this frame (rad). In
 * your own eyes it's on them, about as high as their chin; from behind, only
 * enough to keep them in it, and to see them past you. `idle`: how long since you moved it yourself (s).
 */
export function lookAfter(s: PlayerState, eyes: boolean, idle: number, dt: number): [yaw: number, pitch: number] {
  const w = lock.on;
  // (it gets going, and comes to rest, like anything with a head on it)
  const ease = (yaw: number, pitch: number): [number, number] => {
    const k = 1 - Math.exp(-dt * (eyes ? 22 : 9));
    lock.round += (yaw - lock.round) * k;
    lock.tip += (pitch - lock.tip) * k;
    if (Math.abs(lock.round) + Math.abs(lock.tip) < 1e-4) lock.round = lock.tip = 0;
    return [lock.round * dt, lock.tip * dt];
  };
  if (idle <= 0 && !eyes) lock.round = lock.tip = 0;
  if (!w) return ease(0, 0);
  const d = Math.hypot(w.x - s.x, w.z - s.z);
  // (going off as it goes quiet; and right on top of them, there's no telling which way they are)
  const yours = smooth(0.05, 0.3, idle);
  const k = (1 - smooth(0.9, 1.7, lock.since)) * smooth(0.35, 0.9, d) * (eyes ? 0.35 + 0.65 * yours : yours);
  if (k <= 0) return ease(0, 0);
  const off = wrap(wayTo(s, w) - s.yaw);
  if (!eyes) {
    const past = Math.abs(off) - LOOSE;
    const most = QUICKEST[flung(w) ? 2 : 1];
    if (past > 0) return ease(Math.sign(off) * Math.min(most, past * 4.5) * k, 0);
    const hid = d < 3 && !flung(w) ? PAST_YOU - Math.abs(off) : 0;
    return ease(hid > 0 ? (off < 0 ? 1 : -1) * Math.min(0.9, hid * 3.5) * k : 0, 0);
  }
  const high = w.y + w.hop + (w.limp ? 0.2 : w.kind === 'sit' ? 0.95 : (w.neck ?? 1.47 * w.look.size) - 0.05);
  const up = Math.max(-0.75, Math.min(0.6, Math.atan2(high - (s.y + 1.66), Math.max(0.6, d))));
  return ease(Math.max(-QUICKEST[0], Math.min(QUICKEST[0], off * 10)) * k, (up - s.pitch) * 6 * k);
}
