/* glassLight — the light on Liquid Glass follows the pointer. While the
   pointer is over a piece of glass you can press or that holds controls,
   its specular highlight (the --lg-shine gradient in modern-tokens.css)
   slides to sit under the pointer, the way the real material catches
   light. Modern theme only; under reduced motion the light stays put. One
   passive listener for the whole page, at most one update per frame. */

import { getSettings } from './settings';

/* The glass whose light moves (modern-glass.css draws --lg-shine on these) */
const GLASS =
  '.m-dock-shelf, .menu-dropdown, .mac-button, .write-group, .music-transport, .paint-tools, .paint-bar, .asteroids-footer, .settings-segmented';

let installed = false;
let frame = 0;
let pending: PointerEvent | null = null;
let lit: HTMLElement | null = null;

function clear() {
  if (!lit) return;
  lit.style.removeProperty('--lg-x');
  lit.style.removeProperty('--lg-y');
  lit = null;
}

function update() {
  frame = 0;
  const e = pending;
  pending = null;
  if (!e) return;
  const target = e.target instanceof Element ? e.target : null;
  const glass = target?.closest<HTMLElement>(GLASS) ?? null;
  if (glass !== lit) clear();
  if (!glass) return;
  lit = glass;
  const r = glass.getBoundingClientRect();
  glass.style.setProperty('--lg-x', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
  glass.style.setProperty('--lg-y', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
}

export function installGlassLight(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  window.addEventListener(
    'pointermove',
    (e) => {
      if (getSettings().theme !== 'modern' || still.matches) {
        clear();
        return;
      }
      pending = e;
      if (!frame) frame = requestAnimationFrame(update);
    },
    { passive: true },
  );
}
