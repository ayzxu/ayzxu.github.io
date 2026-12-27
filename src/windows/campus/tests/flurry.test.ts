/* The flurry: the punch button held, and one after another after another for as long as it is. */
import { afterEach, describe, expect, it } from 'vitest';
import { ARM, BLOWS, RUSH, askBlow, brawl, hitYou } from '../brawl';
import type { Blow } from '../brawlPose';
import { Act } from '../crowdSim';
import type { PlayerState } from '../runner';
import { DT, clearRing, frame, ring } from './fightRing';

afterEach(() => {
  brawl.real = false;
  clearRing();
});
const press = (s: PlayerState, key = 'Mouse0') => {
  s.keys.add(key);
  askBlow();
};
/** On for `t` (s): every blow that was thrown in it, and when */
function watch(s: PlayerState, t: number, each?: () => void) {
  const out: { blow: Blow; at: number }[] = [];
  let { n } = brawl;
  for (let i = 0; i < Math.round(t / DT); i++) {
    frame(s);
    brawl.hits.length = 0;
    if (brawl.n !== n) out.push({ blow: brawl.blow, at: i * DT });
    n = brawl.n;
    each?.();
  }
  return out;
}
const rushed = (b: Blow) => (RUSH as readonly Blow[]).includes(b);

describe('held', () => {
  it('goes on for as long as you like: every one of them lands, and they’re still stood there in front of you', () => {
    for (const [seed, real, key] of [[1, false, 'Mouse0'], [2, false, 'KeyF'], [3, true, 'Mouse0']] as const) {
      const { s, them } = ring(seed);
      const [w] = them;
      brawl.real = real;
      press(s, key);
      let most = 0;
      let down = 0;
      const thrown = watch(s, 25, () => {
        most = Math.max(most, Math.hypot(w.x - s.x, w.z - s.z));
        if (w.limp || w.react === Act.Knocked || w.react === Act.Down) down++;
      });
      const what = `${real ? 'your own eyes' : 'from outside'}, ${key}`;
      expect(down, what).toBe(0);
      expect(most, what).toBeLessThan(1.75);
      expect(thrown.length, what).toBeGreaterThan(140);
      expect(brawl.count, what).toBeGreaterThan(thrown.length * 0.95);
      expect(thrown[0].blow).toBe('jab');
      expect(thrown.slice(1).every((b) => rushed(b.blow)), what).toBe(true);
      // (in your own eyes, only what you can see)
      for (const b of ['ribL', 'ribR', 'spun'] as const) expect(thrown.some((o) => o.blow === b), `${what}: ${b}`).toBe(!real);
      clearRing();
    }
  });
  it('it’s all sorts, one hand and then the other mostly, and gets faster', () => {
    const { s } = ring(4);
    press(s);
    const thrown = watch(s, 8).slice(1);
    expect(new Set(thrown.map((b) => b.blow)).size).toBe(new Set(RUSH).size);
    const swaps = thrown.filter((b, i) => i && ARM[b.blow] !== ARM[thrown[i - 1].blow]).length;
    expect(swaps / thrown.length).toBeGreaterThan(0.85);
    const gap = (from: number) => (thrown[from + 8].at - thrown[from].at) / 8;
    expect(gap(32)).toBeLessThan(gap(0) * 0.85);
    // (and never a gap in it)
    thrown.forEach((b, i) => i && expect(b.at - thrown[i - 1].at).toBeLessThan(0.36));
  });
  it('and what it’s called gets better the longer it goes on', () => {
    const { s } = ring(5);
    press(s);
    const called = new Set<string>();
    watch(s, 20, () => called.add(brawl.called));
    for (const name of ['Flurry', 'Relentless', 'Unstoppable', 'Is anyone counting?']) expect(called).toContain(name);
  });
  it('with nobody there, it’s thrown at nothing, on the spot', () => {
    const { s, them } = ring(6);
    Object.assign(them[0], { x: 0, z: 0, ox: 200, far: 200 });
    const [x, z] = [s.x, s.z];
    press(s);
    expect(watch(s, 6).length).toBeGreaterThan(20);
    expect(Math.hypot(s.x - x, s.z - z)).toBeLessThan(2.5);
    expect(brawl.count).toBe(0);
  });
});

describe('let go of', () => {
  it('there’s one more, and it sends them off', () => {
    const { s, them } = ring(7);
    press(s);
    watch(s, 3);
    s.keys.clear();
    const [x, z] = [them[0].x, them[0].z];
    const after = watch(s, 2);
    expect(after.map((b) => b.blow).filter((b) => !rushed(b))).toEqual(['finish']);
    expect(brawl.called).toBe('Haymaker');
    expect(Math.hypot(them[0].x - x, them[0].z - z)).toBeGreaterThan(4);
    expect(brawl.on).toBe(false);
  });
  it('after only one or two, there isn’t', () => {
    const { s } = ring(8);
    press(s);
    watch(s, 0.4);
    s.keys.clear();
    expect(watch(s, 1.5).some((b) => b.blow === 'finish')).toBe(false);
    expect(brawl.on).toBe(false);
  });
});

describe('otherwise', () => {
  it('tapped, it’s jab, cross, kick, as it was', () => {
    const { s } = ring(9);
    const thrown: Blow[] = [];
    for (let i = 0; i < 3; i++) {
      press(s);
      thrown.push(...watch(s, 0.08).map((b) => b.blow));
      s.keys.clear();
      thrown.push(...watch(s, 0.22).map((b) => b.blow));
    }
    thrown.push(...watch(s, 1).map((b) => b.blow));
    expect(thrown).toEqual(['jab', 'cross', 'kick']);
  });
  it('a button that was down already, for something else, isn’t it', () => {
    const { s } = ring(10);
    s.keys.add('Mouse0');
    expect(watch(s, 2).length).toBe(0);
  });
  it('hit, it stops; and it’s there again once you’ve got over it', () => {
    const { s } = ring(11);
    press(s);
    watch(s, 2);
    hitYou(s, 'cross', 0, 1);
    expect(brawl.on).toBe(false);
    expect(brawl.rush).toBe(0);
    expect(watch(s, 0.1).length).toBe(0);
    expect(watch(s, 2).length).toBeGreaterThan(3);
  });
  it('they’re quick, all of them, and there’s an arm for each', () => {
    for (const b of RUSH) {
      expect(ARM[b], b).toBeDefined();
      expect(BLOWS[b].next, b).toBeLessThan(b === 'spun' ? 0.36 : 0.2);
    }
  });
});
