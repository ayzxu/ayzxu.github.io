/* scrapList — who's got anything of a fight about them (scrap.ts). On its own,
   with nothing it needs, so that the crowd can ask without the whole of a
   fight being there before the crowd is. */

import type { Person } from './crowdSim';

/** Everyone who's been hit, till they're over it */
export const scraps: Person[] = [];
/** How many of them have their hands up */
export const fighting = () => scraps.reduce((n, w) => n + (w.scrap?.angry ? 1 : 0), 0);

/** Nothing more to do with it, as far as they're concerned */
export function outOfIt(w: Person) {
  const i = scraps.indexOf(w);
  if (i >= 0) scraps.splice(i, 1);
  w.scrap = null;
}

/** One in so many of them can really fight. Nothing about them says so: you find out */
export const ONE_IN = 10;
export const handy = (w: Person) => (w.seed * 97.13) % 1 < 1 / ONE_IN;

/** Whether somebody near you has their hands up, for whoever wants telling (the button to dodge with) */
export const squared = { on: false };
const listeners = new Set<() => void>();
export function setSquared(on: boolean) {
  if (squared.on === on) return;
  squared.on = on;
  listeners.forEach((f) => f());
}
export function subscribeSquared(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}
