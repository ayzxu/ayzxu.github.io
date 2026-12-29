/* octagonActor — a fighter as they're drawn: what the fight says they're doing (octagonState.ts) made into what their body's told to look like
   (octagonPose.ts), and done (octagonBody.ts).

   Where a blow lands is worked out here. It's drawn as thrown at somebody stood in front of them; and on the way it's bent, a little more the
   nearer it is, to end on whoever it's really at: their jaw, their ribs, the outside of their thigh, wherever those are that very frame. If
   they've got their hands up in the way it's a glove it ends on, or a forearm; if they've slipped it, it goes through where their head
   was. */

import * as THREE from 'three';
import { lieRig, stanceOfRig } from './fallRig';
import { CAGE, keepIn, outside } from './octagon';
import { Body } from './octagonBody';
import { HOLDS, ON_ALL_FOURS, SITTING, toward, turnsOf } from './octagonFloor';
import { BREAK, RISE } from './octagonGame';
import { STRIKES, type Strike, type StrikeId, type Zone } from './octagonMoves';
import { ARMS_UP, BEATEN, C, CHANNELS, CHECK, CROUCHED, DUCK, EASY, FOLDED_OVER, GUARD, KNEELING, LOW, mix, ONE_KNEE, PULL, ROCKED, SAT, SHELL, SLIP_BACK, SLIP_FRONT, smooth, SPENT, strikeAt, type Pose } from './octagonPose';
import { meet } from './octagonRules';
import { fight, type Fighter, type FightEvent, type Landed } from './octagonState';
import { drive, letGo, lyingOf, Part, PARTS, push, spotAt, stance, stanceOf, stepRagdoll, tumble, type Around, type Pole, type Ragdoll } from './ragdoll';
import type { FigureRest, Rig } from './runner';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const v3 = () => new THREE.Vector3();

/** How long a blow that's landed stays there: a fist, a shin, and one that only got as far as their arms (s) */
const STAYS = { hand: 0.045, leg: 0.065, blocked: 0.035 };
/** The furthest anybody goes to reach with a hand, and with a foot, over where the fight has them (m) */
const FURTHEST = { hand: 0.68, leg: 0.74 };
/** How quickly a limb goes back to how it's drawn, once it's done with what it was landing on (a second) */
const LETS_GO = 16;
/** How far they sit back from somebody who's too near to throw it at (m) */
const ROOM = -0.22;
/** Hips to hips, the nearest anybody goes (m) */
const CLOSEST = 0.5;
/** How thick a glove is over the knuckles; a shin, to the front of it; and how far down it they kick with (m, and a part of it): from there to the
    instep, the further off they are */
const GLOVE = 0.012;
const SHIN = 0.042;
const DOWN_SHIN = { leg: 0.62, body: 0.68, head: 0.9 };
const INSTEP = 1.13;

/** What there is to fall on, and into */
const others: Pole[] = [];
const ring: Around = { floor: () => 0, wall: (x, y, z) => y < CAGE.fence && outside(x, z).by > -0.02, hulls: [], poles: others };
/** How big somebody stood there is, to somebody falling past them (m) */
const STOOD = { r: 0.17, top: 1.5, soft: 0.06 };
/** Their ankles, as the ragdoll has them (ragdoll.ts's spots) */
const [ANKLE_L, ANKLE_R] = [11, 13];
/** The furthest anybody's knocked off where the fight has them stood (m) */
const REELS = 0.3;
/** Getting up: on the canvas till here; over their feet by here; and from here it's their own body again (parts of the whole of it) */
const GETS = { floor: 0.2, feet: 0.62, stood: 0.8 };

/** Which part of whom a blow's to end on, and which way's out from there */
const t1 = v3();
const t2 = v3();
const t3 = v3();
const t4 = v3();
const side = v3();

export class Actor {
  readonly body: Body;
  private readonly want: Pose = Float64Array.from(GUARD);
  private readonly then: Pose = new Float64Array(CHANNELS);
  private readonly now: Pose = new Float64Array(CHANNELS);
  private key = '';
  private clock: number;
  /** each eased, 0 … 1 */
  private rocked = 0;
  private bodied = 0;
  private buckled = 0;
  private spent = 0;
  private low = 0;
  private check = 0;
  private moving = 0;
  /** what's being thrown: at where, and how that was off from how it's drawn when it got there */
  private readonly aim = { n: -1, id: 'jab' as StrikeId, limb: 0 as 0 | 1, at: v3(), off: v3(), far: 0, down: 0.7, ux: 0, uz: 1, landed: null as Landed | null, block: 0, stepped: false, dragged: false, fromX: 0, fromZ: 0 };
  private readonly frame = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0 };
  /** the last thing they were caught with: where, how much of one it was (0 … 1), and which way it was going (as they see it) */
  private readonly caught = { zone: 'head' as Zone, much: 0, x: 0, z: 0, up: 0 };
  /** down: a ragdoll, and how it's lying */
  doll: Ragdoll | null = null;
  private readonly lying = stance();
  private layYaw = 0;
  /** on their back: they'll sit up, and facing the way their feet are; or on their front, and it's onto their hands and knees */
  private onBack = false;
  /** how much of how they are's the ragdoll's (1: all of it) */
  private limp = 1;
  /** what they're making of it, down there: what their muscles are pulling toward; how they'd be stood, as the drawings have it (where their
      hips and their ankles would be, and every joint); and which hand's the one they push up off */
  private readonly drv = drive();
  private readonly floor = new Float64Array(PARTS * 4);
  private readonly kin = stance();
  private readonly kinAnkle = [v3(), v3()];
  private kinned = false;
  private together = 0;
  private readonly was = [v3(), v3(), v3()];
  /** on their feet and not all there: a ragdoll of them from the waist up, hung on their hips, with only so much holding it to how they're
      meant to be; what's hit it since it was last moved on; how loose they are (0 … 1), and how much of that's from the last thing
      that caught them */
  private soft: Ragdoll | null = null;
  private readonly held = drive();
  private readonly blows: [part: number, x: number, y: number, z: number][] = [];
  private slack = 0;
  private readonly limpArm = [0, 0];
  private jarred = 0;
  /** knocked off where they stand: how fast */
  private readonly reel = { vx: 0, vz: 0 };
  private started = false;
  sat = false;

  constructor(
    rig: Rig,
    rest: FigureRest,
    private readonly seed: number,
  ) {
    this.body = new Body(rig, rest);
    this.clock = seed * 7;
  }

  /** What's happened to them */
  feel(e: FightEvent, foe: Actor) {
    if (e.kind === 'guardBreak') {
      // (both hands gone, and nothing in front of them)
      const { body } = this;
      body.push(C.LX, 3.4);
      body.push(C.RX, -3.4);
      for (const h of [C.LY, C.RY]) body.push(h, -3);
      body.push(C.CPitch, -3.2);
      body.push(C.PZ, -0.9);
      return;
    }
    if (e.kind !== 'land' || !e.landed) return;
    const p = clamp(e.power ?? 0.4, 0.05, 1);
    const { body } = this;
    // which way it was going: as it's said, or else as it's thrown
    let [dx, dy, dz] = [e.dx ?? 0, e.dy ?? 0, e.dz ?? 0];
    const path = e.strike ? STRIKES[e.strike].path : 'straight';
    if (!dx && !dy && !dz) {
      const f = foe.body;
      const left = foe.aim.limb === 0 ? 1 : -1;
      const [ax, az] = [Math.sin(f.yaw), Math.cos(f.yaw)];
      const across = path === 'round' ? 0.85 : path === 'over' ? 0.5 : path === 'spin' ? -0.85 : 0;
      dx = ax * (1 - Math.abs(across) * 0.6) - Math.cos(f.yaw) * left * across;
      dz = az * (1 - Math.abs(across) * 0.6) + Math.sin(f.yaw) * left * across;
      dy = path === 'up' ? 1.1 : path === 'over' ? -0.4 : 0;
    }
    const [s, c] = [Math.sin(body.yaw), Math.cos(body.yaw)];
    const lx = (dx * c - dz * s) * body.lead;
    const lz = dx * s + dz * c;
    if (e.landed === 'blocked') {
      const k = 0.5 + p;
      body.push(C.CPitch, 1.3 * k * lz);
      body.push(C.CRoll, 1.6 * k * lx);
      body.push(C.PZ, 0.5 * k * lz);
      body.push(C.PX, 0.4 * k * lx);
      body.push(C.HRoll, 1.4 * k * lx);
      for (const h of [C.LX, C.RX]) body.push(h, 0.8 * k * lx);
      for (const h of [C.LZ, C.RZ]) body.push(h, 0.9 * k * lz);
      return;
    }
    if (e.landed === 'checked') {
      body.push(C.PX, 0.5 * lx);
      body.push(C.PRoll, 1.2 * lx);
      body.push(C.CRoll, 1.2 * lx);
      return;
    }
    if (e.landed !== 'clean') return;
    // (a jab's a nuisance; one with everything behind it takes the head round, and the shoulders after it. There's no mistaking the one for
    // the other: six times as much of it, from the least to the most)
    const k = 0.16 + 2.55 * p;
    Object.assign(this.caught, { zone: e.zone ?? 'head', much: smooth(0.12, 0.72, p), x: lx, z: lz, up: Math.max(0, dy) });
    // (and what's left of them goes with it: the head first, the arms after, and their feet after all of that)
    const hard = smooth(0.25, 0.9, p);
    this.jarred = Math.max(this.jarred, 0.25 + 0.75 * hard);
    const [fx, fz] = [Math.hypot(dx, dz) > 0.05 ? dx / Math.hypot(dx, dz) : 0, Math.hypot(dx, dz) > 0.05 ? dz / Math.hypot(dx, dz) : 0];
    if (e.zone === 'head') {
      this.blows.push([Part.Head, dx * 5.5 * p, dy * 3 * p, dz * 5.5 * p], [Part.Chest, dx * 1.3 * p, 0, dz * 1.3 * p]);
      this.reel.vx += fx * 1.5 * hard;
      this.reel.vz += fz * 1.5 * hard;
    } else if (e.zone === 'body') {
      this.blows.push([Part.Chest, dx * 2.2 * p, -0.6 * p, dz * 2.2 * p], [Part.Head, -dx * 1.5 * p, -1 * p, -dz * 1.5 * p]);
      this.reel.vx += fx * 0.9 * hard;
      this.reel.vz += fz * 0.9 * hard;
    } else {
      this.reel.vx += fx * 0.5 * hard;
      this.reel.vz += fz * 0.5 * hard;
    }
    if (e.zone === 'head') {
      body.push(C.HYaw, 13 * k * lx);
      body.push(C.HPitch, (10 * lz - 12 * dy) * k);
      body.push(C.HRoll, 10 * k * lx);
      body.push(C.CPitch, (4.4 * lz - 3.4 * dy) * k);
      body.push(C.CYaw, 5.4 * k * lx);
      body.push(C.CRoll, 4.6 * k * lx);
      body.push(C.PRoll, 1.4 * k * lx);
      body.push(C.PPitch, (1.4 * lz - 1.2 * dy) * k);
      body.push(C.PZ, 0.8 * k * lz);
      body.push(C.PX, 0.75 * k * lx);
      body.push(C.PD, 0.75 * k * p);
      for (const h of [C.LY, C.RY]) body.push(h, -1.7 * k * p);
      for (const h of [C.LX, C.RX]) body.push(h, 1 * k * lx);
      for (const h of [C.LZ, C.RZ]) body.push(h, 0.8 * k * lz);
    } else if (e.zone === 'body') {
      // (folded round it)
      body.push(C.CPitch, 6.6 * k);
      body.push(C.PPitch, 1.8 * k);
      body.push(C.HPitch, 6.5 * k);
      body.push(C.CRoll, -4.2 * k * lx);
      body.push(C.CYaw, 2.6 * k * lx);
      body.push(C.PZ, 1.15 * k * lz);
      body.push(C.PX, 1 * k * lx);
      body.push(C.PRoll, 1.6 * k * lx);
      body.push(C.PD, 1 * k);
      for (const h of [C.LY, C.RY]) body.push(h, -1.8 * k);
    } else {
      // (the leg's kicked in under them)
      body.push(C.FKnee, -9 * k);
      body.push(C.PD, 1.6 * k);
      body.push(C.PX, 1.1 * k * lx);
      body.push(C.PRoll, -3 * k * lx);
      body.push(C.CRoll, -4.6 * k * lx);
      body.push(C.CPitch, 3 * k);
      body.push(C.HRoll, -2.4 * k * lx);
    }
  }

  /** On by dt: what they're told to look like, where their feet are, and everything above them. The arms and the legs come after
      (`land`), once it's known where the other one's got to */
  think(f: Fighter, dt: number, foe: Actor | null) {
    const { body } = this;
    this.clock += dt;
    this.settleFrame(f, dt);
    if (this.started && f.lead !== body.lead) body.swap(f.lead);
    this.statuses(f, dt, foe);
    this.tell(f);
    if (!this.started) {
      this.started = true;
      body.place(this.frame.x, this.frame.z, this.frame.yaw, f.lead, this.want);
    }
    Object.assign(body, { x: this.frame.x, z: this.frame.z, yaw: this.frame.yaw, vx: this.frame.vx, vz: this.frame.vz });
    this.reachFor(f, dt, foe);
    body.pose(this.want, dt);
    body.trunk();
    if (dt > 0) body.walk(dt);
    body.trunk();
    body.settle(dt);
    this.fall(f, dt, foe);
  }

  /** Put somewhere else altogether: nothing to come from */
  reset() {
    this.started = false;
    this.doll = null;
    this.key = '';
    this.aim.n = -1;
    this.rocked = this.bodied = this.buckled = 0;
    this.soft = null;
    this.blows.length = 0;
    this.slack = this.jarred = this.reel.vx = this.reel.vz = 0;
  }

  /** Where they stand, without the corners the fight's own sums have */
  private settleFrame(f: Fighter, dt: number) {
    const { frame } = this;
    let [gx, gz, gyaw] = [f.x, f.z, f.yaw];
    if (f.act === 'rise' && this.started) {
      // (from the way they lay, round to the way they're to face)
      const k = smooth(RISE * 0.3, RISE * 0.92, f.t);
      gyaw = this.layYaw + wrap(f.yaw - this.layYaw) * k;
      if (f.lay) [gx, gz] = [f.lay.x + (f.x - f.lay.x) * k, f.lay.z + (f.z - f.lay.z) * k];
    } else if ((f.act === 'down' || f.act === 'out') && this.doll) {
      const h = f.lay ?? this.lying;
      [gx, gz, gyaw] = [h.x, h.z, this.layYaw];
    }
    // (put somewhere else, or stood up out of a heap with nothing in between: nobody's meant to have seen it)
    const heaped = !!this.doll && f.act !== 'rise' && f.act !== 'down' && f.act !== 'out' && f.act !== 'folded';
    const jump = heaped || (Math.hypot(gx - frame.x, gz - frame.z) > 1.2 && !this.doll);
    if (!this.started || jump) {
      Object.assign(frame, { x: gx, z: gz, yaw: gyaw, vx: 0, vz: 0, w: 0 });
      if (jump) this.started = false;
      return;
    }
    if (dt <= 0) return;
    // (on a stiff spring: a hand's breadth behind at a run, and never a jolt)
    const w = 30;
    const e = Math.exp(-w * dt);
    for (const [k, v, to] of [['x', 'vx', gx], ['z', 'vz', gz]] as const) {
      const off = frame[k] - to;
      const j = frame[v] + w * off;
      frame[k] = to + (off + j * dt) * e;
      frame[v] = (frame[v] - w * j * dt) * e;
    }
    const wy = 17;
    const ey = Math.exp(-wy * dt);
    const off = wrap(frame.yaw - gyaw);
    const j = frame.w + wy * off;
    frame.yaw = gyaw + (off + j * dt) * ey;
    frame.w = (frame.w - wy * j * dt) * ey;
  }

  private statuses(f: Fighter, dt: number, foe: Actor | null) {
    const to = (now: number, goal: number, up: number, down: number) => now + (goal - now) * (1 - Math.exp(-dt * (goal > now ? up : down)));
    const standing = f.act !== 'down' && f.act !== 'out' && f.act !== 'rise' && f.act !== 'folded';
    this.rocked = to(this.rocked, standing ? clamp(f.rocked / 1.3, 0, 1) : 0, 9, 3);
    this.bodied = to(this.bodied, standing ? clamp(f.bodied / 1.1, 0, 1) : 0, 10, 3);
    this.buckled = to(this.buckled, standing ? clamp(f.buckled / 1.1, 0, 1) : 0, 12, 2.5);
    this.spent = to(this.spent, standing ? smooth(45, 12, f.wind) : 0, 1.5, 0.8);
    this.low = to(this.low, f.low ? 1 : 0, 16, 16);
    this.moving = to(this.moving, clamp(Math.hypot(f.vx, f.vz) / 1.6, 0, 1), 8, 5);
    // (a kick at their legs on its way, and the guard low: the leg comes up to meet it)
    const st = foe ? fight.fighters[f.who ? 0 : 1].strike : null;
    const m = st ? STRIKES[st.id] : null;
    const coming = !!st && !!m && m.zone === 'leg' && !st.feint && st.landed !== 'missed' && f.block > 0.4 && f.low && st.t > m.hit * 0.25 && st.t < m.hit + 0.14;
    this.check = to(this.check, coming ? 1 : 0, 24, 9);
    // how loose they are: rocked, or just caught with something, or with nothing left
    this.jarred *= Math.exp(-dt * 2.6);
    const striking = f.act === 'strike' && !f.strike?.feint;
    const slack = !standing || f.act === 'wait' || f.act === 'won' || f.act === 'lost' ? 0 : clamp(Math.max(0.92 * this.rocked, 0.8 * this.jarred, 0.35 * this.bodied, 0.2 * this.spent) * (striking ? 0.45 : 1), 0, 1);
    this.slack = standing ? to(this.slack, slack, 30, 7) : 0;
    // (an arm with something to do's their own again, and quickly; and one that's up in the way of something is mostly)
    const mine = striking ? STRIKES[f.strike!.id] : null;
    for (const i of [0, 1] as const) {
      const busy = mine && mine.limb === 'hand' && (mine.side === 'lead') === this.body.isLead(i);
      this.limpArm[i] = standing ? to(this.limpArm[i], busy ? 0 : 1 - 0.75 * f.block, 12, 26) : 0;
    }
    this.stagger(f, dt, standing);
  }

  /** Knocked off where they stand, and coming back to it: slowly, with their legs gone, and never quite getting there */
  private stagger(f: Fighter, dt: number, standing: boolean) {
    const { body, reel } = this;
    if (dt <= 0) return;
    if (!standing) {
      body.reelX = body.reelZ = reel.vx = reel.vz = 0;
      return;
    }
    const r = this.rocked;
    const s = (hz: number, at = 0) => Math.sin(TAU * hz * this.clock + at + this.seed * 3);
    const w = 7.5 - 4.6 * r;
    const z = 0.85 - 0.45 * r;
    // (the canvas tilting under them)
    const [ax, az] = [r * (1.5 * s(0.47) + 0.9 * s(1.13, 2)), r * (1.5 * s(0.39, 1.3) + 0.9 * s(0.97, 4))];
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      reel.vx += (ax - w * w * body.reelX - 2 * z * w * reel.vx) * h;
      reel.vz += (az - w * w * body.reelZ - 2 * z * w * reel.vz) * h;
      body.reelX += reel.vx * h;
      body.reelZ += reel.vz * h;
    }
    const far = Math.hypot(body.reelX, body.reelZ);
    if (far > REELS) {
      body.reelX *= REELS / far;
      body.reelZ *= REELS / far;
      const out = (reel.vx * body.reelX + reel.vz * body.reelZ) / (REELS * REELS);
      if (out > 0) {
        reel.vx -= body.reelX * out;
        reel.vz -= body.reelZ * out;
      }
    }
    void f;
  }

  /** From the waist up, as loose as they are: what's become of their chest, their head and their arms, with only so much holding them to
      how they were told to be. Their hips are where their legs have them */
  /** How much of a loose arm's let be loose: less, while that'd have it through them */
  private free = [1, 1];
  private sway(f: Fighter, dt: number) {
    const { body, held, kin } = this;
    const { rig } = body;
    const much = this.slack;
    if (much < 0.004) {
      this.soft = null;
      this.blows.length = 0;
      body.loose.much = 0;
      return;
    }
    stanceOfRig(rig, kin);
    q1.copy(body.qHips).invert().multiply(body.qChestTold).toArray(kin.turns, Part.Chest * 4);
    q1.copy(body.qChestTold).invert().multiply(body.qHeadTold).toArray(kin.turns, Part.Head * 4);
    if (!this.soft) {
      this.soft = letGo(body.build(), 1, kin, body.vx, 0, body.vz, this.seed % 1);
      this.soft.drive = held;
      held.upper = true;
    }
    const d = this.soft;
    held.held = { x: kin.x, y: kin.y, z: kin.z, q: [kin.turns[0], kin.turns[1], kin.turns[2], kin.turns[3]] };
    held.turns.set(kin.turns);
    // (how hard they're held to it: hardly at all, with their legs gone, and the arms least of all)
    const firm = (1 - much) ** 2;
    held.pull[Part.Chest] = 420 + 1400 * firm;
    held.pull[Part.Head] = 30 + 160 * firm;
    held.pull[Part.ArmL] = held.pull[Part.ArmR] = 9 + 260 * firm;
    held.pull[Part.ForeL] = held.pull[Part.ForeR] = 5 + 120 * firm;
    held.drag = 5 + 10 * firm;
    for (const [part, x, y, z] of this.blows) push(d, part, x, y, z);
    this.blows.length = 0;
    if (dt > 0) stepRagdoll(d, Math.min(dt, 0.05), ring);
    stanceOf(d, this.lying);
    const t = this.lying.turns;
    body.loose.much = much;
    body.loose.chest.fromArray(t, Part.Chest * 4);
    body.loose.head.fromArray(t, Part.Head * 4);
    // the chest and the head, as much theirs as they are; and the arms, but for one that's got something to do
    q1.fromArray(kin.turns, Part.Chest * 4).slerp(body.loose.chest, much);
    rig.spine.quaternion.copy(q1);
    body.seatSpine();
    q2.copy(body.qHips).multiply(q1);
    q3.copy(body.qHeadTold).slerp(q4.copy(q2).multiply(body.loose.head), much);
    rig.neck.quaternion.copy(q2.invert()).multiply(q3);
    void f;
    body.readBack();
    for (const i of [0, 1] as const) {
      // (somewhere between where it's hanging and where it's held can be through their own ribs, though neither is: it's let go of less,
      // for as long as it would be, and eased back to it after)
      const [sh, el] = [q3.copy(rig.shoulder[i].quaternion), q4.copy(rig.elbow[i].quaternion)];
      for (const again of [false, true]) {
        const k = much * this.limpArm[i] * this.free[i];
        rig.shoulder[i].quaternion.copy(sh).slerp(q1.fromArray(t, (Part.ArmL + i) * 4), k);
        rig.elbow[i].quaternion.copy(el).slerp(q1.fromArray(t, (Part.ForeL + i) * 4), k);
        if (again) break;
        body.readBack();
        const deep = body.inChest(i);
        if (deep > 0.02) this.free[i] *= Math.exp(-dt * 18 * smooth(0.02, 0.3, deep));
        else this.free[i] += (1 - this.free[i]) * (1 - Math.exp(-dt * 3));
      }
    }
    body.readBack();
  }


  /** Into `want`: how they should look */
  private tell(f: Fighter) {
    const { want, body, clock } = this;
    const { act, t } = f;
    const st = act === 'strike' && f.strike && !f.strike.feint ? f.strike : null;
    const [r, b, l] = [this.rocked, this.bodied, this.buckled];
    const s = (hz: number, at = 0) => Math.sin(TAU * hz * clock + at + this.seed);
    let key: string = act;
    let over = 0.24;
    this.sat = false;
    want.set(GUARD);
    const alert = act === 'guard' || act === 'strike' || act === 'slip' || act === 'duck' || act === 'pull' || act === 'hit';
    if (alert) {
      mix(want, SPENT, this.spent);
      const calm = 1 - Math.max(r, b);
      // never still: up and down on the balls of the feet, the head off the line a little, the hands feeling about
      const live = calm * (1 - 0.55 * this.spent) * (st ? 0.25 : 1);
      const beat = 1.75 + 0.35 * this.moving;
      want[C.PD] += live * 0.013 * (1 + s(beat)) + this.moving * 0.018;
      want[C.PZ] += live * (0.022 * s(0.43) + 0.008 * s(beat, 1));
      want[C.PX] += live * 0.018 * s(0.31, 2);
      want[C.CRoll] += live * (0.045 * s(0.37, 1) + 0.02 * s(0.83));
      want[C.CYaw] += live * (0.05 * s(0.29, 4) + 0.02 * s(0.71));
      want[C.HRoll] += live * 0.045 * s(0.41, 3);
      want[C.HYaw] += live * 0.03 * s(0.23, 1);
      want[C.LX] += live * 0.014 * s(0.53, 1);
      want[C.LY] += live * (0.016 * s(0.67) + 0.007 * s(beat, 0.6));
      want[C.LZ] += live * 0.03 * s(0.49, 2);
      want[C.RX] += live * 0.008 * s(0.59, 5);
      want[C.RY] += live * (0.01 * s(0.61, 1) + 0.006 * s(beat, 0.9));
      want[C.RZ] += live * 0.012 * s(0.47, 3);
      want[C.FHeel] += live * 0.05 * (1 + s(beat, 0.4));
      want[C.BHeel] += live * 0.05 * (1 + s(beat));
      // breathing: hard, when there's not much left
      const breath = s(0.32 + 0.45 * this.spent);
      want[C.CPitch] += (0.012 + 0.045 * this.spent) * breath;
      want[C.LUp] += (0.004 + 0.022 * this.spent) * (1 + breath);
      want[C.RUp] += (0.004 + 0.022 * this.spent) * (1 + breath);
      // hands up
      const guard = f.block * (1 - 0.35 * r) * (1 - 0.4 * b);
      mix(want, SHELL, guard * (1 - this.low));
      mix(want, LOW, guard * this.low);
      mix(want, CHECK, this.check * (1 - l));
    }
    if (act === 'slip') {
      const front = f.slipTo === f.lead;
      mix(want, front ? SLIP_FRONT : SLIP_BACK, 1);
      key += front ? 'f' : 'b';
      over = 0.13;
    } else if (act === 'duck') {
      mix(want, DUCK, 1);
      // (under it and up the other side)
      want[C.PX] += 0.1 * Math.sin(clamp(t / 0.45, 0, 1) * Math.PI * 2 - Math.PI / 2) * f.lead;
      want[C.CRoll] += 0.16 * Math.sin(clamp(t / 0.45, 0, 1) * Math.PI * 2 - Math.PI / 2) * f.lead;
      over = 0.15;
    } else if (act === 'pull') {
      mix(want, PULL, 1);
      over = 0.15;
    } else if (act === 'hit') {
      // thrown off it, for as long as that is: back on their heels and the hands gone, or doubled up, or down over the leg
      over = 0.16;
      const { zone, much, x, z, up } = this.caught;
      if (zone === 'head') {
        want[C.CPitch] += 0.34 * much * z - 0.26 * much * up;
        want[C.CRoll] += 0.3 * much * x;
        want[C.CYaw] += 0.34 * much * x;
        want[C.HYaw] += 0.42 * much * x;
        want[C.HPitch] += 0.3 * much * z - 0.4 * much * up;
        want[C.HRoll] += 0.24 * much * x;
        want[C.PZ] += 0.1 * much * z;
        want[C.PX] += 0.06 * much * x;
        want[C.PD] += 0.05 * much;
        want[C.LY] -= 0.05 + 0.2 * much;
        want[C.LX] += 0.09 * much;
        want[C.RY] -= 0.03 + 0.18 * much;
        want[C.RX] -= 0.08 * much;
        want[C.RZ] += 0.06 * much;
        want[C.FHeel] += 0.14 * much;
      } else if (zone === 'body') {
        mix(want, FOLDED_OVER, 0.2 + 0.6 * much);
      } else {
        want[C.PD] += 0.05 + 0.09 * much;
        want[C.CPitch] += 0.16 * much;
        want[C.CRoll] -= 0.16 * much * x;
        want[C.FKnee] -= 0.7 * much;
        want[C.FHeel] += 0.4 * much;
        want[C.LY] -= 0.12 * much;
      }
    } else if (act === 'folded') {
      mix(want, KNEELING, 1);
      want[C.CPitch] += 0.03 * s(0.4);
      over = 0.55;
    } else if (act === 'down' || act === 'out') {
      // (getting it together: up as far as they can, as much as they've got)
      // (what they'll be, once they're over their feet: octagonFloor.ts has what they are till then)
      mix(want, this.onBack ? CROUCHED : ONE_KNEE, 1);
      over = 0.3;
    } else if (act === 'rise') {
      mix(want, this.onBack ? CROUCHED : ONE_KNEE, 1 - smooth(RISE * (GETS.feet - 0.1), RISE * 0.97, t));
      over = 0.2;
    } else if (act === 'taunt') {
      this.taunt(t, s);
      over = 0.22;
    } else if (act === 'won') {
      mix(want, EASY, 1);
      mix(want, ARMS_UP, smooth(0.1, 0.6, t));
      const hop = Math.max(0, 1 - t / 5);
      want[C.PD] += 0.05 * hop * (1 + s(1.6));
      want[C.LY] += 0.05 * s(1.6) * (0.3 + hop);
      want[C.RY] += 0.05 * s(1.6, 0.5) * (0.3 + hop);
      want[C.CYaw] += 0.12 * s(0.35);
      want[C.HYaw] += 0.3 * s(0.22);
      over = 0.45;
    } else if (act === 'lost') {
      mix(want, EASY, 1);
      mix(want, BEATEN, 1);
      want[C.HYaw] += 0.12 * s(0.3);
      want[C.CPitch] += 0.02 * s(0.36);
      over = 0.6;
    } else if (act === 'wait') {
      key += this.waiting(f, s);
      over = 0.45;
    }
    if (st) {
      const m = STRIKES[st.id];
      key = `strike ${st.n}`;
      over = clamp(m.hit * 0.85, 0.12, 0.26);
      this.wentTo = this.heldBack(f);
      // (one that's landed on something stops there: it's not swung on through them the way one that's missed is. It's still where it
      // landed, mostly, till what's drawn of it's on its way home)
      const solid = st.landed === 'clean' || st.landed === 'blocked' || st.landed === 'checked';
      // (taken up over a few frames, as what it's hit gives: nothing stops dead)
      const stuck = solid ? smooth(0, 0.07, st.t - m.hit) * (1 - smooth(0.16, 0.52, (st.t - m.hit) / (m.end - m.hit))) : 0;
      strikeAt(st.id, this.wentTo, want, 1 - stuck);
      if (stuck > 0) strikeAt(st.id, m.hit, want, stuck);
      if (st.load > 0) this.windUp(st, m, s);
    }
    // legs that aren't theirs any more: the knees knocking, the hips going one way and the head another
    if (r > 0.004) {
      const w = st ? 0.45 * r : r;
      mix(want, ROCKED, w * 0.9);
      // (where they're knocked to, and their feet after them, is `stagger`'s; and from the waist up they're as loose as `sway` has them)
      want[C.PX] += w * 0.03 * s(2.1, 1);
      want[C.PZ] -= w * 0.03;
      // (and every so often they very nearly go)
      want[C.PD] += w * (0.036 * (1 + s(1.7, 1)) + 0.13 * Math.max(0, s(0.85, 1.9)) ** 3);
      want[C.PRoll] += w * 0.12 * s(0.85, 1.4);
      want[C.CRoll] += w * 0.3 * s(0.85, -0.9);
      want[C.CPitch] += w * (0.2 * s(0.62, 1.1) + 0.12 * Math.max(0, s(0.85, 1.9)) ** 3);
      want[C.CYaw] += w * 0.2 * s(0.5, 2);
      want[C.HRoll] += w * 0.4 * s(0.85, -1.8);
      want[C.HPitch] += w * 0.16 * s(1.2, 1);
      want[C.HYaw] += w * 0.24 * s(0.66, 2.2);
      want[C.LX] += w * 0.07 * s(0.7, -1);
      want[C.LY] += w * 0.09 * s(0.9, 2);
      want[C.RY] += w * 0.09 * s(0.8, 4);
      want[C.RX] += w * 0.06 * s(0.75, 0.6);
      want[C.FKnee] += w * 0.6 * s(1.7);
      want[C.BKnee] += w * 0.55 * s(1.7, 2.5);
    }
    if (b > 0.004) {
      mix(want, FOLDED_OVER, b * (st ? 0.35 : 0.85));
      want[C.CPitch] += b * 0.05 * s(1.1);
      want[C.PZ] -= b * 0.03;
    }
    // the leg that's been kicked: it goes, under them; and after that they're careful with it
    const front = f.lame === f.lead;
    const sore = Math.max(l, 0.4 * smooth(45, 12, f.lame === 1 ? f.health.left : f.health.right)) * (alert ? 1 : 0);
    if (sore > 0.004) {
      const give = l * (0.75 + 0.25 * s(1.5));
      const limp = sore * this.moving * Math.max(0, s(1.45));
      want[C.PD] += 0.15 * give + 0.05 * limp;
      want[C.PX] += (front ? 1 : -1) * (0.05 * give - 0.05 * sore);
      want[C.PZ] += (front ? -1 : 1) * 0.06 * sore;
      want[C.PRoll] += (front ? 1 : -1) * (0.16 * give + 0.08 * limp);
      want[C.CRoll] += (front ? 1 : -1) * (0.2 * give + 0.08 * limp);
      want[C.CPitch] += 0.18 * give;
      want[front ? C.FKnee : C.BKnee] += (front ? -1 : 1) * 0.9 * give;
      want[front ? C.FHeel : C.BHeel] += 0.35 * sore;
      want[front ? C.LY : C.RY] -= 0.18 * give;
    }
    if (key !== this.key) {
      if (this.started) body.turnTo(over);
      this.key = key;
    }
    // (their feet are where they're throwing it from, till it's on its way home)
    const s0 = st ? STRIKES[st.id] : null;
    const long = smooth(0.15, 0.3, this.aim.far);
    const [from, to] = [0.45 - 0.35 * long, 0.7 - 0.4 * long];
    body.hold = st && s0 ? 1 - smooth(s0.hit + (s0.end - s0.hit) * from, s0.hit + (s0.end - s0.hit) * to, st.t) : 0;
    body.overFeet = st && s0 ? smooth(s0.hit, s0.hit + (s0.end - s0.hit) * 0.3, st.t) : 1;
  }

  /** How far through a blow its drawing is: a moment longer at the end of it, when it's landed, and on to catch up */
  private heldBack(f: Fighter): number {
    const st = f.strike!;
    const m = STRIKES[st.id];
    const past = st.t - m.hit;
    if (past <= 0 || !st.landed || st.landed === 'missed' || st.landed === 'slipped') return st.t;
    const hold = this.stays(m.limb, st.landed) * 0.8;
    return st.t - hold * smooth(0, hold * 1.4, past) * (1 - smooth(0.1, Math.max(0.16, (m.end - m.hit) * 0.75), past));
  }
  /** Drawn back, the further the longer it's held, and shaking with it; and all of that undone as it goes */
  private windUp(st: NonNullable<Fighter['strike']>, m: Strike, s: (hz: number, at?: number) => number) {
    const { want } = this;
    const k = smooth(0, 0.22, st.load) * (0.62 + 0.38 * st.load) * (st.loading ? 1 : 1 - smooth(m.commit * 0.4, m.hit * 0.75, st.t));
    if (k <= 0) return;
    // (away from whichever side it's to come from)
    const side = m.side === 'lead' ? 1 : -1;
    const shake = st.loading ? 0.012 * st.load * s(9) : 0;
    want[C.CYaw] += 0.36 * side * k + shake;
    want[C.PYaw] += 0.2 * side * k;
    want[C.PD] += 0.055 * k;
    want[C.PZ] -= 0.06 * k;
    want[C.CRoll] += 0.07 * side * k;
    want[C.HYaw] -= 0.1 * side * k;
    if (m.limb === 'leg') {
      want[m.side === 'lead' ? C.FHeel : C.BHeel] += 0.3 * k;
      return;
    }
    const [x, y, z, up] = m.side === 'lead' ? [C.LX, C.LY, C.LZ, C.LUp] : [C.RX, C.RY, C.RZ, C.RUp];
    want[x] += 0.09 * side * k;
    want[y] -= 0.05 * k + shake;
    want[z] -= 0.13 * k;
    want[up] += 0.02 * k;
  }
  private wentTo = 0;
  private stays = (limb: 'hand' | 'leg', landed: Landed) => (landed === 'clean' ? STAYS[limb] : STAYS.blocked);

  private taunt(t: number, s: (hz: number, at?: number) => number) {
    const { want } = this;
    if (this.seed % 2 < 1) {
      // come on, then: the front hand out, and the fingers of it
      const k = smooth(0.1, 0.3, t);
      want[C.CPitch] -= 0.14 * k;
      want[C.HPitch] -= 0.16 * k;
      want[C.LZ] += (0.14 - 0.09 * Math.max(0, s(2.3))) * k;
      want[C.LY] += (-0.12 + 0.07 * Math.max(0, s(2.3))) * k;
      want[C.LRoll] = -1.2 * k;
      want[C.RY] -= 0.2 * k;
      want[C.HRoll] += 0.1 * s(1.1) * k;
    } else {
      // the hands down, and here's my chin
      const k = smooth(0.05, 0.3, t);
      mix(want, { [C.LX]: 0.56, [C.LY]: -0.27, [C.LZ]: 0.22, [C.LEx]: 0, [C.LEy]: -1, [C.LEz]: -0.4, [C.RX]: -0.56, [C.RY]: -0.27, [C.RZ]: 0.22, [C.REx]: 0, [C.REy]: -1, [C.REz]: -0.4, [C.CPitch]: 0.06, [C.HPitch]: -0.16, [C.CYaw]: -0.2, [C.PYaw]: -0.2 }, k);
      want[C.HRoll] += 0.16 * s(1.3) * k;
      want[C.PX] += 0.05 * s(1.3, -0.6) * k;
      want[C.CRoll] += 0.08 * s(1.3, -0.3) * k;
    }
  }

  /** Not fighting: walking in, nose to nose, in the corner, waiting on the cards. Which of those it is comes back */
  private waiting(f: Fighter, s: (hz: number, at?: number) => number): string {
    const { want } = this;
    const go = Math.hypot(this.frame.vx, this.frame.vz);
    mix(want, EASY, 1);
    want[C.CPitch] += 0.014 * s(0.34);
    want[C.LUp] += 0.006 * (1 + s(0.34));
    want[C.RUp] += 0.006 * (1 + s(0.34));
    if (go > 0.35) {
      // (walking: the arms with the other leg)
      const k = smooth(0.35, 1.1, go);
      const [a, b] = [this.body.feet[0], this.body.feet[1]];
      const ahead = ((a.x - b.x) * Math.sin(this.frame.yaw) + (a.z - b.z) * Math.cos(this.frame.yaw)) * f.lead;
      want[C.LZ] -= k * (ahead * 0.75 - 0.03);
      want[C.RZ] += k * (ahead * 0.75 + 0.03);
      want[C.LY] += k * (0.02 + Math.abs(ahead) * 0.12);
      want[C.RY] += k * (0.02 + Math.abs(ahead) * 0.12);
      want[C.CYaw] += k * ahead * 0.35;
      want[C.PD] += k * 0.03;
      return ' walk';
    }
    if (fight.phase === 'corner') {
      // (once there's something to sit on; and up again for the horn)
      this.sat = fight.t > 0.9 && fight.t < BREAK - 0.9;
      if (this.sat) {
        mix(want, SAT, 1);
        want[C.CPitch] += 0.05 * s(0.55);
        want[C.LUp] += 0.012 * (1 + s(0.55));
        want[C.RUp] += 0.012 * (1 + s(0.55));
        return ' sat';
      }
    }
    if (fight.phase === 'faceoff') {
      // (loose, a foot back, and never taking their eyes off them)
      mix(want, { [C.FX]: 0.13, [C.FZ]: 0.13, [C.BX]: -0.14, [C.BZ]: -0.14, [C.BYaw]: -0.5, [C.PYaw]: -0.25, [C.CYaw]: -0.3, [C.LY]: -0.5, [C.LZ]: 0.18, [C.RY]: -0.5, [C.RZ]: 0.16, [C.PD]: 0.04 }, 1);
      want[C.HPitch] += 0.08;
      want[C.PD] += 0.01 * (1 + s(1.5));
      // (gloves touched)
      const k = smooth(0.7, 1, fight.t) * (1 - smooth(1.35, 1.7, fight.t));
      if (k > 0) mix(want, { [C.LX]: 0, [C.LY]: -0.12, [C.LZ]: this.halfway(), [C.LEx]: 0.6, [C.LEy]: -0.9, [C.CPitch]: 0.16, [C.CYaw]: -0.55, [C.LRoll]: 0.8 }, k);
      return ' face';
    }
    if (fight.phase === 'walkout') {
      // loosening up: from foot to foot, and the shoulders shaken out
      want[C.PX] += 0.05 * s(0.8);
      want[C.PD] += 0.02 * (1 + s(1.6));
      want[C.LX] += 0.04 * s(1.6);
      want[C.RX] -= 0.04 * s(1.6, 0.7);
      want[C.LUp] += 0.02 * (1 + s(0.8));
      want[C.RUp] += 0.02 * (1 - s(0.8));
      want[C.HRoll] += 0.16 * s(0.4);
    }
    return '';
  }

  /** As far as the middle of the two of them, from the neck (as the drawings have it): where their gloves meet */
  private halfway(): number {
    const [a, b] = fight.fighters;
    return clamp((Math.hypot(a.x - b.x, a.z - b.z) / 2 - 0.045) / this.body.arm - 0.02, 0.3, 0.62);
  }

  /** What's being thrown, and who at: where it's to end, and how far they've to go to get it there */
  private reachFor(f: Fighter, dt: number, foe: Actor | null) {
    const { aim, body } = this;
    const st = f.act === 'strike' && f.strike && !f.strike.feint ? f.strike : null;
    const fresh = !!st && !!foe && aim.n !== st.n;
    if (st && foe && fresh) {
      const m = STRIKES[st.id];
      Object.assign(aim, { n: st.n, id: st.id, limb: (m.side === 'lead') === (f.lead === 1) ? 0 : 1, landed: null, block: 0, stepped: false, dragged: false, fromX: body.carryX, fromZ: body.carryZ });
      this.mark(foe, null, aim.at);
      aim.off.set(0, 0, 0);
    }
    if (!st) aim.n = -1;
    if (!st || !foe) {
      const k = Math.exp(-dt * 7);
      body.goX *= k;
      body.goZ *= k;
      aim.far *= k;
      this.carry(dt, -1);
      return;
    }
    const m = STRIKES[st.id];
    const fo = fight.fighters[f.who ? 0 : 1];
    aim.landed = st.landed;
    // what'll come of it, as things are: the fight's own rule for it. Their guard in the way, and it's that it's going to end on
    const will = st.landed ?? meet({ strike: m, far: Math.min(m.reach, Math.hypot(fo.x - f.x, fo.z - f.z)), off: 0, act: fo.act, t: fo.t + (m.hit - st.t) / st.pace, slipTo: fo.slipTo, from: aim.limb ? 1 : -1, block: fo.block, low: fo.low, guard: fo.guard }).landed;
    const block = will === 'blocked' || will === 'checked';
    aim.block += ((block ? 1 : 0) - aim.block) * (1 - Math.exp(-dt * (st.landed ? 60 : 34)));
    // off the line of it already: it goes where they were
    // (and nobody's leg follows them down to the floor)
    const gone = fo.act === 'down' || fo.act === 'out' || fo.act === 'folded' || ((fo.act === 'slip' || fo.act === 'duck' || fo.act === 'pull') && m.zone === 'head' && st.landed !== 'clean');
    if (!gone && st.landed !== 'slipped' && st.landed !== 'missed') {
      this.mark(foe, st.landed, t1);
      aim.at.lerp(t1, fresh ? 1 : 1 - Math.exp(-dt * (st.landed ? 90 : 50)));
    }
    // how far that is from where the shoulder, or the hip, is going to be; and how far this one's meant to be at from there
    if (st.t < m.hit) {
      const at = this.whereAt(m.hit);
      const kick = m.limb === 'leg' && m.path === 'round';
      let L = m.limb === 'hand' ? body.upper + body.fore : body.thigh + body.shin * (kick ? DOWN_SHIN[m.zone] : 1) + (st.id === 'teep' ? 0.1 : m.path === 'spin' ? 0.05 : 0) * body.leg;
      const straight = m.limb === 'leg' ? 0.965 : m.path === 'straight' ? 0.985 : m.path === 'spin' ? 0.97 : m.path === 'over' ? 0.9 : m.path === 'up' ? 0.74 : 0.77;
      // (a long way in, and their hips are down between their feet for it, and the shoulder with them)
      const legs = (body.thigh + body.shin) * 0.985;
      const wide = Math.min(legs * 0.9, Math.max(0, aim.far) + 0.26 * body.leg);
      const drop = m.limb === 'hand' ? Math.max(0, body.high(this.then[C.PD]) - Math.sqrt(legs * legs - wide * wide) - body.sunk) : 0;
      const [x, y, z] = [aim.at.x - at.x, aim.at.y - at.y + drop, aim.at.z - at.z];
      const flat = Math.hypot(x, z) || 1;
      const short = () => flat - Math.sqrt(Math.max(0.01, (L * straight) ** 2 - y * y));
      const k = fresh ? 1 : 1 - Math.exp(-dt * 24);
      aim.ux = x / flat;
      aim.uz = z / flat;
      if (kick) {
        const more = clamp((short() - 0.16) / body.shin, 0, INSTEP - DOWN_SHIN[m.zone]);
        aim.down += (DOWN_SHIN[m.zone] + more - aim.down) * k;
        L += body.shin * more;
      }
      // (and somebody who's out of it altogether isn't thrown themselves at: it's short, and they know it)
      const most = FURTHEST[m.limb] / body.leg;
      const need = short();
      const over = Math.max(0, Math.hypot(fo.x - f.x, fo.z - f.z) - m.reach);
      // (and no nearer than chest to chest, if they're both coming)
      const room = (foe.body.hips.x - body.x) * aim.ux + (foe.body.hips.z - body.z) * aim.uz - CLOSEST * body.leg;
      // (and right on top of them there's some room to be made for it, back off the front foot)
      const go = clamp(need, ROOM, Math.max(ROOM, Math.min(room, Math.max(0.2, most * (1 - 2.5 * over)))));
      aim.far += (go - aim.far) * k;
      body.goX = aim.ux * aim.far;
      body.goZ = aim.uz * aim.far;
      // a punch from further off is stepped in with: the front foot goes with it, and the back one's brought up after
      const front = (f.lead === 1 ? 0 : 1) as 0 | 1;
      if (m.limb === 'hand' && !aim.stepped && aim.far > 0.09 && st.t < m.hit * 0.45) {
        aim.stepped = true;
        if (body.feet[front].k >= 1) body.stepNow(front, clamp(m.hit * 0.75, 0.11, 0.2));
      }
      if (m.limb === 'hand' && !aim.dragged && aim.far > 0.24 * body.leg && body.feet[front].k > 0.45 && body.feet[front ? 0 : 1].k >= 1) {
        aim.dragged = true;
        body.stepNow(front ? 0 : 1, 0.15);
      }
      // a kick's stepped into: the other foot goes first
      if (m.limb === 'leg' && !aim.stepped && st.t < m.hit * 0.3) {
        aim.stepped = true;
        const stood = (aim.limb ? 0 : 1) as 0 | 1;
        if (body.feet[stood].k >= 1) body.stepNow(stood, m.hit * 0.4);
      }
    } else {
      const k = Math.exp(-dt * (3.4 / (m.end - m.hit)) * smooth(0, 0.12, st.t - m.hit));
      body.goX *= k;
      body.goZ *= k;
    }
    // (a little ahead of itself, for it to be there by then)
    this.carry(dt, smooth(0, m.hit * 0.97, st.t + 0.034 * st.pace));
  }
  /** Their weight after their feet: to there from wherever it was when they began it, this much of it; or, with nothing on, back over them */
  private carry(dt: number, much: number) {
    const { body, aim } = this;
    if (dt <= 0) return;
    const w = much >= 0 ? 55 : 9;
    const e = Math.exp(-w * dt);
    for (const [c, v, from, go] of [['carryX', 'carryVX', aim.fromX, body.goX], ['carryZ', 'carryVZ', aim.fromZ, body.goZ]] as const) {
      const to = much >= 0 ? from + (go - from) * much : 0;
      const off = body[c] - to;
      const j = body[v] + w * off;
      body[c] = to + (off + j * dt) * e;
      body[v] = (body[v] - w * j * dt) * e;
    }
  }

  /** Where the shoulder (or the hip) this one's thrown from will be, `t` into it, before they've gone any further to reach */
  private whereAt(t: number): THREE.Vector3 {
    const { body, aim, then } = this;
    then.set(GUARD);
    strikeAt(aim.id, t, then);
    keep.set(body.at);
    const [cx, cz] = [body.carryX, body.carryZ];
    body.at.set(then);
    body.carryX = body.carryZ = 0;
    body.trunk();
    t4.copy(STRIKES[aim.id].limb === 'hand' ? body.shoulder[aim.limb] : body.hip[aim.limb]);
    body.at.set(keep);
    [body.carryX, body.carryZ] = [cx, cz];
    return t4;
  }

  /** The place on them it's for, into `to` */
  private mark(foe: Actor, landed: Landed | null, to: THREE.Vector3) {
    const { aim, body } = this;
    const b = foe.body;
    const m = STRIKES[aim.id];
    // which side of them it's coming at: a right hand's at their left, face to face; and one that's come all the way round is at the other
    const mine = (aim.limb === 0 ? 1 : -1) * (m.path === 'spin' && m.limb === 'hand' ? -1 : 1);
    const theirs = Math.cos(body.yaw) * Math.cos(b.yaw) + Math.sin(body.yaw) * Math.sin(b.yaw) > 0 ? mine : -mine;
    const arm = theirs > 0 ? 0 : 1;
    if (m.zone === 'head') {
      const q = b.qHead;
      if (m.path === 'straight') to.set(0, 0.07, 0.125);
      else if (m.path === 'up') to.set(theirs * 0.008, 0.02, 0.085);
      else if (m.path === 'over') to.set(theirs * 0.05, 0.1, 0.1);
      else if (m.path === 'spin') to.set(theirs * 0.066, 0.08, 0.06);
      else if (m.limb === 'leg') to.set(theirs * 0.074, 0.05, 0.03);
      else to.set(theirs * 0.062, 0.055, 0.068);
      to.applyQuaternion(q).add(b.neck);
    } else if (m.zone === 'body') {
      const k = b.leg;
      if (m.path === 'round') to.set(theirs * 0.135, m.limb === 'leg' ? 0.2 : 0.17, m.limb === 'leg' ? 0.035 : 0.055);
      else to.set(0, aim.id === 'teep' ? 0.1 : m.path === 'spin' ? 0.13 : 0.17, 0.1);
      to.multiplyScalar(k).applyQuaternion(b.qChest).add(b.waist);
    } else {
      const leg = kicked(b, body);
      const [h, kn] = [b.hip[leg], b.knee[leg]];
      to.lerpVectors(h, kn, 0.62);
      // (the outside of it, toward whoever's kicking)
      side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine);
      to.addScaledVector(side, 0.068 * b.leg);
      to.x -= Math.sin(body.yaw) * 0.02;
      to.z -= Math.cos(body.yaw) * 0.02;
    }
    if (aim.block > 0.001 || landed === 'blocked' || landed === 'checked') {
      const toward = t3.set(-Math.sin(body.yaw), 0, -Math.cos(body.yaw));
      if (m.zone === 'leg') {
        const leg = b.isLead(0) ? 0 : 1;
        t2.lerpVectors(b.knee[leg], b.ankle[leg], 0.4).addScaledVector(toward, 0.05);
      } else if (m.path === 'straight' || m.path === 'up') {
        // both gloves, together in front
        t2.addVectors(b.fist[0], b.fist[1]).multiplyScalar(0.5);
        if (m.path === 'up' || m.zone === 'body') t2.addScaledVector(b.elbow[0], 0.5).addScaledVector(b.elbow[1], 0.5).multiplyScalar(0.5);
        t2.addScaledVector(toward, m.path === 'up' ? 0.02 : 0.05);
      } else {
        side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine);
        t2.lerpVectors(b.elbow[arm], b.fist[arm], m.zone === 'body' ? 0.12 : 0.62).addScaledVector(side, 0.045).addScaledVector(toward, 0.01);
      }
      to.lerp(t2, aim.block);
    }
    // (and that's where the skin is: how thick what's hitting it is, on top)
    if (m.limb === 'hand') {
      const g = m.path === 'round' ? 0.3 : 1;
      to.x -= Math.sin(body.yaw) * GLOVE * g;
      to.z -= Math.cos(body.yaw) * GLOVE * g;
    } else if (m.path === 'round') {
      side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine);
      to.addScaledVector(side, SHIN);
    }
  }

  /** How far each hand and each foot is from where it's drawn to be, for something it's landing on; what of that's left over from the last thing
      it was landing on; and how fast that's going */
  private readonly bent = [v3(), v3(), v3(), v3()];
  private readonly left = [v3(), v3(), v3(), v3()];
  private readonly leftV = [v3(), v3(), v3(), v3()];
  private landing = -1;

  /** The arms and the legs, everybody being where they are by now; and whatever's being thrown, onto who it's at. Nothing's
      let go of at once, though: whatever it was bent by to land goes in its own time, whatever they're doing by then */
  land(f: Fighter, foe: Actor | null, dt: number) {
    const { body, aim } = this;
    if (this.doll) {
      for (let q = 0; q < 4; q++) for (const v of [this.bent[q], this.left[q], this.leftV[q]]) v.set(0, 0, 0);
      return;
    }
    body.solve();
    const st = f.act === 'strike' && f.strike && !f.strike.feint && foe && aim.n === f.strike.n ? f.strike : null;
    const limb = st ? (STRIKES[st.id].limb === 'hand' ? 0 : 2) + aim.limb : -1;
    const n = st ? st.n : -1;
    const fresh = n !== this.landing;
    this.landing = n;
    for (let q = 0; q < 4; q++) {
      const [was, left, v] = [this.bent[q], this.left[q], this.leftV[q]];
      const i = (q % 2) as 0 | 1;
      const now = q === limb ? this.bend(st!) : NONE;
      // (what it's bent by isn't the last blow's any more: the difference is what's left over)
      if (fresh) {
        left.add(was).sub(now);
        v.set(0, 0, 0);
      }
      was.copy(now);
      if (dt > 0) {
        const e = Math.exp(-LETS_GO * dt);
        for (const c of ['x', 'y', 'z'] as const) {
          const j = v[c] + LETS_GO * left[c];
          left[c] = (left[c] + j * dt) * e;
          v[c] = (v[c] - LETS_GO * j * dt) * e;
        }
      }
      // (working out how far it's to be bent's moved it: it's put back, or on to there, either way)
      if (q !== limb && was.lengthSq() + left.lengthSq() < 1e-10) continue;
      if (q < 2) {
        body.handAt(i, t1, t2);
        body.clearOf(t1, i);
        t1.add(was).add(left);
        body.shoulderBack(i);
        body.reach(i, t1, t2);
      } else {
        const air = body.foot(i, t1, t2);
        t1.add(was).add(left);
        t1.y = Math.max(t1.y, Math.min(0.07, t1.y - was.y - left.y));
        body.stretch(i, t1, t2, air);
      }
    }
  }

  /** How far from where it's drawn whatever they're throwing is to be, this far into it */
  private bend(st: NonNullable<Fighter['strike']>): THREE.Vector3 {
    const { body, aim, then, now } = this;
    const m = STRIKES[st.id];
    const landed = st.landed === 'clean' || st.landed === 'blocked' || st.landed === 'checked';
    const past = st.t - m.hit;
    const hold = st.landed ? this.stays(m.limb, st.landed) : 0;
    const much = past < 0 ? smooth(m.hit * 0.2, m.hit, st.t) : landed ? 1 - smooth(hold, hold + Math.max(0.1, (m.end - m.hit) * 0.42), past) : 1 - smooth(0.02, (m.end - m.hit) * 0.7, past);
    if (much <= 0) return NONE;
    then.set(GUARD);
    strikeAt(aim.id, m.hit, then);
    now.set(GUARD);
    strikeAt(aim.id, this.wentTo, now);
    const i = aim.limb;
    const lead = body.isLead(i);
    if (m.limb === 'hand') {
      const k = lead ? C.LX : C.RX;
      body.handAt(i, t1, t2);
      body.clearOf(t1, i);
      if (past < 0) {
        // where it's going to be, from where it is and how much more there is of it drawn (one that's coming round with them's all of the
        // way there at the end, from wherever it is)
        t3.set((then[k] - now[k]) * body.lead, then[k + 1] - now[k + 1], then[k + 2] - now[k + 2]).multiplyScalar(m.path === 'spin' ? 0 : body.arm);
        t3.applyAxisAngle(UP, body.yaw + body.lead * body.at[C.Turn]).add(t1);
        aim.off.subVectors(aim.at, t3);
      } else if (landed) aim.off.subVectors(aim.at, t1);
    } else {
      const c = lead ? C.FAir : C.BAir;
      const air = body.foot(i, t1, t2);
      if (past < 0 || landed) {
        // (the ankle that has what they're hitting with on it)
        if (past < 0) t3.set((then[c + 1] - now[c + 1]) * body.lead, then[c + 2] - now[c + 2], then[c + 3] - now[c + 3]).multiplyScalar(body.leg).applyAxisAngle(UP, body.yaw).add(t1);
        else t3.copy(t1);
        t4.copy(t3);
        for (let n = 0; n < 4; n++) {
          body.stretch(i, t4, t2, air);
          this.tip(false, i, side);
          // (from the ankle to what's hitting them, and no more than that: with it still out of reach there's no getting any nearer by asking)
          t4.copy(body.ankle[i]).sub(side).add(aim.at);
        }
        aim.off.subVectors(t4, t3);
      }
    }
    return out.copy(aim.off).multiplyScalar(much);
  }

  /** What they're hitting with, as it's drawn, and where it's meant to be (null: they're not hitting anything) */
  touch(foe: Actor): { with: THREE.Vector3; on: THREE.Vector3 } | null {
    const { aim } = this;
    if (aim.n < 0) return null;
    const m = STRIKES[aim.id];
    const on = v3();
    this.mark(foe, aim.landed, on);
    return { with: this.tip(m.limb === 'hand', aim.limb, v3()), on };
  }
  /** The knuckles, the shin, the ball of the foot or the heel: whichever it's with */
  private tip(hand: boolean, i: 0 | 1, to: THREE.Vector3): THREE.Vector3 {
    const { body, aim } = this;
    const m = STRIKES[aim.id];
    if (hand) return to.copy(body.fist[i]);
    if (aim.id === 'teep') return to.copy(body.ball[i]);
    if (m.path === 'spin') return to.set(0, -0.055, -0.05).applyQuaternion(body.footTurn(i)).add(body.ankle[i]);
    return to.lerpVectors(body.knee[i], body.ankle[i], aim.down);
  }

  /** Off their feet: limp from however they were, and the blow still in them */
  private fall(f: Fighter, dt: number, foe: Actor | null) {
    const { body } = this;
    const floored = f.act === 'down' || f.act === 'out';
    if (!floored && !(f.act === 'rise' && this.doll)) {
      this.doll = null;
      return;
    }
    if (!this.doll) {
      // (from however they were last seen: and what was loose of them's going on the way it was)
      const soft = this.soft;
      if (!soft) body.write();
      body.unhunch();
      const d = (this.doll = letGo(body.build(), 1, stanceOfRig(body.rig), body.vx * 0.5, 0, body.vz * 0.5, this.seed % 1));
      d.whole = true;
      if (soft) {
        for (const i of [Part.Chest, Part.Head, Part.ArmL, Part.ArmR, Part.ForeL, Part.ForeR]) {
          const [to, from] = [d.bodies[i], soft.bodies[i]];
          Object.assign(to, { vx: from.vx * 0.6, vy: from.vy * 0.6, vz: from.vz * 0.6, wx: from.wx * 0.6, wy: from.wy * 0.6, wz: from.wz * 0.6 });
        }
      }
      this.soft = null;
      this.blows.length = 0;
      const e = [...fight.events].reverse().find((k) => k.kind === 'land' && k.on === f.who && k.landed === 'clean');
      const p = 0.55 + 0.6 * clamp(e?.power ?? 0.7, 0, 1);
      const out = f.act === 'out';
      d.tone = out ? 0.12 : 0.45;
      let [dx, dy, dz] = [e?.dx ?? 0, e?.dy ?? 0, e?.dz ?? 0];
      if (!dx && !dz && foe) {
        const y = foe.body.yaw;
        const across = e?.strike && STRIKES[e.strike].path === 'round' ? (foe.aim.limb === 0 ? -0.8 : 0.8) : 0;
        [dx, dz] = [Math.sin(y) * (1 - 0.4 * Math.abs(across)) + Math.cos(y) * across, Math.cos(y) * (1 - 0.4 * Math.abs(across)) - Math.sin(y) * across];
        dy = e?.strike && STRIKES[e.strike].path === 'up' ? 0.9 : 0;
      }
      const give = (part: Part, k: number, up = 0) => push(d, part, dx * k * p, (dy * k + up) * p, dz * k * p);
      if (e?.zone === 'leg') {
        for (const part of f.lame === 1 ? [Part.ThighL, Part.ShinL, Part.FootL] : [Part.ThighR, Part.ShinR, Part.FootR]) give(part, 3.4, 0.6);
        give(Part.Hips, 0.7, -0.6);
        give(Part.Chest, -0.6, -0.4);
        tumble(d, dz * 1.2, 0, -dx * 1.2);
      } else if (e?.zone === 'body') {
        give(Part.Hips, 1.5, -0.4);
        give(Part.Chest, 0.4, -0.9);
        give(Part.Head, 0, -0.8);
        for (const part of [Part.ThighL, Part.ThighR]) give(part, 1, -0.3);
      } else {
        const kick = !!e?.strike && STRIKES[e.strike].limb === 'leg';
        give(Part.Head, kick ? 4.6 : 3.6, 0.5);
        give(Part.Chest, kick ? 2.3 : 1.7);
        give(Part.Hips, 0.7, -0.5);
        for (const part of [Part.ArmL, Part.ArmR]) give(part, 1.4);
        // (over the way it was going, and a bit of a turn with it)
        tumble(d, dz * 0.9 * p, (dx * Math.cos(body.yaw) - dz * Math.sin(body.yaw)) * 1.6 * p, -dx * 0.9 * p);
      }
      f.lay = null;
      this.limp = 1;
      this.together = 0;
      this.kinned = false;
      stanceOf(d, this.lying);
    }
    const d = this.doll;
    this.pull(f, d, dt);
    // (whoever's stood there's in the way of them)
    others.length = 0;
    if (foe && !foe.doll) others.push({ x: foe.body.hips.x, z: foe.body.hips.z, ...STOOD });
    if (f.act !== 'rise') others.push({ x: fight.ref.x, z: fight.ref.z, ...STOOD });
    if (dt > 0) stepRagdoll(d, dt, ring);
    stanceOf(d, this.lying);
    if (f.act === 'rise') return;
    // (made up their mind which way up they are by the time they're down, and stuck to; and which way they lie's as it was when they began to
    // do something about it)
    if (this.together < 0.02) {
      const l = lyingOf(d);
      if (!f.lay) this.onBack = l.back > 0;
      this.layYaw = this.onBack ? Math.atan2(-l.hx, -l.hz) : Math.atan2(l.hx, l.hz);
    }
    // (still enough to say where they'll stand: sat up, that's toward their feet. And the way they'll be facing once they're up is at the
    // other one)
    if (f.lay || d.settled || (d.grounded && f.t > 0.95)) {
      const ahead = this.onBack ? 0.3 * this.body.leg : 0;
      const [x, z] = keepIn(this.lying.x + Math.sin(this.layYaw) * ahead, this.lying.z + Math.cos(this.layYaw) * ahead, 0.5);
      const o = fight.fighters[f.who ? 0 : 1];
      if (!f.lay || Math.hypot(f.lay.x - x, f.lay.z - z) > 0.04) f.lay = { x, z, yaw: Math.atan2(o.x - x, o.z - z) };
      else f.lay.yaw = Math.atan2(o.x - x, o.z - z);
    }
  }

  /** What they're trying to do about it, down there: nothing, out cold; as much as they've got together, counted over; and getting up, all
      of it, and onto their feet */
  /** How far they'd got themselves together on the canvas, before they began to get up off it */
  private ready = 0;
  private pull(f: Fighter, d: Ragdoll, dt: number) {
    const rising = f.act === 'rise';
    const goal = rising ? 1 : f.act === 'down' && d.grounded > 0.25 ? smooth(0.04, 0.85, f.rising) : 0;
    this.together += (goal - this.together) * (1 - Math.exp(-dt * (rising ? 9 : 5)));
    const much = this.together;
    if (much < 0.004) {
      d.drive = null;
      return;
    }
    const { drv, floor, kin, body } = this;
    d.drive = drv;
    turnsOf(this.onBack ? SITTING : ON_ALL_FOURS, this.layYaw, this.seed % 0.2 < 0.1, floor);
    drv.turns.set(floor);
    // (onto their feet: toward how they'd be stood, and their hips and their feet brought, from where they were on the canvas, to where those
    // would be: the feet in under them as their weight comes forward and up over those)
    const from = this.was;
    // (somebody who's sat up already, or on their hands and knees, has done the first of it: they're straight on to their feet)
    if (!rising) this.ready = much;
    const begun = RISE * GETS.floor * (1 - 0.8 * this.ready);
    if (!rising || f.t <= begun || !this.kinned) {
      from[0].set(this.lying.x, this.lying.y, this.lying.z);
      [ANKLE_L, ANKLE_R].forEach((spot, i) => from[1 + i].fromArray(spotAt(d, spot)));
    }
    const feet = rising && this.kinned ? smooth(begun, RISE * GETS.feet, f.t) : 0;
    if (feet > 0) toward(drv.turns, kin.turns, feet);
    const firm = much * much * (0.55 + 0.45 * feet);
    for (let i = 0; i < PARTS; i++) drv.pull[i] = HOLDS[i] * firm * (i === 0 ? 1 + 2 * feet : 1);
    drv.drag = 6 + 14 * much;
    // (they've only so much in them, down there: it's got to, not sprung to. All of it, by the time it's their feet they're finding)
    drv.most = 0.35 + 1.2 * feet;
    drv.ties.length = 0;
    if (feet > 0) {
      const k = smooth(0, 0.12, feet);
      // (forward before up: nobody gets off the canvas with their weight behind their feet. And from their knees it's a foot at a time:
      // the one that'll be in front's brought through and put down, and they're up over it as the other comes after)
      const [sy, cy] = [Math.sin(body.yaw), Math.cos(body.yaw)];
      const ahead = (i: 0 | 1) => this.kinAnkle[i].x * sy + this.kinAnkle[i].z * cy;
      const first = this.onBack ? -1 : ahead(0) > ahead(1) ? 0 : 1;
      const to = (part: number, y: number, a: THREE.Vector3, b: { x: number; y: number; z: number }, stiff: number, along: number, up: number, lift = 0) =>
        drv.ties.push({ part, x: 0, y, z: 0, tx: a.x + (b.x - a.x) * along, ty: a.y + (b.y - a.y) * up + lift, tz: a.z + (b.z - a.z) * along, k: stiff * k });
      to(Part.Hips, 0, from[0], kin, 30000, feet, this.onBack ? feet * feet : feet * feet * feet);
      for (const i of [0, 1] as const) {
        const by = first === -1 ? feet : i === first ? smooth(0, 0.6, feet) : smooth(0.4, 1, feet);
        to(i ? Part.ShinR : Part.ShinL, -body.shin, from[1 + i], this.kinAnkle[i], 16000, by, by, first === -1 ? 0 : 0.07 * Math.sin(Math.PI * by));
      }
    }
  }

  /** Onto their rig, however they are */
  write(f: Fighter, dt: number) {
    const { body } = this;
    if (!this.doll) {
      body.write();
      this.sway(f, dt);
      return;
    }
    this.soft = null;
    body.loose.much = 0;
    // they're the ragdoll's, all of them, till they're as good as stood: and then their own again
    this.limp = f.act === 'rise' ? 1 - smooth(RISE * GETS.stood, RISE * 0.985, f.t) : 1;
    const k = this.limp > 0.9995 ? 1 : this.limp;
    body.solve();
    body.write();
    body.unhunch();
    // (how they'd be stood, for them to be getting to)
    stanceOfRig(body.rig, this.kin);
    for (const i of [0, 1]) this.kinAnkle[i].copy(body.ankle[i]);
    this.kinned = true;
    lieRig(body.rig, this.lying, k);
    body.seatSpine();
    body.readBack();
    if (k < 1) body.clear(smooth(0, 0.12, 1 - k));
    else body.flat();
  }
}

/** The two of them: each thinks, and then lands what they're landing on where the other one's got to */
export function drawPair(actors: readonly [Actor, Actor], dt: number) {
  const [a, b] = fight.fighters;
  actors[0].think(a, dt, actors[1]);
  actors[1].think(b, dt, actors[0]);
  between(actors, dt, a.act === 'strike' || b.act === 'strike');
  // (arms and legs where they'd be, both of them, before either's put anywhere on the other; and whoever's hitting goes last)
  actors[0].body.solve();
  actors[1].body.solve();
  for (const i of a.act === 'strike' && b.act !== 'strike' ? [1, 0] : [0, 1]) actors[i].land(fight.fighters[i], actors[i ? 0 : 1], dt);
  actors[0].write(a, dt);
  actors[1].write(b, dt);
}

/** How far off where they stand one's pushed by the other being there (m) */
const SHOVED = 0.15;

/** Never in the same place: the fight keeps where they stand apart, and this keeps what's drawn of them apart, however far each has leant
    or lunged or been knocked from there. Each gives way by half of it, the way they'd be knocked */
function between(actors: readonly [Actor, Actor], dt: number, close = false) {
  const [p, q] = [actors[0].body, actors[1].body];
  if (actors[0].doll || actors[1].doll || dt <= 0) return;
  let [most, nx, nz] = [0, 0, 0];
  const knees = ([0, 1] as const).flatMap((i) => ([0, 1] as const).map((j) => [p.knee[i], q.knee[j], 0.16, 0.25] as const));
  for (const [a, b, least, tall] of [[p.hips, q.hips, 0.4, 0.4], [p.neck, q.neck, 0.3, 0.26], [p.waist, q.waist, 0.38, 0.4], ...knees] as const) {
    if (Math.abs(a.y - b.y) > tall) continue;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const d = Math.hypot(dx, dz);
    // (one of them's stepped in to hit: that's as near as it's drawn to be, and they're let nearer for it)
    const by = least * (close ? 0.85 : 1) * (p.leg + q.leg) * 0.5 - d;
    if (by > most && d > 1e-4) [most, nx, nz] = [by, dx / d, dz / d];
  }
  if (most <= 0) return;
  // (most of the way at once: it's not much, and it's never let build up)
  const by = Math.min(0.5 * most, 0.2) * (1 - Math.exp(-dt * 40));
  // (and no further off their feet for it than a lean: it's a foot that'd be dragged, past that)
  for (const [body, way] of [[p, -1], [q, 1]] as const) {
    const most = Math.max(SHOVED, Math.hypot(body.reelX, body.reelZ));
    body.reelX += nx * by * way;
    body.reelZ += nz * by * way;
    const far = Math.hypot(body.reelX, body.reelZ);
    if (far > most) {
      body.reelX *= most / far;
      body.reelZ *= most / far;
    }
  }
  p.trunk();
  q.trunk();
}

const UP = new THREE.Vector3(0, 1, 0);
const NONE = v3();
const out = v3();
const keep: Pose = new Float64Array(CHANNELS);
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const q4 = new THREE.Quaternion();

/** The leg a kick at the legs meets: the one in front, unless it's gone round behind them */
function kicked(b: Body, from: Body): 0 | 1 {
  const near = (i: 0 | 1) => Math.hypot((b.hip[i].x + b.knee[i].x) / 2 - from.x, (b.hip[i].z + b.knee[i].z) / 2 - from.z);
  return near(0) < near(1) ? 0 : 1;
}
