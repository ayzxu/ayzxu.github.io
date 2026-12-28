/* Inside the campus's Canvas: while the quality is the one suggested for
   this machine and not one that's been picked, watches how the frames come.
   If the campus runs slowly for long enough, the next quality down is tried.
   If the frames come faster for it, it stays, and the suggestion comes down
   with it for later visits; if they don't (a screen or a battery setting is
   holding them, not the graphics), it goes back up and is left alone
   (suggest.ts). */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Boot } from './boot';
import { forQuality, getCampusGraphics, setCampusGraphics, type Quality } from './graphics';
import { drawnAt } from './keepUp';
import { SLOW_FPS, lower, stepWatch } from './suggest';

export default function QualityWatch({ boot, behind = false }: { boot: Boot; behind?: boolean }) {
  const watch = useMemo(() => stepWatch(), []);
  /** the quality it came down from, while the lower one's on trial */
  const from = useRef<Quality | null>(null);
  useFrame((_, delta) => {
    const g = getCampusGraphics();
    // (another window's in front of it, and it's being held back on purpose)
    if (behind) return;
    // (a cap on the frames that's below what counts as slow would look like slowness)
    if (!g.qualityAuto || boot.get().stage !== 'ready' || document.hidden || (g.fpsCap > 0 && g.fpsCap <= SLOW_FPS)) return;
    // (while there's more to be had by drawing it smaller, that's what's tried first: keepUp.ts)
    if (g.adaptive && !drawnAt.spent) return;
    const step = watch(delta);
    if (step === 'down') {
      const next = lower(g.quality);
      if (!next) return;
      from.current = g.quality;
      setCampusGraphics(forQuality(next, g));
    } else if (step === 'keep') {
      if (from.current) setCampusGraphics({ qualityCap: g.quality });
      from.current = null;
    } else if (step === 'back') {
      if (from.current) setCampusGraphics(forQuality(from.current, g));
      from.current = null;
    }
  });
  return null;
}
