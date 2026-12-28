/* scrap — somebody you've hit, hitting back.

   Not everybody does. Some shake a fist, some run. But a good few put their
   hands up and come at you, and now and then so does whoever they were stood with. They
   keep just out of reach, going round you, and take it in turns: one of them
   draws a shoulder back (that's your warning), steps in and throws one, or
   two, and if both of those land there's a kick coming that'll put you on
   your back. Some of your punches they see coming and take on their arms;
   never a kick. Put one of them down enough times and they've had enough: up, and away.

   One in ten of them (scrapList.ts `handy`) is something else. You don't know
   which till you try it. They're out of the way of most of what you throw
   before it gets there, and there's one on its way back as they do it; they throw
   longer ones, with less warning, don't wait their turn, and are back on their feet as
   soon as they're off them. What beats them is what beats anybody: not being there
   (dodge.ts). Do it just as one of theirs lands and they go stumbling past, open to
   whatever you like.

   Get far enough off, or onto something, and they let it go.

   What they throw are your own blows (brawl.ts BLOWS), a little slower. This is what's in
   their heads and where their feet take them; brawlPose.ts is how it looks, on
   a fightBody.ts of their own, and crowdSim.ts moves them about. */

import { BLOWS, brawl, hitYou, neat, type Blow } from './brawl';
import { DODGES, BUCKLED, COVERED, GUARD, PITCHED, REELS, SETTLED, WINDED, WOUND, during, ready } from './brawlPose';
import { Act, cryOut, floored, people, type Person } from './crowdSim';
import type { Pose } from './crowdPose';
import type { Legs } from './contact';
import { FightBody, J, type Drawing, type Place } from './fightBody';
import { gotAway, missed, type Way } from './dodge';
import { going } from './health';
import type { PlayerState } from './runner';
import { fighting, handy, outOfIt, scraps, setSquared } from './scrapList';
import { sfx } from './sfx';
import { sim } from './sim';
import { knockOff } from './thrown';

export type Scrap = {
  /** in it, and how many more times they'll get up and carry on */
  angry: boolean;
  grit: number;
  /** had enough: off, as soon as they're up */
  beaten: boolean;
  /** stood off you, or in the middle of throwing something */
  mode: 'square' | 'throw';
  /** till they next have a go (s), and how long since either of you landed one */
  wait: number;
  quiet: number;
  /** what they're throwing: all of it, which one it's got to, how far into that (s), whether it's landed; and how much of the winding up there is to go (s) */
  combo: readonly Blow[];
  i: number;
  bt: number;
  landed: boolean;
  wind: number;
  dash: number;
  /** covered up, for this much longer (s); and there's one coming straight back, with no winding up to speak of */
  cover: number;
  counter: boolean;
  /** getting out of the way of one of yours: how far into it (s), which way, and how long before they can again (s) */
  slip: number;
  slipWay: Way;
  slipIn: number;
  /** one of theirs has gone by you, and they've gone after it: this much longer to do what you like about it (s) */
  open: number;
  went: boolean;
  /** how they're moving (m/s), and which way round you they're going */
  vx: number;
  vz: number;
  ring: 1 | -1;
  turnIn: number;
  /** knocked back by the last one: how fast, and how long since (s) */
  px: number;
  pz: number;
  pt: number;
  /** how they're drawn, and how much of them that is */
  body: FightBody;
  left: number;
};

/** The most at it at once, and how many of those hit will be */
export const MOST = 3;
export const SPIRIT = 0.62;
/** Whoever they were with, joining in: how near (m), and how likely */
const MATES = 3.2;
const LOYAL = 0.3;
/** How far off you they keep, and come in to (m) */
const OFF = 1.75;
const IN = 1.12;
/** How far off you've to get before they let it go (m), and how long they'll go with nobody hitting anybody (s) */
const GONE = 15;
const BORED = 11;
/** Their blows go at this much of the pace of yours */
const TEMPO = 0.86;
/** How likely they are to take a punch on their arms */
const SEES = { jab: 0.36, cross: 0.28 };
/** Somebody who can fight: how much of what you throw they're out of the way of, stood there minding their own business, squared
    up to you, and in the middle of a flurry of them; how long one takes, and how much of it there's nothing to hit; and how soon they can again (s) */
const SLIPS = { fresh: 0.5, square: 0.7, rush: 0.34 };
const SLIP = 0.38;
const SLIP_SAFE = 0.32;
const SLIP_AGAIN: [number, number] = [0.75, 1.5];
/** They're quicker about it, and they've more in them */
const HANDY_TEMPO = 1.06;
const HANDY_GRIT = 5;
/** How long somebody who's missed you's open for (s) */
const OPENS = 1.35;
/** This near to letting one go (s), a punch won't stop it */
const SET = 0.2;

/** whose go it is, and till anybody's (s) */
let turn: Person | null = null;
let pause = 0;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const stride = (u: number) => (u <= 0 || u >= 1 ? 0 : 30 * u * u * (1 - u) * (1 - u));

/** Somebody's squared up to you, near enough to matter */
export const bothered = () => scraps.some((w) => w.scrap?.angry && w.far < 6);

/** Someone who's free to: stood or walking about, with nothing in their hands */
const couldFight = (w: Person) => w.kind !== 'sit' && !w.play && !w.busk && !w.aloft && !w.dog;

function scrapOf(w: Person): Scrap {
  if (!w.scrap) {
    w.scrap = {
      angry: false, grit: 0, beaten: false, mode: 'square', wait: 1, quiet: 0, combo: [], i: 0, bt: 0, landed: false, wind: 0, dash: 0, cover: 0, counter: false, slip: 9, slipWay: 'back', slipIn: 0, open: 0, went: false,
      vx: 0, vz: 0, ring: Math.random() < 0.5 ? 1 : -1, turnIn: 1, px: 0, pz: 0, pt: 9, body: new FightBody(), left: 0,
    };
    scraps.push(w);
  }
  return w.scrap;
}

function rile(w: Person) {
  const sc = scrapOf(w);
  const good = handy(w);
  Object.assign(sc, { angry: true, beaten: false, grit: good ? HANDY_GRIT : Math.random() < 0.5 ? 1 : 0, wait: good ? rand(0.1, 0.35) : rand(0.25, 0.8), quiet: 0, mode: 'square' });
}

/** They've been hit (`down`: and sent flying). Do they mind? */
export function hitScrap(w: Person, down: boolean) {
  if (!couldFight(w)) return;
  const fresh = !w.scrap;
  const sc = scrapOf(w);
  sc.quiet = 0;
  sc.cover = 0;
  sc.counter = false;
  if (turn === w) turn = null;
  sc.mode = 'square';
  // (the push goes into their feet: a pace back, not a slide)
  sc.px = w.vx;
  sc.pz = w.vz;
  sc.pt = 0;
  w.vx = w.vz = 0;
  // (that was the end of them: it's nothing to them any more)
  if (going(w)) return;
  if (fresh && (handy(w) || (fighting() < MOST && Math.random() < SPIRIT))) {
    rile(w);
    // and whoever's with them
    for (const o of people) {
      if (o === w || o.scrap || !couldFight(o) || o.react !== Act.None || Math.hypot(o.x - w.x, o.z - w.z) > MATES) continue;
      if (fighting() >= MOST) break;
      if (Math.random() > LOYAL) continue;
      rile(o);
      o.scrap!.wait = rand(1, 2);
      o.react = Act.Fight;
      o.reactT = 0;
    }
  } else if (sc.angry) {
    sc.wait = Math.max(sc.wait, handy(w) ? rand(0.12, 0.3) : rand(0.3, 0.7));
    if (down && --sc.grit < 0) {
      sc.angry = false;
      sc.beaten = true;
    }
  }
}

/** One of them's just taken one: the rest hang back a moment, and after a kick like that, think twice about it */
export function hangBack(kicked: boolean) {
  pause = Math.max(pause, kicked ? rand(1.1, 1.7) : 0.6);
}

/** You've started something at them. Somebody who can fight sees it coming, more often than not, and isn't there */
export function reads(w: Person, s: PlayerState, rush: boolean) {
  if (!handy(w) || !couldFight(w) || w.hp === 0 || (w.react !== Act.Fight && w.react !== Act.None && w.react !== Act.Shake)) return;
  // (not from behind them)
  if (Math.sin(w.yaw) * (s.x - w.x) + Math.cos(w.yaw) * (s.z - w.z) < 0) return;
  const had = w.scrap?.angry;
  const sc = scrapOf(w);
  if (sc.slipIn > 0 || sc.mode === 'throw' || Math.random() > (rush ? SLIPS.rush : had ? SLIPS.square : SLIPS.fresh)) return;
  if (!had) {
    rile(w);
    w.react = Act.Fight;
    w.reactT = 0;
  }
  const roll = Math.random();
  Object.assign(sc, { slip: 0, slipWay: roll < 0.4 ? 'back' : roll < 0.7 ? 'left' : 'right', slipIn: SLIP + rand(...SLIP_AGAIN), wait: 0, counter: true, cover: 0, quiet: 0 });
  // (and it's their go)
  turn = w;
  pause = 0;
  sfx('dodge', w.x, w.y + 1, w.z, 0.7);
}

/** There's nothing there to hit, just now */
export const slipped = (w: Person) => !!w.scrap && w.scrap.slip < SLIP_SAFE;

/** One of theirs has gone by you, and they've gone with it */
function overreach(w: Person, sc: Scrap, ux: number, uz: number) {
  Object.assign(sc, { open: OPENS, mode: 'square', px: ux * 5.2, pz: uz * 5.2, pt: 0, wait: rand(0.5, 1), counter: false, cover: 0 });
  w.rocked = { side: Math.random() < 0.5 ? 1 : -1, hard: 1, front: -1, reels: OPENS, legs: false };
  w.react = Act.Stagger;
  w.reactT = 0;
  if (turn === w) turn = null;
  pause = Math.max(pause, 1.1);
}
/** Wide open: they went for you, and you weren't there */
export const isOpen = (w: Person) => (w.scrap?.open ?? 0) > 0;

/** Whether they take this one on their arms (asked as it gets to them) */
export function covers(w: Person): boolean {
  const sc = w.scrap;
  if (!sc?.angry || w.react !== Act.Fight || sc.mode !== 'square') return false;
  if (sc.cover <= 0 && Math.random() > (brawl.blow === 'cross' ? SEES.cross : SEES.jab)) return false;
  sc.cover = 0.2;
  // (and one straight back)
  sc.wait = 0;
  sc.counter = true;
  turn = w;
  pause = 0;
  return true;
}

/** Whether they've got one on its way already, and a punch isn't going to put them off: you'll both land one */
export function setOnIt(w: Person): boolean {
  const sc = w.scrap;
  return !!sc?.angry && w.react === Act.Fight && sc.mode === 'throw' && sc.wind < SET && !sc.landed;
}

/** Nothing more to it */
function drop(w: Person) {
  outOfIt(w);
  if (turn === w) turn = null;
}

/** Everyone let go of (a world unloaded, a test begun) */
export function endScraps() {
  for (const w of [...scraps]) {
    if (w.react === Act.Fight) w.react = Act.None;
    drop(w);
  }
  pause = 0;
}

/** They let it go: a fist shaken after you, and back to whatever it was */
function calm(w: Person) {
  const sc = w.scrap!;
  sc.angry = false;
  if (turn === w) turn = null;
  if (w.react === Act.Fight) {
    w.react = Act.Shake;
    w.reactT = 0;
  }
}

const COMBOS: readonly (readonly Blow[])[] = [['jab'], ['jab', 'cross'], ['jab', 'cross', 'kick'], ['cross']];
const ODDS = [0.28, 0.3, 0.27, 0.15];
/** and somebody who can fight's */
const HANDY: readonly (readonly Blow[])[] = [
  ['jab', 'cross', 'kick'],
  ['jab', 'jab', 'cross', 'kick'],
  ['flickL', 'flickR', 'ribL', 'hookR', 'kick'],
  ['cross', 'hookR', 'finish'],
  ['jab', 'ribR', 'chinL', 'spun', 'kick'],
  ['sweep'],
];
function pickCombo(good: boolean): readonly Blow[] {
  if (good) return HANDY[Math.floor(Math.random() * HANDY.length)];
  let r = Math.random();
  for (let i = 0; i < COMBOS.length; i++) if ((r -= ODDS[i]) <= 0) return COMBOS[i];
  return COMBOS[0];
}

/** All of them on by dt (stepBrawl, before the crowd's moved). `able`: you're on your feet, with nothing else going on */
export function stepScraps(s: PlayerState, dt: number, able: boolean) {
  setSquared(able && bothered());
  if (!scraps.length || dt <= 0) return;
  pause -= dt;
  for (const w of [...scraps]) {
    const sc = w.scrap;
    // (somebody else by now: they've been put on another path, somewhere)
    if (!sc) {
      drop(w);
      continue;
    }
    sc.pt += dt;
    sc.quiet += dt;
    sc.cover = Math.max(0, sc.cover - dt);
    sc.slip += dt;
    sc.slipIn = Math.max(0, sc.slipIn - dt);
    sc.open = Math.max(0, sc.open - dt);
    const good = handy(w);
    const dx = s.x - w.x;
    const dz = s.z - w.z;
    const d = Math.hypot(dx, dz) || 1e-3;
    if (floored(w)) {
      sc.vx = sc.vz = 0;
      sc.mode = 'square';
      if (turn === w) turn = null;
      continue;
    }
    // (a pace back, from what hit them)
    const back = sc.pt < 0.42 ? stride(sc.pt / 0.42) * 0.42 : 0;
    if (!sc.angry) {
      if (turn === w) turn = null;
      sc.vx = sc.px * back;
      sc.vz = sc.pz * back;
      if (w.react !== Act.Stagger && sc.left <= 0 && sc.pt > 1.5) drop(w);
      continue;
    }
    if (w.react === Act.Stagger) {
      sc.vx = sc.px * back;
      sc.vz = sc.pz * back;
      continue;
    }
    // (whatever they'd got onto doing: no, they've not finished with you)
    if (w.react !== Act.Fight) {
      w.react = Act.Fight;
      w.reactT = 0;
    }
    if (d > GONE || sc.quiet > BORED || (!able && !s.thrown && sc.quiet > 2.5)) {
      calm(w);
      continue;
    }

    const [ux, uz] = [dx / d, dz / d];
    if (sc.slip < SLIP) {
      // (out of the way of it: back, or round to one side)
      const u = sc.slip / SLIP;
      const v = ((sc.slipWay === 'back' ? 1.25 : 1.1) * 3 * (1 - u) * (1 - u)) / SLIP;
      const side = sc.slipWay === 'back' ? 0 : sc.slipWay === 'left' ? 1 : -1;
      sc.vx = (side ? uz * side + ux * 0.12 : -ux) * v;
      sc.vz = (side ? -ux * side + uz * 0.12 : -uz) * v;
      continue;
    }
    let tx = 0;
    let tz = 0;
    let grip = 7;
    if (sc.mode === 'throw') {
      grip = 30;
      const v = throwing(s, w, sc, d, ux, uz, dt);
      tx = ux * v;
      tz = uz * v;
    } else {
      sc.wait -= dt;
      if ((sc.turnIn -= dt) <= 0) {
        sc.turnIn = rand(1.1, 2.6);
        if (Math.random() < 0.6) sc.ring = sc.ring > 0 ? -1 : 1;
      }
      // (somebody who can fight doesn't wait their turn)
      const ready = able && !s.thrown && sc.wait <= 0 && (good || (pause <= 0 && (!turn || turn === w)));
      if (ready) turn = w;
      const want = s.thrown ? OFF + 0.6 : ready ? IN : OFF;
      const along = clamp((d - want) * 3, -1.5, d > 4 ? 4.8 : d > 2.4 ? 3 : ready ? 2.2 : 1.3);
      const round = sc.cover > 0 ? 0 : (d < 3.5 ? 0.5 : 0) * sc.ring;
      tx = ux * along + uz * round;
      tz = uz * along - ux * round;
      if (ready && d < IN + 0.32 && sc.cover <= 0 && Math.abs(s.y - w.y) < 0.9) {
        Object.assign(sc, { mode: 'throw', combo: pickCombo(good), i: 0, bt: 0, landed: false, went: false, wind: sc.counter ? 0.1 : good ? rand(0.2, 0.3) : rand(0.3, 0.42), dash: 0, counter: false });
      }
    }
    // (and not through each other)
    for (const o of scraps) {
      if (o === w) continue;
      const ox = w.x - o.x;
      const oz = w.z - o.z;
      const od = Math.hypot(ox, oz) || 1e-3;
      if (od < 1.3) {
        tx += (ox / od) * (1.3 - od) * 2.4;
        tz += (oz / od) * (1.3 - od) * 2.4;
      }
    }
    const k = 1 - Math.exp(-dt * grip);
    sc.vx += (tx - sc.vx) * k;
    sc.vz += (tz - sc.vz) * k;
  }
}

/** One of theirs on its way: how fast they're stepping in (m/s) */
function throwing(s: PlayerState, w: Person, sc: Scrap, d: number, ux: number, uz: number, dt: number): number {
  // (you're down: not this one, then; but one that's already on its way is seen through)
  if (s.thrown && sc.wind > 0) {
    sc.mode = 'square';
    return 0;
  }
  if (sc.wind > 0) {
    if ((sc.wind -= dt) <= 0) {
      sc.bt = 0;
      sc.dash = clamp(d - BLOWS[sc.combo[0]].near, -0.1, 0.6);
      sfx('swing', w.x, w.y + 1.3, w.z, 0.6);
    }
    return 0;
  }
  const blow = sc.combo[sc.i];
  const m = BLOWS[blow];
  const was = sc.bt;
  const good = handy(w);
  const tempo = good ? HANDY_TEMPO : TEMPO;
  sc.bt += dt * tempo;
  // (you were there a moment ago)
  if (!sc.landed && !sc.went && !s.thrown && missed() && sc.bt >= m.hit[0] - 0.03 && was < m.hit[1] && d < m.reach + 2) {
    sc.went = true;
    if (gotAway(s)) {
      neat();
      overreach(w, sc, ux, uz);
      return 0;
    }
  }
  if (!sc.landed && !s.thrown && sc.bt >= m.hit[0] && was < m.hit[1]) {
    const facing = Math.abs(wrap(Math.atan2(ux, uz) - w.yaw));
    if (d < m.reach + 0.24 && facing < 0.7 && s.y - w.y < 0.75 && w.y - s.y < 1 && hitYou(s, blow, ux, uz)) {
      sc.landed = true;
      sc.quiet = 0;
      if (m.send) {
        // (off your feet, however it was: out from under you, or right across the grass)
        const [out, up] = blow === 'sweep' ? [3.2, 4] : blow === 'finish' ? [9, 5.6] : [7.4, 5.2];
        knockOff(s, out, ux, uz, up);
        cryOut(w, 4);
        won(w);
      }
    }
  }
  const more = !s.thrown && sc.i + 1 < sc.combo.length && (!BLOWS[sc.combo[sc.i + 1]].send || sc.landed || good);
  if (more && sc.bt >= m.next) {
    sc.i++;
    sc.bt = 0;
    sc.landed = sc.went = false;
    sc.dash = clamp(d - BLOWS[sc.combo[sc.i]].near, -0.1, 0.8);
    sfx('swing', w.x, w.y + 1.3, w.z, BLOWS[sc.combo[sc.i]].send ? 1.2 : 0.8);
  } else if (sc.bt >= m.len) {
    sc.mode = 'square';
    sc.wait = good ? rand(0.3, 0.85) : rand(0.7, 1.7);
    pause = rand(0.15, 0.5);
    if (turn === w) turn = null;
  }
  return (sc.dash / m.in) * stride(sc.bt / m.in) * tempo;
}

/** You're on your back: that'll do, for some of them; and the rest give you a moment */
function won(w: Person) {
  for (const o of scraps) {
    if (!o.scrap!.angry) continue;
    o.scrap!.wait = rand(1.2, 2.2);
    if (o !== w && Math.random() < 0.5) calm(o);
  }
  // (somebody who can fight isn't done with you)
  if (Math.random() < 0.55 && !handy(w)) w.scrap!.quiet = BORED - 1.6;
}

/* --- How they're drawn ---------------------------------------------------------------------------- */

const place: Place = { x: 0, y: 0, z: 0, yaw: 0, size: 1, vx: 0, vz: 0, legs: { hx: 0.09, hy: 0.935, hz: 0, thigh: 0.44, shin: 0.43 }, away: false };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const want = { as: GUARD as Drawing, quick: SETTLED as number };

/** What they've got their body doing, or null if it's nothing to do with this */
function doing(w: Person, sc: Scrap): typeof want | null {
  if (w.react === Act.Stagger && w.rocked) {
    const { side, hard, front, reels, legs } = w.rocked;
    // (a kick has them folded over it, or their legs from under them, till they've got their breath back)
    if (reels && (legs || w.reactT > 0.1) && w.reactT < reels - 0.22) {
      want.as = legs ? BUCKLED : WINDED;
      want.quick = legs ? 18 : 10.4;
      return want;
    }
    const fresh = w.reactT < 0.16;
    if (w.rocked.low && fresh) {
      want.as = WINDED;
      want.quick = 24;
      return want;
    }
    want.as = fresh ? (front < 0 ? PITCHED : REELS[hard > 0.8 ? 'cross' : 'jab'][side > 0 ? 0 : 1]) : GUARD;
    want.quick = fresh ? 26 : 10;
    // (somebody who won't be fighting only gets their balance back)
    return fresh || sc.angry ? want : null;
  }
  if (!sc.angry || w.react !== Act.Fight) return null;
  if (sc.slip < SLIP) {
    want.as = DODGES[sc.slipWay];
    want.quick = 30;
    return want;
  }
  if (sc.mode === 'throw') {
    if (sc.wind > 0) {
      want.as = WOUND;
      want.quick = 15;
      return want;
    }
    return Object.assign(want, during(sc.combo[sc.i], sc.bt));
  }
  if (sc.cover <= 0) return Object.assign(want, ready(sim.time + w.seed * 5));
  want.as = COVERED;
  want.quick = 28;
  return want;
}

/** Whether their hands are closed */
export const clenched = (w: Person) => !!w.scrap?.angry && w.scrap.left > 0.55;

/** Their pose, as worked out for whatever else they're doing, with this laid over it. (dt 0: as they were last drawn) */
export function scrapPose(w: Person, o: Pose, dt: number, size: number, legs: Legs) {
  const sc = w.scrap!;
  const b = sc.body;
  if (dt > 0) {
    if (floored(w) || w.limp) {
      sc.left = 0;
      b.end();
      return;
    }
    const to = doing(w, sc);
    // (stepping into one isn't running)
    const running = (sc.mode === 'square' && w.gait > 2.5) || w.hop > 0.03;
    Object.assign(place, { x: w.x, y: w.y, z: w.z, yaw: w.yaw + w.spin, size, vx: sc.vx, vz: sc.vz, legs, away: running });
    if (!to && sc.left <= 0) return;
    if (to && (sc.left <= 0 || !b.on)) {
      b.begin(
        {
          [J.Bend]: o.bend ?? 0, [J.Twist]: o.twist ?? 0, [J.Side]: o.side ?? 0,
          [J.ArmL]: o.armL.rx, [J.OutL]: o.armL.rz, [J.ElbL]: o.armL.bend,
          [J.ArmR]: o.armR.rx, [J.OutR]: o.armR.rz, [J.ElbR]: o.armR.bend,
          [J.Nod]: o.nod, [J.Look]: o.turn, [J.Tip]: o.lean, [J.Roll]: o.roll ?? 0,
          [J.HipR]: o.legR.rx, [J.KneeR]: o.legR.bend,
        },
        place,
      );
    }
    sc.left = to ? 1 : Math.max(0, sc.left - dt / 0.42);
    const g = dt * brawl.rate;
    if (to) b.step(to.as, to.quick, place, g);
    else b.step(GUARD, 8, place, g);
  }
  if (sc.left <= 0) return;
  const k = sc.left * sc.left * (3 - 2 * sc.left);
  const a = b.at;
  const arm = (l: { rx: number; rz: number; bend: number; end: number }, x: number, z: number, e: number) => {
    l.rx = mix(l.rx, x, k);
    l.rz = mix(l.rz, z, k);
    l.bend = mix(l.bend, Math.min(0, e), k);
    l.end *= 1 - k;
  };
  arm(o.armL, a[J.ArmL], a[J.OutL], a[J.ElbL]);
  arm(o.armR, a[J.ArmR], a[J.OutR], a[J.ElbR]);
  o.nod = mix(o.nod, a[J.Nod], k);
  o.turn = mix(o.turn, a[J.Look], k);
  o.bend = mix(o.bend ?? 0, a[J.Bend], k);
  o.twist = mix(o.twist ?? 0, a[J.Twist], k);
  o.side = mix(o.side ?? 0, a[J.Side], k);
  o.lean = mix(o.lean, a[J.Tip], k);
  o.roll = mix(o.roll ?? 0, a[J.Roll], k);
  o.yaw = (sc.angry ? a[J.Turn] : wrap(a[J.Turn])) * k;
  const kick = clamp(a[J.Kick], 0, 1);
  const lw = k * Math.max(b.hold, kick);
  for (let i = 0; i < 2; i++) {
    const l = i ? o.legR : o.legL;
    const q = b.legs[i];
    l.rx = mix(l.rx, q.rx, lw);
    l.rz = mix(l.rz, q.rz, lw);
    l.bend = mix(l.bend, q.bend, lw);
    l.end = mix(l.end, q.end, lw);
  }
  o.lift = mix(o.lift, -b.low, k * b.hold);
}
