/* kame — the kamehameha. Up in the air, with its own key held (R; a button, on a touch screen): you stop
   where you are, over nothing, with both hands at your hip and more and more of
   it between them, and as you let go it's all pushed out in front of you, a beam
   of it, for as long as what you'd gathered lasts. It goes where you're looking, and
   goes on doing it, so it can be swept about.

   Whoever's in the way of it is carried off along it and comes apart. Cars burn,
   lamp posts and trees go down, and where it meets the ground there's a hole, and another
   beside that as it moves along.

   brawl.ts has it as one of your blows, and when; this is the thing itself, in plain
   numbers. KameFx.tsx is what you see. */

import { shake } from './blasts';
import { Act, floored, people, type Person } from './crowdSim';
import { crater } from './craters';
import { sfx } from './sfx';
import { carAt, hurtCar } from './trafficSim';
import { floorAt, groundAt, postsNear, smash, solidAt, type Post } from './world';

export const kame = {
  phase: 'off' as 'off' | 'gather' | 'fire',
  /** how long it's been at that (s), and how much there is of it (0 … 1) */
  t: 0,
  power: 0,
  /** between your hands, and the way it goes from there */
  x: 0,
  y: 0,
  z: 0,
  dx: 0,
  dy: 0,
  dz: -1,
  /** how wide it is, how far along the front of it's got, and how far it can go before there's something in the way (m) */
  r: 0,
  reach: 0,
  far: 0,
  /** what it's come up against, if it has */
  meets: null as null | 'ground' | 'wall' | 'car',
  /** how long there is of it (s) */
  lasts: 0,
  /** how much of it there still is to see, once it's stopped (1 … 0) */
  fades: 0,
  /** what the view's in the middle of, if anybody's said (aimAlong), and which of those it was */
  aim: null as null | { x: number; y: number; z: number },
  /** how many you've done */
  n: 0,
};

/** How long till there's all of it (s), and held on to after that, how long before it goes by itself */
export const FILLS = 2.1;
export const HOLDS = 1.1;
/** How far it goes (m), and how fast the front of it gets there (m/s) */
export const RANGE = 130;
const FRONT = 170;
/** How long it's there after it's let go of (s): so much, and so much more for all of it */
const LASTS = 1.15;
const MORE = 1.35;
/** and how long it takes to go thin and be gone */
export const FADES = 0.32;
/** What it takes out of whoever it gets, as it does; and, for as long as they're in it, a second: with next to nothing in it, and how much more with all of it */
const HITS = 24;
const HITS_MORE = 62;
const BURNS = 70;
const BURNS_MORE = 150;
/** As it's said: one of these at a time, as it's gathered (s) */
export const SAID: readonly [at: number, word: string][] = [[0, 'Ka'], [0.5, 'Kame'], [1.02, 'Kameha'], [1.54, 'Kamehame']];
let said = 0;
/** whoever it's got */
const inIt = new Set<Person>();

export const kameLasts = (power: number) => LASTS + MORE * power;
export const widthOf = (power: number) => 0.4 + 0.5 * power;

/** Where your hands are and the view's going: what's in the middle of it is where the beam goes. From (ex, ey, ez), the
    way (dx, dy, dz), and nothing nearer than `from` counts (you're there) */
export function aimAlong(ex: number, ey: number, ez: number, dx: number, dy: number, dz: number, from: number, dt = 1) {
  // the nearest anybody is, that way (who's still on their feet: whoever's being carried off along it's not to take it with them)
  let near = RANGE;
  for (const w of people) {
    if (w.far > 90 || w.aloft || w.limp || inIt.has(w)) continue;
    const [px, py, pz] = [w.x - ex, w.y + w.hop + 0.9 - ey, w.z - ez];
    const s = px * dx + py * dy + pz * dz;
    if (s > from + 2.5 && s < near && Math.hypot(px - dx * s, pz - dz * s) < 0.6 && Math.abs(py - dy * s) < 1.05) near = s;
  }
  let d = from + 2.5;
  let gone = d;
  for (; d < near; gone = d, d += d < 30 ? 0.8 : 1.8) if (solidAt(ex + dx * d, ey + dy * d, ez + dz * d)) break;
  // (and just where: a step nearer and then further as you look about, it'd never be still)
  if (d < near)
    for (let i = 0; i < 6; i++) {
      const m = (gone + d) / 2;
      if (solidAt(ex + dx * m, ey + dy * m, ez + dz * m)) d = m;
      else gone = m;
    }
  d = Math.min(d, near);
  // (as something comes into the middle of the view, or goes out of it, it's brought across to that, and not all at once.
  // By how much it turns the beam, which is one over how far)
  const to = 1 / d;
  aimed = kame.aim ? aimed + (to - aimed) * (1 - Math.exp(-dt * (to > aimed ? 9 : 4))) : to;
  const k = 1 / aimed;
  kame.aim = { x: ex + dx * k, y: ey + dy * k, z: ez + dz * k };
}
let aimed = 0;

/** Turned toward that, a bit at a time (`quick` a second); or, with nobody saying, the way you're looking */
function point(yaw: number, pitch: number, k: number) {
  let dx = -Math.sin(yaw) * Math.cos(pitch);
  let dy = Math.sin(pitch);
  let dz = -Math.cos(yaw) * Math.cos(pitch);
  if (kame.aim) {
    const [ax, ay, az] = [kame.aim.x - kame.x, kame.aim.y - kame.y, kame.aim.z - kame.z];
    const l = Math.hypot(ax, ay, az);
    // (not back over your own shoulder)
    if (l > 1.5 && (ax * dx + ay * dy + az * dz) / l > 0.5) [dx, dy, dz] = [ax / l, ay / l, az / l];
  }
  kame.dx += (dx - kame.dx) * k;
  kame.dy += (dy - kame.dy) * k;
  kame.dz += (dz - kame.dz) * k;
  const l = Math.hypot(kame.dx, kame.dy, kame.dz) || 1;
  kame.dx /= l;
  kame.dy /= l;
  kame.dz /= l;
}

/** It's begun: gathering */
export function gather(yaw: number, pitch: number) {
  Object.assign(kame, { phase: 'gather', t: 0, power: 0, reach: 0, fades: 0, meets: null, aim: null });
  said = 0;
  point(yaw, pitch, 1);
}

/** More of it. What's just been said's returned, if there's another of them */
export function gathering(dt: number, yaw: number, pitch: number): string | null {
  kame.t += dt;
  kame.power = Math.min(1, kame.t / FILLS);
  point(yaw, pitch, 1 - Math.exp(-dt * 16));
  if (said >= SAID.length || kame.t < SAID[said][0]) return null;
  sfx('kameGather', kame.x, kame.y, kame.z, said);
  return SAID[said++][1];
}

let bored = 0;
let ticks = 0;
let burnt = { x: 0, z: 0, r: 0 };

/** Let go of */
export function release() {
  const { power } = kame;
  Object.assign(kame, { phase: 'fire', t: 0, reach: 0, r: widthOf(power), lasts: kameLasts(power), fades: 1, n: kame.n + 1 });
  bored = ticks = 0;
  burnt = { x: Infinity, z: Infinity, r: 0 };
  inIt.clear();
  sfx('kame', kame.x, kame.y, kame.z, power);
}

/** Over with, there and then (you've been hit, or the world's gone) */
export function endKame() {
  Object.assign(kame, { phase: 'off', t: 0, power: 0, fades: 0, reach: 0, aim: null, meets: null });
  inIt.clear();
}

const posts: Post[] = [];

/** How far along it there's something it doesn't go through (m), and what */
function clearance(): number {
  const { x, y, z, dx, dy, dz } = kame;
  kame.meets = null;
  let d = 1;
  // (what's laid on the ground, a path or a deck, only matters down near it)
  const at = (q: number) => {
    const [px, py, pz] = [x + dx * q, y + dy * q, z + dz * q];
    return solidAt(px, py, pz) || (py < groundAt(px, pz) + 1 && py < floorAt(px, pz, py + 0.4).y - 0.05);
  };
  for (; d < RANGE; d += 0.7) if (at(d)) break;
  if (d >= RANGE) return RANGE;
  // (just where)
  let [a, b] = [d - 0.7, d];
  for (let i = 0; i < 5; i++) {
    const m = (a + b) / 2;
    if (at(m)) b = m;
    else a = m;
  }
  const [hx, hy, hz] = [x + dx * a, y + dy * a, z + dz * a];
  kame.meets = hy - floorAt(hx, hz, hy + 0.4).y < 0.35 ? 'ground' : 'wall';
  return a;
}

export type Burn = (w: Person, much: number, first: boolean) => void;

/**
 * The beam, on by dt: from where your hands are, the way you're looking.
 * `onto`: somebody in it, so much of it, the first time or again (brawl.ts).
 * Whether there's any more of it.
 */
export function firing(dt: number, yaw: number, pitch: number, onto: Burn): boolean {
  const k = kame;
  k.t += dt;
  // (heavier to swing about than your eyes are)
  point(yaw, pitch, 1 - Math.exp(-dt * 11));
  k.far = clearance();
  k.reach = Math.min(k.far, k.reach + FRONT * dt);
  const { x, y, z, dx, dy, dz, r, power } = k;
  const there = k.reach >= k.far - 0.05;
  const [ex, ey, ez] = [x + dx * k.reach, y + dy * k.reach, z + dz * k.reach];
  // (a shove as it goes, and then only a rumble: shaken about for as long as it lasts, there's no seeing it)
  shake.k = Math.max(shake.k, k.t <= dt * 1.5 ? 0.42 + 0.2 * power : 0.1 + 0.05 * power);

  /* people: carried off along it */
  for (const w of people) {
    if (w.far > RANGE + 20 || w.aloft) continue;
    const mid = w.y + w.hop + (floored(w) ? 0.3 : w.kind === 'sit' ? 0.6 : 0.95 * w.look.size);
    const [px, py, pz] = [w.x - x, mid - y, w.z - z];
    const s = px * dx + py * dy + pz * dz;
    const near = there && k.meets ? Math.hypot(w.x - ex, mid - ey, w.z - ez) : Infinity;
    const off = Math.hypot(px - dx * s, (py - dy * s) * 0.62, pz - dz * s);
    // (in it; or beside where it's going off)
    const hit = s > 0.4 && s < k.reach + r && off < r + 0.42 ? 1 : near < 1.6 + 1.7 * power ? 0.8 : 0;
    if (!hit) continue;
    const first = !inIt.has(w);
    inIt.add(w);
    onto(w, hit * (first ? HITS + HITS_MORE * power : 0) + hit * (BURNS + BURNS_MORE * power) * dt, first);
  }

  /* and whatever else is along it */
  ticks += dt;
  if (ticks > 0.05) {
    for (let q = 1.5; q < k.reach + 0.5; q += 1.6) {
      const [ax, ay, az] = [x + dx * q, y + dy * q, z + dz * q];
      const car = carAt(ax, az, r, ay - 0.6);
      if (car) {
        hurtCar(car, (16 + 34 * power) * ticks, ax, az);
        car.kx += dx * 14 * ticks;
        car.kz += dz * 14 * ticks;
      }
      for (const p of postsNear(ax, az, r, posts)) if (p.top > ay - r && ay > p.top - 9) smash(p, dx * 11, dz * 11);
    }
    ticks = 0;
  }

  /* where it ends: a hole, and another as it moves along */
  if (there && k.meets) {
    bored -= dt;
    if (bored <= 0) {
      sfx('kameBurn', ex, ey, ez, power);
      bored = 0.13;
      const wide = 1.25 + 1.55 * power;
      if (k.meets === 'ground' && Math.hypot(ex - burnt.x, ez - burnt.z) > Math.max(1.1, burnt.r * 0.8)) {
        burnt = { x: ex, z: ez, r: wide };
        crater(ex, floorAt(ex, ez, ey + 0.5).y, ez, 13 + 15 * power, wide, true);
      }
    }
  }
  if (k.t < k.lasts) return true;
  k.phase = 'off';
  return false;
}

/** What's left of it to see, going (every frame, whatever else is on) */
export function fadeKame(dt: number) {
  if (kame.phase === 'fire' || !kame.fades) return;
  kame.fades = Math.max(0, kame.fades - dt / FADES);
}

let shown = 0;
/** How much of the view's given over to it (0 … 1), a frame on */
export function showKame(dt: number): number {
  const to = kame.phase === 'off' ? 0 : 1;
  shown += (to - shown) * (1 - Math.exp(-dt * (to ? 4 : 2.6)));
  return shown < 0.004 ? 0 : shown;
}
/** and how much wider it's opened up for it (degrees): drawn in, as it's gathered, and then let go */
export const kameKick = () => (kame.phase === 'gather' ? -9 * kame.power : kame.phase === 'fire' ? 13 + 5 * kame.power : 0);

/** Whether it's anything to do with somebody any more (they're on their feet, and not in the middle of being blown off them) */
export const standing = (w: Person) => !w.limp && !w.struck && w.react !== Act.Knocked;
