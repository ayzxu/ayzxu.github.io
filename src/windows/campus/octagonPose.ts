/* octagonPose — how a kickboxer holds themselves, and how each blow goes: as numbers against the clock.

   Everything's from where they stand, the way they face: `x` to the side of the foot that's in front, `y` up, `z` ahead,
   in metres for somebody 1.77 m tall. So there's the one drawing of a jab, whichever foot they lead with (octagonBody.ts turns
   it over for a southpaw, and shrinks it for somebody smaller).

   A body's `CHANNELS` numbers: where the hips are and how the hips, the chest and the head are turned and tipped; where each fist is, from
   the bottom of the neck, and which way the elbow's out; which way each foot points and how far its heel's up; and, for a leg that's off the
   ground, where its ankle is from its hip and which way the knee's out. A blow's a few drawings of that
   (`STRIKE_KEYS`), with a smooth curve through them. octagonBody.ts puts the end of it on whoever it's for.

   Turns are in radians: + round to the side of the front foot, tipped + ahead, and + over to the front foot's side. */

import baked from './octagonClips.json';
import { STRIKES, type StrikeId } from './octagonMoves';

export const enum C {
  /** all of them above the feet, round and round (a spin) */
  Turn,
  /** the middle of the hips: to the side, down from stood straight, ahead */
  PX, PD, PZ,
  /** the hips, the chest and the head: round, ahead, over */
  PYaw, PPitch, PRoll,
  CYaw, CPitch, CRoll,
  HYaw, HPitch, HRoll,
  /** the front hand's knuckles from the bottom of the neck; which way that elbow's out; how far the forearm's rolled; the shoulder up */
  LX, LY, LZ, LEx, LEy, LEz, LRoll, LUp,
  /** and the back one's */
  RX, RY, RZ, REx, REy, REz, RRoll, RUp,
  /** the front foot: where it's stood, round, its heel up, its knee out; how much it's off the ground, and then the ankle from the
      hip, which way the knee points, and the toes pointed */
  FX, FZ, FYaw, FHeel, FKnee, FAir, FAx, FAy, FAz, FKx, FKy, FKz, FToe,
  /** and the back one */
  BX, BZ, BYaw, BHeel, BKnee, BAir, BAx, BAy, BAz, BKx, BKy, BKz, BToe,
}
export const CHANNELS = 55;
/** What goes all the way round and is back where it started */
export const ROUND: readonly C[] = [C.Turn, C.PYaw, C.CYaw, C.HYaw, C.FYaw, C.BYaw];

export type Pose = Float64Array;
export type Part = Partial<Record<C, number>>;

const over = (base: Pose, p: Part): Pose => {
  const out = Float64Array.from(base);
  for (const k in p) out[+k] = p[+k as C]!;
  return out;
};

/** On guard: side on, the weight on the balls of the feet, the chin down behind the front shoulder and both hands up */
export const GUARD: Pose = over(new Float64Array(CHANNELS), {
  [C.PD]: 0.07, [C.PZ]: -0.02, [C.PYaw]: -0.6, [C.PPitch]: 0.05,
  [C.CYaw]: -0.74, [C.CPitch]: 0.17,
  [C.HYaw]: -0.08, [C.HPitch]: 0.2,
  [C.LX]: 0.1, [C.LY]: 0.02, [C.LZ]: 0.4, [C.LEx]: 0.5, [C.LEy]: -1, [C.LEz]: -0.1, [C.LRoll]: 0.25, [C.LUp]: 0.012,
  [C.RX]: -0.055, [C.RY]: 0.05, [C.RZ]: 0.2, [C.REx]: -0.5, [C.REy]: -1, [C.REz]: 0.05, [C.RRoll]: 0.15, [C.RUp]: 0.012,
  [C.FX]: 0.1, [C.FZ]: 0.23, [C.FYaw]: -0.28, [C.FHeel]: 0.08, [C.FAy]: -0.8, [C.FKz]: 1, [C.FToe]: 0.35,
  [C.BX]: -0.13, [C.BZ]: -0.26, [C.BYaw]: -0.92, [C.BHeel]: 0.28, [C.BAy]: -0.8, [C.BKz]: 1, [C.BToe]: 0.35,
});

/** Both gloves up to the brow and the elbows in: a shell */
export const SHELL: Pose = over(GUARD, {
  [C.PD]: 0.105, [C.CPitch]: 0.27, [C.HPitch]: 0.34,
  [C.LX]: 0.085, [C.LY]: 0.115, [C.LZ]: 0.23, [C.LEx]: 0.1, [C.LEy]: -1, [C.LEz]: 0.35, [C.LRoll]: 0.3, [C.LUp]: 0.03,
  [C.RX]: -0.085, [C.RY]: 0.105, [C.RZ]: 0.2, [C.REx]: -0.1, [C.REy]: -1, [C.REz]: 0.35, [C.RRoll]: 0.3, [C.RUp]: 0.03,
});
/** and down behind it: the elbows on the ribs */
export const LOW: Pose = over(GUARD, {
  [C.PD]: 0.15, [C.CPitch]: 0.32, [C.HPitch]: 0.28,
  [C.LX]: 0.1, [C.LY]: -0.1, [C.LZ]: 0.25, [C.LEx]: 0.25, [C.LEy]: -1, [C.LEz]: 0.05, [C.LUp]: 0.025,
  [C.RX]: -0.1, [C.RY]: -0.08, [C.RZ]: 0.22, [C.REx]: -0.25, [C.REy]: -1, [C.REz]: 0.05, [C.RUp]: 0.025,
});
/** The front leg up in the way of a kick at it: the knee out over it, the shin toward them */
export const CHECK: Part = {
  [C.PX]: -0.07, [C.PZ]: -0.13, [C.PD]: 0.05, [C.PRoll]: -0.1, [C.CPitch]: 0.1,
  [C.FAir]: 1, [C.FAx]: 0.13, [C.FAy]: -0.42, [C.FAz]: 0.2, [C.FKx]: 0.55, [C.FKy]: 0.7, [C.FKz]: 0.6, [C.FToe]: -0.1, [C.BHeel]: 0.12,
};

/** The head off the line to the front foot's side, and to the back one's */
export const SLIP_FRONT: Part = {
  [C.PX]: 0.07, [C.PD]: 0.17, [C.PZ]: 0.04, [C.PYaw]: -0.86, [C.CYaw]: -1.12, [C.CPitch]: 0.3, [C.CRoll]: 0.4, [C.HRoll]: 0.24, [C.HPitch]: 0.12,
  [C.LX]: 0.02, [C.LY]: 0.03, [C.LZ]: 0.26, [C.RX]: -0.1, [C.RY]: 0.05, [C.RZ]: 0.17, [C.BHeel]: 0.42,
};
export const SLIP_BACK: Part = {
  [C.PX]: -0.08, [C.PD]: 0.17, [C.PZ]: 0, [C.PYaw]: -0.22, [C.CYaw]: -0.16, [C.CPitch]: 0.3, [C.CRoll]: -0.4, [C.HRoll]: -0.24, [C.HPitch]: 0.12,
  [C.LX]: 0.12, [C.LY]: 0.04, [C.LZ]: 0.24, [C.RX]: -0.02, [C.RY]: 0.03, [C.RZ]: 0.2, [C.BHeel]: 0.36, [C.BYaw]: -0.5,
};
/** Under it: from the legs, not the back */
export const DUCK: Part = {
  [C.PD]: 0.36, [C.PZ]: -0.04, [C.PPitch]: 0.2, [C.CPitch]: 0.52, [C.HPitch]: -0.06, [C.BHeel]: 0.62, [C.FHeel]: 0.12,
  [C.LX]: 0.085, [C.LY]: 0.09, [C.LZ]: 0.22, [C.LEz]: 0.2, [C.RX]: -0.085, [C.RY]: 0.09, [C.RZ]: 0.19, [C.REz]: 0.2, [C.LUp]: 0.025, [C.RUp]: 0.025,
};
/** Back out of range, the weight all on the back foot */
export const PULL: Part = {
  [C.PD]: 0.13, [C.PZ]: -0.19, [C.PPitch]: -0.06, [C.CPitch]: -0.24, [C.HPitch]: 0.3, [C.CYaw]: -0.92,
  [C.LX]: 0.08, [C.LY]: -0.04, [C.LZ]: 0.36, [C.RX]: -0.05, [C.RY]: 0.04, [C.RZ]: 0.17, [C.FHeel]: 0.02, [C.BHeel]: 0.14,
};

/** Bent double round one in the body, the elbow clamped to where it went in */
export const FOLDED_OVER: Part = {
  [C.PD]: 0.17, [C.PZ]: -0.12, [C.PPitch]: 0.24, [C.CPitch]: 0.74, [C.CYaw]: -0.5, [C.CRoll]: -0.16, [C.HPitch]: 0.5, [C.HRoll]: -0.12,
  [C.LX]: 0.12, [C.LY]: -0.06, [C.LZ]: 0.24, [C.LEx]: 0.3, [C.RX]: -0.06, [C.RY]: -0.27, [C.RZ]: 0.14, [C.REx]: -1, [C.REy]: -0.7, [C.REz]: -0.5, [C.BHeel]: 0.3,
};
/** Hands that have forgotten to be up, on legs that aren't sure */
export const ROCKED: Part = {
  [C.PD]: 0.14, [C.CPitch]: 0.14, [C.CYaw]: -0.42, [C.PYaw]: -0.36, [C.HPitch]: 0.44,
  [C.LX]: 0.2, [C.LY]: -0.31, [C.LZ]: 0.29, [C.LEx]: 0.8, [C.RX]: -0.18, [C.RY]: -0.27, [C.RZ]: 0.24, [C.REx]: -0.8, [C.FX]: 0.17, [C.BX]: -0.2,
};
/** Blown: hands sinking, shoulders going up and down */
export const SPENT: Part = {
  [C.PD]: 0.1, [C.CPitch]: 0.3, [C.HPitch]: 0.3, [C.LX]: 0.13, [C.LY]: -0.17, [C.LZ]: 0.34, [C.RX]: -0.11, [C.RY]: -0.13, [C.RZ]: 0.23,
};

/** Stood easy: square on, the hands down */
export const EASY: Pose = over(GUARD, {
  [C.PD]: 0.025, [C.PZ]: 0, [C.PYaw]: 0, [C.PPitch]: 0, [C.CYaw]: 0, [C.CPitch]: 0.03, [C.HYaw]: 0, [C.HPitch]: 0.06,
  [C.LX]: 0.28, [C.LY]: -0.655, [C.LZ]: 0.11, [C.LEx]: 0.6, [C.LEy]: -0.1, [C.LEz]: -1, [C.LRoll]: 0, [C.LUp]: 0,
  [C.RX]: -0.28, [C.RY]: -0.655, [C.RZ]: 0.11, [C.REx]: -0.6, [C.REy]: -0.1, [C.REz]: -1, [C.RRoll]: 0, [C.RUp]: 0,
  [C.FX]: 0.12, [C.FZ]: 0.02, [C.FYaw]: 0.22, [C.FHeel]: 0, [C.BX]: -0.12, [C.BZ]: -0.02, [C.BYaw]: -0.22, [C.BHeel]: 0,
});
/** Both arms up */
export const ARMS_UP: Part = {
  [C.CPitch]: -0.14, [C.HPitch]: -0.2,
  [C.LX]: 0.36, [C.LY]: 0.42, [C.LZ]: 0.02, [C.LEx]: 1, [C.LEy]: -0.3, [C.LEz]: 0, [C.LUp]: 0.05,
  [C.RX]: -0.36, [C.RY]: 0.42, [C.RZ]: 0.02, [C.REx]: -1, [C.REy]: -0.3, [C.REz]: 0, [C.RUp]: 0.05,
};
/** It's gone against them: the head down, the hands on the hips */
export const BEATEN: Part = {
  [C.PD]: 0.04, [C.CPitch]: 0.2, [C.HPitch]: 0.6,
  [C.LX]: 0.2, [C.LY]: -0.47, [C.LZ]: 0.05, [C.LEx]: 1, [C.LEy]: 0, [C.LEz]: -0.5, [C.RX]: -0.2, [C.RY]: -0.47, [C.RZ]: 0.05, [C.REx]: -1, [C.REy]: 0, [C.REz]: -0.5,
};
/** Down on the back knee, a hand on the canvas and an arm round what hurts */
export const KNEELING: Part = {
  [C.PD]: 0.47, [C.PZ]: -0.06, [C.PYaw]: -0.2, [C.PPitch]: 0.3, [C.CYaw]: -0.25, [C.CPitch]: 0.85, [C.HYaw]: 0, [C.HPitch]: 0.95,
  [C.LX]: 0.06, [C.LY]: -0.32, [C.LZ]: 0.12, [C.LEx]: 1, [C.LEy]: -0.4, [C.LEz]: -0.2, [C.RX]: -0.16, [C.RY]: -0.68, [C.RZ]: 0.2, [C.REx]: -1, [C.REy]: 0.2, [C.REz]: -0.4,
  [C.FX]: 0.13, [C.FZ]: 0.24, [C.FYaw]: 0.1, [C.FHeel]: 0, [C.BX]: -0.11, [C.BZ]: -0.44, [C.BYaw]: -0.1, [C.BHeel]: 1.15,
};
/** On the way up: on hands and knees; then a foot under them */
export const ALL_FOURS: Part = {
  [C.PD]: 0.52, [C.PZ]: -0.12, [C.PYaw]: 0, [C.PPitch]: 1.15, [C.CYaw]: 0, [C.CPitch]: 1.32, [C.HYaw]: 0, [C.HPitch]: 0.95,
  [C.LX]: 0.2, [C.LY]: -0.5, [C.LZ]: 0.12, [C.LEx]: 1, [C.LEy]: 0.1, [C.LEz]: -0.6, [C.RX]: -0.2, [C.RY]: -0.5, [C.RZ]: 0.12, [C.REx]: -1, [C.REy]: 0.1, [C.REz]: -0.6,
  [C.FX]: 0.12, [C.FZ]: -0.52, [C.FYaw]: 0, [C.FHeel]: 1.25, [C.BX]: -0.12, [C.BZ]: -0.52, [C.BYaw]: 0, [C.BHeel]: 1.25,
};
export const ONE_KNEE: Part = {
  [C.PD]: 0.45, [C.PZ]: -0.04, [C.PYaw]: -0.1, [C.PPitch]: 0.25, [C.CYaw]: -0.15, [C.CPitch]: 0.45, [C.HYaw]: 0, [C.HPitch]: 0.15,
  [C.LX]: 0.13, [C.LY]: -0.4, [C.LZ]: 0.22, [C.LEx]: 1, [C.LEy]: 0.1, [C.LEz]: -0.4, [C.RX]: -0.18, [C.RY]: -0.56, [C.RZ]: 0.18, [C.REx]: -1, [C.REy]: 0.1, [C.REz]: -0.5,
  [C.FX]: 0.12, [C.FZ]: 0.26, [C.FYaw]: 0.05, [C.FHeel]: 0, [C.BX]: -0.12, [C.BZ]: -0.4, [C.BYaw]: 0, [C.BHeel]: 1.1,
};
/** Up from their back: sat up with a hand behind them, the feet under their knees; and then over the feet, to stand */
export const SAT_UP: Part = {
  [C.PD]: 0.82, [C.PZ]: -0.1, [C.PYaw]: -0.25, [C.PPitch]: -0.42, [C.CYaw]: -0.5, [C.CPitch]: -0.02, [C.HYaw]: 0, [C.HPitch]: 0.3,
  [C.LX]: 0.16, [C.LY]: -0.12, [C.LZ]: 0.36, [C.LEx]: 0.8, [C.LEy]: -0.8, [C.LEz]: 0, [C.RX]: -0.3, [C.RY]: -0.58, [C.RZ]: -0.2, [C.REx]: -0.6, [C.REy]: 0, [C.REz]: -1,
  [C.FX]: 0.15, [C.FZ]: 0.4, [C.FYaw]: 0.1, [C.FHeel]: 0, [C.BX]: -0.15, [C.BZ]: 0.22, [C.BYaw]: -0.3, [C.BHeel]: 0.1,
};
export const CROUCHED: Part = {
  [C.PD]: 0.45, [C.PZ]: -0.03, [C.PYaw]: -0.4, [C.PPitch]: 0.3, [C.CYaw]: -0.5, [C.CPitch]: 0.5, [C.HYaw]: 0, [C.HPitch]: 0.12,
  [C.LX]: 0.14, [C.LY]: -0.3, [C.LZ]: 0.3, [C.LEx]: 1, [C.LEy]: -0.2, [C.LEz]: -0.4, [C.RX]: -0.16, [C.RY]: -0.32, [C.RZ]: 0.24, [C.REx]: -1, [C.REy]: -0.2, [C.REz]: -0.5,
  [C.FX]: 0.14, [C.FZ]: 0.22, [C.FYaw]: -0.1, [C.FHeel]: 0, [C.BX]: -0.14, [C.BZ]: -0.16, [C.BYaw]: -0.6, [C.BHeel]: 0.6,
};
/** On the stool: the elbows on the knees */
export const SAT: Part = {
  [C.PD]: 0.42, [C.PZ]: 0, [C.PPitch]: -0.05, [C.CPitch]: 0.42, [C.HPitch]: 0.28,
  [C.LX]: 0.2, [C.LY]: -0.5, [C.LZ]: 0.24, [C.LEx]: 1, [C.LEy]: 0.1, [C.LEz]: -0.3, [C.RX]: -0.2, [C.RY]: -0.5, [C.RZ]: 0.24, [C.REx]: -1, [C.REy]: 0.1, [C.REz]: -0.3,
  [C.FX]: 0.22, [C.FZ]: 0.42, [C.FYaw]: 0.35, [C.BX]: -0.22, [C.BZ]: 0.42, [C.BYaw]: -0.35,
};

/* --- The blows --------------------------------------------------------------------------------------------- */

/** One drawing of a blow: when (in parts: 0 it starts, 1 it lands, 2 they're back on guard), and what's different by then. What isn't
    said is wherever it was going between the drawings either side that do say */
type Key = [part: number, p: Part];

/** A place in the frame, seen from inside a spin that's got round to `turn` */
const spun = (turn: number, x: number, y: number, z: number, hand: 'L' | 'R'): Part => {
  const [s, c] = [Math.sin(-turn), Math.cos(-turn)];
  const [px, pz] = [x * c + z * s, -x * s + z * c];
  return hand === 'L' ? { [C.LX]: px, [C.LY]: y, [C.LZ]: pz } : { [C.RX]: px, [C.RY]: y, [C.RZ]: pz };
};

/** The other hand, home */
const HOME_BACK: Part = { [C.RX]: -0.06, [C.RY]: 0.065, [C.RZ]: 0.165, [C.REx]: -0.4, [C.REy]: -1, [C.REz]: 0.1 };
const HOME_FRONT: Part = { [C.LX]: 0.085, [C.LY]: 0.06, [C.LZ]: 0.2, [C.LEx]: 0.4, [C.LEy]: -1, [C.LEz]: 0.1 };

const STRIKE_KEYS: Record<StrikeId, Key[]> = {
  /* straight out from the chin and straight back to it: the shoulder goes with it, and the fist turns over at the end */
  jab: [
    [0.3, { [C.LX]: 0.095, [C.LY]: 0.03, [C.LZ]: 0.42, [C.PZ]: 0, [C.LEx]: 0.45, [C.LEy]: -1 }],
    [1, { [C.LX]: 0.02, [C.LY]: 0.08, [C.LZ]: 0.8, [C.LEx]: 0.75, [C.LEy]: -0.7, [C.LEz]: 0, [C.LRoll]: 1.15, [C.LUp]: 0.045, [C.PZ]: 0.08, [C.PD]: 0.1, [C.PYaw]: -0.78, [C.CYaw]: -1.08, [C.CPitch]: 0.24, [C.CRoll]: -0.05, [C.HPitch]: 0.28, [C.HRoll]: -0.07, [C.BHeel]: 0.45, ...HOME_BACK }],
    [1.12, { [C.LX]: 0.01, [C.LZ]: 0.88, [C.LRoll]: 1.25 }],
    [1.55, { [C.LX]: 0.075, [C.LY]: 0.045, [C.LZ]: 0.5, [C.LRoll]: 0.4, [C.LEx]: 0.5, [C.LEy]: -1, [C.PZ]: 0.03, [C.CYaw]: -0.86 }],
  ],
  /* off the back foot: the heel turns out, then the hip, then the shoulder, and the fist's the last to know */
  cross: [
    [0.28, { [C.PZ]: -0.04, [C.PYaw]: -0.66, [C.CYaw]: -0.86, [C.PD]: 0.1, [C.RX]: -0.07, [C.RY]: 0.04, [C.RZ]: 0.18, [C.BHeel]: 0.4 }],
    [0.68, { [C.PYaw]: 0.02, [C.CYaw]: -0.3, [C.BYaw]: -0.34, [C.BHeel]: 0.72, [C.RX]: -0.06, [C.RY]: 0.055, [C.RZ]: 0.36, [C.PZ]: 0.05 }],
    [1, { [C.RX]: 0, [C.RY]: 0.08, [C.RZ]: 0.84, [C.REx]: -0.75, [C.REy]: -0.75, [C.REz]: 0, [C.RRoll]: 1.15, [C.RUp]: 0.05, [C.PX]: 0.04, [C.PZ]: 0.13, [C.PD]: 0.115, [C.PYaw]: 0.32, [C.CYaw]: 0.62, [C.CPitch]: 0.26, [C.CRoll]: 0.12, [C.HPitch]: 0.28, [C.HRoll]: 0.12, [C.HYaw]: 0.06, [C.BYaw]: -0.08, [C.BHeel]: 0.92, [C.FHeel]: 0.02, ...HOME_FRONT }],
    [1.12, { [C.RX]: 0.02, [C.RZ]: 0.92, [C.CYaw]: 0.7, [C.RRoll]: 1.25 }],
    [1.5, { [C.RX]: -0.04, [C.RY]: 0.05, [C.RZ]: 0.45, [C.RRoll]: 0.5, [C.PYaw]: -0.1, [C.CYaw]: -0.05, [C.BHeel]: 0.7, [C.PZ]: 0.06 }],
  ],
  /* the elbow up behind it and the forearm level, and it's the hips that swing it: the front foot turns in as if it were putting something out */
  leadHook: [
    [0.36, { [C.PYaw]: -0.38, [C.CYaw]: -0.42, [C.PD]: 0.12, [C.PX]: 0.05, [C.CRoll]: 0.1, [C.LX]: 0.24, [C.LY]: 0, [C.LZ]: 0.28, [C.LEx]: 1, [C.LEy]: -0.35, [C.LEz]: -0.35 }],
    [0.72, { [C.PYaw]: -0.86, [C.CYaw]: -0.76, [C.LX]: 0.33, [C.LY]: 0.055, [C.LZ]: 0.46, [C.LEx]: 1, [C.LEy]: 0.35, [C.LEz]: -0.5, [C.FYaw]: -0.75, [C.FHeel]: 0.42 }],
    [1, { [C.PYaw]: -1.12, [C.CYaw]: -1.36, [C.CPitch]: 0.18, [C.CRoll]: -0.04, [C.PX]: 0, [C.PZ]: 0.02, [C.LX]: 0.08, [C.LY]: 0.08, [C.LZ]: 0.6, [C.LEx]: 1, [C.LEy]: 0.42, [C.LEz]: -0.2, [C.LRoll]: 0.5, [C.LUp]: 0.045, [C.FYaw]: -1.1, [C.FHeel]: 0.62, [C.HPitch]: 0.26, [C.HYaw]: 0.04, ...HOME_BACK }],
    [1.13, { [C.LX]: -0.13, [C.LY]: 0.07, [C.LZ]: 0.53, [C.CYaw]: -1.52, [C.LEx]: 0.8, [C.LEy]: 0.4, [C.LEz]: 0.2 }],
    [1.55, { [C.LX]: 0.06, [C.LY]: 0.02, [C.LZ]: 0.34, [C.LEx]: 0.6, [C.LEy]: -0.8, [C.LEz]: 0, [C.PYaw]: -0.82, [C.CYaw]: -1, [C.FYaw]: -0.55, [C.FHeel]: 0.25 }],
  ],
  rearHook: [
    [0.34, { [C.PYaw]: -0.68, [C.CYaw]: -0.92, [C.PD]: 0.115, [C.PZ]: -0.02, [C.RX]: -0.22, [C.RY]: 0.02, [C.RZ]: 0.14, [C.REx]: -1, [C.REy]: -0.4, [C.REz]: -0.3, [C.BHeel]: 0.42 }],
    [0.72, { [C.PYaw]: 0, [C.CYaw]: -0.12, [C.RX]: -0.36, [C.RY]: 0.06, [C.RZ]: 0.4, [C.REx]: -1, [C.REy]: 0.3, [C.REz]: -0.5, [C.BYaw]: -0.35, [C.BHeel]: 0.74 }],
    [1, { [C.PYaw]: 0.42, [C.CYaw]: 0.78, [C.CPitch]: 0.24, [C.CRoll]: 0.1, [C.PX]: 0.05, [C.PZ]: 0.12, [C.RX]: -0.07, [C.RY]: 0.085, [C.RZ]: 0.6, [C.REx]: -1, [C.REy]: 0.45, [C.REz]: -0.15, [C.RRoll]: 0.5, [C.RUp]: 0.05, [C.BYaw]: 0.02, [C.BHeel]: 0.95, [C.HPitch]: 0.26, [C.HRoll]: 0.1, ...HOME_FRONT }],
    [1.13, { [C.RX]: 0.15, [C.RY]: 0.06, [C.RZ]: 0.55, [C.CYaw]: 0.96, [C.REx]: -0.8, [C.REy]: 0.4, [C.REz]: 0.2 }],
    [1.55, { [C.RX]: 0, [C.RY]: 0.03, [C.RZ]: 0.36, [C.REx]: -0.6, [C.REy]: -0.8, [C.REz]: 0, [C.PYaw]: 0, [C.CYaw]: 0.1, [C.BYaw]: -0.45, [C.BHeel]: 0.7 }],
  ],
  /* down into the legs and up out of them, with the palm toward you all the way */
  leadUpper: [
    [0.42, { [C.PD]: 0.2, [C.PX]: 0.06, [C.PYaw]: -0.4, [C.CYaw]: -0.4, [C.CRoll]: 0.24, [C.CPitch]: 0.24, [C.LX]: 0.17, [C.LY]: -0.26, [C.LZ]: 0.24, [C.LEx]: 0.4, [C.LEy]: -0.7, [C.LEz]: -0.9 }],
    [0.74, { [C.PD]: 0.13, [C.LX]: 0.11, [C.LY]: -0.19, [C.LZ]: 0.4, [C.CYaw]: -0.72, [C.FYaw]: -0.6, [C.FHeel]: 0.35, [C.LEx]: 0.3, [C.LEy]: -0.9, [C.LEz]: -0.5 }],
    [1, { [C.PD]: 0.04, [C.PX]: 0.02, [C.PYaw]: -0.92, [C.CYaw]: -1.16, [C.CPitch]: 0.04, [C.CRoll]: -0.06, [C.LX]: 0.03, [C.LY]: 0.03, [C.LZ]: 0.52, [C.LEx]: 0.25, [C.LEy]: -1, [C.LEz]: 0.1, [C.LRoll]: -0.6, [C.LUp]: 0.05, [C.FYaw]: -0.85, [C.FHeel]: 0.6, [C.HPitch]: 0.12, ...HOME_BACK }],
    [1.14, { [C.LX]: 0.01, [C.LY]: 0.24, [C.LZ]: 0.46, [C.PD]: 0.03 }],
    [1.55, { [C.LX]: 0.07, [C.LY]: 0.08, [C.LZ]: 0.34, [C.CYaw]: -0.9, [C.LRoll]: 0, [C.PD]: 0.08 }],
  ],
  rearUpper: [
    [0.4, { [C.PD]: 0.2, [C.PX]: -0.03, [C.PYaw]: -0.66, [C.CYaw]: -0.9, [C.CRoll]: -0.2, [C.CPitch]: 0.26, [C.RX]: -0.15, [C.RY]: -0.27, [C.RZ]: 0.14, [C.REx]: -0.4, [C.REy]: -0.7, [C.REz]: -0.9, [C.BHeel]: 0.42 }],
    [0.74, { [C.PD]: 0.14, [C.PYaw]: -0.05, [C.CYaw]: -0.2, [C.RX]: -0.13, [C.RY]: -0.2, [C.RZ]: 0.34, [C.BYaw]: -0.4, [C.BHeel]: 0.74, [C.REx]: -0.3, [C.REy]: -0.9, [C.REz]: -0.5 }],
    [1, { [C.PD]: 0.04, [C.PX]: 0.04, [C.PZ]: 0.1, [C.PYaw]: 0.34, [C.CYaw]: 0.56, [C.CPitch]: 0.05, [C.CRoll]: 0.1, [C.RX]: -0.02, [C.RY]: 0.03, [C.RZ]: 0.54, [C.REx]: -0.25, [C.REy]: -1, [C.REz]: 0.1, [C.RRoll]: -0.6, [C.RUp]: 0.055, [C.BYaw]: -0.02, [C.BHeel]: 0.95, [C.HPitch]: 0.12, ...HOME_FRONT }],
    [1.14, { [C.RX]: 0.01, [C.RY]: 0.26, [C.RZ]: 0.47, [C.PD]: 0.03, [C.CYaw]: 0.66 }],
    [1.55, { [C.RX]: -0.04, [C.RY]: 0.08, [C.RZ]: 0.32, [C.PYaw]: -0.06, [C.CYaw]: -0.04, [C.RRoll]: 0, [C.BHeel]: 0.7, [C.PD]: 0.09 }],
  ],
  /* over the top and down, with the head well out of the way of anything coming back */
  overhand: [
    [0.36, { [C.PD]: 0.13, [C.PZ]: -0.03, [C.PYaw]: -0.72, [C.CYaw]: -1.02, [C.CRoll]: -0.1, [C.RX]: -0.27, [C.RY]: 0.06, [C.RZ]: 0.04, [C.REx]: -1, [C.REy]: -0.1, [C.REz]: -0.3, [C.BHeel]: 0.45 }],
    [0.72, { [C.PYaw]: 0.05, [C.CYaw]: -0.08, [C.CRoll]: 0.24, [C.RX]: -0.32, [C.RY]: 0.27, [C.RZ]: 0.42, [C.REx]: -1, [C.REy]: 0.55, [C.REz]: -0.3, [C.BYaw]: -0.35, [C.BHeel]: 0.8, [C.PZ]: 0.1 }],
    [1, { [C.PD]: 0.17, [C.PX]: 0.09, [C.PZ]: 0.18, [C.PYaw]: 0.46, [C.CYaw]: 0.86, [C.CPitch]: 0.42, [C.CRoll]: 0.4, [C.RX]: -0.02, [C.RY]: 0.12, [C.RZ]: 0.74, [C.REx]: -0.9, [C.REy]: 0.6, [C.REz]: 0, [C.RRoll]: 0.9, [C.RUp]: 0.055, [C.BYaw]: 0.05, [C.BHeel]: 1, [C.HPitch]: 0.24, [C.HRoll]: 0.26, ...HOME_FRONT }],
    [1.13, { [C.RX]: 0.1, [C.RY]: -0.08, [C.RZ]: 0.74, [C.CPitch]: 0.5 }],
    [1.5, { [C.RX]: 0, [C.RY]: -0.06, [C.RZ]: 0.4, [C.CYaw]: 0.3, [C.PYaw]: 0.05, [C.CRoll]: 0.22, [C.REx]: -0.6, [C.REy]: -0.8, [C.BHeel]: 0.75, [C.PZ]: 0.08 }],
  ],
  /* the same two, from down where the body is: the knees go, not just the hand */
  bodyJab: [
    [0.4, { [C.PD]: 0.22, [C.CPitch]: 0.3, [C.CRoll]: 0.14, [C.LX]: 0.1, [C.LY]: -0.02, [C.LZ]: 0.4 }],
    [1, { [C.PD]: 0.31, [C.PX]: 0.07, [C.PZ]: 0.11, [C.PYaw]: -0.82, [C.CYaw]: -1.12, [C.CPitch]: 0.44, [C.CRoll]: 0.26, [C.LX]: 0, [C.LY]: -0.04, [C.LZ]: 0.8, [C.LEx]: 0.8, [C.LEy]: -0.6, [C.LRoll]: 1, [C.LUp]: 0.045, [C.HPitch]: 0.02, [C.HRoll]: 0.16, [C.BHeel]: 0.72, ...HOME_BACK }],
    [1.12, { [C.LZ]: 0.87 }],
    [1.5, { [C.PD]: 0.2, [C.LX]: 0.07, [C.LY]: 0, [C.LZ]: 0.48, [C.CRoll]: 0.12, [C.PZ]: 0.05 }],
  ],
  bodyCross: [
    [0.36, { [C.PD]: 0.2, [C.PZ]: -0.02, [C.PYaw]: -0.64, [C.CYaw]: -0.86, [C.RX]: -0.08, [C.RY]: 0, [C.RZ]: 0.17, [C.CPitch]: 0.3 }],
    [0.7, { [C.PD]: 0.29, [C.PYaw]: 0.02, [C.CYaw]: -0.24, [C.BYaw]: -0.34, [C.BHeel]: 0.8, [C.RZ]: 0.38, [C.RY]: 0 }],
    [1, { [C.PD]: 0.33, [C.PX]: 0.08, [C.PZ]: 0.14, [C.PYaw]: 0.36, [C.CYaw]: 0.62, [C.CPitch]: 0.48, [C.CRoll]: 0.24, [C.RX]: 0, [C.RY]: -0.05, [C.RZ]: 0.82, [C.REx]: -0.8, [C.REy]: -0.6, [C.REz]: 0, [C.RRoll]: 1, [C.RUp]: 0.05, [C.BYaw]: -0.02, [C.BHeel]: 1.02, [C.HPitch]: 0, [C.HRoll]: 0.18, ...HOME_FRONT }],
    [1.12, { [C.RZ]: 0.9 }],
    [1.5, { [C.PD]: 0.2, [C.PYaw]: -0.05, [C.CYaw]: 0, [C.RX]: -0.03, [C.RY]: 0.02, [C.RZ]: 0.44, [C.CRoll]: 0.1, [C.PZ]: 0.06, [C.BHeel]: 0.75 }],
  ],
  /* dug in round the elbow, up and under the ribs: over it on that side, and the hips turned through */
  leadBodyHook: [
    [0.42, { [C.PD]: 0.26, [C.PX]: 0.11, [C.PYaw]: -0.32, [C.CYaw]: -0.28, [C.CPitch]: 0.34, [C.CRoll]: 0.4, [C.LX]: 0.28, [C.LY]: -0.24, [C.LZ]: 0.16, [C.LEx]: 0.9, [C.LEy]: -0.5, [C.LEz]: -0.8, [C.HRoll]: 0.2, [C.HPitch]: 0.1 }],
    [0.74, { [C.LX]: 0.32, [C.LY]: -0.24, [C.LZ]: 0.38, [C.PYaw]: -0.72, [C.CYaw]: -0.66, [C.FYaw]: -0.65, [C.FHeel]: 0.4, [C.LEx]: 1, [C.LEy]: -0.25, [C.LEz]: -0.7 }],
    [1, { [C.PD]: 0.23, [C.PX]: 0.08, [C.PZ]: 0.05, [C.PYaw]: -1.06, [C.CYaw]: -1.28, [C.CPitch]: 0.32, [C.CRoll]: 0.24, [C.LX]: 0.12, [C.LY]: -0.2, [C.LZ]: 0.56, [C.LEx]: 1, [C.LEy]: -0.3, [C.LEz]: -0.5, [C.LRoll]: 0, [C.FYaw]: -1.05, [C.FHeel]: 0.66, [C.HRoll]: 0.12, [C.HPitch]: 0.12, ...HOME_BACK }],
    [1.13, { [C.LX]: -0.04, [C.LY]: -0.15, [C.LZ]: 0.54, [C.CYaw]: -1.42 }],
    [1.55, { [C.PD]: 0.15, [C.LX]: 0.1, [C.LY]: -0.06, [C.LZ]: 0.34, [C.CRoll]: 0.06, [C.PYaw]: -0.8, [C.CYaw]: -0.96, [C.FYaw]: -0.55, [C.FHeel]: 0.25, [C.LEx]: 0.6, [C.LEy]: -1, [C.LEz]: -0.2 }],
  ],
  rearBodyHook: [
    [0.4, { [C.PD]: 0.25, [C.PX]: -0.07, [C.PYaw]: -0.66, [C.CYaw]: -0.92, [C.CPitch]: 0.34, [C.CRoll]: -0.34, [C.RX]: -0.27, [C.RY]: -0.24, [C.RZ]: 0.08, [C.REx]: -0.9, [C.REy]: -0.5, [C.REz]: -0.8, [C.HRoll]: -0.16, [C.HPitch]: 0.1, [C.BHeel]: 0.5 }],
    [0.74, { [C.RX]: -0.34, [C.RY]: -0.25, [C.RZ]: 0.36, [C.PYaw]: 0, [C.CYaw]: -0.1, [C.BYaw]: -0.35, [C.BHeel]: 0.8, [C.REx]: -1, [C.REy]: -0.25, [C.REz]: -0.7 }],
    [1, { [C.PD]: 0.25, [C.PX]: 0, [C.PZ]: 0.12, [C.PYaw]: 0.44, [C.CYaw]: 0.76, [C.CPitch]: 0.36, [C.CRoll]: -0.12, [C.RX]: -0.13, [C.RY]: -0.21, [C.RZ]: 0.58, [C.REx]: -1, [C.REy]: -0.3, [C.REz]: -0.5, [C.RRoll]: 0, [C.BYaw]: 0.02, [C.BHeel]: 1, [C.HRoll]: -0.06, [C.HPitch]: 0.12, ...HOME_FRONT }],
    [1.13, { [C.RX]: 0.03, [C.RY]: -0.16, [C.RZ]: 0.56, [C.CYaw]: 0.92 }],
    [1.55, { [C.PD]: 0.16, [C.RX]: -0.09, [C.RY]: -0.05, [C.RZ]: 0.32, [C.CRoll]: -0.02, [C.PYaw]: -0.02, [C.CYaw]: 0.08, [C.BHeel]: 0.7, [C.REx]: -0.6, [C.REy]: -1, [C.REz]: -0.2 }],
  ],

  /* The kicks: the foot they're stood on turns out, the hip goes over, and the leg comes round after it like something on the end of a rope.
     The arm on that side's thrown down past the hip, to go the other way */
  rearLegKick: [
    [0.3, { [C.PX]: 0.05, [C.PZ]: 0.1, [C.PYaw]: -0.3, [C.CYaw]: -0.62, [C.FYaw]: 0.35, [C.FHeel]: 0.2, [C.BAir]: 0.5, [C.BHeel]: 0.8, [C.BAx]: -0.14, [C.BAy]: -0.68, [C.BAz]: -0.24, [C.BKx]: -0.35, [C.BKy]: 0, [C.BKz]: 1 }],
    [0.66, { [C.PX]: 0.09, [C.PZ]: 0.17, [C.PYaw]: 0.42, [C.CYaw]: -0.1, [C.CRoll]: 0.16, [C.CPitch]: 0.04, [C.FYaw]: 0.95, [C.BAir]: 1, [C.BAx]: -0.46, [C.BAy]: -0.56, [C.BAz]: 0.12, [C.BKx]: -0.7, [C.BKy]: 0.25, [C.BKz]: 0.8, [C.BToe]: 0.7, [C.RX]: -0.2, [C.RY]: -0.04, [C.RZ]: 0.3, [C.REx]: -0.5, [C.REy]: -1, [C.REz]: 0 }],
    [1, { [C.PX]: 0.1, [C.PZ]: 0.2, [C.PD]: 0.1, [C.PYaw]: 0.98, [C.PRoll]: 0.1, [C.CYaw]: 0.22, [C.CPitch]: 0.02, [C.CRoll]: 0.3, [C.HPitch]: 0.22, [C.HRoll]: 0.1, [C.FYaw]: 1.2, [C.FHeel]: 0.16, [C.BAir]: 1, [C.BAx]: -0.02, [C.BAy]: -0.36, [C.BAz]: 0.74, [C.BKx]: -0.55, [C.BKy]: 0.5, [C.BKz]: 0.3, [C.BToe]: 0.95, [C.RX]: -0.42, [C.RY]: -0.26, [C.RZ]: 0.06, [C.REx]: -0.5, [C.REy]: -1, [C.REz]: -0.3, [C.LX]: 0.07, [C.LY]: 0.08, [C.LZ]: 0.22 }],
    [1.16, { [C.BAx]: 0.34, [C.BAy]: -0.34, [C.BAz]: 0.62, [C.PYaw]: 1.24, [C.FYaw]: 1.36, [C.BKx]: -0.3, [C.BKy]: 0.6, [C.BKz]: 0.6 }],
    [1.5, { [C.BAir]: 1, [C.BAx]: 0.02, [C.BAy]: -0.55, [C.BAz]: 0.22, [C.BKx]: -0.2, [C.BKy]: 0.4, [C.BKz]: 1, [C.PYaw]: 0.3, [C.CYaw]: -0.1, [C.FYaw]: 0.6, [C.RX]: -0.08, [C.RY]: 0.02, [C.RZ]: 0.34, [C.PZ]: 0.12 }],
    [1.8, { [C.BAir]: 0, [C.BAx]: -0.14, [C.BAy]: -0.76, [C.BAz]: -0.18, [C.PYaw]: -0.35, [C.CYaw]: -0.55, [C.FYaw]: 0 }],
  ],
  rearBodyKick: [
    [0.3, { [C.PX]: 0.05, [C.PZ]: 0.09, [C.PYaw]: -0.25, [C.CYaw]: -0.58, [C.FYaw]: 0.4, [C.FHeel]: 0.22, [C.BAir]: 0.5, [C.BHeel]: 0.8, [C.BAx]: -0.14, [C.BAy]: -0.66, [C.BAz]: -0.22, [C.BKx]: -0.35, [C.BKy]: 0.1, [C.BKz]: 1 }],
    [0.64, { [C.PX]: 0.09, [C.PZ]: 0.15, [C.PD]: 0.05, [C.PYaw]: 0.55, [C.PRoll]: 0.16, [C.CYaw]: 0, [C.CRoll]: 0.32, [C.CPitch]: -0.12, [C.FYaw]: 1.1, [C.BAir]: 1, [C.BAx]: -0.44, [C.BAy]: -0.36, [C.BAz]: 0.1, [C.BKx]: -0.6, [C.BKy]: 0.7, [C.BKz]: 0.75, [C.BToe]: 0.7, [C.RX]: -0.2, [C.RY]: -0.04, [C.RZ]: 0.3, [C.REx]: -0.5, [C.REy]: -1, [C.REz]: 0 }],
    [1, { [C.PX]: 0.09, [C.PZ]: 0.17, [C.PD]: 0.03, [C.PYaw]: 1.26, [C.PPitch]: -0.16, [C.PRoll]: 0.34, [C.CYaw]: 0.46, [C.CPitch]: -0.3, [C.CRoll]: 0.52, [C.HPitch]: 0.24, [C.HRoll]: 0.2, [C.FYaw]: 1.5, [C.FHeel]: 0.26, [C.BAir]: 1, [C.BAx]: -0.04, [C.BAy]: 0.06, [C.BAz]: 0.78, [C.BKx]: -0.7, [C.BKy]: 0.75, [C.BKz]: 0.2, [C.BToe]: 0.95, [C.RX]: -0.42, [C.RY]: -0.18, [C.RZ]: 0.06, [C.REx]: -0.5, [C.REy]: -1, [C.REz]: -0.3, [C.LX]: 0.06, [C.LY]: 0.08, [C.LZ]: 0.2 }],
    [1.16, { [C.BAx]: 0.36, [C.BAy]: 0.08, [C.BAz]: 0.66, [C.PYaw]: 1.52, [C.FYaw]: 1.68 }],
    [1.48, { [C.BAir]: 1, [C.BAx]: 0, [C.BAy]: -0.42, [C.BAz]: 0.26, [C.BKx]: -0.3, [C.BKy]: 0.6, [C.BKz]: 1, [C.PYaw]: 0.45, [C.PRoll]: 0.08, [C.CYaw]: 0, [C.CRoll]: 0.16, [C.FYaw]: 0.8, [C.PZ]: 0.12, [C.RX]: -0.08, [C.RY]: 0.02, [C.RZ]: 0.34 }],
    [1.8, { [C.BAir]: 0, [C.BAx]: -0.14, [C.BAy]: -0.76, [C.BAz]: -0.18, [C.PYaw]: -0.3, [C.CYaw]: -0.5, [C.FYaw]: 0.05 }],
  ],
  /* (the hand on the side that's kicking goes out in front, at their face, and not down past the hip: it's never where the knee comes up) */
  rearHeadKick: [
    [0.28, { [C.PX]: 0.05, [C.PZ]: 0.08, [C.PYaw]: -0.2, [C.CYaw]: -0.55, [C.FYaw]: 0.45, [C.FHeel]: 0.24, [C.BAir]: 0.5, [C.BHeel]: 0.8, [C.BAx]: -0.14, [C.BAy]: -0.64, [C.BAz]: -0.2, [C.BKx]: -0.35, [C.BKy]: 0.2, [C.BKz]: 1 }],
    [0.62, { [C.PX]: 0.09, [C.PZ]: 0.12, [C.PD]: 0.03, [C.PYaw]: 0.62, [C.PRoll]: 0.3, [C.PPitch]: -0.1, [C.CYaw]: 0.08, [C.CRoll]: 0.46, [C.CPitch]: -0.16, [C.FYaw]: 1.2, [C.BAir]: 1, [C.BAx]: -0.44, [C.BAy]: -0.22, [C.BAz]: 0, [C.BKx]: -0.1, [C.BKy]: 0.7, [C.BKz]: 1, [C.BToe]: 0.8, [C.RX]: -0.07, [C.RY]: 0.02, [C.RZ]: 0.34, [C.REx]: -0.5, [C.REy]: -1, [C.REz]: 0 }],
    [0.84, { [C.BAx]: -0.36, [C.BAy]: 0.22, [C.BAz]: 0.3, [C.BKx]: 0.3, [C.BKy]: 0.45, [C.BKz]: 0.9, [C.PYaw]: 1.1 }],
    [1, { [C.PX]: 0.08, [C.PZ]: 0.12, [C.PD]: 0, [C.PYaw]: 1.4, [C.PPitch]: -0.24, [C.PRoll]: 0.6, [C.CYaw]: 0.62, [C.CPitch]: -0.36, [C.CRoll]: 0.72, [C.HPitch]: 0.1, [C.HRoll]: 0.3, [C.FYaw]: 1.75, [C.FHeel]: 0.36, [C.BAir]: 1, [C.BAx]: -0.04, [C.BAy]: 0.5, [C.BAz]: 0.62, [C.BKx]: 0.65, [C.BKy]: 0.15, [C.BKz]: 0.6, [C.BToe]: 0.95, [C.RX]: -0.04, [C.RY]: 0, [C.RZ]: 0.46, [C.REx]: -0.5, [C.REy]: -1, [C.REz]: 0, [C.LX]: 0.05, [C.LY]: 0.08, [C.LZ]: 0.19 }],
    [1.15, { [C.BAx]: 0.36, [C.BAy]: 0.46, [C.BAz]: 0.5, [C.BKx]: 0.55, [C.BKy]: 0.25, [C.BKz]: 0.65, [C.PYaw]: 1.68, [C.FYaw]: 1.95 }],
    [1.46, { [C.BAir]: 1, [C.BAx]: 0, [C.BAy]: -0.3, [C.BAz]: 0.28, [C.BKx]: -0.1, [C.BKy]: 0.65, [C.BKz]: 1, [C.PYaw]: 0.55, [C.PRoll]: 0.14, [C.CYaw]: 0.05, [C.CRoll]: 0.24, [C.CPitch]: 0, [C.FYaw]: 0.95, [C.PZ]: 0.1, [C.RX]: -0.08, [C.RY]: 0.02, [C.RZ]: 0.34 }],
    [1.8, { [C.BAir]: 0, [C.BAx]: -0.14, [C.BAy]: -0.76, [C.BAz]: -0.18, [C.PYaw]: -0.25, [C.CYaw]: -0.45, [C.FYaw]: 0.1 }],
  ],
  /* and off the front leg: the weight goes back over the other one first */
  leadLegKick: [
    [0.12, { [C.BZ]: -0.06 }],
    [0.34, { [C.PX]: -0.06, [C.PZ]: -0.02, [C.PYaw]: -0.6, [C.CYaw]: -0.72, [C.BYaw]: -1.3, [C.BHeel]: 0.2, [C.FAir]: 0.6, [C.FHeel]: 0.5, [C.FAx]: 0.14, [C.FAy]: -0.66, [C.FAz]: 0.12, [C.FKx]: 0.5, [C.FKy]: 0.1, [C.FKz]: 1 }],
    [0.68, { [C.PX]: -0.07, [C.PZ]: 0.04, [C.PYaw]: -1.05, [C.CYaw]: -0.8, [C.CRoll]: -0.18, [C.CPitch]: 0.04, [C.BYaw]: -1.9, [C.FAir]: 1, [C.FAx]: 0.42, [C.FAy]: -0.54, [C.FAz]: 0.28, [C.FKx]: 0.8, [C.FKy]: 0.3, [C.FKz]: 0.7, [C.FToe]: 0.7, [C.LX]: 0.2, [C.LY]: -0.04, [C.LZ]: 0.3, [C.LEx]: 0.5, [C.LEy]: -1, [C.LEz]: 0 }],
    [1, { [C.PX]: -0.05, [C.PZ]: 0.12, [C.BZ]: -0.06, [C.PD]: 0.09, [C.PYaw]: -1.62, [C.PRoll]: -0.1, [C.CYaw]: -1.02, [C.CPitch]: 0.02, [C.CRoll]: -0.28, [C.HPitch]: 0.22, [C.HRoll]: -0.08, [C.BYaw]: -2.35, [C.BHeel]: 0.16, [C.FAir]: 1, [C.FAx]: 0.02, [C.FAy]: -0.36, [C.FAz]: 0.74, [C.FKx]: 0.55, [C.FKy]: 0.5, [C.FKz]: 0.3, [C.FToe]: 0.95, [C.LX]: 0.44, [C.LY]: -0.18, [C.LZ]: 0.2, [C.LEx]: 0.5, [C.LEy]: -1, [C.LEz]: -0.3, [C.RX]: -0.05, [C.RY]: 0.08, [C.RZ]: 0.2 }],
    [1.16, { [C.FAx]: -0.32, [C.FAy]: -0.34, [C.FAz]: 0.62, [C.PYaw]: -1.84, [C.BYaw]: -2.5, [C.FKx]: 0.3, [C.FKy]: 0.6, [C.FKz]: 0.6 }],
    [1.52, { [C.FAir]: 1, [C.FAx]: 0.04, [C.FAy]: -0.56, [C.FAz]: 0.28, [C.FKx]: 0.3, [C.FKy]: 0.4, [C.FKz]: 1, [C.PYaw]: -1.05, [C.CYaw]: -0.86, [C.BYaw]: -1.6, [C.LX]: 0.08, [C.LY]: 0.02, [C.LZ]: 0.34, [C.PZ]: 0.02 }],
    [1.82, { [C.FAir]: 0, [C.FAx]: 0.06, [C.FAy]: -0.76, [C.FAz]: 0.24, [C.BYaw]: -1.05 }],
  ],
  leadBodyKick: [
    [0.12, { [C.BZ]: -0.04 }],
    [0.32, { [C.PX]: -0.07, [C.PZ]: -0.02, [C.PYaw]: -0.64, [C.CYaw]: -0.72, [C.BYaw]: -1.4, [C.BHeel]: 0.22, [C.FAir]: 0.6, [C.FHeel]: 0.5, [C.FAx]: 0.14, [C.FAy]: -0.62, [C.FAz]: 0.12, [C.FKx]: 0.5, [C.FKy]: 0.3, [C.FKz]: 1 }],
    [0.66, { [C.PX]: -0.08, [C.PZ]: 0.04, [C.PD]: 0.05, [C.PYaw]: -1.2, [C.PRoll]: -0.16, [C.CYaw]: -0.88, [C.CRoll]: -0.32, [C.CPitch]: -0.12, [C.BYaw]: -2.05, [C.FAir]: 1, [C.FAx]: 0.42, [C.FAy]: -0.34, [C.FAz]: 0.24, [C.FKx]: 0.7, [C.FKy]: 0.7, [C.FKz]: 0.7, [C.FToe]: 0.7, [C.LX]: 0.2, [C.LY]: -0.04, [C.LZ]: 0.3, [C.LEx]: 0.5, [C.LEy]: -1, [C.LEz]: 0 }],
    [1, { [C.PX]: -0.07, [C.PZ]: 0.12, [C.BZ]: -0.04, [C.PD]: 0.03, [C.PYaw]: -1.86, [C.PPitch]: -0.16, [C.PRoll]: -0.34, [C.CYaw]: -1.2, [C.CPitch]: -0.3, [C.CRoll]: -0.5, [C.HPitch]: 0.24, [C.HRoll]: -0.2, [C.BYaw]: -2.6, [C.BHeel]: 0.26, [C.FAir]: 1, [C.FAx]: 0.04, [C.FAy]: 0.06, [C.FAz]: 0.78, [C.FKx]: 0.7, [C.FKy]: 0.75, [C.FKz]: 0.2, [C.FToe]: 0.95, [C.LX]: 0.44, [C.LY]: -0.14, [C.LZ]: 0.2, [C.LEx]: 0.5, [C.LEy]: -1, [C.LEz]: -0.3, [C.RX]: -0.05, [C.RY]: 0.08, [C.RZ]: 0.19 }],
    [1.16, { [C.FAx]: -0.34, [C.FAy]: 0.08, [C.FAz]: 0.66, [C.PYaw]: -2.1, [C.BYaw]: -2.78 }],
    [1.5, { [C.FAir]: 1, [C.FAx]: 0.02, [C.FAy]: -0.44, [C.FAz]: 0.28, [C.FKx]: 0.3, [C.FKy]: 0.6, [C.FKz]: 1, [C.PYaw]: -1.15, [C.PRoll]: -0.08, [C.CYaw]: -0.92, [C.CRoll]: -0.14, [C.BYaw]: -1.75, [C.LX]: 0.08, [C.LY]: 0.02, [C.LZ]: 0.34, [C.PZ]: 0.02 }],
    [1.82, { [C.FAir]: 0, [C.FAx]: 0.06, [C.FAy]: -0.76, [C.FAz]: 0.24, [C.BYaw]: -1.05 }],
  ],
  leadHeadKick: [
    [0.12, { [C.BZ]: -0.04 }],
    [0.3, { [C.PX]: -0.07, [C.PZ]: -0.02, [C.PYaw]: -0.66, [C.CYaw]: -0.72, [C.BYaw]: -1.45, [C.BHeel]: 0.24, [C.FAir]: 0.6, [C.FHeel]: 0.5, [C.FAx]: 0.14, [C.FAy]: -0.6, [C.FAz]: 0.12, [C.FKx]: 0.45, [C.FKy]: 0.4, [C.FKz]: 1 }],
    [0.62, { [C.PX]: -0.08, [C.PZ]: 0.02, [C.PD]: 0.03, [C.PYaw]: -1.3, [C.PRoll]: -0.3, [C.PPitch]: -0.1, [C.CYaw]: -0.96, [C.CRoll]: -0.46, [C.CPitch]: -0.16, [C.BYaw]: -2.15, [C.FAir]: 1, [C.FAx]: 0.42, [C.FAy]: -0.2, [C.FAz]: 0.08, [C.FKx]: 0.1, [C.FKy]: 0.7, [C.FKz]: 1, [C.FToe]: 0.8, [C.LX]: 0.07, [C.LY]: 0.02, [C.LZ]: 0.34, [C.LEx]: 0.5, [C.LEy]: -1, [C.LEz]: 0 }],
    [0.84, { [C.FAx]: 0.36, [C.FAy]: 0.22, [C.FAz]: 0.34, [C.FKx]: -0.3, [C.FKy]: 0.45, [C.FKz]: 0.9, [C.PYaw]: -1.72 }],
    [1, { [C.PX]: -0.08, [C.PZ]: 0.07, [C.BZ]: -0.04, [C.PD]: 0, [C.PYaw]: -2, [C.PPitch]: -0.24, [C.PRoll]: -0.6, [C.CYaw]: -1.36, [C.CPitch]: -0.34, [C.CRoll]: -0.7, [C.HPitch]: 0.1, [C.HRoll]: -0.3, [C.BYaw]: -2.85, [C.BHeel]: 0.36, [C.FAir]: 1, [C.FAx]: 0.04, [C.FAy]: 0.5, [C.FAz]: 0.62, [C.FKx]: -0.65, [C.FKy]: 0.15, [C.FKz]: 0.6, [C.FToe]: 0.95, [C.LX]: 0.04, [C.LY]: 0, [C.LZ]: 0.46, [C.LEx]: 0.5, [C.LEy]: -1, [C.LEz]: 0, [C.RX]: -0.05, [C.RY]: 0.08, [C.RZ]: 0.18 }],
    [1.15, { [C.FAx]: -0.34, [C.FAy]: 0.46, [C.FAz]: 0.5, [C.FKx]: -0.55, [C.FKy]: 0.25, [C.FKz]: 0.65, [C.PYaw]: -2.26, [C.BYaw]: -3.05 }],
    [1.48, { [C.FAir]: 1, [C.FAx]: 0.02, [C.FAy]: -0.32, [C.FAz]: 0.28, [C.FKx]: 0.1, [C.FKy]: 0.65, [C.FKz]: 1, [C.PYaw]: -1.25, [C.PRoll]: -0.14, [C.CYaw]: -0.95, [C.CRoll]: -0.22, [C.CPitch]: 0, [C.BYaw]: -1.9, [C.LX]: 0.08, [C.LY]: 0.02, [C.LZ]: 0.34, [C.PZ]: 0.02 }],
    [1.82, { [C.FAir]: 0, [C.FAx]: 0.06, [C.FAy]: -0.76, [C.FAz]: 0.24, [C.BYaw]: -1.1 }],
  ],
  /* the knee up to the chest, and the ball of the foot pushed out through them: a shove as much as a kick */
  teep: [
    [0.14, { [C.BZ]: -0.1 }],
    // (the hand on that side goes out before it goes down: straight down to where it's swung to was through the knee coming up, 7 cm)
    [0.5, { [C.LX]: 0.28, [C.LY]: -0.06, [C.LZ]: 0.3, [C.PX]: -0.06, [C.PZ]: -0.05, [C.PD]: 0.05, [C.PPitch]: -0.1, [C.CPitch]: 0.06, [C.FAir]: 1, [C.FAx]: 0.02, [C.FAy]: -0.34, [C.FAz]: 0.2, [C.FKx]: 0.1, [C.FKy]: 0.9, [C.FKz]: 1, [C.FToe]: -0.25, [C.BHeel]: 0.2, [C.PYaw]: -0.4 }],
    [1, { [C.PX]: -0.05, [C.PZ]: 0.07, [C.BZ]: -0.1, [C.PD]: 0.03, [C.PYaw]: -0.36, [C.PPitch]: -0.3, [C.CPitch]: -0.32, [C.CYaw]: -0.62, [C.HPitch]: 0.16, [C.FAir]: 1, [C.FAx]: -0.02, [C.FAy]: 0.02, [C.FAz]: 0.8, [C.FKx]: 0.1, [C.FKy]: 1, [C.FKz]: 0.1, [C.FToe]: 0.3, [C.BHeel]: 0.42, [C.LX]: 0.24, [C.LY]: -0.28, [C.LZ]: 0.24, [C.RX]: -0.06, [C.RY]: 0.05, [C.RZ]: 0.22 }],
    [1.14, { [C.FAz]: 0.82, [C.FAy]: 0, [C.PZ]: 0.1, [C.BHeel]: 0.5 }],
    [1.48, { [C.FAir]: 1, [C.FAx]: 0.02, [C.FAy]: -0.42, [C.FAz]: 0.3, [C.FKx]: 0.1, [C.FKy]: 0.8, [C.FKz]: 1, [C.PPitch]: -0.06, [C.CPitch]: 0.02, [C.PZ]: 0.02, [C.FToe]: 0.1 }],
    [1.8, { [C.FAir]: 0, [C.FAx]: 0.06, [C.FAy]: -0.76, [C.FAz]: 0.26 }],
  ],
  /* all the way round by the back: the head gets there first, to see what it's hitting */
  spinBackfist: [
    [0.3, { [C.Turn]: -0.7, [C.PD]: 0.13, [C.FYaw]: -1.3, [C.FHeel]: 0.42, [C.HYaw]: 0.4, [C.BAir]: 0.4, [C.BAx]: -0.18, [C.BAy]: -0.72, [C.BAz]: -0.24, [C.RX]: -0.03, [C.RY]: 0.02, [C.RZ]: 0.22, [C.LX]: 0.03, [C.LZ]: 0.32 }],
    [0.62, { [C.Turn]: -2.5, [C.FYaw]: -3, [C.FHeel]: 0.62, [C.HYaw]: -1.15, [C.BAir]: 0.7, [C.BAx]: -0.02, [C.BAy]: -0.74, [C.BAz]: 0.2, [C.PZ]: 0.12, [C.RX]: 0.04, [C.RY]: 0.03, [C.RZ]: 0.2, [C.REx]: -1, [C.REy]: -0.1, [C.REz]: 0.2, [C.CYaw]: -0.7 }],
    [0.84, { [C.Turn]: -3.5, [C.HYaw]: -1.3, [C.BAir]: 0, [C.BAx]: 0.1, [C.BAy]: -0.78, [C.BAz]: 0.34, [C.FYaw]: -3.9 }],
    [1, { [C.Turn]: -4.1, [C.PD]: 0.09, [C.PZ]: 0.2, [C.CYaw]: -0.66, [C.CPitch]: 0.06, [C.HYaw]: -1.1, [C.FYaw]: -4.4, [C.FHeel]: 0.7, [C.BAir]: 0, [C.BX]: 0.02, [C.BZ]: 0.4, [C.BYaw]: -4.4, [C.BHeel]: 0.3, ...spun(-4.1, -0.02, 0.1, 0.72, 'R'), [C.REx]: -0.7, [C.REy]: -0.8, [C.REz]: -0.2, [C.RUp]: 0.03, [C.LX]: -0.04, [C.LY]: 0, [C.LZ]: 0.29 }],
    [1.16, { [C.Turn]: -4.85, ...spun(-4.85, 0.44, 0.08, 0.5, 'R'), [C.HYaw]: -0.5, [C.FYaw]: -5.1, [C.BYaw]: -5.2, [C.FAir]: 0.2 }],
    [1.5, { [C.Turn]: -5.9, [C.RX]: -0.2, [C.RY]: 0, [C.RZ]: 0.24, [C.REx]: -0.7, [C.REy]: -0.9, [C.REz]: 0, [C.HYaw]: -0.1, [C.PZ]: 0.12, [C.FAir]: 0.7, [C.FAx]: 0.1, [C.FAy]: -0.74, [C.FAz]: 0.16, [C.FYaw]: -6.2, [C.BX]: -0.1, [C.BZ]: 0, [C.BYaw]: -6.6 }],
    [1.8, { [C.Turn]: -Math.PI * 2, [C.FAir]: 0, [C.FAx]: 0.08, [C.FAy]: -0.78, [C.FAz]: 0.26, [C.FYaw]: -0.28 - Math.PI * 2, [C.FHeel]: 0.1, [C.BYaw]: -0.92 - Math.PI * 2 }],
    [2, { [C.Turn]: -Math.PI * 2, [C.FYaw]: -0.28 - Math.PI * 2, [C.BYaw]: -0.92 - Math.PI * 2 }],
  ],
  /* the back to them, a look over the shoulder, and the heel straight out behind like a mule */
  spinBackKick: [
    [0.3, { [C.Turn]: -0.9, [C.PD]: 0.12, [C.FYaw]: -1.5, [C.FHeel]: 0.42, [C.HYaw]: 0.3, [C.BAir]: 0.35, [C.BAx]: 0.08, [C.BAy]: -0.74, [C.BAz]: -0.2, [C.PZ]: 0.06 }],
    [0.64, { [C.Turn]: -2.35, [C.PD]: 0.08, [C.PZ]: 0.14, [C.FYaw]: -2.8, [C.FHeel]: 0.34, [C.HYaw]: -1.2, [C.CPitch]: 0.1, [C.BAir]: 1, [C.BAx]: 0.18, [C.BAy]: -0.42, [C.BAz]: 0.04, [C.BKx]: 0.1, [C.BKy]: -0.5, [C.BKz]: -1, [C.BToe]: -0.1, [C.RX]: -0.1, [C.RY]: -0.06, [C.RZ]: 0.2 }],
    [1, { [C.Turn]: -2.66, [C.PD]: 0.05, [C.PZ]: 0.16, [C.PPitch]: -0.5, [C.CPitch]: -0.72, [C.PRoll]: 0.05, [C.CRoll]: 0.1, [C.FYaw]: -3.05, [C.FHeel]: 0.3, [C.HYaw]: -1.25, [C.HPitch]: -0.3, [C.BAir]: 1, [C.BAx]: 0.02, [C.BAy]: 0.06, [C.BAz]: 0.8, [C.BKx]: -0.2, [C.BKy]: -1, [C.BKz]: -0.2, [C.BToe]: -0.3, [C.RX]: -0.17, [C.RY]: -0.22, [C.RZ]: 0.18, [C.LX]: 0, [C.LY]: 0, [C.LZ]: 0.3 }],
    [1.1, { [C.BAz]: 0.83, [C.BKx]: 0, [C.BKy]: 0.6, [C.BKz]: 0.5 }],
    // (pulled back with its knee over the line from its hip to its foot, and it's put there while the leg's still straight and there's
    // nowhere for it to go: said to be out toward who it kicked, as it was, that was as good as along the leg by the time it was
    // bent, and which side of it the knee was changed from one frame to the next)
    [1.4, { [C.Turn]: -3.5, [C.PPitch]: -0.05, [C.CPitch]: 0, [C.PRoll]: 0, [C.HYaw]: -1, [C.HPitch]: 0.1, [C.BAir]: 1, [C.BAx]: -0.3, [C.BAy]: -0.5, [C.BAz]: 0.34, [C.BKx]: 0, [C.BKy]: 0.7, [C.BKz]: 0.7, [C.FYaw]: -3.9, [C.PZ]: 0.2 }],
    // (and round the rest of the way on the foot they're stood on, the one that kicked carried low under its own hip till their hips
    // are square again: put down any sooner it's on the far side of the leg they're stood on from the hip it hangs off, and the two cross)
    [1.62, { [C.Turn]: -4.9, [C.HYaw]: -0.4, [C.BAir]: 0.85, [C.BAx]: -0.16, [C.BAy]: -0.7, [C.BAz]: 0.04, [C.BToe]: -0.8, [C.BYaw]: -5.2, [C.FYaw]: -5, [C.BKx]: 0, [C.BKy]: 0, [C.BKz]: 1 }],
    [1.84, { [C.Turn]: -Math.PI * 2 + 0.1, [C.BAir]: 0.5, [C.BAx]: -0.1, [C.BAy]: -0.76, [C.BAz]: -0.12, [C.BToe]: -0.8, [C.BKx]: -0.2, [C.BKy]: 0, [C.BKz]: 1, [C.FYaw]: -6.2, [C.BYaw]: -6.8 }],
    [2, { [C.Turn]: -Math.PI * 2, [C.FAir]: 0, [C.FYaw]: -0.28 - Math.PI * 2, [C.BYaw]: -0.92 - Math.PI * 2 }],
  ],
};

/** A curve for each number that a blow changes: its times (s), what it is at them, and how fast it's going there */
type Curve = { c: C; t: number[]; v: number[]; m: number[] };
export type Track = { curves: Curve[]; end: number };

/** Slopes that never go past a drawing: level over the top of a rise, and no steeper than the drawings either side allow */
function slopes(t: number[], v: number[]): number[] {
  const n = t.length;
  const m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = (v[i] - v[i - 1]) / (t[i] - t[i - 1]);
    const b = (v[i + 1] - v[i]) / (t[i + 1] - t[i]);
    if (a * b <= 0) continue;
    const [wa, wb] = [2 * (t[i + 1] - t[i]) + (t[i] - t[i - 1]), t[i + 1] - t[i] + 2 * (t[i] - t[i - 1])];
    m[i] = (wa + wb) / (wa / a + wb / b);
  }
  return m;
}

/** A blow as it was taken off somebody really throwing it (tests/octagonClips.ts bakes them): what each number is, at these parts of
    the way through it. 0 is the start, 1 when it lands and 2 the end, as `STRIKE_KEYS` has them: so it lands when the drawing did, and
    is over when the drawing was, however long the one it was taken from took about it. */
export type Clip = { p: number[]; c: Record<string, number[]> };
export type Clips = Partial<Record<StrikeId, Clip>>;
let clips: Clips = baked as Clips;
/** Other ones than were baked in (and back to those, with nothing) */
export function setClips(c?: Clips) {
  clips = c ?? (baked as Clips);
  tracks.clear();
}
/** Whether a baked one can be gone by: every number's a number, and they're in order, from the start to the end */
function sound(k: Clip | undefined): k is Clip {
  if (!k || !Array.isArray(k.p) || k.p.length < 3 || k.p[0] !== 0 || k.p[k.p.length - 1] !== 2) return false;
  if (!k.p.every((p, i) => Number.isFinite(p) && (i === 0 || p > k.p[i - 1]))) return false;
  return Object.entries(k.c ?? {}).every(([c, v]) => Number.isInteger(+c) && +c >= 0 && +c < CHANNELS && Array.isArray(v) && v.length === k.p.length && v.every(Number.isFinite));
}

function track(id: StrikeId): Track {
  const { hit, end } = STRIKES[id];
  const at = (p: number) => (p <= 1 ? p * hit : hit + (p - 1) * (end - hit));
  const clip = clips[id];
  if (sound(clip)) {
    const t = clip.p.map(at);
    return { curves: Object.entries(clip.c).map(([c, v]) => ({ c: +c as C, t, v, m: slopes(t, v) })), end };
  }
  const keys = STRIKE_KEYS[id];
  const used = new Set<number>();
  for (const [, p] of keys) for (const k in p) used.add(+k);
  const curves = [...used].map((c): Curve => {
    const t = [0];
    const v = [GUARD[c]];
    for (const [p, set] of keys) {
      const x = set[c as C];
      if (x === undefined) continue;
      t.push(at(p));
      v.push(x);
    }
    if (t[t.length - 1] < end - 1e-6) {
      t.push(end);
      v.push(GUARD[c]);
    }
    return { c, t, v, m: slopes(t, v) };
  });
  return { curves, end };
}
const tracks = new Map<StrikeId, Track>();
export function trackOf(id: StrikeId): Track {
  let k = tracks.get(id);
  if (!k) tracks.set(id, (k = track(id)));
  return k;
}

/** A blow `t` seconds in: what it adds to being on guard, onto `out`, `much` of it */
export function strikeAt(id: StrikeId, t: number, out: Pose, much = 1) {
  for (const { c, t: ts, v, m } of trackOf(id).curves) {
    let x: number;
    const last = ts.length - 1;
    if (t <= 0) x = v[0];
    else if (t >= ts[last]) x = v[last];
    else {
      let i = 0;
      while (t > ts[i + 1]) i++;
      const h = ts[i + 1] - ts[i];
      const k = (t - ts[i]) / h;
      const [k2, k3] = [k * k, k * k * k];
      x = (2 * k3 - 3 * k2 + 1) * v[i] + (k3 - 2 * k2 + k) * h * m[i] + (-2 * k3 + 3 * k2) * v[i + 1] + (k3 - k2) * h * m[i + 1];
    }
    out[c] += (x - GUARD[c]) * much;
  }
}

/** `p` drawn over `out`, this much of it */
export function mix(out: Pose, p: Part | Pose, much: number) {
  if (much <= 0) return;
  if (p instanceof Float64Array) for (let i = 0; i < CHANNELS; i++) out[i] += (p[i] - out[i]) * much;
  else for (const k in p) out[+k] += (p[+k as C]! - out[+k]) * much;
}

export const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
