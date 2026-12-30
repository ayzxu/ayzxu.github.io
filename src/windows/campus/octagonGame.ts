/* octagonGame — a fight, from the walk in to somebody's arm held up.

   It's the big fighting game's stand-up, and nothing on the ground: whoever's put down is counted over (or bounces straight back up, or
   doesn't get up at all), and the other one's sent off to wait. Each of them has a head, a body and two legs to look after,
   a chin that never comes back, and wind to do it all with. What a blow comes to is octagonRules.ts's, and what they throw it
   with octagonMoves.ts's; this is who's doing what, moment to moment. The state of it's all in octagonState.ts for
   everybody else to read.

   You're moved by the keys (`hands`), and they're moved by octagonBot.ts, and past that there's no difference between you: the same
   legs, the same rules, both ways. */

import { beatHard } from './hardMode';
import { keepIn, outside } from './octagon';
import { Brain, nothing, standIn, type Intent } from './octagonBot';
import { CARD, nextUp, onHard, recordFight, type Body } from './octagonCard';
import { beginDrill, drill, endDrill, heardDrill, stepDrill, warmedUp } from './octagonDrill';
import { decided, JUDGES, scored, work, type Work } from './octagonJudge';
import { STRIKES, type Button, type StrikeId } from './octagonMoves';
import {
  blowOf,
  briskness,
  clamp,
  costs,
  COUNTER,
  DODGE,
  DODGE_COSTS,
  dodging,
  flush,
  force,
  isHand,
  legHit,
  legOf,
  LOADS,
  meet,
  runsOn,
  sameSide,
  severity,
  stunnedAt,
  STUN_DRAINS,
  STUN_WAITS,
  STUNS,
  TOGETHER,
  towards,
  upperOf,
  wears,
  WIND_BACK,
  type Press,
} from './octagonRules';
import { changed, facingCam, fight, hands, letGo, other, say, since, tally, type Fighter, type Finish, type Health, type Phase, type Who } from './octagonState';

/* --- How long things go on for ----------------------------------------------------------------------- */

/** The clock on the screen runs this much quicker than the world: three minutes in an hour and a quarter of seconds */
/** How fast all of it goes, of the speed it's worked out at: a little under, so there's time to see one coming and to do something about it.
    (Whoever steps it says: OctagonStep.tsx, and OctagonCast.tsx for what's drawn) */
export const PACE = 0.9;
export const CLOCK = 2.4;
export const ROUND = 180;
/** The walk in, squaring up, between rounds, and once it's stopped (s) */
export const WALKOUT = 6.5;
export const FACEOFF = 3.8;
export const BREAK = 7.5;
export const STOPPED = 2.6;
/** Waiting for the cameras to have shown it again, and no longer */
const AGAIN = 9;
/** From going down to the referee starting to count, how long one of the counts is, and how many */
const TO_COUNT = 1.1;
const COUNTS = 0.92;
export const TEN = 10;
/** Nobody's let up before this one */
const NOT_BEFORE = 4;
/** Down and straight up again: how long down, and how long getting up is, either way (s) */
const BOUNCE = 1.15;
export const RISE = 1.9;
/** Where each of them starts from (m from the middle), and sits between rounds */
const MARK = 1.5;
const STOOL = 3.35;

/* --- What legs do -------------------------------------------------------------------------------------- */

/** Going forward, back and round (m/s); how quickly they're up to it (a second) */
const FORWARD = 2.35;
const BACK = 1.8;
const ROUNDABOUT = 1.95;
const LEGS = 10;
/** A burst: how much more than that, for how long, and what it takes */
const BURST = { more: 3.3, for: 0.2, costs: 5 };
/** Two taps the same way inside this are one (s) */
const TWICE = 0.27;
/** Middle to middle, as near as they get (m); and from the fence */
export const BODIES = 0.7;
export const OFF_FENCE = 0.42;
/** How quickly they come round to face them, and in the middle of throwing something (rad/s) */
const TURNS = 9;
const TURNS_THROWING = 1.6;
/** How much of their legs they've got while they throw each sort: a jab goes with you, a big kick's thrown from where you are */
const CARRIES = { straight: 0.6, round: 0.4, up: 0.35, over: 0.25, spin: 0.12 } as const;
const KICKING = 0.14;

/** All of it at once: every point of damage times this (it's what sets how long they last) */
const HURTS = 0.73;
/** Pressed too early, it's kept this long (s): long enough for three pressed as quick as anybody can to be a combination */
const KEEPS = 0.42;
const FEINTS = 0.15;

/* --- What nobody else needs to know about them ---------------------------------------------------------- */

type Ask = { id: StrikeId | null; press: Press | null; upper: boolean; toward: number; at: number };
type Corner = {
  body: Body;
  brain: Brain | null;
  intent: Intent;
  asks: Ask[];
  /** the last press that became a blow, for the other half of an uppercut */
  chord: { button: Button; at: number; n: number } | null;
  /** how fast their legs have them going, without whatever else is moving them */
  gx: number;
  gz: number;
  burst: { x: number; z: number; t: number } | null;
  shoved: { x: number; z: number };
  /** the step into what they're throwing (m) */
  step: number;
  /** what they've thrown on the trot, how long since, how many times over it's been the same, and how many have run on */
  thrown: StrikeId[];
  last: StrikeId | null;
  idle: number;
  again: number;
  combo: number;
  n: number;
  counter: number;
  /** what they're throwing was begun in time to be one */
  paying: boolean;
  /** how long 'hit' is this time; since their head was last hit, and their body; since their guard was */
  dazed: number;
  calm: number;
  sore: number;
  covered: number;
  broken: number;
  feint: number;
  slipNext: 1 | -1;
  /** kicks of theirs that've been checked: how long since the last */
  checked: number;
  /** how many times their body's gone, and each leg */
  gone: { body: number; left: number; right: number };
  /** put down, and it's not one to be counted */
  bounce: boolean;
  getUp: boolean;
  blocked: boolean;
  /** how long their hands have been up (s) */
  up: number;
  /** the button what they're throwing's thrown with: held down, it's wound up */
  button: Button | null;
  pressed: number;
  work: Work;
};
const corner = (body: Body, brain: Brain | null): Corner => ({
  body,
  brain,
  intent: nothing(),
  asks: [],
  chord: null,
  gx: 0,
  gz: 0,
  burst: null,
  shoved: { x: 0, z: 0 },
  step: 0,
  thrown: [],
  last: null,
  idle: 9,
  again: 0,
  combo: 0,
  n: 0,
  counter: 0,
  paying: false,
  dazed: 0,
  calm: 9,
  sore: 9,
  covered: 9,
  broken: 0,
  feint: 0,
  slipNext: 1,
  checked: 9,
  gone: { body: 0, left: 0, right: 0 },
  bounce: false,
  getUp: false,
  blocked: false,
  up: 0,
  button: null,
  pressed: 0,
  work: work(),
});
const YOURS: Body = { power: 1, speed: 1, chin: 1, cardio: 1, feet: 1 };
let corners: [Corner, Corner] = [corner(YOURS, null), corner(YOURS, null)];

const full = (): Health => ({ head: 100, body: 100, left: 100, right: 100 });
function fighter(who: Who, name: string, nick: string, lead: 1 | -1): Fighter {
  return {
    who,
    name,
    nick,
    x: who ? 4 : -4,
    z: 0,
    yaw: who ? -Math.PI / 2 : Math.PI / 2,
    vx: 0,
    vz: 0,
    lead,
    swapped: 9,
    act: 'wait',
    t: 0,
    strike: null,
    slipTo: 1,
    block: 0,
    low: false,
    guard: 100,
    health: full(),
    most: full(),
    wind: 100,
    gas: 100,
    stun: 0,
    chin: 1,
    rocked: 0,
    bodied: 0,
    buckled: 0,
    lame: 1,
    downs: 0,
    downsAll: 0,
    rising: 0,
    lay: null,
  };
}

/* --- Beginning and ending -------------------------------------------------------------------------------- */

let yourself: Brain | null = null;
/** Somebody to fight for you (0 … 1: how good they are), or nobody: for showing it off, and for the tests. It holds for whatever
    fight's on, and the next */
export function autopilot(level: number | null) {
  yourself = level === null ? null : standIn(level);
  corners[0].brain = yourself;
}

/** Nobody thinking for one of them: whoever asks says what they do, by what comes back, a frame at a time (the tests; or somebody to
    practise on, stood there) */
export function takeOver(who: Who): Intent {
  corners[who].brain = null;
  return Object.assign(corners[who].intent, nothing());
}

fight.foe = nextUp();

/** Whoever's asked for on the card, from the walk in */
export function startFight(foe = fight.foe, hard = false) {
  const n = clamp(Math.floor(foe) || 0, 0, CARD.length - 1);
  const f = hard ? onHard(CARD[n]) : CARD[n];
  letGo();
  corners = [corner(YOURS, yourself), corner(f.body, new Brain(f.body, f.mind, f.habits, f.switches))];
  corners[0].brain?.settle();
  // (nobody's ever been in here: a warm-up first)
  toWarm = !yourself && !warmedUp();
  heard = 0;
  drill.on = false;
  taps = { x: 0, z: 0, at: -9 };
  was = { x: 0, z: 0 };
  Object.assign(fight, {
    on: true,
    phase: 'walkout',
    t: 0,
    clock: 0,
    foe: n,
    hard,
    round: 1,
    rounds: f.title ? 5 : 3,
    left: ROUND,
    fighters: [fighter(0, 'Andy', 'You', 1), fighter(1, f.name, f.nick, f.lead)],
    tallies: [tally(), tally()],
    cards: Array.from({ length: JUDGES }, () => []),
    count: 0,
    winner: null,
    how: null,
    last: null,
    belt: false,
    events: [],
    said: 0,
    held: false,
  });
  Object.assign(fight.replay, { on: false, at: 0, of: 0, done: false });
  Object.assign(fight.ref, { x: 0, z: -1.3, yaw: 0, pose: 'watch', t: 0 });
  changed();
}
export function endFight() {
  if (!fight.on) return;
  fight.on = false;
  drill.on = false;
  // (whoever's next, for the next time)
  fight.foe = fight.winner === 0 ? nextUp() : fight.foe;
  letGo();
  changed();
}
/** Again against the same one, or on to the next */
export const againFight = () => startFight(fight.foe, fight.hard);
export const nextFight = () => startFight(Math.min(fight.foe + 1, CARD.length - 1), fight.hard);

const FULLY = { hurts: 1, tires: 1 };
/** How easy it's being made for you (octagonCard.ts): not at all on hard, nor for somebody who's only standing in for you */
const gentle = () => (fight.hard || corners[0].brain ? FULLY : CARD[fight.foe].gentle);
const tires = (f: Fighter) => (f.who === 0 ? gentle().tires : 1);

function phase(p: Phase) {
  fight.phase = p;
  fight.t = 0;
  changed();
}

/* --- What you're pressing ------------------------------------------------------------------------------------ */

const spare = nothing();
let taps = { x: 0, z: 0, at: -9 };
let was = { x: 0, z: 0 };

/** The keys, as something you want to do. Once a frame, before any of it's moved */
function read(h: Intent): { skip: boolean } {
  const [x, z] = [hands.right * facingCam.rx + hands.up * facingCam.ux, hands.right * facingCam.rz + hands.up * facingCam.uz];
  const far = Math.hypot(x, z);
  Object.assign(h, nothing());
  h.mx = far > 1 ? x / far : x;
  h.mz = far > 1 ? z / far : z;
  // (pressed the same way twice, near enough together)
  const pressed = far > 0.3 && Math.hypot(was.x, was.z) < 0.3;
  if (pressed) {
    const same = h.mx * taps.x + h.mz * taps.z > 0.85;
    h.burst = same && fight.clock - taps.at < TWICE;
    taps = h.burst ? { x: 0, z: 0, at: -9 } : { x: h.mx, z: h.mz, at: fight.clock };
  }
  h.block = hands.block;
  h.low = hands.low;
  const [you, they] = fight.fighters;
  const toward = towards(h.mx, h.mz, they.x - you.x, they.z - you.z);
  h.pull = hands.slip && toward < -0.4;
  h.slip = hands.slip && !h.pull;
  h.duck = hands.duck;
  h.swap = hands.swap;
  h.taunt = hands.taunt;
  h.mash = hands.presses.length > 0;
  // (on the floor, or on the way up from it, they're for getting up with, and nothing's thrown with what's left of them)
  const floored = you.act === 'down' || you.act === 'rise' || fight.phase !== 'fight';
  for (const p of hands.presses.splice(0)) if (!floored) press(p, far > 0.3 ? toward : 0);
  const { skip } = hands;
  hands.slip = hands.duck = hands.swap = hands.taunt = hands.skip = false;
  was = { x: h.mx, z: h.mz };
  return { skip };
}

/** One of the buttons: kept till it can be thrown, or, the hand and the leg of a side together, made into an uppercut, even with the
    first of them already on its way (so there's never any waiting to see whether there's another coming) */
function press(p: Press, toward: number) {
  const c = corners[0];
  const you = fight.fighters[0];
  const at = fight.clock;
  const pair = (b: Button) => sameSide(b, p.button) && isHand(b) !== isHand(p.button);
  const last = c.asks[c.asks.length - 1];
  if (last?.press && !last.upper && at - last.at <= TOGETHER && pair(last.press.button)) {
    last.upper = true;
    return;
  }
  const st = you.strike;
  if (c.chord && st && st.n === c.chord.n && at - c.chord.at <= TOGETHER && pair(c.chord.button) && !st.feint) {
    st.id = upperOf(p.button, you.lead);
    c.thrown[c.thrown.length - 1] = st.id;
    c.chord = null;
    return;
  }
  c.asks.push({ id: null, press: { ...p }, upper: false, toward, at });
  // (nobody means the last six)
  if (c.asks.length > 3) c.asks.shift();
}

/* --- Every frame ------------------------------------------------------------------------------------------------- */

/** On by dt */
export function stepFight(dt: number) {
  if (!fight.on || dt <= 0 || fight.held) return;
  // (with somebody else fighting for you, the keys only get on with it)
  const { skip } = read(corners[0].brain ? spare : corners[0].intent);
  if (corners[0].brain) corners[0].asks = corners[0].asks.filter((a) => !a.press);
  if (skip) skipOn();
  // (in small enough steps that it comes to the same however often the screen's drawn)
  const n = Math.max(1, Math.ceil(dt * 120 - 1e-6));
  for (let i = 0; i < n && fight.on; i++) {
    tick(dt / n);
    // (what's pressed is pressed the once)
    for (const c of corners) if (!c.brain) Object.assign(c.intent, { ask: null, burst: false, slip: false, duck: false, pull: false, swap: false, taunt: false, mash: false });
  }
}

/** On with it, where there's nothing to be done but watch */
function skipOn() {
  const { t } = fight;
  if (fight.phase === 'walkout' && t > 0.4) phase('faceoff');
  else if (fight.phase === 'faceoff' && t > 0.3) begin();
  else if (fight.phase === 'corner' && t > 0.8) next();
  else if (fight.phase === 'replay' && t > 0.3) fight.replay.done = true;
}

function tick(h: number) {
  fight.clock += h;
  fight.t += h;
  const [you, they] = fight.fighters;
  for (const f of fight.fighters) {
    f.t += h;
    f.swapped += h;
  }
  switch (fight.phase) {
    case 'walkout':
      walk(you, -1.9, 0, 0.75, h);
      walk(they, 1.9, 0, 0.75, h);
      if (fight.t >= WALKOUT) phase('faceoff');
      break;
    case 'faceoff': {
      const near = fight.t < FACEOFF - 1.3;
      walk(you, near ? -0.5 : -MARK, 0, 1.3, h);
      walk(they, near ? 0.5 : MARK, 0, 1.3, h);
      if (fight.t >= FACEOFF) begin();
      break;
    }
    case 'fight':
      if (drill.on) warming(h);
      else box(h);
      break;
    case 'count':
      counting(h);
      break;
    case 'corner':
      walk(you, -STOOL, 0, 2, h);
      walk(they, STOOL, 0, 2, h);
      if (fight.t >= BREAK) next();
      break;
    case 'stopped':
      settled(h);
      if (fight.t >= STOPPED) {
        Object.assign(fight.replay, { on: true, at: fight.replay.of - 1.6, done: false });
        phase('replay');
      }
      break;
    case 'replay':
      settled(h);
      if (fight.replay.done || fight.t >= AGAIN) {
        fight.replay.on = false;
        // (on their feet again, for the cards or for the look of it)
        for (const f of fight.fighters) if (f.who !== fight.winner) does(f, 'lost');
        lineUp();
        phase('result');
      }
      break;
    case 'result':
      walk(you, -0.72, 0.15, 1.6, h, 0);
      walk(they, 0.72, 0.15, 1.6, h, 0);
      if (fight.t > REVEAL && you.act === 'wait') for (const f of fight.fighters) does(f, fight.winner === null ? 'lost' : f.who === fight.winner ? 'won' : 'lost');
      break;
  }
  official(h);
}
/** How long they're kept waiting on the cards (s) */
export const REVEAL = 2.4;

/** The end of the night: the picture's cut to it, and they're nearly where they're wanted by then (or it's a referee going by right in front of
    the lens, and one of them stood behind the other) */
function lineUp() {
  for (const f of fight.fighters) {
    const s = f.who ? 1 : -1;
    Object.assign(f, { x: s * 1.05, z: -0.15, yaw: -s * 0.5, vx: 0, vz: 0, lay: null });
    Object.assign(corners[f.who], { gx: 0, gz: 0 });
  }
  Object.assign(fight.ref, { x: 0, z: -0.5, yaw: 0 });
  fight.begun++;
}

function does(f: Fighter, act: Fighter['act']) {
  f.act = act;
  f.t = 0;
  if (act !== 'strike') f.strike = null;
}

/** Off to somewhere, with nothing to hurry for; facing the other one, or some way */
function walk(f: Fighter, x: number, z: number, speed: number, h: number, facing?: number) {
  const c = corners[f.who];
  const o = fight.fighters[other(f.who)];
  const [dx, dz] = [x - f.x, z - f.z];
  const d = Math.hypot(dx, dz);
  const v = Math.min(speed, d * 3.5);
  const k = 1 - Math.exp(-6 * h);
  c.gx += ((d > 1e-3 ? (dx / d) * v : 0) - c.gx) * k;
  c.gz += ((d > 1e-3 ? (dz / d) * v : 0) - c.gz) * k;
  f.x += c.gx * h;
  f.z += c.gz * h;
  f.vx = c.gx;
  f.vz = c.gz;
  turn(f, facing ?? Math.atan2(o.x - f.x, o.z - f.z), 4, h);
  f.block *= Math.exp(-8 * h);
  if (f.act !== 'wait' && f.act !== 'won' && f.act !== 'lost') does(f, 'wait');
}
function turn(f: Fighter, to: number, rate: number, h: number) {
  const off = Math.atan2(Math.sin(to - f.yaw), Math.cos(to - f.yaw));
  f.yaw += clamp(off, -rate * h, rate * h);
}

let toWarm = false;
let heard = 0;
/** The horn, and off they go */
function begin() {
  fight.begun++;
  for (const f of fight.fighters) {
    const c = corners[f.who];
    f.x = f.who ? MARK : -MARK;
    f.z = 0;
    f.yaw = f.who ? -Math.PI / 2 : Math.PI / 2;
    f.vx = f.vz = c.gx = c.gz = 0;
    f.rocked = f.bodied = f.buckled = 0;
    f.stun = 0;
    f.downs = 0;
    f.guard = 100;
    f.lay = null;
    does(f, 'guard');
    Object.assign(c, { asks: [], chord: null, burst: null, shoved: { x: 0, z: 0 }, thrown: [], idle: 9, again: 0, combo: 0, counter: 0, broken: 0, work: work() });
    c.brain?.settle();
  }
  fight.left = ROUND;
  fight.count = 0;
  letGo();
  phase('fight');
  if (toWarm) {
    toWarm = false;
    heard = fight.said;
    beginDrill();
    return;
  }
  say({ kind: 'horn', by: 0, on: 1 });
}
/** The warm-up, on by h: nobody thinking for the other one but that, and the clock stopped. And once it's done with, back to their marks for the
    real thing */
function warming(h: number) {
  const { fighters } = fight;
  Object.assign(corners[1].intent, nothing());
  corners[1].asks.length = Math.min(corners[1].asks.length, 1);
  if (stepDrill(h, fighters[0], fighters[1], corners[1].intent)) {
    endDrill();
    fight.tallies = [tally(), tally()];
    begin();
    return;
  }
  for (const f of fighters) one(f, h);
  apart();
  const got = since(heard);
  heard = got.now;
  got.fresh.forEach(heardDrill);
}
/** The next round */
function next() {
  fight.round++;
  begin();
}

/** The end of one: the judges have a look at what they've got, and it's back to the corners, or that's the lot */
function horn() {
  say({ kind: 'end', by: 0, on: 1 });
  const [a, b] = [corners[0].work, corners[1].work];
  for (let j = 0; j < JUDGES; j++) fight.cards[j].push(scored(j, a, b, Math.random() * 2 - 1));
  const last = fight.round >= fight.rounds;
  for (const f of fight.fighters) {
    const c = corners[f.who];
    does(f, 'wait');
    f.rocked = f.bodied = f.buckled = 0;
    f.stun = 0;
    if (last) continue;
    // (a minute on a stool: some of it's back, the legs aren't, and not all the wind for the night ever is)
    f.gas = Math.min(100, f.gas + (100 - f.gas) * 0.42 * c.body.cardio);
    f.wind = Math.min(f.gas, f.wind + 60);
    f.most.head = Math.min(100, f.most.head + 9);
    f.most.body = Math.min(100, f.most.body + 7);
    f.health.head = Math.min(f.most.head, f.health.head + 40);
    f.health.body = Math.min(f.most.body, f.health.body + 22);
    f.guard = 100;
  }
  if (!last) {
    phase('corner');
    return;
  }
  const won = decided(fight.cards);
  fight.winner = won;
  fight.how = won === null ? 'draw' : 'cards';
  over();
  lineUp();
  phase('result');
}

/** That's it, whichever way it went: into the book */
function over() {
  const { winner, how } = fight;
  say({ kind: 'over', by: winner ?? 0, on: winner === null ? 1 : other(winner), how: how!, power: 1, strike: fight.last ?? undefined });
  // (somebody else's hands, and it's not you that's won it)
  if (corners[0].brain) return;
  fight.belt = recordFight(fight.foe, winner === null ? 'drawn' : winner === 0 ? 'won' : 'lost');
  if (winner === 0 && fight.hard) beatHard('fight');
}
/** Stopped: by whom, and how */
function stop(by: Who, how: Finish) {
  if (fight.how) return;
  fight.winner = by;
  fight.how = how;
  fight.count = 0;
  const loser = fight.fighters[other(by)];
  loser.rocked = loser.bodied = loser.buckled = 0;
  if (how === 'body' || how === 'legs') does(loser, 'folded');
  else if (loser.act !== 'down') does(loser, 'out');
  // (still falling, if they've only just been hit: the same fall)
  else loser.act = 'out';
  fight.replay.of = fight.clock;
  over();
  phase('stopped');
}
/** Once it's over: one of them glad, and the other where they are */
function settled(h: number) {
  const w = fight.fighters[fight.winner ?? 0];
  const c = corners[w.who];
  if (w.act !== 'won' && (w.act !== 'strike' || w.strike!.t >= STRIKES[w.strike!.id].end) && fight.t > 0.35) does(w, 'won');
  if (w.strike) w.strike.t += h * w.strike.pace;
  // (off a little way, and round the front of them)
  const l = fight.fighters[other(w.who)];
  const d = Math.hypot(w.x - l.x, w.z - l.z) || 1;
  const go = w.act === 'won' && d < 2.2 ? 1.1 : 0;
  const k = 1 - Math.exp(-5 * h);
  c.gx += (((w.x - l.x) / d) * go - c.gx) * k;
  c.gz += (((w.z - l.z) / d) * go - c.gz) * k;
  [w.x, w.z] = keepIn(w.x + c.gx * h, w.z + c.gz * h, OFF_FENCE);
  w.vx = c.gx;
  w.vz = c.gz;
  l.vx = l.vz = 0;
}

/* --- Fighting ------------------------------------------------------------------------------------------------------ */

function box(h: number) {
  const { fighters } = fight;
  const before = fight.left;
  fight.left = Math.max(0, fight.left - h * CLOCK);
  if (before > 10 && fight.left <= 10) say({ kind: 'ten', by: 0, on: 1 });
  const parted = fighters.some((f) => f.act === 'down' || f.act === 'rise');
  for (const f of fighters) {
    const c = corners[f.who];
    const o = fighters[other(f.who)];
    if (c.brain) c.brain.think(h, f, o, { counter: c.counter, free: c.asks.length === 0 }, c.intent);
    // (nobody's hit on their way down, or up: whoever's stood waits over there)
    if (parted && f.act !== 'down' && f.act !== 'rise') standOff(f, o, c.intent);
  }
  for (const f of fighters) {
    one(f, h);
    if (fight.phase !== 'fight') return;
  }
  apart();
  // (nobody's saved by it from the floor: it waits for them)
  if (fight.left <= 0 && !parted) horn();
}

/** Back out of the way of somebody who's down */
function standOff(f: Fighter, o: Fighter, i: Intent) {
  const d = Math.hypot(f.x - o.x, f.z - o.z) || 1;
  const go = d < 2.6 ? 1 : 0;
  Object.assign(i, nothing(), { mx: ((f.x - o.x) / d) * go, mz: ((f.z - o.z) / d) * go });
  corners[f.who].asks.length = 0;
}

/** One of them, on by h */
function one(f: Fighter, h: number) {
  const c = corners[f.who];
  const i = c.intent;
  c.idle += h;
  c.calm += h;
  c.sore += h;
  c.covered += h;
  c.checked += h;
  c.counter = Math.max(0, c.counter - h);
  c.broken = Math.max(0, c.broken - h);
  for (const k of ['rocked', 'bodied', 'buckled'] as const) {
    if (f[k] <= 0) continue;
    f[k] = Math.max(0, f[k] - h);
    if (f[k] === 0) {
      say({ kind: 'recovered', by: f.who, on: f.who, zone: k === 'rocked' ? 'head' : k === 'bodied' ? 'body' : 'leg' });
      changed();
    }
  }
  if (i.ask) c.asks.push({ id: i.ask, press: null, upper: false, toward: 0, at: fight.clock });
  while (c.asks.length && fight.clock - c.asks[0].at > KEEPS) c.asks.shift();

  /* what they're in the middle of */
  switch (f.act) {
    case 'hit':
      if (f.t >= c.dazed) does(f, 'guard');
      break;
    case 'slip':
    case 'duck':
    case 'pull':
      if (f.t >= DODGE[f.act].for) does(f, 'guard');
      break;
    case 'taunt':
      if (f.t >= 1.4) does(f, 'guard');
      break;
    case 'down':
      if (f.t >= BOUNCE) rise(f);
      break;
    case 'rise':
      if (f.t >= RISE) up(f);
      break;
  }
  cover(f, c, i, h);
  if (f.act === 'strike') swing(f, c, h);
  if (fight.phase !== 'fight') return;
  begins(f, c, i);
  legs(f, c, i, h);
  mend(f, c, h);
}

/** Their guard: up, down, and which way */
function cover(f: Fighter, c: Corner, i: Intent, h: number) {
  const st = f.strike;
  // called back before it's gone (the block tapped, and not held down all along)
  if (i.block && !c.blocked && f.act === 'strike' && st && !st.feint && st.landed === null && st.t < STRIKES[st.id].commit) {
    st.feint = true;
    c.feint = 0;
    f.wind = Math.min(f.gas, f.wind + STRIKES[st.id].cost * 0.6);
    c.thrown.pop();
    fight.tallies[f.who].thrown--;
    say({ kind: 'feint', by: f.who, on: other(f.who), strike: st.id });
  }
  c.blocked = i.block;
  const can = f.act === 'guard' && c.broken <= 0;
  const want = i.block && can ? 1 : 0;
  // (slow to come up on bad legs)
  const rate = want ? (f.rocked > 0 ? 9 : 17) : 15;
  f.block += (want - f.block) * (1 - Math.exp(-rate * h));
  c.up = want ? c.up + h : 0;
  if (f.block > 0.05 || i.block) f.low = i.block ? i.low : f.low;
}

/** Whether there's anything to be begun, and beginning it */
function begins(f: Fighter, c: Corner, i: Intent) {
  const idle = f.act === 'guard';
  if (f.act === 'down' || f.act === 'rise' || f.act === 'hit') return;
  if (idle && i.swap && f.swapped > 0.7) {
    f.lead = f.lead > 0 ? -1 : 1;
    f.swapped = 0;
    c.thrown = [];
  }
  if (idle && i.taunt) {
    does(f, 'taunt');
    return;
  }
  const after = f.act === 'strike' && f.strike!.landed !== null && f.strike!.t >= STRIKES[f.strike!.id].chain;
  if ((idle || after) && (i.slip || i.duck || i.pull) && f.wind > 2) {
    const o = fight.fighters[other(f.who)];
    // (off the outside of whichever hand's coming; or one way and then the other)
    const st = o.act === 'strike' ? o.strike : null;
    if (st) f.slipTo = (STRIKES[st.id].side === 'lead') === o.lead > 0 ? -1 : 1;
    else f.slipTo = c.slipNext;
    c.slipNext = f.slipTo > 0 ? -1 : 1;
    does(f, i.pull ? 'pull' : i.duck ? 'duck' : 'slip');
    f.wind = Math.max(0, f.wind - DODGE_COSTS * (f.wind < 25 ? 1.6 : 1));
    c.asks.length = 0;
    return;
  }
  const ask = c.asks[0];
  if (!ask || f.swapped < 0.2) return;
  const o = fight.fighters[other(f.who)];
  const id = ask.upper ? upperOf(ask.press!.button, f.lead) : (ask.id ?? blowOf(ask.press!, f.lead, ask.toward, Math.hypot(o.x - f.x, o.z - f.z)));
  if (!idle) {
    if (f.act === 'strike') {
      const st = f.strike!;
      const s = STRIKES[st.id];
      if (st.feint) {
        if (c.feint < 0.06) return;
      } else {
        // (one that runs on comes as soon as the last's home; anything else waits for more of them to be back; and there's
        // getting over one that hit nothing)
        const on = runsOn(c.thrown, id);
        const lost = st.landed === 'missed' || st.landed === 'slipped';
        const from = (on ? s.chain : s.chain + (s.end - s.chain) * 0.6) + (lost ? (s.end - s.chain) * 0.35 : 0);
        if (st.t < from) return;
      }
    } else if (f.t < 0.2) return;
  }
  c.asks.shift();
  throws(f, c, id, ask.press?.button ?? null, ask.at);
}

function throws(f: Fighter, c: Corner, id: StrikeId, button: Button | null, at: number) {
  const s = STRIKES[id];
  const o = fight.fighters[other(f.who)];
  if (c.idle > 0.5 && f.act !== 'strike') {
    c.thrown = [];
    c.combo = 0;
  }
  const on = c.thrown.length > 0 && runsOn(c.thrown, id);
  // (the same thing again, and again soon after: they've seen it, and the arm's tired of it)
  c.again = c.last === id && (f.act === 'strike' || c.idle < 1.1) ? c.again + 1 : 1;
  c.combo = on ? c.combo + 1 : 0;
  c.thrown.push(id);
  if (c.thrown.length > 6) c.thrown.shift();
  c.last = id;
  const leg = s.limb === 'leg' ? f.health[legOf(f, id)] : 100;
  const pace = c.body.speed * briskness(f.wind / 100) * (on ? 1.09 : 1) * (c.again > 2 ? 0.92 : 1) * (f.rocked > 0 ? 0.86 : 1) * (0.86 + 0.14 * Math.min(1, leg / 40)) * (f.bodied > 0 ? 0.9 : 1);
  const cost = costs(s, null, c.again) * tires(f);
  f.wind = Math.max(0, f.wind - cost);
  f.gas = Math.max(30, f.gas - cost * (f.wind > 35 ? 0.09 : 0.2) / c.body.cardio);
  does(f, 'strike');
  f.strike = { id, n: ++c.n, t: 0, pace, landed: null, feint: false, load: 0, loading: false };
  c.button = button;
  c.pressed = at;
  // (in as far as it needs, and no further)
  const far = Math.hypot(o.x - f.x, o.z - f.z);
  c.step = clamp(far - Math.max(s.near + 0.2, s.reach * 0.78), 0, s.step);
  c.paying = c.counter > 0;
  c.counter = 0;
  c.chord = button ? { button, at, n: c.n } : null;
  fight.tallies[f.who].thrown++;
  say({ kind: 'throw', by: f.who, on: o.who, strike: id, zone: s.zone, combo: c.combo });
}
/** What they've thrown, on its way, and getting there */
function swing(f: Fighter, c: Corner, h: number) {
  const st = f.strike!;
  const s = STRIKES[st.id];
  if (st.feint) {
    c.feint += h;
    if (c.feint >= FEINTS) back(f, c);
    return;
  }
  if (winds(f, c, h)) return;
  const before = st.t;
  st.t += h * st.pace;
  if (before < s.hit && st.t >= s.hit) arrives(f, c);
  if (f.act === 'strike' && f.strike === st && st.t >= s.end) back(f, c);
}
/** Held down, one that's not gone yet's drawn back again, for as long as it's held (up to a point), and there's more behind it; and it goes the
    moment it's let go of. Not till it's been down longer than anybody taps a key for, though: till then it only waits a little, on the way */
const SOONEST = 0.1;
const TAP = 0.16;
function winds(f: Fighter, c: Corner, h: number): boolean {
  const st = f.strike!;
  const s = STRIKES[st.id];
  const held = !c.brain && c.button !== null && hands.held[c.button] && !st.feint && st.landed === null;
  if (!held || st.load >= 1 || (!st.loading && (st.t < Math.max(SOONEST, s.commit * 0.8) || st.t > Math.max(SOONEST, s.commit) + 0.03))) {
    if (st.loading) {
      st.loading = false;
      // (paid for as it goes)
      f.wind = Math.max(0, f.wind - s.cost * LOADS.costs * st.load * tires(f));
      c.button = null;
    }
    return false;
  }
  if (!st.loading && fight.clock - c.pressed < TAP) {
    st.t += h * st.pace * 0.3;
    return true;
  }
  st.loading = true;
  st.load = Math.min(1, st.load + h / LOADS.for);
  // (back to the start of it, near enough: there's all of it still to come)
  const to = s.commit * 0.35;
  st.t = to + (st.t - to) * Math.exp(-16 * h);
  c.idle = 0;
  return true;
}
function back(f: Fighter, c: Corner) {
  does(f, 'guard');
  c.idle = 0;
}

/** It's got there: whatever there is of them there */
function arrives(f: Fighter, c: Corner) {
  const st = f.strike!;
  const s = STRIKES[st.id];
  const o = fight.fighters[other(f.who)];
  const oc = corners[o.who];
  const [dx, dz] = [o.x - f.x, o.z - f.z];
  const far = Math.hypot(dx, dz) || 1e-6;
  const [ax, az] = [dx / far, dz / far];
  const to = Math.atan2(dx, dz);
  const off = Math.atan2(Math.sin(to - f.yaw), Math.cos(to - f.yaw));
  /** the limb it's with: 1 their left. (It comes at the other one from the other side) */
  const limb: 1 | -1 = (s.side === 'lead') === f.lead > 0 ? 1 : -1;
  const m = meet({ strike: s, far, off, act: o.act, t: o.t, slipTo: o.slipTo, from: limb > 0 ? -1 : 1, block: o.block, low: o.low, guard: o.guard, up: oc.up });
  st.landed = m.landed;
  /* where, and which way it was going */
  const along = s.path === 'round' || s.path === 'spin' ? 0.4 : 1;
  const across = s.path === 'round' || s.path === 'spin' ? -limb * 0.9 : 0;
  // (left of the way they face is (cos, −sin): that's (az, −ax) for a way (ax, az))
  let [vx, vy, vz] = [ax * along + az * across, s.path === 'up' ? 1.1 : s.path === 'over' ? -0.45 : 0, az * along - ax * across];
  const len = Math.hypot(vx, vy, vz);
  [vx, vy, vz] = [vx / len, vy / len, vz / len];
  const y = s.zone === 'head' ? 1.62 : s.zone === 'body' ? 1.12 : 0.48;
  const spot = { x: o.x - ax * 0.12, y, z: o.z - az * 0.12, dx: vx, dy: vy, dz: vz };
  const event = { kind: 'land' as const, by: f.who, on: o.who, strike: st.id, zone: s.zone, landed: m.landed, combo: c.combo, ...spot };
  const counter = c.paying;
  c.paying = false;

  if (m.landed === 'missed' || m.landed === 'slipped') {
    f.wind = Math.max(0, f.wind - costs(s, m.landed, c.again) * tires(f));
    if (m.landed === 'slipped') {
      oc.counter = COUNTER;
      // (nothing to stop them coming straight out of it)
      if (dodging(o.act, o.t)) o.t = Math.max(o.t, 0.2);
    }
    say({ ...event, power: 0 });
    return;
  }
  const t = fight.tallies[f.who];
  const pinned = outside(f.x, f.z).by > -0.8 && f.x * ax + f.z * az < 0;
  const mid = o.act === 'strike' && o.strike && !o.strike.feint ? o.strike : null;
  const soft = o.who === 0 ? gentle().hurts : 1;
  const d =
    s.damage *
    HURTS *
    soft *
    m.worth *
    (m.landed === 'clean' ? flush(s, far) * (0.92 + 0.16 * Math.random()) : 1) *
    force({
      power: c.body.power * (s.limb === 'leg' ? 0.8 + 0.2 * Math.min(1, f.health[legOf(f, st.id)] / 50) : 1),
      wind: f.wind / 100,
      again: c.again,
      combo: c.combo,
      counter,
      pinned,
      open: !!mid && (mid.landed === null ? mid.t < STRIKES[mid.id].hit : mid.landed === 'missed' || mid.landed === 'slipped'),
      onto: Math.hypot(o.vx, o.vz) > 0.9 && towards(o.vx, o.vz, -dx, -dz) > 0.5,
      theirs: o.wind / 100,
      hurt: o.rocked > 0,
      cocky: o.act === 'taunt',
      load: st.load,
    });
  // (how hard it was, to look at and to hear: it's only what it takes off you that's ever let off)
  const power = clamp(d / soft / 26, 0, 1);

  if (m.landed === 'checked') {
    // shin to shin, and it's the one who threw it that's sorry
    const leg = legOf(f, st.id);
    hurtLeg(f, o.who, leg, 7 * (s.damage / 10));
    if (c.checked < 2.8 && fight.phase === 'fight') lame(f, leg);
    c.checked = 0;
    hurtLeg(o, f.who, legHit(o), d);
    oc.counter = COUNTER * 0.8;
    say({ ...event, power: 0.25 });
    if (fight.phase === 'fight') shove(oc, ax, az, 0.35);
    return;
  }
  if (m.landed === 'blocked') {
    o.guard = Math.max(0, o.guard - wears(s, s.zone === 'body' && !o.low) * (1 + LOADS.more * st.load));
    oc.covered = 0;
    if (s.damage >= 9) oc.counter = COUNTER * 0.8;
    if (s.zone === 'head') o.health.head = Math.max(1, o.health.head - d);
    else o.health.body = Math.max(1, o.health.body - d);
    o.wind = Math.max(0, o.wind - s.damage * 0.12);
    shove(oc, ax, az, 0.5 + 0.7 * power + (s.limb === 'leg' ? 0.6 : 0));
    say({ ...event, power: clamp(s.damage / 40, 0.05, 0.6) });
    return;
  }

  /* clean */
  t.landed++;
  t[s.zone]++;
  c.work.landed++;
  const w = s.zone === 'leg' ? 'legs' : s.zone;
  c.work[w] += d;
  oc.covered = 0;
  if (m.broke) {
    o.guard = 0;
    o.block = 0;
    oc.broken = 1.3;
    say({ kind: 'guardBreak', by: f.who, on: o.who, strike: st.id, zone: s.zone, ...spot });
  }
  fight.last = st.id;
  // (a trade, if theirs is already on its way and this isn't much; otherwise it's knocked out of them)
  const trades = !!mid && mid.landed === null && mid.t >= STRIKES[mid.id].commit && d < 9;
  if (!trades || m.broke) {
    oc.dazed = m.broke ? 0.55 : 0.1 + 0.34 * Math.min(1, (d / 26) * 1.25);
    if (o.act !== 'hit' || oc.dazed > 0.2) does(o, 'hit');
    oc.asks.length = 0;
    oc.thrown = [];
  }
  shove(oc, ax, az, 0.35 + 1.5 * power + (st.id === 'teep' ? 1.9 : st.id === 'spinBackKick' ? 1.6 : s.zone === 'body' && s.limb === 'leg' ? 0.5 : 0));
  say({ ...event, power, counter, combo: c.combo });

  if (s.zone === 'head') hurtHead(o, f.who, d);
  else if (s.zone === 'body') hurtBody(o, f.who, d);
  else hurtLeg(o, f.who, legHit(o), d, true);
}
function shove(c: Corner, ax: number, az: number, by: number) {
  c.shoved.x += ax * by;
  c.shoved.z += az * by;
}

/** How near somebody is to being rocked, 0 … 1: for whoever shows it (OctagonHud.tsx) */
export function dazeOf(who: Who): number {
  const f = fight.fighters[who];
  const c = corners[who];
  return f && c ? clamp(f.stun / stunnedAt(f.chin, c.body.chin), 0, 1) : 0;
}

/* --- What it does to them ---------------------------------------------------------------------------------------------- */

function hurtHead(o: Fighter, by: Who, d: number) {
  if (drill.on) return;
  const c = corners[o.who];
  const legsGone = o.rocked > 0;
  o.health.head = Math.max(0, o.health.head - d);
  o.most.head = Math.max(25, o.most.head - d * 0.3);
  o.stun += d * STUNS;
  c.calm = 0;
  const full = stunnedAt(o.chin, c.body.chin);
  const gone = o.health.head <= 0;
  // down, if they were on bad legs already and there's more of it; or if it's just that hard
  if ((legsGone && (gone || d >= 15 || o.stun >= full * 0.95)) || d >= 19 * c.body.chin || (gone && d >= 12)) {
    down(o, by, d);
    return;
  }
  // (nothing left up there, but it was only a small one: they're still stood, just)
  if (gone) o.health.head = 16;
  if (!legsGone && (gone || o.stun >= full)) {
    o.rocked = 3.1 + 1.6 * (1 - o.chin);
    o.chin = Math.max(0, o.chin - 0.11);
    o.stun = full * 0.3;
    corners[by].work.rocked++;
    say({ kind: 'rocked', by, on: o.who, strike: fight.last ?? undefined, zone: 'head', power: clamp(d / 26, 0.3, 1), x: o.x, y: 1.6, z: o.z });
    changed();
  } else if (legsGone) o.rocked = Math.max(o.rocked, 1.8);
}

function hurtBody(o: Fighter, by: Who, d: number) {
  const c = corners[o.who];
  o.health.body = Math.max(0, o.health.body - d);
  o.most.body = Math.max(20, o.most.body - d * 0.42);
  // (it's where the wind is; and the less there was, the more of the night's goes with it)
  const short = 1 - o.wind / 100;
  o.wind = Math.max(0, o.wind - d * 0.75);
  o.gas = Math.max(30, o.gas - d * (0.16 + 0.3 * short));
  c.sore = 0;
  if (o.health.body > 0) return;
  c.gone.body++;
  if (o.bodied > 0 || c.gone.body > 2) {
    stop(by, 'body');
    return;
  }
  o.bodied = 3.6;
  o.health.body = 20;
  o.wind *= 0.45;
  o.chin = Math.max(0, o.chin - 0.05);
  corners[by].work.rocked++;
  say({ kind: 'bodied', by, on: o.who, strike: fight.last ?? undefined, zone: 'body', power: clamp(d / 26, 0.3, 1), x: o.x, y: 1.1, z: o.z });
  changed();
}

function hurtLeg(o: Fighter, by: Who, leg: 'left' | 'right', d: number, kicked = false) {
  o.health[leg] = Math.max(kicked ? 0 : 1, o.health[leg] - d);
  o.most[leg] = o.health[leg];
  if (o.health[leg] > 0) return;
  if (++corners[o.who].gone[leg] > 1) {
    stop(by, 'legs');
    return;
  }
  o.health[leg] = o.most[leg] = 26;
  corners[by].work.rocked++;
  lame(o, leg);
}
/** A leg that won't hold them, for a bit */
function lame(o: Fighter, leg: 'left' | 'right') {
  o.buckled = 3.4;
  o.lame = leg === 'left' ? 1 : -1;
  say({ kind: 'buckled', by: other(o.who), on: o.who, strike: fight.last ?? undefined, zone: 'leg', power: 0.6, x: o.x, y: 0.5, z: o.z });
  changed();
}

function down(o: Fighter, by: Who, d: number) {
  const c = corners[o.who];
  const how = severity(d, o.health.head, o.chin, o.downsAll, c.body.chin, Math.random() * 2 - 1);
  o.downs++;
  o.downsAll++;
  fight.tallies[by].downs++;
  corners[by].work.downs++;
  o.chin = Math.max(0, o.chin - 0.15);
  o.rocked = o.bodied = 0;
  o.stun = 0;
  o.rising = 0;
  o.lay = null;
  o.block = 0;
  c.asks.length = 0;
  c.burst = null;
  corners[by].counter = 0;
  does(o, 'down');
  say({ kind: 'down', by, on: o.who, strike: fight.last ?? undefined, zone: 'head', power: how === 'cold' ? 1 : how === 'count' ? 0.85 : 0.65, x: o.x, y: 1.5, z: o.z });
  if (how === 'cold') stop(by, 'ko');
  else if (o.downs >= 3) stop(by, 'tko');
  else {
    // (a count's worth of a rest: enough to go on with)
    o.health.head = Math.max(o.health.head, 34 + 16 * o.chin);
    o.most.head = Math.max(o.most.head, o.health.head + 8);
    c.bounce = how === 'flash';
    c.getUp = false;
    if (!c.bounce) {
      fight.count = 0;
      phase('count');
    } else changed();
  }
}
/** Getting up, from wherever they've ended up lying */
function rise(f: Fighter) {
  if (f.lay) {
    [f.x, f.z] = keepIn(f.lay.x, f.lay.z, OFF_FENCE);
    f.yaw = f.lay.yaw;
  }
  does(f, 'rise');
}
function up(f: Fighter) {
  f.lay = null;
  f.rising = 0;
  // (up isn't right again)
  f.rocked = 0.7;
  f.guard = Math.max(f.guard, 50);
  does(f, 'guard');
  say({ kind: 'up', by: f.who, on: f.who, x: f.x, y: 0, z: f.z });
  changed();
}

/** One of them's on the floor and the referee's over them; the other's as far off as there is */
function counting(h: number) {
  const f = fight.fighters.find((q) => q.act === 'down' || q.act === 'rise');
  if (!f) {
    phase('fight');
    return;
  }
  const c = corners[f.who];
  const o = fight.fighters[other(f.who)];
  const oc = corners[o.who];
  // (away to the corner that's furthest from them)
  const d = Math.hypot(f.x, f.z);
  const [tx, tz] = d > 0.3 ? [(-f.x / d) * 3.4, (-f.z / d) * 3.4] : [o.x >= 0 ? 3.4 : -3.4, 0];
  if (o.act === 'strike') {
    o.strike!.t += h * o.strike!.pace;
    if (o.strike!.t >= STRIKES[o.strike!.id].end) back(o, oc);
  } else walk(o, tx, tz, 2, h);
  f.vx = f.vz = c.gx = c.gz = 0;
  mend(o, oc, h);
  if (f.act === 'rise') {
    if (f.t < RISE) return;
    up(f);
    for (const q of [f, o]) {
      does(q, 'guard');
      corners[q.who].brain?.settle();
    }
    Object.assign(fight.ref, { pose: 'start', t: 0 });
    fight.count = 0;
    phase('fight');
    return;
  }
  /* getting it back together: pushed at, it comes; left, it goes; and it comes slower each time they've been down */
  if (c.brain) c.brain.think(h, f, o, { counter: 0, free: false }, c.intent);
  const each = (0.052 + 0.045 * f.chin) * c.body.chin * 0.86 ** Math.max(0, f.downsAll - 1);
  if (c.intent.mash) f.rising = Math.min(1, f.rising + each);
  f.rising = Math.max(0, f.rising - h * 0.13);
  c.intent.mash = false;
  if (f.rising >= 0.995) c.getUp = true;
  if (c.getUp) f.rising = 1;
  const n = Math.floor((fight.t - TO_COUNT) / COUNTS);
  if (n > fight.count) {
    fight.count = Math.min(TEN, n);
    say({ kind: 'count', by: o.who, on: f.who, count: fight.count });
    changed();
  }
  if (c.getUp && fight.count >= NOT_BEFORE) rise(f);
  else if (fight.count >= TEN) stop(o.who, 'ko');
}

/* --- Getting about, and getting it back ----------------------------------------------------------------------------------- */

function legs(f: Fighter, c: Corner, i: Intent, h: number) {
  const o = fight.fighters[other(f.who)];
  const [dx, dz] = [o.x - f.x, o.z - f.z];
  const far = Math.hypot(dx, dz) || 1e-6;
  const [ax, az] = [dx / far, dz / far];
  const st = f.act === 'strike' && !f.strike!.feint ? f.strike : null;
  const s = st ? STRIKES[st.id] : null;
  const down = f.act === 'down' || f.act === 'rise';
  /* how much of them there is to go anywhere with */
  let k = c.body.feet * (0.72 + 0.28 * Math.min(1, f.wind / 45)) * (0.62 + 0.38 * Math.min(1, Math.min(f.health.left, f.health.right) / 65));
  if (f.block > 0.4) k *= 0.62;
  if (s) k *= s.limb === 'leg' ? KICKING : CARRIES[s.path];
  if (f.act === 'slip' || f.act === 'duck' || f.act === 'pull') k *= 0.4;
  if (f.act === 'hit') k *= 0.25;
  if (f.act === 'taunt') k *= 0.3;
  if (f.rocked > 0) k *= 0.6;
  if (f.bodied > 0) k *= 0.55;
  if (f.buckled > 0) k *= 0.5;
  if (down) k = 0;
  const toward = i.mx * ax + i.mz * az;
  const round = i.mx * az - i.mz * ax;
  const go = toward * (toward > 0 ? FORWARD : BACK) * k;
  const side = round * ROUNDABOUT * k;
  const e = 1 - Math.exp(-LEGS * h);
  c.gx += (ax * go + az * side - c.gx) * e;
  c.gz += (az * go - ax * side - c.gz) * e;
  if (i.burst && !c.burst && f.wind > BURST.costs && (f.act === 'guard' || (s && st!.t < s.commit && s.limb === 'hand')) && f.rocked <= 0 && f.buckled <= 0) {
    const m = Math.hypot(i.mx, i.mz) || 1;
    c.burst = { x: i.mx / m, z: i.mz / m, t: 0 };
    f.wind -= BURST.costs;
  }
  let [vx, vz] = [c.gx, c.gz];
  if (c.burst) {
    const b = c.burst;
    b.t += h;
    // (off hard, and gone)
    const v = BURST.more * Math.max(0, 1 - b.t / BURST.for) * k ** 0.5 * c.body.feet;
    vx += b.x * v;
    vz += b.z * v;
    if (b.t >= BURST.for) c.burst = null;
  }
  if (st && s && st.t < s.hit && c.step > 0) {
    // (the step into it: all of it done as it lands)
    const v = st.loading ? 0 : ((c.step * Math.PI) / (2 * s.hit)) * Math.sin((Math.PI * st.t) / s.hit) * st.pace;
    vx += Math.sin(f.yaw) * v;
    vz += Math.cos(f.yaw) * v;
  }
  vx += c.shoved.x;
  vz += c.shoved.z;
  const fade = Math.exp(-7.5 * h);
  c.shoved.x *= fade;
  c.shoved.z *= fade;
  f.vx = vx;
  f.vz = vz;
  [f.x, f.z] = keepIn(f.x + vx * h, f.z + vz * h, OFF_FENCE);
  if (!down) turn(f, Math.atan2(dx, dz), st ? TURNS_THROWING : f.rocked > 0 ? 5 : TURNS, h);
}

/** Not in the same place as each other */
function apart() {
  const [a, b] = fight.fighters;
  // (somebody on the floor's not in anybody's way)
  if (a.act === 'down' || b.act === 'down') return;
  for (let k = 0; k < 10; k++) {
    let [dx, dz] = [b.x - a.x, b.z - a.z];
    let d = Math.hypot(dx, dz);
    if (d >= BODIES) return;
    if (d < 1e-4) [dx, dz, d] = [1, 0, 1];
    const by = (BODIES - Math.hypot(b.x - a.x, b.z - a.z)) / 2 + 1e-4;
    [a.x, a.z] = keepIn(a.x - (dx / d) * by, a.z - (dz / d) * by, OFF_FENCE);
    [b.x, b.z] = keepIn(b.x + (dx / d) * by, b.z + (dz / d) * by, OFF_FENCE);
  }
}

function mend(f: Fighter, c: Corner, h: number) {
  const { health, most } = f;
  if (c.calm > 1 && f.rocked <= 0) health.head = Math.min(Math.max(most.head, health.head), health.head + 4.2 * h);
  if (c.sore > 2 && f.bodied <= 0) health.body = Math.min(Math.max(most.body, health.body), health.body + 0.7 * h);
  if (c.calm > STUN_WAITS) f.stun = Math.max(0, f.stun - STUN_DRAINS * h);
  if (c.covered > 0.9 && c.broken <= 0) f.guard = Math.min(100, f.guard + 17 * h);
  // wind: when they're not spending it
  const busy = f.act === 'strike' || c.idle < 0.35;
  const moving = Math.hypot(f.vx, f.vz) / FORWARD;
  let k = busy ? 0.12 : 1;
  k *= 1 - 0.3 * Math.min(1, moving);
  if (f.block > 0.4) k *= 0.6;
  if (f.bodied > 0) k *= 0.3;
  k *= 0.55 + 0.45 * (health.body / 100);
  f.wind = Math.min(Math.max(f.wind, f.gas), f.wind + WIND_BACK * c.body.cardio * k * h);
  if (f.wind > f.gas) f.wind = Math.max(f.gas, f.wind - 6 * h);
}

/* --- The referee ---------------------------------------------------------------------------------------------------------------- */

/** On the far side of them from the camera, out of the way of both; over whoever's down; and between them at the end */
function official(h: number) {
  const { ref, fighters } = fight;
  const [a, b] = fighters;
  const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
  let [x, z, yaw] = [mx, mz - 2, Math.atan2(mx - ref.x, mz - ref.z)];
  let pose = ref.pose;
  let speed = 2.3;
  const floored = fighters.find((f) => f.act === 'down' || f.act === 'out' || f.act === 'folded' || f.act === 'rise');
  switch (fight.phase) {
    case 'walkout':
      [x, z] = [0, -1.6];
      pose = 'watch';
      break;
    case 'faceoff':
      [x, z] = [0, fight.t < FACEOFF - 1.3 ? -0.62 : -1.7];
      pose = fight.t < FACEOFF - 1.3 ? 'part' : 'start';
      break;
    case 'corner':
      [x, z] = [0, -2.6];
      yaw = 0;
      pose = 'watch';
      break;
    case 'result':
      [x, z] = [0, -0.12];
      yaw = 0;
      pose = fight.t > REVEAL ? 'raise' : 'watch';
      speed = 1.6;
      break;
    default:
      if (floored) {
        const o = fighters[other(floored.who)];
        const d = Math.hypot(o.x - floored.x, o.z - floored.z) || 1;
        // (between them, a step off whoever's on the floor, and to the far side)
        [x, z] = [floored.x + ((o.x - floored.x) / d) * 0.55, floored.z + ((o.z - floored.z) / d) * 0.35 - 0.75];
        yaw = Math.atan2(floored.x - ref.x, floored.z - ref.z);
        speed = 3.4;
        pose = fight.how ? 'wave' : fight.phase === 'count' && fight.count > 0 ? 'count' : 'part';
      } else {
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz) || 1;
        // across the line between them, whichever side's further from the camera (and the side they're on already, if there's not much in it)
        let [nx, nz] = [-dz / d, dx / d];
        const on = (ref.x - mx) * nx + (ref.z - mz) * nz;
        if (-(nx * facingCam.ux + nz * facingCam.uz) * 1.4 - Math.sign(on) * 0.5 > 0) [nx, nz] = [-nx, -nz];
        // (and off past the one they're nearer, or they'd be in the middle of the picture, between the two of them)
        const past = (ref.x - mx) * dx + (ref.z - mz) * dz < 0 ? -1 : 1;
        [x, z] = [mx + nx * 1.5 + (dx / d) * past * 2.6, mz + nz * 1.5 + (dz / d) * past * 2.6];
        if (pose !== 'start' || ref.t > 0.9) pose = 'watch';
      }
  }
  if (pose !== ref.pose) {
    ref.pose = pose;
    ref.t = 0;
  }
  ref.t += h;
  [x, z] = keepIn(x, z, 0.5);
  const [dx, dz] = [x - ref.x, z - ref.z];
  const d = Math.hypot(dx, dz);
  if (d > 0.04) {
    const v = Math.min(speed, d * 3) * h;
    ref.x += (dx / d) * Math.min(v, d);
    ref.z += (dz / d) * Math.min(v, d);
  }
  const off = Math.atan2(Math.sin(yaw - ref.yaw), Math.cos(yaw - ref.yaw));
  ref.yaw += off * (1 - Math.exp(-7 * h));
}
