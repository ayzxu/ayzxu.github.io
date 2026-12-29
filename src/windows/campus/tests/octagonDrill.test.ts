/* The warm-up (octagonDrill.ts): that everything it asks for can be done with the keys it says, that nobody's hurt by it, and that it's only the
   once. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });

const { drill, LESSONS } = await import('../octagonDrill');
const { endFight, FACEOFF, startFight, stepFight, WALKOUT } = await import('../octagonGame');
const { fight, hands } = await import('../octagonState');

const DT = 1 / 60;
const on = (s: number, each?: () => void) => {
  for (let t = 0; t < s; t += DT) {
    each?.();
    stepFight(DT);
  }
};
const toIt = () => {
  startFight(0, false);
  fight.t = WALKOUT;
  on(DT);
  fight.t = FACEOFF;
  on(DT);
};
const KEY = { H: 'leftHand', U: 'rightHand', J: 'leftLeg', I: 'rightLeg' } as const;

describe('the warm-up', () => {
  beforeEach(() => {
    kept.clear();
    endFight();
  });
  afterAll(() => {
    endFight();
    vi.unstubAllGlobals();
  });

  it('every bit of it can be done with the keys it says, and then it is the fight, with nobody any the worse', () => {
    toIt();
    expect(drill.on).toBe(true);
    const left = fight.left;
    const seen = new Set<string>();
    for (let go = 0; drill.on && go < 400; go++) {
      const l = LESSONS[drill.at];
      if (!l) {
        on(0.2);
        continue;
      }
      seen.add(l.id);
      const [low, tech] = [l.keys.includes('E'), l.keys.includes('Shift')];
      Object.assign(hands, { low, tech, block: l.keys.includes('Space'), right: l.keys.includes('D') ? 1 : 0, up: 0 });
      const hit = l.keys.find((k) => k in KEY) as keyof typeof KEY | undefined;
      if (hit) {
        hands.presses.push({ button: KEY[hit], tech, low });
        if (l.id === 'load') hands.held[KEY[hit]] = true;
        on(0.45);
        hands.held[KEY[hit]] = false;
        on(0.6);
      } else if (l.id === 'slip') {
        const st = fight.fighters[1].strike;
        if (st && st.landed === null && st.t > 0.02) hands.slip = true;
        on(DT);
      } else on(0.1);
    }
    expect([...seen]).toEqual(LESSONS.map((l) => l.id));
    expect(drill.on).toBe(false);
    expect(fight.phase).toBe('fight');
    expect(fight.left).toBeGreaterThan(left - 1);
    for (const f of fight.fighters) expect(f.health).toEqual({ head: 100, body: 100, left: 100, right: 100 });
    expect(fight.tallies[0].thrown).toBe(0);
    // and the clock's going now
    on(0.5);
    expect(fight.left).toBeLessThan(left);
  });
  it('is only the once, and Enter is the end of it', () => {
    toIt();
    expect(drill.on).toBe(true);
    drill.enough = true;
    on(0.1);
    expect(drill.on).toBe(false);
    endFight();
    toIt();
    expect(drill.on).toBe(false);
  });
  it('leaving in the middle leaves it for next time', () => {
    toIt();
    endFight();
    expect(drill.on).toBe(false);
    toIt();
    expect(drill.on).toBe(true);
  });
});
