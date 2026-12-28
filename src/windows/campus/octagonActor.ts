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
import { RISE } from './octagonGame';
import { STRIKES, type StrikeId } from './octagonMoves';
import { ALL_FOURS, ARMS_UP, BEATEN, C, CHANNELS, CHECK, DUCK, EASY, FOLDED_OVER, GUARD, KNEELING, LOW, mix, ONE_KNEE, PULL, ROCKED, SAT, SHELL, SLIP_BACK, SLIP_FRONT, smooth, SPENT, strikeAt, type Pose } from './octagonPose';
import { fight, type Fighter, type FightEvent, type Landed } from './octagonState';
import { letGo, lyingOf, Part, push, stance, stanceOf, stepRagdoll, tumble, type Around, type Ragdoll } from './ragdoll';
import type { FigureRest, Rig } from './runner';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const v3 = () => new THREE.Vector3();

/** How long a blow that's landed stays there: a fist, a shin, and one that only got as far as their arms (s) */
const STAYS = { hand: 0.045, leg: 0.065, blocked: 0.035 };
/** The furthest anybody goes to reach with one, over where the fight has them (m) */
const FURTHEST = 0.4;
/** How thick a glove is over the knuckles; a shin, to the front of it; and how far down it they kick with (m, and a part of it) */
const GLOVE = 0.012;
const SHIN = 0.042;
const DOWN_SHIN = { leg: 0.62, body: 0.66, head: 0.9 };

/** What there is to fall on, and into */
const ring: Around = { floor: () => 0, wall: (x, y, z) => y < CAGE.fence && outside(x, z).by > -0.02, hulls: [], poles: [] };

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
  private readonly aim = { n: -1, id: 'jab' as StrikeId, limb: 0 as 0 | 1, at: v3(), off: v3(), far: 0, ux: 0, uz: 1, landed: null as Landed | null, block: 0, stepped: false };
  private readonly frame = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0 };
  /** down: a ragdoll, and how it's lying */
  doll: Ragdoll | null = null;
  private readonly lying = stance();
  private layYaw = 0;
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
    const k = 0.45 + 1.15 * p;
    if (e.zone === 'head') {
      body.push(C.HYaw, 13 * k * lx);
      body.push(C.HPitch, (9 * lz - 11 * dy) * k);
      body.push(C.HRoll, 9 * k * lx);
      body.push(C.CPitch, (2.6 * lz - 2.2 * dy) * k);
      body.push(C.CYaw, 3.2 * k * lx);
      body.push(C.CRoll, 2.6 * k * lx);
      body.push(C.PZ, 0.55 * k * lz);
      body.push(C.PX, 0.5 * k * lx);
      body.push(C.PD, 0.5 * k * p);
      for (const h of [C.LY, C.RY]) body.push(h, -1.1 * k);
      for (const h of [C.LZ, C.RZ]) body.push(h, 0.7 * k * lz);
    } else if (e.zone === 'body') {
      // (folded round it)
      body.push(C.CPitch, 4.6 * k);
      body.push(C.PPitch, 1.4 * k);
      body.push(C.HPitch, 5 * k);
      body.push(C.CRoll, -2.6 * k * lx);
      body.push(C.PZ, 0.85 * k * lz);
      body.push(C.PX, 0.7 * k * lx);
      body.push(C.PD, 0.7 * k);
      for (const h of [C.LY, C.RY]) body.push(h, -1.2 * k);
    } else {
      // (the leg's kicked in under them)
      const front = foeSide(this, e) === body.lead;
      body.push(front ? C.FKnee : C.BKnee, 7 * k * (front ? -1 : 1));
      body.push(C.PD, 1.1 * k);
      body.push(C.PX, 0.7 * k * lx);
      body.push(C.PRoll, -2.2 * k * lx);
      body.push(C.CRoll, -2.8 * k * lx);
      body.push(C.CPitch, 1.8 * k);
      body.push(C.HRoll, -1.6 * k * lx);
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
  }

  /** Where they stand, without the corners the fight's own sums have */
  private settleFrame(f: Fighter, dt: number) {
    const { frame } = this;
    let [gx, gz, gyaw] = [f.x, f.z, f.yaw];
    if (f.act === 'rise' && this.started) {
      // (from the way they lay, round to the way they're to face)
      const k = smooth(0.55, RISE * 0.9, f.t);
      gyaw = this.layYaw + wrap(f.yaw - this.layYaw) * k;
      if (f.lay) [gx, gz] = [f.lay.x + (f.x - f.lay.x) * k, f.lay.z + (f.z - f.lay.z) * k];
    } else if ((f.act === 'down' || f.act === 'out') && this.doll) {
      const h = this.lying;
      [gx, gz, gyaw] = [h.x, h.z, this.layYaw];
    }
    const jump = Math.hypot(gx - frame.x, gz - frame.z) > 1.2 && !this.doll;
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
      over = 0.12;
      want[C.LY] -= 0.05;
      want[C.RY] -= 0.03;
      want[C.PZ] -= 0.03;
    } else if (act === 'folded') {
      mix(want, KNEELING, 1);
      want[C.CPitch] += 0.03 * s(0.4);
      over = 0.55;
    } else if (act === 'down' || act === 'out') {
      // (getting it together: up onto their hands, as much as they've got)
      mix(want, ALL_FOURS, 1);
      over = 0.3;
    } else if (act === 'rise') {
      mix(want, ALL_FOURS, 1 - smooth(0.42, 0.85, t));
      mix(want, ONE_KNEE, smooth(0.42, 0.85, t) * (1 - smooth(1, RISE, t)));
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
      strikeAt(st.id, this.heldBack(f), want);
    }
    // legs that aren't theirs any more: the knees knocking, the hips going one way and the head another
    if (r > 0.004) {
      const w = st ? 0.45 * r : r;
      mix(want, ROCKED, w * 0.9);
      want[C.PX] += w * (0.085 * s(0.85) + 0.03 * s(2.1, 1));
      want[C.PZ] += w * (0.06 * s(0.62, 2) - 0.03);
      want[C.PD] += w * 0.06 * (1 + s(1.7, 1)) * 0.6;
      want[C.PRoll] += w * 0.12 * s(0.85, 1.4);
      want[C.CRoll] += w * 0.24 * s(0.85, -0.9);
      want[C.CPitch] += w * 0.16 * s(0.62, 1.1);
      want[C.CYaw] += w * 0.2 * s(0.5, 2);
      want[C.HRoll] += w * 0.34 * s(0.85, -1.8);
      want[C.HPitch] += w * 0.16 * s(1.2, 1);
      want[C.HYaw] += w * 0.24 * s(0.66, 2.2);
      want[C.LX] += w * 0.07 * s(0.7, -1);
      want[C.LY] += w * 0.09 * s(0.9, 2);
      want[C.RY] += w * 0.09 * s(0.8, 4);
      want[C.RX] += w * 0.06 * s(0.75, 0.6);
      want[C.FKnee] += w * 0.6 * s(1.7);
      want[C.BKnee] += w * 0.55 * s(1.7, 2.5);
      // (and the feet all over the place, trying to be under them)
      want[C.FX] += w * 0.12 * s(0.9, 0.6);
      want[C.FZ] += w * 0.13 * s(0.76, 1.9);
      want[C.BX] += w * 0.13 * s(0.83, 3.4);
      want[C.BZ] += w * 0.15 * s(0.7, 5);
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
    body.hold = st ? 1 : r > 0.3 ? 0.12 : 0;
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
      mix(want, { [C.LX]: 0.34, [C.LY]: -0.36, [C.LZ]: 0.2, [C.RX]: -0.34, [C.RY]: -0.36, [C.RZ]: 0.2, [C.CPitch]: 0.06, [C.HPitch]: -0.16, [C.CYaw]: -0.2, [C.PYaw]: -0.2 }, k);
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
      want[C.LZ] -= k * ahead * 0.7;
      want[C.RZ] += k * ahead * 0.7;
      want[C.LY] += k * (0.1 + Math.abs(ahead) * 0.1);
      want[C.RY] += k * (0.1 + Math.abs(ahead) * 0.1);
      want[C.CYaw] += k * ahead * 0.35;
      want[C.PD] += k * 0.03;
      return ' walk';
    }
    if (fight.phase === 'corner') {
      this.sat = f.t > 0.5;
      if (this.sat) {
        mix(want, SAT, 1);
        want[C.CPitch] += 0.05 * s(0.55);
        want[C.LUp] += 0.012 * (1 + s(0.55));
        want[C.RUp] += 0.012 * (1 + s(0.55));
        return ' sat';
      }
    }
    if (fight.phase === 'faceoff') {
      mix(want, GUARD, 0.35);
      want[C.HPitch] += 0.08;
      want[C.PD] += 0.01 * (1 + s(1.5));
      // (gloves touched)
      const k = smooth(0.7, 1, fight.t) * (1 - smooth(1.35, 1.7, fight.t));
      if (k > 0) mix(want, { [C.LX]: 0.02, [C.LY]: -0.12, [C.LZ]: 0.58, [C.LEx]: 0.6, [C.LEy]: -0.9, [C.CPitch]: 0.16, [C.LRoll]: 0.8 }, k);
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

  /** What's being thrown, and who at: where it's to end, and how far they've to go to get it there */
  private reachFor(f: Fighter, dt: number, foe: Actor | null) {
    const { aim, body } = this;
    const st = f.act === 'strike' && f.strike && !f.strike.feint ? f.strike : null;
    if (st && foe && aim.n !== st.n) {
      const m = STRIKES[st.id];
      Object.assign(aim, { n: st.n, id: st.id, limb: (m.side === 'lead') === (f.lead === 1) ? 0 : 1, landed: null, block: 0, stepped: false });
      this.mark(foe, null, aim.at);
      aim.off.set(0, 0, 0);
    }
    if (!st) aim.n = -1;
    if (!st || !foe) {
      const k = Math.exp(-dt * 7);
      body.goX *= k;
      body.goZ *= k;
      aim.far *= k;
      this.carry(dt, 0);
      return;
    }
    const m = STRIKES[st.id];
    const fo = fight.fighters[f.who ? 0 : 1];
    aim.landed = st.landed;
    // their guard in the way: it's that it's going to end on
    const up = fo.block > 0.45 && (m.zone === 'head' ? !fo.low : fo.low);
    const block = st.landed ? st.landed === 'blocked' || st.landed === 'checked' : up;
    aim.block += ((block ? 1 : 0) - aim.block) * (1 - Math.exp(-dt * (st.landed ? 60 : 22)));
    // off the line of it already: it goes where they were
    const gone = (fo.act === 'slip' || fo.act === 'duck' || fo.act === 'pull') && m.zone === 'head';
    if (!(gone && st.landed !== 'clean') && st.landed !== 'slipped' && st.landed !== 'missed') {
      this.mark(foe, st.landed, t1);
      aim.at.lerp(t1, st.landed ? 1 - Math.exp(-dt * 70) : 1);
    }
    // how far that is from where the shoulder, or the hip, is going to be; and how far this one's meant to be at from there
    if (st.t < m.hit) {
      const at = this.whereAt(m.hit);
      const L = m.limb === 'hand' ? body.upper + body.fore : body.thigh + body.shin * (st.id === 'teep' || m.path === 'spin' ? 1 : DOWN_SHIN[m.zone]);
      const best = L * (m.path === 'straight' || m.path === 'spin' ? 0.97 : m.path === 'over' ? 0.92 : m.limb === 'leg' ? 0.95 : m.path === 'up' ? 0.74 : 0.8);
      const [x, y, z] = [aim.at.x - at.x, aim.at.y - at.y, aim.at.z - at.z];
      const flat = Math.hypot(x, z) || 1;
      const go = clamp(flat - Math.sqrt(Math.max(0.01, best * best - y * y)), -0.12, FURTHEST);
      const k = aim.far === 0 && st.t < dt * 1.5 ? 1 : 1 - Math.exp(-dt * 24);
      aim.far += (go - aim.far) * k;
      aim.ux = x / flat;
      aim.uz = z / flat;
      body.goX = aim.ux * aim.far;
      body.goZ = aim.uz * aim.far;
      // a kick's stepped into: the other foot goes first
      if (m.limb === 'leg' && !aim.stepped && st.t < m.hit * 0.3) {
        aim.stepped = true;
        const stood = (aim.limb ? 0 : 1) as 0 | 1;
        if (body.feet[stood].k >= 1) body.stepNow(stood, m.hit * 0.4);
      }
    } else {
      const k = Math.exp(-dt * (4.2 / (m.end - m.hit)) * smooth(0, 0.12, st.t - m.hit));
      body.goX *= k;
      body.goZ *= k;
    }
    this.carry(dt, smooth(0, m.hit * 0.94, st.t));
  }
  /** Their weight after their feet */
  private carry(dt: number, much: number) {
    const { body } = this;
    const k = 1 - Math.exp(-dt * 14);
    const [x, z] = [body.goX, body.goZ];
    if (much > 0 && much < 1) {
      body.carryX += (x * much - body.carryX) * (1 - Math.exp(-dt * 60));
      body.carryZ += (z * much - body.carryZ) * (1 - Math.exp(-dt * 60));
    } else {
      body.carryX += (x - body.carryX) * (much >= 1 ? 1 - Math.exp(-dt * 60) : k);
      body.carryZ += (z - body.carryZ) * (much >= 1 ? 1 - Math.exp(-dt * 60) : k);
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
      const leg = kicked(b, body, theirs);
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
      to.lerp(t2, landed === 'blocked' || landed === 'checked' ? Math.max(aim.block, 0.999) : aim.block);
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

  /** The arms and the legs, everybody being where they are by now; and whatever's being thrown, onto who it's at */
  land(f: Fighter, foe: Actor | null) {
    const { body, aim, then, now } = this;
    if (this.doll) return;
    body.solve();
    const st = f.act === 'strike' && f.strike && !f.strike.feint ? f.strike : null;
    if (!st || !foe || aim.n !== st.n) return;
    const m = STRIKES[st.id];
    const t = this.heldBack(f);
    const landed = st.landed === 'clean' || st.landed === 'blocked' || st.landed === 'checked';
    const past = st.t - m.hit;
    const hold = st.landed ? this.stays(m.limb, st.landed) : 0;
    const much = past < 0 ? smooth(m.hit * 0.2, m.hit, st.t) : landed ? 1 - smooth(hold, hold + Math.max(0.1, (m.end - m.hit) * 0.42), past) : 1 - smooth(0.02, (m.end - m.hit) * 0.7, past);
    if (much <= 0) return;
    then.set(GUARD);
    strikeAt(aim.id, m.hit, then);
    now.set(GUARD);
    strikeAt(aim.id, t, now);
    const i = aim.limb;
    const lead = body.isLead(i);
    if (m.limb === 'hand') {
      const k = lead ? C.LX : C.RX;
      body.handAt(i, t1, t2);
      if (past < 0) {
        // where it's going to be, from where it is and how much more there is of it drawn
        t3.set((then[k] - now[k]) * body.lead, then[k + 1] - now[k + 1], then[k + 2] - now[k + 2]).multiplyScalar(body.arm);
        t3.applyAxisAngle(UP, body.yaw + body.lead * body.at[C.Turn]).add(t1);
        if (m.path === 'spin') {
          // (it's coming round with them: from wherever it is, and all of the way there at the end)
          t3.copy(t1);
        }
        aim.off.subVectors(aim.at, t3);
        t1.addScaledVector(aim.off, much);
      } else if (landed) t1.lerp(aim.at, much);
      else t1.addScaledVector(aim.off, much);
      body.shoulderBack(i);
      body.reach(i, t1, t2);
    } else {
      const c = lead ? C.FAir : C.BAir;
      const air = body.at[c];
      body.foot(i, t1, t2);
      t3.set((then[c + 1] - now[c + 1]) * body.lead, then[c + 2] - now[c + 2], then[c + 3] - now[c + 3]).multiplyScalar(body.leg);
      t3.applyAxisAngle(UP, body.yaw).add(t1);
      if (past < 0 || landed) {
        const from = past < 0 ? t3 : t1;
        t4.copy(from);
        for (let n = 0; n < 4; n++) {
          body.stretch(i, t4, t2, air);
          // (the ankle that has what they're hitting with on it)
          this.tip(false, i, side);
          t4.x += aim.at.x - side.x;
          t4.y += aim.at.y - side.y;
          t4.z += aim.at.z - side.z;
        }
        aim.off.subVectors(t4, from);
        if (past < 0) t1.addScaledVector(aim.off, much);
        else t1.lerp(t4, much);
      } else t1.addScaledVector(aim.off, much);
      if (t1.y < 0.07) t1.y = 0.07;
      body.stretch(i, t1, t2, air);
    }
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
    return to.lerpVectors(body.knee[i], body.ankle[i], DOWN_SHIN[m.zone]);
  }

  /** Off their feet: limp from however they were, and the blow still in them */
  private fall(f: Fighter, dt: number, foe: Actor | null) {
    const { body } = this;
    const floored = f.act === 'down' || f.act === 'out';
    if (!floored) {
      if (this.doll && f.act !== 'rise') this.doll = null;
      if (this.doll && f.t > 0.5) this.doll = null;
      return;
    }
    if (!this.doll) {
      body.write();
      body.unhunch();
      const d = (this.doll = letGo(body.build(), 1, stanceOfRig(body.rig), body.vx * 0.5, 0, body.vz * 0.5, this.seed % 1));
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
      stanceOf(d, this.lying);
    }
    const d = this.doll;
    if (dt > 0) stepRagdoll(d, dt, ring);
    stanceOf(d, this.lying);
    const l = lyingOf(d);
    this.layYaw = Math.atan2(l.hx, l.hz);
    // (still enough to say where; and the way they'll be facing once they're up is at the other one)
    if (f.lay || d.settled || (d.grounded && f.t > 0.95)) {
      const [x, z] = keepIn(this.lying.x, this.lying.z, 0.5);
      const o = fight.fighters[f.who ? 0 : 1];
      if (!f.lay || Math.hypot(f.lay.x - x, f.lay.z - z) > 0.04) f.lay = { x, z, yaw: Math.atan2(o.x - x, o.z - z) };
      else f.lay.yaw = Math.atan2(o.x - x, o.z - z);
    }
  }

  /** Onto their rig, however they are */
  write(f: Fighter) {
    const { body } = this;
    if (!this.doll) {
      body.write();
      return;
    }
    // some of how they lie, and some of what they're making of it
    let k = 1;
    if (f.act === 'rise') k = 1 - smooth(0, 0.5, f.t);
    else if (f.act === 'down') k = 1 - 0.55 * smooth(0.25, 1, f.rising) * (this.doll.settled ? 1 : 0);
    if (k < 1) body.solve();
    body.write();
    body.unhunch();
    lieRig(body.rig, this.lying, k);
    body.seatSpine();
    body.readBack();
    if (k < 1) body.clear();
  }
}

/** The two of them: each thinks, and then lands what they're landing on where the other one's got to */
export function drawPair(actors: readonly [Actor, Actor], dt: number) {
  const [a, b] = fight.fighters;
  actors[0].think(a, dt, actors[1]);
  actors[1].think(b, dt, actors[0]);
  // (arms and legs where they'd be, both of them, before either's put anywhere on the other; and whoever's hitting goes last)
  actors[0].body.solve();
  actors[1].body.solve();
  for (const i of a.act === 'strike' && b.act !== 'strike' ? [1, 0] : [0, 1]) actors[i].land(fight.fighters[i], actors[i ? 0 : 1]);
  actors[0].write(a);
  actors[1].write(b);
}

const UP = new THREE.Vector3(0, 1, 0);
const keep: Pose = new Float64Array(CHANNELS);

/** Which side of them a kick to the legs came in on (1 their left): the leg that's nearer the kicker */
function foeSide(a: Actor, e: FightEvent): 1 | -1 {
  if (e.kind === 'land' && fight.fighters[e.on]) return fight.fighters[e.on].lead;
  return a.body.lead;
}
/** The leg a kick at the legs meets: the one in front, unless it's gone round behind them */
function kicked(b: Body, from: Body, _theirs: number): 0 | 1 {
  const near = (i: 0 | 1) => Math.hypot((b.hip[i].x + b.knee[i].x) / 2 - from.x, (b.hip[i].z + b.knee[i].z) / 2 - from.z);
  return near(0) < near(1) ? 0 : 1;
}
