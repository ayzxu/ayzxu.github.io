/* octagonWounds — what a fight leaves on them. Every shot that gets there marks where it got to (octagonSkin.ts draws it): it reddens, then it's
   a bruise, and by the end of a bad night an eye's closing. The hard ones can open somebody up, over an eye or across the lip, or start
   their nose, and that runs for as long as it's open. Between rounds somebody sees to it, and it's never quite as bad after.

   So how they look is how they are: it's the same shots, and as hard, as took it out of their head, their body and their legs. */

import { STRIKES } from './octagonMoves';
import type { Fighter, FightEvent, Phase } from './octagonState';
import { WOUND, WOUNDS } from './octagonSkin';

type Spot = keyof typeof WOUND;
/** What bleeds, and how fast it comes (a second) at its worst */
const BLEEDS: [Spot, number][] = [
  ['nose', 0.012],
  ['mouth', 0.008],
  ['browL', 0.017],
  ['browR', 0.017],
];
/** A shot this hard can open one of those (0 … 1), and how often one a bit harder than that does */
const OPENS = 0.3;

/** The same with the one side as the other */
const mirrored = (s: Spot): Spot => (s.endsWith('L') ? (`${s.slice(0, -1)}R` as Spot) : s.endsWith('R') ? (`${s.slice(0, -1)}L` as Spot) : s);

/**
 * Where a shot gets to, and how much of it goes there. `side`: which side of them it comes round on (1 their left); `luck` 0 … 1: they're not
 * all to the same place.
 */
export function landsOn(e: Pick<FightEvent, 'strike' | 'zone'>, side: 1 | -1, luck: number): [Spot, number][] {
  const m = e.strike ? STRIKES[e.strike] : null;
  const path = m?.path ?? 'straight';
  // (all of it worked out for their left, and turned over)
  let to: [Spot, number][];
  if (e.zone === 'leg') to = luck < 0.68 || m?.side === 'rear' ? [['thighL', 1]] : [['calfL', 1]];
  else if (e.zone === 'body') to = path === 'round' ? [['ribsL', 1]] : path === 'spin' ? [['ribsL', 0.7], ['belly', 0.5]] : [['belly', 0.9], ['ribsL', 0.25]];
  else if (path === 'up') to = [['jawL', 0.55], ['mouth', 0.75], ['nose', luck > 0.6 ? 0.5 : 0]];
  else if (path === 'round' || path === 'spin') to = luck < 0.42 ? [['cheekL', 0.9], ['eyeL', 0.45]] : luck < 0.74 ? [['eyeL', 0.9], ['browL', 0.8], ['cheekL', 0.3]] : [['jawL', 0.95], ['mouth', 0.4]];
  else if (path === 'over') to = luck < 0.6 ? [['eyeL', 0.8], ['browL', 0.9]] : [['cheekL', 0.9], ['nose', 0.4]];
  else to = luck < 0.4 ? [['nose', 0.9]] : luck < 0.62 ? [['mouth', 0.85]] : luck < 0.86 ? [['eyeL', 0.75], ['cheekL', 0.3]] : [['cheekL', 0.75]];
  return side > 0 ? to : to.map(([s, k]) => [mirrored(s), k]);
}

export class Wounds {
  /** 0 … 1 each, by `WOUND` */
  readonly now = new Float32Array(WOUNDS);
  /** as they're shown: a bruise comes up, it's not there all at once */
  readonly shown = new Float32Array(WOUNDS);
  private phase: Phase | null = null;

  constructor(private readonly rand: () => number = Math.random) {}

  reset() {
    this.now.fill(0);
    this.shown.fill(0);
    this.phase = null;
  }
  get(s: Spot) {
    return this.now[WOUND[s]];
  }
  private add(s: Spot, by: number) {
    const i = WOUND[s];
    this.now[i] = Math.min(1, this.now[i] + by * (1 - this.now[i] * 0.75));
  }

  /** Something's landed on them. How much of them's open, for what flies off it (0 … 1) */
  hit(e: FightEvent, by: Pick<Fighter, 'lead'>, on: Pick<Fighter, 'lead'>): number {
    if (e.kind !== 'land' || !e.strike) return 0;
    const m = STRIKES[e.strike];
    const p = e.power ?? 0.3;
    // (their left's on the right of whoever's facing them: it's from the right hand)
    const right = (m.side === 'lead') !== by.lead > 0;
    // (a kick low finds the leg that's in front, whichever it was with)
    const side: 1 | -1 = e.zone === 'leg' ? on.lead : right ? 1 : -1;
    if (e.landed === 'blocked') {
      // (off the gloves, and a leg through the arms)
      if (m.limb === 'leg' && m.zone === 'body') this.add(side > 0 ? 'ribsL' : 'ribsR', 0.06 * p);
      return 0;
    }
    if (e.landed !== 'clean') return 0;
    let bleeding = 0;
    const luck = this.rand();
    for (const [s, k] of landsOn(e, side, luck)) {
      if (k <= 0) continue;
      const cut = s === 'browL' || s === 'browR';
      const wet = cut || s === 'nose' || s === 'mouth';
      const open = this.get(s) > 0.02;
      if (!wet) {
        this.add(s, k * (0.035 + 0.42 * p ** 1.2));
        continue;
      }
      // (it takes a good one to start it; once it has, every one there makes it worse)
      const opens = open ? 1 : p < OPENS ? 0 : (cut ? 0.3 : 0.45) * Math.min(1, 0.4 + (p - OPENS) * 2);
      if (this.rand() < opens) this.add(s, k * ((open ? 0.02 : 0.08) + 0.27 * p));
      bleeding = Math.max(bleeding, this.get(s) * k);
    }
    return Math.max(bleeding, e.zone === 'head' ? 0.6 * this.bleeding() : 0);
  }

  /** How much blood there is about them */
  bleeding(): number {
    return Math.max(...BLEEDS.map(([s]) => this.get(s)));
  }

  /** On by dt (on the fight's clock) */
  step(f: Pick<Fighter, 'wind' | 'gas'>, phase: Phase, dt: number) {
    const { now, shown } = this;
    const working = phase === 'fight' || phase === 'count';
    if (phase === 'corner' && this.phase !== 'corner') {
      // cleaned up, and something cold on it
      for (const s of ['nose', 'mouth', 'browL', 'browR', 'chest'] as const) now[WOUND[s]] *= 0.42;
      for (const s of ['eyeL', 'eyeR', 'cheekL', 'cheekR', 'jawL', 'jawR'] as const) now[WOUND[s]] *= 0.9;
      now[WOUND.sweat] *= 0.5;
    }
    this.phase = phase;
    if (working) {
      let drips = 0;
      for (const [s, fast] of BLEEDS) {
        const v = now[WOUND[s]];
        if (v < 0.12) continue;
        // (it runs, less and less: they're only cuts)
        now[WOUND[s]] = Math.min(Math.max(v, 0.85), v + fast * v * dt);
        drips = Math.max(drips, v);
      }
      if (drips > 0.45) now[WOUND.chest] = Math.min(Math.max(now[WOUND.chest], drips * 0.75), now[WOUND.chest] + 0.011 * drips * dt);
      const worked = 1 - Math.min(f.gas, 100) / 100 + 0.5 * (1 - f.wind / 100);
      now[WOUND.sweat] += (Math.min(1, 0.25 + 1.1 * worked) - now[WOUND.sweat]) * (1 - Math.exp(-dt / 14));
      now[WOUND.flush] += (Math.min(1, 0.2 + 1.2 * worked) - now[WOUND.flush]) * (1 - Math.exp(-dt / 9));
    }
    const k = 1 - Math.exp(-dt * 5);
    for (let i = 0; i < WOUNDS; i++) shown[i] += (now[i] - shown[i]) * k;
  }
}
