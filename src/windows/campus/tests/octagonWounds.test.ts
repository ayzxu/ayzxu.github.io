/* What a fight leaves on them (octagonWounds.ts, octagonSpray.ts): on the side it landed, more for more of it, and it can be read. */
import { describe, expect, it } from 'vitest';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { WOUND, WOUNDS } from '../octagonSkin';
import { SPOTS, Spray } from '../octagonSpray';
import type { FightEvent, Landed } from '../octagonState';
import { landsOn, Wounds } from '../octagonWounds';

const land = (strike: StrikeId, power: number, landed: Landed = 'clean'): FightEvent => ({ at: 0, kind: 'land', by: 0, on: 1, strike, zone: STRIKES[strike].zone, landed, power });
const LEFTY = { lead: 1 } as const;
const all = Object.keys(STRIKES) as StrikeId[];

describe('where it shows', () => {
  it('is somewhere, for every blow there is, wherever it goes', () => {
    for (const id of all) for (const side of [1, -1] as const) for (let u = 0; u < 1; u += 0.05) {
      const to = landsOn(land(id, 0.5), side, u);
      expect(to.length, id).toBeGreaterThan(0);
      for (const [s, k] of to) {
        expect(s in WOUND, `${id} ${s}`).toBe(true);
        expect(k).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it('a left hook to the body finds their right side, a right one their left, and a low kick the leg in front', () => {
    const after = (id: StrikeId, on: { lead: 1 | -1 } = LEFTY) => {
      const w = new Wounds(() => 0.3);
      w.hit(land(id, 0.5), LEFTY, on);
      return w;
    };
    expect(after('leadBodyHook').get('ribsR')).toBeGreaterThan(0.1);
    expect(after('leadBodyHook').get('ribsL')).toBe(0);
    expect(after('rearBodyHook').get('ribsL')).toBeGreaterThan(0.1);
    expect(after('rearLegKick').get('thighL')).toBeGreaterThan(0.1);
    expect(after('rearLegKick', { lead: -1 }).get('thighR')).toBeGreaterThan(0.1);
  });
  it('more for a harder one, nothing for one that is stopped or missed, and never past all of it', () => {
    const mark = (power: number, landed: Landed = 'clean') => {
      const w = new Wounds(() => 0.5);
      w.hit(land('leadHook', power, landed), LEFTY, LEFTY);
      return w.now.reduce((a, b) => a + b, 0);
    };
    expect(mark(0.8)).toBeGreaterThan(mark(0.25) * 2);
    expect(mark(0.5, 'blocked') + mark(0.5, 'slipped') + mark(0.5, 'missed')).toBe(0);
    const w = new Wounds();
    for (let i = 0; i < 400; i++) w.hit(land(all[i % all.length], 1), LEFTY, LEFTY);
    expect(w.now).toHaveLength(WOUNDS);
    for (const v of w.now) expect(v).toBeLessThanOrEqual(1);
  });
  it('a touch never draws any blood; enough good ones do, it runs for a while and stops, and it is seen to between rounds', () => {
    const w = new Wounds();
    for (let i = 0; i < 60; i++) w.hit(land('jab', 0.13), LEFTY, LEFTY);
    expect(w.bleeding()).toBe(0);
    for (let i = 0; i < 14; i++) w.hit(land(i % 2 ? 'overhand' : 'cross', 0.5), LEFTY, LEFTY);
    const cut = w.bleeding();
    expect(cut).toBeGreaterThan(0.1);
    const f = { wind: 60, gas: 80 };
    for (let t = 0; t < 60; t += 0.1) w.step(f, 'fight', 0.1);
    expect(w.bleeding()).toBeGreaterThanOrEqual(cut);
    expect(w.bleeding()).toBeLessThanOrEqual(1);
    expect(w.get('sweat')).toBeGreaterThan(0.2);
    const ran = w.bleeding();
    for (let t = 0; t < 7; t += 0.1) w.step(f, 'corner', 0.1);
    expect(w.bleeding()).toBeLessThan(ran * 0.6);
    // (and what's drawn has caught up with it)
    w.now.forEach((v, i) => expect(Math.abs(w.shown[i] - v)).toBeLessThan(0.01));
    w.reset();
    expect(w.now.every((v) => v === 0) && w.shown.every((v) => v === 0)).toBe(true);
  });
});

describe('what comes off them', () => {
  it('goes the way it was hit, comes down, and what is blood leaves a mark; there are only ever so many', () => {
    const s = new Spray();
    s.burst(0, 1.5, 0, 1, 0, 0, 0.8, 0.8, 0);
    for (let t = 0; t < 2; t += 1 / 60) s.step(1 / 60, 800, 1);
    expect(s.marks).toBe(0);
    for (let i = 0; i < 40; i++) {
      s.burst(0, 1.5, 0, 1, 0, 0, 0.9, 0.5, 0.8);
      for (let t = 0; t < 1.2; t += 1 / 60) s.step(1 / 60, 800, 1);
    }
    expect(s.marks).toBeGreaterThan(20);
    expect(s.marks).toBeLessThanOrEqual(SPOTS);
    s.clear();
    expect(s.marks).toBe(0);
    s.dispose();
  });
});
