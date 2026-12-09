/* hoopsGame — 2-on-2 on half a court, first to 11: you and a teammate in
   red against two in white. Baskets are 2s, or 3s from outside the arc;
   whoever's scored on gets the ball back at the top. A rebound or steal by
   the defence has to be taken back out past the arc before it can count.

   Everyone else is a crowd person (crowd.ts) moved by fieldPlay.ts's
   helpers, so they still react to being barged into. The ball is a real one
   (ballPhysics.ts): shots, passes and blocks are launched and fly, rattle
   round the rim and bounce; catching is by being near it. Your side of it
   (moving, holding F to shoot, Q to pass, F to reach for a steal, jumping
   to block, dunking from close in) comes in as YouInput from Ballgames.tsx.
   The pickup game that was on the court sits it out on the sideline and
   cheers. */

import { people, SHIRTS, type Person } from './crowdSim';
import { floorAt, PITCHES } from './world';
import { pitchLocal, type Pitch } from './pitches';
import { HOOPS, type Hoop } from './venues';
import { balls, ballClock, launch, makeBall, shotAt, type Ball } from './ballPhysics';
import { benched, cheerBench, free, hands, holdAt, player, setMove, steer, unbench, yawTo } from './fieldPlay';
import { sfx } from './sfx';

export const TARGET = 11;
/** how near a court you need to be to start a game */
export const JOIN_RANGE = 16;

export type Side = 'us' | 'them';
type Who = Person | 'you';

/** You, as the game sees you each frame */
export type YouInput = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** your facing: forward is (−sin, −cos) */
  facing: number;
  /** feet above the floor (jumping) */
  up: number;
  /** F held (a shot charging), Q pressed (pass, or call for it), F pressed (reach for a steal) */
  shoot: boolean;
  pass: boolean;
  steal: boolean;
};

export type Phase = 'intro' | 'check' | 'live' | 'scored' | 'over';
type Flight = null | { kind: 'shot' | 'pass' | 'loose'; t: number; to?: Who; from?: Who };

type Match = {
  on: boolean;
  court: Pitch | null;
  hoop: Hoop | null;
  ball: Ball | null;
  mate: Person | null;
  opp: Person[];
  names: { mate: string; opp: [string, string] };
  score: { us: number; them: number };
  phase: Phase;
  /** seconds into the phase */
  t: number;
  poss: Side;
  holder: Who | null;
  flight: Flight;
  /** the ball's had a change of hands since it was last past the arc */
  clear: boolean;
  /** a shot on its way up: from where (for 2 or 3), by whom, cleared or not */
  shot: { by: Who; side: Side; dist: number; counts: boolean } | null;
  /** an NPC's shot gathering, before it leaves the hands */
  windup: { w: Person; t: number; layup: boolean } | null;
  /** your shot charging, 0 … ~1.2 (the sweet spot's about 0.8) */
  charge: number;
  /** when the ball was last scored through (ballPhysics' clock) */
  seenScore: number;
  /** a call for the ball (Q, off it), and when */
  called: number;
  /** who each of them is guarding, and spots off the ball */
  marks: Map<Person, Who>;
  spots: Map<Person, [number, number]>;
  think: number;
  stealT: number;
  /** a holder's seconds with it */
  held: number;
  /** the last thing that happened, for the HUD */
  banner: { text: string; tone: 'good' | 'bad' | 'info'; id: number } | null;
  lastPoints: number;
  winner: Side | null;
  version: number;
};

export const match: Match = {
  on: false,
  court: null,
  hoop: null,
  ball: null,
  mate: null,
  opp: [],
  names: { mate: '', opp: ['', ''] },
  score: { us: 0, them: 0 },
  phase: 'intro',
  t: 0,
  poss: 'us',
  holder: null,
  flight: null,
  clear: false,
  shot: null,
  windup: null,
  charge: 0,
  seenScore: -10,
  called: -10,
  marks: new Map(),
  spots: new Map(),
  think: 0,
  stealT: 0,
  held: 0,
  banner: null,
  lastPoints: 2,
  winner: null,
  version: 0,
};

/** Q pressed, from the keys or a button: a pass, or a call for it */
export const matchInput = { pass: false };

/** The shot in the air: what it'd be worth, and whether it counts (it
    wasn't taken back out first) */
export const shotPoints = () => (match.shot && match.shot.dist > frame.arc + 0.15 ? 3 : 2);
export const shotCounts = () => !match.shot || match.shot.counts;

/* --- The HUD listens --------------------------------------------------------------------- */

const listeners = new Set<() => void>();
export function subscribeMatch(f: () => void) {
  listeners.add(f);
  return () => listeners.delete(f);
}
export const matchVersion = () => match.version;
function changed() {
  match.version++;
  listeners.forEach((f) => f());
}
let bannerId = 0;
function say(text: string, tone: 'good' | 'bad' | 'info' = 'info') {
  match.banner = { text, tone, id: ++bannerId };
  changed();
}

/* --- The court, from the hoop: a along the court (out from under the rim), b across -------- */

const NAMES = ['Dev', 'Maya', 'Theo', 'Rosa', 'Kai', 'Nia', 'Omar', 'Iris', 'Jules', 'Priya', 'Sol', 'Wren', 'Ezra', 'Lena', 'Ravi', 'Tess', 'Milo', 'Ada'];
const RED = SHIRTS.indexOf('#c41230');
const WHITE = SHIRTS.indexOf('#f1efe9');
const rand = (a: number, b: number) => a + Math.random() * (b - a);

const frame = {
  /** across the court: (−nz, nx) */
  sx: 0,
  sz: 0,
  /** half the court's width, how far back to the half line, the 3-point arc */
  halfW: 7,
  depth: 12,
  arc: 6.75,
  /** the hoop's end, along the court's length (±1) */
  end: 1,
};

function setFrame(h: Hoop) {
  const c = h.court;
  frame.sx = -h.nz;
  frame.sz = h.nx;
  frame.halfW = c.wid / 2;
  const [hu] = pitchLocal(c, h.x, h.z);
  frame.end = Math.sign(hu) || 1;
  frame.depth = Math.abs(hu);
  // the arc, inside the sidelines on the narrower courts
  frame.arc = Math.min(6.75, frame.halfW - 0.75);
}

function toWorld(a: number, b: number): [number, number] {
  const h = match.hoop!;
  return [h.x + h.nx * a + frame.sx * b, h.z + h.nz * a + frame.sz * b];
}
function toLocal(x: number, z: number): [number, number] {
  const h = match.hoop!;
  const dx = x - h.x;
  const dz = z - h.z;
  return [dx * h.nx + dz * h.nz, dx * frame.sx + dz * frame.sz];
}
/** in the half court in play (a little slack on the lines) */
export function inBounds(x: number, z: number, slack = 0.25): boolean {
  const c = match.court!;
  const [u, v] = pitchLocal(c, x, z);
  const along = u * frame.end;
  return Math.abs(v) <= c.wid / 2 + slack && along <= c.len / 2 + slack && along >= -slack;
}
const hoopDist = (x: number, z: number) => Math.hypot(x - match.hoop!.x, z - match.hoop!.z);
const beyondArc = (x: number, z: number) => hoopDist(x, z) > frame.arc + 0.15;

/** Named spots for the offence to spread to */
function spots(): [number, number][] {
  const { arc, halfW, depth } = frame;
  const a = (v: number) => Math.min(v, depth - 1);
  const w = Math.min(arc * 0.72, halfW - 0.9);
  return [
    [a(arc + 1.3), 0],
    [a(arc * 0.72 + 0.9), w],
    [a(arc * 0.72 + 0.9), -w],
    [0.7, halfW - 0.8],
    [0.7, -(halfW - 0.8)],
    [a(4.4), 1.9],
    [a(4.4), -1.9],
  ];
}

/* --- Who's who --------------------------------------------------------------------------- */

const sideOf = (w: Who): Side => (w === 'you' || w === match.mate ? 'us' : 'them');
const players = (): Person[] => (match.mate ? [match.mate, ...match.opp] : [...match.opp]);
function posOf(w: Who, you: YouInput): [number, number] {
  return w === 'you' ? [you.x, you.z] : [w.x, w.z];
}
const teammateOf = (w: Who): Who => (w === 'you' ? match.mate! : w === match.mate ? 'you' : w === match.opp[0] ? match.opp[1] : match.opp[0]);
/** the other side's nearest to a point, and how near */
function nearestFoe(side: Side, x: number, z: number, you: YouInput): [Who | null, number] {
  const foes: Who[] = side === 'us' ? match.opp : ['you', match.mate!];
  let best: Who | null = null;
  let bd = Infinity;
  for (const f of foes) {
    const [fx, fz] = posOf(f, you);
    const d = Math.hypot(fx - x, fz - z);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  return [best, bd];
}

/* --- Starting and stopping --------------------------------------------------------------- */

/** The basketball court nearest you, if you're close enough to start a game on it */
export function courtNear(x: number, z: number): Hoop | null {
  let best: Hoop | null = null;
  let bd = JOIN_RANGE;
  for (const c of PITCHES) {
    if (c.kind !== 'basketball') continue;
    const h = HOOPS.find((o) => o.court === c && o.side === 1);
    if (!h) continue;
    const d = Math.hypot(c.x - x, c.z - z) - c.len / 2;
    if (d < bd) {
      bd = Math.max(0, d);
      best = h;
    }
  }
  return best;
}

function dress(w: Person, shirt: number) {
  w.look.shirt = shirt;
  w.look.sleeves = false;
  w.look.shorts = true;
  w.look.pack = -1;
  if (w.look.style === 3) w.look.style = 0;
}

export function startMatch(h: Hoop) {
  if (match.on) endMatch();
  setFrame(h);
  match.on = true;
  match.hoop = h;
  match.court = h.court;
  benched.add(h.court);
  match.hoop = h;
  // they come on from the sideline
  const names = [...NAMES].sort(() => Math.random() - 0.5);
  const [ex, ez] = toWorld(frame.arc * 0.6, frame.halfW + 1.5);
  const mate = player(ex, ez, 0);
  dress(mate, RED);
  const opp = [0, 1].map((k) => {
    const [x, z] = toWorld(frame.arc * 0.6 + 1.2 + k, frame.halfW + 1.8);
    const w = player(x, z, 0);
    dress(w, WHITE);
    return w;
  });
  match.mate = mate;
  match.opp = opp;
  match.names = { mate: names[0], opp: [names[1], names[2]] };
  const [bx, bz] = toWorld(frame.arc + 1.3, 0);
  const ball = makeBall('basket', bx, floorAt(bx, bz).y + 0.12, bz, false);
  balls.push(ball);
  match.ball = ball;
  match.score = { us: 0, them: 0 };
  match.poss = 'us';
  match.winner = null;
  match.seenScore = ball.scoredT;
  match.marks = new Map<Person, Who>([
    [mate, opp[1]],
    [opp[0], 'you'],
    [opp[1], mate],
  ]);
  match.spots = new Map();
  enter('intro');
  say(`2-on-2 · first to ${TARGET}`, 'info');
  sfx('cheer', h.x, h.y, h.z, 0.7);
}

export function endMatch() {
  if (!match.on) return;
  for (const w of players()) {
    const i = people.indexOf(w);
    if (i >= 0) people.splice(i, 1);
  }
  const b = match.ball;
  if (b) {
    const i = balls.indexOf(b);
    if (i >= 0) balls.splice(i, 1);
  }
  if (match.court) unbench(match.court);
  match.on = false;
  match.mate = null;
  match.opp = [];
  match.ball = null;
  match.holder = null;
  match.flight = null;
  match.windup = null;
  match.shot = null;
  match.charge = 0;
  match.banner = null;
  changed();
}

/** Run it back: same court, same faces, nil–nil */
export function rematch() {
  if (!match.on) return;
  match.score = { us: 0, them: 0 };
  match.poss = 'us';
  match.winner = null;
  enter('check');
  say('Run it back', 'info');
}

function enter(phase: Phase) {
  match.phase = phase;
  match.t = 0;
  match.flight = null;
  match.windup = null;
  match.shot = null;
  match.charge = 0;
  match.held = 0;
  if (phase === 'check' || phase === 'intro') {
    match.holder = null;
    match.clear = false;
    const b = match.ball!;
    b.held = 'script';
    match.spots.clear();
  }
  changed();
}

/* --- One frame --------------------------------------------------------------------------- */

export function stepMatch(dt: number, you: YouInput) {
  if (!match.on || dt <= 0) return;
  const h = match.hoop!;
  const b = match.ball!;
  // the crowd's been rebuilt (or someone's gone): the game's off
  if (!players().every((w) => people.includes(w))) {
    endMatch();
    return;
  }
  match.t += dt;
  match.think -= dt;
  match.stealT -= dt;
  for (const w of players()) w.play!.t += dt;

  // the court's a long way behind you: the game's off
  if (hoopDist(you.x, you.z) > frame.depth + 30) {
    endMatch();
    return;
  }

  /* a basket (ballPhysics counts it through the rim) */
  if (b.scoredT !== match.seenScore) {
    match.seenScore = b.scoredT;
    if (match.phase === 'live' && hoopDist(b.x, b.z) < 1.2) scoredOn(b);
  }

  switch (match.phase) {
    case 'intro':
    case 'check':
      stepCheck(dt, you);
      break;
    case 'live':
      stepLive(dt, you);
      break;
    case 'scored':
      stepLoiter(dt, you);
      if (match.t > 1.8) {
        if (match.winner) {
          enter('over');
          sfx('buzzer', h.x, h.y, h.z);
          sfx('cheer', h.x, h.y, h.z, 1.4);
          cheerBench(h.court, 1);
          say(match.winner === 'us' ? `You win ${match.score.us}–${match.score.them}` : `${match.names.opp[0]} & ${match.names.opp[1]} win ${match.score.them}–${match.score.us}`, match.winner === 'us' ? 'good' : 'bad');
        } else enter('check');
      }
      break;
    case 'over':
      stepLoiter(dt, you);
      // winners celebrate
      for (const w of players()) {
        if (sideOf(w) === match.winner && w.play!.move !== 'cheer' && Math.random() < dt * 0.6 && free(w)) {
          setMove(w, 'cheer');
          w.vy = 2.6;
          w.hop = 0.01;
        }
        if (w.play!.move === 'cheer' && w.play!.t > 1.2) setMove(w, 'ready');
      }
      break;
  }
}

/** The ball's coming back out to the top: lined up, then checked in */
function stepCheck(dt: number, you: YouInput) {
  const b = match.ball!;
  const off = match.poss;
  const top = toWorld(frame.arc + 1.3, 0);
  const checker: Who = off === 'us' ? 'you' : match.opp[0];
  // everyone to their places: the checker at the top, the rest spread
  const sp = spots();
  for (const w of players()) {
    const p = w.play!;
    let at: [number, number];
    if (w === checker) at = top;
    else if (sideOf(w) === off) at = toWorld(...sp[1 + (w === match.opp[1] ? 1 : 0)]);
    else at = guardSpot(match.marks.get(w)!, you, 1.4);
    p.tx = at[0];
    p.tz = at[1];
    p.speed = 4.2;
    p.face = yawTo(w.x, w.z, top[0], top[1]);
    steer(w, dt);
    setMove(w, p.pace > 0.6 ? 'none' : sideOf(w) === off ? 'ready' : 'defend');
  }
  // the ball waits at the top, in the checking defender's hands
  const giver: Who = off === 'us' ? match.opp[0] : 'you';
  if (giver !== 'you') holdAt(b, hands(giver, 0.35, 1.1));
  else {
    b.held = 'script';
    holdAt(b, [top[0] - match.hoop!.nx * 0.6, floorAt(top[0], top[1]).y + 1.1, top[1] - match.hoop!.nz * 0.6]);
  }
  if (match.phase === 'intro' && match.t < 2.6) return;
  if (match.t < 1.4) return;
  // checked: a bounce pass out to whoever brings it up
  const [tx, tz] = posOf(checker, you);
  if (checker !== 'you' && Math.hypot(checker.x - top[0], checker.z - top[1]) > 1.2 && match.t < 4) return;
  enter('live');
  passTo(giver, checker, b.x, b.y, b.z, tx, tz, you);
  match.clear = false;
  say(off === 'us' ? 'Check — your ball' : 'Check — their ball', 'info');
}

/** Waiting about between baskets, or after the game: drift to spots, the ball dead */
function stepLoiter(dt: number, you: YouInput) {
  for (const w of players()) {
    const p = w.play!;
    const at = match.spots.get(w) ?? toWorld(rand(1.5, 5), rand(-3, 3));
    match.spots.set(w, at);
    p.tx = at[0];
    p.tz = at[1];
    p.speed = 2;
    p.face = yawTo(w.x, w.z, you.x, you.z);
    steer(w, dt);
    if (p.move !== 'cheer') setMove(w, 'none');
  }
}

function stepLive(dt: number, you: YouInput) {
  const b = match.ball!;
  const h = match.hoop!;
  const holder = match.holder;
  if (holder) match.held += dt;

  /* a holder knocked about drops it */
  if (holder && holder !== 'you' && !free(holder)) {
    fumble(holder, 3);
  }

  /* you with the ball: shoot (hold F, let go), pass (Q), dunk from under it */
  if (match.holder === 'you') {
    // put down some other way (on the ride, say): it's loose
    if (b.held !== 'you') {
      match.holder = null;
      match.flight = { kind: 'loose', t: 0 };
      return;
    }
    if (!inBounds(you.x, you.z, 0.4)) {
      turnover('Out of bounds');
      return;
    }
    if (match.clear && beyondArc(you.x, you.z)) {
      match.clear = false;
      say('Cleared', 'info');
    }
    const reach = you.y + 2.35;
    const close = hoopDist(you.x, you.z);
    if ((you.shoot || match.charge > 0) && you.up > 0.25 && close < 1.5 && reach > h.y + 0.15) {
      dunk(you);
      return;
    }
    if (you.shoot) match.charge += dt / 0.95;
    else if (match.charge > 0) {
      yourShot(you, Math.min(1.2, match.charge));
      return;
    }
    if (match.charge > 1.25) {
      // held far too long: it goes up anyway, badly
      yourShot(you, 1.25);
      return;
    }
    if (you.pass) {
      const m = match.mate!;
      passTo('you', m, you.x, you.y + 1.25, you.z, m.x + m.vx * 0.3, m.z + m.vz * 0.3, you);
      return;
    }
  } else {
    match.charge = 0;
    // off the ball, on offence: Q calls for it
    if (you.pass && match.poss === 'us') {
      match.called = ballClock();
      say('Calling for it', 'info');
    }
    // on defence: F reaches for a steal
    if (you.steal && match.stealT <= 0 && holder && sideOf(holder) === 'them' && !match.windup) {
      match.stealT = 0.9;
      const [hx, hz] = posOf(holder, you);
      const d = Math.hypot(hx - you.x, hz - you.z);
      if (d < 1.5 && Math.random() < 0.42 * (1.6 - d)) {
        stolen(holder, 'you', you);
        return;
      } else if (d < 2.5) say('Reach', 'bad');
    }
  }

  /* the ball in flight: caught, or lands somewhere */
  if (!match.holder) {
    const f = match.flight;
    if (f) f.t += dt;
    // a shot: no one gets it till it's come down to the rim
    if (f?.kind === 'shot') {
      if ((b.vy < 0 && b.y < h.y + 0.35) || b.grounded || f.t > 3) match.flight = { kind: 'loose', t: 0 };
    } else {
      if (f?.kind === 'pass' && f.t > 1.4) match.flight = { kind: 'loose', t: 0 };
      if (tryCatch(you)) return;
      // gone out
      if (!inBounds(b.x, b.z, 0.3) && (b.grounded || !inBounds(b.x, b.z, 2.5))) {
        const last: Side = b.by === null ? match.poss : sideOf(b.by);
        enter('check');
        match.poss = last === 'us' ? 'them' : 'us';
        say(match.poss === 'us' ? 'Out — your ball' : 'Out — their ball', 'info');
        return;
      }
    }
  }

  /* the NPCs */
  if (match.windup) stepWindup(dt, you);
  for (const w of players()) {
    if (w === match.windup?.w) continue;
    if (w === match.holder) stepHolder(w, dt, you);
    else stepOffBall(w, dt, you);
    steer(w, dt);
  }
  // let go after landing a block's jump, or the follow-through
  for (const w of players()) {
    const p = w.play!;
    if ((p.move === 'block' || p.move === 'shoot') && p.t > 0.9 && w !== match.windup?.w) setMove(w, 'none');
  }
}

/* --- Holding it ---------------------------------------------------------------------------- */

function dribble(w: Person, dt: number) {
  const b = match.ball!;
  const p = w.play!;
  setMove(w, 'dribble');
  b.held = w;
  const k = Math.abs(Math.sin(p.t * 6.5));
  const at = hands(w, 0.48, 0, 0.18);
  const floor = floorAt(at[0], at[2], w.y + 0.5).y;
  holdAt(b, [at[0], floor + b.r + k * 0.78, at[2]]);
  b.vx = w.vx;
  b.vz = w.vz;
  if (k < 0.08 && p.t > 0.1 && Math.abs(Math.sin((p.t - dt) * 6.5)) >= 0.08) sfx('bounce', b.x, b.y, b.z, 0.45);
}

function stepHolder(w: Person, dt: number, you: YouInput) {
  const h = match.hoop!;
  const p = w.play!;
  dribble(w, dt);
  if (!inBounds(w.x, w.z, 0.4)) {
    turnover('Out of bounds');
    return;
  }
  const side = sideOf(w);
  const [foe, foeD] = nearestFoe(side, w.x, w.z, you);
  const d = hoopDist(w.x, w.z);
  if (match.clear && beyondArc(w.x, w.z)) match.clear = false;
  const mate = teammateOf(w);
  const [mx, mz] = posOf(mate, you);
  const [, mateFoe] = nearestFoe(side, mx, mz, you);

  if (match.think <= 0) {
    match.think = rand(0.3, 0.6);
    // you've called for it: your teammate gives it up
    if (mate === 'you' && ballClock() - match.called < 1.5) {
      match.called = -10;
      passTo(w, 'you', w.x, w.y + 1.2, w.z, you.x + you.vx * 0.35, you.z + you.vz * 0.35, you);
      return;
    }
    if (!match.clear) {
      if (d < 2.1 && Math.random() < 0.85) return windup(w, true);
      if (match.held > 5.5) return windup(w, d < 2.4);
      const open = foeD > 2.2;
      if (open && d < frame.arc + 1.2 && Math.random() < 0.5) return windup(w, false);
      if (mateFoe > 2.6 && Math.random() < (mate === 'you' ? 0.32 : 0.25) && match.held > 0.8) {
        passTo(w, mate, w.x, w.y + 1.2, w.z, mx, mz, you);
        return;
      }
    } else if (match.held > 6 && mateFoe > 2.5) {
      passTo(w, mate, w.x, w.y + 1.2, w.z, mx, mz, you);
      return;
    }
    // where to take it: back out past the arc, or at the rim, round whoever's in the way
    let [a, bb] = toLocal(w.x, w.z);
    if (match.clear) {
      const out = frame.arc + 1.4;
      const ang = Math.atan2(bb, Math.max(0.5, a));
      a = Math.cos(ang) * out;
      bb = Math.sin(ang) * out;
    } else {
      const [fx, fz] = foe ? posOf(foe, you) : [h.x, h.z];
      const [fa, fb] = toLocal(fx, fz);
      // drive past on the side they're not
      const swerve = fb > bb ? -1.4 : 1.4;
      a = Math.max(0.8, a - rand(2, 3.5));
      bb = bb * 0.5 + (Math.abs(fa - a) < 2 ? swerve : 0);
    }
    a = Math.min(a, frame.depth - 0.8);
    bb = Math.max(-frame.halfW + 0.6, Math.min(frame.halfW - 0.6, bb));
    match.spots.set(w, toWorld(a, bb));
  }
  const at = match.spots.get(w) ?? toWorld(frame.arc, 0);
  p.tx = at[0];
  p.tz = at[1];
  p.speed = match.clear ? 3.6 : 4.4;
  p.face = yawTo(w.x, w.z, h.x, h.z);
}

/** Gather and go up: a jumper over 0.45 s, a layup quicker and closer */
function windup(w: Person, layup: boolean) {
  const h = match.hoop!;
  match.windup = { w, t: 0, layup };
  setMove(w, 'shoot');
  const p = w.play!;
  if (layup) {
    // a step in to the rim first
    const [a, bb] = toLocal(w.x, w.z);
    const [x, z] = toWorld(Math.max(0.6, a * 0.5), bb * 0.5);
    p.tx = x;
    p.tz = z;
    p.speed = 3;
  } else {
    p.tx = w.home[0];
    p.tz = w.home[1];
    p.speed = 0;
  }
  p.face = yawTo(w.x, w.z, h.x, h.z);
  w.home[2] = p.face;
}

function stepWindup(dt: number, you: YouInput) {
  const wu = match.windup!;
  const w = wu.w;
  const b = match.ball!;
  const h = match.hoop!;
  wu.t += dt;
  steer(w, dt);
  w.home[2] = yawTo(w.x, w.z, h.x, h.z);
  const T = wu.layup ? 0.32 : 0.48;
  const k = Math.min(1, wu.t / T);
  holdAt(b, hands(w, 0.32 - 0.1 * k, 1.15 + 1.0 * k));
  b.held = w;
  // the defender nearest jumps to contest
  const side = sideOf(w);
  for (const d of side === 'us' ? match.opp : [match.mate!]) {
    const dist = Math.hypot(d.x - w.x, d.z - w.z);
    if (dist < 2.3 && d.play!.move !== 'block' && wu.t > T - 0.25 && free(d)) {
      setMove(d, 'block');
      d.vy = 3.3;
      d.hop = 0.01;
    }
  }
  if (!free(w)) {
    match.windup = null;
    fumble(w, 2);
    return;
  }
  if (wu.t < T) return;
  match.windup = null;
  const dist = hoopDist(b.x, b.z);
  const [, foeD] = nearestFoe(side, w.x, w.z, you);
  const contest = Math.max(0, 1.8 - foeD) * 0.16;
  const skill = w === match.mate ? 0.9 : 1;
  const error = wu.layup ? 0.035 + contest * 0.5 : (0.05 + dist * 0.016 + contest) * skill;
  release(w, b.x, b.y, b.z, error, wu.layup ? 1.1 : rand(0.9, 1.0), dist, you);
}

/** The ball leaves a shooter's hands; maybe straight into a block */
function release(by: Who, x: number, y: number, z: number, error: number, angle: number, dist: number, you: YouInput) {
  const b = match.ball!;
  const h = match.hoop!;
  const side = sideOf(by);
  const [vx, vy, vz] = shotAt(x, y, z, h, error, angle);
  b.x = x;
  b.y = y;
  b.z = z;
  launch(b, vx, vy, vz, by);
  b.shotFrom = dist;
  match.holder = null;
  match.held = 0;
  match.flight = { kind: 'shot', t: 0, from: by };
  match.shot = { by, side, dist, counts: !match.clear };
  sfx('throw', x, y, z, 0.8);
  // a block: you, up in the air right on them; or a defender's leap
  const blockers: { w: Who; chance: number }[] = [];
  if (side === 'them' && you.up > 0.22) {
    const d = Math.hypot(you.x - x, you.z - z);
    if (d < 1.6) blockers.push({ w: 'you', chance: 0.62 * (1.7 - d) });
  }
  for (const d of side === 'us' ? match.opp : [match.mate!]) {
    const dd = Math.hypot(d.x - x, d.z - z);
    if (d.play!.move === 'block' && d.hop > 0.1 && dd < 1.8) blockers.push({ w: d, chance: (dist < 2.5 ? 0.24 : 0.14) * (1.9 - dd) });
  }
  for (const bl of blockers) {
    if (Math.random() < bl.chance) {
      const [bx, bz] = posOf(bl.w, you);
      const ax = x - bx;
      const az = z - bz;
      const l = Math.hypot(ax, az) || 1;
      launch(b, (ax / l) * rand(3, 6) + rand(-2, 2), rand(0.5, 2.5), (az / l) * rand(3, 6) + rand(-2, 2), bl.w);
      match.flight = { kind: 'loose', t: 0 };
      match.shot = null;
      sfx('bounce', x, y, z, 1.3);
      sfx('cheer', x, y, z, 0.8);
      cheerBench(h.court, 0.5);
      say(bl.w === 'you' ? 'Blocked! Get that out of here' : bl.w === match.mate ? `${match.names.mate} with the block` : 'Blocked!', bl.w === 'you' || bl.w === match.mate ? 'good' : 'bad');
      return;
    }
  }
  changed();
}

/** Your shot, at the charge it was let go at */
function yourShot(you: YouInput, charge: number) {
  const fx = -Math.sin(you.facing);
  const fz = -Math.cos(you.facing);
  const x = you.x + fx * 0.3;
  const z = you.z + fz * 0.3;
  const y = you.y + 2.05;
  const dist = hoopDist(you.x, you.z);
  const [, foeD] = nearestFoe('us', you.x, you.z, you);
  const contest = Math.max(0, 1.6 - foeD) * 0.15;
  const moving = Math.hypot(you.vx, you.vz) * 0.012;
  match.charge = 0;
  let error: number;
  let text = '';
  if (dist < 2.4) {
    // a layup: the timing matters less
    error = 0.04 + contest * 0.6 + moving * 0.5;
  } else {
    const miss = Math.abs(charge - SWEET);
    const perfect = miss < 0.06;
    error = (0.05 + dist * 0.017) * (perfect ? 0.3 : 0.8 + miss * 3.2) + contest + moving;
    text = perfect ? 'Perfect release' : charge < SWEET ? 'Early' : 'Late';
  }
  release('you', x, y, z, error, dist < 2.4 ? 1.12 : 0.97, dist, you);
  if (text && match.flight?.kind === 'shot') say(text, text === 'Perfect release' ? 'good' : 'info');
}
/** where on the meter a release is perfect */
export const SWEET = 0.8;

/** Up over the rim, hammered down through it */
function dunk(you: YouInput) {
  const h = match.hoop!;
  const b = match.ball!;
  match.charge = 0;
  b.held = null;
  b.x = h.x + (you.x - h.x) * 0.1;
  b.z = h.z + (you.z - h.z) * 0.1;
  b.y = h.y + 0.35;
  launch(b, 0, -6, 0, 'you');
  b.shotFrom = 0;
  match.holder = null;
  match.held = 0;
  match.flight = { kind: 'shot', t: 0, from: 'you' };
  match.shot = { by: 'you', side: 'us', dist: 0, counts: !match.clear };
  sfx('rim', h.x, h.y, h.z, 1.5);
  say('DUNK!', 'good');
}

/* --- The ball changing hands ----------------------------------------------------------- */

/** A chest pass (a bounce pass if it's short) from a point to someone, aimed where they'll be */
function passTo(from: Who, to: Who, x: number, y: number, z: number, tx: number, tz: number, you: YouInput) {
  const b = match.ball!;
  const d = Math.hypot(tx - x, tz - z);
  const t = 0.15 + d / 12;
  const ty = (to === 'you' ? you.y : floorAt(tx, tz).y) + 1.2;
  b.x = x;
  b.y = y;
  b.z = z;
  launch(b, (tx - x) / t, (ty - y + 0.5 * 9.81 * t * t) / t, (tz - z) / t, from);
  match.holder = null;
  match.held = 0;
  match.flight = { kind: 'pass', t: 0, to, from };
  sfx('throw', x, y, z, 0.5);
  changed();
}

/** Someone near the ball takes it: the intended catcher first, else whoever's closest */
function tryCatch(you: YouInput): boolean {
  const b = match.ball!;
  const f = match.flight;
  let best: Who | null = null;
  let bd = Infinity;
  const consider = (w: Who, x: number, z: number, feet: number) => {
    const above = b.y - feet;
    if (above < 0 || above > 2.5) return;
    const d = Math.hypot(b.x - x, b.z - z);
    const intended = f?.kind === 'pass' && f.to === w;
    const passer = f?.kind === 'pass' && f.from === w && f.t < 0.4;
    if (passer) return;
    const reach = intended ? 1.3 : w === 'you' ? 0.85 : 0.7;
    // a hard one can't be caught by just anyone
    if (!intended && Math.hypot(b.vx, b.vz) > 10) return;
    if (d < reach && d - (intended ? 0.5 : 0) < bd) {
      bd = d - (intended ? 0.5 : 0);
      best = w;
    }
  };
  consider('you', you.x, you.z, you.y);
  // (not from out of bounds: they let it go)
  for (const w of players()) if ((free(w) || w.hop > 0) && inBounds(w.x, w.z, 0.2)) consider(w, w.x, w.z, w.y + w.hop);
  if (!best) return false;
  catchBy(best, you);
  return true;
}

function catchBy(w: Who, you: YouInput) {
  const b = match.ball!;
  const f = match.flight;
  const side = sideOf(w);
  const wasShot = !!match.shot;
  match.holder = w;
  match.held = 0;
  match.flight = null;
  match.think = 0.25;
  match.windup = null;
  b.by = w;
  if (w === 'you') {
    b.held = 'you';
    sfx('bounce', you.x, you.y + 1, you.z, 0.4);
  } else {
    b.held = w;
    setMove(w, 'dribble');
  }
  if (side !== match.poss) {
    match.poss = side;
    match.clear = true;
    const intercepted = f?.kind === 'pass';
    say(
      intercepted ? (side === 'us' ? 'Picked off!' : 'Intercepted') : wasShot ? (side === 'us' ? 'Board — clear it' : 'Their rebound') : side === 'us' ? 'Loose ball — yours, clear it' : 'Their ball',
      side === 'us' ? 'good' : 'bad',
    );
  } else if (wasShot) {
    say(side === 'us' ? 'Offensive board' : 'They keep it', side === 'us' ? 'good' : 'bad');
  } else changed();
  match.shot = null;
}

/** Knocked loose (or dropped) with some pace */
function fumble(w: Person, pace: number) {
  const b = match.ball!;
  launch(b, rand(-pace, pace), 1.5, rand(-pace, pace), w);
  setMove(w, 'none');
  match.holder = null;
  match.flight = { kind: 'loose', t: 0 };
  say('Loose ball', 'info');
}

function stolen(from: Who, by: Who, you: YouInput) {
  const b = match.ball!;
  const [fx, fz] = posOf(from, you);
  const [bx, bz] = posOf(by, you);
  const l = Math.hypot(bx - fx, bz - fz) || 1;
  b.held = null;
  if (from !== 'you') {
    setMove(from, 'none');
    holdAt(b, hands(from, 0.5, 0.8));
  }
  launch(b, ((bx - fx) / l) * 2.5, 1.2, ((bz - fz) / l) * 2.5, by);
  match.holder = null;
  match.flight = { kind: 'loose', t: 0 };
  sfx('bounce', b.x, b.y, b.z, 0.8);
  const name = from === match.mate ? match.names.mate : '';
  say(by === 'you' ? 'Stolen!' : from === 'you' ? 'Picked your pocket' : by === match.mate ? `${match.names.mate} with the steal` : `${name} got stripped`, sideOf(by) === 'us' ? 'good' : 'bad');
}

function turnover(why: string) {
  const lost = match.poss;
  enter('check');
  match.poss = lost === 'us' ? 'them' : 'us';
  say(`${why} — ${match.poss === 'us' ? 'your ball' : 'their ball'}`, 'bad');
}

function scoredOn(b: Ball) {
  const shot = match.shot;
  const h = match.hoop!;
  const side: Side = shot ? shot.side : b.by ? sideOf(b.by) : match.poss;
  const counts = shot ? shot.counts : !match.clear;
  if (!counts) {
    enter('scored');
    match.poss = side === 'us' ? 'them' : 'us';
    say(side === 'us' ? "Didn't clear it — no basket" : "They didn't clear it — no basket", side === 'us' ? 'bad' : 'good');
    match.t = 0.6;
    return;
  }
  const dist = shot ? shot.dist : 0;
  const points = dist > frame.arc + 0.15 ? 3 : 2;
  match.lastPoints = points;
  match.score[side] += points;
  const by = shot?.by;
  const name = by === 'you' ? 'You' : by === match.mate ? match.names.mate : by === match.opp[0] ? match.names.opp[0] : by === match.opp[1] ? match.names.opp[1] : '';
  // the bench and the scorers go up for it
  cheerBench(h.court, side === 'us' ? 0.8 : 0.4);
  sfx('cheer', h.x, h.y, h.z, points === 3 ? 1.2 : 0.8);
  for (const w of players()) {
    if (sideOf(w) === side && free(w) && Math.random() < 0.6) {
      setMove(w, 'cheer');
      w.vy = 2.2;
      w.hop = 0.01;
    }
  }
  const won = match.score[side] >= TARGET;
  if (won) match.winner = side;
  enter('scored');
  match.poss = side === 'us' ? 'them' : 'us';
  const what = dist === 0 && by === 'you' ? 'Slam' : points === 3 ? 'from deep' : '';
  const pre = won ? 'Game! ' : match.score[side] >= TARGET - 2 && !won ? 'Game point · ' : '';
  say(`${pre}${name ? name + ' ' : ''}+${points}${what ? ' ' + what : ''}`, side === 'us' ? 'good' : 'bad');
}

/* --- Off the ball ------------------------------------------------------------------------ */

/** Between a man and the basket, `gap` off them (tighter on the ball) */
function guardSpot(mark: Who, you: YouInput, gap: number): [number, number] {
  const h = match.hoop!;
  const [mx, mz] = posOf(mark, you);
  const dx = h.x - mx;
  const dz = h.z - mz;
  const d = Math.hypot(dx, dz) || 1;
  // sag off a shooter far outside
  const far = d > frame.arc + 2.5 ? 1.2 : 0;
  const g = Math.min(d * 0.6, gap + far);
  return [mx + (dx / d) * g, mz + (dz / d) * g];
}

function stepOffBall(w: Person, dt: number, you: YouInput) {
  const p = w.play!;
  const b = match.ball!;
  const side = sideOf(w);
  const loose = !match.holder && match.flight?.kind !== 'pass';
  // the mate takes whichever of them you're not on
  if (w === match.mate && match.think <= 0.05) {
    const [a, c] = match.opp;
    const da = Math.hypot(a.x - you.x, a.z - you.z);
    const dc = Math.hypot(c.x - you.x, c.z - you.z);
    match.marks.set(w, da < dc ? c : a);
  }

  // a pass coming to them: step to meet it
  if (match.flight?.kind === 'pass' && match.flight.to === w) {
    p.tx = b.x + b.vx * 0.3;
    p.tz = b.z + b.vz * 0.3;
    p.speed = 4.5;
    p.face = yawTo(w.x, w.z, b.x, b.z);
    return;
  }
  // a loose ball (or one coming off the rim): the nearest two go get it
  if (loose) {
    const land = landing(b);
    const ranked = players()
      .filter((o) => free(o) || o.hop > 0)
      .map((o) => [o, Math.hypot(o.x - land[0], o.z - land[1])] as const)
      .sort((x, y) => x[1] - y[1]);
    if (ranked.findIndex(([o]) => o === w) < 2 && match.flight?.kind !== 'shot') {
      p.tx = land[0];
      p.tz = land[1];
      p.speed = 5.2;
      p.face = yawTo(w.x, w.z, b.x, b.z);
      if (p.move !== 'block' && p.move !== 'cheer') setMove(w, 'none');
      return;
    }
    // or crash the boards while a shot's up
    if (match.flight?.kind === 'shot' && hoopDist(w.x, w.z) < 6) {
      const [a, c] = toLocal(w.x, w.z);
      const r = Math.hypot(a, c) || 1;
      const at = toWorld((a / r) * 1.7 + 0.4, (c / r) * 1.7);
      p.tx = at[0];
      p.tz = at[1];
      p.speed = 4;
      p.face = yawTo(w.x, w.z, b.x, b.z);
      if (p.move !== 'block' && p.move !== 'cheer') setMove(w, 'none');
      return;
    }
  }

  if (side === match.poss) {
    // spread out: a spot away from the ball, now and then a cut to the rim
    let at = match.spots.get(w);
    if (!at || Math.random() < dt * 0.3) {
      const [bx, bz] = match.holder ? posOf(match.holder, you) : [b.x, b.z];
      const [mx, mz] = posOf(teammateOf(w), you);
      const opts = spots().map(([a, c]) => toWorld(a, c));
      opts.sort((u, v) => Math.hypot(v[0] - bx, v[1] - bz) + Math.hypot(v[0] - mx, v[1] - mz) * 0.4 - (Math.hypot(u[0] - bx, u[1] - bz) + Math.hypot(u[0] - mx, u[1] - mz) * 0.4));
      at = Math.random() < 0.22 && !match.clear ? toWorld(1.4, rand(-1.2, 1.2)) : opts[Math.floor(Math.random() * 2)];
      match.spots.set(w, at);
    }
    p.tx = at[0];
    p.tz = at[1];
    p.speed = 4;
    p.face = yawTo(w.x, w.z, b.x, b.z);
    if (p.move !== 'block' && p.move !== 'cheer') setMove(w, p.pace > 0.6 ? 'none' : 'ready');
  } else {
    // guard their man
    const mark = match.marks.get(w) ?? 'you';
    const onBall = mark === match.holder;
    const [gx, gz] = guardSpot(mark, you, onBall ? 1.0 : 1.7);
    p.tx = gx;
    p.tz = gz;
    p.speed = onBall ? 5 : 4.6;
    const [mx, mz] = posOf(mark, you);
    p.face = yawTo(w.x, w.z, mx, mz);
    if (p.move !== 'block' && p.move !== 'cheer') setMove(w, onBall && p.pace < 2 ? 'defend' : 'none');
    // a swipe at the ball
    if (onBall && match.holder && !match.windup && free(w)) {
      const d = Math.hypot(mx - w.x, mz - w.z);
      const standing = mark === 'you' ? Math.hypot(you.vx, you.vz) < 1 : true;
      const rate = (mark === 'you' ? 0.045 : 0.025) * (standing ? 1.6 : 1);
      if (d < 1.15 && Math.random() < dt * rate) stolen(mark, w, you);
    }
  }
}

/** About where a ball in the air comes down to catching height */
function landing(b: Ball): [number, number] {
  if (b.grounded) return [b.x, b.z];
  // solve y(t) = 1.3 above the floor here
  const floor = floorAt(b.x, b.z).y + 1.3;
  const a = -4.9;
  const c = b.y - floor;
  const disc = b.vy * b.vy - 4 * a * c;
  const t = disc > 0 ? Math.max(0, (-b.vy - Math.sqrt(disc)) / (2 * a)) : 0;
  return [b.x + b.vx * Math.min(t, 1.2), b.z + b.vz * Math.min(t, 1.2)];
}
