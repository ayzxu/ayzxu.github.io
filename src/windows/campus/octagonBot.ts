/* octagonBot — somebody in there with you, thinking. They've the same body as anybody, and the same buttons, near enough: all this does is
   say what they'd like to do, and the fight (octagonGame.ts) lets them, or doesn't.

   They don't know what you're doing: they know what you were doing a fifth of a second ago or more, as anybody does, and they have to
   guess about the rest. So a jab's hardly ever stopped by being seen, it's stopped by having had their hands up; a kick to the
   head has a long way to come, and somebody good gets under it. They've ways of their own that they come back to (octagonCard.ts), they
   judge the distance a little wrong, they get tired and stand off, and hurt, they cover up and get out of there. */

import type { Body, Habit, Mind } from './octagonCard';
import { outside } from './octagon';
import { STRIKES, type StrikeId } from './octagonMoves';
import { clamp, DODGE } from './octagonRules';
import type { Act, Fighter } from './octagonState';

/** What somebody wants to do, just now */
export type Intent = {
  /** which way, across the canvas (0 … 1 long) */
  mx: number;
  mz: number;
  /** all at once, that way */
  burst: boolean;
  /** thrown as soon as it can be */
  ask: StrikeId | null;
  block: boolean;
  low: boolean;
  slip: boolean;
  duck: boolean;
  pull: boolean;
  swap: boolean;
  taunt: boolean;
  /** down, and getting up: a push at it */
  mash: boolean;
};
export const nothing = (): Intent => ({ mx: 0, mz: 0, burst: false, ask: null, block: false, low: false, slip: false, duck: false, pull: false, swap: false, taunt: false, mash: false });

/** What there is to be seen of somebody */
type Seen = { at: number; act: Act; id: StrikeId | null; n: number; t: number; pace: number; block: boolean; low: boolean };

/** What the fight knows about them that they'd know themselves */
export type Self = { /** they've just made one miss, or stopped a big one (s left) */ counter: number; /** nothing waiting to be thrown */ free: boolean };

const rand = (a: number, b: number) => a + (b - a) * Math.random();
const chance = (p: number) => Math.random() < p;
/** Nobody sees anything quicker than this (s) */
export const QUICKEST = 0.16;

/** What there is to throw at somebody on bad legs; at one with their hands up high; and coming straight back */
const FINISH: Habit[] = [
  [3, 'cross', 'leadHook', 'cross', 'leadHook'],
  [2, 'rearHook', 'leadHook', 'cross'],
  [2, 'jab', 'cross', 'leadHook', 'rearUpper', 'leadHook'],
  [1, 'jab', 'rearHeadKick'],
  [1, 'overhand', 'leadHook', 'cross'],
];
const UNDER: Habit[] = [
  [3, 'leadBodyHook', 'leadHook'],
  [2, 'bodyCross', 'leadHook'],
  [2, 'rearBodyKick'],
  [2, 'rearLegKick'],
  [1, 'jab', 'leadBodyHook', 'leadHook'],
];
const BACK: Habit[] = [
  [4, 'cross', 'leadHook'],
  [3, 'cross', 'leadHook', 'rearLegKick'],
  [2, 'rearUpper', 'leadHook'],
  [2, 'leadHook', 'cross'],
  [1, 'cross', 'leadHook', 'rearUpper', 'leadHook'],
];

function pick(from: Habit[]): StrikeId[] {
  let n = Math.random() * from.reduce((a, [w]) => a + w, 0);
  for (const [w, ...blows] of from) if ((n -= w) <= 0) return blows as StrikeId[];
  return from[0].slice(1) as StrikeId[];
}

export class Brain {
  private seen: Seen[] = [];
  private clock = 0;
  /** what they're in the middle of throwing, and how far through it they are */
  private plan: { blows: StrikeId[]; i: number; since: number; going: boolean } | null = null;
  /** seconds till they next think of going */
  private wait = rand(0.6, 1.6);
  /** what they're doing about one that's coming: from when, till when */
  private defence: { kind: 'high' | 'low' | 'slip' | 'duck' | 'pull' | 'away'; from: number; till: number; done: boolean } | null = null;
  private handled = -1;
  /** hands up on the off chance, till then; and which height */
  private shell = { till: 0, low: false };
  private lookIn = 0;
  /** round which way, and till when; how wrong they are about how far it is */
  private way = chance(0.5) ? 1 : -1;
  private turnAt = rand(0.6, 2);
  private wrong = 0;
  private hop = 0;
  private mashAt = 0;
  private swapAt = rand(9, 22);
  private slow = 0;
  /** how often your hands have been up lately, high and low (0 … 1): they notice */
  private hands = { high: 0, low: 0 };

  constructor(
    readonly body: Body,
    readonly mind: Mind,
    readonly habits: Habit[],
    readonly switches = false,
  ) {}

  /** A round begun: nothing in hand */
  settle() {
    this.plan = this.defence = null;
    this.seen.length = 0;
    this.wait = rand(0.5, 1.4);
    this.shell.till = 0;
  }

  /** On by dt: what they'd like to do about it */
  think(dt: number, me: Fighter, you: Fighter, self: Self, out: Intent): Intent {
    Object.assign(out, nothing());
    this.clock += dt;
    const { mind, clock } = this;
    const st = you.strike;
    this.seen.push({ at: clock, act: you.act, id: st && !st.feint ? st.id : null, n: st?.n ?? -1, t: st?.t ?? 0, pace: st?.pace ?? 1, block: you.block > 0.5, low: you.low });
    while (this.seen.length > 2 && this.seen[1].at < clock - 0.6) this.seen.shift();

    if (me.act === 'down') {
      // (up, if there's any getting up: as often as anybody could press a key)
      if (clock > this.mashAt) {
        this.mashAt = clock + rand(0.09, 0.2) / (0.75 + 0.5 * mind.finisher);
        out.mash = true;
      }
      return out;
    }

    const [dx, dz] = [you.x - me.x, you.z - me.z];
    const far = Math.hypot(dx, dz) || 1e-6;
    const [fx, fz] = [dx / far, dz / far];
    // (round them, to their own left)
    const [rx, rz] = [fz, -fx];
    const wind = me.wind / 100;
    const hurt = me.rocked > 0 || me.bodied > 0;
    const theirsHurt = you.rocked > 0 || you.bodied > 0 || (you.buckled > 0 && mind.finisher > 0.5);
    const away = you.act === 'down' || you.act === 'rise' || you.act === 'out';

    const look = this.lookBack(clock - Math.max(QUICKEST, mind.sees * (hurt ? 1.35 : 1) + this.slow));
    const k = 1 - Math.exp(-dt / 4);
    this.hands.high += ((look?.block && !look.low ? 1 : 0) - this.hands.high) * k;
    this.hands.low += ((look?.block && look.low ? 1 : 0) - this.hands.low) * k;

    if (look && !away) this.defend(look, me, far, hurt);
    if (!away) this.attack(dt, me, you, far, wind, hurt, theirsHurt, self);
    else this.plan = null;

    /* what they're doing about one that's on its way */
    const d = this.defence;
    if (d && clock >= d.from) {
      if (clock > d.till) this.defence = null;
      else if (d.kind === 'high' || d.kind === 'low') {
        out.block = true;
        out.low = d.kind === 'low';
      } else if (!d.done) {
        d.done = true;
        if (d.kind === 'away') this.hop = 1;
        else out[d.kind] = true;
      }
    } else if (clock < this.shell.till && !this.plan?.going) {
      out.block = true;
      out.low = this.shell.low;
    }
    // (halfway through one of their own, they go through with it: hands up then would only call it back)
    if (me.act === 'strike' && me.strike?.landed === null) out.block = false;

    /* the next of what they're throwing */
    const p = this.plan;
    if (p && p.going && self.free && !out.block && !(d && d.kind !== 'high' && d.kind !== 'low')) {
      const busy = me.act === 'strike' && me.strike;
      if (!busy || me.strike!.t > STRIKES[me.strike!.id].chain * 0.55) {
        // (every one after the first, they might leave it there)
        if (p.i > 0 && !chance(clamp(mind.flows + 0.35 + (theirsHurt ? 0.3 : 0), 0, 0.99))) this.over();
        else if (p.i > 0 && far + this.wrong * 0.5 > STRIKES[p.blows[p.i]].reach + STRIKES[p.blows[p.i]].step * 0.9) this.over();
        else {
          out.ask = p.blows[p.i++];
          p.since = clock;
          if (p.i >= p.blows.length) this.over();
        }
      }
    }

    /* and where they go */
    this.move(dt, me, far, fx, fz, rx, rz, wind, hurt, theirsHurt, away, out);
    if (this.switches && clock > this.swapAt && me.act === 'guard' && far > 1.5) {
      out.swap = true;
      this.swapAt = clock + rand(10, 26);
    }
    // (a leg that's been kicked to bits goes to the back)
    else if (mind.patience > 0.5 && me.act === 'guard' && far > 1.6 && me.swapped > 6) {
      const [front, rear] = me.lead > 0 ? [me.health.left, me.health.right] : [me.health.right, me.health.left];
      if (front < 32 && rear > front + 25 && chance(dt * 1.5)) out.swap = true;
    }
    return out;
  }

  private lookBack(at: number): Seen | null {
    let best: Seen | null = null;
    for (const s of this.seen) {
      if (s.at > at) break;
      best = s;
    }
    return best;
  }

  /** What to do about whatever they've seen coming, once for each */
  private defend(look: Seen, me: Fighter, far: number, hurt: boolean) {
    const { mind, clock } = this;
    if (!look.id || look.n === this.handled) return;
    this.handled = look.n;
    // (how long it is before they notice the next one)
    this.slow = rand(-0.05, 0.09) * (1.2 - mind.range);
    const s = STRIKES[look.id];
    if (far > s.reach + 0.24) return;
    const committed = me.act === 'strike' && me.strike && me.strike.t < STRIKES[me.strike.id].hit;
    const does = mind.guards * (committed ? 0.35 : 1) * (hurt ? 1.25 : 1) * (0.6 + 0.4 * Math.min(1, me.wind / 35));
    if (!chance(does)) return;
    // (from when it was seen: what's left of the way it's got to come)
    const left = (s.hit - look.t) / look.pace - (clock - look.at);
    const right = chance(mind.reads);
    if (left < 0.03 && !hurt && s.limb === 'hand' && !committed && me.wind > 14 && chance(mind.slick * mind.reads)) {
      // too late for this one: but there's another behind it, and they know when, and more or less what
      const from = clock + Math.max(0, (s.chain + STRIKES.cross.hit) / look.pace - look.t / look.pace - (clock - look.at) - 0.17 + rand(-0.05, 0.05));
      this.defence = { kind: s.path === 'round' || s.id === 'cross' || s.id === 'bodyCross' ? 'duck' : 'slip', from, till: from + 0.1, done: false };
      return;
    }
    const outOf = !hurt && me.wind > 14 && left > 0.02 && chance(mind.slick);
    let kind: NonNullable<Brain['defence']>['kind'];
    if (s.zone === 'head') {
      if (outOf) kind = right ? (s.path === 'straight' ? (far > 1.25 && chance(0.4) ? 'pull' : 'slip') : s.path === 'up' ? 'pull' : chance(0.75) ? 'duck' : 'pull') : s.path === 'straight' ? 'duck' : 'slip';
      else kind = right ? 'high' : 'low';
    } else if (outOf && far > 1.05) kind = 'away';
    else kind = right ? 'low' : 'high';
    const isOut = kind === 'slip' || kind === 'duck' || kind === 'pull';
    // (in the middle of getting out of its way as it comes by)
    const from = isOut ? clock + Math.max(0, left - (DODGE[kind as 'slip'].from + 0.12)) : clock;
    this.defence = { kind, from, till: isOut || kind === 'away' ? from + 0.1 : clock + Math.max(0, left) + rand(0.12, 0.32), done: false };
    if (kind !== 'away' && this.plan && !this.plan.going) this.over();
  }

  private over() {
    const { mind } = this;
    this.plan = null;
    this.wait = (2.3 - 1.9 * mind.busy) * rand(0.55, 1.45);
  }

  /** Whether to go, with what; and hands up, in range and not going */
  private attack(dt: number, me: Fighter, you: Fighter, far: number, wind: number, hurt: boolean, theirsHurt: boolean, self: Self) {
    const { mind, clock } = this;
    this.wait -= dt * (theirsHurt ? 1 + 2.4 * mind.finisher : 1);
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = rand(0.25, 0.6);
      this.wrong = (1 - mind.range) * 0.3 * (Math.random() + Math.random() - 1);
      if (far < 1.75 && !this.plan && chance((hurt ? 0.9 : 0.62) * mind.guards)) this.shell = { till: clock + rand(0.2, 0.55), low: !hurt && chance(0.22) };
    }
    const p = this.plan;
    if (p) {
      if (me.act === 'hit' && chance(dt * 9 * (1 - mind.flows))) this.over();
      else if (!p.going) {
        // (closing on them, or waiting for them to come: and not for ever)
        const s = STRIKES[p.blows[0]];
        if (far + this.wrong < s.reach - 0.03 + 0.55 * s.step) {
          p.going = true;
          p.since = clock;
        } else if (clock - p.since > 1.6) this.over();
      } else if (clock - p.since > 1.1) this.over();
      return;
    }
    // straight back at them, for one that's missed
    if (self.counter > 0.1 && !hurt && me.act !== 'hit') {
      if (this.wait < 90 && chance(mind.counters * dt * 14)) {
        this.plan = { blows: far < 1.2 ? pick(BACK) : ['cross', 'leadHook'], i: 0, since: clock, going: true };
        this.defence = null;
      }
      return;
    }
    if (this.wait > 0 || me.act !== 'guard') return;
    // (nothing left to throw it with: later)
    const saves = 10 + 26 * mind.patience;
    if (hurt ? !chance(0.25) : me.wind < saves && !theirsHurt) {
      this.wait = rand(0.4, 1.2);
      return;
    }
    let from = this.habits;
    if (theirsHurt && chance(mind.finisher)) from = you.bodied > 0 ? UNDER : you.buckled > 0 && !you.rocked ? [[1, 'rearLegKick'], [1, 'jab', 'rearLegKick']] : FINISH;
    else if (this.hands.high > 0.4 && chance(mind.reads * 0.7)) from = UNDER;
    let blows = pick(from);
    // (a big one at nothing's no way to start: somebody careful leads with the hand in front, or has the distance first)
    if (far > 1.7 && mind.patience > 0.6 && STRIKES[blows[0]].cost > 9 && chance(0.5)) blows = ['jab', ...blows.slice(0, 1)];
    if (wind < 0.3) blows = blows.slice(0, 2);
    this.plan = { blows, i: 0, since: clock, going: false };
  }

  private move(dt: number, me: Fighter, far: number, fx: number, fz: number, rx: number, rz: number, wind: number, hurt: boolean, theirsHurt: boolean, away: boolean, out: Intent) {
    const { mind, clock } = this;
    this.turnAt -= dt;
    if (this.turnAt <= 0) {
      this.turnAt = rand(0.7, 2.6);
      if (chance(0.55)) this.way = -this.way;
    }
    let want = mind.likes - 0.12 * mind.presses;
    if (this.plan && !this.plan.going) want = STRIKES[this.plan.blows[0]].reach * 0.86;
    else if (this.plan) want = Math.min(want, 0.95 * STRIKES[this.plan.blows[Math.min(this.plan.i, this.plan.blows.length - 1)]].reach * 0.9);
    else if (theirsHurt) want = 1.15;
    else if (wind < 0.3) want += 0.55 * mind.patience + 0.15;
    if (hurt) want = 2.5;
    if (away) want = 3.4;
    const gap = far - want;
    // (up to them or off them; more of it the further it is)
    let toward = clamp(gap / 0.35, -1, 1);
    if (Math.abs(gap) < 0.09) toward = 0;
    let round = this.way * (this.plan ? 0.15 : 0.55 + 0.35 * Math.sin(clock * 1.7));
    let [x, z] = [fx * toward + rx * round, fz * toward + rz * round];
    // off the fence: toward the middle, by whichever way round's shorter
    const edge = outside(me.x, me.z).by + 1.25;
    if (edge > 0 && !this.plan?.going) {
      const side = -(me.x * rx + me.z * rz) >= 0 ? 1 : -1;
      this.way = side;
      round = side * 1.1;
      const to = Math.hypot(me.x, me.z) || 1;
      x = fx * Math.max(toward, 0) + rx * round - (me.x / to) * edge * 0.8;
      z = fz * Math.max(toward, 0) + rz * round - (me.z / to) * edge * 0.8;
    }
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    out.mx = x;
    out.mz = z;
    // in a hurry: in after them, or out of there
    if (this.hop > 0) {
      this.hop = 0;
      out.mx = -fx;
      out.mz = -fz;
      out.burst = me.wind > 12;
    } else if (this.plan && !this.plan.going && far > STRIKES[this.plan.blows[0]].reach + 0.18 && me.wind > 30 && chance(dt * 3.2 * mind.busy)) {
      out.mx = fx;
      out.mz = fz;
      out.burst = true;
    } else if (hurt && far < 1.5 && me.wind > 12 && chance(dt * 2.5)) {
      out.mx = -fx + rx * this.way * 0.6;
      out.mz = -fz + rz * this.way * 0.6;
      out.burst = true;
    }
  }
}

/** Somebody to fight for you: for showing it off, and for the tests. `level` 0 … 1, as good as that; your own body */
export function standIn(level: number): Brain {
  const l = clamp(level, 0, 1);
  const to = (a: number, b: number) => a + (b - a) * l;
  return new Brain(
    { power: 1, speed: 1, chin: 1, cardio: 1, feet: 1 },
    { sees: to(0.36, 0.17), guards: to(0.22, 0.86), reads: to(0.5, 0.92), slick: to(0.12, 0.5), busy: to(0.42, 0.78), flows: to(0.25, 0.85), counters: to(0.05, 0.8), range: to(0.4, 0.96), patience: to(0.3, 0.85), finisher: to(0.2, 0.95), likes: 1.38, presses: 0.2 },
    [
      [3, 'jab'],
      [4, 'jab', 'cross'],
      [3, 'jab', 'cross', 'leadHook'],
      [2, 'cross', 'leadHook'],
      [2, 'jab', 'cross', 'leadHook', 'rearLegKick'],
      [2, 'rearLegKick'],
      [1, 'leadBodyHook', 'leadHook'],
      [1, 'rearBodyKick'],
      [1, 'jab', 'rearUpper', 'leadHook'],
      [1, 'jab', 'cross', 'leadHeadKick'],
      [1, 'teep'],
    ],
  );
}
