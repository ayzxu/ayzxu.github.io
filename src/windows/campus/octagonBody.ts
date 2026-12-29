/* octagonBody — a fighter's body, made to do what a drawing says (octagonPose.ts).

   A drawing says where the hips and the hands are to be and which way everything's turned; this finds the joints that do it. The arms and
   the legs are each two bones and a hinge, solved to reach where they're sent, with the elbow and the knee kept to whichever side they've been
   told. The feet are put down on the balls of them and stay there, turning on the spot when they have to, till the body's got too far from them, and then they
   step: the one on the side it's going first.

   Nothing's ever put anywhere at once. When what they're doing changes, however far they were from it, and however fast they were
   going, is kept, and dies away while the new thing goes on underneath (`turnTo`). And being hit is a push on some springs, on top of all that:
   it doesn't matter what they were in the middle of.

   In the cage's frame (octagon.ts), the canvas at 0. */

import * as THREE from 'three';
import { C, CHANNELS, GUARD, ROUND, smooth, type Pose } from './octagonPose';
import type { Drawn } from './octagonDrawn';
import type { Build } from './ragdoll';
import type { FigureRest, Rig } from './runner';

/** How far ahead of the ankle the ball of the foot is, and how much of it's under there (m, 1.77 m tall) */
const BALL = 0.125;
/** The rig's middle over its soles (runner.ts), and its spine's over that */
const MIDDLE = 0.95;
const WAIST = 0.085;
/** The torso turns about here, over the hips (m) */
const TURNS = 0.05;
/** How far back in the chest that is, and how far over, of the way to the edge of it */
const SPINE = 0.45;
const ACROSS = 0.45;
/** How far past the wrist the knuckles are, closed (m) */
export const KNUCKLES = 0.088;
/** Never dead straight: that's how a joint snaps */
const LONGEST = 0.992;

/** A step (s), how high it is (m), and how far a foot's left behind before it takes one */
const STEP = 0.15;
const LIFT = 0.045;
const STRAYED = 0.12;
const SETTLE = 0.045;
/** The furthest ahead of where they are one's put, for them to be over it by then (m) */
const REACHES = 0.24;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = (t: number) => t * t * (3 - 2 * t);
const glide = (t: number) => t * t * t * (10 + t * (6 * t - 15));

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export class Foot {
  /** where the ball of it is, and the way it points; and where its drawing had it turned then (it turns on from there) */
  x = 0;
  z = 0;
  yaw = 0;
  drawn = 0;
  /** stepping: from where, and how far through (1: it's down) */
  fx = 0;
  fz = 0;
  fyaw = 0;
  fup = 0;
  /** and where to: it's settled on more and more, the nearer down it is */
  tx = 0;
  tz = 0;
  tyaw = 0;
  k = 1;
  T = STEP;
  up = 0;
}

type Two<T> = [T, T];
const pair = <T>(f: () => T): Two<T> => [f(), f()];
const v3 = () => new THREE.Vector3();

/** What a hit's pushed on: each spring's channel, how stiff it is, and how much of the wobble's left after each swing */
const SPRINGS: [C, number, number][] = [
  [C.HYaw, 15, 0.42], [C.HPitch, 15, 0.4], [C.HRoll, 15, 0.42],
  [C.CYaw, 11, 0.55], [C.CPitch, 11, 0.55], [C.CRoll, 11, 0.55],
  [C.PX, 9, 0.75], [C.PZ, 9, 0.75], [C.PD, 11, 0.6], [C.PRoll, 11, 0.6], [C.PPitch, 11, 0.6],
  [C.LX, 13, 0.5], [C.LY, 13, 0.5], [C.LZ, 13, 0.5], [C.RX, 13, 0.5], [C.RY, 13, 0.5], [C.RZ, 13, 0.5],
  [C.FKnee, 12, 0.5], [C.BKnee, 12, 0.5],
];

/** Swapped over: the front of them the back, and the left the right */
const FRONT = [C.LX, C.LY, C.LZ, C.LEx, C.LEy, C.LEz, C.LRoll, C.LUp, C.FX, C.FZ, C.FYaw, C.FHeel, C.FKnee, C.FAir, C.FAx, C.FAy, C.FAz, C.FKx, C.FKy, C.FKz, C.FToe];
const BACK = [C.RX, C.RY, C.RZ, C.REx, C.REy, C.REz, C.RRoll, C.RUp, C.BX, C.BZ, C.BYaw, C.BHeel, C.BKnee, C.BAir, C.BAx, C.BAy, C.BAz, C.BKx, C.BKy, C.BKz, C.BToe];
const SIDEWAYS = [C.Turn, C.PX, C.PYaw, C.PRoll, C.CYaw, C.CRoll, C.HYaw, C.HRoll, C.LX, C.LEx, C.RX, C.REx, C.FX, C.FYaw, C.FAx, C.FKx, C.BX, C.BYaw, C.BAx, C.BKx];
function swapped(p: Pose) {
  FRONT.forEach((f, i) => {
    const k = p[f];
    p[f] = p[BACK[i]];
    p[BACK[i]] = k;
  });
  for (const c of SIDEWAYS) p[c] = -p[c];
}

export class Body {
  /** as it's drawn this frame, springs and all; what it was going to be before them, and how fast that was going */
  readonly at: Pose = Float64Array.from(GUARD);
  private readonly told: Pose = Float64Array.from(GUARD);
  private readonly going: Pose = new Float64Array(CHANNELS);
  /** how far off what it's told it still is, and that's speed; and how fast that dies away (per second) */
  private readonly off: Pose = new Float64Array(CHANNELS);
  private readonly offV: Pose = new Float64Array(CHANNELS);
  private quick = 14;
  private quickLegs = 14;
  private readonly jolt = new Float64Array(SPRINGS.length);
  private readonly joltV = new Float64Array(SPRINGS.length);

  /** where they are, the way they face, how fast they're going, and which foot's in front (1 the left) */
  x = 0;
  z = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  lead: 1 | -1 = 1;
  /** gone this much further than that, to reach somebody (m, in the cage) */
  carryX = 0;
  carryZ = 0;
  carryVX = 0;
  carryVZ = 0;
  /** and how far that's going to be: the feet go there ahead of the rest of them */
  goX = 0;
  goZ = 0;
  /** knocked off where they stand by this much (m, in the cage): all of them, and their feet go after it to catch them */
  reelX = 0;
  reelZ = 0;
  /** not all there: how much of how their chest and their head are held is whatever's become of them (octagonActor.ts has a ragdoll of them
      from the waist up), and how that has them: the chest against the hips, the head against the chest */
  readonly loose = { much: 0, chest: new THREE.Quaternion(), head: new THREE.Quaternion() };
  /** and how they'd be held if they were all there */
  readonly qChestTold = new THREE.Quaternion();
  readonly qHeadTold = new THREE.Quaternion();
  readonly feet: Two<Foot> = pair(() => new Foot());
  /** which of them have just come down */
  readonly trod: Two<boolean> = [false, false];
  /** down this much further, for the legs to reach */
  private sink = 0;
  get sunk() {
    return this.sink;
  }
  /** How high the hips are over the ankles, that far down into the knees (as the drawings have it) */
  high = (down: number) => this.stood - this.sole - down * this.leg;
  /** and off to one side, for the same; and how much of that there's to be (not while they're reaching for somebody) */
  private overX = 0;
  private overZ = 0;
  overFeet = 1;
  private quiet = 0;
  /** hands closed (1), in gloves, or open */
  closed: 0 | 1 = 1;
  /** no foot's to step just now (0 … 1), but for one that's been left right behind */
  hold = 0;

  /** Where everything's got to (left, right), worked out by `solve` */
  readonly hips = v3();
  readonly waist = v3();
  readonly neck = v3();
  readonly shoulder = pair(v3);
  readonly elbow = pair(v3);
  readonly fist = pair(v3);
  readonly hip = pair(v3);
  readonly knee = pair(v3);
  readonly ankle = pair(v3);
  readonly ball = pair(v3);
  readonly qHips = new THREE.Quaternion();
  readonly qChest = new THREE.Quaternion();
  readonly qHead = new THREE.Quaternion();
  private readonly qUpper = pair(() => new THREE.Quaternion());
  private readonly qThigh = pair(() => new THREE.Quaternion());
  private readonly qFoot = pair(() => new THREE.Quaternion());
  private readonly bend = { elbow: [0, 0], knee: [0, 0], roll: [0, 0] };
  /** Which way each upper arm went last frame, and each thigh, as the chest and the hips have it; and how long ago that was (s) */
  private readonly sideOf: Record<'elbow' | 'knee', Two<THREE.Vector3>> = { elbow: pair(v3), knee: pair(v3) };
  /** (and as they were left by `clear`, while they're part way up off the canvas) */
  private readonly lain: Record<'elbow' | 'knee', Two<THREE.Vector3>> = { elbow: pair(v3), knee: pair(v3) };
  /** Flat out again: nothing to go on from */
  flat() {
    for (const s of [...this.lain.elbow, ...this.lain.knee]) s.set(0, 0, 0);
  }
  private round = Infinity;

  /** How big they are against the drawings: by the leg, and by the arm */
  readonly leg: number;
  readonly arm: number;
  readonly thigh: number;
  readonly shin: number;
  readonly upper: number;
  readonly fore: number;
  private readonly stood: number;
  private readonly sole: number;
  private readonly sh0: Two<THREE.Vector3>;
  readonly rig: Rig;

  constructor(rig: Rig, rest: FigureRest) {
    this.rig = rig;
    this.thigh = -rig.knee[0].position.y;
    this.shin = -rig.ankle[0].position.y;
    this.upper = -rig.elbow[0].position.y;
    this.fore = rest.fore + KNUCKLES;
    this.stood = rest.hip[0].y;
    this.sole = this.stood - this.thigh - this.shin;
    this.leg = this.stood / 0.941;
    this.arm = (this.upper + this.fore) / 0.607;
    this.sh0 = [rig.shoulder[0].position.clone(), rig.shoulder[1].position.clone()];
    rig.body.position.set(0, 0, 0);
    rig.body.quaternion.identity();
    rig.pelvis.quaternion.identity();
    rig.wrist[0] = rig.wrist[1] = 0;
    rig.fist[0] = rig.fist[1] = 1;
  }

  /** The body as the ragdoll wants it told */
  build(): Build {
    const { rig } = this;
    const up = MIDDLE + WAIST;
    const s = this.sh0[0];
    const h = rig.hip[0].position;
    return { hip: [h.x, this.stood, h.z], thigh: this.thigh, shin: this.shin, waist: TURNS, shoulder: [s.x, up + s.y, s.z], upper: this.upper, fore: this.fore - KNUCKLES, neck: [0, up + rig.neck.position.y, rig.neck.position.z] };
  }

  /** Put somewhere, all at once, stood as `p` says */
  place(x: number, z: number, yaw: number, lead: 1 | -1, p: Pose = GUARD) {
    Object.assign(this, { x, z, yaw, lead, vx: 0, vz: 0, carryX: 0, carryZ: 0, carryVX: 0, carryVZ: 0, goX: 0, goZ: 0, sink: 0, overX: 0, overZ: 0, reelX: 0, reelZ: 0 });
    this.loose.much = 0;
    this.told.set(p);
    this.at.set(p);
    this.going.fill(0);
    this.off.fill(0);
    this.offV.fill(0);
    this.jolt.fill(0);
    this.joltV.fill(0);
    for (const s of [...this.sideOf.elbow, ...this.sideOf.knee]) s.set(0, 0, 0);
    for (const i of [0, 1] as const) this.plant(i);
  }
  /** A foot, down where it's meant to be */
  plant(i: 0 | 1) {
    const f = this.feet[i];
    const w = this.wanted(i, 0);
    Object.assign(f, { x: w[0], z: w[1], yaw: w[2], drawn: this.at[this.yawOf(i)], k: 1, up: 0 });
  }

  /** They're doing something else now: from however they are, over this long or so (s) */
  turnTo(over: number) {
    this.quick = 5.2 / Math.max(0.05, over);
    // (a leg that's up in the air takes a moment to come down, whatever the rest of them's doing)
    const up = Math.max(this.told[C.FAir], this.told[C.BAir], 0);
    this.quickLegs = 5.2 / Math.max(over, 0.2 + 0.18 * Math.min(1, up));
    for (let c = 0; c < CHANNELS; c++) {
      // (measured against what they're told next, in `pose`)
      this.off[c] = NaN;
      this.offV[c] = this.going[c];
    }
  }

  /** The other foot in front */
  swap(lead: 1 | -1) {
    if (lead === this.lead) return;
    this.lead = lead;
    swapped(this.told);
    swapped(this.going);
    swapped(this.off);
    swapped(this.offV);
    swapped(this.at);
    // (and what they were stood on's turned with them)
    for (const i of [0, 1] as const) this.feet[i].drawn = this.at[this.yawOf(i)];
    this.turnTo(0.3);
  }

  /** A push on one of the springs (rad/s, or m/s) */
  push(c: C, v: number) {
    const i = SPRINGS.findIndex((s) => s[0] === c);
    if (i >= 0) this.joltV[i] += v;
  }

  /** Told what to look like now, `dt` on */
  pose(target: Pose, dt: number) {
    this.round = dt;
    const { told, going, off, offV, at } = this;
    const [eBody, eLegs] = [Math.exp(-this.quick * dt), Math.exp(-this.quickLegs * dt)];
    for (let c = 0; c < CHANNELS; c++) {
      const quick = c < C.FX ? this.quick : this.quickLegs;
      const e = c < C.FX ? eBody : eLegs;
      if (Number.isNaN(off[c])) {
        off[c] = told[c] - target[c];
        // (gone right round, or on to something that has: the short way, there's nothing to undo)
        if (ROUND.includes(c)) off[c] -= Math.PI * 2 * Math.round(off[c] / (Math.PI * 2));
      }
      const j = offV[c] + quick * off[c];
      off[c] = (off[c] + j * dt) * e;
      offV[c] = (offV[c] - quick * j * dt) * e;
      const now = target[c] + off[c];
      if (dt > 0) {
        let v = (now - told[c]) / dt;
        if (ROUND.includes(c)) v -= (Math.PI * 2 * Math.round((v * dt) / (Math.PI * 2))) / dt;
        going[c] = v;
      }
      told[c] = now;
      at[c] = now;
    }
    // the springs, in small steps
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    SPRINGS.forEach(([c, w, z], i) => {
      let x = this.jolt[i];
      let v = this.joltV[i];
      for (let k = 0; k < n; k++) {
        v += (-w * w * x - 2 * z * w * v) * h;
        x += v * h;
      }
      this.jolt[i] = x;
      this.joltV[i] = v;
      at[c] += x;
    });
    at[C.FAir] = clamp(at[C.FAir], 0, 1);
    at[C.BAir] = clamp(at[C.BAir], 0, 1);
    at[C.PD] = Math.max(0, at[C.PD]);
  }

  private yawOf = (i: number) => ((i === 0) === (this.lead === 1) ? C.FYaw : C.BYaw);
  /** Whether it's the front one (of the feet, or the hands): 0 the left */
  isLead = (i: number) => (i === 0) === (this.lead === 1);

  /** Where the ball of a foot's wanted, and the way it's to point, `ahead` seconds on */
  private wanted(i: 0 | 1, ahead: number): [number, number, number] {
    const { at, leg, lead } = this;
    const front = this.isLead(i);
    const sx = at[front ? C.FX : C.BX] * leg * lead;
    const sz = at[front ? C.FZ : C.BZ] * leg;
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const yaw = this.yaw + lead * at[front ? C.FYaw : C.BYaw];
    // (the back one follows some of the way; all of it, when that's a long one)
    const much = front ? 1 : 0.7 + 0.3 * smooth(0.2, 0.4, Math.hypot(this.goX, this.goZ) / leg);
    // (no further ahead of them than a step is, however fast they're off)
    const v = Math.hypot(this.vx, this.vz) * ahead;
    if (v > REACHES * leg) ahead *= (REACHES * leg) / v;
    return [
      this.x + this.reelX + this.goX * much + c * sx + s * sz + Math.sin(yaw) * BALL * leg + this.vx * ahead,
      this.z + this.reelZ + this.goZ * much - s * sx + c * sz + Math.cos(yaw) * BALL * leg + this.vz * ahead,
      yaw,
    ];
  }

  /** Off it goes, over to where it's wanted */
  stepNow(i: 0 | 1, T = STEP) {
    const f = this.feet[i];
    const w = this.wanted(i, T);
    Object.assign(f, { fx: f.x, fz: f.z, fyaw: this.footYaw(i), fup: f.up, k: 0, T, tx: w[0], tz: w[1], tyaw: w[2] });
  }
  footYaw(i: 0 | 1) {
    const f = this.feet[i];
    return f.yaw + this.lead * (this.at[this.yawOf(i)] - f.drawn);
  }

  /** The feet on by dt */
  walk(dt: number) {
    const { feet, at, leg } = this;
    let first: 0 | 1 | -1 = -1;
    let most = 0;
    let moving = false;
    const speed = Math.hypot(this.vx, this.vz);
    for (const i of [0, 1] as const) {
      const f = feet[i];
      this.trod[i] = false;
      const air = at[this.isLead(i) ? C.FAir : C.BAir];
      const c = this.yawOf(i);
      if (air > 0.93) {
        // (up in the air: it'll come down where it's wanted by then)
        const w = this.wanted(i, 0.06);
        Object.assign(f, { x: w[0], z: w[1], yaw: w[2], drawn: at[c], k: 1, up: 0 });
        continue;
      }
      if (f.k < 1) {
        moving = true;
        f.k = Math.min(1, f.k + dt / f.T);
        this.trod[i] = f.k >= 1;
        const w = this.wanted(i, (1 - f.k) * f.T);
        const k = glide(f.k);
        const follow = (1 - Math.exp(-dt * 26)) * (1 - f.k);
        f.tx += (w[0] - f.tx) * follow;
        f.tz += (w[1] - f.tz) * follow;
        f.tyaw += Math.atan2(Math.sin(w[2] - f.tyaw), Math.cos(w[2] - f.tyaw)) * follow;
        f.x = f.fx + (f.tx - f.fx) * k;
        f.z = f.fz + (f.tz - f.fz) * k;
        const turn = Math.atan2(Math.sin(f.tyaw - f.fyaw), Math.cos(f.tyaw - f.fyaw));
        f.yaw = f.fyaw + turn * k;
        f.drawn = at[c];
        f.up = f.fup * (1 - k) + Math.sin(Math.PI * f.k) ** 2 * LIFT * leg * Math.min(1, 0.35 + Math.hypot(f.tx - f.fx, f.tz - f.fz) / 0.25);
        continue;
      }
      if (air > 0.02) continue;
      const w = this.wanted(i, STEP * 0.75);
      const off = Math.hypot(w[0] - f.x, w[1] - f.z) / leg;
      const turned = Math.abs(Math.atan2(Math.sin(w[2] - this.footYaw(i)), Math.cos(w[2] - this.footYaw(i))));
      // (the one on the side they're going goes, and the other's brought after it)
      const toward = speed > 0.1 && (f.x - this.x) * this.vx + (f.z - this.z) * this.vz > 0 ? 0.05 : 0;
      const need = off + toward + Math.max(0, turned - 0.35) * 0.2;
      if (need > most) {
        most = need;
        first = i;
      }
    }
    this.quiet = moving ? 0 : this.quiet + dt;
    if (first === -1) return;
    const other = feet[first ? 0 : 1];
    const otherAir = at[this.isLead(first ? 0 : 1) ? C.FAir : C.BAir];
    const least = (this.quiet > 0.3 && speed < 0.3 ? SETTLE + 0.03 : STRAYED) + this.hold * 0.34;
    if (most < least) return;
    if (otherAir > 0.4) {
      // (on the one leg, with the other up: it's stood on. But one that's been left a long way behind is hopped up under them, not dragged)
      if (most > HOPS && feet[first].k >= 1) this.stepNow(first, STEP * 0.6);
      return;
    }
    if (other.k >= 1 || (other.k > 0.62 && most > 0.24)) this.stepNow(first, STEP * clamp(1.12 - most * 0.5, 0.72, 1));
  }

  /** Every joint, for the pose they're in */
  solve() {
    this.trunk();
    for (const i of [0, 1] as const) this.armTo(i);
    for (const i of [0, 1] as const) this.legTo(i);
  }

  /** The hips, the chest and the head, and what hangs from them */
  trunk() {
    const { at, lead, leg } = this;
    const round = this.yaw + lead * at[C.Turn];
    tipped(this.qHips, round, at[C.PPitch], lead * at[C.PRoll], lead * at[C.PYaw]);
    tipped(this.qChest, round, at[C.CPitch], lead * at[C.CRoll], lead * at[C.CYaw]);
    tipped(this.qHead, round, at[C.HPitch], lead * at[C.HRoll], lead * at[C.HYaw]);
    this.qChestTold.copy(this.qChest);
    this.qHeadTold.copy(this.qHead);
    const { much } = this.loose;
    if (much > 0) {
      this.qChest.slerp(qa.copy(this.qHips).multiply(this.loose.chest), much);
      this.qHead.slerp(qa.copy(this.qChest).multiply(this.loose.head), much);
    }
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const [px, pz] = [at[C.PX] * leg * lead, at[C.PZ] * leg];
    this.hips.set(this.x + this.carryX + this.overX + this.reelX + c * px + s * pz, this.stood - at[C.PD] * leg - this.sink, this.z + this.carryZ + this.overZ + this.reelZ - s * px + c * pz);
    this.hang();
  }
  private hang() {
    const { rig, hips, waist } = this;
    waist.set(0, TURNS, 0).applyQuaternion(this.qHips).add(hips);
    // (from the waist up, as the rig has it: from its spine)
    const rise = MIDDLE + WAIST - this.stood - TURNS;
    for (const i of [0, 1] as const) {
      this.hip[i].copy(rig.hip[i].position);
      this.hip[i].y = 0;
      this.hip[i].applyQuaternion(this.qHips).add(hips);
      this.shoulder[i].copy(this.sh0[i]);
      this.shoulder[i].y += rise + this.at[this.isLead(i) ? C.LUp : C.RUp];
      this.shoulder[i].applyQuaternion(this.qChest).add(waist);
    }
    this.neck.copy(rig.neck.position);
    this.neck.y += rise;
    this.neck.applyQuaternion(this.qChest).add(waist);
  }

  /** Where the drawing has a hand's knuckles, and the way its elbow's out */
  handAt(i: 0 | 1, to: THREE.Vector3, out: THREE.Vector3) {
    const { at, lead, arm } = this;
    const k = this.isLead(i) ? C.LX : C.RX;
    const round = this.yaw + lead * at[C.Turn];
    to.set(at[k] * lead, at[k + 1], at[k + 2]).multiplyScalar(arm).applyAxisAngle(Y, round).add(this.neck);
    out.set(at[k + 3] * lead, at[k + 4], at[k + 5]).applyAxisAngle(Y, round);
  }
  /** Not through their own chest: out in front of it, or round the side, if that's nearer */
  clearOf(to: THREE.Vector3, i: 0 | 1) {
    qc.copy(this.qChest).invert();
    a3.subVectors(to, this.waist).applyQuaternion(qc);
    const tall = this.sh0[0].y + MIDDLE + WAIST - this.stood - TURNS;
    const k = this.arm;
    // (thinner toward the top and the bottom of it)
    // (and down as far as the hips, a bit narrower there)
    const w = smooth(-0.34, -0.2, a3.y) * (1 - smooth(tall - 0.03, tall + 0.1, a3.y));
    if (w <= 0) return;
    const low = 1 - 0.14 * (1 - smooth(-0.12, 0.04, a3.y));
    const [rx, rz, cz] = [0.215 * k * low, 0.185 * k * low, 0.03 * k];
    const [x, z] = [a3.x / rx, (a3.z - cz) / rz];
    if (x * x + z * z >= 1) return;
    // (out along a line from the far side of them, by the spine: a hand goes round its own side of them, or the front, and nothing's
    // ever sent one way and then the other)
    const ox = i === 0 ? -ACROSS : ACROSS;
    const [dx, dz] = [x - ox, z + SPINE];
    const dd = Math.max(0.01, dx * dx + dz * dz);
    const od = ox * dx - SPINE * dz;
    const s = 1 + ((-od + Math.sqrt(od * od + dd * (1 - SPINE * SPINE - ACROSS * ACROSS))) / dd - 1) * w;
    a3.x = (ox + dx * s) * rx;
    a3.z = (dz * s - SPINE) * rz + cz;
    to.copy(a3).applyQuaternion(this.qChest).add(this.waist);
  }
  armTo(i: 0 | 1) {
    this.handAt(i, a1, a2);
    this.clearOf(a1, i);
    this.reach(i, a1, a2);
  }
  /** An arm to somewhere: the shoulder goes with it, a little, when it's a stretch */
  reach(i: 0 | 1, to: THREE.Vector3, out: THREE.Vector3) {
    const S = this.shoulder[i];
    const L = this.upper + this.fore;
    a3.subVectors(to, S);
    const far = a3.length();
    const more = clamp(far - L * 0.94, 0, 0.055);
    if (more > 0) S.addScaledVector(a3, (more / far) * smooth(0, 0.055, more));
    const was = b6.copy(this.sideOf.elbow[i]).applyQuaternion(this.qChest);
    const solve = (o: THREE.Vector3) => (this.bend.elbow[i] = twoBones(S, to, o, this.upper, this.fore, this.elbow[i], this.fist[i], this.qUpper[i], -1, b4.copy(was), this.round * ELBOWS));
    solve(out);
    // (and not with the forearm through their own ribs: the elbow's swung round, about the line from the shoulder to the hand, till it isn't)
    const deep = this.inChest(i);
    if (deep > 0.02) {
      a5.subVectors(to, S).normalize();
      let [best, at] = [deep, 0];
      for (const turn of SWINGS) {
        solve(a6.copy(out).applyAxisAngle(a5, turn));
        const d = this.inChest(i);
        if (d < best) [best, at] = [d, turn];
        if (d <= 0.02) break;
      }
      solve(a6.copy(out).applyAxisAngle(a5, at));
    }
    this.bend.roll[i] = this.at[this.isLead(i) ? C.LRoll : C.RRoll] * (i === 0 ? 1 : -1);
  }

  /** How far into their own chest an elbow, or the forearm past it, is (as a part of the way from the skin to the middle; 0, it isn't) */
  inChest(i: 0 | 1): number {
    qc.copy(this.qChest).invert();
    const tall = this.sh0[0].y + MIDDLE + WAIST - this.stood - TURNS;
    const k = this.arm;
    let worst = 0;
    for (const along of [0, 0.35, 0.65]) {
      a3.lerpVectors(this.elbow[i], this.fist[i], along).sub(this.waist).applyQuaternion(qc);
      const w = smooth(-0.34, -0.2, a3.y) * (1 - smooth(tall - 0.03, tall + 0.1, a3.y));
      if (w <= 0) continue;
      const low = 1 - 0.14 * (1 - smooth(-0.12, 0.04, a3.y));
      // (in from the skin by as much as the arm's thick)
      const [x, z] = [a3.x / (0.215 * k * low - 0.03), (a3.z - 0.03 * k) / (0.185 * k * low - 0.03)];
      worst = Math.max(worst, (1 - Math.hypot(x, z)) * w);
    }
    return worst;
  }

  /** Where a foot's ankle is (up in the air, or over the ball of it on the canvas), which way the knee's out, and how the foot's turned */
  private footAt(i: 0 | 1, to: THREE.Vector3, out: THREE.Vector3) {
    const { at, lead, leg } = this;
    const front = this.isLead(i);
    const k = front ? C.FX : C.BX;
    const f = this.feet[i];
    const yaw = this.footYaw(i);
    const heel = clamp(at[k + 3], 0, 1.35) + f.up * 4;
    const sole = this.sole;
    qa.setFromAxisAngle(Y, yaw).multiply(qb.setFromAxisAngle(X, heel));
    to.set(0, sole, -BALL * leg).applyQuaternion(qa);
    to.x += f.x;
    to.y += f.up + 0.05 * Math.sin(heel);
    to.z += f.z;
    this.qFoot[i].copy(qa);
    // (the knee goes out over the toes, near enough)
    const knee = this.yaw + Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * 0.62 + lead * at[k + 4] * (front ? 1 : -1);
    // (and up, for whoever's sat down with their feet out in front of them)
    out.set(Math.sin(knee), 0.4, Math.cos(knee));
    const air = at[k + 5];
    if (air > 0) {
      const w = ease(clamp(air, 0, 1));
      a4.set(at[k + 6] * lead, at[k + 7], at[k + 8]).multiplyScalar(leg).applyAxisAngle(Y, this.yaw).add(this.hip[i]);
      a4.y = Math.max(a4.y, sole * 0.9);
      to.lerp(a4, w);
      a4.set(at[k + 9] * lead, at[k + 10], at[k + 11]).applyAxisAngle(Y, this.yaw);
      out.lerp(a4, w);
    }
    return air;
  }
  /** The same, for whoever's got other ideas about it */
  foot = (i: 0 | 1, to: THREE.Vector3, out: THREE.Vector3) => this.footAt(i, to, out);
  footTurn = (i: 0 | 1) => this.qFoot[i];
  /** A shoulder back where it was before its arm was sent anywhere */
  shoulderBack(i: 0 | 1) {
    this.shoulder[i].copy(this.sh0[i]);
    this.shoulder[i].y += MIDDLE + WAIST - this.stood - TURNS + this.at[this.isLead(i) ? C.LUp : C.RUp];
    this.shoulder[i].applyQuaternion(this.qChest).add(this.waist);
  }
  legTo(i: 0 | 1) {
    const air = this.footAt(i, a1, a2);
    this.stretch(i, a1, a2, air);
  }
  /** A leg to somewhere (the ankle) */
  stretch(i: 0 | 1, to: THREE.Vector3, out: THREE.Vector3, air: number) {
    this.bend.knee[i] = twoBones(this.hip[i], to, out, this.thigh, this.shin, this.knee[i], this.ankle[i], this.qThigh[i], 1, b4.copy(this.sideOf.knee[i]).applyQuaternion(this.qHips), this.round * KNEES);
    if (air > 0) {
      // (off the ground a foot goes with the shin, the toes pointed as much as they're to be)
      const toe = this.at[this.isLead(i) ? C.FToe : C.BToe];
      qa.copy(this.qThigh[i]).multiply(qb.setFromAxisAngle(X, this.bend.knee[i] + toe));
      this.qFoot[i].slerp(qa, ease(clamp(air, 0, 1)));
    }
    this.ball[i].set(0, -this.sole * 0.6, BALL * this.leg).applyQuaternion(this.qFoot[i]).add(this.ankle[i]);
  }

  /** Down into the knees as far as both feet need them, if it's further than they were told */
  settle(dt: number) {
    let need = 0;
    const L = (this.thigh + this.shin) * 0.985;
    // (on the way back from a long one, they're over their feet till those have come back too, and not sat down between them)
    let [px, pz] = [0, 0];
    for (const i of [0, 1] as const) {
      const air = this.footAt(i, a1, a2);
      if (air > 0.3) continue;
      const h = this.hip[i];
      const [x, z] = [a1.x - h.x + this.overX, a1.z - h.z + this.overZ];
      const up = h.y + this.sink - a1.y - 0.13 * this.leg;
      const flat = Math.hypot(x, z);
      const most = Math.sqrt(Math.max(0.02, L * L - up * up));
      if (flat <= most) continue;
      px += (x / flat) * (flat - most) * (1 - air / 0.3);
      pz += (z / flat) * (flat - most) * (1 - air / 0.3);
    }
    const [ox, oz] = [this.overX, this.overZ];
    const back = 1 - Math.exp(-dt * 20);
    this.overX += (px * this.overFeet - this.overX) * back;
    this.overZ += (pz * this.overFeet - this.overZ) * back;
    if (this.overX !== ox || this.overZ !== oz) {
      this.hips.x += this.overX - ox;
      this.hips.z += this.overZ - oz;
      this.hang();
    }
    for (const i of [0, 1] as const) {
      const air = this.footAt(i, a1, a2);
      if (air > 0.3) continue;
      const h = this.hip[i];
      const flat = (a1.x - h.x) ** 2 + (a1.z - h.z) ** 2;
      const up = h.y + this.sink - a1.y;
      need = Math.max(need, (up - Math.sqrt(Math.max(0.02, L * L - flat))) * (1 - air / 0.3));
    }
    const was = this.sink;
    this.sink += (clamp(need, 0, 0.42) - this.sink) * (1 - Math.exp(-dt * 26));
    if (this.sink !== was) {
      this.hips.y += was - this.sink;
      this.hang();
    }
  }

  /** Which side the elbows and the knees have ended up, to go on from */
  private settled() {
    qi.copy(this.qHips).invert();
    qc.copy(this.qChest).invert();
    for (const i of [0, 1] as const) {
      outOf(this.shoulder[i], this.elbow[i], this.sideOf.elbow[i]).applyQuaternion(qc);
      outOf(this.hip[i], this.knee[i], this.sideOf.knee[i]).applyQuaternion(qi);
    }
  }
  /** Onto the rig, in the cage it's hung in */
  write() {
    const { rig, stood } = this;
    this.settled();
    // (its middle's over the hips by this much, and it hangs from there)
    a1.set(0, MIDDLE - stood, 0).applyQuaternion(this.qHips);
    rig.root.position.copy(this.hips).add(a1);
    rig.root.quaternion.copy(this.qHips);
    qi.copy(this.qHips).invert();
    qc.copy(this.qChest).invert();
    rig.spine.quaternion.copy(qi).multiply(this.qChest);
    this.seatSpine();
    rig.neck.quaternion.copy(qc).multiply(this.qHead);
    const rise = MIDDLE + WAIST - stood - TURNS;
    for (const i of [0, 1] as const) {
      rig.shoulder[i].position.subVectors(this.shoulder[i], this.waist).applyQuaternion(qc);
      rig.shoulder[i].position.y -= rise;
      rig.shoulder[i].quaternion.copy(qc).multiply(this.qUpper[i]);
      rig.elbow[i].quaternion.setFromAxisAngle(X, -this.bend.elbow[i]).multiply(qb.setFromAxisAngle(Y, this.bend.roll[i]));
      rig.hip[i].quaternion.copy(qi).multiply(this.qThigh[i]);
      rig.knee[i].quaternion.setFromAxisAngle(X, this.bend.knee[i]);
      qa.copy(this.qThigh[i]).multiply(rig.knee[i].quaternion).invert();
      rig.ankle[i].quaternion.copy(qa).multiply(this.qFoot[i]);
    }
    rig.fist[0] = rig.fist[1] = this.closed;
  }
  /** The torso turns about the waist, not about where the rig's spine is, which for some of them's halfway up it */
  seatSpine() {
    const { rig, stood } = this;
    const rise = MIDDLE + WAIST - stood - TURNS;
    rig.spine.position.set(0, rise, 0).applyQuaternion(rig.spine.quaternion);
    rig.spine.position.y += stood + TURNS - MIDDLE;
  }
  /** Where they are, for whoever wants to know */
  show(d: Drawn, down: boolean) {
    a1.set(0, 0.13, 0.03).applyQuaternion(this.qHead).add(this.neck).toArray(d.head);
    a1.lerpVectors(this.waist, this.neck, 0.6).toArray(d.chest);
    this.hips.toArray(d.hips);
    for (const i of [0, 1] as const) {
      this.fist[i].toArray(d.hands[i]);
      this.ball[i].toArray(d.feet[i]);
      d.stepped[i] = this.trod[i];
    }
    d.down = down;
  }
  /** Nothing of them through the canvas: a hand or a foot that would be is put down on it, and bends to be there; and after that
      it's all of them that's up, by as much as the worst of the rest would be in it */
  clear(much = 1) {
    const { rig, lain } = this;
    const [arms, legs] = [this.round * ELBOWS * 0.6, this.round * KNEES * 0.6];
    qc.copy(this.qChest).invert();
    qi.copy(rig.root.quaternion).invert();
    for (const i of [0, 1] as const) {
      // (always worked out again, so there's never a moment when it starts to be; the joint out where it was, and up, if it's anywhere)
      const [f, e] = [this.fist[i], this.elbow[i]];
      a1.copy(f).setY(Math.max(0.022, f.y));
      a2.lerpVectors(this.shoulder[i], f, 0.5).sub(e).negate();
      a2.y += 0.02 + Math.max(0, 0.03 - e.y) * 4;
      let bend = twoBones(this.shoulder[i], a1, a2, this.upper, this.fore, e, f, this.qUpper[i], -1, b4.copy(lain.elbow[i]).applyQuaternion(this.qChest), arms);
      outOf(this.shoulder[i], e, lain.elbow[i]).applyQuaternion(qc);
      qa.copy(qc).multiply(this.qUpper[i]);
      rig.shoulder[i].quaternion.slerp(qa, much);
      rig.elbow[i].quaternion.slerp(qa.setFromAxisAngle(X, -bend), much);
      const [n, k] = [this.ankle[i], this.knee[i]];
      a1.copy(n).setY(Math.max(this.sole * 0.5, n.y));
      a2.subVectors(k, a3.lerpVectors(this.hip[i], n, 0.5));
      a2.y += 0.02 + Math.max(0, 0.04 - k.y) * 4;
      bend = twoBones(this.hip[i], a1, a2, this.thigh, this.shin, k, n, this.qThigh[i], 1, b4.copy(lain.knee[i]).applyQuaternion(rig.root.quaternion), legs);
      outOf(this.hip[i], k, lain.knee[i]).applyQuaternion(qi);
      qa.copy(qi).multiply(this.qThigh[i]);
      rig.hip[i].quaternion.slerp(qa, much);
      rig.knee[i].quaternion.slerp(qa.setFromAxisAngle(X, bend), much);
    }
    const head = a4.set(0, 0.14, 0.02).applyQuaternion(this.qHead).add(this.neck);
    const deep = Math.max(0, 0.07 - this.hips.y, 0.06 - head.y, 0.05 - this.neck.y, 0.03 - this.shoulder[0].y, 0.03 - this.shoulder[1].y, 0.02 - this.elbow[0].y, 0.02 - this.elbow[1].y, 0.025 - this.knee[0].y, 0.025 - this.knee[1].y) * much;
    if (deep <= 0) return;
    rig.root.position.y += deep;
    for (const p of [this.hips, this.waist, this.neck, ...this.fist, ...this.elbow, ...this.knee, ...this.ankle, ...this.ball, ...this.shoulder, ...this.hip]) p.y += deep;
  }
  /** Where everything is, from the rig (somebody else has had it) */
  readBack() {
    const { rig } = this;
    const at = (o: THREE.Object3D, to: THREE.Vector3, x = 0, y = 0, z = 0) => {
      // (in the cage: the rig's hung in a group that's put there)
      to.set(x, y, z);
      for (let p: THREE.Object3D | null = o; p; p = p === rig.root ? null : p.parent) to.applyQuaternion(p.quaternion).add(p.position);
      return to;
    };
    // (its middle's over the hips: so are they, from it)
    at(rig.root, this.hips, 0, this.stood - MIDDLE, 0);
    at(rig.spine, this.waist, 0, this.stood + TURNS - MIDDLE - WAIST, 0);
    at(rig.neck, this.neck);
    for (const i of [0, 1] as const) {
      at(rig.shoulder[i], this.shoulder[i]);
      at(rig.elbow[i], this.elbow[i]);
      at(rig.elbow[i], this.fist[i], 0, -this.fore, 0);
      at(rig.hip[i], this.hip[i]);
      at(rig.knee[i], this.knee[i]);
      at(rig.ankle[i], this.ankle[i]);
      at(rig.ankle[i], this.ball[i], 0, -this.sole * 0.6, BALL * this.leg);
    }
    this.qHips.copy(rig.root.quaternion);
    this.qChest.copy(rig.root.quaternion).multiply(rig.spine.quaternion);
    this.qHead.copy(this.qChest).multiply(rig.neck.quaternion);
  }
  /** The shoulders back in their sockets (somebody else has the rig) */
  unhunch() {
    for (const i of [0, 1] as const) this.rig.shoulder[i].position.copy(this.sh0[i]);
  }
}

const a1 = v3();
const a2 = v3();
const a3 = v3();
const a4 = v3();
const a5 = v3();
const a6 = v3();
const b6 = v3();
/** How far round an elbow's tried, to be out of their ribs (rad) */
const SWINGS = [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6];
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const qi = new THREE.Quaternion();
const b1 = v3();
const b2 = v3();
const b3 = v3();
const b4 = v3();
const b5 = v3();
const m4 = new THREE.Matrix4();
/** How far the foot they're stood on is left behind, with the other up, before it's hopped after them (of a leg) */
const HOPS = 0.42;
/** How quickly an elbow and a knee can swing round from one side to another (rad/s) */
const ELBOWS = 26;
const KNEES = 22;

/** Which way the first bone goes, from the one end to the joint in the middle */
const outOf = (from: THREE.Vector3, mid: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 => to.subVectors(mid, from).normalize();

/** Turned to face `round`, tipped ahead and over from there, and only then turned about their own length */
function tipped(q: THREE.Quaternion, round: number, pitch: number, over: number, yaw: number) {
  q.setFromAxisAngle(Y, round).multiply(qb.setFromAxisAngle(X, pitch)).multiply(qb.setFromAxisAngle(Z, -over)).multiply(qb.setFromAxisAngle(Y, yaw));
}

/**
 * Two bones and a hinge, from `from` to as near `to` as they reach: the joint in the middle's put to the `out` side. Where it is goes into
 * `mid`, where the end's got to into `end`, how the first bone's turned into `q` (down its own −y, folding `way` about its x: 1 a knee, the
 * shin going back, or −1 an elbow), and how far it's folded comes back. `was`: which way the first bone went last, and `most` how
 * far round from there the joint can be.
 */
export function twoBones(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3, U: number, F: number, mid: THREE.Vector3, end: THREE.Vector3, q: THREE.Quaternion, way: 1 | -1, was?: THREE.Vector3, most = Infinity): number {
  b1.subVectors(to, from);
  const real = b1.length() || 1e-6;
  const d = clamp(real, Math.abs(U - F) + 0.03, (U + F) * LONGEST);
  b1.divideScalar(real);
  // out to the side, square to the line between
  b2.copy(out).addScaledVector(b1, -out.dot(b1));
  let l = b2.length();
  if (l < 0.02) {
    // (told to be out along it: there's no such side. Whichever's nearest to down and back)
    b3.set(0.02, -1, -0.03);
    b2.addScaledVector(b3.addScaledVector(b1, -b3.dot(b1)), 0.05);
    l = b2.length() || 1;
  }
  b2.divideScalar(l);
  if (was && most < 3) {
    b5.copy(was).addScaledVector(b1, -was.dot(b1));
    const w = b5.length();
    if (w > 0.04) {
      b5.divideScalar(w);
      const turn = Math.atan2(b3.crossVectors(b5, b2).dot(b1), b5.dot(b2));
      if (Math.abs(turn) > most) {
        const to = Math.sign(turn) * most;
        b2.crossVectors(b1, b5).multiplyScalar(Math.sin(to)).addScaledVector(b5, Math.cos(to));
      }
    }
  }
  const cos = clamp((U * U + d * d - F * F) / (2 * U * d), -1, 1);
  const sin = Math.sqrt(1 - cos * cos);
  mid.copy(from).addScaledVector(b1, U * cos).addScaledVector(b2, U * sin);
  end.copy(from).addScaledVector(b1, d);
  // the first bone's own frame: y back up it, z to the side the joint's out (a knee) or away from it (an elbow)
  // (worked out from both, and not from the side alone: with the end tucked in nearer than the joint, that's the other way about)
  b2.multiplyScalar(cos).addScaledVector(b1, -sin).multiplyScalar(way);
  b3.subVectors(from, mid).divideScalar(U);
  b1.crossVectors(b3, b2);
  q.setFromRotationMatrix(m4.makeBasis(b1, b3, b2));
  return Math.PI - Math.acos(clamp((U * U + F * F - d * d) / (2 * U * F), -1, 1));
}
