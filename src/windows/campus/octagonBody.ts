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
/** How far past the wrist the knuckles are, closed (m) */
export const KNUCKLES = 0.088;
/** Never dead straight: that's how a joint snaps */
const LONGEST = 0.992;

/** A step (s), how high it is (m), and how far a foot's left behind before it takes one */
const STEP = 0.15;
const LIFT = 0.045;
const STRAYED = 0.12;
const SETTLE = 0.045;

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
  /** and how far that's going to be: the feet go there ahead of the rest of them */
  goX = 0;
  goZ = 0;
  readonly feet: Two<Foot> = pair(() => new Foot());
  /** which of them have just come down */
  readonly trod: Two<boolean> = [false, false];
  /** down this much further, for the legs to reach */
  private sink = 0;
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
    Object.assign(this, { x, z, yaw, lead, vx: 0, vz: 0, carryX: 0, carryZ: 0, goX: 0, goZ: 0, sink: 0 });
    this.told.set(p);
    this.at.set(p);
    this.going.fill(0);
    this.off.fill(0);
    this.offV.fill(0);
    this.jolt.fill(0);
    this.joltV.fill(0);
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
    const { told, going, off, offV, at, quick } = this;
    const e = Math.exp(-quick * dt);
    for (let c = 0; c < CHANNELS; c++) {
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
    const much = front ? 1 : 0.7;
    return [
      this.x + this.goX * much + c * sx + s * sz + Math.sin(yaw) * BALL * leg + this.vx * ahead,
      this.z + this.goZ * much - s * sx + c * sz + Math.cos(yaw) * BALL * leg + this.vz * ahead,
      yaw,
    ];
  }

  /** Off it goes, over to where it's wanted */
  stepNow(i: 0 | 1, T = STEP) {
    const f = this.feet[i];
    Object.assign(f, { fx: f.x, fz: f.z, fyaw: this.footYaw(i), k: 0, T });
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
        f.x = f.fx + (w[0] - f.fx) * k;
        f.z = f.fz + (w[1] - f.fz) * k;
        const turn = Math.atan2(Math.sin(w[2] - f.fyaw), Math.cos(w[2] - f.fyaw));
        f.yaw = f.fyaw + turn * k;
        f.drawn = at[c];
        f.up = Math.sin(Math.PI * f.k) ** 2 * LIFT * leg * Math.min(1, 0.35 + Math.hypot(w[0] - f.fx, w[1] - f.fz) / 0.25);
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
    if (most < least || otherAir > 0.4) return;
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
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const [px, pz] = [at[C.PX] * leg * lead, at[C.PZ] * leg];
    this.hips.set(this.x + this.carryX + c * px + s * pz, this.stood - at[C.PD] * leg - this.sink, this.z + this.carryZ - s * px + c * pz);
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
  armTo(i: 0 | 1) {
    this.handAt(i, a1, a2);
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
    this.bend.elbow[i] = twoBones(S, to, out, this.upper, this.fore, this.elbow[i], this.fist[i], this.qUpper[i], -1);
    this.bend.roll[i] = this.at[this.isLead(i) ? C.LRoll : C.RRoll] * (i === 0 ? 1 : -1);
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
    out.set(Math.sin(knee), 0, Math.cos(knee));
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
    this.bend.knee[i] = twoBones(this.hip[i], to, out, this.thigh, this.shin, this.knee[i], this.ankle[i], this.qThigh[i], 1);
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

  /** Onto the rig, in the cage it's hung in */
  write() {
    const { rig, stood } = this;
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
  /** Nothing of them through the canvas: up by as much as the worst of it would be */
  clear() {
    let deep = 0;
    for (const i of [0, 1] as const) deep = Math.max(deep, 0.035 - this.fist[i].y, 0.04 - this.elbow[i].y, 0.05 - this.knee[i].y, 0.05 - this.ankle[i].y);
    if (deep <= 0) return;
    this.rig.root.position.y += deep;
    for (const p of [this.hips, this.waist, this.neck, ...this.fist, ...this.elbow, ...this.knee, ...this.ankle, ...this.ball, ...this.shoulder, ...this.hip]) p.y += deep;
  }
  /** Where everything is, from the rig (somebody else has had it) */
  readBack() {
    const { rig } = this;
    rig.root.updateWorldMatrix(false, true);
    qi.identity();
    const at = (o: THREE.Object3D, to: THREE.Vector3) => {
      // (in the cage: the rig's hung in a group that's put there)
      to.set(0, 0, 0);
      for (let p: THREE.Object3D | null = o; p && p !== rig.root.parent; p = p.parent) to.applyQuaternion(p.quaternion).add(p.position);
      return to;
    };
    at(rig.root, this.hips);
    at(rig.neck, this.neck);
    for (const i of [0, 1] as const) {
      at(rig.shoulder[i], this.shoulder[i]);
      at(rig.elbow[i], this.elbow[i]);
      at(rig.hip[i], this.hip[i]);
      at(rig.knee[i], this.knee[i]);
      at(rig.ankle[i], this.ankle[i]);
      this.ball[i].copy(this.ankle[i]);
      this.fist[i].copy(this.elbow[i]).sub(this.shoulder[i]).setLength(this.fore * 0.5).add(this.elbow[i]);
    }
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
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const qi = new THREE.Quaternion();
const b1 = v3();
const b2 = v3();
const b3 = v3();
const m4 = new THREE.Matrix4();

/** Turned to face `round`, tipped ahead and over from there, and only then turned about their own length */
function tipped(q: THREE.Quaternion, round: number, pitch: number, over: number, yaw: number) {
  q.setFromAxisAngle(Y, round).multiply(qb.setFromAxisAngle(X, pitch)).multiply(qb.setFromAxisAngle(Z, -over)).multiply(qb.setFromAxisAngle(Y, yaw));
}

/**
 * Two bones and a hinge, from `from` to as near `to` as they reach: the joint in the middle's put to the `out` side. Where it is goes into
 * `mid`, where the end's got to into `end`, how the first bone's turned into `q` (down its own −y, folding `way` about its x: 1 a knee, the
 * shin going back, or −1 an elbow), and how far it's folded comes back.
 */
export function twoBones(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3, U: number, F: number, mid: THREE.Vector3, end: THREE.Vector3, q: THREE.Quaternion, way: 1 | -1): number {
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
  const cos = clamp((U * U + d * d - F * F) / (2 * U * d), -1, 1);
  const sin = Math.sqrt(1 - cos * cos);
  mid.copy(from).addScaledVector(b1, U * cos).addScaledVector(b2, U * sin);
  end.copy(from).addScaledVector(b1, d);
  // the first bone's own frame: y back up it, z to the side the joint's out (a knee) or away from it (an elbow)
  b3.subVectors(from, mid).divideScalar(U);
  b2.addScaledVector(b3, -b2.dot(b3)).normalize().multiplyScalar(way);
  b1.crossVectors(b3, b2);
  q.setFromRotationMatrix(m4.makeBasis(b1, b3, b2));
  return Math.PI - Math.acos(clamp((U * U + F * F - d * d) / (2 * U * F), -1, 1));
}
