/* What a fight sounds like: the right noise for each thing that happens, none of it louder than what's on campus already, and the
   crowd with it. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Synth } from '../audio';
import { FIGHT_NEAR, fightNoise, isFightNoise, type FightNoise } from '../octagonNoise';
import { ears, endFightSound, mood, noisesOf, stepFightSound } from '../octagonSound';
import { fight, say, type FightEvent } from '../octagonState';
import { sfxQueue } from '../sfx';
import { clearStands, stands } from '../stands';
import { setUp } from './fightState';

const DT = 1 / 60;
const land = (strike: FightEvent['strike'], landed: FightEvent['landed'], power = 0.5): FightEvent => ({ at: 0, kind: 'land', by: 0, on: 1, strike, landed, power });
const kinds = (e: FightEvent) => noisesOf(e).map((n) => n.kind);
/** Everything heard over so long, with what's said in it */
function heard(secs: number, each?: (t: number) => void) {
  const got: { kind: string; at: number; power: number }[] = [];
  sfxQueue.length = 0;
  for (let t = 0; t < secs; t += DT) {
    fight.clock += DT;
    each?.(t);
    stepFightSound(DT);
    for (const e of sfxQueue) got.push({ kind: e.kind, at: t, power: e.power });
    sfxQueue.length = 0;
  }
  return got;
}
const count = (got: { kind: string }[], kind: FightNoise) => got.filter((e) => e.kind === kind).length;

beforeEach(() => {
  setUp();
  stepFightSound(DT);
  sfxQueue.length = 0;
});
afterEach(() => {
  endFightSound();
  clearStands(false);
  fight.on = false;
});

/** A synth that only writes down how loud each part of a noise is */
function meter() {
  let sum = 0;
  let last = 0;
  const add = (t: number, gain: number) => {
    // (what's on at once, near enough: what begins in the first hundredth)
    if (t < 0.012) sum += gain;
    last = Math.max(last, gain);
  };
  const sy = {
    rand: () => 0.5,
    burst: (_: unknown, t: number, o: { gain: number }) => add(t, o.gain),
    tone: (_: unknown, t: number, o: { gain: number }) => add(t, o.gain),
    thud: (_: unknown, t: number, gain: number) => add(t, gain * 1.8),
    crackle: (_: unknown, t: number, _n: number, _s: number, _a: number, _b: number, gain: number) => add(t, gain),
  } as unknown as Synth;
  return { sy, get sum() { return sum; }, get last() { return last; } };
}
const loud = (kind: FightNoise, power: number) => {
  const m = meter();
  fightNoise(m.sy, null as unknown as AudioNode, 0, kind, power);
  return Math.max(m.sum, m.last);
};

describe('what makes which noise', () => {
  it('a glove, a body, a thigh, a guard and a check are each their own', () => {
    expect(kinds(land('jab', 'clean'))).toEqual(['cageGlove']);
    expect(kinds(land('leadBodyHook', 'clean'))).toEqual(['cageBody']);
    expect(kinds(land('rearLegKick', 'clean'))).toEqual(['cageThigh']);
    expect(kinds(land('rearHeadKick', 'clean'))).toEqual(['cageShin']);
    expect(kinds(land('rearBodyKick', 'clean'))).toEqual(['cageShin']);
    expect(kinds(land('cross', 'blocked'))).toEqual(['cageGuard']);
    expect(kinds(land('rearLegKick', 'checked'))).toEqual(['cageCheck']);
    for (const how of ['missed', 'slipped'] as const) expect(kinds(land('overhand', how))).toEqual(['cageWhiff']);
  });
  it('a leg goes through the air lower than a fist, and a big one says so', () => {
    const [leg] = noisesOf(land('rearHeadKick', 'missed', 1));
    const [fist] = noisesOf(land('jab', 'missed', 0.2));
    expect(leg.power).toBeGreaterThan(1);
    expect(fist.power).toBeLessThan(1);
  });
  it('the horn, the clapper, the count, and a body on the canvas', () => {
    const e = (kind: FightEvent['kind'], more: Partial<FightEvent> = {}): FightEvent => ({ at: 0, kind, by: 0, on: 1, ...more });
    expect(kinds(e('horn'))).toEqual(['cageHorn']);
    expect(kinds(e('end'))).toEqual(['cageHorn']);
    expect(kinds(e('ten'))).toEqual(['cageTen']);
    expect(kinds(e('count', { count: 3 }))).toEqual(['cageSlap']);
    expect(kinds(e('down'))).toEqual(['cageFall']);
    expect(kinds(e('over', { how: 'cards' }))).toEqual([]);
    // (the ringing's in your ears, not in theirs)
    expect(kinds(e('rocked', { on: 0, by: 1 }))).toEqual(['cageRing']);
    expect(kinds(e('rocked', { on: 1 }))).toEqual([]);
  });
});

describe('in a fight', () => {
  it('the air moves before it lands, and not at all for a feint', () => {
    const got = heard(1, (t) => t < DT && say({ kind: 'throw', by: 0, on: 1, strike: 'cross', power: 0.4 }));
    expect(count(got, 'cageWhiff')).toBe(1);
    expect(got.find((e) => e.kind === 'cageWhiff')!.at).toBeGreaterThan(0.08);
    const none = heard(1, (t) => {
      if (t < DT) say({ kind: 'throw', by: 0, on: 1, strike: 'cross', power: 0.4 });
      else if (t < DT * 5 && t > DT * 3.5) say({ kind: 'feint', by: 0, on: 1, strike: 'cross' });
    });
    expect(count(none, 'cageWhiff')).toBe(0);
  });
  it('somebody put down hits the canvas once, after they have fallen', () => {
    const got = heard(2, (t) => t < DT && say({ kind: 'down', by: 0, on: 1 }));
    expect(count(got, 'cageFall')).toBe(1);
    expect(got.find((e) => e.kind === 'cageFall')!.at).toBeGreaterThan(0.3);
  });
  it('feet scuff as they go, and not as they stand', () => {
    expect(count(heard(3), 'cageScuff')).toBe(0);
    const got = heard(3, () => (fight.fighters[0].z = Math.sin(fight.clock * 2) * 0.8));
    expect(count(got, 'cageScuff')).toBeGreaterThan(3);
    expect(count(got, 'cageScuff')).toBeLessThan(14);
  });
  it('driven into the fence, it rattles, once', () => {
    const you = fight.fighters[0];
    you.x = -3;
    heard(0.05);
    const got = heard(1.5, () => (you.x = Math.max(-4.12, you.x - 2.6 * DT)));
    expect(count(got, 'cageFence')).toBe(1);
  });
  it('out of wind, they blow; with plenty, they do not', () => {
    expect(count(heard(4), 'cageBreath')).toBe(0);
    fight.fighters[0].wind = 8;
    const got = heard(6);
    expect(count(got, 'cageBreath')).toBeGreaterThan(3);
    expect(count(got, 'cageBreath')).toBeLessThan(9);
  });
  it('rocked, it all goes dull for you, and comes back', () => {
    fight.fighters[0].rocked = 2;
    heard(0.5);
    expect(ears.dull).toBeGreaterThan(0.6);
    fight.fighters[0].rocked = 0;
    heard(4);
    expect(ears.dull).toBe(0);
    // (theirs doesn't touch you)
    fight.fighters[1].rocked = 2;
    heard(0.5);
    expect(ears.dull).toBe(0);
  });
});

describe('how loud', () => {
  // the punch and the big finish the campus has already, added up the same way
  const PUNCH = 0.5 + 0.45 + 0.42 * 1.8;
  const SMASH = 0.42 + 0.75 + 0.95 * 1.8;
  it('nothing’s louder than what there is already, and a jab’s a good deal quieter than a hook', () => {
    for (const kind of Object.keys(FIGHT_NEAR) as FightNoise[]) expect(loud(kind, 1), kind).toBeLessThan(SMASH * 0.75);
    expect(loud('cageGlove', 0.2)).toBeLessThan(PUNCH * 0.5);
    expect(loud('cageGlove', 1)).toBeGreaterThan(loud('cageGlove', 0.2) * 1.8);
    expect(loud('cageGlove', 1)).toBeLessThan(PUNCH);
    expect(loud('cageGuard', 0.6)).toBeLessThan(loud('cageGlove', 0.6));
    for (const [kind, most] of [['cageWhiff', 0.16], ['cageScuff', 0.3], ['cageBreath', 0.09], ['cageRing', 0.05], ['cageHorn', 0.25]] as const) expect(loud(kind, 1), kind).toBeLessThan(most);
  });
  it('they are all known by name', () => {
    expect(isFightNoise('cageGlove')).toBe(true);
    expect(isFightNoise('punch')).toBe(false);
  });
});

describe('the crowd', () => {
  it('comes up with the fighting, and settles', () => {
    heard(1);
    const quiet = stands.swell;
    heard(2, (t) => Math.floor(t / DT) % 20 === 0 && say(land('cross', 'clean', 0.4)));
    expect(stands.swell).toBeGreaterThan(quiet + 0.2);
    heard(12);
    expect(stands.swell).toBeLessThan(0.1);
  });
  it('goes up for a knockdown of yours, groans at one of theirs, and holds its breath for the count', () => {
    const [roars, groans] = [stands.roars, stands.groans];
    heard(0.1, (t) => t < DT && say({ kind: 'down', by: 0, on: 1 }));
    expect(stands.roars).toBe(roars + 1);
    expect(stands.joy.us).toBeGreaterThan(0.5);
    heard(0.1, (t) => t < DT && say({ kind: 'down', by: 1, on: 0 }));
    expect(stands.groans).toBe(groans + 1);
    fight.phase = 'count';
    expect(mood().tense).toBeGreaterThan(0.7);
  });
  it('doesn’t gasp at every last thing', () => {
    const was = stands.groans;
    heard(3, (t) => Math.floor(t / DT) % 15 === 0 && say(land('rearHook', 'clean', 0.7)));
    expect(stands.groans - was).toBeLessThan(4);
    expect(stands.groans - was).toBeGreaterThan(0);
  });
});
