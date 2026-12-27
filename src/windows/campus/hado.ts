/* hado — the hadouken: a ball of it, gathered between your hands and thrown.

   Asked for the way it always has been, back and then forward and then a
   punch (waved), and thrown by brawl.ts, whose move it is. From there it's on
   its own, which is what's here: straight on, a bit off the ground and up and
   down with it, till it meets somebody, or a wall, or a car or a tree, or runs
   out. Where it goes off, whoever's near goes with it, and what'll fall down does.

   Plain numbers: HadoFx.tsx is what you see of it. */

import { floored, people, personAt, type Person } from './crowdSim';
import { sfx } from './sfx';
import { carAt, hurtCar } from './trafficSim';
import { postsNear, smash, solidAt, standAt, treeHit, type Post } from './world';

export type Ball = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** how long it's been going (s), how much there is of it (0 … 1), and how big it is (m) */
  t: number;
  power: number;
  r: number;
  /** which it is, for how it looks */
  seed: number;
};
/** One gone off: where, how long ago (s), how much of it there was */
export type Burst = { x: number; y: number; z: number; t: number; power: number };

export const hado = {
  balls: [] as Ball[],
  bursts: [] as Burst[],
  /** in your hands: how much of it there is (0: none … 1), and where that is */
  charge: 0,
  x: 0,
  y: 0,
  z: 0,
  /** how many you've thrown */
  n: 0,
};

/** How fast it goes (m/s; the more there is of it, the quicker), and for how long (s) */
const SPEED = 15;
const LASTS = 2.1;
/** How far off the ground it keeps (m), if you've not thrown it up or down */
const KEEPS = 1.12;
/** How far round it where it goes off (m) */
const ROUND = 1.7;
/** The most there are at once */
const MOST = 6;
/** Kept this long, gone off, to be drawn (s) */
const GONE = 0.6;

/** It leaves your hands: from there, `face` the way it's going (as PlayerState.facing), `up` how far up (rad) */
export function letGo(x: number, y: number, z: number, face: number, up: number, power: number): Ball {
  const v = SPEED * (1 + 0.35 * power);
  const b: Ball = { x, y, z, vx: -Math.sin(face) * Math.cos(up) * v, vy: Math.sin(up) * v, vz: -Math.cos(face) * Math.cos(up) * v, t: 0, power, r: 0.32 + 0.24 * power, seed: hado.n * 1.7 };
  if (hado.balls.length >= MOST) hado.balls.shift();
  hado.balls.push(b);
  hado.n++;
  hado.charge = 0;
  sfx('hado', x, y, z, 0.8 + 0.6 * power);
  return b;
}

const posts: Post[] = [];

/** It meets something: everybody near it's thrown off it, `onto` them (brawl.ts) */
function goOff(b: Ball, hit: Person | null, onto: (w: Person, dx: number, dz: number, k: number, power: number) => void) {
  if (hado.bursts.length >= MOST) hado.bursts.shift();
  hado.bursts.push({ x: b.x, y: b.y, z: b.z, t: 0, power: b.power });
  sfx('hadoHit', b.x, b.y, b.z, 0.8 + 0.6 * b.power);
  const v = Math.hypot(b.vx, b.vz) || 1;
  const far = ROUND + 1.1 * b.power;
  if (hit) onto(hit, b.vx / v, b.vz / v, 1, b.power);
  for (const w of people) {
    if (w === hit || w.far > 60 || w.aloft || floored(w) || Math.abs(w.y + w.hop + 0.9 - b.y) > 2) continue;
    const dx = w.x - b.x;
    const dz = w.z - b.z;
    const d = Math.hypot(dx, dz);
    if (d > far) continue;
    // (away from the middle of it, and on the way it was going)
    const ux = dx / (d || 1) + (b.vx / v) * 0.6;
    const uz = dz / (d || 1) + (b.vz / v) * 0.6;
    const l = Math.hypot(ux, uz) || 1;
    onto(w, ux / l, uz / l, 1 - 0.55 * (d / far), b.power);
  }
  for (const p of postsNear(b.x, b.z, 0.5 + 0.5 * b.power, posts)) smash(p, b.vx * 0.7, b.vz * 0.7);
}

/** All of them on by dt */
export function stepHado(dt: number, onto: (w: Person, dx: number, dz: number, k: number, power: number) => void) {
  for (let i = hado.bursts.length - 1; i >= 0; i--) if ((hado.bursts[i].t += dt) > GONE) hado.bursts.splice(i, 1);
  for (let i = hado.balls.length - 1; i >= 0; i--) {
    const b = hado.balls[i];
    b.t += dt;
    // (thrown level, it goes with the ground; thrown up or down, it goes there)
    const level = Math.abs(b.vy) < 2.5;
    const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vz) * dt) / 0.12));
    let done = b.t > LASTS;
    let hit: Person | null = null;
    for (let k = 0; k < steps && !done; k++) {
      const h = dt / steps;
      b.x += b.vx * h;
      b.z += b.vz * h;
      const floor = standAt(b.x, b.z, b.y + 0.5).y;
      if (level) b.y += Math.max(-3.5 * h, Math.min(9 * h, floor + KEEPS - b.y));
      else b.y += b.vy * h;
      if (b.y - b.r * 0.5 < floor || solidAt(b.x, b.y, b.z)) done = true;
      else if ((hit = personAt(b.x, b.y, b.z, b.r + 0.08))) done = true;
      else if (treeHit(b.x, b.y, b.z)?.trunk || postsNear(b.x, b.z, 0.05, posts).some((p) => p.top > b.y)) done = true;
      else {
        const car = carAt(b.x, b.z, b.r, b.y);
        if (car) {
          hurtCar(car, 4 + 6 * b.power, b.x, b.z);
          // (and shoved, the lighter the further)
          car.kx += b.vx * (0.12 + 0.12 * b.power);
          car.kz += b.vz * (0.12 + 0.12 * b.power);
          done = true;
        }
      }
    }
    if (!done) continue;
    hado.balls.splice(i, 1);
    goOff(b, hit, onto);
  }
}

export function endHado() {
  hado.balls.length = hado.bursts.length = 0;
  hado.charge = 0;
}

/* --- Asking for it ------------------------------------------------------------------------ */

/** Back, and forward inside this long after it, and a punch inside this long after that (s) */
const THEN = 0.55;
const PUNCH = 0.45;
const wave = { back: 9, ahead: 9, wasBack: false, wasAhead: false, done: false };

/** On by dt: `ahead`, how far forward's being held (1 … −1 back), from the keys or the stick */
export function watchWave(ahead: number, dt: number) {
  wave.back += dt;
  wave.ahead += dt;
  const back = ahead < -0.45;
  const on = ahead > 0.45;
  if (back && !wave.wasBack) {
    wave.back = 0;
    wave.done = false;
  }
  // (forward, straight after it)
  if (on && !wave.wasAhead && wave.back < THEN) {
    wave.ahead = 0;
    wave.done = true;
  }
  wave.wasBack = back;
  wave.wasAhead = on;
}

/** Whatever's been pressed up to now, it wasn't for this */
export function forgetWave() {
  Object.assign(wave, { back: 9, ahead: 9, wasBack: false, wasAhead: false, done: false });
}

/** Is it only wanting the punch? (So forward's for this, and not for anything else it might mean) */
export const waving = () => wave.done && wave.ahead < PUNCH;

/** Has it just been asked for? (Once: it's gone again when it's been answered) */
export function waved(): boolean {
  if (!waving()) return false;
  wave.done = false;
  return true;
}
