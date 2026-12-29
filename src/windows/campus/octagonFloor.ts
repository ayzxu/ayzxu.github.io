/* octagonFloor — somebody who's been put down, getting themselves together on the canvas: how they hold themselves there, for a body that's
   still a ragdoll (ragdoll.ts) to be pulled toward by its own muscles. Nothing here puts anybody anywhere: it's what they're trying to do, and
   the canvas, their weight and their joints say what comes of it.

   Each is a turn for every joint, against what it hangs from (as ragdoll.ts has them: a bone goes down its own −y, x is the way a knee folds,
   z is ahead), and the way the hips are tipped. */

import { PARTS, Part } from './ragdoll';

type V3 = [number, number, number];
export type Held = {
  /** the hips: tipped ahead, and over to their left */
  tip: [number, number];
  /** every other part, against what it hangs from: about x, about its own length, and about z (rad). A knee or an elbow's the one number */
  chest: V3;
  head: V3;
  hip: [V3, V3];
  knee: [number, number];
  ankle: [number, number];
  shoulder: [V3, V3];
  elbow: [number, number];
};

/** Up from their back: sat up, the knees drawn in and the feet flat, a hand on the canvas behind them (the right) and the other arm over a knee */
export const SITTING: Held = {
  tip: [-0.42, -0.08],
  chest: [0.4, -0.12, 0],
  head: [0.28, 0, 0],
  hip: [[-1.8, 0, 0.16], [-1.55, 0, -0.3]],
  knee: [1.95, 1.6],
  ankle: [0.1, 0.15],
  shoulder: [[-0.95, 0, 0.2], [0.62, 0, -0.42]],
  elbow: [-0.7, -0.22],
};
/** and from their front: up on their hands and knees, the head hung */
export const ON_ALL_FOURS: Held = {
  tip: [1.3, 0],
  chest: [-0.06, 0, 0],
  head: [0.3, 0, 0],
  hip: [[-1.5, 0, 0.1], [-1.5, 0, -0.1]],
  knee: [1.62, 1.62],
  ankle: [0.7, 0.7],
  shoulder: [[-1.36, 0, 0.1], [-1.36, 0, -0.1]],
  elbow: [-0.16, -0.16],
};
/** How hard each part's held to it, once they've got it together (N·m a radian): the hips first, which is the whole of them kept the way up
    they're to be */
export const HOLDS = [3200, 2600, 220, 1500, 1500, 1100, 1100, 120, 120, 380, 380, 180, 180];

/** About x, then z, then its own length */
function turned(out: Float64Array, at: number, [rx, ry, rz]: V3) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx / 2), Math.sin(rx / 2), Math.cos(ry / 2), Math.sin(ry / 2), Math.cos(rz / 2), Math.sin(rz / 2)];
  // (x · z)
  const [ax, ay, az, aw] = [sx * cz, -sx * sz, cx * sz, cx * cz];
  // (· y)
  out[at] = ax * cy - az * sy;
  out[at + 1] = ay * cy + aw * sy;
  out[at + 2] = az * cy + ax * sy;
  out[at + 3] = aw * cy - ay * sy;
}

/** As turns, for a ragdoll's muscles to go by: facing `yaw` (ahead is sin, cos), and the other way round (`flip`: the left what the right was) */
export function turnsOf(h: Held, yaw: number, flip: boolean, out: Float64Array): Float64Array {
  const s = flip ? -1 : 1;
  const m = ([x, y, z]: V3): V3 => [x, y * s, z * s];
  const [l, r] = flip ? [1, 0] : [0, 1];
  // the hips: round, then tipped
  turned(out, 0, [h.tip[0], 0, -h.tip[1] * s]);
  const [x, y, z, w] = [out[0], out[1], out[2], out[3]];
  const [c, sn] = [Math.cos(yaw / 2), Math.sin(yaw / 2)];
  out[0] = c * x + sn * z;
  out[1] = c * y + sn * w;
  out[2] = c * z - sn * x;
  out[3] = c * w - sn * y;
  turned(out, Part.Chest * 4, m(h.chest));
  turned(out, Part.Head * 4, m(h.head));
  turned(out, Part.ThighL * 4, m(h.hip[l]));
  turned(out, Part.ThighR * 4, m(h.hip[r]));
  turned(out, Part.ShinL * 4, [h.knee[l], 0, 0]);
  turned(out, Part.ShinR * 4, [h.knee[r], 0, 0]);
  turned(out, Part.FootL * 4, [h.ankle[l], 0, 0]);
  turned(out, Part.FootR * 4, [h.ankle[r], 0, 0]);
  turned(out, Part.ArmL * 4, m(h.shoulder[l]));
  turned(out, Part.ArmR * 4, m(h.shoulder[r]));
  turned(out, Part.ForeL * 4, [h.elbow[l], 0, 0]);
  turned(out, Part.ForeR * 4, [h.elbow[r], 0, 0]);
  return out;
}

/** From one lot of turns toward another, this much of the way: the short way round */
export function toward(out: Float64Array, to: Float64Array, k: number) {
  for (let i = 0; i < PARTS * 4; i += 4) {
    let [x, y, z, w] = [to[i], to[i + 1], to[i + 2], to[i + 3]];
    if (out[i] * x + out[i + 1] * y + out[i + 2] * z + out[i + 3] * w < 0) [x, y, z, w] = [-x, -y, -z, -w];
    x = out[i] + (x - out[i]) * k;
    y = out[i + 1] + (y - out[i + 1]) * k;
    z = out[i + 2] + (z - out[i + 2]) * k;
    w = out[i + 3] + (w - out[i + 3]) * k;
    const l = Math.hypot(x, y, z, w) || 1;
    out[i] = x / l;
    out[i + 1] = y / l;
    out[i + 2] = z / l;
    out[i + 3] = w / l;
  }
}
