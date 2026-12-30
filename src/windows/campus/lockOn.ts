/* lockOn — the view kept on somebody, the way it is in Elden Ring. A right
   click picks out whoever's nearest the middle of what you're looking at, and
   from then on the view stays on them and you stay facing them: so going
   sideways is going round them, and back is backing off. Another right click
   lets go.

   A flick of the mouse to one side is the next of them over that way. Whoever
   it is going to dust, it's the next that's squared up to you, if there's one;
   and too far off, or gone, it's let go of.

   With nobody in view to pick out it's whoever's squared up to you, wherever
   they are; and nobody at all, the view comes round behind you instead.

   On its own, with nothing of a fight in it: brawl.ts asks it who you mean. */

import { people, type Person } from './crowdSim';
import type { PlayerState } from './runner';

/** How far off somebody can be picked out, and how far before they're let go of (m) */
export const REACH = 16;
export const LOST = 24;
/** How far from the middle of the view they can be, to be picked out (rad); right beside you, anywhere in front */
const CONE = 0.8;
const BESIDE = 2.5;
/** How far the mouse has to go, quickly, for the next one over (rad of looking); and how long before another (s) */
export const FLICK = 0.12;
const AGAIN = 0.4;
/** How quickly the view comes round to them, 1/s; and up or down to them */
const ROUND = 18;
const TILT = 8;
/** From behind: how far down the view looks at them over your head (rad), and how much more with them right in front of you */
const OVER = 0.3;
const NEARER = 0.3;
/** With nobody to pick out: how long the view takes to come round behind you (s) */
const HOME = 0.4;

const TAU = Math.PI * 2;
const wrap = (a: number) => a - TAU * Math.round(a / TAU);

export const lock = {
  /** who it's on */
  on: null as Person | null,
  /** a right click, not yet seen to */
  asked: false,
  /** how far the mouse has lately gone to one side (rad, + to the left), and how long till it can pick another (s) */
  flick: 0,
  cool: 0,
  /** coming round behind you: how long's left of it (s), and the way that is */
  home: 0,
  to: 0,
};

/** A right click */
export function askLock() {
  lock.asked = true;
}

export function dropLock() {
  lock.on = null;
  lock.asked = false;
  lock.flick = lock.home = 0;
}

/** Still somebody to be looking at: not gone to dust (or on their way to it), nor somebody else by now, nor up on the wheel */
const there = (w: Person) => Number.isFinite(w.far) && !w.aloft && w.dust === undefined && w.away === undefined && w.comes === undefined && people.includes(w);

/** Where on them the view's kept: their chest, or the heap of them (m, up) */
export const aimAt = (w: Person) => w.y + w.hop + (w.limp ? 0.3 : w.kind === 'sit' ? 0.7 : 1.2 * w.look.size);

/** The way to them from you, as PlayerState.yaw */
export const wayTo = (s: { x: number; z: number }, w: Person) => Math.atan2(-(w.x - s.x), -(w.z - s.z));

/** Whoever's nearest the middle of the view; or, `side` (+ left, − right), the next one over that way from `from` */
function pick(s: PlayerState, from: Person | null = null, side = 0): Person | null {
  let best: Person | null = null;
  let score = Infinity;
  for (const w of people) {
    if (w === from || !there(w)) continue;
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    if (d > REACH || Math.abs(w.y + w.hop - s.y) > 6) continue;
    const off = wrap(wayTo(s, w) - s.yaw);
    let k: number;
    if (side) {
      if (off * side <= 0.02 || Math.abs(off) > 1.7) continue;
      k = Math.abs(off) * 6 + d * 0.3;
    } else {
      if (Math.abs(off) > (d < BESIDE ? 1.5 : CONE)) continue;
      // (one who's come at you, before one who's only stood there)
      k = d + Math.abs(off) * 9 - (w.scrap?.angry ? 4 : 0);
    }
    if (k < score) {
      score = k;
      best = w;
    }
  }
  return best;
}

/** The nearest that's squared up to you, when whoever it was has gone */
function nextUp(s: PlayerState): Person | null {
  let best: Person | null = null;
  for (const w of people) {
    if (!w.scrap?.angry || !there(w)) continue;
    const d = Math.hypot(w.x - s.x, w.z - s.z);
    if (d < REACH * 0.6 && (!best || d < Math.hypot(best.x - s.x, best.z - s.z))) best = w;
  }
  return best;
}

/**
 * A frame of it. `turned`: how far the mouse would have turned the view (rad,
 * as PlayerState.yaw); `eyes`: in first person; `able`: on foot, and free to
 * fight. True if the view's its own this frame (and not the mouse's).
 */
export function stepLock(s: PlayerState, turned: number, dt: number, eyes: boolean, able: boolean): boolean {
  if (!able) {
    dropLock();
    return false;
  }
  lock.cool = Math.max(0, lock.cool - dt);
  if (lock.asked) {
    lock.asked = false;
    if (lock.on) dropLock();
    else {
      // (nobody in view, but somebody's come at you: them, then, wherever they are)
      lock.on = pick(s) ?? nextUp(s);
      lock.flick = 0;
      lock.cool = AGAIN;
      // (nobody: round behind you, as you're facing)
      if (lock.on) lock.home = 0;
      else [lock.home, lock.to] = [HOME, s.facing];
    }
  }
  if (lock.on && !there(lock.on)) lock.on = nextUp(s);
  if (lock.on && Math.hypot(lock.on.x - s.x, lock.on.z - s.z) > LOST) lock.on = null;
  const w = lock.on;
  if (!w) {
    // (the mouse has it, as ever: and the moment it's moved, that's the end of coming round)
    if (lock.home > 0) {
      lock.home = turned ? 0 : lock.home - dt;
      s.yaw += wrap(lock.to - s.yaw) * (1 - Math.exp(-dt * 14));
    }
    return false;
  }
  // a flick to one side: the next of them over
  lock.flick = lock.flick * Math.exp(-dt * 7) + turned;
  if (Math.abs(lock.flick) > FLICK && lock.cool <= 0) {
    const next = pick(s, w, Math.sign(lock.flick));
    if (next) lock.on = next;
    lock.flick = 0;
    lock.cool = AGAIN;
  }
  const at = lock.on!;
  const d = Math.hypot(at.x - s.x, at.z - s.z);
  // (right on top of them the way to them swings about: no hurry, then)
  const near = Math.min(1, Math.max(0.15, (d - 0.3) / 1.2));
  s.yaw += wrap(wayTo(s, at) - s.yaw) * (1 - Math.exp(-dt * ROUND * near));
  // (from behind, the view's from up over your head, looking down past you at them: the nearer they are
  // the higher, or it's the back of your own head that's in the way)
  const want = eyes ? Math.atan2(aimAt(at) - (s.y + 1.6), Math.max(d, 0.8)) : Math.atan2(aimAt(at) - (s.y + 1.3), Math.max(d, 1.5)) * 0.6 - OVER - NEARER * Math.min(1, Math.max(0, (5 - d) / 4));
  s.pitch += (Math.max(eyes ? -1.1 : -0.9, Math.min(eyes ? 1 : 0.35, want)) - s.pitch) * (1 - Math.exp(-dt * TILT));
  return true;
}
