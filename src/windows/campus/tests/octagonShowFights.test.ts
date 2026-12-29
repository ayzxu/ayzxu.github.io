/* Whole fights, with the cameras and the noise going along with them as they do on the page: the both of them always in the
   picture while they're at it, no cuts in a round, the end shown again every time there's been one, and everything put back. */
import { afterEach, expect, it } from 'vitest';
import { arena, leaveArena } from '../arena';
import { CAGE, toCage, unseen } from '../octagon';
import { autopilot, endFight, startFight, stepFight } from '../octagonGame';
import { endShow, show, stepShow } from '../octagonShow';
import { endFightSound, stepFightSound } from '../octagonSound';
import { facingCam, fight } from '../octagonState';
import { sfxQueue } from '../sfx';
import { sim } from '../sim';
import { clearStands } from '../stands';

const DT = 1 / 60;
afterEach(() => {
  autopilot(null);
  endFight();
  endShow();
  endFightSound();
  clearStands(false);
  leaveArena();
});

/** How far across the picture somebody stood at (x, z) is: −1 … 1 */
function across(x: number, z: number) {
  const c = arena.cam;
  const [ex, ez] = toCage(c.x, c.z);
  const [tx, tz] = toCage(c.lx, c.lz);
  const l = Math.hypot(tx - ex, tz - ez);
  const [fx, fz] = [(tx - ex) / l, (tz - ez) / l];
  const [dx, dz] = [x - ex, z - ez];
  return (-dx * fz + dz * fx) / ((dx * fx + dz * fz) * Math.tan((c.fov * Math.PI) / 360) * arena.aspect);
}

it('films every sort of fight, from the way in to whose it is', () => {
  arena.aspect = 1.6;
  const ends = new Set<string>();
  const gaps: number[] = [];
  for (let n = 0; n < 8; n++) {
    autopilot([0.9, 0.05][n % 2]);
    startFight(n % 5, n > 5);
    let was: [number, number] | null = null;
    let turned = 0;
    let out = 0;
    let secs = 0;
    let inRound = 0;
    let replay = 0;
    let kind = 0;
    let after = 0;
    while (secs < 900 && after < 5) {
      sfxQueue.length = 0;
      stepFight(DT * sim.rate);
      stepShow(DT);
      stepFightSound(DT * sim.rate);
      kind = Math.max(kind, sfxQueue.length);
      secs += DT;
      const c = arena.cam;
      if (![c.x, c.y, c.z, c.lx, c.ly, c.lz, c.fov, facingCam.rx, facingCam.uz].every(Number.isFinite)) throw new Error('not a number');
      expect(c.y).toBeGreaterThan(CAGE.y + 0.25);
      if (show.view === 'round' && show.t > 1.2) {
        inRound += DT;
        expect(arena.cut).toBe(false);
        for (const f of fight.fighters) out = Math.max(out, Math.abs(across(f.x, f.z)));
        if (was) turned = Math.max(turned, Math.acos(Math.min(1, was[0] * facingCam.rx + was[1] * facingCam.rz)) / DT);
        was = [facingCam.rx, facingCam.rz];
      } else was = null;
      arena.cut = false;
      if (fight.phase === 'replay') replay += DT;
      if (fight.phase === 'result') after += DT;
    }
    ends.add(fight.how!);
    expect(fight.phase).toBe('result');
    expect(inRound).toBeGreaterThan(1);
    expect(out, `fight ${n}`).toBeLessThan(0.97);
    expect(turned).toBeLessThan(1.45);
    if (fight.how === 'cards' || fight.how === 'draw') expect(replay).toBe(0);
    else gaps.push(replay);
    // (never so many noises in a frame that there's no room for any more)
    expect(kind).toBeLessThan(14);
    expect(sim.rate).toBe(1);
  }
  for (const g of gaps) {
    expect(g).toBeGreaterThan(3.5);
    expect(g).toBeLessThan(8);
  }
  expect(gaps.length).toBeGreaterThan(0);
  endShow();
  expect([...unseen].some((v) => v)).toBe(false);
  console.log([...ends].join(' '), gaps.map((g) => g.toFixed(1)).join(' '));
}, 60000);
