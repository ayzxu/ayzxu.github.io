/* DustFx — somebody going to dust (health.ts), seen: the flakes that come off
   them, from wherever on them it's got to (dust.ts), and what the wind does with them. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { palette, people } from './crowdSim';
import { ASH, flakeOff } from './dust';
import { Flakes, litBy } from './flakes';
import type { Lighting } from './graphics';
import { DUSTING } from './health';
import { sim } from './sim';

/** How many flakes there are to somebody, up close; and no nearer to nothing than this from further off (m) */
const EACH = 1100;
const FAR = 90;

export function DustFx({ light }: { light: React.RefObject<Lighting> }) {
  const ash = useMemo(() => new Flakes({ most: 5200, falls: 0.12, drag: 1.5, wind: [1.35, 0.5, 0.75], flutter: 0.17 }, ASH), []);
  useEffect(() => () => ash.dispose(), [ash]);
  const at = useMemo(() => ({ x: 0, y: 0, z: 0, up: 0 }), []);

  useFrame(({ camera }, delta) => {
    const now = sim.time;
    const dt = sim.paused ? 0 : Math.min(delta, 0.05) * sim.rate;
    if (dt > 0)
      for (const w of people) {
        if (w.dust === undefined) continue;
        const far = Math.hypot(w.x - camera.position.x, w.z - camera.position.z);
        if (far > FAR) continue;
        const L = w.look;
        const [top, legs, skin] = [palette.shirts[L.shirt], palette.pants[L.pants], palette.skins[L.skin]];
        // (more goes at the dice than comes of it: they only come off where it's got to)
        const goes = (EACH / DUSTING) * dt * 3.4 * Math.min(1, 14 / Math.max(8, far));
        for (let n = goes + Math.random(); n >= 1; n--) {
          if (!flakeOff(w, [Math.random(), Math.random(), Math.random()], at)) continue;
          const c: THREE.Color = at.up > 1.5 ? skin : at.up > 0.92 ? top : legs;
          const [a, b, d] = [Math.random() - 0.5, Math.random(), Math.random() - 0.5];
          ash.emit(now, at.x, at.y, at.z, a * 0.7, b * 0.75, d * 0.7, 0.016 + 0.05 * Math.random() ** 2, c.r, c.g, c.b, 0.9 + 1.9 * Math.random());
        }
      }
    ash.frame(now, litBy(light.current));
  });
  return <primitive object={ash.points} />;
}
