/* Getting out of the way (dodge.ts), and the one in ten of them who can too (scrapList.ts `handy`). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BLOWS, askBlow, askDodge, brawl } from '../brawl';
import { Act, type Person } from '../crowdSim';
import { LONG, dodge, dodging, paceOfThem } from '../dodge';
import { healthOf } from '../health';
import type { PlayerState } from '../runner';
import { isOpen } from '../scrap';
import { ONE_IN, handy } from '../scrapList';
import { DT, bout, clearRing, frame, ring } from './fightRing';

vi.setConfig({ testTimeout: 40000 });
afterEach(clearRing);

/** Somebody squared up to you, with one just about to start */
function swinging(seed = 1, good = false): { s: PlayerState; w: Person } {
  for (let k = seed; ; k++) {
    const { s, them } = ring(k, 1, good);
    askBlow();
    for (let i = 0; i < 60 * 5; i++) {
      frame(s);
      const sc = them[0].scrap;
      if (sc?.angry && sc.mode === 'throw' && sc.wind > 0) return { s, w: them[0] };
    }
    clearRing();
  }
}

describe('a dodge', () => {
  it('takes you the way you’re holding, or straight back from them; a couple of metres, and no sooner again than that', () => {
    for (const [key, ahead, aside] of [[null, -1, 0], ['KeyS', -1, 0], ['KeyA', 0, -1], ['KeyD', 0, 1], ['KeyW', 1, 0]] as const) {
      const { s } = ring(2);
      const [x, z] = [s.x, s.z];
      if (key) s.keys.add(key);
      askDodge();
      frame(s);
      expect(dodging()).toBe(true);
      const n = dodge.n;
      askDodge();
      for (let i = 0; i < LONG / DT + 2; i++) frame(s);
      expect(dodge.n).toBe(n);
      const [f, r] = [[-Math.sin(s.yaw), -Math.cos(s.yaw)], [Math.cos(s.yaw), -Math.sin(s.yaw)]];
      const [dx, dz] = [s.x - x, s.z - z];
      expect(dx * f[0] + dz * f[1]).toBeCloseTo(ahead * 1.95, 0);
      expect(dx * r[0] + dz * r[1]).toBeCloseTo(aside * 1.75, 0);
      expect(Math.hypot(dx, dz)).toBeGreaterThan(1.5);
      clearRing();
    }
  });

  it('gets you out of the end of a kick, and drops whatever else you’d asked for', () => {
    const { s } = ring(2);
    Object.assign(brawl, { step: 2, asked: true });
    for (let i = 0; i < 30; i++) frame(s);
    expect(brawl.on && brawl.blow).toBe('kick');
    askDodge();
    frame(s);
    expect(dodging()).toBe(true);
    expect(brawl.on).toBe(false);
  });

  it('left till the last moment, nothing lands: they go stumbling past, wide open, and it all slows down for them', () => {
    let done = 0;
    for (let seed = 1; done < 6; seed += 7) {
      const { s, w } = swinging(seed);
      const sc = w.scrap!;
      const first = BLOWS[sc.combo[0]];
      for (let i = 0; i < 90 && !(sc.wind <= 0 && sc.bt > first.hit[0] - 0.09); i++) frame(s);
      if (sc.mode !== 'throw') continue;
      askDodge();
      const { neat } = dodge;
      let slowest = 1;
      for (let i = 0; i < 24; i++) {
        frame(s);
        expect(brawl.hurt.t).toBeGreaterThan(0.3);
        slowest = Math.min(slowest, paceOfThem());
      }
      expect(dodge.neat).toBe(neat + 1);
      expect(isOpen(w)).toBe(true);
      expect(w.react).toBe(Act.Stagger);
      expect(slowest).toBeLessThan(0.4);
      done++;
      clearRing();
    }
  });

  it('and what you hit them with then counts for more', () => {
    const took = (open: boolean) => {
      const { s, w } = swinging(3);
      w.hp = 100;
      Object.assign(w.scrap!, { mode: 'square', wait: 9, open: open ? 2 : 0, cover: 0 });
      Object.assign(w, { react: Act.Stagger, reactT: 0, rocked: { side: 1, hard: 1, front: -1, reels: 1.4, legs: false } });
      askBlow();
      for (let i = 0; i < 16; i++) frame(s);
      const left = healthOf(w);
      clearRing();
      return 100 - left;
    };
    expect(took(false)).toBeGreaterThan(0);
    expect(took(true)).toBeGreaterThan(took(false) * 1.4);
  });

  it('done and over before theirs has started, it’s no use to you', () => {
    let hit = 0;
    for (let seed = 1; seed < 60; seed += 7) {
      const { s, w } = swinging(seed);
      askDodge();
      // (still stood where they can get you)
      for (let i = 0; i < 60; i++) {
        frame(s);
        Object.assign(w.scrap ?? {}, { wind: i < 28 ? 0.1 : w.scrap?.wind });
        s.x = w.x + Math.sin(w.yaw) * 0.95;
        s.z = w.z + Math.cos(w.yaw) * 0.95;
      }
      hit += +(brawl.hurt.t < 1);
      clearRing();
    }
    expect(hit).toBeGreaterThan(5);
  });
});

describe('the one in ten who can really fight', () => {
  it('there’s about one of them in ten', () => {
    let n = 0;
    for (let i = 0; i < 20000; i++) n += +handy({ seed: Math.random() } as Person);
    expect(n / 20000).toBeGreaterThan(0.8 / ONE_IN);
    expect(n / 20000).toBeLessThan(1.2 / ONE_IN);
  });

  it('is out of the way of most single punches, and always hits back', () => {
    const landed = (good: boolean) => {
      let [n, angry] = [0, 0];
      for (let seed = 1; seed <= 60; seed++) {
        const { s, them } = ring(seed, 1, good);
        askBlow();
        for (let i = 0; i < 40; i++) frame(s);
        n += +(healthOf(them[0]) < 100);
        angry += +!!them[0].scrap?.angry;
        clearRing();
      }
      return [n / 60, angry / 60];
    };
    const [good, any] = [landed(true), landed(false)];
    expect(any[0]).toBe(1);
    expect(good[0]).toBeLessThan(0.65);
    expect(good[1]).toBe(1);
    expect(any[1]).toBeLessThan(0.8);
  });

  it('gets the better of you swinging away at them, and doesn’t if you dodge', () => {
    const all = (how: 'fights' | 'dodges', good: boolean) => {
      const sum = { hits: 0, downs: 0, over: 0, secs: 0 };
      const N = 16;
      for (let seed = 1; seed <= N; seed++) {
        const b = bout(seed, how, 1, 60, good);
        sum.hits += b.hits / N;
        sum.downs += b.downs / N;
        sum.over += +b.over / N;
        sum.secs += b.secs / N;
      }
      return sum;
    };
    const [any, good, dodged] = [all('fights', false), all('fights', true), all('dodges', true)];
    console.log('one of them, swinging away', any, 'one who can fight', good, 'and dodging', dodged);
    expect(good.hits).toBeGreaterThan(any.hits * 2 + 1);
    expect(good.secs).toBeGreaterThan(any.secs * 1.3);
    expect(dodged.hits).toBeLessThan(good.hits * 0.7);
    expect(dodged.over).toBeGreaterThan(0.85);
  });
});
