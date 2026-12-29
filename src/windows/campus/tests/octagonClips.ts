/* octagonClips — a blow taken off somebody really throwing it, and turned into what octagonPose.ts draws from.

   What comes in is motion capture (a .bvh file: a skeleton, and where every joint of it's turned to, frame by frame), of anybody, any
   size, facing any way, either foot in front. What goes out is the same numbers `STRIKE_KEYS` has, at parts of the way through the blow
   (0 the start, 1 as it lands, 2 the end): so a baked one lands exactly when the drawn one did and is over when it was, however long the
   one it was taken from took, and everything that's done to a drawn one (the pace, a feint, a wind-up, a southpaw, the reach put on
   whoever it's for) is done to it too.

   How: the joints are put on our own bones (the same directions, our lengths), stood where our guard stands; and then, frame by frame,
   the numbers are looked for that make octagonBody.ts draw that, by trying them (it's the body that's asked, so there's nothing here
   that has to agree with it about what a number means).

   Nothing here is in the game: it's run from tests/octagonClips.test.ts, on a desk. The captures themselves stay in tools/octagon/clips
   (which git is told to leave alone); only the numbers go in src/. */

import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { Body } from '../octagonBody';
import { C, CHANNELS, GUARD, ROUND, smooth, type Clip, type Pose } from '../octagonPose';

const v3 = () => new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

/** The joints that are gone by (L's their left) */
export const MARKS = ['hipL', 'hipR', 'neck', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'knL', 'knR', 'anL', 'anR', 'toeL', 'toeR'] as const;
export type Mark = (typeof MARKS)[number];
/** A moment of somebody: where those are (m, y up), and how the head's turned */
export type Frame = { at: Record<Mark, THREE.Vector3>; head: THREE.Quaternion };
export type Moves = Frame[];

/* ---- .bvh ---- */

type Joint = { name: string; parent: number; offset: THREE.Vector3; channels: string[] };
export type Bvh = { joints: Joint[]; frames: number[][]; dt: number };

/** A .bvh file read: only ever numbers and names out of it */
export function readBvh(text: string): Bvh {
  const words = text.split(/\s+/).filter(Boolean);
  let i = 0;
  const next = () => {
    if (i >= words.length) throw new Error('bvh: it stops short');
    return words[i++];
  };
  const number = () => {
    const x = Number(next());
    if (!Number.isFinite(x)) throw new Error(`bvh: not a number, at word ${i}`);
    return x;
  };
  const want = (w: string) => {
    const got = next();
    if (got.toUpperCase() !== w.toUpperCase()) throw new Error(`bvh: ${w} was wanted and it says ${got.slice(0, 40)}`);
  };
  const joints: Joint[] = [];
  const joint = (name: string, parent: number) => {
    const me = joints.length;
    const j: Joint = { name, parent, offset: v3(), channels: [] };
    joints.push(j);
    want('{');
    for (;;) {
      const w = next().toUpperCase();
      if (w === '}') return;
      if (w === 'OFFSET') j.offset.set(number(), number(), number());
      else if (w === 'CHANNELS') {
        const n = number();
        if (!Number.isInteger(n) || n < 0 || n > 6) throw new Error('bvh: that many channels');
        for (let k = 0; k < n; k++) j.channels.push(next().toLowerCase());
      } else if (w === 'JOINT') joint(next(), me);
      else if (w === 'END') {
        next();
        joint(`${name}.end`, me);
      } else throw new Error(`bvh: ${w.slice(0, 40)}?`);
      if (joints.length > 500) throw new Error('bvh: too many joints');
    }
  };
  want('HIERARCHY');
  want('ROOT');
  joint(next(), -1);
  want('MOTION');
  want('Frames:');
  const n = number();
  want('Frame');
  want('Time:');
  const dt = number();
  const wide = joints.reduce((s, j) => s + j.channels.length, 0);
  if (!Number.isInteger(n) || n < 1 || n > 200000) throw new Error('bvh: that many frames');
  const frames: number[][] = [];
  for (let f = 0; f < n; f++) {
    const row = new Array<number>(wide);
    for (let k = 0; k < wide; k++) row[k] = number();
    frames.push(row);
  }
  return { joints, frames, dt };
}

const AXES: Record<string, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: Y, z: new THREE.Vector3(0, 0, 1) };
/** Where every joint is, and how it's turned, at a frame (which needn't be a whole one) */
export function jointsAt(b: Bvh, frame: number) {
  const f = Math.min(b.frames.length - 1, Math.max(0, frame));
  const [f0, f1] = [Math.floor(f), Math.min(b.frames.length - 1, Math.floor(f) + 1)];
  const one = (row: number[]) => {
    const at: THREE.Vector3[] = [];
    const turn: THREE.Quaternion[] = [];
    let k = 0;
    const q = new THREE.Quaternion();
    b.joints.forEach((j, n) => {
      const p = j.offset.clone();
      const r = new THREE.Quaternion();
      for (const ch of j.channels) {
        const x = row[k++];
        const axis = AXES[ch[0]];
        if (!axis) throw new Error(`bvh: a channel called ${ch.slice(0, 40)}`);
        if (ch.endsWith('position')) p.setComponent('xyz'.indexOf(ch[0]), p.getComponent('xyz'.indexOf(ch[0])) + x);
        else r.multiply(q.setFromAxisAngle(axis, (x * Math.PI) / 180));
      }
      if (j.parent >= 0) {
        p.applyQuaternion(turn[j.parent]).add(at[j.parent]);
        r.premultiply(turn[j.parent]);
      }
      at[n] = p;
      turn[n] = r;
    });
    return { at, turn };
  };
  const a = one(b.frames[f0]);
  if (f1 === f0 || f === f0) return a;
  const c = one(b.frames[f1]);
  a.at.forEach((p, n) => p.lerp(c.at[n], f - f0));
  a.turn.forEach((r, n) => r.slerp(c.turn[n], f - f0));
  return a;
}

/** What a joint's likely to be called, by whoever made the skeleton (the upper arm's `sh`, not the collar bone; the thigh's `hip`) */
const CALLED: Record<Mark | 'head', string[]> = {
  hipL: ['leftupleg', 'lefthip', 'lhipjoint.end', 'lfemur', 'l_hip', 'lthigh', 'leftthigh'],
  hipR: ['rightupleg', 'righthip', 'rhipjoint.end', 'rfemur', 'r_hip', 'rthigh', 'rightthigh'],
  neck: ['neck', 'neck1', 'lowerneck'],
  shL: ['leftarm', 'leftshoulder.end', 'lhumerus', 'l_shoulder', 'lshldr', 'leftupperarm'],
  shR: ['rightarm', 'rightshoulder.end', 'rhumerus', 'r_shoulder', 'rshldr', 'rightupperarm'],
  elL: ['leftforearm', 'leftelbow', 'lradius', 'l_elbow', 'lforearm', 'leftlowerarm'],
  elR: ['rightforearm', 'rightelbow', 'rradius', 'r_elbow', 'rforearm', 'rightlowerarm'],
  wrL: ['lefthand', 'leftwrist', 'lwrist', 'l_wrist', 'lhand'],
  wrR: ['righthand', 'rightwrist', 'rwrist', 'r_wrist', 'rhand'],
  knL: ['leftleg', 'leftknee', 'ltibia', 'l_knee', 'lshin', 'leftshin', 'leftlowerleg'],
  knR: ['rightleg', 'rightknee', 'rtibia', 'r_knee', 'rshin', 'rightshin', 'rightlowerleg'],
  anL: ['leftfoot', 'leftankle', 'lfoot', 'l_ankle'],
  anR: ['rightfoot', 'rightankle', 'rfoot', 'r_ankle'],
  toeL: ['lefttoebase', 'lefttoe', 'ltoes', 'l_toe', 'ltoe', 'leftfoot.end'],
  toeR: ['righttoebase', 'righttoe', 'rtoes', 'r_toe', 'rtoe', 'rightfoot.end'],
  head: ['head'],
};
export type Bones = Partial<Record<Mark | 'head', string>>;
/** Which joint of the skeleton each of ours is: as it's said, or by what it's called */
export function bonesOf(b: Bvh, said: Bones = {}): Record<Mark | 'head', number> {
  const plain = (s: string) => s.toLowerCase().replace(/^.*[:|]/, '').replace(/^mixamorig/, '');
  const out = {} as Record<Mark | 'head', number>;
  for (const k of Object.keys(CALLED) as (Mark | 'head')[]) {
    const name = said[k];
    let n = name ? b.joints.findIndex((j) => j.name === name) : -1;
    if (name && n < 0) throw new Error(`clips: there's no joint called ${name.slice(0, 60)}`);
    for (const c of name ? [] : CALLED[k]) {
      n = b.joints.findIndex((j) => plain(j.name) === c);
      if (n >= 0) break;
    }
    if (n < 0) throw new Error(`clips: which joint's the ${k}? (say, in "bones")`);
    out[k] = n;
  }
  return out;
}

/** Somebody's frames, `from` one to another, `n` of them evenly; stood up if their up's z */
export function movesOf(b: Bvh, bones: Bones, at: number[], up: 'y' | 'z' = 'y', metres = 1): Moves {
  const which = bonesOf(b, bones);
  const stand = new THREE.Quaternion().setFromAxisAngle(AXES.x, up === 'z' ? -Math.PI / 2 : 0);
  const lie = stand.clone().invert();
  return at.map((f) => {
    const j = jointsAt(b, f);
    const frame = { at: {} as Record<Mark, THREE.Vector3>, head: j.turn[which.head].clone().premultiply(stand).multiply(lie) };
    for (const m of MARKS) frame.at[m] = j.at[which[m]].clone().applyQuaternion(stand).multiplyScalar(metres);
    return frame;
  });
}

/* ---- .fbx ---- */

/** An .fbx file's one take, as somebody at each of these times (s): the same as `movesOf` gives of a .bvh. Only its bones and what
    they do are read (nothing of what it looks like, and nothing it points at outside itself) */
export function fbxOf(data: ArrayBuffer): { root: THREE.Object3D; clip: THREE.AnimationClip; names: string[] } {
  const root = new FBXLoader().parse(data, '');
  const clip = root.animations[0];
  if (!clip) throw new Error("clips: there's nothing moving in it");
  const names: string[] = [];
  root.traverse((o) => void ((o as THREE.Bone).isBone && names.push(o.name)));
  return { root, clip, names };
}
export function movesOfFbx(f: ReturnType<typeof fbxOf>, bones: Bones, at: number[]): Moves {
  const which = bonesOf({ joints: f.names.map((name) => ({ name, parent: -1, offset: v3(), channels: [] })), frames: [], dt: 0 }, bones);
  const found = {} as Record<Mark | 'head', THREE.Object3D>;
  for (const k of Object.keys(which) as (Mark | 'head')[]) found[k] = f.root.getObjectByName(f.names[which[k]])!;
  const mixer = new THREE.AnimationMixer(f.root);
  mixer.clipAction(f.clip).play();
  return at.map((t) => {
    mixer.setTime(Math.min(f.clip.duration, Math.max(0, t)));
    f.root.updateMatrixWorld(true);
    const frame = { at: {} as Record<Mark, THREE.Vector3>, head: found.head.getWorldQuaternion(new THREE.Quaternion()) };
    for (const m of MARKS) frame.at[m] = found[m].getWorldPosition(v3());
    return frame;
  });
}

/* ---- onto our own bones ---- */

/** What the body draws for a pose, stood still at the middle facing ahead: the points that are gone by, one after another */
const TOP = new THREE.Vector3(0, 0.2, 0);
const NOSE = new THREE.Vector3(0, 0.1, 0.15);
const POINTS = MARKS.length + 2;
export function drawn(body: Body, pose: Pose, out = new Float64Array(POINTS * 3)): Float64Array {
  body.place(0, 0, 0, 1, pose);
  body.solve();
  const ps = [body.hip[0], body.hip[1], body.neck, body.shoulder[0], body.shoulder[1], body.elbow[0], body.elbow[1], body.fist[0], body.fist[1], body.knee[0], body.knee[1], body.ankle[0], body.ankle[1], body.ball[0], body.ball[1]];
  ps.forEach((p, i) => p.toArray(out, i * 3));
  v3().copy(TOP).applyQuaternion(body.qHead).add(body.neck).toArray(out, MARKS.length * 3);
  v3().copy(NOSE).applyQuaternion(body.qHead).add(body.neck).toArray(out, MARKS.length * 3 + 3);
  return out;
}
/** The same as a frame of somebody (so a drawn blow can be handed in as if it had been captured) */
export function frameOf(body: Body, pose: Pose): Frame {
  const d = drawn(body, pose);
  const at = {} as Record<Mark, THREE.Vector3>;
  MARKS.forEach((m, i) => (at[m] = v3().fromArray(d, i * 3)));
  return { at, head: body.qHead.clone() };
}

const flip = (f: Frame): Frame => {
  const at = {} as Record<Mark, THREE.Vector3>;
  for (const m of MARKS) {
    const o = (m.endsWith('L') ? m.slice(0, -1) + 'R' : m.endsWith('R') ? m.slice(0, -1) + 'L' : m) as Mark;
    at[m] = f.at[o].clone();
    at[m].x *= -1;
  }
  return { at, head: new THREE.Quaternion(f.head.x, -f.head.y, -f.head.z, f.head.w) };
};
const middle = (f: Frame) => v3().addVectors(f.at.hipL, f.at.hipR).multiplyScalar(0.5);

/** How somebody's to be turned to stand as `guard` does, going by the first frame: and whether they're the other way about */
function squared(first: Frame, guard: Frame, said?: boolean): { mirror: boolean; yaw: number } {
  const fit = (f: Frame) => {
    const [a0, b0] = [middle(f), middle(guard)];
    let [dot, cross] = [0, 0];
    const marks: Mark[] = ['anL', 'anR', 'hipL', 'hipR', 'shL', 'shR'];
    for (const m of marks) {
      const [a, b] = [v3().subVectors(f.at[m], a0), v3().subVectors(guard.at[m], b0)];
      dot += b.x * a.x + b.z * a.z;
      cross += b.x * a.z - b.z * a.x;
    }
    const yaw = Math.atan2(cross, dot);
    let off = 0;
    for (const m of marks) {
      const [a, b] = [v3().subVectors(f.at[m], a0).applyAxisAngle(Y, yaw), v3().subVectors(guard.at[m], b0)];
      // (as shapes: they needn't be the same size)
      off += Math.hypot(a.x / (Math.hypot(a.x, a.z) || 1) - b.x / (Math.hypot(b.x, b.z) || 1), a.z / (Math.hypot(a.x, a.z) || 1) - b.z / (Math.hypot(b.x, b.z) || 1));
    }
    return { yaw, off };
  };
  const [as, other] = [fit(first), fit(flip(first))];
  const mirror = said ?? other.off < as.off;
  return { mirror, yaw: (mirror ? other : as).yaw };
}

/** Somebody's frames on our bones, stood where our guard stands: what the body's to draw, frame by frame, and how far off the ground
    each foot is (0 down, 1 up) */
export function onto(body: Body, moves: Moves, mirror?: boolean): { want: Float64Array[]; air: [number, number][] } {
  const G = frameOf(body, GUARD);
  const g = drawn(body, GUARD).slice();
  const sq = squared(moves[0], G, mirror);
  const turned = moves.map((f) => {
    const m = sq.mirror ? flip(f) : f;
    const at = {} as Record<Mark, THREE.Vector3>;
    for (const k of MARKS) at[k] = m.at[k].clone().applyAxisAngle(Y, sq.yaw);
    const q = new THREE.Quaternion().setFromAxisAngle(Y, sq.yaw);
    return { at, head: m.head.clone().premultiply(q).multiply(q.clone().invert()) };
  });
  const first = turned[0];
  const len = (f: Frame, a: Mark, b: Mark) => f.at[a].distanceTo(f.at[b]);
  // (their size against ours: by the legs)
  const size = (len(G, 'hipL', 'knL') + len(G, 'knL', 'anL')) / (len(first, 'hipL', 'knL') + len(first, 'knL', 'anL'));
  const low = (['anL', 'anR'] as const).map((m) => Math.min(...turned.map((f) => f.at[m].y)));
  const [gm, m0] = [middle(G), middle(first)];
  const along = (from: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, far: number) => v3().subVectors(b, a).normalize().multiplyScalar(far).add(from);
  const head0 = first.head.clone().invert();
  const want: Float64Array[] = [];
  const air: [number, number][] = [];
  for (const f of turned) {
    const T = {} as Record<Mark, THREE.Vector3>;
    const mid = middle(f);
    const hips = v3().subVectors(mid, m0).multiplyScalar(size).add(gm);
    for (const s of ['L', 'R'] as const) {
      const [hip, sh, el, wr, kn, an, toe] = (['hip', 'sh', 'el', 'wr', 'kn', 'an', 'toe'] as const).map((k) => `${k}${s}` as Mark);
      T[hip] = along(hips, mid, f.at[hip], G.at[hip].distanceTo(gm));
      // (what's not one bone, but a back or a collar: as much longer or shorter than it was as theirs is)
      T.neck ??= along(hips, mid, f.at.neck, (G.at.neck.distanceTo(gm) * f.at.neck.distanceTo(mid)) / first.at.neck.distanceTo(m0));
      T[sh] = along(T.neck, f.at.neck, f.at[sh], (len(G, 'neck', sh) * len(f, 'neck', sh)) / len(first, 'neck', sh));
      T[el] = along(T[sh], f.at[sh], f.at[el], body.upper);
      T[wr] = along(T[el], f.at[el], f.at[wr], body.fore);
      T[kn] = along(T[hip], f.at[hip], f.at[kn], body.thigh);
      const up = along(T[kn], f.at[kn], f.at[an], body.shin);
      // (a foot that's down is where it went from where it started, on the canvas; one that's up hangs from its own knee)
      const high = (f.at[an].y - low[s === 'L' ? 0 : 1]) * size;
      const down = 1 - smooth(0.03, 0.1, high);
      const stood = v3().subVectors(f.at[an], first.at[an]).multiplyScalar(size).add(G.at[an]);
      stood.y = G.at[an].y + high;
      T[an] = up.lerp(stood, down);
      T[toe] = along(T[an], f.at[an], f.at[toe], len(G, an, toe));
      T[toe].y += (G.at[toe].y - T[toe].y) * down;
    }
    const w = new Float64Array(POINTS * 3);
    MARKS.forEach((m, i) => T[m].toArray(w, i * 3));
    const rel = f.head.clone().multiply(head0);
    for (const k of [0, 1]) {
      const from = v3().fromArray(g, (MARKS.length + k) * 3).sub(G.at.neck);
      from.applyQuaternion(rel).add(T.neck).toArray(w, (MARKS.length + k) * 3);
    }
    want.push(w);
    air.push([0, 1].map((i) => smooth(0.03, 0.1, (f.at[i ? 'anR' : 'anL'].y - low[i]) * size)) as [number, number]);
  }
  return { want, air };
}

/* ---- and the numbers that draw that ---- */

/** How much each point counts: the ends of things most, they're what's looked at */
const COUNTS = MARKS.map((m): number => (m.startsWith('wr') || m.startsWith('an') ? 2 : m.startsWith('toe') ? 0.7 : 1)).concat([0.8, 0.8]);
/** What can't be told from where the joints are: left as it's drawn */
const UNSEEN: C[] = [C.LRoll, C.RRoll, C.FKnee, C.BKnee];
const LEG = { front: C.FX, back: C.BX } as const;

/** `A x = b`, for a few dozen unknowns */
function solved(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
  const M = Float64Array.from(A);
  const x = Float64Array.from(b);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r * n + i]) > Math.abs(M[p * n + i])) p = r;
    if (Math.abs(M[p * n + i]) < 1e-14) return null;
    if (p !== i) {
      for (let c = 0; c < n; c++) [M[i * n + c], M[p * n + c]] = [M[p * n + c], M[i * n + c]];
      [x[i], x[p]] = [x[p], x[i]];
    }
    for (let r = i + 1; r < n; r++) {
      const k = M[r * n + i] / M[i * n + i];
      if (k === 0) continue;
      for (let c = i; c < n; c++) M[r * n + c] -= k * M[i * n + c];
      x[r] -= k * x[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) x[i] -= M[i * n + c] * x[c];
    x[i] /= M[i * n + i];
  }
  return x;
}

/** The pose that draws `want`, from `from`: tried, and tried again a little differently, till it's no nearer */
export function posed(body: Body, want: Float64Array, air: [number, number], from: Pose, spins: boolean): { pose: Pose; off: number } {
  const pose = Float64Array.from(from);
  // how far off the ground's seen, not looked for; and a leg's told where its ankle is from its hip all along, so it's there to go to
  for (const [i, k] of [[0, LEG.front], [1, LEG.back]] as const) {
    pose[k + 5] = air[i];
    if (air[i] < 0.25) {
      const [hip, an] = [v3().fromArray(want, i * 3), v3().fromArray(want, (11 + i) * 3)];
      an.sub(hip).divideScalar(body.leg);
      [pose[k + 6], pose[k + 7], pose[k + 8]] = [an.x, an.y, an.z];
    }
  }
  // and which way an elbow or a knee's out can be seen, near enough, wherever it's bent: so it's never looked for round the wrong side
  const out = (from: number, mid: number, end: number, k: number, turn: number) => {
    const [a, b, c] = [from, mid, end].map((i) => v3().fromArray(want, i * 3));
    const line = c.sub(a).normalize();
    b.sub(a);
    b.addScaledVector(line, -b.dot(line));
    if (b.length() < 0.04) return;
    b.normalize().applyAxisAngle(Y, -turn);
    [pose[k], pose[k + 1], pose[k + 2]] = [b.x, b.y, b.z];
  };
  out(3, 5, 7, C.LEx, pose[C.Turn]);
  out(4, 6, 8, C.REx, pose[C.Turn]);
  if (air[0] >= 0.25) out(0, 9, 11, C.FKx, 0);
  if (air[1] >= 0.25) out(1, 10, 12, C.BKx, 0);
  const free: number[] = [];
  for (let c = 0; c < CHANNELS; c++) {
    if (UNSEEN.includes(c) || (c === C.Turn && !spins)) continue;
    const leg = c >= C.BX ? 1 : 0;
    if (c >= C.FX) {
      const k = c - (leg ? C.BX : C.FX);
      if (k === 5) continue;
      // (where it's stood, while it's stood; where it's held, while it's up)
      if (k < 5 && air[leg] > 0.8) continue;
      if (k > 5 && air[leg] < 0.25) continue;
    }
    free.push(c);
  }
  const n = free.length;
  const m = POINTS * 3;
  const prior = Float64Array.from(pose);
  const HELD = 0.02;
  const cost = (p: Pose, r: Float64Array) => {
    const d = drawn(body, p);
    let sum = 0;
    for (let i = 0; i < m; i++) {
      r[i] = (d[i] - want[i]) * COUNTS[(i / 3) | 0];
      sum += r[i] * r[i];
    }
    for (let j = 0; j < n; j++) {
      r[m + j] = (p[free[j]] - prior[free[j]]) * HELD;
      sum += r[m + j] * r[m + j];
    }
    return sum;
  };
  const tidy = (p: Pose) => {
    p[C.PD] = Math.max(0, p[C.PD]);
    return p;
  };
  const r = new Float64Array(m + n);
  const r2 = new Float64Array(m + n);
  const J = new Float64Array((m + n) * n);
  const A = new Float64Array(n * n);
  const b = new Float64Array(n);
  let now = cost(pose, r);
  let mu = 1e-3;
  const trial = Float64Array.from(pose);
  for (let it = 0; it < 30 && now > 1e-9; it++) {
    const H = 1e-4;
    for (let j = 0; j < n; j++) {
      trial.set(pose);
      trial[free[j]] += H;
      cost(trial, r2);
      for (let i = 0; i < m + n; i++) J[i * n + j] = (r2[i] - r[i]) / H;
    }
    A.fill(0);
    b.fill(0);
    for (let i = 0; i < m + n; i++) {
      for (let j = 0; j < n; j++) {
        const x = J[i * n + j];
        if (x === 0) continue;
        b[j] -= x * r[i];
        for (let k = j; k < n; k++) A[j * n + k] += x * J[i * n + k];
      }
    }
    for (let j = 0; j < n; j++) for (let k = 0; k < j; k++) A[j * n + k] = A[k * n + j];
    let better = false;
    for (let tries = 0; tries < 8 && !better; tries++) {
      const D = Float64Array.from(A);
      for (let j = 0; j < n; j++) D[j * n + j] += mu * (A[j * n + j] + 1e-6);
      const step = solved(D, b, n);
      if (step) {
        trial.set(pose);
        for (let j = 0; j < n; j++) trial[free[j]] += step[j];
        const next = cost(tidy(trial), r2);
        if (next < now) {
          better = true;
          const gain = now - next;
          pose.set(trial);
          r.set(r2);
          now = next;
          mu = Math.max(1e-7, mu * 0.3);
          if (gain < 1e-10) it = 99;
          continue;
        }
      }
      mu *= 8;
    }
    if (!better) break;
  }
  // (how far off, a point: m)
  const d = drawn(body, pose);
  let off = 0;
  for (let i = 0; i < POINTS; i++) off += Math.hypot(d[i * 3] - want[i * 3], d[i * 3 + 1] - want[i * 3 + 1], d[i * 3 + 2] - want[i * 3 + 2]);
  return { pose, off: off / POINTS };
}

/** The parts of the way through a blow that are kept: a twelfth at a time */
export const PARTS = Array.from({ length: 25 }, (_, i) => i / 12);

/** A blow baked: `moves` is somebody at each of `PARTS` (see `movesOf`, and `framesFor`) */
export function bake(body: Body, moves: Moves, o: { mirror?: boolean; spins?: boolean } = {}): { clip: Clip; off: number; worst: number } {
  if (moves.length !== PARTS.length) throw new Error('clips: a frame for each of PARTS');
  const { want, air } = onto(body, moves, o.mirror);
  const poses: Pose[] = [];
  let [sum, worst] = [0, 0];
  let from: Pose = GUARD;
  want.forEach((w, k) => {
    let { pose, off } = posed(body, w, air[k], from, !!o.spins);
    // (stuck somewhere it shouldn't be: from the top, then, and whichever's nearer)
    if (off > 0.012) {
      const again = posed(body, w, air[k], GUARD, !!o.spins);
      if (again.off < off * 0.7) ({ pose, off } = again);
    }
    poses.push(pose);
    from = pose;
    sum += off;
    worst = Math.max(worst, off);
  });
  // it starts on guard and it ends on guard, whatever they were stood like
  const last = poses[poses.length - 1];
  const c: Record<string, number[]> = {};
  for (let ch = 0; ch < CHANNELS; ch++) {
    const home = GUARD[ch] + (ROUND.includes(ch) ? Math.PI * 2 * Math.round((last[ch] - GUARD[ch]) / (Math.PI * 2)) : 0);
    const [d0, d1] = [poses[0][ch] - GUARD[ch], last[ch] - home];
    const v = poses.map((p, k) => p[ch] - d0 * (1 - smooth(0, 0.4, PARTS[k])) - d1 * smooth(1.6, 2, PARTS[k]));
    v[0] = GUARD[ch];
    v[v.length - 1] = home;
    if (v.every((x) => Math.abs(x - GUARD[ch]) < 2e-3)) continue;
    c[ch] = v.map((x) => Math.round(x * 1e4) / 1e4);
  }
  return { clip: { p: PARTS.slice(), c }, off: sum / poses.length, worst };
}

/** The frames of a capture that `PARTS` are, for a blow that starts, lands and ends at these ones */
export const framesFor = (start: number, hit: number, end: number) => PARTS.map((p) => (p <= 1 ? start + p * (hit - start) : hit + (p - 1) * (end - hit)));
