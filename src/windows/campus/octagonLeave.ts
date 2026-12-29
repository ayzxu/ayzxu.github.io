/* octagonLeave — into a fight, and out of one, with everything put back as it was. */

import { leaveArena } from './arena';
import { claimArea, releaseArea } from './keepOff';
import { CAGE } from './octagon';
import { endFight, startFight } from './octagonGame';
import { endShow } from './octagonShow';
import { endFightSound } from './octagonSound';
import { fight } from './octagonState';
import { sim } from './sim';
import { clearStands } from './stands';

/** How far out the stands come: nobody's walking about in there while there's a fight on (m) */
export const CLEAR = 24;

export function enterFight(foe: number, hard: boolean) {
  claimArea('fight', { x: CAGE.x, z: CAGE.z, ux: Math.cos(CAGE.yaw), uz: -Math.sin(CAGE.yaw), hu: CLEAR, hv: CLEAR, round: true }, () => [], true);
  startFight(foe, hard);
}

export function leaveFight() {
  if (!fight.on) return;
  endFight();
  endShow();
  endFightSound();
  releaseArea('fight');
  clearStands(false);
  leaveArena();
  sim.rate = 1;
}
