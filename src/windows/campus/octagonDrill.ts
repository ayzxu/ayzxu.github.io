/* octagonDrill — a warm-up, the first time in the octagon: on somebody who only stands there, one thing at a time, and on to the next as soon as
   you've done it. Nothing in it hurts and the clock's stopped; Enter's straight to the fight. */

import { STRIKES } from './octagonMoves';
import { fight, type Fighter, type FightEvent } from './octagonState';
import type { Intent } from './octagonBot';

export type Lesson = {
  id: string;
  /** what's asked for, and the keys that do it */
  say: string;
  keys: string[];
  /** how many times */
  times: number;
  /** what they do for you to do it to */
  they?: 'jab' | 'hook';
};
export const LESSONS: Lesson[] = [
  { id: 'move', say: 'Get up close', keys: ['D'], times: 1 },
  { id: 'jab', say: 'Punch: left and right', keys: ['H', 'U'], times: 3 },
  { id: 'kick', say: 'Kick: left and right', keys: ['J', 'I'], times: 2 },
  { id: 'load', say: 'Hold any of them down, then let go: it hits harder', keys: ['U'], times: 1 },
  { id: 'big', say: 'With Shift, the big ones: hooks and head kicks', keys: ['Shift', 'H'], times: 2 },
  { id: 'body', say: 'With E, to the body', keys: ['E', 'U'], times: 2 },
  { id: 'block', say: 'Block it', keys: ['Space'], times: 1, they: 'jab' },
  { id: 'slip', say: 'Now dodge it, and hit back', keys: ['Q'], times: 1, they: 'jab' },
];

export const drill = { on: false, at: 0, done: 0, /** seconds since the last was finished: a moment to see that it was */ since: 0, /** Enter: that'll do */ enough: false };
const KEPT = 'andyos-campus-fight-warm-v1';
const listeners = new Set<() => void>();
export const subscribeDrill = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
const changed = () => listeners.forEach((f) => f());

/** Whether they've ever been through it (or past it) */
export function warmedUp(): boolean {
  try {
    return localStorage.getItem(KEPT) === 'yes';
  } catch {
    return true;
  }
}
function keep() {
  try {
    localStorage.setItem(KEPT, 'yes');
  } catch {
    // (not allowed: it's only for this visit)
  }
}

export function beginDrill() {
  Object.assign(drill, { on: true, at: 0, done: 0, since: 9, enough: false });
  next = 1.6;
  changed();
}
/** That's enough of that */
export function endDrill() {
  if (!drill.on) return;
  drill.on = false;
  keep();
  changed();
}

let next = 1.6;
const lesson = () => LESSONS[drill.at];
function did() {
  drill.done++;
  if (drill.done >= lesson().times) {
    drill.at++;
    drill.done = 0;
    drill.since = 0;
    next = 1.6;
  }
  changed();
}

/** Something's happened: whether it was what was asked for */
export function heardDrill(e: FightEvent) {
  if (!drill.on || drill.at >= LESSONS.length) return;
  const { id } = lesson();
  const m = e.strike ? STRIKES[e.strike] : null;
  if (e.kind === 'land' && e.by === 0 && m && (e.landed === 'clean' || e.landed === 'blocked')) {
    if (id === 'jab' && m.limb === 'hand') did();
    else if (id === 'kick' && m.limb === 'leg') did();
    else if (id === 'load' && (fight.fighters[0].strike?.load ?? 0) > 0.3) did();
    else if (id === 'big' && (m.path !== 'straight' || m.zone === 'head') && m.zone !== 'leg' && !(m.limb === 'hand' && m.path === 'straight')) did();
    else if (id === 'body' && m.zone === 'body') did();
  } else if (e.kind === 'land' && e.on === 0) {
    if (id === 'block' && e.landed === 'blocked') did();
    else if (id === 'slip' && e.landed === 'slipped') did();
  }
}

/** On by dt: what the one stood in front of you does about it. Whether it's over */
export function stepDrill(dt: number, you: Fighter, them: Fighter, theirs: Intent): boolean {
  drill.since += dt;
  if (drill.enough) return true;
  if (drill.at >= LESSONS.length) return drill.since > 1.1;
  const l = lesson();
  const far = Math.hypot(you.x - them.x, you.z - them.z);
  if (l.id === 'move' && far < 1.35) did();
  // (nobody's any the worse for it, and nobody gets tired)
  for (const f of [you, them]) {
    for (const k of ['head', 'body', 'left', 'right'] as const) f.health[k] = f.most[k] = 100;
    Object.assign(f, { stun: 0, wind: 100, gas: 100, guard: 100, chin: 1 });
  }
  if (l.they) {
    next -= dt;
    if (next <= 0 && you.act !== 'hit' && far < 1.6) {
      next = 2.1;
      theirs.ask = l.they === 'jab' ? 'jab' : 'leadHook';
    } else if (far > 1.35) {
      const d = far || 1;
      theirs.mx = ((you.x - them.x) / d) * 0.7;
      theirs.mz = ((you.z - them.z) / d) * 0.7;
    }
  }
  return false;
}