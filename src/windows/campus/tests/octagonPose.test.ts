/* The fighters as they're drawn (octagonPose.ts, octagonBody.ts, octagonActor.ts), on the real bodies: that what's thrown ends up on
   what it's thrown at; that nothing ever jumps; that a foot that's down stays where it was put; and that nobody goes through the canvas. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { dress, readPeople, type HumanModel } from '../humans';
import { fightKit, paintOf, YOU_HOOPS, YOU_KEEPING, YOU_KIT } from '../kits';
import { Actor, drawPair } from '../octagonActor';
import { autopilot, endFight, startFight, stepFight } from '../octagonGame';
import { C } from '../octagonPose';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { fight, hands, say, since, type Landed } from '../octagonState';
import { stripped } from '../octagonStrip';
import { Tape } from '../octagonTape';
import { buildRunner, fitRig } from '../runner';

let bodies: Record<'m' | 'f', HumanModel>;
beforeAll(async () => {
  const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../../../public/campus/people.bin.gz', import.meta.url))));
  const { header, levels } = await readPeople(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  const all = dress(header, levels);
  const of = (name: string, sex: string) => stripped(all.find((m) => m.name === name && m.sex === sex)!);
  bodies = { m: of('tee-jeans', 'male'), f: of('sport', 'female') };
});

const DT = 1 / 60;
const actor = (b: 'm' | 'f', seed: number) => {
  const rig = buildRunner();
  return new Actor(rig, fitRig(rig, bodies[b].skeleton), seed);
};
/** Two of them in the middle, squared up this far apart */
function pair(a: 'm' | 'f', b: 'm' | 'f', far: number, leads: [1 | -1, 1 | -1] = [1, 1]) {
  startFight(0);
  fight.phase = 'fight';
  const [p, q] = fight.fighters;
  Object.assign(p, { x: -far / 2, z: 0, yaw: Math.PI / 2, lead: leads[0], act: 'guard' });
  Object.assign(q, { x: far / 2, z: 0, yaw: -Math.PI / 2, lead: leads[1], act: 'guard' });
  const actors: [Actor, Actor] = [actor(a, 0.37), actor(b, 1.81)];
  let last = fight.said;
  const step = (dt = DT) => {
    fight.clock += dt;
    fight.t += dt;
    for (const f of fight.fighters) {
      f.t += dt;
      if (f.strike) f.strike.t += dt * f.strike.pace;
    }
    for (const e of fight.events.slice(fight.events.length - (fight.said - last))) actors[e.on].feel(e, actors[e.by]);
    last = fight.said;
    drawPair(actors, dt);
  };
  for (let i = 0; i < 40; i++) step();
  return { actors, step, you: p, them: q };
}
type Bout = ReturnType<typeof pair>;
let nth = 0;
/** One thrown, right through; `at` when it lands */
function throwOne({ you, them, step, actors }: Bout, id: StrikeId, landed: Landed, at?: (gap: number, b: Bout) => void, pace = 1) {
  Object.assign(you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace, landed: null, feint: false } });
  const m = STRIKES[id];
  let there = false;
  while (you.strike!.t < m.end) {
    if (!there && you.strike!.t + DT * pace >= m.hit) {
      there = true;
      // (as the fight does it: it's known by the frame it gets there)
      you.strike!.landed = landed;
      step();
      say({ kind: 'land', by: 0, on: 1, strike: id, zone: m.zone, landed, power: 0.5 });
      const t = actors[0].touch(actors[1])!;
      at?.(t.with.distanceTo(t.on), { you, them, step, actors });
    } else step();
  }
  Object.assign(you, { act: 'guard', t: 0, strike: null });
}
const ALL = Object.keys(STRIKES) as StrikeId[];

describe('what is thrown ends up on what it is thrown at', () => {
  const LEADS = [[1, 1], [-1, 1], [1, -1], [-1, -1]] as [1 | -1, 1 | -1][];
  /** Every one of them, that near to as far as it goes; the ones that weren't within two and a half centimetres */
  const wide = (a: 'm' | 'f', b: 'm' | 'f', ids: StrikeId[], landed: (id: StrikeId) => Landed, most: number, set: (b: Bout) => void = () => {}, within = 0.025) => {
    const bad: string[] = [];
    for (const leads of LEADS) {
      for (const id of ids) {
        const m = STRIKES[id];
        const near = Math.max(0.64, m.near);
        for (const k of [0.1, most * 0.55, most]) {
          const far = near + (m.reach - near) * k;
          const p = pair(a, b, far, leads);
          set(p);
          for (let i = 0; i < 20; i++) p.step();
          throwOne(p, id, landed(id), (gap) => {
            if (!(gap < within)) bad.push(`${id} ${leads} at ${far.toFixed(2)}: ${(gap * 100).toFixed(1)} cm`);
          });
        }
      }
    }
    return bad;
  };
  it('two men, and two women, as near as they get and as far as it goes, whichever foot is in front', () => {
    expect(wide('m', 'm', ALL, () => 'clean', 1)).toEqual([]);
    expect(wide('f', 'f', ALL, () => 'clean', 1)).toEqual([]);
  });
  it('and somebody a head taller or shorter, from in close (nobody is ever matched with one, as it is)', () => {
    expect(wide('m', 'f', ALL, () => 'clean', 0.5, undefined, 0.05)).toEqual([]);
    expect(wide('f', 'm', ALL, () => 'clean', 0.5, undefined, 0.05)).toEqual([]);
  });
  it('a guard stops it on a glove or a forearm, and a shin on a shin', () => {
    const at = (zone: string) => ALL.filter((id) => STRIKES[id].zone === zone && id !== 'spinBackKick');
    for (const b of ['m', 'f'] as const) {
      expect(wide(b, b, at('head'), () => 'blocked', 1, (p) => Object.assign(p.them, { block: 1, low: false }))).toEqual([]);
      expect(wide(b, b, at('body'), () => 'blocked', 1, (p) => Object.assign(p.them, { block: 1, low: true }))).toEqual([]);
      expect(wide(b, b, at('leg'), () => 'checked', 1, (p) => Object.assign(p.them, { block: 1, low: true }))).toEqual([]);
    }
  });
  it('and one that is slipped goes past the side of their head', () => {
    for (const id of ['jab', 'cross', 'overhand'] as const) {
      const p = pair('m', 'm', 1.2);
      const m = STRIKES[id];
      let nearest = Infinity;
      Object.assign(p.you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false } });
      while (p.you.strike!.t < m.end) {
        if (p.them.act === 'guard' && p.you.strike!.t > m.hit - 0.13 && p.you.strike!.t < m.hit) Object.assign(p.them, { act: 'slip', t: 0, slipTo: 1 });
        if (p.you.strike!.t + DT >= m.hit) p.you.strike!.landed = 'slipped';
        p.step();
        const { neck, qHead } = p.actors[1].body;
        const head = new THREE.Vector3(0, 0.12, 0.03).applyQuaternion(qHead).add(neck);
        nearest = Math.min(nearest, head.distanceTo(p.actors[0].body.fist[m.side === 'lead' ? 0 : 1]));
      }
      // (a head's about ten centimetres from its middle to its side)
      expect(nearest, id).toBeGreaterThan(0.1);
    }
  });
});

describe('real fights, from the first bell', () => {
  /** Where everything is, as it's drawn: off the rig itself, and not what it was told */
  const NAMES = ['head', 'left fist', 'right fist', 'left elbow', 'right elbow', 'left knee', 'right knee', 'left ankle', 'right ankle', 'hips'];
  const places = (a: Actor) => {
    const { rig, fore } = a.body;
    rig.root.updateMatrixWorld(true);
    const at = (o: THREE.Object3D, y = 0) => new THREE.Vector3(0, y, 0).applyMatrix4(o.matrixWorld);
    return [at(rig.neck, 0.15), at(rig.elbow[0], -fore), at(rig.elbow[1], -fore), ...[...rig.elbow, ...rig.knee, ...rig.ankle, rig.root].map((o) => at(o))];
  };

  it('nothing jumps, nobody goes through the canvas, a foot that is down stays down, and it is all drawn where it was worked out to be', () => {
    const random = Math.random;
    let seed = 7;
    Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const jerks: { by: number; what: string }[] = [];
    let [slid, off, deep, thrown, downs] = [{ by: 0, what: '' }, 0, 0, 0, 0];
    const slides: number[] = [];
    const acts = new Set<string>();
    try {
      for (const [foe, sex] of [[0, 'm'], [2, 'f'], [4, 'm'], [1, 'f']] as const) {
        autopilot(0.8);
        startFight(foe);
        const actors: [Actor, Actor] = [actor(sex, 0.37), actor(sex, 1.81)];
        const trail: THREE.Vector3[][][] = [[], []];
        const feet = [0, 1].map(() => [0, 1].map(() => ({ x: 0, z: 0, down: false })));
        let last = 0;
        let was = '';
        for (let t = 0; t < 45 && !(fight.phase === 'result' && fight.t > 3); t += DT) {
          hands.skip = fight.phase === 'walkout' || fight.phase === 'faceoff' || fight.phase === 'corner';
          stepFight(DT);
          for (const e of since(last).fresh) {
            actors[e.on].feel(e, actors[e.by]);
            if (e.kind === 'throw') thrown++;
            if (e.kind === 'down') downs++;
          }
          last = fight.said;
          drawPair(actors, DT);
          // (they're put on their marks for a round, and stood up for the cards: the picture's cut to it)
          const cut = was !== fight.phase && (fight.phase === 'fight' || fight.phase === 'result');
          was = fight.phase;
          actors.forEach((a, w) => {
            const f = fight.fighters[w];
            acts.add(f.act);
            const what = `${t.toFixed(2)} ${f.act} ${f.strike?.id ?? ''} ${f.strike?.t.toFixed(2) ?? ''} ${f.strike?.landed ?? ''}`;
            const now = places(a);
            now.forEach((p, i) => {
              if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`no such place: ${NAMES[i]} ${what}`);
              deep = Math.min(deep, p.y);
            });
            if (!a.doll) for (const i of [0, 1]) off = Math.max(off, now[1 + i].distanceTo(a.body.fist[i]), now[7 + i].distanceTo(a.body.ankle[i]));
            const h = trail[w];
            if (cut) h.length = 0;
            h.push(now);
            if (h.length > 3) h.shift();
            if (h.length === 3) now.forEach((p, i) => jerks.push({ by: p.clone().sub(h[1][i]).sub(h[1][i].clone().sub(h[0][i])).length(), what: `${NAMES[i]} ${what}` }));
            a.body.feet.forEach((foot, i) => {
              const { x, z } = a.body.ball[i];
              const down = !a.doll && foot.k >= 1 && a.body.at[a.body.isLead(i) ? C.FAir : C.BAir] < 0.01;
              const p = feet[w][i];
              const by = Math.hypot(x - p.x, z - p.z);
              if (down && p.down && !cut) slides.push(by);
              if (down && p.down && !cut && by > slid.by) slid = { by, what };
              feet[w][i] = { x, z, down };
            });
          });
        }
      }
    } finally {
      Math.random = random;
      autopilot(null);
      endFight();
    }
    jerks.sort((a, b) => b.by - a.by);
    const worst = jerks[0];
    // (enough of a fight to have seen it all)
    expect(thrown).toBeGreaterThan(120);
    expect(downs).toBeGreaterThan(0);
    for (const act of ['guard', 'strike', 'hit', 'down', 'rise']) expect(acts).toContain(act);
    expect(off).toBeLessThan(1e-6);
    expect(deep).toBeGreaterThan(-0.001);
    // how far off where it'd have got to by going on as it was, a frame later (m): a head that's just been hit's the most there is
    expect(worst.by, worst.what).toBeLessThan(0.45);
    expect(jerks[Math.floor(jerks.length / 1000)].by).toBeLessThan(0.13);
    // (the odd one's dragged a little, at the very end of a long one: hardly ever, and not far)
    expect(slid.by, slid.what).toBeLessThan(0.09);
    expect(slides.filter((by) => by > 0.02).length / slides.length).toBeLessThan(0.002);
  }, 30000);
});

describe('the tape', () => {
  it('has the last of it back as it was, and what is between two frames; and as far back as a count goes', () => {
    const row = new Float32Array(4);
    const tape = new Tape(() => [row]);
    for (let i = 0; i <= 20 * 120; i++) {
      row.fill(i / 120);
      tape.keep(i / 120);
    }
    const [from, to] = tape.span()!;
    expect(to - from).toBeGreaterThan(15.5);
    for (const t of [from, 7.123, 12.345, 19.9]) {
      expect(tape.show(t)).toBe(true);
      expect(row[0]).toBeCloseTo(t, 3);
    }
    // (a fight begun again: none of the last one)
    row.fill(-1);
    tape.keep(0);
    expect(tape.span()).toEqual([0, 0]);
  });
});

describe('what they have on', () => {
  it('is their own, and nobody else has any of it', () => {
    const code = (k: Parameters<typeof paintOf>[0]) => Math.floor((paintOf(k).keeper - 1) / 16);
    expect(code(fightKit('m', '#b3122b', '#ffffff'))).toBe(3);
    expect(code(fightKit('f', '#b3122b', '#ffffff'))).toBe(4);
    expect(code(YOU_KIT)).toBe(0);
    expect(code(YOU_KEEPING)).toBe(0);
    expect([code(YOU_HOOPS.m), code(YOU_HOOPS.f)]).toEqual([1, 2]);
  });
  it('and under it is a whole body, bare feet flat on the ground', () => {
    for (const b of ['m', 'f'] as const) {
      const g = bodies[b].lods[0];
      const pos = g.getAttribute('position').array;
      expect(pos.every((x) => Number.isFinite(x))).toBe(true);
      let least = Infinity;
      for (let i = 1; i < pos.length; i += 3) least = Math.min(least, pos[i]);
      expect(least).toBeGreaterThan(-0.005);
      expect(least).toBeLessThan(0.02);
    }
  });
});
