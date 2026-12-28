/* film — how everybody in a game came out, each frame of it, as they were
   drawn: every joint of you, the whole pose of each of the others, and where the
   ball was. It's what a play's shown again from (replay.ts).

   The tape used to have only what they were up to (which move, and how far
   into it), and they were left to act it out over again. But most of how
   somebody looks isn't in that. It's the reach for a ball that came in a
   bit wide, the step and the lean that got them to it, their eyes on it, a
   foot left where it was put; and worked out afresh, at a quarter of the speed,
   with nobody playing, none of it came out the same. A spike was hit with
   the ends of the fingers, and a set with nobody's hands on it at all.

   So this is kept by whoever draws them, as they do (CampusScene.tsx's
   Runner, Crowd.tsx, Ballgames.tsx), and put back by them too. Plain numbers. */

import type { Object3D } from 'three';
import type { Person } from './crowdSim';
import type { Pose } from './crowdPose';
import type { Limb } from './npcMotion';
import type { Rig } from './runner';

/** you: whether there is one; the root (x, y, z, and its turn), where the body hangs from it, every joint's turn, the wrists */
const JOINTS = 14;
const YOU = 1 + 3 + 4 + 3 + JOINTS * 4 + 2;
/** one of the others: whether there is one; four limbs, the rest of the pose, where they're drawn from where they are, and where that is */
const LIMB = 6;
const THEM = 1 + 4 * LIMB + 9 + 2 + 7;
export type Film = { you: Float64Array; them: Float64Array; ball: Float64Array };
export const newFilm = (cast: number): Film => ({ you: new Float64Array(YOU), them: new Float64Array(cast * THEM), ball: new Float64Array(4) });
/** Nothing on it yet */
export function wipe(f: Film) {
  f.you[0] = f.ball[0] = 0;
  for (let i = 0; i < f.them.length; i += THEM) f.them[i] = 0;
}

export const film = {
  /** the frame that's being kept, for whoever's drawn in it (null: this one isn't) */
  taking: null as Film | null,
  /** being shown: the two it's between, and how far from the one to the other */
  from: null as Film | null,
  to: null as Film | null,
  k: 0,
  /** and you as you were, too (a block's put right: volleyGame.ts); the two you're between */
  you: true,
  mine: { from: null as Film | null, to: null as Film | null, k: 0 },
  /** who's in it, and the ball */
  cast: 0,
  who: (() => null) as (j: number) => Person | null,
  ball: null as object | null,
};

/** Which of them somebody is, while there's anything being kept or shown (−1: none of them) */
export function castOf(w: Person): number {
  if (film.taking || film.from) for (let j = 0; j < film.cast; j++) if (film.who(j) === w) return j;
  return -1;
}

const joints = (r: Rig): Object3D[] => [r.body, r.pelvis, r.spine, r.neck, r.hip[0], r.hip[1], r.knee[0], r.knee[1], r.ankle[0], r.ankle[1], r.shoulder[0], r.shoulder[1], r.elbow[0], r.elbow[1]];
const lists = new WeakMap<Rig, Object3D[]>();
function jointsOf(r: Rig) {
  let l = lists.get(r);
  if (!l) lists.set(r, (l = joints(r)));
  return l;
}

/** You, as you were last drawn */
const last = new Float64Array(YOU);
/** A game that has its go once you've been posed (not `arena.early`): it's the you that's there already that goes with it, and not the next one */
export const filmLast = (f: Film) => f.you.set(last);

/** You, posed and ready to be drawn: kept, if this is a frame that's being, or put back how you were, if it's one that's being shown */
export function filmYou(rig: Rig) {
  const { taking: t } = film;
  const { from: a, to: b, k } = film.mine;
  if (!film.from) {
    const o = last;
    let i = 0;
    o[i++] = 1;
    const { position: p, quaternion: q } = rig.root;
    for (const v of [p.x, p.y, p.z, q.x, q.y, q.z, q.w, rig.body.position.x, rig.body.position.y, rig.body.position.z]) o[i++] = v;
    for (const j of jointsOf(rig)) {
      const n = j.quaternion;
      o[i++] = n.x;
      o[i++] = n.y;
      o[i++] = n.z;
      o[i++] = n.w;
    }
    o[i++] = rig.wrist[0];
    o[i] = rig.wrist[1];
    if (t && !t.you[0]) t.you.set(last);
  }
  if (!a?.you[0] || !film.you) return;
  const x = a.you;
  const y = b?.you[0] ? b.you : x;
  const at = (i: number) => x[i] + (y[i] - x[i]) * k;
  const turned = (o: Object3D, i: number) => {
    // (the short way round: the two of them are a sixtieth of a second apart)
    const s = x[i] * y[i] + x[i + 1] * y[i + 1] + x[i + 2] * y[i + 2] + x[i + 3] * y[i + 3] < 0 ? -1 : 1;
    const m = (n: number) => x[n] + (y[n] * s - x[n]) * k;
    o.quaternion.set(m(i), m(i + 1), m(i + 2), m(i + 3)).normalize();
  };
  rig.root.position.set(at(1), at(2), at(3));
  turned(rig.root, 4);
  rig.body.position.set(at(8), at(9), at(10));
  jointsOf(rig).forEach((o, j) => turned(o, 11 + j * 4));
  rig.wrist[0] = at(YOU - 2);
  rig.wrist[1] = at(YOU - 1);
}

/** One of the others (`j`: castOf), the same: their pose, where they are, how far over they've been knocked, and where they're drawn from there */
export function filmThem(j: number, w: Person, o: Pose, at: { gx: number; gz: number }) {
  const { taking: t, from: a, to: b, k } = film;
  const i0 = j * THEM;
  if (t && !t.them[i0]) {
    const f = t.them;
    let i = i0;
    f[i++] = 1;
    for (const l of [o.legL, o.legR, o.armL, o.armR]) {
      f[i++] = l.rx;
      f[i++] = l.rz;
      f[i++] = l.bend;
      f[i++] = l.end;
      f[i++] = l.roll ?? 0;
      f[i++] = l.wrist ?? 0;
    }
    for (const v of [o.nod, o.turn, o.lean, o.lift, o.bend ?? 0, o.twist ?? 0, o.side ?? 0, o.roll ?? 0, o.yaw ?? 0, at.gx, at.gz, w.x, w.y, w.z, w.hop, w.yaw, w.spin, w.fall]) f[i++] = v;
  }
  if (!a?.them[i0]) return;
  const x = a.them;
  const y = b?.them[i0] ? b.them : x;
  let i = i0 + 1;
  const next = () => {
    const v = x[i] + (y[i] - x[i]) * k;
    i++;
    return v;
  };
  // (an angle: the short way round)
  const turn = () => {
    let d = y[i] - x[i];
    if (d > Math.PI) d -= Math.PI * 2;
    else if (d < -Math.PI) d += Math.PI * 2;
    return x[i++] + d * k;
  };
  const limb = (l: Limb) => {
    l.rx = turn();
    l.rz = turn();
    l.bend = turn();
    l.end = turn();
    l.roll = turn();
    l.wrist = turn();
  };
  limb(o.legL);
  limb(o.legR);
  limb(o.armL);
  limb(o.armR);
  o.nod = turn();
  o.turn = turn();
  o.lean = turn();
  o.lift = next();
  o.bend = turn();
  o.twist = turn();
  o.side = turn();
  o.roll = turn();
  o.yaw = turn();
  at.gx = next();
  at.gz = next();
  // (the crowd goes on under them: somebody going over would be put back, and go a bit further, and be put back)
  w.x = next();
  w.y = next();
  w.z = next();
  w.hop = next();
  w.yaw = turn();
  w.spin = turn();
  w.fall = next();
}

/** The ball, where it's drawn: in somebody's hands, a bit off where the game has it */
export function filmBall(b: object, x: number, y: number, z: number) {
  const f = film.taking?.ball;
  if (!f || f[0] || b !== film.ball) return;
  f[0] = 1;
  f[1] = x;
  f[2] = y;
  f[3] = z;
}

/** Nothing being kept, nor shown */
export function endFilm() {
  film.taking = film.from = film.to = film.mine.from = film.mine.to = null;
  film.ball = null;
  film.you = true;
}
