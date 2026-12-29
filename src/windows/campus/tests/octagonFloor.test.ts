/* Put down, and getting up again (octagonActor.ts, octagonFloor.ts, and the ragdoll under them): that somebody on the canvas is on it, not
   in it or over it; that they get up from it in one piece, a bit at a time; and that somebody rocked sways, and is still drawn whole. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { bodiesIn, type HumanModel } from '../humans';
import { Actor, drawPair } from '../octagonActor';
import { endFight, RISE, startFight } from '../octagonGame';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { fight, say } from '../octagonState';
import { letGo, Part, spotAt, stance, stepRagdoll, type Around, type Build, type Ragdoll } from '../ragdoll';
import { buildRunner, fitRig } from '../runner';
import { inFloor, overFloor, rodsOf } from './octagonLook';

const DT = 1 / 60;
let bodies: Record<'m' | 'f', HumanModel>;
beforeAll(async () => {
  const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../../../public/campus/fighters.bin.gz', import.meta.url))));
  const all = await bodiesIn(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  bodies = { m: all.find((m) => m.sex === 'male')!, f: all.find((m) => m.sex === 'female')! };
});

/** One thrown and landed clean, by a man or a woman on another; then `after` every frame from there (seconds since), for `secs` */
function landed(sex: 'm' | 'f', id: StrikeId, secs: number, after: (t: number, them: Actor) => void, frame: (n: number) => number = () => DT) {
  startFight(0);
  fight.phase = 'fight';
  const [you, them] = fight.fighters;
  const far = STRIKES[id].reach * 0.85;
  Object.assign(you, { x: -far / 2, z: 0, yaw: Math.PI / 2, act: 'guard' });
  Object.assign(them, { x: far / 2, z: 0, yaw: -Math.PI / 2, act: 'guard' });
  const actors: [Actor, Actor] = [0.37, 1.81].map((seed) => {
    const rig = buildRunner();
    return new Actor(rig, fitRig(rig, bodies[sex].skeleton), seed);
  }) as [Actor, Actor];
  let last = fight.said;
  const step = (dt = DT) => {
    fight.clock += dt;
    fight.t += dt;
    for (const f of fight.fighters) {
      f.t += dt;
      if (f.strike) f.strike.t += dt;
      f.rocked = Math.max(0, f.rocked - dt);
    }
    for (const e of fight.events.slice(fight.events.length - (fight.said - last))) actors[e.on].feel(e, actors[e.by]);
    last = fight.said;
    drawPair(actors, dt);
  };
  for (let i = 0; i < 40; i++) step();
  const m = STRIKES[id];
  Object.assign(you, { act: 'strike', t: 0, strike: { id, n: 1, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
  while (you.strike!.t + DT < m.hit) step();
  you.strike!.landed = 'clean';
  step();
  say({ kind: 'land', by: 0, on: 1, strike: id, zone: m.zone, landed: 'clean', power: 0.9 });
  for (let [t, n] = [0, 0]; t < secs; n++) {
    const dt = frame(n);
    after(t, actors[1]);
    step(dt);
    t += dt;
    if (you.strike && you.strike.t >= m.end) Object.assign(you, { act: 'guard', t: 0, strike: null });
  }
  endFight();
}

const headOf = (a: Actor) => rodsOf(a).find((r) => r.name === 'head')!.a.clone();

describe('put down, and up again', () => {
  const UP_AT = 2.2;
  for (const [sex, id, how] of [['m', 'cross', 'on their back'], ['f', 'cross', 'on their back'], ['m', 'leadBodyHook', 'on their front'], ['f', 'rearHeadKick', 'by a kick']] as const) {
    it(`${sex === 'm' ? 'a man' : 'a woman'}, ${how}: on the canvas and not in it, and up off it a bit at a time`, () => {
      let [deep, over, jump, low, up] = [0, 0, 0, 9, 0];
      const trail: ReturnType<typeof headOf>[] = [];
      landed(sex, id, UP_AT + RISE + 0.5, (t, a) => {
        const f = fight.fighters[1];
        if (t === 0) {
          Object.assign(f, { act: 'down', t: 0, rising: 0, lay: null });
          fight.phase = 'count';
        } else if (f.act === 'down') {
          f.rising = Math.min(1, Math.max(0, (t - 0.9) / (UP_AT - 0.9)));
          if (t >= UP_AT) {
            if (f.lay) Object.assign(f, { x: f.lay.x, z: f.lay.z, yaw: f.lay.yaw });
            Object.assign(f, { act: 'rise', t: 0 });
          }
        } else if (f.act === 'rise' && f.t >= RISE) {
          Object.assign(f, { act: 'guard', t: 0, lay: null, rising: 0 });
          fight.phase = 'fight';
        }
        if (t === 0) return;
        const rods = rodsOf(a);
        const head = headOf(a);
        deep = Math.max(deep, inFloor(rods).by);
        // (once they've landed, and for as long as they're down or getting up, something of them's on the canvas)
        if (t > 0.9) over = Math.max(over, overFloor(rods));
        if (t > 0.9 && t < 1.3) low = Math.min(low, head.y);
        trail.push(head);
        if (trail.length > 3) trail.shift();
        if (trail.length === 3) jump = Math.max(jump, head.clone().sub(trail[1]).sub(trail[1].clone().sub(trail[0])).length());
        up = head.y;
        expect(Number.isFinite(head.x + head.y + head.z)).toBe(true);
      });
      expect(deep).toBeLessThan(0.06);
      expect(over).toBeLessThan(0.05);
      // (flat out, to begin with; and stood up at the end of it, having got there without a jump)
      expect(low).toBeLessThan(0.3);
      expect(up).toBeGreaterThan(1.2);
      expect(jump).toBeLessThan(0.15);
    });
  }
});

describe('whatever the frames are', () => {
  const FRAMES: [string, (n: number) => number][] = [
    ['quick ones', () => 1 / 144],
    ['slow ones', () => 1 / 30],
    ['one that hangs, now and then, and ones with no time in them', (n) => (n % 37 === 20 ? 0.25 : n % 5 === 3 ? 0 : 1 / 60)],
  ];
  for (const [name, frame] of FRAMES) {
    it(`${name}: down, and up, and all there`, () => {
      const UP_AT = 1.4;
      let [deep, up, worst] = [0, 0, 0];
      let was: ReturnType<typeof headOf> | null = null;
      landed('m', 'cross', UP_AT + RISE + 0.6, (t, a) => {
        const f = fight.fighters[1];
        if (t === 0) {
          Object.assign(f, { act: 'down', t: 0, rising: 0, lay: null, rocked: 1 });
          fight.phase = 'count';
        } else if (f.act === 'down') {
          f.rising = Math.min(1, Math.max(0, (t - 0.6) / (UP_AT - 0.6)));
          if (t >= UP_AT) {
            if (f.lay) Object.assign(f, { x: f.lay.x, z: f.lay.z, yaw: f.lay.yaw });
            Object.assign(f, { act: 'rise', t: 0 });
          }
        } else if (f.act === 'rise' && f.t >= RISE) {
          Object.assign(f, { act: 'guard', t: 0, lay: null, rising: 0, rocked: 1 });
          fight.phase = 'fight';
        }
        const rods = rodsOf(a);
        for (const r of rods) expect(Number.isFinite(r.a.x + r.a.y + r.a.z + r.b.x + r.b.y + r.b.z), r.name).toBe(true);
        const head = headOf(a);
        if (t > 0) deep = Math.max(deep, inFloor(rods).by);
        // (no further in a frame than anybody goes in the longest of them)
        if (was && t > 0) worst = Math.max(worst, head.distanceTo(was));
        was = head;
        up = head.y;
      }, frame);
      expect(deep).toBeLessThan(0.1);
      expect(worst).toBeLessThan(0.9);
      expect(up).toBeGreaterThan(1.2);
    });
  }
});

describe('rocked, and still on their feet', () => {
  it('sways: the head goes with it and comes back, and nothing of them jumps', () => {
    let [jump, far] = [0, 0];
    const trail: ReturnType<typeof headOf>[] = [];
    let from: ReturnType<typeof headOf> | null = null;
    let end = () => headOf(null as never);
    landed('m', 'leadHook', 3, (t, a) => {
      const f = fight.fighters[1];
      if (t === 0) Object.assign(f, { act: 'hit', t: 0, rocked: 2 });
      else if (f.act === 'hit' && f.t > 0.35) Object.assign(f, { act: 'guard', t: 0 });
      const head = headOf(a);
      from ??= head;
      far = Math.max(far, Math.hypot(head.x - from.x, head.z - from.z));
      trail.push(head);
      if (trail.length > 3) trail.shift();
      if (trail.length === 3) jump = Math.max(jump, head.clone().sub(trail[1]).sub(trail[1].clone().sub(trail[0])).length());
      end = () => head;
      expect(a.doll).toBeNull();
    });
    expect(far).toBeGreaterThan(0.12);
    expect(jump).toBeLessThan(0.2);
    expect(end().y).toBeGreaterThan(1.3);
  });
});

describe('a fighter on the canvas, with a hand in their own leg', () => {
  // (ragdoll.ts's spots: a left hand, and the middle of a left thigh)
  const [HAND, THIGH] = [19, 6];
  const B: Build = { hip: [0.09, 0.93, 0], thigh: 0.42, shin: 0.42, waist: 0.12, shoulder: [0.19, 1.42, 0], upper: 0.28, fore: 0.25, neck: [0, 1.5, 0] };
  const flat: Around = { floor: () => 0, wall: () => false, hulls: [], poles: [] };
  const gap = (r: Ragdoll) => {
    const [a, b] = [spotAt(r, HAND), spotAt(r, THIGH)];
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) - a[3] - b[3];
  };
  /** The furthest it's let be put out of it in a frame (m): 10.9 cm as it is, and 17.2 with nothing holding it to GENTLY */
  const OUT_BY = 0.13;
  it('has it put out of it, and no faster than they are eased out of themselves: it is not thrown out', () => {
    const s = stance();
    s.y = B.hip[1];
    // (the arm swung in across them, about the way they are facing: the hand is in the top of the thigh)
    [s.turns[Part.ArmL * 4 + 2], s.turns[Part.ArmL * 4 + 3]] = [Math.sin(-0.1), Math.cos(-0.1)];
    const r = letGo(B, 1, s, 0, 0, 0, 0.5);
    r.whole = true;
    const from = gap(r);
    expect(from).toBeLessThan(0);
    stepRagdoll(r, DT, flat);
    const to = gap(r);
    expect(to).toBeGreaterThan(0);
    expect(to - from).toBeLessThan(OUT_BY);
  });
});
