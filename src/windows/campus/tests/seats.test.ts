/* People who were sat down (seats.ts): bumped off it, they get up, walk back, turn round and sit down; nobody slides anywhere on their bottom. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Act, blank, bumpPeople, hitPerson, knockPerson, people, punchPerson, stepCrowd, type Person } from '../crowdSim';
import { HIP, SHIN, THIGH, limb, offSeat, poseOf, type Pose } from '../crowdPose';
import { initialPlayer, type PlayerState } from '../runner';
import { getUp, kneesUp } from '../seats';
import { groundAt } from '../world';
import { mulberry } from './seeded';

const DT = 1 / 60;
const [X, Z] = [-140, 128];
let s: PlayerState;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const blankPose = (): Pose => ({ legL: limb(), legR: limb(), armL: limb(), armR: limb(), nod: 0, turn: 0, lean: 0, lift: 0 });

const KINDS = ['knees up', 'legs out', 'bench', 'table'] as const;
/** Somebody sat on open grass, one way or another */
function sat(how: (typeof KINDS)[number], yaw = 0.7): Person {
  const w = blank('sit');
  while (how === 'knees up' ? !kneesUp(w) : how === 'legs out' ? kneesUp(w) : false) w.seed = Math.random();
  if (how === 'bench') w.seat = 0.505;
  if (how === 'table') Object.assign(w, { seat: 0.465, tucked: true });
  w.look.size = 1;
  Object.assign(w, { home: [X, Z, yaw], x: X, z: Z, rx: X, rz: Z, y: groundAt(X, Z), yaw, far: 5 });
  people.length = 0;
  people.push(w);
  return w;
}

/** Where Crowd.tsx draws their hips and their ankles (left, right), in the world */
function drawn(w: Person, t: number) {
  const o = poseOf(w, t, blankPose());
  let along = 0;
  if (w.afoot && w.afoot.u < 1) along = offSeat(w, o, w.afoot.u, t, 1);
  const f = [Math.sin(w.yaw), Math.cos(w.yaw)];
  // (in the plane they face along: how far ahead, and how high)
  const at = (up: number, a: number): [number, number] => [along + Math.sin(a) * up, o.lift + Math.cos(a) * up];
  const hips = at(HIP[1], o.lean);
  const ankle = (l: Pose['legL']): [number, number] => {
    const a = l.rx + o.lean;
    return [hips[0] - THIGH * Math.sin(a) - SHIN * Math.sin(a + l.bend), hips[1] - THIGH * Math.cos(a) - SHIN * Math.cos(a + l.bend)];
  };
  const out = ([a, h]: [number, number]) => [w.x + f[0] * a, h, w.z + f[1] * a] as const;
  return { hips: out(hips), feet: [out(ankle(o.legL)), out(ankle(o.legR))] };
}
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]);

type Seen = { up: number; back: number; slid: number; leapt: number; backwards: number; secs: number; low: number; high: number; dragged: number; far: number };
/** Through it, till they're sat again (or `secs`) */
function watch(w: Person, secs = 25): Seen {
  const out: Seen = { up: 0, back: 0, slid: 0, leapt: 0, backwards: 0, secs: 0, low: 9, high: 0, dragged: 0, far: 0 };
  let was = drawn(w, 0);
  let wasAt = [w.x, w.z];
  let wasUp = w.afoot?.u;
  for (let t = DT; t < secs; t += DT) {
    stepCrowd(DT, s, () => false);
    const now = drawn(w, t);
    const down = w.react === Act.Knocked || w.react === Act.Down || w.react === Act.GetUp;
    const at = [w.x, w.z];
    const v = Math.hypot(at[0] - wasAt[0], at[1] - wasAt[1]) / DT;
    out.far = Math.max(out.far, Math.hypot(w.x - X, w.z - Z));
    if (!down) {
      // (their middle, as it's drawn, goes nowhere in a frame it couldn't have)
      out.leapt = Math.max(out.leapt, gap(now.hips, was.hips), Math.abs(now.hips[1] - was.hips[1]));
      if (w.kind === 'sit' && wasUp === undefined) out.slid += v * DT;
      if (w.afoot?.u === 1 && w.gait > 0.9 && v > 0.8) {
        out.back += DT;
        const way = Math.atan2(at[0] - wasAt[0], at[1] - wasAt[1]);
        // (a step to the side, or back, once they're there, is another thing)
        if (Math.abs(wrap(way - w.yaw)) > 1.2 && Math.hypot(w.x - X, w.z - Z) > 1) out.backwards += DT;
      }
      if (w.afoot && w.afoot.u < 1 && w.react === Act.None && !w.vx && !w.vz) {
        for (const i of [0, 1]) {
          out.low = Math.min(out.low, now.feet[i][1]);
          out.high = Math.max(out.high, now.feet[i][1]);
          if (w.afoot.u > 0.36 && wasUp !== undefined && wasUp > 0.36) out.dragged = Math.max(out.dragged, gap(now.feet[i], was.feet[i]) / DT);
        }
      }
      if (w.afoot?.u === 1) out.up += DT;
    }
    was = now;
    wasAt = at;
    wasUp = w.afoot?.u;
    out.secs = t;
    if (w.kind === 'sit' && t > 0.3 && !w.react) break;
  }
  return out;
}

beforeEach(() => {
  vi.spyOn(Math, 'random').mockImplementation(mulberry(11));
  s = initialPlayer();
  // (off to one side, out of the way)
  Object.assign(s, { x: X + 14, z: Z + 9, y: groundAt(X + 14, Z + 9) });
});
afterEach(() => {
  people.length = 0;
  vi.restoreAllMocks();
});

describe('bumped off where they were sat', () => {
  for (const how of KINDS)
    it(`gets up, walks back, turns round and sits down again: ${how}`, () => {
      for (const [what, hit] of [
        ['run into', (w: Person) => void bumpPeople(w.x - 0.2, w.z, 0.3, w.y, 6, 1.5, false, 'you')],
        ['hit by a snowball', (w: Person) => hitPerson(w, 9, -5)],
        ['punched', (w: Person) => punchPerson(w, 2.3, 0.4, 1, 1)],
        ['knocked flying', (w: Person) => knockPerson(w, 9, 3, true, false)],
        ['shoved well off it', (w: Person) => { Object.assign(w, { ox: 3.2, oz: -1.4, x: w.x + 3.2, z: w.z - 1.4 }); getUp(w, 1); }],
      ] as const) {
        const w = sat(how);
        hit(w);
        const o = watch(w);
        const at = `${how}, ${what}: ${JSON.stringify(o, (_k, v) => (typeof v === 'number' ? +v.toFixed(3) : v))}`;
        if (process.env.SAY) console.error(at);
        // (up, and sat again where they were, the way they were)
        expect(o.up, at).toBeGreaterThan(0.4);
        expect(w.kind, at).toBe('sit');
        expect(w.afoot, at).toBeUndefined();
        expect(Math.hypot(w.x - X, w.z - Z), at).toBeLessThan(0.02);
        expect(Math.abs(wrap(w.yaw - 0.7)), at).toBeLessThan(0.1);
        expect(o.secs, at).toBeLessThan(18);
        // (not on their bottom)
        expect(o.slid, at).toBeLessThan(0.05);
        expect(o.leapt, at).toBeLessThan(0.09);
        expect(o.backwards, at).toBeLessThan(0.3);
        // (their feet on the ground, and where they put them)
        expect(o.low, at).toBeGreaterThan(0.0);
        expect(o.high, at).toBeLessThan(0.3);
        expect(o.dragged, at).toBeLessThan(0.5);
      }
    });
});
