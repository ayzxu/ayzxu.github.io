/* Inside the campus's Canvas: while the quality is the one suggested for
   this machine and not one that's been picked, watches how the frames come.
   If the campus runs slowly for long enough, the quality comes down a step
   and the suggestion with it (suggest.ts), for this visit and the next. */
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Boot } from './boot';
import { forQuality, getCampusGraphics, setCampusGraphics } from './graphics';
import { SLOW_FPS, lower, slowWatch } from './suggest';

export default function QualityWatch({ boot }: { boot: Boot }) {
  const slow = useMemo(() => slowWatch(), []);
  useFrame((_, delta) => {
    const g = getCampusGraphics();
    // (a cap on the frames that's below what counts as slow would look like slowness)
    if (!g.qualityAuto || boot.get().stage !== 'ready' || document.hidden || (g.fpsCap > 0 && g.fpsCap <= SLOW_FPS)) return;
    if (!slow(delta)) return;
    const next = lower(g.quality);
    if (next) setCampusGraphics({ ...forQuality(next, g), qualityCap: next });
  });
  return null;
}
