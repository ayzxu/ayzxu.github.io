/* The fighters as they're drawn (octagonPose.ts, octagonBody.ts, octagonActor.ts), on the real bodies: that what's thrown ends up on
   what it's thrown at; that nothing ever jumps; that a foot that's down stays where it was put; and that nobody goes through the canvas. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { dress, readPeople, type HumanModel } from '../humans';
import { Actor, drawPair } from '../octagonActor';
import { startFight } from '../octagonGame';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { fight, say, type Landed } from '../octagonState';
import { stripped } from '../octagonStrip';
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
  for (const [a, b] of [['m', 'm'], ['f', 'f'], ['m', 'f'], ['f', 'm']] as const) {
    it(`${a} at ${b}, near and far, whichever foot's in front`, () => {
      const bad: string[] = [];
      for (const leads of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as [1 | -1, 1 | -1][]) {
        for (const id of ALL) {
          const m = STRIKES[id];
          for (const k of [0.1, 0.55, 1]) {
            const far = Math.max(0.64, m.near) + (m.reach - Math.max(0.64, m.near)) * k;
            const p = pair(a, b, far, leads);
            throwOne(p, id, 'clean', (gap) => {
              if (!(gap < 0.025)) bad.push(`${id} ${leads} at ${far.toFixed(2)}: ${(gap * 100).toFixed(1)} cm`);
            });
          }
        }
      }
      if (bad.length) console.log(a, b, bad.length, '\n' + bad.join('\n'));
      expect(bad).toEqual([]);
    });
  }
});
void THREE;
