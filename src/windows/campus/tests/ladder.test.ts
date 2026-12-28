/* Up through somebody, and up through them again (ladder.ts): each in time for the next, and all the way down after. */
import { afterEach, describe, expect, it } from 'vitest';
import { askBlow, brawl } from '../brawl';
import type { Blow } from '../brawlPose';
import { knockPerson } from '../crowdSim';
import { kame } from '../kame';
import { isRung, ladder } from '../ladder';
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
/** A press, and let go of */
const tap = (s: PlayerState) => {
  press(s);
  on(s, 0.05);
  s.keys.delete('Mouse0');
};
/** A punch, then Jump, kept held: up you both go, and up through them the first time */
function start(seed: number, x?: { x: number; z: number; y: number }) {
  const { s, them } = ring(seed);
  if (x) {
    Object.assign(s, x);
    stand(s, them[0], 1);
  }
  tap(s);
  on(s, 0.16);
  s.keys.add('Space');
  s.jump = true;
  on(s, 0.02);
  until(s, () => brawl.blow === 'rise' && brawl.t > 0.3);
  return { s, w: them[0] };
}
function until(s: PlayerState, is: () => boolean, most = 2) {
  for (let t = 0; t < most && !is(); t += DT) frame(s);
}
/** And up through them, so many times, each pressed this far into the one before (s) */
function climb(s: PlayerState, times: number, at = 0.3, each?: () => void) {
  const thrown: Thrown[] = [];
  for (let i = 0; i < times; i++) {
    if (isRung(brawl.blow)) until(s, () => !isRung(brawl.blow) || !brawl.on || brawl.t >= at);
    const { n } = ladder;
    tap(s);
    until(s, () => ladder.n > n || ladder.bumped || !s.airborne, 1);
    if (ladder.n > n) thrown.push({ blow: brawl.blow, at: i });
    each?.();
  }
  return thrown;
}

describe('in time', () => {
  it('goes up, and up: out over the top of them every time', () => {
    for (const seed of [1, 2, 3]) {
      const { s, w } = start(seed);
      let [apart, most] = [0, 0];
      const thrown = climb(s, 14, 0.3, () => {
        apart = Math.max(apart, Math.hypot(w.x - s.x, w.z - s.z));
        most = Math.max(most, up(s));
      });
      expect(ladder.n, `seed ${seed}`).toBe(14);
      // (one and then the other)
      thrown.forEach((b, i) => expect(b.blow).toBe(i % 2 ? 'burner' : 'twist'));
      expect(most).toBeGreaterThan(30);
      expect(apart).toBeLessThan(1.8);
      expect(brawl.called).toBe('Is that a plane?');
      clearRing();
    }
  });

  it('it goes the way you’re holding, if you’re holding one along with Jump', () => {
    const { s, w } = start(5);
    s.keys.add('KeyW');
    const [x, z] = [s.x, s.z];
    climb(s, 8);
    expect(ladder.n).toBe(8);
    const along = -Math.sin(s.yaw) * (s.x - x) - Math.cos(s.yaw) * (s.z - z);
    expect(along).toBeGreaterThan(3);
    expect(Math.hypot(w.x - s.x, w.z - s.z)).toBeLessThan(2.2);
  });

  it('away and punch is a heel, and it brings them all the way down; and you, on one knee', () => {
    const { s, w } = start(6);
    climb(s, 6);
    expect(up(s)).toBeGreaterThan(9);
    until(s, () => brawl.t >= 0.3);
    s.keys.delete('Space');
    s.keys.add('KeyS');
    tap(s);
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
});

describe('it’s to be earned', () => {
  it('held on to, nothing comes of it', () => {
    const { s } = start(1);
    press(s);
    on(s, 4);
    expect(ladder.n).toBeLessThan(2);
    expect(s.airborne && kame.phase === 'off').toBe(false);
  });
  it('too soon, or too late, and that’s all there is of it', () => {
    for (const at of [0.12, 0.52]) {
      const { s } = start(2);
      climb(s, 3);
      expect(ladder.n).toBe(3);
      climb(s, 5, at);
      expect(ladder.n, `${at}`).toBeLessThan(5);
      on(s, 6);
      expect(s.airborne).toBe(false);
      clearRing();
    }
  });
  it('nor by pressing as fast as you can', () => {
    let best = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { s } = start(seed);
      for (let i = 0; i < 40; i++) {
        tap(s);
        on(s, 0.05);
        best = Math.max(best, ladder.n);
      }
      clearRing();
    }
    expect(best).toBeLessThan(2);
  });
  it('and there’s less time for it, the more it’s been', () => {
    const { s } = start(3);
    climb(s, 2, 0.4);
    expect(ladder.n).toBe(2);
    climb(s, 12, 0.28);
    const { n } = ladder;
    expect(n).toBeGreaterThan(10);
    climb(s, 2, 0.4);
    expect(ladder.n).toBeLessThan(n + 2);
  });
  it('and it’s only out of the uppercut: a neutral air’s a neutral air', () => {
    const { s, them } = ring(6);
    knockPerson(them[0], 0.1, 0.1, true, false, 'kick', 9);
    on(s, 0.25);
    s.jump = true;
    on(s, 0.12);
    tap(s);
    expect(on(s, 1).some((b) => isRung(b.blow))).toBe(false);
    expect(ladder.n).toBe(0);
  });
});

describe('not', () => {
  it('in your own eyes, or with the jetpack on, or at somebody who’s stood there', () => {
    const real = start(9);
    brawl.real = true;
    expect(climb(real.s, 3).some((b) => isRung(b.blow))).toBe(false);
    clearRing();
    brawl.real = false;

    const jet = start(9);
    jet.s.jet.equipped = true;
    expect(climb(jet.s, 3).some((b) => isRung(b.blow))).toBe(false);
    jet.s.jet.equipped = false;
    clearRing();

    const { s, them } = ring(9);
    stand(s, them[0], 1.1);
    s.jump = true;
    on(s, 0.17);
    s.keys.add('Space');
    tap(s);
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
    const { s } = start(10, { x, z, y: g });
    let head = 0;
    let rungs = 0;
    const look = () => {
      if (brawl.on && isRung(brawl.blow)) head = Math.max(head, s.y - g + 1.8);
      rungs = Math.max(rungs, ladder.n);
    };
    climb(s, 6, 0.3, look);
    on(s, 3, look);
    expect(rungs).toBeGreaterThan(0);
    // (not over and over, against it)
    expect(rungs).toBeLessThan(4);
    expect(s.airborne).toBe(false);
    expect(head).toBeLessThan(ceiling + 0.3);
  });
});
