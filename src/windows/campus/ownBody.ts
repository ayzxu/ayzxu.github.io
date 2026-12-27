/* ownBody — you, from your own eyes, on foot: all of you but your head
   (humans.ts bodyOf), under the view, so that a look down is at your chest
   and your legs and your feet on the ground.

   Eyes aren't where a neck is. They're out in front of it and up from it,
   and looking down swings them forward over your chest (eyesFrom): which is
   why you see your shoes, and not down the inside of your collar. So the view
   goes there, and you're stood with your neck where that has it, whatever the
   pose has done with it (hold). None of you is ever nearer to the view than
   there's room for, and nothing has to be cut away.

   And feet stay where they're put. Turning on the spot, the rest of you goes
   round over them until it's far enough that they step after it; going
   sideways or back, the legs go that way, and you go on looking ahead (stepStance). */

import * as THREE from 'three';
import type { Rig } from './runner';

/** How high a neck is, stood up (m), and how far in front of it and above it your eyes are */
const NECK = 1.49;
const OUT = 0.1;
const UP = 0.17;
/** How much of a look up or down is the neck's (the eyes do the rest) */
const BOWED = 0.66;
const STOOP = 0.14;
/** As far down as you can look, on foot (rad) */
export const DOWN = -1.45;

/** Where your eyes are, looking `pitch` up (+) or down, from the spot you're stood on: how far ahead, how high (m) */
export function eyesFrom(pitch: number, to: { ahead: number; up: number }) {
  const a = pitch * BOWED;
  // (and right down, your back bends with it: out past whatever you've got on, to your feet)
  const k = Math.max(0, Math.min(1, (-pitch - 0.45) / 0.9));
  to.ahead = OUT * Math.cos(a) - UP * Math.sin(a) + STOOP * k * k * (3 - 2 * k);
  to.up = NECK + UP * Math.cos(a) + OUT * Math.sin(a);
  return to;
}

/** How near to the view there may be some of you (m): with your hands up in front of you, or one of them right `up` past you, or looking down at yourself */
export const nearYou = (pitch: number, hands: boolean, up = false) => (up ? 0.06 : pitch < -0.75 ? 0.07 : pitch < -0.15 ? 0.1 : hands ? 0.13 : 0.16);

/* --- Your legs, and the way you're going ----------------------------------------------- */

export type Stance = {
  /** how far round from the way you're facing your legs are (rad, + to the left), and how fast that's changing */
  turn: number;
  rate: number;
  /** going backwards */
  back: boolean;
  /** which way you were facing */
  facing: number;
  /** stepping round on the spot: how far through (0 … 1; none, −1), where from and to, and which foot's first */
  step: number;
  from: number;
  to: number;
  first: 0 | 1;
  fresh: boolean;
};
export const newStance = (): Stance => ({ turn: 0, rate: 0, back: false, facing: 0, step: -1, from: 0, to: 0, first: 0, fresh: true });

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** As far as you turn over your feet before they come after you, and how long that takes them (rad, s) */
const TWIST = 0.7;
const SHUFFLE = 0.36;
/** The furthest round the legs go from the rest of you, going sideways (rad) */
const ASTRIDE = 1.2;

/** On by dt: facing that way, going (vx, vz). `off`: nothing to do with the ground (or your legs are somebody else's: a fight's) */
export function stepStance(st: Stance, facing: number, vx: number, vz: number, off: boolean, dt: number) {
  const by = st.fresh ? 0 : wrap(facing - st.facing);
  st.facing = facing;
  st.fresh = false;
  const going = Math.hypot(vx, vz) > 0.35;
  if (off || going) {
    st.step = -1;
    let want = 0;
    if (!off) {
      const way = wrap(Math.atan2(-vx, -vz) - facing);
      // (which it is, forward or back, isn't changed for a hair either side of square)
      if (Math.abs(way) > 1.92) st.back = true;
      else if (Math.abs(way) < 1.4) st.back = false;
      want = Math.max(-ASTRIDE, Math.min(ASTRIDE, st.back ? wrap(way + Math.PI) : way));
    } else st.back = false;
    // (a spring that gets there without going past)
    const k = off ? 14 : 13;
    st.rate += (k * k * (want - st.turn) - 2 * k * st.rate) * Math.min(dt, 0.03);
    st.turn += st.rate * dt;
    return st;
  }
  st.back = false;
  st.rate = 0;
  // stood still: the feet stay, however you turn
  st.turn -= by;
  if (st.step < 0 && Math.abs(st.turn) > TWIST) Object.assign(st, { step: 0, from: st.turn, first: st.turn > 0 ? 1 : 0 });
  if (st.step >= 0) {
    // (quicker, spun right round: they're never left behind you)
    const hurry = 1 + 3 * Math.max(0, Math.abs(st.turn) - TWIST - 0.1);
    st.from -= by;
    st.step = Math.min(1, st.step + (dt / SHUFFLE) * hurry);
    st.turn = st.from * (1 - st.step * st.step * (3 - 2 * st.step));
    if (st.step >= 1) st.step = -1;
  }
  // (nor further round than a body goes)
  const over = Math.abs(st.turn) - 1.15;
  if (over > 0) {
    st.turn -= Math.sign(st.turn) * over;
    st.from = Math.sign(st.from || st.turn) * Math.min(Math.abs(st.from), 1.15 / Math.max(0.05, 1 - st.step * st.step * (3 - 2 * st.step)));
  }
  return st;
}

/** Your legs, that far round under you (after the walk's been posed, on a root that's turned half of it): one foot up, then the other, stepping round */
export function standAstride(rig: Rig, st: Stance) {
  rig.pelvis.rotation.y += st.turn * 0.5;
  if (st.step < 0) return;
  for (const i of [0, 1] as const) {
    const t = (st.step - (i === st.first ? 0.02 : 0.42)) / 0.56;
    if (t <= 0 || t >= 1) continue;
    const up = Math.sin(Math.PI * t) ** 2 * 0.34;
    rig.hip[i].rotation.x -= up;
    rig.knee[i].rotation.x += up * 1.9;
    rig.ankle[i].rotation.x -= up * 0.5;
  }
}
/** How much of the way round the legs are that the rest of you goes with them */
export const WITH = 0.5;

/* --- Under the view ----------------------------------------------------------------------- */

const at = new THREE.Vector3();
const was = new THREE.Vector3();
let lean = 0;

/**
 * Stand the figure where its neck's right for your eyes: `eye` the view,
 * `ahead` how far its eyes are in front of its neck, looking that way
 * (`yaw`). Straightened up a bit, since it's your view that's level. Undone by letGo.
 */
export function hold(rig: Rig, eye: THREE.Vector3, yaw: number, ahead: number) {
  was.copy(rig.root.position);
  lean = rig.spine.rotation.x;
  rig.spine.rotation.x = Math.min(lean, 0.05 + 0.35 * Math.max(0, lean));
  rig.root.updateMatrixWorld(true);
  rig.neck.getWorldPosition(at);
  rig.root.position.x += eye.x + Math.sin(yaw) * ahead - at.x;
  rig.root.position.z += eye.z + Math.cos(yaw) * ahead - at.z;
  // (never so tall that your shoulders are in your eyes)
  rig.root.position.y += Math.min(0, eye.y - LOWER - at.y);
  rig.root.updateMatrixWorld(true);
}
const LOWER = 0.05;
export function letGo(rig: Rig) {
  rig.root.position.copy(was);
  rig.spine.rotation.x = lean;
  rig.root.updateMatrixWorld(true);
}
