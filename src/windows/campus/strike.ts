/* strike — a fist, or a foot, to where it lands. The drawings (brawlPose.ts) throw a
   punch straight out in front; whoever it's for is a bit taller, or shorter,
   or off to one side. So on the way the arm's brought round to their face, stops
   there on it as it lands, goes the bit of the way back with it that their
   head does, and lets go. And a kick's sole goes to the middle of their chest. */

import * as THREE from 'three';
import { ARM, BLOWS, brawl, faceOf } from './brawl';
import { reachRig } from './contact';
import type { Blow } from './brawlPose';
import { hado } from './hado';
import { kame } from './kame';
import type { Rig } from './runner';

/** How far back a head goes with it, hit (m) */
const GIVES = 0.1;

const ease = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** How much of the way it's theirs, `t` into it: on as it goes out (`from` when it does), held a moment (`stays`), and off */
export function aimed(t: number, hit: number, stays = 0.075, from = hit * 0.05): number {
  return ease(from, hit * 0.97, t) * (1 - ease(hit + stays, hit + stays * 0.6 + 0.16, t));
}

/** and how much of the way a foot is, `t` into it, from `from` to `till` of it landing (once for each time round, for one that goes round) */
export function planted(t: number, m: { hit: readonly [number, number]; more?: readonly (readonly [number, number])[] }): number {
  let most = 0;
  for (const [from, till] of m.more ? [m.hit, ...m.more] : [m.hit]) {
    const off = Math.min(till, from + 0.1);
    // (let go of before you're on your way round out of it, or it'd be reaching back for them through yourself)
    most = Math.max(most, ease(from - 0.15, from - 0.002, t) * (1 - ease(off - 0.02, off + 0.065, t)));
  }
  return most;
}

/** How far under their neck a foot goes (m), and how far short of the middle of them its ankle stops */
const UNDER = 0.14;
const SOLE = 0.25;

/** Somebody lying on the ground: how high off it the top of them is (m), and how far out in front of you a foot comes down on them, and a fist */
const LIES = 0.2;
const TREADS = 0.55;
const POUNDS = 0.8;

const spot = new THREE.Vector3();
const goal = new THREE.Vector3();
const from = new THREE.Vector3();
const turn = new THREE.Quaternion();
const still = new THREE.Quaternion();

/** Your right foot, to the middle of their chest */
function plant(rig: Rig, x: number, z: number) {
  const { at, blow, t } = brawl;
  const m = BLOWS[blow];
  const d = Math.hypot(at!.x - x, at!.z - z) || 1;
  const w = planted(t, m) * (1 - ease(1.6, 2, d));
  if (w <= 0.001) return;
  const { size } = at!.look;
  if (brawl.ground) {
    // (lying there: down onto them, no further off than a foot goes)
    const out = Math.min(d, TREADS);
    spot.set(x + ((at!.x - x) / d) * out, at!.y + at!.hop + LIES + 0.06, z + ((at!.z - z) / d) * out);
  } else {
    // (they're off, by then: it stops where they were, and what's on the end of it goes)
    const short = Math.max(d, 0.75) - SOLE;
    spot.set(x + ((at!.x - x) / d) * short, at!.y + at!.hop * 0.5 + (at!.kind === 'sit' ? 0.9 * size : (at!.neck ?? 1.47 * size) - UNDER), z + ((at!.z - z) / d) * short);
  }
  rig.root.updateMatrixWorld(true);
  const hip = rig.hip[1];
  hip.parent!.worldToLocal(spot);
  // bent as much as makes it the right length, and then swung over from where it was drawn, the shortest way:
  // so it's the same leg, only pointed at them, and never turned about its own length on the way
  const [U, L] = [-rig.knee[1].position.y, -rig.ankle[1].position.y];
  const to = goal.copy(spot).sub(hip.position);
  const far = Math.min(Math.max(to.length(), Math.abs(U - L) + 0.05), (U + L) * 0.995);
  const knee = rig.knee[1].rotation;
  const bend = knee.x + (Math.PI - Math.acos(Math.max(-1, Math.min(1, (U * U + L * L - far * far) / (2 * U * L)))) - knee.x) * w;
  knee.x = bend;
  const now = from.set(0, -U - L * Math.cos(bend), -L * Math.sin(bend)).applyQuaternion(hip.quaternion).normalize();
  turn.setFromUnitVectors(now, to.normalize());
  hip.quaternion.premultiply(turn.slerp(still, 1 - w));
  // (the sole flat to them, more or less)
  rig.ankle[1].rotation.x += (-0.1 - rig.ankle[1].rotation.x) * w;
  rig.root.updateMatrixWorld(true);
}

/** Those that go back a long way first: not to them till they've started forward (s) */
const WOUND_UP: Partial<Record<Blow, number>> = { finish: 0.15 };
/** Each arm, being brought to something: how much (0 … 1), and where that is (and where from your chest), and how long since it was let go of (s) */
const arms = [0, 1].map(() => ({ w: 0, x: 0, y: 0, z: 0, of: new THREE.Vector3(), since: 0 }));
/** How quickly it's let go of (per second): not all at once, or the arm would jump back to where it was thrown */
const LETS_GO = 12;

/** Both hands, round the ball: at your hip as it's gathered, and out in front as it's pushed; and where the ball is in them (hado.ts) */
function cup(rig: Rig, want: number[]) {
  const { face, t, real } = brawl;
  const [fx, fz] = [-Math.sin(face), -Math.cos(face)];
  const [rx, rz] = [Math.cos(face), -Math.sin(face)];
  const { x, y, z } = rig.root.position;
  // (from down by your right hip; or where you can see it, in your own eyes)
  const k = ease(0.305, 0.39, t);
  const ahead = (real ? 0.58 : 0.02) * (1 - k) + 0.98 * k;
  const aside = (real ? 0.17 : 0.3) * (1 - k);
  const high = (real ? 1.4 : 0.9) * (1 - k) + (real ? 1.34 : 1.12) * k;
  const at = { x: x + fx * ahead + rx * aside, y: y + high, z: z + fz * ahead + rz * aside };
  const size = 0.06 + 0.07 * hado.charge;
  // (the left over the top and the right under it, or in your own eyes one either side, so it's to be seen;
  // and then the two of them side by side, behind it)
  for (const i of [0, 1] as const) {
    const side = i ? 1 : -1;
    const round = side * (0.03 + size) * (1 - k);
    const [f, r, u] = [(real ? -0.06 : side * -0.05) * (1 - k) - 0.1 * k, side * 0.055 * k + (real ? round : 0), real ? -0.05 * (1 - k) : -round];
    Object.assign(arms[i], { x: at.x + fx * f + rx * r, y: at.y + u, z: at.z + fz * f + rz * r });
    want[i] = ease(0, 0.2, t) * (1 - ease(0.66, 0.9, t));
  }
  if (t < BLOWS.hado.hit[0]) Object.assign(hado, { x: at.x + fx * 0.06 * k, y: at.y, z: at.z + fz * 0.06 * k });
}

/** Both hands again, up in the air (kame.ts): round it at your hip, and out behind it, whichever way that is */
function hold(rig: Rig, want: number[]) {
  const { face, t, real } = brawl;
  const [fx, fz] = [-Math.sin(face), -Math.cos(face)];
  const [rx, rz] = [Math.cos(face), -Math.sin(face)];
  const k = ease(0.305, 0.4, t);
  rig.root.updateMatrixWorld(true);
  rig.shoulder[0].getWorldPosition(from);
  rig.shoulder[1].getWorldPosition(goal);
  const mid = from.add(goal).multiplyScalar(0.5);
  const hip = rig.root.position;
  // (from down by your right hip; or where you can see it, in your own eyes)
  const at = { x: mid.x + kame.dx * 0.6, y: mid.y + kame.dy * 0.6, z: mid.z + kame.dz * 0.6 };
  const [ahead, aside, high] = real ? [0.52, 0.2, 1.36] : [-0.02, 0.32, 0.98];
  at.x += (hip.x + fx * ahead + rx * aside - at.x) * (1 - k);
  at.y += (hip.y + high - at.y) * (1 - k);
  at.z += (hip.z + fz * ahead + rz * aside - at.z) * (1 - k);
  const size = 0.07 + 0.09 * kame.power;
  for (const i of [0, 1] as const) {
    const side = i ? 1 : -1;
    const round = side * (0.03 + size) * (1 - k);
    const [f, r, u] = [side * -0.05 * (1 - k), side * 0.06 * k + (real ? round : 0), real ? -0.05 * (1 - k) : -round + side * -0.02 * k];
    Object.assign(arms[i], { x: at.x + fx * f + rx * r, y: at.y + u, z: at.z + fz * f + rz * r });
    want[i] = ease(0, 0.22, t) * (1 - ease(0.62, 0.86, t));
  }
  Object.assign(kame, { x: at.x + kame.dx * 0.16 * k, y: at.y + kame.dy * 0.16 * k, z: at.z + kame.dz * 0.16 * k });
}

/** The arm that's throwing it, to them (once the figure's stood where it's to be drawn; its matrices are brought up to date) */
export function strike(rig: Rig, x: number, z: number, dt = 1 / 60) {
  const { on, blow, at, t } = brawl;
  const want = [0, 0];
  if (on && blow === 'hado') cup(rig, want);
  else if (on && blow === 'kame') hold(rig, want);
  else if (on && at) {
    const ground = brawl.ground && !!at.limp;
    if (blow === 'kick' || blow === 'fair' || blow === 'bair' || ((blow === 'whirl' || blow === 'nair') && brawl.real) || (ground && blow === 'finish')) plant(rig, x, z);
    const i = ARM[blow];
    if (i !== undefined && ground && blow !== 'finish') {
      // (down into them, where they lie)
      const hit = BLOWS[blow].hit[0];
      const d = Math.hypot(at.x - x, at.z - z) || 1;
      const w = aimed(t, hit, brawl.rush ? 0.02 : 0.075);
      if (w > 0.001) {
        const out = Math.min(d, POUNDS);
        want[i] = w;
        Object.assign(arms[i], { x: x + ((at.x - x) / d) * out, y: at.y + at.hop + LIES, z: z + ((at.z - z) / d) * out });
      }
    } else if (i !== undefined && !at.limp) {
      const hit = BLOWS[blow].hit[0];
      const d = Math.hypot(at.x - x, at.z - z);
      // (out of reach, it's only thrown)
      const w = aimed(t, hit, brawl.rush ? 0.02 : 0.075, WOUND_UP[blow]) * (1 - ease(1.35, 1.75, d));
      if (w > 0.001) {
        const low = blow === 'ribL' || blow === 'ribR';
        faceOf(at, x, z, blow === 'rise' || blow === 'chinL', spot);
        // (their head as it's drawn has gone back already)
        const back = (at.head ? 0.02 : GIVES) * ease(hit, hit + 0.08, t);
        spot.x += ((at.x - x) / (d || 1)) * back;
        spot.z += ((at.z - z) / (d || 1)) * back;
        if (low) spot.y -= 0.42 * at.look.size;
        // (an uppercut comes up under it, and on)
        if (blow === 'rise') spot.y += -0.12 * (1 - ease(0, hit, t)) + 0.5 * ease(hit, hit + 0.2, t);
        // (still on your way round to them, it's held out to where they'll be when you get there, and comes round with you)
        if (blow === 'spun') {
          const off = rig.root.rotation.y - brawl.face - Math.PI;
          const by = Math.atan2(Math.sin(off), Math.cos(off)) * (1 - ease(hit * 0.54, hit * 1.03, t));
          const [dx, dz] = [spot.x - x, spot.z - z];
          spot.x = x + dx * Math.cos(by) + dz * Math.sin(by);
          spot.z = z - dx * Math.sin(by) + dz * Math.cos(by);
        }
        want[i] = w;
        Object.assign(arms[i], { x: spot.x, y: spot.y, z: spot.z });
      }
    }
  }
  const off = Math.exp(-LETS_GO * dt);
  arms.forEach((a, i) => {
    const going = want[i] >= a.w * off;
    a.w = Math.max(want[i], a.w * off);
    if (a.w < 0.004) {
      a.w = 0;
      return;
    }
    rig.root.updateMatrixWorld(true);
    // (let go of, it's left out in front of you, wherever you turn to next, and not where they were: but not all at once, or it'd be snatched away)
    const chest = rig.shoulder[i].parent!;
    a.since = going ? 0 : a.since + dt;
    if (going) chest.worldToLocal(a.of.set(a.x, a.y, a.z));
    spot.set(a.x, a.y, a.z).lerp(chest.localToWorld(goal.copy(a.of)), ease(0, 0.14, a.since));
    reachRig(rig.shoulder[i], rig.elbow[i], i === 0 ? 1 : -1, -rig.hands[i].position.y, spot, a.w, 0, true);
    rig.root.updateMatrixWorld(true);
  });
}

/** Nothing being reached for (the next time there's something, it's from nothing) */
export function letGoOf() {
  arms.forEach((a) => (a.w = 0));
}
