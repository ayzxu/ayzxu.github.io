/* sim — a race in progress: the karts, their drivers and the rules, run
   at a steady 60 steps a second whatever the frame rate. Each kart is the
   campus's ride (drive.ts: the same throttle, drift, mini-turbo, hop and
   crests, and the same walls, trees and lamps to hit), steered by you or
   by its CPU driver (ai.ts), and its progress round the circuit kept by
   race.ts. Karts bump each other; one too far off the circuit, stuck, or
   fallen off the world is lifted back onto the line. (What the karts
   knock down is the campus's to put back: the scene's Shatter does it.)

   The scene draws it, the HUD reads it and the window feeds it your keys;
   nothing here knows about React or Three.js, so a whole race can be run
   in a test. */

import { along, initialRide, stepRide, type RideInput, type RideState } from '../campus/drive';
import { specFor, type Spec } from '../campus/vehicle';
import { clearOfBuildings, floorAt, groundAt } from '../campus/world';
import { sfx } from '../campus/sfx';
import { aiInput, makeAi, type AiState } from './ai';
import { advance, lapTimes, saveRecords, loadRecords, sampleOf, standings, startProgress, wrongWay, type Progress, type Records } from './race';
import { FIELD, type RacerProfile } from './racers';
import { leftOf, Track, WALL_OUT, wrapAngle, type TrackDef } from './track';
import type { ItemId } from './items';

export type Phase = 'title' | 'countdown' | 'racing' | 'finished';

/** Seconds of 3, 2, 1 */
export const COUNTDOWN = 3;
/** The fixed step */
export const DT = 1 / 60;
/** Which grid slot you start from (0 is pole) */
export const PLAYER_SLOT = 4;
/** Once you've crossed the line, seconds before the results come up (the
    flag's moment): the others still out there are given a time guessed
    from their pace, and their real one as each comes in */
const RESULTS_AFTER = 2.5;
/* The derby's karts turn more gently than the campus's (whose turn is for
   weaving round people): a wider arc, and a wider drift */
const TURN = 0.74;
const DRIFT_TURN = 0.8;
/** How fast the keys' steering builds (per second), lets go, and, in a drift, trims */
const STEER_IN = 4.2;
const STEER_OUT = 8;
const STEER_DRIFT = 2.6;
/** How hard the steering assist can pull, at most */
const ASSIST = 0.9;

export type Racer = {
  index: number;
  profile: RacerProfile;
  ride: RideState;
  spec: Spec;
  /** the kart's own top speed, before rubber-banding */
  top: number;
  progress: Progress;
  ai: AiState | null;
  /** 1st, 2nd… (1-based) */
  place: number;
  /** where they started: 0 is pole */
  slot: number;
  /** carried for phase 2's items */
  item: ItemId | null;
  /** being lifted back onto the line: seconds left */
  rescue: number;
  /** seconds stuck, off the circuit, and without progress */
  stuck: number;
  lost: number;
  stalled: number;
  bestRun: number;
  /** the throttle first held during the countdown, at this race time */
  revvedAt: number | null;
  /** this step's keys, as last given */
  input: RideInput;
  /** the steering the keys have eased to (keys are all or nothing) */
  steer: number;
  /** off a ramp: in the air from it, and for how long */
  jumped: boolean;
  air: number;
  /** the boost pad last driven over (so one pad fires once) */
  pad: number;
};

/** Something for the HUD and the sound to react to */
export type Cue =
  | { kind: 'count'; n: number }
  | { kind: 'go' }
  | { kind: 'lap'; lap: number; final: boolean }
  | { kind: 'finish'; place: number }
  | { kind: 'rocket' }
  | { kind: 'stall' }
  | { kind: 'rescue' }
  | { kind: 'stunt' }
  | { kind: 'pad' }
  | { kind: 'wall'; power: number }
  | { kind: 'bump'; x: number; y: number; z: number; power: number };

export type Result = {
  index: number;
  name: string;
  colour: string;
  place: number;
  time: number | null;
  /** false while their time is still a guess (they're still racing) */
  done: boolean;
  bestLap: number | null;
  you: boolean;
};

const NO_INPUT: RideInput = { throttle: 0, brake: 0, steer: 0, drift: false };

export class DerbyRace {
  readonly track: Track;
  readonly racers: Racer[];
  readonly player: Racer;
  phase: Phase = 'title';
  /** race time: negative while counting down */
  clock = -COUNTDOWN;
  /** time since the race was made (for knocked-down trees growing back) */
  time = 0;
  paused = false;
  /** the steering assist on your kart */
  assist = true;
  /** bumped whenever the phase changes or something shown in words does */
  version = 0;
  /** waiting to be heard and shown; whoever reads them empties it */
  readonly cues: Cue[] = [];
  /** the standings, first to last (indices into racers) */
  order: number[];
  results: Result[] | null = null;
  records: Records;
  /** what the race you just finished set */
  newRecord = { lap: false, race: false };
  /** when you crossed the line */
  private doneAt = 0;
  /** how many had finished when the results were last made */
  private resultsDone = 0;
  private owed = 0;
  private listeners = new Set<() => void>();
  private readonly seed: number;

  constructor(def: TrackDef, field: RacerProfile[] = FIELD, seed = 1) {
    this.track = new Track(def, (x, z) => floorAt(x, z).y);
    this.seed = seed;
    this.racers = field.map((profile, index) => {
      const base = specFor(profile.garage);
      const spec = { ...base, turn: base.turn * TURN, driftTurn: base.driftTurn * DRIFT_TURN };
      return {
        index,
        profile,
        ride: initialRide(0, 0, 0),
        spec,
        top: spec.maxSpeed,
        progress: startProgress(this.track, 0, 0, 0),
        ai: profile.driving ? makeAi(seed * 977 + index * 131) : null,
        place: index + 1,
        slot: index,
        item: null,
        rescue: 0,
        stuck: 0,
        lost: 0,
        stalled: 0,
        bestRun: 0,
        revvedAt: null,
        input: NO_INPUT,
        steer: 0,
        jumped: false,
        air: 0,
        pad: -1,
      };
    });
    this.player = this.racers.find((r) => !r.ai) ?? this.racers[0];
    this.order = this.racers.map((_, k) => k);
    this.records = loadRecords(def.id);
    this.reset();
  }

  /* --- Listening, for React ------------------------------------------------------ */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getVersion = () => this.version;

  private changed() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  /* --- The grid ------------------------------------------------------------------ */

  /** Where grid slot k is: staggered pairs behind the line */
  gridSlot(k: number): { x: number; z: number; heading: number; run: number } {
    const run = -5 - k * 4.5;
    const p = this.track.pointAt(this.track.def.start + run);
    const left = leftOf(p.heading);
    const side = (k % 2 ? -1 : 1) * 2.6;
    return { x: p.x + left.x * side, z: p.z + left.z * side, heading: p.heading, run };
  }

  /** Everyone back on the grid, waiting at the title card */
  reset() {
    // you in PLAYER_SLOT, the rivals filling the rest in order
    const slots = this.racers.map((_, k) => k).filter((k) => k !== PLAYER_SLOT);
    for (const r of this.racers) {
      const slot = r === this.player ? PLAYER_SLOT : slots.shift()!;
      r.slot = slot;
      const g = this.gridSlot(slot);
      Object.assign(r.ride, initialRide(g.x, g.z, g.heading), { held: true });
      r.progress = startProgress(this.track, g.x, g.z, g.run);
      r.ai = r.profile.driving ? makeAi(this.seed * 977 + r.index * 131) : null;
      Object.assign(r, { rescue: 0, stuck: 0, lost: 0, stalled: 0, bestRun: g.run, revvedAt: null, item: null, input: NO_INPUT, steer: 0, jumped: false, air: 0, pad: -1 });
      r.spec.maxSpeed = r.top;
    }
    this.phase = 'title';
    this.clock = -COUNTDOWN;
    this.results = null;
    this.newRecord = { lap: false, race: false };
    this.cues.length = 0;
    this.owed = 0;
    this.paused = false;
    this.order = standings(this.racers.map((r) => r.progress));
    this.order.forEach((k, n) => (this.racers[k].place = n + 1));
    this.changed();
  }

  /** From the title card: the lights */
  start() {
    if (this.phase !== 'title') this.reset();
    this.phase = 'countdown';
    // a beat before the 3
    this.clock = -COUNTDOWN - 0.8;
    this.changed();
  }

  setPaused(on: boolean) {
    if (this.paused === on) return;
    this.paused = on;
    this.changed();
  }

  /** Lift your kart back onto the line (the R key) */
  rescuePlayer() {
    if (this.phase === 'racing' && this.player.rescue <= 0) this.beginRescue(this.player);
  }

  /* --- Time ------------------------------------------------------------------------- */

  /** A frame's worth: as many fixed steps as fit (at most a few, after a stall) */
  update(frame: number) {
    if (this.paused) return;
    this.owed = Math.min(this.owed + frame, DT * 5);
    while (this.owed >= DT) {
      this.owed -= DT;
      this.step(DT);
    }
  }

  step(dt: number) {
    this.time += dt;
    const ph = this.phase;
    if (ph === 'title') {
      for (const r of this.racers) this.hold(r);
      return;
    }
    const before = this.clock;
    this.clock += dt;
    if (ph === 'countdown') {
      for (const r of this.racers) {
        this.hold(r);
        // the throttle held from when? (too soon floods it; just before GO is a rocket start)
        const keys = r.ai ? null : this.player.input;
        if (keys) {
          if (keys.throttle > 0 && r.revvedAt === null) r.revvedAt = this.clock;
          if (keys.throttle <= 0) r.revvedAt = null;
        }
      }
      for (let n = COUNTDOWN; n >= 1; n--)
        if (before < -n && this.clock >= -n) {
          this.cues.push({ kind: 'count', n });
          this.changed();
        }
      if (this.clock >= 0) this.go();
      return;
    }

    /* racing (and after you've finished, the run-in) */
    this.rubberBand();
    const others = this.racers.map((r) => ({ x: r.ride.x, z: r.ride.z, speed: r.ride.speed }));
    for (const r of this.racers) {
      if (r.rescue > 0) {
        this.stepRescue(r, dt);
        continue;
      }
      const drivenByAi = r.ai && (r.progress.finished === null || r !== this.player);
      let input: RideInput;
      if (r === this.player && r.progress.finished === null) input = this.ease(r, dt);
      else if (r.ai && drivenByAi) input = aiInput(r.ai, r.profile.driving!, r.ride, r.spec, this.track, r.progress, others.filter((_, k) => k !== r.index), dt, true);
      else input = this.autopilot(r, dt);
      // a finished kart coasts in
      if (r.progress.finished !== null && r !== this.player) input = { ...input, throttle: Math.min(input.throttle, 0.5) };
      stepRide(r.ride, r.spec, input, dt);
    }
    this.collide();

    for (const r of this.racers) {
      if (r.rescue > 0) continue;
      const ev = advance(r.progress, this.track, r.ride.x, r.ride.z, r.ride.heading, r.ride.speed, this.clock, dt, this.track.def.laps);
      this.barriers(r);
      this.features(r, dt);
      this.offCourse(r, dt);
      this.watch(r, dt);
      if (r === this.player) {
        if (ev.lap && !ev.finished) this.cues.push({ kind: 'lap', lap: ev.lap + 1, final: ev.lap + 1 === this.track.def.laps });
        if (ev.finished) this.playerFinished();
      }
    }
    const order = standings(this.racers.map((r) => r.progress));
    let moved = false;
    order.forEach((k, n) => {
      if (this.racers[k].place !== n + 1) moved = true;
      this.racers[k].place = n + 1;
    });
    this.order = order;
    if (moved) this.changed();

    if (this.phase === 'finished' && this.clock - this.doneAt > RESULTS_AFTER) {
      // up after a moment; brought up to date as each of the others comes in
      const done = this.racers.filter((r) => r.progress.finished !== null).length;
      if (!this.results || done !== this.resultsDone) {
        this.resultsDone = done;
        this.results = this.makeResults();
        this.changed();
      }
    }
  }

  /** Held on the line, wheels on the ground, engine idling */
  private hold(r: Racer) {
    const g = r.ride;
    const keep = { x: g.x, z: g.z, heading: g.heading };
    stepRide(g, r.spec, NO_INPUT, DT);
    Object.assign(g, keep, { speed: 0, slide: 0, yawRate: 0, drift: 0, tier: 0, boost: 0 });
  }

  /** GO: the race is on; the start boosts handed out */
  private go() {
    this.phase = 'racing';
    this.clock = 0;
    this.cues.push({ kind: 'go' });
    for (const r of this.racers) {
      let at = r.revvedAt;
      if (r.ai) {
        // the CPUs: the better ones nail it more often
        const roll = r.ai.rand();
        at = roll < r.profile.driving!.skill * 0.55 ? -0.7 : roll > 0.97 ? -2.6 : null;
      }
      if (at === null) continue;
      if (at >= -1.05 && at <= -0.35) {
        r.ride.boost = 1.1;
        r.ride.boostTier = 2;
        sfx('boost', r.ride.x, r.ride.y, r.ride.z, 2);
        if (r === this.player) this.cues.push({ kind: 'rocket' });
      } else if (at < -2.2) {
        // flooded: it bogs down for a moment
        r.stalled = 0.9;
        if (r === this.player) this.cues.push({ kind: 'stall' });
      }
    }
    this.changed();
  }

  /** A CPU's top speed: its kart, a little off for its skill, and pulled
      toward you (faster when behind, slower when well ahead) */
  private rubberBand() {
    const you = this.player.progress.run;
    for (const r of this.racers) {
      if (!r.ai || r === this.player) continue;
      const gap = you - r.progress.run;
      const band = gap > 0 ? Math.min(0.13, gap / 260) : Math.max(-0.09, gap / 320);
      r.spec.maxSpeed = r.top * (0.955 + 0.045 * r.profile.driving!.skill) * (1 + band);
    }
    // a flooded start
    for (const r of this.racers) {
      if (r.stalled > 0) {
        r.stalled -= DT;
        r.ride.speed = Math.min(r.ride.speed, 1);
      }
    }
  }

  /** After you've finished, your kart drives itself round (a CPU's brain, borrowed) */
  private autopilot(r: Racer, dt: number): RideInput {
    r.ai ??= makeAi(this.seed + 99);
    return aiInput(r.ai, { skill: 0.9, drift: 0.5, lane: 0, wobble: 0.5 }, r.ride, r.spec, this.track, r.progress, [], dt, true);
  }

  /** Your keys, the steering eased in and out (a key is all or nothing;
      a thumb on a stick isn't): turning builds over a moment, lets go
      quicker, and trims gently in a drift */
  private ease(r: Racer, dt: number): RideInput {
    const want = r.input.steer;
    const rate = r.ride.drift ? STEER_DRIFT : Math.abs(want) > Math.abs(r.steer) || Math.sign(want) !== Math.sign(r.steer) ? STEER_IN : STEER_OUT;
    const step = rate * dt;
    r.steer += Math.max(-step, Math.min(step, want - r.steer));
    return { ...r.input, steer: this.assist ? this.assisted(r, r.steer) : r.steer };
  }

  /** The steering assist: where you'll be in a moment, if that's toward the
      barriers (or off the track), a nudge back the other way, more the
      further out you'd be. Your own steering still counts; this only adds. */
  private assisted(r: Racer, steer: number): number {
    const g = r.ride;
    const p = r.progress;
    if (g.airborne || g.speed < 3 || r.rescue > 0) return steer;
    const t = 0.35 + g.speed * 0.02;
    const fx = -Math.sin(g.heading + g.slide * 0.5);
    const fz = -Math.cos(g.heading + g.slide * 0.5);
    const at = this.track.locate(g.x + fx * g.speed * t, g.z + fz * g.speed * t, { lane: p.lane, s: p.s });
    const half = this.track.lanes[at.lane].pts[at.i].half;
    const over = Math.abs(at.lateral) - (half - 1.3);
    if (over <= 0) return steer;
    // positive steer is left: out to the left wants a nudge right
    const nudge = -Math.sign(at.lateral) * Math.min(1, over / 2.2) * ASSIST;
    return Math.max(-1, Math.min(1, steer + nudge));
  }

  /* --- The barriers, the ramps and the pads ------------------------------------------- */

  /** The barriers either side: you glance off them, losing speed by how square you hit */
  private barriers(r: Racer) {
    const g = r.ride;
    const p = r.progress;
    const pt = sampleOf(this.track, p);
    const side = p.lateral > 0 ? 1 : -1;
    const walls = this.track.walls[p.lane];
    if (!(side > 0 ? walls.left : walls.right)[p.i]) return;
    const limit = pt.half + WALL_OUT - 0.75;
    const over = Math.abs(p.lateral) - limit;
    if (over <= 0) return;
    // over the top in a jump
    if (g.airborne && g.y - pt.y > 1.1) return;
    const l = leftOf(pt.heading);
    g.x -= l.x * side * (over + 0.02);
    g.z -= l.z * side * (over + 0.02);
    p.lateral -= side * (over + 0.02);
    const rel = wrapAngle(g.heading - pt.heading);
    // heading out into it (left is a positive turn): turned along it, and slowed
    if (Math.sign(rel) === side && g.speed > 0) {
      const square = Math.abs(Math.sin(rel));
      g.heading = pt.heading + rel * 0.25;
      g.slide *= 0.5;
      g.speed *= 1 - Math.min(0.55, square * 0.9);
      g.bump = Math.max(g.bump, Math.min(0.8, square * 1.2));
      if (square > 0.35 && g.drift) {
        g.drift = 0;
        g.tier = 0;
        g.driftTime = 0;
      }
      const power = square * g.speed;
      if (power > 2.5) {
        sfx('crash', g.x, g.y + 0.5, g.z, Math.min(1, power / 10));
        if (r === this.player) this.cues.push({ kind: 'wall', power: Math.min(1, power / 10) });
      }
    }
  }

  /** Ramps lift you and throw you; pads boost you; a ramp jump landed well is worth a little boost */
  private features(r: Racer, dt: number) {
    const g = r.ride;
    const p = r.progress;
    if (g.airborne) r.air += dt;
    else {
      if (r.jumped && r.air > 0.45) {
        g.boost = Math.max(g.boost, 0.8);
        g.boostTier = Math.max(1, g.boostTier);
        sfx('boost', g.x, g.y, g.z, 1);
        if (r === this.player) this.cues.push({ kind: 'stunt' });
      }
      r.jumped = false;
      r.air = 0;
    }
    let onPad = -1;
    this.track.features.forEach((f, k) => {
      if (f.lane !== p.lane || Math.abs(p.lateral) > f.width / 2) return;
      const into = p.u - (f.u - f.length / 2);
      if (into < 0 || into > f.length) return;
      if (Math.cos(wrapAngle(g.heading - f.heading)) < 0.3) return;
      if (f.kind === 'boost') {
        onPad = k;
        if (r.pad !== k && !g.airborne) {
          g.boost = Math.max(g.boost, 1.15);
          g.boostTier = 2;
          sfx('boost', g.x, g.y, g.z, 2);
          if (r === this.player) this.cues.push({ kind: 'pad' });
        }
      } else if (!g.airborne && g.speed > 4) {
        // up the slope; drive.ts throws it once it's high enough
        const slope = f.height / f.length;
        const top = floorAt(g.x, g.z, g.y + 1).y + slope * into;
        if (g.y < top) {
          g.y = top;
          g.pitch = Math.atan(slope);
          g.groundVy = g.speed * slope * 1.25 + 1.2;
          r.jumped = true;
        }
      }
    });
    r.pad = onPad;
  }

  /* --- Off the circuit --------------------------------------------------------------- */

  /** Slower on the grass beside the circuit */
  private offCourse(r: Racer, dt: number) {
    const g = r.ride;
    const out = Math.abs(r.progress.lateral) - sampleOf(this.track, r.progress).half;
    if (out > 1.5 && !g.airborne && g.speed > r.top * 0.55) g.speed -= g.speed * Math.min(0.5, dt * 1.1);
  }

  /** Stuck, lost or fallen: lifted back */
  private watch(r: Racer, dt: number) {
    const g = r.ride;
    const p = r.progress;
    if (this.phase !== 'racing' && this.phase !== 'finished') return;
    const tooFar = Math.abs(p.lateral) > sampleOf(this.track, p).half + 18;
    r.lost = tooFar ? r.lost + dt : 0;
    const fell = g.y < groundAt(g.x, g.z) - 4;
    // no progress: stuck against something, or lost the way
    if (p.run > r.bestRun + 0.5) {
      r.bestRun = p.run;
      r.stuck = 0;
    } else r.stuck += dt;
    const patience = r === this.player ? 6 : 4.5;
    if (r.lost > 0.6 || fell || r.stuck > patience) this.beginRescue(r);
  }

  private beginRescue(r: Racer) {
    r.rescue = 1.4;
    Object.assign(r.ride, { speed: 0, drift: 0, tier: 0, driftTime: 0, boost: 0 });
    if (r === this.player) this.cues.push({ kind: 'rescue' });
  }

  /** Lifted: held where it is, then set down on the line, then let go */
  private stepRescue(r: Racer, dt: number) {
    const before = r.rescue;
    r.rescue = Math.max(0, r.rescue - dt);
    const g = r.ride;
    if (before > 0.6 && r.rescue <= 0.6) {
      // set down on the line, a little back from where they'd got to, beside anyone there
      const p = r.progress;
      const at = this.track.lanePoint(p.lane, p.u - 3);
      const left = leftOf(at.heading);
      let x = at.x;
      let z = at.z;
      for (const side of [0, 2.5, -2.5, 4.5, -4.5]) {
        const cx = at.x + left.x * side;
        const cz = at.z + left.z * side;
        const y = floorAt(cx, cz).y;
        if (clearOfBuildings(cx, cz, 1, y) && this.racers.every((o) => o === r || Math.hypot(o.ride.x - cx, o.ride.z - cz) > 2.2)) {
          x = cx;
          z = cz;
          break;
        }
      }
      Object.assign(g, initialRide(x, z, at.heading), { held: true });
      const proj = this.track.locate(x, z, { lane: p.lane, s: p.s });
      p.run += this.track.gap(p.s, proj.s);
      Object.assign(p, { lane: proj.lane, i: proj.i, u: proj.u, s: proj.s, lateral: proj.lateral });
      r.stuck = 0;
      r.lost = 0;
      r.bestRun = Math.min(r.bestRun, p.run);
      if (r.ai) Object.assign(r.ai, { drifting: false, reverse: 0, stuck: 0, shift: 0, shiftT: 0 });
      Object.assign(r, { steer: 0, jumped: false, air: 0 });
    }
    if (r.rescue <= 0.6) stepRide(g, r.spec, NO_INPUT, dt);
    else g.speed = 0;
  }

  /* --- Karts into karts ---------------------------------------------------------------- */

  private collide() {
    const R = 0.9;
    for (let i = 0; i < this.racers.length; i++) {
      const a = this.racers[i];
      if (a.rescue > 0) continue;
      for (let j = i + 1; j < this.racers.length; j++) {
        const b = this.racers[j];
        if (b.rescue > 0) continue;
        const A = a.ride;
        const B = b.ride;
        if (Math.abs(A.y - B.y) > 1.2) continue;
        const dx = B.x - A.x;
        const dz = B.z - A.z;
        const d = Math.hypot(dx, dz);
        if (d >= 2 * R || d < 1e-4) continue;
        const nx = dx / d;
        const nz = dz / d;
        // apart, each half the overlap (if there's room)
        const push = (2 * R - d) / 2 + 0.01;
        const ok = (g: RideState, sx: number, sz: number) => clearOfBuildings(g.x + sx, g.z + sz, 0.7, g.y);
        if (ok(A, -nx * push, -nz * push)) {
          A.x -= nx * push;
          A.z -= nz * push;
        }
        if (ok(B, nx * push, nz * push)) {
          B.x += nx * push;
          B.z += nz * push;
        }
        // closing along the line between them: share it out
        const ua = along(A.heading);
        const ub = along(B.heading);
        const va = A.speed * (ua.x * nx + ua.z * nz);
        const vb = B.speed * (ub.x * nx + ub.z * nz);
        const closing = va - vb;
        if (closing > 0) {
          const J = closing * 0.55;
          A.speed -= J * (ua.x * nx + ua.z * nz);
          B.speed += J * (ub.x * nx + ub.z * nz);
          A.bump = Math.max(A.bump, Math.min(0.6, closing / 10));
          B.bump = Math.max(B.bump, Math.min(0.6, closing / 10));
          if (closing > 1.5) this.cues.push({ kind: 'bump', x: (A.x + B.x) / 2, y: A.y + 0.5, z: (A.z + B.z) / 2, power: Math.min(1, closing / 8) });
        }
      }
    }
  }

  /* --- The end ------------------------------------------------------------------------- */

  private playerFinished() {
    const p = this.player.progress;
    this.doneAt = this.clock;
    this.phase = 'finished';
    const laps = lapTimes(p);
    const best = laps.length ? Math.min(...laps) : null;
    this.newRecord = saveRecords(this.track.def.id, best, p.finished);
    this.records = loadRecords(this.track.def.id);
    this.cues.push({ kind: 'finish', place: this.player.place });
    this.changed();
  }

  private makeResults(): Result[] {
    // anyone still out there: their time guessed from how far they had to go
    const L = this.track.length * this.track.def.laps;
    return this.order.map((k, n) => {
      const r = this.racers[k];
      const p = r.progress;
      let time = p.finished;
      if (time === null) {
        const pace = Math.max(8, p.run / Math.max(1, this.clock));
        time = this.clock + Math.max(0, L - p.run) / pace;
      }
      const laps = lapTimes(p);
      return { index: k, name: r.profile.name, colour: r.profile.colour, place: n + 1, time, done: p.finished !== null, bestLap: laps.length ? Math.min(...laps) : null, you: r === this.player };
    }).sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity)).map((x, n) => ({ ...x, place: n + 1 }));
  }

  /* --- For the HUD ----------------------------------------------------------------------- */

  wrongWay(): boolean {
    return this.phase === 'racing' && this.player.rescue <= 0 && wrongWay(this.player.progress);
  }

  /** The lap you're on, 1-based */
  lap(): number {
    return Math.min(this.track.def.laps, this.player.progress.laps + 1);
  }

  /** The time of the lap you're on */
  lapClock(): number {
    const s = this.player.progress.splits;
    // after the flag: the last lap's time
    if (this.player.progress.finished !== null) return s.length ? s[s.length - 1] - (s.length > 1 ? s[s.length - 2] : 0) : 0;
    return Math.max(0, (this.player.progress.finished ?? this.clock) - (s.length ? s[s.length - 1] : 0));
  }
}
