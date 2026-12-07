/* graphics — the campus's own settings: how hard to push the graphics card,
   the time of day, and where the camera sits. Kept in localStorage so a
   return visit looks the same. */

import { useSyncExternalStore } from 'react';

export type Quality = 'balanced' | 'high' | 'ultra';
export type TimeOfDay = 'morning' | 'afternoon' | 'golden' | 'night';
export type View = 'behind' | 'eyes';

export type CampusGraphics = { quality: Quality; time: TimeOfDay; view: View };

export type QualitySpec = {
  /** device-pixel-ratio range for the canvas */
  dpr: [number, number];
  /** ambient occlusion, and the fraction of full resolution it runs at */
  ao: number;
  /** multisampling on the main render */
  msaa: number;
  /** blades of grass around the walker */
  grass: number;
  /** shadow map size, and how many metres either side of the walker it covers */
  shadow: number;
  shadowSpan: number;
};

export const QUALITY: Record<Quality, QualitySpec> = {
  balanced: { dpr: [1, 1], ao: 0, msaa: 2, grass: 30000, shadow: 2048, shadowSpan: 90 },
  high: { dpr: [1, 1.5], ao: 0.5, msaa: 4, grass: 80000, shadow: 2048, shadowSpan: 110 },
  ultra: { dpr: [1, 2], ao: 1, msaa: 4, grass: 160000, shadow: 4096, shadowSpan: 150 },
};

export const QUALITY_LABEL: Record<Quality, string> = { balanced: 'Balanced', high: 'High', ultra: 'Ultra' };
export const TIME_LABEL: Record<TimeOfDay, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  golden: 'Golden hour',
  night: 'Night',
};

const KEY = 'andyos-campus-v1';

function defaults(): CampusGraphics {
  const phone = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  return { quality: phone ? 'balanced' : 'high', time: 'morning', view: 'behind' };
}

function load(): CampusGraphics {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CampusGraphics>;
    return {
      quality: saved.quality && saved.quality in QUALITY ? saved.quality : base.quality,
      time: saved.time && saved.time in TIME_LABEL ? saved.time : base.time,
      view: saved.view === 'eyes' || saved.view === 'behind' ? saved.view : base.view,
    };
  } catch {
    return base;
  }
}

let current = load();
const listeners = new Set<() => void>();

export function getCampusGraphics(): CampusGraphics {
  return current;
}

export function setCampusGraphics(patch: Partial<CampusGraphics>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: keep it for this visit only */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useCampusGraphics(): CampusGraphics {
  return useSyncExternalStore(subscribe, getCampusGraphics, getCampusGraphics);
}
