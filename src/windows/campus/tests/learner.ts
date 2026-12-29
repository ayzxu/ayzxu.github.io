/* Somebody at the keys (octagonGame.ts): not the autopilot, who's better than anybody is their first night. One of them only mashes, walking
   forward. The other's learning: waits a bit between, backs off when there's no wind left, and has their hands up some of the time. */

import { endFight, startFight, stepFight } from '../octagonGame';
import { fight, hands } from '../octagonState';
import type { Button } from '../octagonMoves';
import { seedRandom } from './seeded';

const ALL: Button[] = ['leftHand', 'rightHand', 'leftLeg', 'rightLeg'];
export type Kind = 'masher' | 'learner';

/** One fight, right through: 1 won, 0 lost, a half for a draw */
export function played(foe: number, kind: Kind, seed: number, hard = false): number {
  seedRandom(seed * 991 + foe * 17);
  startFight(foe, hard);
  const learning = kind === 'learner';
  let [next, block, until] = [0, 0, 0];
  let held: Button | null = null;
  for (let n = 0; fight.phase !== 'result' && n < 60 * 700; n++) {
    const t = n / 60;
    if (fight.phase === 'replay') fight.replay.done = true;
    const [you, they] = fight.fighters;
    if (fight.phase !== 'fight') {
      hands.skip = true;
      if (fight.phase === 'count' && n % 8 === 0) hands.presses.push({ button: ALL[n % 4], tech: false, low: false });
    } else {
      const far = Math.hypot(you.x - they.x, you.z - they.z);
      const tired = learning && you.wind < 30;
      hands.right = tired ? -1 : far > 1.15 ? 1 : 0;
      if (t > next && !tired && t > block) {
        const button = ALL[(Math.random() < 0.72 ? 0 : 2) + (Math.random() < 0.5 ? 0 : 1)];
        hands.tech = Math.random() < 0.22;
        hands.low = Math.random() < 0.15;
        if (far < 1.7) hands.presses.push({ button, tech: hands.tech, low: hands.low });
        next = t + (learning ? 0.28 + Math.random() * 0.5 : 0.16 + Math.random() * 0.16);
        if (Math.random() < 0.12) [held, until] = [button, t + 0.3];
        if (Math.random() < (learning ? 0.28 : 0.1)) block = t + 0.5;
      }
      hands.block = t < block;
      if (learning && they.strike && they.strike.t > 0.2 && Math.random() < 0.02) hands.slip = true;
      for (const b of ALL) hands.held[b] = b === held && t < until;
    }
    stepFight(1 / 60);
  }
  const won = fight.winner === 0 ? 1 : fight.winner === null ? 0.5 : 0;
  endFight();
  return won;
}
