/* Who you're after (lock.ts), getting to them, and keeping them in it (brawl.ts). */
import { afterEach, describe, expect, it } from 'vitest';
import { askBlow, brawl } from '../brawl';
import { Act, floored, type Person } from '../crowdSim';
import { flung, lock, lockOn, lookAfter } from '../lock';
import type { PlayerState } from '../runner';
import { scraps } from '../scrapList';
import { DT, clearRing, frame, ring, stand } from './fightRing';

afterEach(() => {
  brawl.real = false;
  clearRing();
});
const on = (s: PlayerState, t: number, each?: (f: number) => void) => {
  for (let i = 0; i < Math.round(t / DT); i++) {
    each?.(i);
    frame(s);
  }
};
const off = (s: PlayerState, w: Person) => Math.hypot(w.x - s.x, w.z - s.z);
/** Click, click, click (every `gap` s), for `T` s: what was thrown, and what became of it */
function mash(s: PlayerState, T: number, gap = 0.15, each?: () => void) {
  const out = { thrown: [] as string[], most: 0, at: [] as (Person | null)[] };
  let n = brawl.n;
  on(s, T, (f) => {
    if (f % Math.round(gap / DT) === 0) askBlow();
    if (brawl.on && brawl.n !== n) {
      n = brawl.n;
      out.thrown.push(brawl.blow);
      out.at.push(brawl.at);
    }
    out.most = Math.max(out.most, brawl.count);
    each?.();
  });
  return out;
}

describe('who it is', () => {
  it('is whoever’s nearest, more or less the way you’re looking; and one that’s come at you before one who’s nearer', () => {
    const { s, them } = ring(7, 3);
    stand(s, them[0], 3, 0.5);
    stand(s, them[1], 1.8, -0.6);
    stand(s, them[2], 4.5);
    askBlow();
    on(s, DT);
    expect(lock.on).toBe(them[1]);
    clearRing();

    const b = ring(7, 3);
    stand(b.s, b.them[0], 1.8);
    stand(b.s, b.them[1], 2.6, 0.8);
    stand(b.s, b.them[2], -1.6);
    b.them[1].react = Act.Fight;
    askBlow();
    on(b.s, DT);
    expect(lock.on).toBe(b.them[1]);
  });

  it('isn’t somebody behind you minding their own business, nor anyone a long way off', () => {
    const { s, them } = ring(7);
    stand(s, them[0], -2);
    askBlow();
    on(s, 0.1);
    expect(lock.on).toBeNull();
    clearRing();
    const b = ring(7);
    stand(b.s, b.them[0], 9);
    askBlow();
    on(b.s, 0.1);
    expect(lock.on).toBeNull();
    expect(brawl.on).toBe(true);
  });

  it('stays them however many you throw; holding off to the side, it’s whoever’s there', () => {
    const { s, them } = ring(7, 2);
    brawl.real = true;
    stand(s, them[0], 1.2);
    stand(s, them[1], 1.4, 2);
    askBlow();
    on(s, 0.25);
    expect(lock.on).toBe(them[0]);
    askBlow();
    on(s, 0.35);
    expect(lock.on).toBe(them[0]);
    s.keys.add('KeyD');
    askBlow();
    on(s, 0.1);
    expect(lock.on).toBe(them[1]);
  });

  it('is nobody, once they’re down, or you’ve left them alone, or run off', () => {
    const { s, them } = ring(7);
    askBlow();
    on(s, 0.5);
    expect(lock.on).toBe(them[0]);
    on(s, 1);
    expect(lock.on).toBe(them[0]);
    on(s, 1.5);
    expect(lock.on).toBeNull();
    clearRing();

    const b = ring(7);
    brawl.real = true;
    let down = false;
    on(b.s, 4, (f) => {
      if (!down && f % 9 === 0) askBlow();
      down ||= floored(b.them[0]);
    });
    expect(down).toBe(true);
    expect(lock.on).toBeNull();
  });
});

describe('getting to them', () => {
  it('from across the way: you go, and it lands, and you don’t run through them', () => {
    for (const real of [false, true])
      for (const d of [2.4, 3.5, 5.5]) {
        const { s, them } = ring(7);
        brawl.real = real;
        stand(s, them[0], d);
        askBlow();
        let near = Infinity;
        let quickest = 0;
        let [x, z] = [s.x, s.z];
        on(s, 1.1, () => {
          near = Math.min(near, off(s, them[0]));
          quickest = Math.max(quickest, Math.hypot(s.x - x, s.z - z) / DT);
          [x, z] = [s.x, s.z];
        });
        expect(brawl.landed, `from ${d}`).toBeGreaterThanOrEqual(0);
        expect([Act.Stagger, Act.Fight, Act.Flee, Act.Shake, Act.None] as number[]).toContain(them[0].react);
        expect(brawl.count, `from ${d}`).toBe(1);
        expect(near, `from ${d}`).toBeGreaterThan(0.45);
        expect(quickest).toBeLessThan(17);
        clearRing();
      }
  });

  it('and think better of it: hold away, and you don’t', () => {
    const { s, them } = ring(7);
    stand(s, them[0], 5.5);
    askBlow();
    on(s, 0.1);
    expect(brawl.chase).toBeGreaterThan(0);
    s.keys.add('KeyS');
    on(s, 0.1);
    expect(brawl.chase).toBe(0);
    on(s, 0.5);
    expect(brawl.count).toBe(0);
  });
});

describe('keeping them in it', () => {
  it('only clicking: three times round, the last kick puts them up, and up you go after them, one thing after another, to a last one', () => {
    let runs = 0;
    for (const seed of [3, 7, 11, 19, 23]) {
      const { s, them } = ring(seed);
      let high = 0;
      const all = mash(s, 9, 0.15, () => (high = Math.max(high, them[0].hop)));
      const round = ['jab', 'cross', 'kick'];
      expect(all.at.slice(0, 9).every((w) => w === them[0]), `seed ${seed}`).toBe(true);
      const up = all.thrown.indexOf('nair');
      if (up === 9 && all.thrown.slice(0, 9).join() === [...round, ...round, ...round].join() && all.thrown.includes('fair') && all.most >= 13) runs++;
      expect(high).toBeLessThan(8);
      clearRing();
    }
    // (more often than not, all the way)
    expect(runs).toBeGreaterThanOrEqual(4);
  });

  it('they can’t get their hands up, or one off, in the middle of it; the first one, they can', () => {
    let blockedFirst = 0;
    let blockedAfter = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { s, them } = ring(seed);
      brawl.real = true;
      const w = them[0];
      askBlow();
      on(s, 0.45);
      if (!w.scrap?.angry) {
        clearRing();
        continue;
      }
      // (squared up to you, and it's all gone quiet)
      on(s, 0.6 + (seed % 5) * 0.1);
      if (w.react !== Act.Fight || w.scrap.mode !== 'square') {
        clearRing();
        continue;
      }
      brawl.hits.length = 0;
      let landed = 0;
      for (let k = 0; k < 4 && !floored(w); k++) {
        brawl.hits.length = 0;
        askBlow();
        on(s, 0.34);
        const dull = brawl.hits.some((h) => h.dull);
        if (dull && !landed) blockedFirst++;
        else if (dull) blockedAfter++;
        if (dull) break;
        landed += brawl.hits.length;
      }
      clearRing();
    }
    expect(blockedFirst).toBeGreaterThan(0);
    expect(blockedAfter).toBe(0);
  });

  it('one down, and it’s on to the next of them', () => {
    const { s, them } = ring(9, 3);
    brawl.real = true;
    const after = new Set<Person>();
    let down = 0;
    mash(s, 14, 0.17, () => {
      if (lock.on) after.add(lock.on);
      down = Math.max(down, them.filter((w) => floored(w)).length);
    });
    expect(after.size).toBe(3);
    expect(down).toBeGreaterThanOrEqual(1);
    expect(scraps.length).toBeLessThanOrEqual(3);
  });

  it('nobody’s left up there, or you: it all comes down again', () => {
    for (const seed of [3, 7, 11]) {
      const { s, them } = ring(seed);
      let high = 0;
      let quickest = 0;
      let was = [s.x, s.y, s.z];
      mash(s, 4, 0.12, () => {
        high = Math.max(high, them[0].hop);
        quickest = Math.max(quickest, Math.hypot(s.x - was[0], s.y - was[1], s.z - was[2]) / DT);
        was = [s.x, s.y, s.z];
      });
      on(s, 4);
      expect(high, `seed ${seed}`).toBeLessThan(8);
      expect(quickest, `seed ${seed}`).toBeLessThan(32);
      expect(s.airborne).toBe(false);
      expect(flung(them[0])).toBe(false);
      expect(brawl.on || brawl.chase > 0).toBe(false);
      clearRing();
    }
  });
});

describe('the view', () => {
  const look = (s: PlayerState, eyes: boolean, idle: number, T = 0.6) => {
    let quickest = 0;
    for (let t = 0; t < T; t += DT) {
      const [yaw, pitch] = lookAfter(s, eyes, idle, DT);
      s.yaw += yaw;
      s.pitch += pitch;
      quickest = Math.max(quickest, Math.abs(yaw));
      lock.since = 0;
    }
    return quickest;
  };
  it('comes round to them, smoothly: onto them in your own eyes, and just enough to keep them in it from behind', () => {
    for (const eyes of [true, false]) {
      const { s, them } = ring(7);
      stand(s, them[0], 1.2, 1.2);
      s.pitch = 0;
      lockOn(them[0]);
      const quickest = look(s, eyes, 9, 1.4);
      const left = Math.abs(Math.atan2(Math.sin(Math.atan2(-(them[0].x - s.x), -(them[0].z - s.z)) - s.yaw), Math.cos(Math.atan2(-(them[0].x - s.x), -(them[0].z - s.z)) - s.yaw)));
      if (eyes) expect(left).toBeLessThan(0.02);
      else {
        // (in view, and not behind your own back)
        expect(left).toBeGreaterThan(0.3);
        expect(left).toBeLessThan(0.55);
      }
      expect(quickest).toBeLessThan(eyes ? 0.12 : 0.045);
      clearRing();
    }
  });

  it('from behind, somebody straight in front of you is seen past you, to one side', () => {
    const { s, them } = ring(7);
    stand(s, them[0], 1.1);
    lockOn(them[0]);
    look(s, false, 9, 2);
    const off = Math.abs(Math.atan2(-(them[0].x - s.x), -(them[0].z - s.z)) - s.yaw);
    expect(off).toBeGreaterThan(0.28);
    expect(off).toBeLessThan(0.45);
  });

  it('never jerks: with them going over your head and down the other side, it only drifts', () => {
    const { s, them } = ring(7);
    const w = them[0];
    lockOn(w);
    Object.assign(w, { react: Act.Knocked, hop: 3 });
    let was = 0;
    let jolt = 0;
    let quickest = 0;
    for (let t = 0; t < 1.2; t += DT) {
      // (from in front of you to behind)
      stand(s, w, 0);
      Object.assign(w, { react: Act.Knocked, hop: 3, x: s.x - Math.sin(0.3) * (3 - 5 * t), z: s.z - Math.cos(0.3) * (3 - 5 * t) });
      const [yaw] = lookAfter(s, false, 9, DT);
      s.yaw += yaw;
      lock.since = 0;
      jolt = Math.max(jolt, Math.abs(yaw - was));
      quickest = Math.max(quickest, Math.abs(yaw) / DT);
      was = yaw;
    }
    expect(quickest).toBeLessThan(1.2);
    expect(jolt).toBeLessThan(0.006);
  });

  it('is yours, the moment you move it; and nobody’s, with nobody to look at', () => {
    const { s, them } = ring(7);
    stand(s, them[0], 1.2, 1.5);
    const yaw = s.yaw;
    expect(lookAfter(s, false, 0, DT)).toEqual([0, 0]);
    lockOn(them[0]);
    look(s, false, 0);
    expect(s.yaw).toBe(yaw);
    lockOn(null);
    Object.assign(lock, { round: 0, tip: 0 });
    look(s, true, 9);
    expect(s.yaw).toBe(yaw);
  });
});
