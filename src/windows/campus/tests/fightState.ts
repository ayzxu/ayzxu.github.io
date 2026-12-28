/* A fight set up by hand, for the tests of what goes round it (the cameras, the sound): nobody's moving it on but the test. */
import { fight, letGo, tally, type Fighter, type Who } from '../octagonState';

export function someone(who: Who, x: number, z = 0): Fighter {
  const all = () => ({ head: 100, body: 100, left: 100, right: 100 });
  return { who, name: who ? 'Them' : 'You', nick: '', x, z, yaw: who ? -Math.PI / 2 : Math.PI / 2, vx: 0, vz: 0, lead: 1, swapped: 9, act: 'guard', t: 0, strike: null, slipTo: 1, block: 0, low: false, guard: 100, health: all(), most: all(), wind: 100, gas: 100, stun: 0, chin: 1, rocked: 0, bodied: 0, buckled: 0, lame: 1, downs: 0, downsAll: 0, rising: 0, lay: null };
}

export function setUp(phase: typeof fight.phase = 'fight', apart = 1.8) {
  letGo();
  Object.assign(fight, { on: true, version: 0, phase, t: 0, clock: 0, foe: 0, hard: false, round: 1, rounds: 3, left: 180, fighters: [someone(0, -apart / 2), someone(1, apart / 2)], tallies: [tally(), tally()], cards: [[], [], []], count: 0, winner: null, how: null, last: null, belt: false, events: [], said: 0, held: false });
  Object.assign(fight.ref, { x: 0, z: -2, yaw: 0, pose: 'watch', t: 0 });
  Object.assign(fight.replay, { on: false, at: 0, of: 0, done: false });
}
