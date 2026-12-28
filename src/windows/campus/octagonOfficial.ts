/* octagonOfficial — the referee, as they're drawn: the same body as the fighters' (octagonBody.ts), in a black shirt, doing what
   the fight says a referee's to be doing (octagonState.ts's `ref`). */

import * as THREE from 'three';
import { Body } from './octagonBody';
import type { Actor } from './octagonActor';
import { C, EASY, mix, smooth, type Part, type Pose } from './octagonPose';
import { fight, type RefPose } from './octagonState';
import type { FigureRest, Rig } from './runner';

const TAU = Math.PI * 2;

/** Bent in to see, the hands ready to go between them */
const READY: Part = {
  [C.PD]: 0.1, [C.PZ]: -0.05, [C.PPitch]: 0.12, [C.CPitch]: 0.3, [C.HPitch]: 0.12,
  [C.LX]: 0.24, [C.LY]: -0.34, [C.LZ]: 0.24, [C.LEx]: 0.8, [C.LEy]: -0.6, [C.LEz]: -0.6, [C.RX]: -0.24, [C.RY]: -0.34, [C.RZ]: 0.24, [C.REx]: -0.8, [C.REy]: -0.6, [C.REz]: -0.6,
  [C.FX]: 0.19, [C.FZ]: 0.12, [C.BX]: -0.19, [C.BZ]: -0.1, [C.FYaw]: 0.15, [C.BYaw]: -0.35,
};
/** A hand held out at each of them */
const APART: Part = {
  [C.PD]: 0.07, [C.CPitch]: 0.1,
  [C.LX]: 0.58, [C.LY]: -0.1, [C.LZ]: 0.2, [C.LEx]: 0.4, [C.LEy]: -1, [C.LEz]: -0.3, [C.RX]: -0.58, [C.RY]: -0.1, [C.RZ]: 0.2, [C.REx]: -0.4, [C.REy]: -1, [C.REz]: -0.3,
  [C.FX]: 0.2, [C.BX]: -0.2,
};
/** An arm up, and down between them */
const UP_TOP: Part = { [C.LX]: 0.14, [C.LY]: 0.5, [C.LZ]: 0.2, [C.LEx]: 0.8, [C.LEy]: 0, [C.LEz]: 0.4, [C.CPitch]: -0.04, [C.CYaw]: -0.12 };
const CHOPPED: Part = { [C.LX]: 0.06, [C.LY]: -0.24, [C.LZ]: 0.56, [C.LEx]: 0.6, [C.LEy]: -0.8, [C.LEz]: 0, [C.CPitch]: 0.24, [C.CYaw]: -0.4, [C.PD]: 0.09, [C.BZ]: -0.25, [C.FZ]: 0.2 };
/** Over them, an arm going */
const COUNT_UP: Part = { [C.PD]: 0.1, [C.CPitch]: 0.42, [C.HPitch]: 0.35, [C.LX]: 0.2, [C.LY]: 0.34, [C.LZ]: 0.3, [C.LEx]: 0.8, [C.LEy]: -0.2, [C.LEz]: 0, [C.RX]: -0.22, [C.RY]: -0.42, [C.RZ]: 0.22, [C.FZ]: 0.18, [C.BZ]: -0.22 };
const COUNT_DOWN: Part = { ...COUNT_UP, [C.CPitch]: 0.52, [C.LX]: 0.1, [C.LY]: -0.2, [C.LZ]: 0.56 };
/** That's it: both arms crossed over the head, and out */
const CROSSED: Part = { [C.CPitch]: 0.02, [C.LX]: -0.1, [C.LY]: 0.4, [C.LZ]: 0.24, [C.LEx]: 1, [C.LEy]: 0, [C.LEz]: 0.2, [C.RX]: 0.1, [C.RY]: 0.42, [C.RZ]: 0.2, [C.REx]: -1, [C.REy]: 0, [C.REz]: 0.2, [C.FX]: 0.18, [C.BX]: -0.18 };
const OUTSIDE: Part = { ...CROSSED, [C.LX]: 0.46, [C.LY]: 0.3, [C.LZ]: 0.16, [C.RX]: -0.46, [C.RY]: 0.3, [C.RZ]: 0.14 };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const at = new THREE.Vector3();
const out = new THREE.Vector3();

export class Official {
  readonly body: Body;
  private readonly want: Pose = Float64Array.from(EASY);
  private clock = 0;
  private was: RefPose | '' = '';
  private started = false;
  private held = 0;
  private readonly frame = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0 };

  constructor(rig: Rig, rest: FigureRest) {
    this.body = new Body(rig, rest);
    this.body.closed = 0;
  }
  reset() {
    this.started = false;
    this.held = 0;
  }

  step(ref: (typeof fight)['ref'], dt: number, actors: readonly [Actor, Actor]) {
    const { body, want, frame } = this;
    this.clock += dt;
    const s = (hz: number, on = 0) => Math.sin(TAU * hz * this.clock + on);
    if (!this.started || Math.hypot(ref.x - frame.x, ref.z - frame.z) > 1.5) {
      Object.assign(frame, { x: ref.x, z: ref.z, yaw: ref.yaw, vx: 0, vz: 0, w: 0 });
      this.started = false;
    } else if (dt > 0) {
      const w = 12;
      const e = Math.exp(-w * dt);
      for (const [k, v, to] of [['x', 'vx', ref.x], ['z', 'vz', ref.z]] as const) {
        const off = frame[k] - to;
        const j = frame[v] + w * off;
        frame[k] = to + (off + j * dt) * e;
        frame[v] = (frame[v] - w * j * dt) * e;
      }
      const off = wrap(frame.yaw - ref.yaw);
      const j = frame.w + w * off;
      frame.yaw = ref.yaw + (off + j * dt) * e;
      frame.w = (frame.w - w * j * dt) * e;
    }

    want.set(EASY);
    const { pose, t } = ref;
    const go = Math.hypot(frame.vx, frame.vz);
    const busy = fight.phase === 'fight' || fight.phase === 'count' || fight.phase === 'stopped' || fight.phase === 'replay';
    if (pose === 'watch') mix(want, READY, busy ? 1 : 0.15);
    else if (pose === 'part') mix(want, APART, 1);
    else if (pose === 'start') {
      mix(want, READY, 0.4);
      mix(want, UP_TOP, smooth(0, 0.3, t) * (1 - smooth(0.42, 0.6, t)));
      mix(want, CHOPPED, smooth(0.42, 0.6, t) * (1 - smooth(0.9, 1.5, t)));
    } else if (pose === 'count') {
      // (down on each of them)
      const k = Math.cos((t * TAU) / 0.92) * 0.5 + 0.5;
      mix(want, COUNT_UP, 1);
      mix(want, COUNT_DOWN, k * k * (3 - 2 * k));
    } else if (pose === 'wave') {
      mix(want, READY, 0.5 * smooth(2.4, 3, t));
      const on = smooth(0, 0.25, t) * (1 - smooth(2, 2.6, t));
      const k = 0.5 - 0.5 * Math.cos(TAU * 1.25 * t);
      mix(want, CROSSED, on);
      mix(want, OUTSIDE, on * k);
    }
    want[C.CPitch] += 0.012 * s(0.3);
    want[C.PX] += 0.012 * s(0.21);
    want[C.HYaw] += 0.05 * s(0.17);
    if (go > 0.4) {
      // (the arms with the other leg)
      const k = smooth(0.4, 1.4, go) * (pose === 'watch' ? 1 : 0.4);
      const [a, b] = body.feet;
      const ahead = (a.x - b.x) * Math.sin(frame.yaw) + (a.z - b.z) * Math.cos(frame.yaw);
      want[C.LZ] -= k * ahead * 0.5;
      want[C.RZ] += k * ahead * 0.5;
      want[C.PD] += 0.03 * k;
    }
    if (pose !== this.was) {
      if (this.started) body.turnTo(pose === 'start' || pose === 'wave' ? 0.25 : 0.45);
      this.was = pose;
    }
    if (!this.started) {
      this.started = true;
      body.place(frame.x, frame.z, frame.yaw, 1, want);
    }
    Object.assign(body, { x: frame.x, z: frame.z, yaw: frame.yaw, vx: frame.vx, vz: frame.vz });
    body.pose(want, dt);
    body.trunk();
    if (dt > 0) body.walk(dt);
    body.trunk();
    body.settle(dt);
    body.solve();
    // whoever's won, by the wrist, and up with it
    const w = pose === 'raise' && fight.winner !== null ? actors[fight.winner].body : null;
    this.held += ((w ? 1 : 0) - this.held) * (1 - Math.exp(-dt * 5));
    if (w && this.held > 0.01) {
      const mine = fight.winner === 0 ? 1 : 0;
      const theirs = mine ? 0 : 1;
      body.handAt(mine, at, out);
      out.lerpVectors(w.elbow[theirs], w.fist[theirs], 0.68);
      at.lerp(out, smooth(0, 0.9, this.held));
      out.set(mine ? -0.6 : 0.6, -0.8, 0.3);
      body.shoulderBack(mine);
      body.reach(mine, at, out);
    }
    body.write();
  }
}
