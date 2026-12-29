/* A fight, as it goes: what you press and what comes of it, what it does to them, and the shape of the night (octagonGame.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nothing, type Intent } from '../octagonBot';
import { beaten, CARD, forgetFights, nextUp, readFights, yourRecord } from '../octagonCard';
import { againFight, autopilot, BODIES, endFight, FACEOFF, nextFight, OFF_FENCE, startFight, stepFight, STOPPED, takeOver, WALKOUT } from '../octagonGame';
import { outside } from '../octagon';
import { STRIKES, type Button } from '../octagonMoves';
import { LOADS } from '../octagonRules';
import { fight, hands, letGo, since, type FightEvent, type FightEvent as E } from '../octagonState';
import { restoreRandom, seedRandom } from './seeded';

const DT = 1 / 60;
let they: Intent;
let seen = 0;
const heard: E[] = [];
/** On by some frames, the other one doing whatever `they` says (held), and what's happened kept */
function on(frames = 1, each?: (i: number) => void, dt = DT) {
  for (let i = 0; i < frames; i++) {
    each?.(i);
    stepFight(dt);
    const s = since(seen);
    seen = s.now;
    heard.push(...s.fresh);
  }
}
const got = (kind: FightEvent['kind']) => heard.filter((e) => e.kind === kind);
const press = (button: Button, tech = false, low = false) => hands.presses.push({ button, tech, low });
/** In there, the horn gone, this far apart, nobody thinking for the other one */
let hardly = false;
function ring(far = 1.3) {
  startFight(0, hardly);
  they = takeOver(1);
  fight.t = WALKOUT;
  on();
  fight.t = FACEOFF;
  on();
  expect(fight.phase).toBe('fight');
  apart(far);
  heard.length = 0;
}
function apart(far: number) {
  const [a, b] = fight.fighters;
  Object.assign(a, { x: -far / 2, z: 0, vx: 0, vz: 0 });
  Object.assign(b, { x: far / 2, z: 0, vx: 0, vz: 0 });
}
const you = () => fight.fighters[0];
const foe = () => fight.fighters[1];

beforeEach(() => {
  hardly = false;
  seedRandom(3);
  letGo();
  heard.length = 0;
  seen = 0;
  forgetFights();
});
afterEach(() => {
  autopilot(null);
  endFight();
  restoreRandom();
});

describe('what you press', () => {
  it('a press is thrown there and then, lands when it says, and does what it does', () => {
    ring();
    press('leftHand');
    on();
    expect(you().act).toBe('strike');
    expect(you().strike?.id).toBe('jab');
    on(Math.ceil(STRIKES.jab.hit / DT) + 1);
    expect(got('land')).toHaveLength(1);
    expect(got('land')[0]).toMatchObject({ by: 0, on: 1, strike: 'jab', landed: 'clean', zone: 'head' });
    expect(got('land')[0].dx).toBeGreaterThan(0.9);
    expect(foe().health.head).toBeLessThan(100);
    expect(foe().act).toBe('hit');
    expect(you().wind).toBeLessThan(100);
    expect(fight.tallies[0]).toMatchObject({ thrown: 1, landed: 1, head: 1 });
    on(40);
    expect(you().act).toBe('guard');
  });
  it('jab, cross, hook, pressed as quick as you like: all three, one after the next', () => {
    ring(1.15);
    press('leftHand');
    on(8);
    press('rightHand');
    on(12);
    press('leftHand', true);
    on(60);
    expect(got('throw').map((e) => e.strike)).toEqual(['jab', 'cross', 'leadHook']);
    expect(got('throw').map((e) => e.combo)).toEqual([0, 1, 2]);
    expect(got('land').filter((e) => e.landed === 'clean')).toHaveLength(3);
    // (each before the last one's arm is back)
    expect(got('throw')[1].at - got('throw')[0].at).toBeLessThan(STRIKES.jab.end * 0.85);
  });
  it('the hand and the leg of a side together are an uppercut, with nothing waited for', () => {
    for (const [hand, leg, id] of [['leftHand', 'leftLeg', 'leadUpper'], ['rightHand', 'rightLeg', 'rearUpper']] as const) {
      for (const [first, then] of [[hand, leg], [leg, hand]]) {
        ring(0.95);
        press(first);
        on(3);
        // (it's already on its way)
        expect(you().act).toBe('strike');
        press(then);
        on(40);
        expect(heard.filter((e) => e.kind === 'land').map((e) => e.strike)).toEqual([id]);
      }
    }
    // and a hand and a leg with a bit between them are only that
    ring(1.2);
    press('leftHand');
    on(12);
    press('leftLeg');
    on(60);
    expect(got('throw').map((e) => e.strike)).toEqual(['jab', 'leadLegKick']);
  });
  it('block tapped before it is gone calls it back; held all along, it does not', () => {
    ring();
    press('rightHand');
    on(2);
    hands.block = true;
    on(30);
    expect(got('feint')).toHaveLength(1);
    expect(got('land')).toHaveLength(0);
    ring();
    hands.block = true;
    on(10);
    expect(you().block).toBeGreaterThan(0.9);
    press('rightHand');
    on(30);
    expect(got('land')).toHaveLength(1);
    // (up again after)
    on(30);
    expect(you().block).toBeGreaterThan(0.9);
  });
  it('the same thing over and over gets slower, softer and dearer', () => {
    // (on hard, it all costs you what it costs)
    hardly = true;
    ring();
    const did: number[] = [];
    for (let i = 0; i < 6; i++) {
      apart(1.3);
      const before = foe().health.head;
      press('rightHand');
      on(20);
      did.push(before - foe().health.head);
      on(20);
    }
    expect(did[5]).toBeLessThan(did[0] * 0.5);
    expect(you().wind).toBeLessThan(65);
  });
  it('southpaw, it is still the hand you pressed', () => {
    ring();
    hands.swap = true;
    on(20);
    expect(you().lead).toBe(-1);
    press('rightHand');
    on(30);
    expect(got('throw')[0].strike).toBe('jab');
  });
});

describe('getting about', () => {
  it('goes the way the picture has it, forward quicker than back, and is stopped by them and by the fence', () => {
    ring(3);
    hands.right = 1;
    on(30);
    const fwd = you().vx;
    expect(fwd).toBeGreaterThan(1.8);
    on(200);
    expect(foe().x - you().x).toBeGreaterThanOrEqual(BODIES - 2e-3);
    hands.right = -1;
    on(40);
    expect(you().vx).toBeLessThan(-1.2);
    expect(-you().vx).toBeLessThan(fwd);
    on(400);
    expect(outside(you().x, you().z).by).toBeCloseTo(-OFF_FENCE, 2);
  });
  it('tapped twice the same way, all at once; tapped one way and then another, not', () => {
    const go = (ways: [number, number][]) => {
      ring(3);
      const from = you().x;
      let wind = 100;
      for (const [r, n] of ways) {
        hands.right = r;
        for (let i = 0; i < n; i++) {
          on();
          wind = Math.min(wind, you().wind);
        }
      }
      return { went: you().x - from, wind };
    };
    const once = go([[1, 3], [0, 3], [0, 12], [1, 3], [0, 14]]);
    const twice = go([[1, 3], [0, 3], [1, 3], [0, 26]]);
    expect(twice.went).toBeGreaterThan(once.went + 0.2);
    expect(twice.wind).toBeLessThan(once.wind);
  });
  it('tapped it goes there and then; held it is wound up, and goes when it is let go of, harder', () => {
    const cross = (held: number) => {
      ring(1.2);
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      press('rightHand');
      hands.held.rightHand = true;
      let at = 0;
      let load = 0;
      on(90, (i) => {
        if (i * DT >= held) hands.held.rightHand = false;
        load = Math.max(load, you().strike?.load ?? 0);
        if (!at && got('land').length) at = i * DT;
      });
      vi.restoreAllMocks();
      return { at, load, power: got('land')[0].power!, wind: you().wind };
    };
    const [tap, slow, half, full] = [cross(0.05), cross(0.14), cross(0.4), cross(3)];
    expect(tap.load).toBe(0);
    expect(tap.at).toBeLessThan(STRIKES.cross.hit + 0.05);
    // (somebody slow off the key hardly waits for it)
    expect(slow.load).toBe(0);
    expect(slow.at - tap.at).toBeLessThan(0.05);
    expect(half.power).toBeGreaterThan(tap.power * 1.2);
    expect(full.power).toBeGreaterThan(half.power * 1.1);
    expect(half.at).toBeGreaterThan(0.4);
    expect(half.at).toBeLessThan(0.4 + STRIKES.cross.hit + 0.05);
    // (nobody can hold on to it for ever)
    expect(full.load).toBe(1);
    expect(full.at).toBeLessThan(LOADS.for + 0.55);
    expect(full.wind).toBeLessThan(tap.wind);
  });
  it('winding one up can be called off, and is knocked out of you', () => {
    ring(1.2);
    press('rightHand');
    hands.held.rightHand = true;
    on(24);
    expect(you().strike?.loading).toBe(true);
    hands.block = true;
    on(2);
    expect(got('feint')).toHaveLength(1);
    ring(1.2);
    press('rightHand');
    hands.held.rightHand = true;
    they.ask = 'leadHook';
    on(24);
    expect(you().act).toBe('hit');
    on(60);
    expect(got('land').filter((e) => e.by === 0)).toHaveLength(0);
  });
  it('comes to the same however often the screen is drawn', () => {
    // (they're not all quite as hard as each other: these are)
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const run = (dt: number) => {
      ring(2.2);
      const T = (s: number, f: () => void) => {
        const n = Math.round(s / dt);
        for (let i = 0; i < n; i++) {
          f();
          on(1, undefined, dt);
        }
      };
      T(0.6, () => (hands.right = 1));
      hands.right = 0;
      press('leftHand');
      T(0.2, () => {});
      press('rightHand');
      T(1, () => {});
      return [you().x, foe().x, foe().health.head, you().wind, you().stun, foe().stun];
    };
    const a = run(1 / 60);
    for (const dt of [1 / 30, 1 / 120, 1 / 150, 1 / 300]) run(dt).forEach((v, i) => expect(Math.abs(v - a[i]), `${dt} ${i}`).toBeLessThan(i < 2 ? 0.05 : 1.6));
    vi.restoreAllMocks();
  });
});

describe('stopping them', () => {
  it('slip a cross and hit them straight after: it counts for more', () => {
    const cross = (slips: boolean) => {
      ring(1.25);
      they.ask = 'cross';
      on(6);
      they.ask = null;
      if (slips) hands.slip = true;
      on(12);
      const was = got('land')[0].landed;
      press('rightHand');
      on(40);
      return { was, hit: heard.find((e) => e.kind === 'land' && e.by === 0) };
    };
    const a = cross(true);
    expect(a.was).toBe('slipped');
    expect(a.hit).toMatchObject({ landed: 'clean', counter: true });
    expect(cross(false).was).toBe('clean');
  });
  it('slip while backing off leans back; ducking gets under a kick to the head', () => {
    ring(1.35);
    hands.right = -1;
    hands.slip = true;
    on();
    expect(you().act).toBe('pull');
    hands.right = 0;
    ring(1.3);
    they.ask = 'rearHeadKick';
    on(18);
    hands.duck = true;
    on(24);
    expect(got('land')[0].landed).toBe('slipped');
    expect(you().health.head).toBe(100);
  });
  it('a high guard stops one to the head, wears down, and gives in the end', () => {
    ring();
    Object.assign(they, nothing(), { block: true });
    on(12);
    let n = 0;
    for (; n < 30 && !got('guardBreak').length; n++) {
      apart(1.3);
      Object.assign(they, { block: true });
      you().wind = 100;
      press(n % 2 ? 'leftHand' : 'rightHand');
      on(34, () => Object.assign(they, { block: true }));
    }
    expect(got('land')[0].landed).toBe('blocked');
    expect(n).toBeGreaterThan(4);
    expect(n).toBeLessThan(20);
    expect(foe().guard).toBeLessThan(40);
  });
  it('a low one checks a leg kick, and it is the kicker who is sorry: twice, quick, and the leg goes', () => {
    ring();
    Object.assign(they, { block: true, low: true });
    on(12);
    press('rightLeg');
    on(34);
    expect(got('land')[0].landed).toBe('checked');
    expect(you().health.right).toBeLessThan(100);
    apart(1.3);
    on(22);
    press('rightLeg');
    on(40);
    expect(got('buckled')).toHaveLength(1);
    expect(you()).toMatchObject({ lame: -1 });
    expect(you().buckled).toBeGreaterThan(0);
  });
});

describe('what it does to them', () => {
  it('the head comes back, the body hardly, the legs never', () => {
    ring(2.6);
    Object.assign(foe().health, { head: 40, body: 40, left: 40 });
    Object.assign(foe().most, { head: 80, body: 80, left: 40 });
    on(60 * 8);
    expect(foe().health.head).toBeGreaterThan(65);
    expect(foe().health.head).toBeLessThanOrEqual(80);
    expect(foe().health.body).toBeLessThan(46);
    expect(foe().health.body).toBeGreaterThan(41);
    expect(foe().health.left).toBe(40);
  });
  it('enough to the head, quick enough, and their legs go; left alone, it wears off', () => {
    ring(1.2);
    const all = ['rightHand', 'leftHand'] as const;
    for (let i = 0; i < 12 && !got('rocked').length; i++) {
      apart(1.15);
      you().wind = 100;
      press(all[i % 2], true);
      on(20);
    }
    expect(got('rocked')).toHaveLength(1);
    expect(foe().rocked).toBeGreaterThan(2);
    expect(foe().chin).toBeLessThan(1);
    const chin = foe().chin;
    on(60 * 6);
    expect(foe().rocked).toBe(0);
    expect(got('recovered').length).toBeGreaterThan(0);
    // (but not the chin)
    expect(foe().chin).toBe(chin);
  });
  it('the same, spread out, does not: it drains away', () => {
    ring(1.2);
    for (let i = 0; i < 8; i++) {
      apart(1.15);
      press(i % 2 ? 'leftHand' : 'rightHand');
      on(60 * 3);
    }
    expect(got('rocked')).toHaveLength(0);
    expect(foe().stun).toBe(0);
  });
  it('the body takes their wind, and bent double, one more there ends it', () => {
    ring(1.1);
    for (let i = 0; i < 40 && !got('bodied').length; i++) {
      apart(1.05);
      you().wind = 100;
      press(i % 2 ? 'leftHand' : 'rightHand', true, true);
      on(34);
    }
    expect(got('bodied')).toHaveLength(1);
    expect(foe().wind).toBeLessThan(40);
    expect(foe().bodied).toBeGreaterThan(0);
    foe().health.body = 2;
    apart(1.05);
    press('rightHand', true, true);
    on(40);
    expect(got('over')[0]).toMatchObject({ by: 0, how: 'body' });
    expect(foe().act).toBe('folded');
  });
  it('a leg goes, then goes for good', () => {
    ring(1.3);
    for (let i = 0; i < 80 && !got('over').length; i++) {
      apart(1.3);
      you().wind = 100;
      press(i % 2 ? 'leftLeg' : 'rightLeg');
      on(48);
    }
    expect(got('buckled')).toHaveLength(1);
    expect(got('over')[0]).toMatchObject({ by: 0, how: 'legs' });
  });
});

describe('put down', () => {
  /** One of theirs that puts you down, however badly luck has it */
  function floored(head: number, chin: number) {
    ring(1.3);
    Object.assign(you(), { rocked: 3, chin });
    you().health.head = head;
    they.ask = 'rearHeadKick';
    on(45);
  }
  it('counted, and up again if you want it enough', () => {
    floored(10, 0.75);
    expect(got('down')).toHaveLength(1);
    expect(fight.phase).toBe('count');
    const left = fight.left;
    let n = 0;
    while (fight.phase === 'count' && n < 60 * 15) on(1, () => n++ % 8 === 0 && press('leftHand'));
    expect(fight.phase).toBe('fight');
    expect(fight.how).toBe(null);
    // (the clock waits, and nobody's up before four)
    expect(fight.left).toBeGreaterThan(left - 0.2);
    expect(Math.max(...got('count').map((e) => e.count!))).toBeGreaterThanOrEqual(4);
    expect(got('up')).toHaveLength(1);
    // (and none of what it took to get up comes out as punches)
    on(30);
    expect(got('throw').filter((e) => e.by === 0)).toHaveLength(0);
    expect(Math.hypot(foe().x - you().x, foe().z - you().z)).toBeGreaterThan(1.5);
  });
  it('and out, if you do nothing about it', () => {
    floored(10, 0.75);
    on(60 * 13);
    expect(Math.max(...got('count').map((e) => e.count!))).toBe(10);
    expect(got('over')[0]).toMatchObject({ by: 1, how: 'ko' });
    expect(you().act === 'out' || you().act === 'lost').toBe(true);
    expect(yourRecord()).toEqual([0, 1, 0]);
  });
  it('the third time in a round is the last', () => {
    floored(10, 0.75);
    you().downs = 2;
    const n = got('down').length;
    let i = 0;
    while (fight.phase === 'count' && i < 60 * 15) on(1, () => i++ % 6 === 0 && press('leftHand'));
    apart(1.3);
    // (round to face each other again)
    on(25);
    Object.assign(you(), { rocked: 3 });
    you().health.head = 3;
    you().chin = 1;
    they.ask = 'rearHeadKick';
    on(45);
    expect(got('down').length).toBe(n + 1);
    expect(got('over')[0]?.how).toMatch(/ko/);
  });
  it('gets up from where they were seen to fall', () => {
    floored(10, 0.75);
    you().lay = { x: -2, z: 1, yaw: 0.3 };
    let i = 0;
    while (you().act !== 'rise' && i < 60 * 15) on(1, () => i++ % 6 === 0 && press('leftHand'));
    expect([you().x, you().z]).toEqual([-2, 1]);
    on(120);
    expect(you().lay).toBe(null);
  });
});

describe('the night', () => {
  it('in, nose to nose, the horn; three rounds of it with nothing thrown, and it is a draw', () => {
    startFight(0, false);
    takeOver(1);
    const phases: string[] = [];
    let t = 0;
    while (t < 60 * 60 * 6 && !(fight.phase === 'result' && fight.t > 3)) {
      on();
      if (phases[phases.length - 1] !== fight.phase) phases.push(fight.phase);
      t++;
    }
    expect(phases).toEqual(['walkout', 'faceoff', 'fight', 'corner', 'fight', 'corner', 'fight', 'result']);
    expect(got('horn')).toHaveLength(3);
    expect(got('ten')).toHaveLength(3);
    expect(got('end')).toHaveLength(3);
    expect(fight).toMatchObject({ winner: null, how: 'draw' });
    expect(fight.cards.map((c) => c.length)).toEqual([3, 3, 3]);
    // (about four minutes, start to finish)
    expect(t / 60).toBeGreaterThan(230);
    expect(t / 60).toBeLessThan(270);
    expect(yourRecord()).toEqual([0, 0, 1]);
  });
  it('skipped, it gets on with it', () => {
    startFight(0, false);
    takeOver(1);
    let n = 0;
    while (fight.phase !== 'fight' && n++ < 600) on(1, () => (hands.skip = true));
    expect(n).toBeLessThan(60);
  });
  it('stopped: seen again, for as long as the cameras want it and no longer; then an arm held up, and whoever is next', () => {
    ring(1.3);
    foe().chin = 0;
    foe().rocked = 3;
    foe().health.head = 1;
    foe().downsAll = 6;
    press('rightLeg', true);
    on(40);
    expect(got('over')[0]).toMatchObject({ by: 0, how: 'ko', strike: 'rearHeadKick' });
    expect(fight.phase).toBe('stopped');
    on(Math.ceil(STOPPED / DT) + 1);
    expect(fight.phase).toBe('replay');
    expect(fight.replay.on).toBe(true);
    expect(fight.replay.of).toBeCloseTo(got('over')[0].at, 3);
    expect(you().act).toBe('won');
    on(60);
    expect(fight.phase).toBe('replay');
    fight.replay.done = true;
    on();
    expect(fight.phase).toBe('result');
    on(200);
    expect(fight.ref.pose).toBe('raise');
    expect(foe().act).toBe('lost');
    expect(beaten(0)).toBe(true);
    expect(nextUp()).toBe(1);
    nextFight();
    expect(fight.foe).toBe(1);
    expect(fight.fighters[1].name).toBe(CARD[1].name);
    againFight();
    expect(fight.foe).toBe(1);
    // (nobody showing it again: it doesn't wait for ever)
    ring(1.3);
  });
  it('five rounds for the belt, and it is only new the once', () => {
    const win = () => {
      startFight(CARD.length - 1, false);
      expect(fight.rounds).toBe(5);
      takeOver(1);
      fight.t = WALKOUT;
      on();
      fight.t = FACEOFF;
      on();
      apart(1.3);
      Object.assign(foe(), { chin: 0, rocked: 3, downsAll: 9 });
      foe().health.head = 1;
      press('rightLeg', true);
      on(40);
      expect(fight.winner).toBe(0);
      return fight.belt;
    };
    expect(win()).toBe(true);
    expect(win()).toBe(false);
  });
  it('what is kept is read back, whatever state it is in', () => {
    expect(readFights(null).beaten).toEqual(CARD.map(() => false));
    expect(readFights('{"beaten":[true,1,"x"],"won":3,"lost":-2,"belts":"y"}')).toMatchObject({ beaten: [true, false, false, false, false], won: 3, lost: 0, belts: 0 });
    expect(readFights('nonsense').won).toBe(0);
  });
});
