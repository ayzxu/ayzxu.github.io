import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CLIMB, CREST, CROSS, FOOT, HALF, HEAD, ROUND, WAIT, carAt, carFloor, carried } from '../bayGondola';
import { ROOF } from '../bayTerminal';
import { WORLDS, chunkFromRaw, resetOutskirts, setWorlds, worldFromManifest } from '../outskirts';
import { sim } from '../sim';
import { floorAt, groundAt, standAt } from '../world';

/* The gondola up to the park on the Transit Center (bayGondola.ts), on the
   real chunks it stands in. */

const fixtures = join(process.cwd(), 'src', 'windows', 'campus', 'tests', 'fixtures', 'worlds');
const DX = 32768;
const TRIP = CLIMB + CROSS;

beforeEach(() => {
  const def = WORLDS.find((d) => d.id === 'sanfrancisco')!;
  const world = worldFromManifest(JSON.parse(readFileSync(join(fixtures, def.id, 'manifest.json'), 'utf8')), def);
  setWorlds([world]);
  const dir = join(fixtures, def.id, 'chunks');
  for (const f of readdirSync(dir)) chunkFromRaw(`${def.id}/${f.replace('.json', '')}`, JSON.parse(readFileSync(join(dir, f), 'utf8')), world);
});
afterEach(() => {
  resetOutskirts();
  sim.time = 0;
});

describe('the gondola up to the park', () => {
  it('waits in the square, on the ground, and on the lawn, on the roof', () => {
    for (const t of [0, WAIT / 2, WAIT - 0.01, ROUND, ROUND + 3]) {
      const c = carAt(t);
      expect([c.x + DX, c.z]).toEqual(FOOT);
      expect(c.y - groundAt(FOOT[0] - DX, FOOT[1])).toBeCloseTo(0.25, 6);
    }
    for (const t of [WAIT + TRIP, WAIT + TRIP + WAIT / 2, 2 * WAIT + TRIP - 0.01]) {
      const c = carAt(t);
      expect(c.x + DX).toBeCloseTo(HEAD[0], 6);
      expect(c.z).toBeCloseTo(HEAD[1], 6);
      expect(c.y - ROOF).toBeCloseTo(0.12, 6);
    }
  });

  it('goes up and comes back the same way, with never a jolt', () => {
    let last = carAt(0);
    for (let t = 0.02; t <= ROUND + 0.001; t += 0.02) {
      const c = carAt(t);
      // (no faster than 3 m/s at its quickest)
      expect(Math.hypot(c.x - last.x, c.y - last.y, c.z - last.z)).toBeLessThan(0.06);
      last = c;
    }
    const [up, down] = [carAt(WAIT + 7), carAt(ROUND - 7)];
    expect(down.x).toBeCloseTo(up.x, 6);
    expect(down.y).toBeCloseTo(up.y, 6);
  });

  it('clears the roof’s parapet with its floor, and sets down inside it', () => {
    // where its line crosses the building's edge, 3 m of the 9 from the mast's head to the lawn:
    // from its front edge coming to the parapet to its back edge leaving it, over the parapet's 1.1 m
    let crossed = false;
    for (let t = WAIT; t <= WAIT + TRIP; t += 0.05) {
      const c = carAt(t);
      const past = (c.x + DX - CREST[0]) / (HEAD[0] - CREST[0]);
      if (past < (3 - HALF) / 9 || past > (3 + HALF) / 9) continue;
      crossed = true;
      expect(c.y - ROOF).toBeGreaterThan(1.1 + 0.15);
    }
    expect(crossed).toBe(true);
    // on the lawn, the building under it and no drop beside it
    sim.time = WAIT + TRIP + 1;
    const [x, z] = [HEAD[0] - DX, HEAD[1]];
    expect(standAt(x, z).roof || standAt(x, z).y > ROOF).toBe(true);
    expect(floorAt(x, z, ROOF + 0.5)).toEqual({ y: ROOF + 0.12, deck: false });
  });

  it('is a floor where it is, a step up at most, and not where it isn’t', () => {
    sim.time = 2;
    const [x, z] = [FOOT[0] - DX, FOOT[1]];
    const ground = groundAt(x, z);
    expect(carFloor(x, z, ground)).toBeCloseTo(ground + 0.25, 6);
    expect(carFloor(x + HALF - 0.05, z - HALF + 0.05, ground)).toBeCloseTo(ground + 0.25, 6);
    expect(carFloor(x + HALF + 0.1, z, ground)).toBeNull();
    expect(carFloor(x + 200, z, ground)).toBeNull();
    // stepped onto from the square: no drop beside it down there
    expect(floorAt(x, z, ground + 0.3).deck).toBe(false);
    // half way up it's over your head from the square, and a deck to whoever's in it
    sim.time = WAIT + TRIP / 2;
    const c = carAt(sim.time);
    expect(carFloor(c.x, c.z, ground)).toBeNull();
    expect(floorAt(c.x, c.z, c.y + 0.2)).toEqual({ y: c.y, deck: true });
    expect(floorAt(c.x, c.z, ground + 1).y).toBeLessThan(ground + 1);
  });

  it('takes whoever’s stood in it along, all the way up, and nobody who isn’t', () => {
    // someone stood a little off the middle of its floor, as the frames go by
    sim.time = WAIT - 0.5;
    const start = carAt(sim.time);
    let [x, y, z] = [start.x + 0.6, start.y, start.z - 0.4];
    const dt = 1 / 60;
    for (let k = 0; k < (TRIP + 2) * 60; k++) {
      sim.time += dt;
      const on = carried(x, y, z, dt);
      expect(on, `left behind at ${sim.time.toFixed(2)} s`).not.toBeNull();
      x += on!.dx;
      z += on!.dz;
      y = on!.y;
    }
    expect(x + DX).toBeCloseTo(HEAD[0] + 0.6, 4);
    expect(z).toBeCloseTo(HEAD[1] - 0.4, 4);
    expect(y - ROOF).toBeCloseTo(0.12, 4);
    // beside it, or under it, or with the world stopped: not carried
    expect(carried(x + 3, y, z, dt)).toBeNull();
    expect(carried(x, y - 5, z, dt)).toBeNull();
    expect(carried(x, y, z, 0)).toBeNull();
  });
});
