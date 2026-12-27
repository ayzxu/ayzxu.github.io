/* renderScale — the pixel ratio a 3D view's canvas is drawn at, for the size
   it is on the page just now (graphics.ts's `renderDpr`): the campus's, and
   the derby's. */

import { useEffect, useState, type RefObject } from 'react';
import { renderDpr, type QualitySpec } from './graphics';

/** The ratio for the canvas that fills `el`, kept up as it's resized or
    moved to another screen. The one-bit look is always drawn at 1. */
export function useRenderDpr(el: RefObject<HTMLElement | null>, q: QualitySpec, modern: boolean): number {
  const [at, setAt] = useState<[number, number, number]>([0, 0, 1]);
  useEffect(() => {
    const box = el.current;
    if (!box) return;
    const measure = () => {
      const next: [number, number, number] = [box.clientWidth, box.clientHeight, window.devicePixelRatio || 1];
      setAt((was) => (was[0] === next[0] && was[1] === next[1] && was[2] === next[2] ? was : next));
    };
    measure();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(box);
    // (dragged to a screen with another pixel ratio, the window's told it's been resized)
    window.addEventListener('resize', measure);
    return () => {
      watch?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [el]);
  return modern ? renderDpr(q, at[0], at[1], at[2]) : 1;
}
