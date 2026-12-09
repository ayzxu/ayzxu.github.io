import { describe, expect, it } from 'vitest';
import '../venues';
import { initialPlayer } from '../runner';
import { people, stepCrowd } from '../crowdSim';
import { joinGames, stepGames } from '../fieldPlay';
import { balls, stepBalls } from '../ballPhysics';
import { courtNear, endMatch, inBounds, match, startMatch, stepMatch, TARGET, type YouInput } from '../hoopsGame';
import { HOOPS } from '../venues';
import { floorAt } from '../world';

const DT = 1 / 60;

/** play a game with you stood at the top of the key, passing it straight on
    and never shooting: the four of them have to finish it */
function play(seconds: number) {
  const h = HOOPS.find((o) => o.side === 1)!;
  const s = initialPlayer();
  const x = h.x + h.nx * 7.5;
  const z = h.z + h.nz * 7.5;
  Object.assign(s, { x, z, y: floorAt(x, z).y });
  people.length = 0;
  joinGames();
  startMatch(h);
  const log: string[] = [];
  let last = '';
  let passes = 0;
  for (let t = 0; t < seconds && match.on && match.phase !== 'over'; t += DT) {
    const mine = match.holder === 'you';
    const you: YouInput = { x: s.x, y: s.y, z: s.z, vx: 0, vz: 0, facing: 0, up: 0, shoot: false, pass: mine, steal: false };
    if (mine) passes++;
    stepGames(DT, { x: s.x, z: s.z, holding: null });
    stepMatch(DT, you);
    stepBalls(DT, s.x, s.z);
    stepCrowd(DT, s, () => true);
    for (const v of [match.ball!.x, match.ball!.y, match.ball!.z]) expect(Number.isFinite(v)).toBe(true);
    const b = match.banner?.text ?? '';
    if (b !== last) log.push(`${t.toFixed(1)} ${b} ${match.score.us}-${match.score.them}`);
    last = b;
  }
  return { log, passes, h };
}

describe('2-on-2', () => {
  it('finds the court you are by', () => {
    const h = HOOPS.find((o) => o.side === 1)!;
    expect(courtNear(h.x + h.nx * 4, h.z + h.nz * 4)?.court).toBe(h.court);
    expect(courtNear(h.x + 500, h.z + 500)).toBeNull();
  });

  it('plays a game through to the end', () => {
    const { log, passes, h } = play(900);
    expect(log.length).toBeGreaterThan(4);
    expect(match.phase).toBe('over');
    expect(Math.max(match.score.us, match.score.them)).toBeGreaterThanOrEqual(TARGET);
    expect(passes).toBeGreaterThan(0);
    expect(inBounds(h.x + h.nx * 3, h.z + h.nz * 3)).toBe(true);
    const n = people.length;
    const ballsBefore = balls.length;
    endMatch();
    expect(people.length).toBe(n - 3);
    expect(balls.length).toBe(ballsBefore - 1);
  });
});
