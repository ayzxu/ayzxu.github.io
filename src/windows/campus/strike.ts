/* strike — a fist, or a foot, to where it lands. The drawings (brawlPose.ts) throw a
   punch straight out in front; whoever it's for is a bit taller, or shorter,
   or off to one side. So on the way the arm's brought round to their face, stops
   there on it as it lands, goes the bit of the way back with it that their
   head does, and lets go. And a kick's sole goes to the middle of their chest. */

import * as THREE from 'three';
import { BLOWS, brawl, faceOf } from './brawl';
import { footTo, reachRig, type Legs } from './contact';
import type { Limb } from './crowdPose';
import type { Rig } from './runner';

/** How far back a head goes with it, hit (m) */
const GIVES = 0.1;

const ease = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** How much of the way it's theirs, `t` into it: on as it goes out, held a moment, and off */
export function aimed(t: number, hit: number): number {
  return ease(hit * 0.2, hit * 0.95, t) * (1 - ease(hit + 0.075, hit + 0.2, t));
}

/** and how much of the way a foot is, `t` into it, from `from` to `till` of it landing (once for each time round, for one that goes round) */
export function planted(t: number, m: { hit: readonly [number, number]; more?: readonly (readonly [number, number])[] }): number {
  let most = 0;
  for (const [from, till] of m.more ? [m.hit, ...m.more] : [m.hit]) {
    const off = Math.min(till, from + 0.1);
    most = Math.max(most, ease(from - 0.12, from - 0.005, t) * (1 - ease(off, off + (m.more ? 0.07 : 0.14), t)));
  }
  return most;
}

/** How far under their neck a foot goes (m), and how far short of the middle of them its ankle stops */
const UNDER = 0.14;
const SOLE = 0.25;

const spot = new THREE.Vector3();
const legs: Legs = { hx: 0, hy: 0, hz: 0, thigh: 0, shin: 0 };
const limb: Limb = { rx: 0, rz: 0, bend: 0, end: 0 };

/** Your right foot, to the middle of their chest */
function plant(rig: Rig, x: number, z: number) {
  const { at, blow, t } = brawl;
  const m = BLOWS[blow];
  const d = Math.hypot(at!.x - x, at!.z - z) || 1;
  const w = planted(t, m) * (1 - ease(1.6, 2, d));
  if (w <= 0.001) return;
  const { size } = at!.look;
  // (they're off, by then: it stops where they were, and what's on the end of it goes)
  const short = Math.max(d, 0.75) - SOLE;
  spot.set(x + ((at!.x - x) / d) * short, at!.y + at!.hop * 0.5 + (at!.kind === 'sit' ? 0.9 * size : (at!.neck ?? 1.47 * size) - UNDER), z + ((at!.z - z) / d) * short);
  rig.root.updateMatrixWorld(true);
  const hip = rig.hip[1];
  hip.parent!.worldToLocal(spot);
  legs.hx = Math.abs(hip.position.x);
  legs.hy = hip.position.y;
  legs.hz = hip.position.z;
  legs.thigh = -rig.knee[1].position.y;
  legs.shin = -rig.ankle[1].position.y;
  Object.assign(limb, { rx: hip.rotation.x, rz: hip.rotation.z, bend: rig.knee[1].rotation.x, end: rig.ankle[1].rotation.x });
  footTo(limb, -1, legs, spot.x, spot.y, spot.z, w);
  hip.rotation.set(limb.rx, hip.rotation.y * (1 - w), limb.rz);
  rig.knee[1].rotation.x = limb.bend;
  // (the sole flat to them, more or less)
  rig.ankle[1].rotation.x += (-0.1 - rig.ankle[1].rotation.x) * w;
  rig.root.updateMatrixWorld(true);
}

/** The arm that's throwing it, to them (once the figure's stood where it's to be drawn; its matrices are brought up to date) */
export function strike(rig: Rig, x: number, z: number) {
  const { on, blow, at, t } = brawl;
  if (!on || !at) return;
  if (blow === 'kick' || blow === 'fair' || blow === 'bair' || ((blow === 'whirl' || blow === 'nair') && brawl.real)) return plant(rig, x, z);
  if (at.limp || (blow !== 'jab' && blow !== 'cross' && blow !== 'rise')) return;
  const hit = BLOWS[blow].hit[0];
  const d = Math.hypot(at.x - x, at.z - z);
  // (out of reach, it's only thrown)
  const w = aimed(t, hit) * (1 - ease(1.35, 1.75, d));
  if (w <= 0.001) return;
  faceOf(at, x, z, blow === 'rise', spot);
  // (their head as it's drawn has gone back already)
  const back = (at.head ? 0.02 : GIVES) * ease(hit, hit + 0.08, t);
  spot.x += ((at.x - x) / (d || 1)) * back;
  spot.z += ((at.z - z) / (d || 1)) * back;
  // (an uppercut comes up under it, and on)
  if (blow === 'rise') spot.y += -0.12 * (1 - ease(0, hit, t)) + 0.5 * ease(hit, hit + 0.2, t);
  const i = blow === 'jab' ? 0 : 1;
  rig.root.updateMatrixWorld(true);
  reachRig(rig.shoulder[i], rig.elbow[i], i === 0 ? 1 : -1, -rig.hands[i].position.y, spot, w, 0, true);
  rig.root.updateMatrixWorld(true);
}
