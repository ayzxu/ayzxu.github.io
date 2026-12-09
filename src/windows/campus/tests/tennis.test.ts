import { describe, expect, it } from 'vitest';
import '../venues';
import { initialPlayer } from '../runner';
import { people, stepCrowd } from '../crowdSim';
import { joinGames, stepGames } from '../fieldPlay';
import { PITCHES } from '../world';
import { pitchLocal, pitchWorld } from '../pitches';
import { endTennis, GAMES, pointsText, startTennis, stepTennis, tennis, tennisCourtNear, type TennisYou } from '../tennisGame';
import { arena } from '../arena';

const DT = 1 / 60;

describe('tennis', () => {
  it('finds the court you are by', () => {
    const c = PITCHES.find((p) => p.kind === 'tennis')!;
    expect(tennisCourtNear(c.x, c.z)).toBe(c);
  });

  it('plays a match through, with you chasing the ball and swinging', () => {
    const c = PITCHES.find((p) => p.kind === 'tennis')!;
    const s = initialPlayer();
    const [x0, z0] = pitchWorld(c, -c.len / 2 - 1, 0);
    Object.assign(s, { x: x0, z: z0, y: 45.55 });
    people.length = 0;
    joinGames();
    startTennis(c, x0, z0);
    expect(arena.on).toBe(true);
    const log: string[] = [];
    let last = '';
    let pressed = 0;
    let you = { x: x0, z: z0 };
    for (let t = 0; t < 1500 && tennis.on && tennis.phase !== 'over'; t += DT) {
      if (tennis.placeYou) {
        you = { ...tennis.placeYou };
        tennis.placeYou = null;
      }
      const b = tennis.ball!;
      // the bot: along the baseline under the ball, and swing as it comes
      const [yu, yv] = pitchLocal(c, you.x, you.z);
      const [bu, bv] = pitchLocal(c, b.x, b.z);
      const f = tennis.flight;
      let vx = 0;
      let vz = 0;
      let press = false;
      if (tennis.phase === 'rally' && f && f.by === 'them') {
        const want = Math.max(-4.5, Math.min(4.5, bv - 0.5)) - yv;
        const step = Math.max(-7 * DT, Math.min(7 * DT, want));
        const [nx, nz] = pitchWorld(c, yu, yv + step);
        vx = (nx - you.x) / DT;
        vz = (nz - you.z) / DT;
        you = { x: nx, z: nz };
        if (Math.abs(bu - yu) < 6 && !tennis.pending && Math.random() < 0.2) press = true;
      }
      if (tennis.phase === 'serve' && tennis.server === 'you' && Math.random() < 0.05) press = true;
      if (press) pressed++;
      const me: TennisYou = { x: you.x, y: 45.55, z: you.z, vx, vz, f: press, q: false, aimX: Math.random() * 2 - 1, aimY: 0 };
      Object.assign(s, { x: you.x, z: you.z });
      stepGames(DT, { x: you.x, z: you.z, holding: null });
      stepTennis(DT, me);
      stepCrowd(DT, s, () => true);
      expect(Number.isFinite(b.x + b.y + b.z)).toBe(true);
      const text = tennis.banner?.text ?? '';
      if (text !== last) log.push(`${t.toFixed(1)} ${text}`);
      last = text;
    }
    expect(pressed).toBeGreaterThan(0);
    expect(tennis.phase).toBe('over');
    expect(Math.max(tennis.games.you, tennis.games.them)).toBe(GAMES);
    expect(log.some((l) => /15|30|40|Deuce|Advantage/.test(l))).toBe(true);
    expect(typeof pointsText()).toBe('string');
    const n = people.length;
    endTennis();
    expect(people.length).toBe(n - 1);
    expect(arena.on).toBe(false);
  });
});
