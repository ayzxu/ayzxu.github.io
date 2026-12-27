/* Up through somebody, and up through them again (ladder.ts): for as long as you like, and all the way down after. */
import { afterEach, describe, expect, it } from 'vitest';
import { askBlow, brawl } from '../brawl';
import type { Blow } from '../brawlPose';
import type { Person } from '../crowdSim';
import { SKY, isRung, ladder } from '../ladder';
import type { PlayerState } from '../runner';
import { groundAt, solidAt } from '../world';
import { DT, clearRing, frame, ring, stand } from './fightRing';

afterEach(() => {
  brawl.real = false;
  clearRing();
});
const press = (s: PlayerState) => {
  s.keys.add('Mouse0');
  askBlow();
};
const up = (s: PlayerState) => s.y - groundAt(s.x, s.z);
const middle = (w: Person) => w.y + w.hop + 0.2;
type Thrown = { blow: Blow; at: number };
/** On for `t` (s), and what was thrown in it */
function on(s: PlayerState, t: number, each?: (f: number) => void): Thrown[] {
  const out: Thrown[] = [];
  let { n } = brawl;
  for (let f = 0; f < Math.round(t / DT); f++) {
    frame(s);
    brawl.hits.length = 0;
    if (brawl.n !== n) out.push({ blow: brawl.blow, at: f * DT });
    n = brawl.n;
    each?.(f);
  }
  return out;
}
/** A punch, and then Jump, with the button down all the while: up you both go */
function start(seed: number) {
  const { s, them } = ring(seed);
  press(s);
  on(s, 0.5);
  s.jump = true;
  return { s, w: them[0] };
}

describe('held', () => {
  it('goes up, and up: out over the top of them every time, and never down again on the way', () => {
    for (const seed of [1, 2, 3]) {
      const { s, w } = start(seed);
      let [most, dips, apart, under, over] = [0, 0, 0, 0, 0];
      let { n } = ladder;
      const thrown = on(s, 14, () => {
        if (!ladder.n) return;
        most = Math.max(most, up(s));
        dips = Math.max(dips, most - up(s));
        apart = Math.max(apart, Math.hypot(w.x - s.x, w.z - s.z));
        // (from under them …)
        if (ladder.n !== n && middle(w) - s.y > 0.4) under++;
        n = ladder.n;
        // (… to over them)
        if (brawl.on && isRung(brawl.blow) && brawl.t > 0.27 && brawl.t < 0.29 && s.y > middle(w)) over++;
      });
      const rungs = thrown.filter((b) => isRung(b.blow));
      expect(rungs.length).toBeGreaterThan(24);
      // (one and then the other)
      rungs.forEach((b, i) => expect(b.blow).toBe(i % 2 ? 'burner' : 'twist'));
      expect(under).toBe(rungs.length);
      expect(over).toBeGreaterThanOrEqual(rungs.length - 1);
      expect(most).toBeGreaterThan(70);
      expect(dips).toBeLessThan(0.15);
      expect(apart).toBeLessThan(1.8);
      expect(brawl.count).toBeGreaterThan(55);
      expect(brawl.called).toBe('Leaving orbit');
      clearRing();
    }
  });

  it('as high as it goes, and that’s the end of it: a heel, and back down', () => {
    const { s } = start(4);
    let top = 0;
    const thrown = on(s, 40, () => (top = Math.max(top, up(s))));
    expect(top).toBeGreaterThan(SKY);
    expect(top).toBeLessThan(SKY + 15);
    expect(thrown.filter((b) => b.blow === 'meteor').length).toBeGreaterThan(0);
    expect(s.airborne).toBe(false);
  });

  it('it goes the way you’re holding, if you’re holding one along with Jump', () => {
    const { s, w } = start(5);
    on(s, 1.5);
    const [x, z] = [s.x, s.z];
    s.keys.add('Space');
    s.keys.add('KeyW');
    on(s, 3);
    expect(ladder.n).toBeGreaterThan(6);
    const along = -Math.sin(s.yaw) * (s.x - x) - Math.cos(s.yaw) * (s.z - z);
    expect(along).toBeGreaterThan(3);
    expect(Math.hypot(w.x - s.x, w.z - s.z)).toBeLessThan(2.2);
  });
});

describe('let go of', () => {
  it('there’s a heel, and it brings them all the way down; and you, on one knee', () => {
    const { s, w } = start(6);
    on(s, 3);
    const high = up(s);
    expect(high).toBeGreaterThan(9);
    s.keys.clear();
    let fast = 0;
    let you = Infinity;
    let they = Infinity;
    const after = on(s, 6, (f) => {
      fast = Math.min(fast, w.limp?.doll.bodies[0].vy ?? 0);
      if (w.hop < 0.4) they = Math.min(they, f);
      if (!s.airborne) you = Math.min(you, f);
    });
    expect(after.map((b) => b.blow)).toEqual(['meteor']);
    expect(fast).toBeLessThan(-20);
    // (they’re down first, a good way)
    expect(they).toBeLessThan(you - 20);
    expect(s.airborne).toBe(false);
    expect(ladder.fell).toBeGreaterThan(9);
    expect(ladder.n).toBe(0);
  });
  it('after only one or two, there isn’t', () => {
    const { s } = start(7);
    on(s, 0.7);
    expect(ladder.n).toBe(1);
    s.keys.clear();
    expect(on(s, 3).some((b) => b.blow === 'meteor')).toBe(false);
    expect(s.airborne).toBe(false);
  });
});

describe('a press at a time', () => {
  const tap = (s: PlayerState) => {
    press(s);
    on(s, 0.05);
    s.keys.delete('Mouse0');
  };
  it('goes on just the same, and there’s time to be late', () => {
    for (const [gap, seed] of [[0.18, 1], [0.4, 2], [0.75, 3]] as const) {
      const { s, them } = ring(seed);
      tap(s);
      on(s, 0.16);
      s.jump = true;
      on(s, 0.35);
      for (let i = 0; i < Math.round(6 / (gap + 0.05)); i++) {
        tap(s);
        on(s, gap);
      }
      expect(ladder.n, `${gap} s apart`).toBeGreaterThan(5);
      expect(up(s), `${gap} s apart`).toBeGreaterThan(14);
      expect(them[0].limp).not.toBeNull();
      clearRing();
    }
  });
  it('and away and punch is the heel', () => {
    const { s } = ring(8);
    tap(s);
    on(s, 0.16);
    s.jump = true;
    on(s, 0.35);
    for (let i = 0; i < 6; i++) {
      tap(s);
      on(s, 0.2);
    }
    s.keys.add('KeyS');
    askBlow();
    expect(on(s, 0.6).map((b) => b.blow)).toEqual(['meteor']);
  });
});

describe('not', () => {
  it('in your own eyes, or with the jetpack on, or at somebody who’s stood there', () => {
    const real = start(9);
    brawl.real = true;
    expect(on(real.s, 4).some((b) => isRung(b.blow))).toBe(false);
    clearRing();
    brawl.real = false;

    const jet = start(9);
    on(jet.s, 0.2);
    jet.s.jet.equipped = true;
    expect(on(jet.s, 3).some((b) => isRung(b.blow))).toBe(false);
    jet.s.jet.equipped = false;
    clearRing();

    const { s, them } = ring(9);
    stand(s, them[0], 1.1);
    s.jump = true;
    on(s, 0.17);
    s.keys.add('Space');
    askBlow();
    on(s, 0.05);
    expect(brawl.blow).toBe('uair');
  });
  it('through a ceiling', () => {
    // (under a way through between two buildings: high enough to get going)
    const [x, z] = [-48, -4];
    const g = groundAt(x, z);
    let ceiling = 0.5;
    while (!solidAt(x, g + ceiling, z)) ceiling += 0.1;
    expect(ceiling).toBeGreaterThan(5);
    expect(ceiling).toBeLessThan(9);
    const { s, them } = ring(10);
    Object.assign(s, { x, z, y: g });
    stand(s, them[0], 1);
    press(s);
    on(s, 0.5);
    s.jump = true;
    let head = 0;
    let rungs = 0;
    on(s, 3, () => {
      head = Math.max(head, s.y - g + 1.8);
      rungs = Math.max(rungs, ladder.n);
    });
    expect(rungs).toBeGreaterThan(0);
    // (not over and over, against it)
    expect(rungs).toBeLessThan(4);
    expect(s.airborne).toBe(false);
    expect(head).toBeLessThan(ceiling + 0.3);
  });
});
