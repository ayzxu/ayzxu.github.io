/* Moore's War, played by machines: that a game ends, that doing nothing loses, that the other machine's own way of
   playing beats it when it's short-changed (easy) and that one cheap thing over and over doesn't. */

import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { ERAS, type Diff } from '../data';
import { OVERHEAT, TICK, newGame, policyFor, step, think, type Game, type Policy } from '../sim';

type Played = { winner: number | null; t: number; eras: [number, number]; made: [number, number] };

function play(diff: Diff, seed: number, you: Policy | null, limit = 1500): Played {
  const g: Game = newGame(diff, seed);
  const them = policyFor(diff);
  while (g.winner === null && g.t < limit) {
    if (you) think(g, 0, you);
    think(g, 1, them);
    step(g, TICK);
    g.happened.length = 0;
    for (const u of g.units) if (!Number.isFinite(u.x) || !Number.isFinite(u.hp)) throw new Error('not a number');
  }
  return { winner: g.winner, t: g.t, eras: [g.teams[0].era, g.teams[1].era], made: [g.teams[0].made, g.teams[1].made] };
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const KEEN: Policy = { think: 0.4, lag: 0 };

describe("Moore's War", () => {
  it('is what the data says', () => {
    for (const [i, era] of ERAS.entries()) {
      expect(era.units.map((u) => u.kind)).toEqual(['light', 'ranged', 'heavy']);
      if (i) expect(era.units[0].cost).toBeGreaterThan(ERAS[i - 1].units[0].cost);
    }
  });

  it('plays the same game twice from the same seed', () => {
    expect(play('normal', 11, KEEN)).toEqual(play('normal', 11, KEEN));
  });

  it('is lost by doing nothing', () => {
    for (const diff of ['easy', 'normal', 'hard'] as Diff[]) {
      const p = play(diff, 3, null);
      expect(p.winner, diff).toBe(1);
      expect(p.t, diff).toBeLessThan(600);
    }
  });

  it('ends, and is there to be won', () => {
    const lines: string[] = [];
    const wins: Record<string, number> = {};
    const stuck: string[] = [];
    for (const diff of ['easy', 'normal', 'hard'] as Diff[]) {
      wins[diff] = 0;
      for (const seed of SEEDS) {
        const p = play(diff, seed, KEEN);
        lines.push(`${diff} ${seed}: ${p.winner} in ${p.t.toFixed(0)}s eras ${p.eras} made ${p.made}`);
        if (p.winner === null) stuck.push(`${diff} ${seed}`);
        if (p.winner === 0) wins[diff]++;
      }
    }
    for (const only of [0, 1, 2]) {
      let n = 0;
      for (const seed of SEEDS) {
        const p = play('normal', seed, { think: 0.3, lag: 0, only });
        lines.push(`only ${only} ${seed}: ${p.winner} in ${p.t.toFixed(0)}s eras ${p.eras} made ${p.made}`);
        if (p.winner === 0) n++;
      }
      wins[`only${only}`] = n;
    }
    const sum = (k: string) => {
      const ls = lines.filter((l) => l.startsWith(k));
      const ts = ls.map((l) => Number(/in (\d+)s/.exec(l)![1]));
      return `${k}: wins ${wins[k.replace(' ', '')]}/${ls.length}, mean ${(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(0)}s, overheated ${ts.filter((t) => t > OVERHEAT).length}`;
    };
    if (process.env.MOORE_OUT) writeFileSync(process.env.MOORE_OUT, lines.join('\n') + '\n' + ['easy', 'normal', 'hard', 'only 0', 'only 1', 'only 2'].map(sum).join('\n'));
    expect(stuck).toEqual([]);
    // (easy is easy, hard is hard, and no one thing made over and over is the way to win)
    expect(wins.easy).toBeGreaterThanOrEqual(10);
    expect(wins.normal).toBeGreaterThanOrEqual(7);
    expect(wins.hard).toBeGreaterThanOrEqual(3);
    expect(wins.hard).toBeLessThanOrEqual(9);
    for (const only of [0, 1, 2]) expect(wins[`only${only}`], `only ${only}`).toBeLessThanOrEqual(9);
  });
});
