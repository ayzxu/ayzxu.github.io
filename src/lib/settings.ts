/* settings — the visitor's Control Panel (System Settings in the modern
   look). One small store: persisted to localStorage, shared with components
   through useSettings(), and mirrored onto <html> as data attributes so CSS
   can follow it (data-theme, data-crt). Imported by main.tsx before the first
   render, so a returning visitor never sees a flash of the other theme.

   Until a visitor picks a look themselves, each visit spawns into one at
   random, 1984 or today, and keeps it for the visit (reloads included). */

import { useSyncExternalStore } from 'react';

export type Theme = 'classic' | 'modern';
/** Minutes of no input before the screensaver; 0 means never */
export type ScreensaverMinutes = 0 | 2 | 4 | 10;
export type DoubleClickSpeed = 'slow' | 'medium' | 'fast';

export type Settings = {
  /** 1984 System 1, or a present-day Mac */
  theme: Theme;
  /** whether the visitor picked the theme (until then each visit rolls one) */
  themeChosen: boolean;
  /** 'shuffle' rotates through the photos; a number pins one (see wallpapers.ts) */
  wallpaper: 'shuffle' | number;
  clock24h: boolean;
  /** Scanlines and vignette over the classic screen */
  crt: boolean;
  screensaverMinutes: ScreensaverMinutes;
  doubleClick: DoubleClickSpeed;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: 'classic',
  themeChosen: false,
  wallpaper: 'shuffle',
  clock24h: false,
  crt: true,
  screensaverMinutes: 4,
  doubleClick: 'medium',
};

export const SCREENSAVER_CHOICES: ScreensaverMinutes[] = [2, 4, 10, 0];

const DOUBLE_CLICK_MS: Record<DoubleClickSpeed, number> = {
  slow: 650,
  medium: 400,
  fast: 250,
};

const STORAGE_KEY = 'andyos-settings-v1';

/* Keep only fields that are present and valid, so an old or hand-edited
   entry can never put the desktop in an impossible state. */
function sanitize(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  if (r.theme === 'classic' || r.theme === 'modern') s.theme = r.theme;
  if (r.wallpaper === 'shuffle') s.wallpaper = 'shuffle';
  else if (typeof r.wallpaper === 'number' && Number.isInteger(r.wallpaper) && r.wallpaper >= 0)
    s.wallpaper = r.wallpaper;
  for (const k of ['themeChosen', 'clock24h', 'crt'] as const) {
    if (typeof r[k] === 'boolean') s[k] = r[k];
  }
  if (SCREENSAVER_CHOICES.includes(r.screensaverMinutes as ScreensaverMinutes))
    s.screensaverMinutes = r.screensaverMinutes as ScreensaverMinutes;
  if (r.doubleClick === 'slow' || r.doubleClick === 'medium' || r.doubleClick === 'fast')
    s.doubleClick = r.doubleClick;
  return s;
}

const ROLL_KEY = 'andyos-theme-roll';

/** This visit's look, if the visitor hasn't picked one: rolled once a
    visit (kept in sessionStorage, so a reload doesn't flip it) */
function rollTheme(): Theme {
  try {
    const kept = sessionStorage.getItem(ROLL_KEY);
    if (kept === 'classic' || kept === 'modern') return kept;
  } catch {
    /* no session storage: roll every load */
  }
  const theme: Theme = Math.random() < 0.5 ? 'classic' : 'modern';
  try {
    sessionStorage.setItem(ROLL_KEY, theme);
  } catch {
    /* as above */
  }
  return theme;
}

function read(): Settings {
  let s: Settings;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    s = sanitize(raw ? JSON.parse(raw) : null);
  } catch {
    s = { ...DEFAULT_SETTINGS };
  }
  if (!s.themeChosen) s.theme = rollTheme();
  return s;
}

let current: Settings = read();
const listeners = new Set<() => void>();

function applyToDocument(s: Settings) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.dataset.crt = s.crt ? 'on' : 'off';
}

applyToDocument(current);

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = sanitize({ ...current, ...patch });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable — the change still applies for this visit */
  }
  applyToDocument(current);
  for (const fn of listeners) fn();
}

export function subscribeSettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings);
}

/** How close together two clicks must land to count as a double-click */
export function doubleClickMs(): number {
  return DOUBLE_CLICK_MS[current.doubleClick];
}

/** The Settings app goes by its era's name: System 1's Control Panel desk
    accessory, or today's System Settings */
export function settingsTitle(theme: Theme): string {
  return theme === 'modern' ? 'System Settings' : 'Control Panel';
}
