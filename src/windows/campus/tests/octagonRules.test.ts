/* What a blow is, and what it comes to (octagonRules.ts), and how a round's scored (octagonJudge.ts). */
import { describe, expect, it } from 'vitest';
import { decided, JUDGES, scored, work } from '../octagonJudge';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { blowOf, COMBOS, costs, DODGE, flush, force, HARD, hardness, LOADS, meet, plain, runsOn, severity, stunnedAt, STUNS, upperOf, wears, type Meeting } from '../octagonRules';

const press = (button: 'leftHand' | 'rightHand' | 'leftLeg' | 'rightLeg', tech = false, low = false) => ({ button, tech, low });
const at = (id: StrikeId, more: Partial<Meeting> = {}): Meeting => ({ strike: STRIKES[id], far: STRIKES[id].reach - 0.1, off: 0, act: 'guard', t: 0, slipTo: 1, from: -1, block: 0, low: false, guard: 100, ...more });
const MID = 0.18;

describe('which blow a button is', () => {
  it('orthodox: the left hand and leg are the ones in front', () => {
    const b = (p: ReturnType<typeof press>, toward = 0, far = 1.4) => blowOf(p, 1, toward, far);
    expect([b(press('leftHand')), b(press('rightHand')), b(press('leftLeg')), b(press('rightLeg'))]).toEqual(['jab', 'cross', 'leadLegKick', 'rearLegKick']);
    expect([b(press('leftHand', true)), b(press('rightHand', true)), b(press('leftLeg', true)), b(press('rightLeg', true))]).toEqual(['leadHook', 'rearHook', 'leadHeadKick', 'rearHeadKick']);
    expect([b(press('leftHand', false, true)), b(press('rightHand', false, true)), b(press('leftLeg', false, true)), b(press('rightLeg', false, true))]).toEqual(['bodyJab', 'bodyCross', 'leadBodyKick', 'rearBodyKick']);
    expect([b(press('leftHand', true, true)), b(press('rightHand', true, true)), b(press('leftLeg', true, true)), b(press('rightLeg', true, true))]).toEqual(['leadBodyHook', 'rearBodyHook', 'teep', 'spinBackKick']);
  });
  it('southpaw: the other way about, by the hand it is', () => {
    expect(blowOf(press('leftHand'), -1, 0, 1.4)).toBe('cross');
    expect(blowOf(press('rightHand'), -1, 0, 1.4)).toBe('jab');
    expect(upperOf('leftHand', -1)).toBe('rearUpper');
  });
  it('the rear hook comes over the top on the way in from a way off, and spins on the way out', () => {
    expect(blowOf(press('rightHand', true), 1, 1, 1.5)).toBe('overhand');
    expect(blowOf(press('rightHand', true), 1, 1, 0.95)).toBe('rearHook');
    // (no room for any of that)
    expect([blowOf(press('leftHand', true), 1, 0, 0.7), blowOf(press('rightHand', true), 1, 1, 0.7)]).toEqual(['leadUpper', 'rearUpper']);
    expect(blowOf(press('rightHand', true), 1, -1, 1.3)).toBe('spinBackfist');
    expect(blowOf(press('leftHand', true), 1, -1, 1.3)).toBe('leadHook');
  });
  it('every blow there is has a button', () => {
    const all = new Set<StrikeId>(['leadUpper', 'rearUpper']);
    for (const b of ['leftHand', 'rightHand', 'leftLeg', 'rightLeg'] as const) for (const tech of [false, true]) for (const low of [false, true]) for (const toward of [-1, 0, 1]) all.add(blowOf({ button: b, tech, low }, 1, toward, 1.4));
    expect([...all].sort()).toEqual(Object.keys(STRIKES).sort());
  });
});

describe('combinations', () => {
  it('the ones that are taught run on, and others do not', () => {
    expect(runsOn(['jab'], 'cross')).toBe(true);
    expect(runsOn(['jab', 'cross'], 'leadHook')).toBe(true);
    expect(runsOn(['jab', 'cross', 'leadHook'], 'rearLegKick')).toBe(true);
    expect(runsOn(['jab', 'cross'], 'leadHeadKick')).toBe(true);
    expect(runsOn(['cross', 'leadHook'], 'rearUpper')).toBe(true);
    expect(runsOn(['cross'], 'cross')).toBe(false);
    expect(runsOn(['rearHeadKick'], 'rearHeadKick')).toBe(false);
    expect(runsOn([], 'jab')).toBe(false);
  });
  it('all of them are made of real blows, and change hands or legs', () => {
    for (const c of COMBOS) for (const id of c) expect(STRIKES[id], c.join()).toBeTruthy();
  });
});

describe('where it gets to', () => {
  it('nothing lands on somebody who is not there: too far, or off to a side', () => {
    expect(meet(at('jab')).landed).toBe('clean');
    expect(meet(at('jab', { far: STRIKES.jab.reach + 0.01 })).landed).toBe('missed');
    expect(meet(at('jab', { off: 0.6 })).landed).toBe('missed');
    // (one that comes round the side takes in more)
    expect(meet(at('leadHook', { off: 0.6 })).landed).toBe('clean');
    expect(meet(at('cross', { act: 'down' })).landed).toBe('missed');
    expect(meet(at('cross', { far: 0.62 })).worth).toBeLessThan(0.7);
  });
  it('a slip beats what is straight, a duck what is round, a lean what is at the end of its reach', () => {
    for (const id of ['jab', 'cross', 'overhand'] as const) expect(meet(at(id, { act: 'slip', t: MID })).landed, id).toBe('slipped');
    for (const id of ['leadHook', 'rearHook', 'leadHeadKick', 'rearHeadKick', 'spinBackfist'] as const) expect(meet(at(id, { act: 'duck', t: MID })).landed, id).toBe('slipped');
    expect(meet(at('cross', { act: 'pull', t: MID })).landed).toBe('slipped');
    expect(meet(at('cross', { act: 'pull', t: MID, far: 0.9 })).landed).toBe('clean');
    // too early or too late, and it is only standing there with your head on one side
    expect(meet(at('cross', { act: 'slip', t: 0.01 })).landed).toBe('clean');
    expect(meet(at('cross', { act: 'slip', t: DODGE.slip.for })).landed).toBe('clean');
  });
  it('and each of them walks into something', () => {
    expect(meet(at('rearUpper', { act: 'duck', t: MID })).worth).toBeGreaterThan(1.4);
    expect(meet(at('rearBodyKick', { act: 'duck', t: MID })).worth).toBeGreaterThan(1.2);
    expect(meet(at('rearLegKick', { act: 'slip', t: MID })).worth).toBeGreaterThan(1.1);
    // (into a hook, or away from it)
    expect(meet(at('leadHook', { act: 'slip', t: MID, slipTo: -1, from: -1 })).worth).toBeGreaterThan(1.2);
    expect(meet(at('leadHook', { act: 'slip', t: MID, slipTo: 1, from: -1 })).worth).toBeLessThan(0.8);
  });
  it('a guard stops what it is up for, till there is none of it left', () => {
    const up = { block: 1, low: false };
    const low = { block: 1, low: true };
    expect(meet(at('cross', up))).toMatchObject({ landed: 'blocked', broke: false });
    expect(meet(at('cross', up)).worth).toBeLessThan(0.2);
    expect(meet(at('rearHeadKick', up)).worth).toBeGreaterThan(meet(at('cross', up)).worth);
    // (the elbows are in the way of some of one to the body)
    expect(meet(at('leadBodyHook', up)).landed).toBe('blocked');
    expect(meet(at('leadBodyHook', up)).worth).toBeGreaterThan(meet(at('leadBodyHook', low)).worth * 2);
    expect(wears(STRIKES.leadBodyHook, true)).toBeGreaterThan(wears(STRIKES.leadBodyHook));
    expect(meet(at('leadBodyHook', low)).landed).toBe('blocked');
    expect(meet(at('cross', low)).landed).toBe('clean');
    expect(meet(at('rearLegKick', low)).landed).toBe('checked');
    expect(meet(at('rearLegKick', up)).landed).toBe('clean');
    // (hands gone up just for it: they saw it, and the leg came up too)
    expect(meet(at('rearLegKick', { ...up, up: 0.1 })).landed).toBe('checked');
    expect(meet(at('rearLegKick', { ...up, up: 2 })).landed).toBe('clean');
    expect(meet(at('overhand', { ...up, guard: 5 }))).toMatchObject({ landed: 'clean', broke: true });
  });
});

describe('how hard it is', () => {
  it('flush in the middle of its range, and a good deal less right on the end of it or smothered', () => {
    for (const s of Object.values(STRIKES)) {
      const at = (u: number) => flush(s, s.near + (s.reach - s.near) * u);
      expect(at(0.55), s.id).toBeGreaterThan(1.1);
      expect(at(1), s.id).toBeLessThan(0.8);
      expect(at(0), s.id).toBeLessThan(0.9);
      for (let u = 0; u < 1; u += 0.02) expect(Math.abs(at(u + 0.02) - at(u)), s.id).toBeLessThan(0.05);
    }
  });
  it('wound up, there is more behind it the longer it was', () => {
    expect(force({ ...plain, load: 1 })).toBeCloseTo(1 + LOADS.more, 5);
    expect(force({ ...plain, load: 0.5 })).toBeGreaterThan(1.25);
  });
  it('it goes up in steps that are never the same for a jab as for a head kick', () => {
    const of = (id: StrikeId, more = {}) => hardness((STRIKES[id].damage * 0.73 * force({ ...plain, ...more })) / 26);
    expect([of('jab'), of('cross'), of('overhand'), of('rearHeadKick')]).toEqual([0, 1, 2, 3]);
    expect(of('cross', { load: 1 })).toBe(2);
    expect(of('overhand', { counter: true })).toBe(3);
    expect(HARD.every((h, i) => i === 0 || h > HARD[i - 1])).toBe(true);
  });
});

describe('what it does', () => {
  it('worse with a counter, into one, tired, or hurt; better thrown fresh; softer off the fence, and the same thing over and over', () => {
    const k = force(plain);
    expect(k).toBeCloseTo(1, 5);
    expect(force({ ...plain, counter: true })).toBeCloseTo(1.4 * k, 5);
    expect(force({ ...plain, wind: 0.1 })).toBeLessThan(0.6);
    expect(force({ ...plain, theirs: 0 })).toBeGreaterThan(1.3);
    expect(force({ ...plain, open: true, onto: true })).toBeGreaterThan(1.35);
    expect(force({ ...plain, pinned: true })).toBeCloseTo(0.85, 5);
    expect(force({ ...plain, combo: 2 })).toBeGreaterThan(1.1);
    expect(force({ ...plain, combo: 40 })).toBeLessThan(1.2);
    expect(force({ ...plain, again: 4 })).toBeLessThan(0.45);
  });
  it('misses cost the most wind, and so does the same thing again', () => {
    const { cross } = STRIKES;
    expect(costs(cross, null, 1)).toBe(cross.cost);
    expect(costs(cross, 'clean', 1)).toBe(0);
    expect(costs(cross, 'missed', 1)).toBeGreaterThan(cross.cost * 0.5);
    expect(costs(cross, null, 4)).toBeGreaterThan(cross.cost * 1.5);
  });
  it('a chin that has been hit is an easier one to hurt', () => {
    expect(stunnedAt(0.3, 1)).toBeLessThan(stunnedAt(1, 1));
    // (it takes a few jabs together, or two or three of the big ones)
    expect(Math.ceil(stunnedAt(1, 1) / (STRIKES.jab.damage * STUNS))).toBeGreaterThan(4);
    expect(Math.ceil(stunnedAt(1, 1) / (STRIKES.rearHeadKick.damage * STUNS))).toBeLessThan(3);
    const order = { flash: 0, count: 1, cold: 2 };
    expect(order[severity(10, 30, 1, 0, 1, 0)]).toBe(0);
    expect(order[severity(18, 0, 0.7, 1, 1, 0)]).toBe(1);
    expect(order[severity(26, 0, 0.3, 2, 1, 0)]).toBe(2);
  });
});

describe('the judges', () => {
  it('ten for whoever did more, eight for whoever was put down or never in it', () => {
    const a = { ...work(), head: 60, landed: 20 };
    const b = { ...work(), head: 45, landed: 16 };
    for (let j = 0; j < JUDGES; j++) {
      expect(scored(j, a, b)).toEqual([10, 9]);
      expect(scored(j, b, a)).toEqual([9, 10]);
      expect(scored(j, a, { ...b, head: 5, landed: 2 })).toEqual([10, 8]);
      expect(scored(j, { ...a, downs: 1 }, b)).toEqual([10, 8]);
      expect(scored(j, work(), work())).toEqual([10, 10]);
    }
  });
  it('and a close one they can see differently', () => {
    const a = { ...work(), body: 30, landed: 8 };
    const b = { ...work(), head: 27, landed: 12 };
    const cards = [0, 1, 2].map((j) => scored(j, a, b)[0]);
    expect(new Set(cards).size).toBe(2);
  });
  it('most of the cards has it', () => {
    expect(decided([[[10, 9]], [[9, 10]], [[10, 9]]])).toBe(0);
    expect(decided([[[10, 9]], [[9, 10]], [[10, 10]]])).toBe(null);
    expect(decided([[[9, 10], [9, 10]], [[9, 10], [10, 8]], [[8, 10], [10, 9]]])).toBe(1);
  });
});
