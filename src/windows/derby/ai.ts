/* ai — the CPU drivers. Each follows the circuit's line at a point ahead
   of it (further ahead the faster it goes), off to the side they like to
   run and wandering a little, cutting in toward the inside of corners. At
   each fork they pick a way (afresh each lap, by their own taste for
   risk), and they line up for the boost pads and ramps on it. A corner too
   tight to take flat out is braked for; one worth it is drifted: a hop,
   the drift held while the line is trimmed with the steering (as you
   would: steering into it to tighten, out to widen), and let go as the
   corner opens, for the mini-turbo. They swerve round karts, trees and
   walls ahead, now and then make a mistake (more often the less skilled),
   and back out if they get stuck.

   The race (sim.ts) sets each one's top speed every frame, for its kart,
   its skill and how far it is from you (rubber-banding). */

import type { RideInput, RideState } from '../campus/drive';
import type { Spec } from '../campus/vehicle';
import { clearOfBuildings, postAt } from '../campus/world';
import { leftOf, wrapAngle, type Place, type Track } from './track';
import type { Progress } from './race';
import type { Driving } from './racers';

export type AiState = {
  /** seconds since the start, for the wander */
  t: number;
  phase: number;
  /** an extra sideways step (to get round something, or a mistake) and how long it holds */
  shift: number;
  shiftT: number;
  /** holding the drift button, which way, for how long, and the pause before the next */
  drifting: boolean;
  dir: number;
  held: number;
  cooldown: number;
  /** a moment off the throttle (a mistake) */
  lift: number;
  /** stuck against something: how long, and backing out */
  stuck: number;
  reverse: number;
  /** a mistake is considered once a second */
  nextMistake: number;
  /** which way at each fork (by branch), chosen again each lap */
  route: boolean[];
  routeLap: number;
  rand: () => number;
};

/** A small seeded random number generator (mulberry32), so a race can be replayed */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeAi(seed: number): AiState {
  const rand = seeded(seed);
  return { t: 0, phase: rand() * 10, shift: 0, shiftT: 0, drifting: false, dir: 0, held: 0, cooldown: 0, lift: 0, stuck: 0, reverse: 0, nextMistake: 1 + rand(), route: [], routeLap: -1, rand };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The steering that makes a drift turn at `want` rad/s: drive.ts's
    driftLine, the other way round */
function driftSteer(want: number, r: RideState, spec: Spec): number {
  const base = spec.turn * spec.driftTurn;
  const f = (want * r.drift) / base;
  const into = f >= 0.68 ? (f - 0.68) / 0.5 : (f - 0.68) / 0.56;
  return clamp(into, -1, 1) * r.drift;
}

/** Someone else on the circuit, to steer round */
export type Other = { x: number; z: number; speed: number };

/**
 * The CPU's keys for this step. `go` is false until the lights go green
 * (they sit on the line, revving).
 */
export function aiInput(ai: AiState, d: Driving, r: RideState, spec: Spec, track: Track, p: Progress, others: Other[], dt: number, go: boolean): RideInput {
  const idle: RideInput = { throttle: 0, brake: 0, steer: 0, drift: false };
  if (!go) return idle;
  ai.t += dt;
  const v = r.speed;
  const here: Place = { lane: p.lane, u: p.u };
  const half = track.lanes[p.lane].pts[p.i].half;

  /* the way round this lap: each fork taken or not */
  if (ai.routeLap !== p.laps) {
    ai.routeLap = p.laps;
    ai.route = track.lanes.map((_, k) => k > 0 && ai.rand() < 0.35 + 0.3 * d.skill);
  }
  const take = (lane: number) => ai.route[lane] ?? false;
  const at = (dist: number) => {
    const w = track.walk(here, dist, take);
    return track.lanePoint(w.lane, w.u);
  };

  /* backing out of trouble */
  if (ai.reverse > 0) {
    ai.reverse -= dt;
    const aim = at(8);
    const err = wrapAngle(Math.atan2(-(aim.x - r.x), -(aim.z - r.z)) - r.heading);
    return { throttle: 0, brake: 1, steer: clamp(-err * 2, -1, 1), drift: false };
  }
  if (Math.abs(v) < 1.2 && !r.airborne) {
    ai.stuck += dt;
    if (ai.stuck > 1.4) {
      ai.stuck = 0;
      ai.reverse = 0.9;
      ai.drifting = false;
    }
  } else ai.stuck = Math.max(0, ai.stuck - dt);

  /* mistakes: a wander off line, or a lift */
  ai.nextMistake -= dt;
  if (ai.nextMistake <= 0) {
    ai.nextMistake = 1;
    const sloppy = 1 - d.skill;
    if (ai.rand() < sloppy * 0.9) {
      ai.shift = (ai.rand() < 0.5 ? -1 : 1) * (1.2 + ai.rand() * 2);
      ai.shiftT = 1 + ai.rand();
    } else if (ai.rand() < sloppy * 0.35) ai.lift = 0.3 + ai.rand() * 0.4;
  }

  /* the point to steer at */
  const reach = 5 + Math.abs(v) * 0.55;
  const ahead = at(reach);
  const bend = ahead.curve;
  const inside = clamp(bend * 95, -3.2, 3.2) * (0.5 + 0.5 * d.skill);
  let wander = d.wobble * Math.sin(ai.t * 0.37 + ai.phase) * 0.8 + d.lane;

  /* a pad or a ramp coming up on this way round: line up for it */
  if (track.features.length) {
    for (let k = 6; k <= 40; k += 4) {
      const w = track.walk(here, k, take);
      if (!track.features.some((f) => f.lane === w.lane && Math.abs(f.u - w.u) < 2.5)) continue;
      const pull = clamp(1.4 - k / 40, 0, 1) * (0.5 + 0.5 * d.skill);
      wander *= 1 - pull;
      break;
    }
  }

  /* round karts and posts in the way */
  const fx = -Math.sin(r.heading);
  const fz = -Math.cos(r.heading);
  // to the left of the kart
  const lx = fz;
  const lz = -fx;
  if (ai.shiftT <= 0) {
    for (const o of others) {
      const ox = o.x - r.x;
      const oz = o.z - r.z;
      const fwd = ox * fx + oz * fz;
      const side = ox * lx + oz * lz;
      if (fwd > 0.5 && fwd < 9 && Math.abs(side) < 1.9 && o.speed < v + 1) {
        // pass on whichever side they aren't
        ai.shift = side > 0 ? -2.6 : 2.6;
        ai.shiftT = 0.9;
        break;
      }
    }
  }
  if (ai.shiftT <= 0) {
    for (const k of [6, 11]) {
      const px = r.x + fx * k;
      const pz = r.z + fz * k;
      const post = postAt(px, pz, 1.1, r.y);
      if (post) {
        const side = (post.x - r.x) * lx + (post.z - r.z) * lz;
        ai.shift = side > 0 ? -2.4 : 2.4;
        ai.shiftT = 0.7;
        break;
      }
    }
  }
  if (ai.shiftT <= 0 && Math.abs(v) > 3) {
    // a wall coming up: away from whichever side it's on
    for (const k of [5, 9]) {
      const px = r.x + fx * k;
      const pz = r.z + fz * k;
      if (clearOfBuildings(px, pz, 1.1, r.y)) continue;
      const left = clearOfBuildings(px + lx * 2.5, pz + lz * 2.5, 1.1, r.y);
      const right = clearOfBuildings(px - lx * 2.5, pz - lz * 2.5, 1.1, r.y);
      if (left !== right) {
        ai.shift = left ? 2.2 : -2.2;
        ai.shiftT = 0.6;
        ai.lift = Math.max(ai.lift, 0.15);
      }
      break;
    }
  }
  if (ai.shiftT > 0) ai.shiftT -= dt;
  else ai.shift *= Math.max(0, 1 - dt * 2);

  const lane = clamp(wander + inside + ai.shift, -(half - 1.2), half - 1.2);
  const left = leftOf(ahead.heading);
  const ax = ahead.x + left.x * lane;
  const az = ahead.z + left.z * lane;
  const err = wrapAngle(Math.atan2(-(ax - r.x), -(az - r.z)) - r.heading);

  /* how fast the next bit can be taken */
  const look = Math.max(14, Math.abs(v) * 1.4);
  const next = track.ahead(here, look + 10, take);
  const kappa = Math.max(1e-3, next.sharpest);
  const bite = 1 - 0.32 * clamp((Math.abs(v) - 14) / 14, 0, 1);
  const turn30 = track.turnAlong(track.walk(here, 3, take), 28, take);
  const wantsDrift = ai.drifting || (Math.abs(turn30) > 0.6 && ai.cooldown <= 0);
  const grip = wantsDrift ? spec.turn * spec.driftTurn * 1.02 : spec.turn * bite * 0.82;
  const corner = grip / kappa;
  // a squeeze ahead: taken steadily, and not in a drift
  const narrow = Math.min(half, next.narrowest);
  const squeeze = narrow < 5 ? 7 + 2.6 * narrow : Infinity;
  const target = Math.min(spec.maxSpeed + (r.boost > 0 ? 7.5 : 0), corner * (0.92 + 0.08 * d.skill), squeeze);

  let throttle = v < target ? 1 : 0;
  let brake = v > target * 1.18 + 0.5 ? 1 : 0;
  if (ai.lift > 0) {
    ai.lift -= dt;
    throttle = 0;
    brake = 0;
  }

  /* drifting */
  ai.cooldown = Math.max(0, ai.cooldown - dt);
  if (!ai.drifting && ai.cooldown <= 0 && v > 10 && !r.airborne && Math.abs(turn30) > 0.6 && narrow >= 5) {
    if (ai.rand() < d.drift) {
      ai.drifting = true;
      ai.dir = Math.sign(turn30);
      ai.held = 0;
    } else ai.cooldown = 1.6; // not this corner
  }
  let steer = clamp(err * 3, -1, 1);
  if (ai.drifting) {
    ai.held += dt;
    if (r.drift === 0) {
      // the hop, then steer hard the way of the corner to start the slide
      steer = ai.dir;
      if (ai.held > 0.9) ai.drifting = false;
    } else {
      const want = err * 3.2 + bend * v;
      steer = driftSteer(want, r, spec);
      const opening = Math.abs(track.turnAlong(here, 12, take)) < 0.1;
      if ((ai.held > 0.5 && opening) || err * r.drift < -0.45 || ai.held > 3.6 || v < 6) ai.drifting = false;
    }
    if (!ai.drifting) ai.cooldown = 0.5;
  }
  return { throttle, brake, steer, drift: ai.drifting };
}
