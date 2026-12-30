/* OctagonStep — a fight, a frame at a time: what you're pressing, the fight, the cameras and the noise, in that order, before
   anybody's moved or drawn. */

import { useFrame } from '@react-three/fiber';
import { arena } from './arena';
import { CAGE, toWorld, yawOut } from './octagon';
import { PACE, stepFight } from './octagonGame';
import { leaveFight } from './octagonLeave';
import { stepShow } from './octagonShow';
import { stepFightSound } from './octagonSound';
import { fight, hands } from './octagonState';
import type { PlayerState } from './runner';
import { sim, stepOf } from './sim';

export function OctagonStep({ player }: { player: React.RefObject<PlayerState> }) {
  useFrame((_, delta) => {
    const s = player.current;
    if (!s || !fight.on) return;
    if (s.mode !== 'walk') {
      leaveFight();
      return;
    }
    const k = (...codes: string[]) => codes.some((c) => s.keys.has(c));
    hands.right = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    hands.up = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    hands.held.leftHand = k('KeyH');
    hands.held.rightHand = k('KeyU');
    hands.held.leftLeg = k('KeyJ');
    hands.held.rightLeg = k('KeyI');
    hands.block = k('Space');
    hands.tech = k('ShiftLeft', 'ShiftRight');
    hands.low = k('KeyE');
    s.throwAsk = s.jump = false;
    stepFight(stepOf(delta) * PACE);
    stepShow(sim.paused ? 0 : Math.min(delta, 0.05));
    stepFightSound(stepOf(delta) * PACE);
    // (you're wherever your fighter is, for the camera, the map and everybody else on campus)
    const you = fight.fighters[0];
    const [x, z] = toWorld(you.x, you.z);
    arena.on = true;
    arena.puppet = { x, y: CAGE.y, z, facing: yawOut(you.yaw) + Math.PI, speed: 0, airborne: false, done: false };
  }, -3);
  return null;
}
