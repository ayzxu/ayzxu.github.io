/* The opponents (octagonBot.ts, octagonCard.ts), fought by a stand-in for you a good few times over: whether each of them's harder than
   the last, hard's hard and still not impossible, and none of it ever goes wrong. OCTAGON_FIGHTS=n plays more of them. */
import { afterAll, describe, expect, it } from 'vitest';
import { outside } from '../octagon';
import { Brain, nothing, QUICKEST } from '../octagonBot';
import { CARD, forgetFights, onHard } from '../octagonCard';
import { autopilot, BODIES, endFight, OFF_FENCE, startFight, stepFight } from '../octagonGame';
import { STRIKES, type StrikeId } from '../octagonMoves';
import { fight, since, type Finish } from '../octagonState';
import { played, type Kind } from './learner';
import { restoreRandom, seedRandom, seedsFor } from './seeded';

afterAll(() => {
  autopilot(null);
  endFight();
  restoreRandom();
});

const SEEDS = seedsFor('OCTAGON_FIGHTS', Array.from({ length: 12 }, (_, i) => i + 1));
type Fought = { winner: 0 | 1 | null; how: Finish; rounds: number; thrown: Record<string, number>; downs: number; /** times you were rocked, and how long it went on (s, of fighting) */ rocked: number; secs: number };

/** One of them, right through, watching for anything that shouldn't be */
function bout(foe: number, hard: boolean, level: number, seed: number): Fought {
  seedRandom(seed * 7919 + foe * 31 + (hard ? 5 : 0) + Math.round(level * 1000));
  autopilot(level);
  startFight(foe, hard);
  const thrown: Record<string, number> = {};
  let last = 0;
  let [rocked, secs] = [0, 0];
  let still = 0;
  let was = '';
  for (let n = 0; fight.phase !== 'result'; n++) {
    stepFight(1 / 60);
    if (fight.phase === 'replay') fight.replay.done = true;
    const s = since(last);
    last = s.now;
    for (const e of s.fresh) if (e.kind === 'throw' && e.by === 1) thrown[e.strike!] = (thrown[e.strike!] ?? 0) + 1;
    for (const e of s.fresh) if (e.kind === 'rocked' && e.on === 0) rocked++;
    if (fight.phase === 'fight') secs += 1 / 60;
    // (no phase goes on for ever: the longest's a round)
    const now = `${fight.phase} ${fight.round}`;
    still = now === was ? still + 1 : 0;
    was = now;
    if (still > 60 * 100) throw new Error(`stuck in ${now}`);
    const [a, b] = fight.fighters;
    for (const f of [a, b]) {
      const all = [f.x, f.z, f.yaw, f.vx, f.vz, f.wind, f.gas, f.stun, f.chin, f.guard, f.block, f.rising, ...Object.values(f.health), ...Object.values(f.most)];
      if (!all.every(Number.isFinite)) throw new Error(`not a number: ${all.join()}`);
      if (outside(f.x, f.z).by > -OFF_FENCE + 0.02) throw new Error('through the fence');
      if (Object.values(f.health).some((h) => h < 0 || h > 100) || f.wind < 0 || f.wind > 100.01 || f.chin < 0) throw new Error('more than there is of them');
      if (Math.hypot(f.vx, f.vz) > 9) throw new Error(`off like a rocket: ${Math.hypot(f.vx, f.vz)}`);
    }
    if (fight.phase === 'fight' && a.act !== 'down' && b.act !== 'down' && Math.hypot(a.x - b.x, a.z - b.z) < BODIES - 0.03) throw new Error('in the same place');
  }
  const out = { winner: fight.winner, how: fight.how!, rounds: fight.round, thrown, downs: fight.fighters[0].downsAll + fight.fighters[1].downsAll, rocked, secs };
  endFight();
  return out;
}
/** How often a middling stand-in's rocked, at the most (times a minute of fighting) */
const ROCKED = 0.6;
const wins = (all: Fought[]) => all.filter((f) => f.winner === 0).length / all.length;

describe('the card', () => {
  it('each one a good deal like somebody, and none of them like the last', () => {
    expect(CARD).toHaveLength(5);
    expect(new Set(CARD.map((f) => f.name)).size).toBe(5);
    for (const f of CARD) {
      expect(f.looks.m.build).toBe('m');
      expect(f.looks.f.build).toBe('f');
      for (const [often, ...blows] of f.habits) {
        expect(often).toBeGreaterThan(0);
        for (const id of blows) expect(STRIKES[id as StrikeId], `${f.nick}: ${id}`).toBeTruthy();
      }
    }
    expect(CARD.map((f) => !!f.title)).toEqual([false, false, false, false, true]);
  });
  it('nobody sees quicker than anybody can, or hits harder than a champion, hard or not', () => {
    const top = CARD[4].body;
    for (const f of CARD) {
      const h = onHard(f);
      expect(h.mind.sees).toBeGreaterThanOrEqual(QUICKEST);
      expect(h.body.power).toBeLessThanOrEqual(Math.max(top.power, f.body.power));
      expect(h.body.speed).toBeLessThanOrEqual(top.speed);
      expect(h.mind.guards).toBeGreaterThan(f.mind.guards);
      expect(h.mind.guards).toBeLessThan(1);
    }
  });
});

describe('fought', () => {
  it('a middling stand-in beats the first of them mostly, and the last hardly ever; and they end every sort of way', () => {
    forgetFights();
    const all = CARD.map((_, foe) => SEEDS.map((s) => bout(foe, false, 0.5, s)));
    const won = all.map(wins);
    expect(won[0], won.join(' ')).toBeGreaterThan(0.7);
    expect((won[1] + won[2]) / 2, won.join(' ')).toBeGreaterThan((won[3] + won[4]) / 2 + 0.2);
    expect(won[4], won.join(' ')).toBeLessThan(0.35);
    const flat = all.flat();
    const hows = new Set(flat.map((f) => f.how));
    for (const h of ['ko', 'tko', 'cards'] as const) expect(hows.has(h), [...hows].join()).toBe(true);
    // (and it takes some doing to have you on bad legs: it was 0.83 times a minute of fighting, and inside ten seconds of some of them)
    const rocked = (flat.reduce((n, f) => n + f.rocked, 0) * 60) / flat.reduce((n, f) => n + f.secs, 0);
    expect(rocked, `rocked ${rocked.toFixed(2)} times a minute`).toBeLessThan(ROCKED);
    const rounds = flat.reduce((n, f) => n + f.rounds, 0) / flat.length;
    expect(rounds).toBeGreaterThan(1.6);
    expect(rounds).toBeLessThan(3.4);
    // and you can tell which of them it was by what they threw
    const share = (foe: number, ids: (id: string) => boolean) => {
      const t = all[foe].map((f) => f.thrown).reduce((n, w) => n + Object.entries(w).reduce((m, [id, k]) => m + (ids(id) ? k : 0), 0), 0);
      return t / all[foe].reduce((n, f) => n + Object.values(f.thrown).reduce((a, b) => a + b, 0), 0);
    };
    const kick = (id: string) => STRIKES[id as StrikeId].limb === 'leg';
    const hook = (id: string) => /Hook|Upper|overhand/.test(id);
    expect(share(2, kick)).toBeGreaterThan(share(1, kick) * 3);
    expect(share(1, hook)).toBeGreaterThan(share(2, hook) * 2);
  }, 60000);

  it('on hard, a good one struggles, but not for nothing', () => {
    const plain = CARD.map((_, foe) => wins(SEEDS.slice(0, 8).map((s) => bout(foe, false, 0.75, s))));
    const hard = CARD.map((_, foe) => wins(SEEDS.slice(0, 8).map((s) => bout(foe, true, 0.75, s))));
    const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / a.length;
    expect(mean(hard), `${plain.join(' ')} | ${hard.join(' ')}`).toBeLessThan(mean(plain) - 0.2);
    // (somebody really good still wins some)
    const best = CARD.map((_, foe) => wins(SEEDS.slice(0, 8).map((s) => bout(foe, true, 1, s))));
    expect(mean(best), best.join(' ')).toBeGreaterThan(0.15);
    expect(mean(best), best.join(' ')).toBeLessThan(0.85);
  }, 60000);

  it('nobody does anything about what they have not had time to see', () => {
    // somebody who always does something, and gets it right: how soon after it's begun?
    seedRandom(9);
    autopilot(null);
    startFight(0, false);
    const [you, foe] = fight.fighters;
    const mind = { ...onHard(CARD[4]).mind, sees: 0, guards: 1, reads: 1, slick: 0, busy: 0 };
    let soonest = Infinity;
    for (let turn = 0; turn < 40; turn++) {
      const b = new Brain(CARD[4].body, mind, CARD[4].habits);
      Object.assign(foe, { x: 1.2, z: 0, act: 'guard', t: 0 });
      Object.assign(you, { x: 0, z: 0, act: 'guard', strike: null });
      const out = nothing();
      for (let i = 0; i < 90; i++) {
        // (whatever they'd have up on the off chance, put down again)
        Object.assign(b as unknown as { shell: object; lookIn: number }, { shell: { till: 0, low: false }, lookIn: 9 });
        if (i === 60) Object.assign(you, { act: 'strike', strike: { id: 'rearHeadKick', n: turn + 1, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
        if (you.strike) you.strike.t += 1 / 120;
        b.think(1 / 120, foe, you, { counter: 0, free: true }, out);
        if (i < 60) expect(out.block && out.low === false && you.strike).toBeFalsy();
        else if (out.block) {
          soonest = Math.min(soonest, (i - 60) / 120);
          break;
        }
      }
    }
    expect(soonest).toBeGreaterThanOrEqual(QUICKEST - 0.01);
    expect(soonest).toBeLessThan(0.4);
  });
});

describe('somebody who has never been in there', () => {
  const N = 10;
  const wins = (foe: number, kind: Kind, hard = false) => Array.from({ length: N }, (_, i) => played(foe, kind, i + 1, hard)).reduce((a, b) => a + b, 0) / N;
  it('only mashing the keys, they have a good chance with the first of them; learning, with most of them; and there is always further to go', () => {
    const learner = CARD.map((_, foe) => wins(foe, 'learner'));
    const masher = [wins(0, 'masher'), wins(4, 'masher')];
    const say = `learner ${learner.join(' ')}, masher ${masher.join(' ')}`;
    expect(masher[0], say).toBeGreaterThanOrEqual(0.5);
    expect(learner[0], say).toBeGreaterThanOrEqual(0.6);
    expect((learner[0] + learner[1] + learner[2]) / 3, say).toBeGreaterThanOrEqual(0.55);
    // (and nobody's given the belt)
    expect(masher[1], say).toBeLessThanOrEqual(0.35);
    expect((learner[3] + learner[4]) / 2, say).toBeLessThanOrEqual(0.75);
  }, 60000);
  it('and on hard, nobody is let off anything', () => {
    expect(wins(1, 'masher', true)).toBeLessThanOrEqual(0.2);
  }, 30000);
});
