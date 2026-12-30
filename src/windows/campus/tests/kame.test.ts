/* The kamehameha (kame.ts): its own key, held up in the air; hung there while there's more and more of it, and let go of. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askBlow, brawl, stepBrawl } from '../brawl';
import { clearCraters, craters } from '../craters';
import { knockPerson, people, type Person } from '../crowdSim';
import { healthOf } from '../health';
import { KAME_BUTTON, KAME_KEY } from '../controls';
import { FADES, FILLS, HOLDS, RANGE, SAID, aimAlong, kame, kameLasts } from '../kame';
import type { PlayerState } from '../runner';
import { groundAt } from '../world';
import { DT, clearRing, frame, ring, stand } from './fightRing';

vi.setConfig({ testTimeout: 20000 });
beforeEach(clearCraters);
afterEach(() => {
  clearCraters();
  clearRing();
});

const run = (s: PlayerState, secs: number, each?: () => void) => {
  for (let t = 0; t < secs; t += DT) {
    frame(s);
    each?.();
  }
};
const KEY = 'KeyR';
/** Up, and its key held (or, `punch`: a punch thrown instead, and that held) */
function up(far = 9, punch = false): { s: PlayerState; w: Person } {
  const { s, them } = ring(6);
  const w = them[0];
  stand(s, w, far);
  s.jump = true;
  frame(s);
  run(s, 0.16);
  if (punch) {
    askBlow();
    s.keys.add('KeyF');
  } else s.keys.add(KEY);
  frame(s);
  return { s, w };
}
const off = (s: PlayerState) => s.y - groundAt(s.x, s.z);

describe('the kamehameha', () => {
  it('is its own key, held in the air: you hang there, for as long as it takes', () => {
    const { s } = up();
    // (and nothing else on the way there)
    const thrown = new Set<string>();
    run(s, 0.4, () => brawl.on && thrown.add(brawl.blow));
    expect([...thrown]).toEqual(['kame']);
    expect(kame.phase).toBe('gather');
    const y = off(s);
    run(s, 1.4);
    expect(kame.phase).toBe('gather');
    expect(off(s)).toBeGreaterThan(y - 0.05);
    expect(off(s)).toBeLessThan(y + 0.8);
    expect(kame.power).toBeGreaterThan(0.6);
    // (and it goes by itself, if you never let go)
    run(s, FILLS + HOLDS - 1.2);
    expect(kame.phase).toBe('fire');
  });

  it('is that key’s and nothing else’s: a punch up there, however long it’s held, is the punch it always was', () => {
    expect(KEY).toBe(KAME_KEY);
    const { s } = up(9, true);
    let kames = 0;
    const thrown = new Set<string>();
    run(s, 1.5, () => {
      kames += +(kame.phase !== 'off');
      // (down again with it still held, it's the flurry it is on the ground)
      if (brawl.on && s.airborne) thrown.add(brawl.blow);
    });
    expect(kames).toBe(0);
    expect([...thrown]).toEqual(['nair']);
    expect(s.airborne).toBe(false);
  });

  it('and that punch lands at once: there’s no waiting to see whether it’ll be held', () => {
    // (a neutral air can land 0.07 s in)
    const { s } = up(9, true);
    let t = 0;
    let landsAt = -1;
    run(s, 0.4, () => {
      t += DT;
      if (landsAt < 0 && brawl.on && brawl.blow === 'nair' && brawl.t >= 0.07) landsAt = t;
    });
    expect(landsAt).toBeGreaterThan(0);
    expect(landsAt).toBeLessThan(0.09);
  });

  it('comes after a punch that’s on its way, once that’s landed', () => {
    const { s } = up(9, true);
    s.keys.delete(KEY);
    s.keys.add(KEY);
    const thrown: string[] = [];
    run(s, 0.6, () => brawl.on && thrown[thrown.length - 1] !== brawl.blow && thrown.push(brawl.blow));
    expect(thrown).toEqual(['nair', 'kame']);
    expect(kame.phase).toBe('gather');
  });

  it('works from the button a touch screen has for it', () => {
    const { s } = ring(6);
    s.jump = true;
    frame(s);
    run(s, 0.16);
    s.keys.add(KAME_BUTTON);
    run(s, 0.4);
    expect(kame.phase).toBe('gather');
    s.keys.delete(KAME_BUTTON);
    run(s, 0.4);
    expect(kame.phase).toBe('fire');
  });

  it('held from the ground, there’s one as soon as you’re up: and only the one, till it’s let go of', () => {
    const { s } = ring(6);
    s.keys.add(KEY);
    run(s, 0.5);
    expect(kame.phase).toBe('off');
    expect(brawl.on).toBe(false);
    s.jump = true;
    run(s, 0.5);
    expect(kame.phase).toBe('gather');
    // (all of it, and down again, with the key never let go of)
    let again = 0;
    let was = kame.phase;
    run(s, 9, () => {
      again += +(kame.phase === 'gather' && was !== 'gather');
      was = kame.phase;
      if (!s.airborne && kame.phase === 'off' && !s.jump) s.jump = true;
    });
    expect(again).toBe(0);
  });

  it('held on the ground, a punch is still a flurry', () => {
    const { s } = ring(6);
    askBlow();
    s.keys.add('KeyF');
    let kames = 0;
    run(s, 2, () => (kames += +(kame.phase !== 'off')));
    expect(kames).toBe(0);
    expect(brawl.rush).toBeGreaterThan(3);
  });

  it('is said, a word at a time, and then let go of', () => {
    const { s } = up(60);
    const heard: string[] = [];
    run(s, 2.2, () => heard.push(brawl.called));
    s.keys.delete(KEY);
    run(s, 0.3, () => heard.push(brawl.called));
    const said = heard.filter((q, i) => q && q !== heard[i - 1]);
    expect(said.slice(-5)).toEqual([...SAID.map(([, q]) => q), 'Kamehameha!']);
  });

  it('gets there almost at once, carries off whoever’s in the way, and there’s nothing left of them', () => {
    const { s, w } = up(9);
    run(s, 2);
    // (looking down at them)
    s.pitch = -0.12;
    run(s, 0.3);
    s.keys.delete(KEY);
    run(s, 0.5);
    expect(kame.phase).toBe('fire');
    expect(kame.reach).toBeGreaterThan(8);
    expect(healthOf(w)).toBe(0);
    run(s, 0.3);
    expect(w.dust).toBeGreaterThan(0);
  });

  it('there’s less of it, for less time, with less gathered; and then you come down', () => {
    const lasted = (secs: number) => {
      const { s } = up();
      run(s, secs);
      s.keys.delete(KEY);
      let [t, thin] = [0, 0];
      run(s, 5, () => {
        t += +(kame.phase === 'fire') * DT;
        thin += +(kame.phase === 'off' && kame.fades > 0) * DT;
      });
      expect(thin).toBeCloseTo(FADES, 1);
      expect(s.airborne).toBe(false);
      expect(off(s)).toBeCloseTo(0, 1);
      expect(brawl.on).toBe(false);
      clearRing();
      return t;
    };
    const [short, long] = [lasted(0.5), lasted(2.6)];
    expect(short).toBeLessThan(long - 0.6);
    expect(long).toBeCloseTo(kameLasts(1), 1);
  });

  it('goes where you’re looking, and comes round with you; into the ground, it leaves a hole, and then another', () => {
    const { s } = up(60);
    s.pitch = -0.3;
    run(s, 2.4);
    s.keys.delete(KEY);
    run(s, 0.5);
    expect(kame.meets).not.toBeNull();
    expect(kame.reach).toBeLessThan(12);
    expect(craters.length).toBeGreaterThan(0);
    const [n, dx] = [craters.length, kame.dx];
    run(s, 1.2, () => (s.yaw += 0.9 * DT));
    expect(Math.abs(kame.dx - dx)).toBeGreaterThan(0.3);
    const want = [-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch)];
    expect(kame.dx * want[0] + kame.dy * want[1] + kame.dz * want[2]).toBeGreaterThan(0.96);
    expect(craters.length).toBeGreaterThan(n + 1);
  });

  it('up at the sky, it only goes so far', () => {
    const { s } = up(60);
    s.pitch = 0.9;
    run(s, 1.5);
    s.keys.delete(KEY);
    run(s, 1.4);
    expect(kame.reach).toBe(RANGE);
    expect(kame.meets).toBeNull();
    expect(craters).toHaveLength(0);
  });

  it('is still what it is with somebody up there over you, or right in front of you', () => {
    const { s, them } = ring(6);
    knockPerson(them[0], 0.1, 0.1, true, false, 'kick', 9);
    run(s, 0.25);
    s.jump = true;
    frame(s);
    run(s, 0.1);
    s.keys.add(KEY);
    const thrown = new Set<string>();
    run(s, 1.2, () => brawl.on && thrown.add(brawl.blow));
    expect([...thrown]).toEqual(['kame']);
    clearRing();
    const near = up(1.2);
    thrown.clear();
    run(near.s, 0.6, () => brawl.on && thrown.add(brawl.blow));
    expect([...thrown]).toEqual(['kame']);
  });

  it('and again, straight after the last', () => {
    const { s } = up(60);
    run(s, 0.6);
    s.keys.delete(KEY);
    run(s, 4);
    expect(kame.phase).toBe('off');
    s.jump = true;
    run(s, 0.18);
    s.keys.add(KEY);
    const thrown = new Set<string>();
    run(s, 0.4, () => brawl.on && thrown.add(brawl.blow));
    expect([...thrown]).toEqual(['kame']);
    expect(kame.phase).toBe('gather');
  });

  it('is dead still: the aim doesn’t hop as you look about', () => {
    // (over the lawn, at the ground a few metres off, turning steadily)
    const { s } = up(60);
    s.pitch = -0.35;
    run(s, 0.6);
    const ways: number[] = [];
    run(s, 1.2, () => {
      s.yaw += 0.4 * DT;
      const [dx, dy, dz] = [-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch)];
      // (the camera, behind you and off to one side)
      aimAlong(s.x - dx * 4 - dz * 1.35, s.y + 1.9 - dy * 4, s.z - dz * 4 + dx * 1.35, dx, dy, dz, 4, DT);
      ways.push(Math.atan2(kame.dx, kame.dz));
    });
    let jolt = 0;
    for (let i = 8; i < ways.length; i++) jolt = Math.max(jolt, Math.abs(ways[i] - 2 * ways[i - 1] + ways[i - 2]));
    expect(jolt).toBeLessThan(0.002);
  });

  it('knocked out of the middle of it, that’s the end of it', () => {
    const { s } = up();
    run(s, 1);
    expect(kame.phase).toBe('gather');
    stepBrawl(s, DT, false);
    expect(kame.phase).toBe('off');
    expect(kame.fades).toBe(0);
    expect(people.length).toBeGreaterThan(0);
  });
});
