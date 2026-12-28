/* A dent in the ground (craters.ts): there to lie in and walk down into, wherever the ground can be dug, and filled in again after. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FILLS, clearCraters, crater, craters, dentAt, stepCraters, wideFor } from '../craters';
import { knockPerson, type Person } from '../crowdSim';
import { shove } from '../falls';
import { HOLES, MOST } from '../holes';
import { PITCHES, bareFloorAt, floorAt, groundAt, solidAt } from '../world';
import { DT, clearRing, frame, ring } from './fightRing';

vi.setConfig({ testTimeout: 20000 });
const [X, Z] = [-140, 128];
afterEach(() => {
  clearCraters();
  clearRing();
});
const on = (secs: number) => {
  for (let t = 0; t < secs; t += 0.05) stepCraters(0.05);
};

describe('a crater', () => {
  it('goes down in the middle, is thrown up round the edge, and is as it was further off', () => {
    const before = [0, 0.5, 1.05, 2].map((q) => floorAt(X + q * 1.6, Z).y);
    const c = crater(X, groundAt(X, Z), Z, 15, 1.6)!;
    expect(c.deep).toBeGreaterThan(0.3);
    on(0.3);
    const after = [0, 0.5, 1.05, 2].map((q) => floorAt(X + q * 1.6, Z).y);
    expect(after[0]).toBeCloseTo(before[0] - c.deep, 2);
    expect(after[1]).toBeLessThan(before[1] - 0.1);
    expect(after[2]).toBeGreaterThan(before[2] + 0.05);
    expect(after[3]).toBe(before[3]);
    // (and no step anywhere across it)
    let last = dentAt(X - 3, Z);
    for (let x = X - 3; x < X + 3; x += 0.02) {
      const d = dentAt(x, Z);
      expect(Math.abs(d - last)).toBeLessThan(0.04);
      last = d;
    }
    expect(HOLES.n.value).toBe(1);
    expect(solidAt(X, before[0] - 3, Z)).toBe(true);
  });

  it('the harder, the wider; and there’s an end to how wide', () => {
    expect(wideFor(8)).toBeLessThan(wideFor(14));
    expect(wideFor(27)).toBeLessThan(3);
    expect(wideFor(500)).toBeLessThan(3.5);
  });

  it('fills in again, and there are only ever so many', () => {
    for (let i = 0; i < MOST + 4; i++) crater(X + i * 0.7, groundAt(X + i * 0.7, Z), Z, 10);
    expect(craters).toHaveLength(MOST);
    on(70 + FILLS + 1);
    expect(craters).toHaveLength(0);
    expect(HOLES.n.value).toBe(0);
    expect(floorAt(X, Z).y).toBe(bareFloorAt(X, Z).y);
  });

  it('isn’t dug out of a pitch: only cracks', () => {
    const p = PITCHES[0];
    const c = crater(p.x, floorAt(p.x, p.z).y, p.z, 20)!;
    expect(c.deep).toBe(0);
    on(0.3);
    expect(floorAt(p.x, p.z).y).toBe(bareFloorAt(p.x, p.z).y);
  });

  const down = (v: number, driven: boolean): Person => {
    const { s, them } = ring(4);
    const w = them[0];
    knockPerson(w, 0.2, 0.2, true, false, 'kick', 8);
    for (let i = 0; i < 40; i++) frame(s);
    w.driven = driven;
    shove(w, 0, -v, 0);
    for (let i = 0; i < 90; i++) frame(s);
    return w;
  };
  it('is what’s left by somebody put into the ground from up in the air, with them in the bottom of it', () => {
    const w = down(13, true);
    expect(craters).toHaveLength(1);
    const c = craters[0];
    expect(Math.hypot(c.x - w.x, c.z - w.z)).toBeLessThan(c.r + 0.4);
    // (lying down in it, and not over it)
    expect(w.limp!.now.y).toBeLessThan(bareFloorAt(w.x, w.z).y + 0.25);
  });
  it('and not by somebody who’s only fallen over', () => {
    const { s, them } = ring(4);
    knockPerson(them[0], 4, 4, true, false, 'kick', 4);
    for (let i = 0; i < 120; i++) frame(s);
    expect(craters).toHaveLength(0);
  });
  it('takes it out of them', () => {
    expect(down(20, true).hp).toBeLessThan(80);
    expect(DT).toBeGreaterThan(0);
  });
});
