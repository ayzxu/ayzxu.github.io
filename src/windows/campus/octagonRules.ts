/* octagonRules — what a blow comes to, and what throwing one takes: the sums of a fight (octagonGame.ts), each on its own, so they
   can be read, and tried (octagonRules.test.ts).

   It goes as the big fighting game's stand-up does. Where a shot meets them is settled the moment it gets there, by how far off they
   are and what they were doing about it. Being on the move into one, halfway through throwing your own, out of wind or already on
   bad legs all make it worse; making them miss and coming straight back is worth most of all. */

import { STRIKES, type Button, type Strike, type StrikeId } from './octagonMoves';
import type { Act, Fighter, Landed } from './octagonState';

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/* --- Which blow a button is ------------------------------------------------------------------------- */

export type Press = { button: Button; tech: boolean; low: boolean };
/** Pressed within this of each other (s), the hand and the leg of one side are an uppercut */
export const TOGETHER = 0.08;
/** Nearer than this (m), a rear hook on the way in's only a hook: there's no room to bring one over the top */
const OVER_THE_TOP = 1.15;
/** and nearer than this, there's no swinging anything */
const UP_CLOSE = 0.86;

export const sideOf = (b: Button, lead: 1 | -1): 'lead' | 'rear' => ((b === 'leftHand' || b === 'leftLeg') === lead > 0 ? 'lead' : 'rear');
export const isHand = (b: Button) => b === 'leftHand' || b === 'rightHand';
export const sameSide = (a: Button, b: Button) => (a === 'leftHand' || a === 'leftLeg') === (b === 'leftHand' || b === 'leftLeg');

/**
 * The blow a press is, for somebody with that foot in front. `toward`: how they're moving (−1 away … 1 toward); `far`: how far off the
 * other one is (m).
 *
 *   punch                 jab, cross
 *   Shift                 hooks; from right up close, uppercuts. The rear one, going toward them from a way off, comes over the top (an overhand); backing away, it's
 *                         a spinning backfist
 *   E                     straight to the body
 *   Shift + E             hooks to the body
 *   punch and kick        of the one side, together: an uppercut (octagonGame.ts puts the two together)
 *   kick                  at the legs
 *   E                     at the body
 *   Shift                 at the head
 *   Shift + E             the lead one a front kick, the rear one a spinning back kick
 */
export function blowOf(p: Press, lead: 1 | -1, toward: number, far: number): StrikeId {
  const front = sideOf(p.button, lead) === 'lead';
  if (isHand(p.button)) {
    if (p.tech && p.low) return front ? 'leadBodyHook' : 'rearBodyHook';
    if (p.low) return front ? 'bodyJab' : 'bodyCross';
    if (!p.tech) return front ? 'jab' : 'cross';
    // (no room to swing one round: up between their hands)
    if (far < UP_CLOSE) return front ? 'leadUpper' : 'rearUpper';
    if (front) return 'leadHook';
    if (toward > 0.5 && far > OVER_THE_TOP) return 'overhand';
    return toward < -0.5 ? 'spinBackfist' : 'rearHook';
  }
  if (p.tech && p.low) return front ? 'teep' : 'spinBackKick';
  if (p.low) return front ? 'leadBodyKick' : 'rearBodyKick';
  if (p.tech) return front ? 'leadHeadKick' : 'rearHeadKick';
  return front ? 'leadLegKick' : 'rearLegKick';
}
export const upperOf = (b: Button, lead: 1 | -1): StrikeId => (sideOf(b, lead) === 'lead' ? 'leadUpper' : 'rearUpper');

/* --- Combinations ------------------------------------------------------------------------------------ */

const J: StrikeId = 'jab';
const C: StrikeId = 'cross';
const H: StrikeId = 'leadHook';
const R: StrikeId = 'rearHook';
const U: StrikeId = 'leadUpper';
const X: StrikeId = 'rearUpper';
const B: StrikeId = 'leadBodyHook';
const D: StrikeId = 'rearBodyHook';
/** The ones that run on, as they're taught: a blow that's the next in one of these can be thrown the moment the last has landed, comes
    quicker, and does a bit more */
export const COMBOS: StrikeId[][] = [
  [J, J, C, H],
  [J, C, H, C],
  [J, C, H, X, H],
  [J, C, H, 'rearLegKick'],
  [J, C, B, H],
  [J, C, 'leadHeadKick'],
  [J, C, 'leadBodyKick'],
  [J, C, 'leadLegKick'],
  [J, X, H, C],
  [J, H, C],
  [J, R, H, C],
  [J, 'overhand', H],
  [J, 'bodyCross', H, C],
  [J, 'rearLegKick'],
  [J, 'rearBodyKick'],
  [J, 'rearHeadKick'],
  [J, 'teep', C],
  [C, J, C],
  [C, H, C, H],
  [C, H, X, H],
  [C, H, 'rearLegKick'],
  [C, H, 'rearHeadKick'],
  [C, B, H],
  [C, 'leadBodyKick'],
  [C, 'leadHeadKick'],
  [H, C, H],
  [H, R, H],
  [H, D, H],
  [H, 'rearLegKick'],
  [H, X, H],
  [H, B, H],
  [R, H, C],
  [R, B, H],
  [R, 'leadLegKick'],
  [U, C, H],
  [U, R, H],
  [X, H, C],
  [X, H, 'rearLegKick'],
  [B, H, C],
  [B, X, H],
  [B, H, 'rearLegKick'],
  [D, H, C],
  [D, U, C],
  ['bodyJab', C, H],
  ['bodyJab', 'overhand'],
  ['bodyCross', H, C],
  ['overhand', H, C],
  ['leadLegKick', C, H],
  ['leadLegKick', J, C],
  ['teep', C, H],
  ['teep', J, C],
  ['rearLegKick', J, C],
];
/** Whether `next` runs on from what's been thrown (any end of it that begins one of those, and goes on that way) */
export function runsOn(thrown: readonly StrikeId[], next: StrikeId): boolean {
  for (let from = Math.max(0, thrown.length - 4); from < thrown.length; from++) {
    const so = thrown.slice(from);
    if (COMBOS.some((c) => c.length > so.length && c[so.length] === next && so.every((id, i) => c[i] === id))) return true;
  }
  return false;
}

/* --- Where it gets to -------------------------------------------------------------------------------- */

/** How long each way of getting out of the way of one takes, and when in it there's nobody there to hit (s) */
export const DODGE = {
  slip: { for: 0.42, from: 0.05, to: 0.31 },
  duck: { for: 0.5, from: 0.07, to: 0.38 },
  pull: { for: 0.48, from: 0.06, to: 0.34 },
} as const;
/** What one takes out of them (wind) */
export const DODGE_COSTS = 3.5;
/** After making one miss, or stopping a big one: this long to make them pay for it (s) */
export const COUNTER = 0.34;
/** How far back a lean takes a head (m) */
const LEAN = 0.3;

/** How far round from dead ahead there's still somebody to hit (rad) */
const SWEEP = { straight: 0.34, up: 0.4, over: 0.42, round: 0.72, spin: 0.85 } as const;

export type Meeting = {
  strike: Strike;
  /** how far apart they are (m), and how far off the line of it they are (rad) */
  far: number;
  off: number;
  /** what the one it's coming at is doing about it */
  act: Act;
  t: number;
  slipTo: 1 | -1;
  /** the side it's coming from, as they see it: 1 their left */
  from: 1 | -1;
  block: number;
  low: boolean;
  guard: number;
  /** how long their hands have been up (s) */
  up?: number;
};
export type Met = { landed: Landed; /** times what it'd do clean */ worth: number; /** it broke their guard */ broke: boolean };
const no = (landed: Landed): Met => ({ landed, worth: 0, broke: false });

/** Whether they're out of the way, that far into getting out of it */
export const dodging = (act: Act, t: number): act is 'slip' | 'duck' | 'pull' => (act === 'slip' || act === 'duck' || act === 'pull') && t >= DODGE[act].from && t <= DODGE[act].to;

/** Hands up high stop some of one to the body, too (the elbows are there): so much of it gets through, and it wears the guard this much more.
    And a leg comes up to meet a low kick, if the hands have only just gone up as it's on its way (s): they've seen it, then, and it's not
    just that they're always up */
const ELBOWS = { hand: 0.42, leg: 0.55, wears: 1.3 };
export const SAW_IT = 0.38;

/** What a guard costs to hold against one (of 100), for each point it'd have done */
const WEARS = 1.55;
/** and what gets through one that holds */
const THROUGH = { hand: 0.14, leg: 0.3 };

export function meet(m: Meeting): Met {
  const { strike: s, act, far } = m;
  if (act === 'down' || act === 'rise' || act === 'out' || act === 'folded') return no('missed');
  if (far > s.reach || Math.abs(m.off) > SWEEP[s.path]) return no('missed');
  let worth = 1;
  const out = dodging(act, m.t);
  if (act === 'slip' && out) {
    if (s.zone === 'head' && (s.path === 'straight' || s.path === 'over')) return no('slipped');
    // (off to the side a round one's coming from, and it's a good deal worse; the other way and most of it's gone by)
    if (s.zone === 'head' && (s.path === 'round' || s.path === 'spin')) worth = m.slipTo === m.from ? 1.35 : 0.6;
    else worth = 1.22;
  } else if (act === 'duck' && out) {
    if (s.zone === 'head' && (s.path === 'round' || s.path === 'spin' || s.path === 'over')) return no('slipped');
    // (straight down onto it)
    if (s.path === 'up') worth = 1.55;
    else if (s.zone === 'head') worth = 0.6;
    else worth = s.limb === 'leg' ? 1.4 : 1.1;
  } else if (act === 'pull' && out) {
    if (s.zone === 'head' && far + LEAN > s.reach) return no('slipped');
    worth = s.zone === 'head' ? 1.1 : 1.18;
  } else if (m.block > 0.5) {
    if (s.zone === 'leg' && (m.low || (m.up ?? 9) < SAW_IT)) return { landed: 'checked', worth: 0.12, broke: false };
    if (s.zone !== 'leg' && (!m.low || s.zone === 'body')) {
      const loose = s.zone === 'body' && !m.low;
      if (wears(s, loose) >= m.guard) return { landed: 'clean', worth: 0.62, broke: true };
      return { landed: 'blocked', worth: loose ? ELBOWS[s.limb] : THROUGH[s.limb], broke: false };
    }
    // (the hands are somewhere else)
    if (s.zone === 'head') worth = 1.15;
  }
  // (too near for it: smothered)
  if (far < s.near + 0.12) worth *= 0.55;
  return { landed: 'clean', worth, broke: false };
}
/** How much guard one takes off them, stopped (`loose`: to the body, with their hands up high) */
export const wears = (s: Strike, loose = false) => s.damage * WEARS * (loose ? ELBOWS.wears : 1);

/** How flush it is, by how far off they are: right on the end of it there's only the end of it, too near there's no room to throw it,
    and in between it's all there (times what it'd do) */
export function flush(s: Strike, far: number): number {
  const u = clamp((far - s.near) / (s.reach - s.near), 0, 1);
  return u < 0.3 ? 0.86 + (u / 0.3) * 0.26 : u < 0.78 ? 1.12 : 1.12 - ((u - 0.78) / 0.22) * 0.38;
}

/** Wound up: what's held down's drawn back, and there's more behind it the longer it is. How long that's for at the most (s), and how much more
    there is, by then, to it and to what it costs */
export const LOADS = { for: 0.55, more: 0.6, costs: 0.35 };

/** How hard one was, for anybody to say or to show: 0 a touch, 1 a good clean one, 2 hard, 3 as hard as they come. (A jab's a 0, a cross a 1, an
    overhand a 2; and any of them's more, wound up, or thrown straight back at a miss) */
export const HARD = [0.17, 0.37, 0.58] as const;
export const hardness = (power: number): 0 | 1 | 2 | 3 => (power < HARD[0] ? 0 : power < HARD[1] ? 1 : power < HARD[2] ? 2 : 3);

/* --- And what it does there --------------------------------------------------------------------------- */

export type Circumstances = {
  /** how strong they are, and how much wind they've got left (0 … 1); how many in a row it's the same thing again; how many into a combination */
  power: number;
  wind: number;
  again: number;
  combo: number;
  /** straight after making them miss */
  counter: boolean;
  /** their own back against the fence */
  pinned: boolean;
  /** the other one: halfway through one of their own, or getting over one that missed; coming onto it; out of wind (0 … 1 of it left); on bad legs; showing off */
  open: boolean;
  onto: boolean;
  theirs: number;
  hurt: boolean;
  cocky: boolean;
  /** how much it was wound up (0 … 1) */
  load?: number;
};
export const plain: Circumstances = { power: 1, wind: 1, again: 0, combo: 0, counter: false, pinned: false, open: false, onto: false, theirs: 1, hurt: false, cocky: false };

/** Times what the blow does */
export function force(c: Circumstances): number {
  let k = c.power * (0.42 + 0.58 * Math.min(1, c.wind / 0.8)) * (1 + 0.4 * (1 - c.theirs));
  if (c.counter) k *= 1.4;
  if (c.open) k *= 1.2;
  if (c.onto) k *= 1.18;
  if (c.hurt) k *= 1.15;
  if (c.cocky) k *= 1.3;
  k *= 1 + LOADS.more * (c.load ?? 0);
  if (c.pinned) k *= 0.85;
  k *= 1 + Math.min(0.18, 0.06 * c.combo);
  return k * 0.74 ** Math.max(0, c.again - 1);
}

/** What a hit on the head puts on the bar nobody sees, for a point of it; how long it's left alone for, and how fast it goes down after (s, a second) */
export const STUNS = 3.6;
export const STUN_WAITS = 0.45;
export const STUN_DRAINS = 26;
/** Full at this much, for that much chin (and them being as hard as they are) */
export const stunnedAt = (chin: number, tough: number) => (46 + 46 * chin) * tough;

export type Severity = 'flash' | 'count' | 'cold';
/** Down they go: how badly. `d` what it did, `head` what's left of them there, `luck` −1 … 1 */
export function severity(d: number, head: number, chin: number, before: number, tough: number, luck: number): Severity {
  const bad = (d / 27 + (1 - chin) * 0.95 + before * 0.1 + (head <= 0 ? 0.4 : 0) + 0.13 * luck) / tough;
  return bad < 0.88 ? 'flash' : bad < 1.52 ? 'count' : 'cold';
}

/* --- Wind --------------------------------------------------------------------------------------------- */

/** What one costs: more if it's thrown at nothing, and more each time it's the same again */
export const costs = (s: Strike, landed: Landed | null, again: number) => s.cost * (landed === null ? 1 : landed === 'missed' || landed === 'slipped' ? 0.75 : 0) * (1 + 0.22 * Math.max(0, again - 1));
/** Coming back, a second, with nothing else going on */
export const WIND_BACK = 15;
/** How quick they are, for the wind they've got (0 … 1) */
export const briskness = (wind: number) => 0.8 + 0.2 * Math.min(1, wind / 0.55);

/** How they're moving toward (1) or away from (−1) somebody at (dx, dz) from them */
export const towards = (vx: number, vz: number, dx: number, dz: number) => {
  const v = Math.hypot(vx, vz);
  const d = Math.hypot(dx, dz);
  return v < 0.25 || d < 1e-6 ? 0 : (vx * dx + vz * dz) / (v * d);
};

/** The leg a kick finds: whichever's in front */
export const legHit = (on: Pick<Fighter, 'lead'>): 'left' | 'right' => (on.lead > 0 ? 'left' : 'right');
/** The leg somebody kicks with */
export const legOf = (by: Pick<Fighter, 'lead'>, id: StrikeId): 'left' | 'right' => ((STRIKES[id].side === 'lead') === by.lead > 0 ? 'left' : 'right');
