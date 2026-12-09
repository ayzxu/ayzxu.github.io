/* settings — the derby's own options, kept in localStorage and shared with
   whatever shows them (the title card, the pause menu): which track, and
   the steering assist, whose antenna stands up off the back of your kart
   while it's on. */

import { useSyncExternalStore } from 'react';

export type DerbySettings = {
  /** steering assist: nudges you away from the barriers and back toward the track */
  assist: boolean;
  /** the track last chosen */
  track: string;
};

const KEY = 'andyos-derby-settings-v1';
const DEFAULTS: DerbySettings = { assist: true, track: 'campus' };

function load(): DerbySettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<keyof DerbySettings, unknown>>;
    return {
      assist: typeof raw.assist === 'boolean' ? raw.assist : DEFAULTS.assist,
      track: typeof raw.track === 'string' ? raw.track : DEFAULTS.track,
    };
  } catch {
    return DEFAULTS;
  }
}

let current = load();
const listeners = new Set<() => void>();

export const getDerbySettings = () => current;

export function setDerbySettings(patch: Partial<DerbySettings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: for this visit only */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useDerbySettings(): DerbySettings {
  return useSyncExternalStore(subscribe, getDerbySettings, getDerbySettings);
}
