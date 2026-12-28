/* courtEyes — a game on a court from your own eyes (V, as anywhere else): the
   2-on-2 (hoopsGame.ts) and the volleyball (volleyGame.ts).

   There's a ball flying about, and no time to be looking for it with a mouse
   (or no mouse). So the game says what there is to look at (arena.look: the
   rim, whoever's got the ball, the ball), and your eyes go to it by
   themselves; and the moment you look round for yourself, they're yours, till
   you've left them be a bit.

   And a view that's sewn to a ball makes you ill. So it's a head, not a
   camera on a stick:

   - it doesn't turn for what's in view already. It looks level, over the net
     or at the rim, and lets a ball go up and come down in front of it; and
     turns when that would have it out of the picture (`side`, `up`);
   - it gathers speed and sheds it, never faster than a head goes, on a spring
     that gets there without going past; and goes along with what's moving,
     rather than after it (`going`), so it needn't be a stiff one;
   - something right over you is in the picture looking up, whichever way it
     is from you: it turns you only as far as it has to, and going over your
     head doesn't spin you round (`across`);
   - where your eyes are is where you are, without the jitter: somebody
     bumped, a step up, the ground coming up to meet you off a jump
     (steady). Down on the grass, or hung off a rim, they go with your neck,
     a bit behind it; a nod or a lean, they don't.

   Plain numbers only, so it can be tried on a whole game in the tests. */

import type { Look } from './arena';

/** The most it turns (rad/s), and gathers or sheds (rad/s²) */
export const TURN_MOST = 3;
export const TURN_PUSH = 16;
/** As far down as it goes by itself (rad; up's the game's to say) */
const DOWN_MOST = -0.62;
/** and as far as you can take it yourself */
const UP_HAND = 1.25;
const DOWN_HAND = -1.35;
/** Left be this long, it starts to look for itself again, and has altogether by this long (s) */
const LEFT = 0.5;
const TAKEN = 1.3;
/** How closely your eyes go with you (1/s) */
const CLOSE = 15;
/** A move of the neck that's not worth going with (m), and how quickly they go with one that is (1/s) */
const NODS = 0.13;
const GOES = 7;
/** Further than this in a frame, you've been put somewhere else (m) */
const PUT = 1.6;
/** How high a neck is, stood up (m): ownBody.ts */
const NECK = 1.49;

export type CourtEyes = {
  /** it's what's being seen */
  on: boolean;
  yaw: number;
  pitch: number;
  /** and how fast they're going (rad/s) */
  yawV: number;
  pitchV: number;
  /** where they were wanted last, and how fast that's been going (rad, rad/s) */
  want: [yaw: number, pitch: number];
  going: [yaw: number, pitch: number];
  /** where you're stood, steadied (m), and how fast that's going (m/s) */
  p: [number, number, number];
  v: [number, number, number];
  /** how far your neck is from where it'd be stood up (m: runner's say, last frame), and how much of that they've gone with */
  neck: [number, number, number];
  lean: [number, number, number];
  leanV: number[];
  /** how far your head's back, out of somebody's face (m), and how fast that's changing */
  back: number;
  backV: number;
  /** where they are, as the view was last put there (m) */
  at: [number, number, number];
  /** how much they see: from the middle of the picture to the side of it, and to the top (rad) */
  wide: number;
  tall: number;
};

export const makeCourtEyes = (): CourtEyes => ({ on: false, yaw: 0, pitch: 0, yawV: 0, pitchV: 0, want: [0, 0], going: [0, 0], p: [0, 0, 0], v: [0, 0, 0], neck: [0, 0, 0], lean: [0, 0, 0], leanV: [0, 0, 0], back: 0, backV: 0, at: [0, 0, 0], wide: 0.84, tall: 0.61 });

/** Yours */
export const courtEyes = makeCourtEyes();

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
/** What's left of it past `most` either way, and nothing of it within: from nothing, and no corner */
const slack = (e: number, most: number) => {
  const over = Math.abs(e) - most;
  return over <= 0 ? 0 : Math.sign(e) * over;
};

/** How much of the picture something's to be inside of, from the middle of it (a share of the way to the nearest edge) */
const INSIDE = 0.82;
/** and never let nearer to the side of it than this (rad): a phone held up has hardly any sides */
const EDGE = 0.2;
/** How far round from the way you're looking something as `high` as that can be (rad, up), looking `pitch` up, and still be within `r` of the middle of the picture: right overhead, all the way */
export function across(high: number, pitch: number, r: number): number {
  const flat = Math.cos(high) * Math.cos(pitch);
  const c = (Math.cos(r) - Math.sin(high) * Math.sin(pitch)) / Math.max(1e-4, flat);
  // (and as good as overhead, there's nothing in turning to it, seen or not)
  return Math.max(c >= 1 ? 0 : c <= -1 ? Math.PI : Math.acos(c), Math.PI * smooth(1.28, 1.5, high));
}

/** How far it is to turn, and which way to look up or down, to have what there is to look at in view */
function wayTo(e: CourtEyes, l: Look): [turn: number, pitch: number] {
  const dx = l.x - e.p[0] - e.lean[0];
  const dy = l.y - e.p[1] - e.lean[1] - NECK - 0.17;
  const dz = l.z - e.p[2] - e.lean[2];
  const flat = Math.hypot(dx, dz);
  const way = flat > 1e-3 ? Math.atan2(-dx, -dz) : e.yaw;
  const high = Math.atan2(dy, Math.max(flat, 0.12));
  const pitch = clamp(l.rest + slack(high - l.rest, l.up * e.tall), DOWN_MOST, l.most);
  // (and further round than that, the more it's over you)
  const r = INSIDE * Math.min(e.wide, e.tall);
  const side = Math.min(l.side * e.wide, e.wide - EDGE) + Math.max(0, across(high, pitch, r) - r);
  // (from the way you'd look anyway, or from the way you are)
  const by = l.home === null ? slack(wrap(way - e.yaw), side) : wrap(l.home + slack(wrap(way - l.home), side) - e.yaw);
  return [by, pitch];
}

/** Straight there: the first of it, or you've been put somewhere else. (Your own eyes already, looking that way: they turn to it, like anything else) */
export function openEyes(e: CourtEyes, x: number, y: number, z: number, l: Look, was?: [yaw: number, pitch: number]) {
  e.p = [x, y, z];
  e.v = [0, 0, 0];
  e.lean = [0, 0, 0];
  e.leanV = [0, 0, 0];
  e.back = e.backV = 0;
  e.yawV = e.pitchV = 0;
  e.going = [0, 0];
  if (was) [e.yaw, e.pitch] = was;
  else if (l.home === null) e.yaw = Math.atan2(x - l.x, z - l.z);
  const [by, pitch] = wayTo(e, l);
  e.want = [wrap(e.yaw + by), pitch];
  if (!was) [e.yaw, e.pitch] = e.want;
}

/** How quickly it's told that what it's following has sped up or slowed (1/s); and faster than this, it hasn't, it's something else to look at (rad/s) */
const TELLS = 14;
const ELSE = 7;
function follow(e: CourtEyes, i: 0 | 1, by: number, dt: number) {
  const to = wrap((i ? e.pitch : e.yaw) + by);
  // (in view already, it's nothing to go along with)
  const v = by === 0 ? 0 : wrap(to - e.want[i]) / dt;
  e.want[i] = to;
  e.going[i] += ((Math.abs(v) < ELSE ? clamp(v, -TURN_MOST, TURN_MOST) : 0) - e.going[i]) * (1 - Math.exp(-TELLS * dt));
  return e.going[i];
}

function turn(at: number, v: number, err: number, going: number, w: number, quick: number, dt: number): [number, number] {
  const push = clamp(quick * quick * err * w - 2 * quick * (v - going * w), -TURN_PUSH, TURN_PUSH);
  // (in no hurry, it's a slower turn as well as a later one: and it's slowed to that, not stopped dead at it)
  const most = Math.max(Math.min(TURN_MOST, quick * 0.6), Math.abs(v) - TURN_PUSH * dt);
  const next = clamp(v + push * dt, -most, most);
  return [at + next * dt, next];
}

/**
 * On by dt (real time: slow motion's no reason to look about slowly), to
 * what there is to look at. (byYaw, byPitch): what you've turned it yourself
 * this frame, and `idle` how long since you last did (s).
 */
export function turnEyes(e: CourtEyes, l: Look, byYaw: number, byPitch: number, idle: number, dt: number) {
  if (dt <= 0) return;
  const [by, pitch] = wayTo(e, l);
  const w = smooth(LEFT, TAKEN, idle);
  const round = follow(e, 0, by, dt);
  const up = follow(e, 1, pitch - e.pitch, dt);
  let err = by;
  // (right behind you: on round the way it's going, and not to and fro)
  if (Math.abs(err) > 2.3 && Math.abs(e.yawV) > 0.4 && err * e.yawV < 0) err += Math.sign(e.yawV) * Math.PI * 2;
  [e.yaw, e.yawV] = turn(e.yaw, e.yawV, err, round, w, l.quick, dt);
  [e.pitch, e.pitchV] = turn(e.pitch, e.pitchV, pitch - e.pitch, up, w, l.quick, dt);
  e.yaw = wrap(e.yaw + byYaw);
  if (byPitch) e.pitch = clamp(e.pitch + byPitch, DOWN_HAND, UP_HAND);
}

/** One axis steadied: it goes at the speed it's going, put right by how far off that turns out to be. Never behind you, running; and what's sudden is taken up */
function steady(e: CourtEyes, i: number, to: number, dt: number) {
  const b = Math.exp(-CLOSE * dt);
  const on = e.p[i] + e.v[i] * dt;
  const off = to - on;
  e.p[i] = on + (1 - b * b) * off;
  e.v[i] += (((1 - b) * (1 - b)) / dt) * off;
}

/** Your eyes brought along to where you are now, by dt. True: that's somewhere else altogether, and they were put there */
export function standEyes(e: CourtEyes, x: number, y: number, z: number, dt: number): boolean {
  if (Math.hypot(x - e.p[0], y - e.p[1], z - e.p[2]) > PUT) {
    e.p = [x, y, z];
    e.v = [0, 0, 0];
    return true;
  }
  if (dt <= 0) return false;
  steady(e, 0, x, dt);
  steady(e, 1, y, dt);
  steady(e, 2, z, dt);
  // (down with you, and out over a dive; a spring that gets there without going past)
  const [nx, ny, nz] = e.neck;
  const d = Math.hypot(nx, ny, nz);
  const k = d > NODS ? (d - NODS) / d : 0;
  const s = Math.exp(-GOES * dt);
  for (let i = 0; i < 3; i++) {
    const off = e.lean[i] - e.neck[i] * k;
    const j = (e.leanV[i] + GOES * off) * dt;
    e.leanV[i] = (e.leanV[i] - GOES * j) * s;
    e.lean[i] = e.neck[i] * k + (off + j) * s;
  }
  return false;
}

/** The runner's say, once you're posed: where your neck is, from where you're stood (m, and how big you are) */
export function noteNeck(e: CourtEyes, x: number, y: number, z: number, size: number) {
  e.neck[0] = x;
  e.neck[1] = Math.min(0.35, y - NECK * size);
  e.neck[2] = z;
}

/** As near as somebody's face comes to yours, before you've your head back out of the way (m) */
const ROOM = 0.92;
/** and as far back as that goes */
const BACK = 0.42;
/** and how quickly it goes (1/s) */
const BACKS = 6;
/** How far you've your head back, by dt, from whoever's right in front of you: each of them at (x, z) */
export function headBack(e: CourtEyes, them: Iterable<readonly [x: number, z: number]>, dt: number): number {
  const [fx, fz] = [-Math.sin(e.yaw), -Math.cos(e.yaw)];
  let most = 0;
  for (const [x, z] of them) {
    const dx = x - e.p[0] - e.lean[0];
    const dz = z - e.p[2] - e.lean[2];
    const d = Math.hypot(dx, dz);
    if (d >= ROOM) continue;
    // (in front of you, and less and less for anybody off to the side)
    most = Math.max(most, (ROOM - d) * smooth(-0.1, 0.6, d > 1e-3 ? (dx * fx + dz * fz) / d : 0));
  }
  const s = Math.exp(-BACKS * dt);
  const off = e.back - Math.min(BACK, most);
  const j = (e.backV + BACKS * off) * dt;
  e.backV = (e.backV - BACKS * j) * s;
  e.back += (off + j) * s - off;
  return e.back;
}

/** Nearer than this to the middle of somebody, your eyes are in them (m) */
const IN_THEM = 0.5;
/** Whether your eyes are inside somebody stood (or up off the ground) with their feet at (x, y, z), `tall` high: up at a rim with you, there's nothing to keep the two of you apart, and they're better not drawn than seen from in there */
export const inside = (e: CourtEyes, x: number, y: number, z: number, tall: number) =>
  e.on && Math.hypot(x - e.at[0], z - e.at[2]) < IN_THEM && e.at[1] > y + 0.2 && e.at[1] < y + tall + 0.15;

/** How near a ball in your hands comes to your eyes (m, to the middle of it) */
const BALL = 0.36;
/** How much further out in front of you your hands have to be, for the ball in them to be `ahead` of your eyes (and `over` or under them) with room to see round it: going up with a shot, it's right in front of your forehead */
export const ballOut = (ahead: number, over: number) => clamp(Math.sqrt(Math.max(0, BALL * BALL - over * over)) - ahead, 0, 0.26);

/** The way you're turned, for what a game wants you facing: never so far off the way you're looking that your own arms are across it (rad) */
export const SQUARE = 0.45;
export const squareTo = (face: number, yaw: number) => yaw + clamp(wrap(face - yaw), -SQUARE, SQUARE);

/** The keys' (right, on) by where you're looking, as the court has them (right of it, and over the net) */
export function byCourt(right: number, on: number, yaw: number, court: number): [number, number] {
  const a = wrap(yaw - court);
  const [s, c] = [Math.sin(a), Math.cos(a)];
  return [right * c - on * s, right * s + on * c];
}
