/* useSectionScroll — scrolls a window's body to one of its sections, marked
   with `data-section`. Done by offset rather than scrollIntoView, which would
   also scroll every clipped layer above the window, the screen included. */

import { useEffect, useRef } from 'react';

/** The section to scroll to; a new nonce scrolls again */
export type SectionTarget = { section?: string; nonce: number } | null | undefined;

/** Put the returned ref on the first element in the window's body. */
export function useSectionScroll(target: SectionTarget) {
  const firstRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = firstRef.current;
    if (!target?.section || !first) return;
    const body = first.closest('.window-body');
    const el = body?.querySelector<HTMLElement>(`[data-section="${target.section}"]`);
    if (body && el) body.scrollTop = el.offsetTop - first.offsetTop;
  }, [target]);
  return firstRef;
}
