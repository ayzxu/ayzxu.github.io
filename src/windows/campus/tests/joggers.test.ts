/* The joggers on Gesling's track go round whoever's in their lane: you, stood there or in the middle of the topple race
   (it's run in one of their lanes), and each other. */
import { beforeEach, expect, it } from 'vitest';
import { people, populate } from '../crowdSim';
import { games, joinGames, stepGames } from '../fieldPlay';
import { LANE_PATH, laneAt } from '../toppleGame';
import { TRACK } from '../world';

const DT = 1 / 30;
const joggers = () => games.find((g) => g.kind === 'jog')! as Extract<(typeof games)[number], { kind: 'jog' }>;
/** Their legs, doing as they're told: straight to where the game has them */
const legs = () => joggers().runners.forEach(({ w }) => Object.assign(w, { x: w.home[0], z: w.home[1] }));

beforeEach(() => {
  people.length = 0;
  populate(0, 0, 0);
  joinGames();
});

it('stood in a lane, nobody runs through you, and they are back in it when they have passed', () => {
  const at = laneAt(LANE_PATH!, 40);
  let [near, through] = [Infinity, 0];
  for (let t = 0; t < 240; t += DT) {
    stepGames(DT, { x: at.x, z: at.z, holding: null });
    legs();
    for (const { w } of joggers().runners) {
      const d = Math.hypot(w.x - at.x, w.z - at.z);
      near = Math.min(near, d);
      if (d < 0.8) through++;
    }
  }
  expect(through).toBe(0);
  // (and they did come by)
  expect(near).toBeLessThan(TRACK!.lane * 1.6);
});

it('nor through one another, however fast they are', () => {
  const g = joggers();
  g.runners.forEach((r, i) => Object.assign(r, { lane: 1, s: i * 14, speed: 2.7 + (i % 3) * 0.6 }));
  let near = Infinity;
  const was = g.runners.map((r) => r.out);
  let jump = 0;
  for (let t = 0; t < 240; t += DT) {
    stepGames(DT, { x: 0, z: 0, holding: null });
    legs();
    g.runners.forEach((a, i) => {
      jump = Math.max(jump, Math.abs(a.out - was[i]) / DT);
      was[i] = a.out;
      g.runners.slice(i + 1).forEach((b) => (near = Math.min(near, Math.hypot(a.w.x - b.w.x, a.w.z - b.w.z))));
    });
  }
  expect(near).toBeGreaterThan(0.6);
  // (they drift across, they don't hop)
  expect(jump).toBeLessThan(1);
});
