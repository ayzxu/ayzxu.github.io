/* dust — somebody going to it (health.ts): where on them it's got to, so
   that what comes off them (DustFx.tsx) comes off where they're going
   (humans.ts has the edge of it), and nowhere else. */

import type { Person } from './crowdSim';
import { Part } from './ragdoll';

/** What they turn into (linear) */
export const ASH = [0.115, 0.1, 0.088] as const;
/** How much of the way it goes is across them, the rest being up them */
export const DUST_ACROSS = 0.62;
/** and how quickly it's gone all the way: 1.1 and there's nothing left just as it's over */
export const DUST_PACE = 1.04;
/** How far up somebody's clear of the ground when they're lying on it (m) */
const LYING = 0.16;

/** Which side of them goes first (as their +x): the same one every time you ask */
export const sideOf = (w: Person): 1 | -1 => ((w.seed * 71.3) % 1 < 0.5 ? 1 : -1);

/** How far along the way it goes a place on them is (0 the first of them … 1 the last): `x` to their left and `y` up them, stood up (m) */
export const along = (x: number, y: number, side: number) => Math.max(0, Math.min(1, 0.5 + x * side * 1.15)) * DUST_ACROSS + Math.max(0, Math.min(1, y / 1.75)) * (1 - DUST_ACROSS);

/** Which bit of a ragdoll that is */
function partAt(x: number, y: number): Part {
  const left = x > 0;
  if (Math.abs(x) > 0.17 && y > 0.75) return y > 1.15 ? (left ? Part.ArmL : Part.ArmR) : left ? Part.ForeL : Part.ForeR;
  if (y > 1.47) return Part.Head;
  if (y > 1.08) return Part.Chest;
  if (y > 0.85) return Part.Hips;
  if (y > 0.46) return left ? Part.ThighL : Part.ThighR;
  return left ? Part.ShinL : Part.ShinR;
}

/** Somewhere on them that's just going, in the world, into `out`; false if that throw of the dice found nowhere. `r`: three of them, 0 … 1 */
export function flakeOff(w: Person, r: readonly [number, number, number], out: { x: number; y: number; z: number; up: number }): boolean {
  const y = r[0] * 1.76;
  // (as wide as they are there: arms and all, a leg either side, or a head)
  const wide = y > 1.45 ? 0.1 : y > 0.75 ? 0.29 : 0.17;
  const x = (r[1] * 2 - 1) * wide;
  const at = along(x, y, sideOf(w)) * 0.72 + 0.2;
  const now = (w.dust ?? 0) * DUST_PACE;
  if (at < now - 0.1 || at > now + 0.12) return false;
  const k = w.look.size;
  const deep = (r[2] - 0.5) * 0.2;
  out.up = y;
  const l = w.limp;
  if (l && l.weight > 0.5) {
    const b = l.doll.bodies[partAt(x, y)];
    out.x = b.x + (r[1] - 0.5) * 0.14;
    out.y = b.y + deep * 0.6;
    out.z = b.z + (r[2] - 0.5) * 0.14;
    return true;
  }
  const yaw = w.yaw + w.spin;
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  // (over on their back, or their front: laid out along the ground behind them, or ahead)
  const f = w.fall * w.fall * (3 - 2 * w.fall);
  const lie = -w.fallBack * y * f;
  const h = (w.kind === 'sit' ? Math.max(0.1, y - 0.75) : y) * (1 - f) + LYING * f;
  out.x = w.x + (cos * x + sin * (deep + lie)) * k;
  out.y = w.y + w.hop + h * k;
  out.z = w.z + (-sin * x + cos * (deep + lie)) * k;
  return true;
}
