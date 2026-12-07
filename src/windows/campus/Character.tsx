/* Character — puts the runner (runner.ts) where the player is and poses
   them each frame. Hidden in the first-person view, where you are them. */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { animateRunner, buildRunner, type RunnerAnim } from './runner';
import type { View } from './graphics';
import type { PlayerState } from './player';

type Props = { player: React.RefObject<PlayerState>; view: View };

export default function Character({ player, view }: Props) {
  const rig = useMemo(() => buildRunner(), []);
  useEffect(() => () => rig.dispose(), [rig]);
  const anim = useRef<RunnerAnim>({ phase: 0, time: 0, air: 0, bank: 0 });

  useFrame((_, delta) => {
    const s = player.current;
    if (!s) return;
    rig.root.visible = view === 'behind' || s.mode === 'fly';
    rig.root.position.set(s.x, s.y, s.z);
    rig.root.rotation.y = s.facing + Math.PI;
    animateRunner(rig, anim.current, s.mode === 'walk' ? s.speed : 0, s.airborne, s.turnRate, Math.min(delta, 0.05));
  });

  return <primitive object={rig.root} />;
}
