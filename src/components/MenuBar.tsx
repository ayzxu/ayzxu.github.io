/* MenuBar — the System 1 menu bar: Apple / File menus plus a live clock. The
   menus that do real work are Apple and File. */

import { useEffect, useRef, useState } from 'react';
import { AppleIcon, SpeakerOffIcon, SpeakerOnIcon } from './PixelIcons';
import NewsTicker from './NewsTicker';
import {
  getSfxVolume,
  isSfxMuted,
  setSfxMuted,
  setSfxVolume,
} from '../lib/sounds';
import { getNowPlaying, subscribe } from '../lib/nowPlaying';
import type { WindowId } from './windowConfig';

type MenuEntry =
  | { kind: 'item'; label: string; onClick?: () => void; disabled?: boolean }
  | { kind: 'sep' };

type MenuBarProps = {
  onOpenWindow: (id: WindowId) => void;
  onCloseActive: () => void;
  onShutDown: () => void;
  /** Stands the camera back, with everything in orbit */
  onOrbit: () => void;
  /** Replays the AndyAI tutorial (ShadowUser / ShadowOrb) from the top */
  onReplayTour: () => void;
  hasActiveWindow: boolean;
};

export default function MenuBar({
  onOpenWindow,
  onCloseActive,
  onShutDown,
  onOrbit,
  onReplayTour,
  hasActiveWindow,
}: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [clock, setClock] = useState(formatClock);
  const [muted, setMuted] = useState(isSfxMuted);
  const [volume, setVolume] = useState(getSfxVolume);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [nowPlaying, setNowPlayingState] = useState(getNowPlaying);

  // Track the menu-bar now-playing song: seeded from the top 10, then switched
  // to whatever the visitor plays in AndyMusic.
  useEffect(() => subscribe(setNowPlayingState), []);

  const toggleMute = () => {
    const next = !muted;
    setSfxMuted(next);
    setMuted(next);
  };

  // Dragging the slider always takes effect immediately, so it also unmutes.
  const changeVolume = (value: number) => {
    setSfxVolume(value);
    setVolume(value);
    if (muted && value > 0) {
      setSfxMuted(false);
      setMuted(false);
    }
  };

  // Live clock — checked every second so the minute flips promptly; React
  // bails out of re-rendering while the formatted string is unchanged.
  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Each menu is keyed by title; "apple" uses the icon instead of text.
  // desktopOnly menus are hidden on phone-sized screens (see .menu-title--desktop-only).
  // A menu with `action` (and no `entries`) is a direct-open title: clicking it
  // opens a window immediately instead of dropping a menu. These give recruiters
  // a one-click path to the Resume and Experience without hunting through File.
  const menus: {
    key: string;
    label: React.ReactNode;
    entries?: MenuEntry[];
    action?: () => void;
    desktopOnly?: boolean;
  }[] =
    [
      {
        key: 'apple',
        label: <AppleIcon className="h-3.5 w-3.5" />,
        entries: [
          {
            kind: 'item',
            label: 'About This Macintosh',
            onClick: () => onOpenWindow('aboutmac'),
          },
          { kind: 'sep' },
          {
            kind: 'item',
            label: 'Read Me',
            onClick: () => onOpenWindow('readme'),
          },
          {
            kind: 'item',
            label: 'Replay Tour',
            onClick: onReplayTour,
          },
          { kind: 'sep' },
          { kind: 'item', label: 'Orbit', onClick: onOrbit },
          { kind: 'item', label: 'Shut Down', onClick: onShutDown },
        ],
      },
      {
        key: 'File',
        label: 'File',
        desktopOnly: true,
        entries: [
          {
            kind: 'item',
            label: 'Open Projects',
            onClick: () => onOpenWindow('projects'),
          },
          {
            kind: 'item',
            label: 'Open Fun',
            onClick: () => onOpenWindow('fun'),
          },
          {
            kind: 'item',
            label: 'Open About Me',
            onClick: () => onOpenWindow('about'),
          },
          {
            kind: 'item',
            label: 'Open Résumé',
            onClick: () => onOpenWindow('resume'),
          },
          {
            kind: 'item',
            label: 'Open Andy Chess',
            onClick: () => onOpenWindow('chess'),
          },
          {
            kind: 'item',
            label: 'Open News',
            onClick: () => onOpenWindow('news'),
          },
          {
            kind: 'item',
            label: 'Open Paint',
            onClick: () => onOpenWindow('paint'),
          },
          {
            kind: 'item',
            label: 'Open AndyWrite',
            onClick: () => onOpenWindow('andywrite'),
          },
          {
            kind: 'item',
            label: 'Open Writings',
            onClick: () => onOpenWindow('writings'),
          },
          {
            kind: 'item',
            label: 'Open AndyMusic',
            onClick: () => onOpenWindow('music'),
          },
          {
            kind: 'item',
            label: 'Open Achievements',
            onClick: () => onOpenWindow('achievements'),
          },
          {
            kind: 'item',
            label: 'Open Games',
            onClick: () => onOpenWindow('games'),
          },
          {
            kind: 'item',
            label: 'Open Calculator',
            onClick: () => onOpenWindow('calc'),
          },
          {
            kind: 'item',
            label: 'Open MacTerminal',
            onClick: () => onOpenWindow('terminal'),
          },
          {
            kind: 'item',
            label: 'Open Asteroids',
            onClick: () => onOpenWindow('asteroids'),
          },
          { kind: 'sep' },
          {
            kind: 'item',
            label: 'Close Window',
            onClick: onCloseActive,
            disabled: !hasActiveWindow,
          },
        ],
      },
      // Recruiter fast-path - top-level, one-click, no dropdown. Sits to the
      // right of the File menu.
      {
        key: 'Résumé',
        label: 'Résumé',
        desktopOnly: true,
        action: () => onOpenWindow('resume'),
      },
      {
        key: 'Experience',
        label: 'Experience',
        desktopOnly: true,
        action: () => onOpenWindow('about'),
      },
    ];

  const close = () => setOpenMenu(null);

  /* --- Keyboard ------------------------------------------------------------
     Tab reaches each menu title; Enter, Space or Down opens a menu on its
     first item, Up on its last. In an open menu Up/Down move, Enter picks,
     Escape backs out to the title, Left/Right step to the next menu. */
  const titleRefs = useRef(new Map<string, HTMLSpanElement>());
  const dropdownRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<'first' | 'last' | null>(null);

  const enabledItems = () => enabledMenuItems(dropdownRef.current);
  const focusItem = (which: 'first' | 'last') =>
    focusMenuItem(dropdownRef.current, which);

  // A menu opened from the keyboard lands on an item once it has rendered
  useEffect(() => {
    if (!openMenu || !pendingFocus.current) return;
    focusMenuItem(dropdownRef.current, pendingFocus.current);
    pendingFocus.current = null;
  }, [openMenu]);

  // Escape closes a menu however it was opened
  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openMenu]);

  const openWithFocus = (key: string, which: 'first' | 'last') => {
    if (openMenu === key) {
      focusItem(which);
      return;
    }
    pendingFocus.current = which;
    setOpenMenu(key);
  };

  // Titles hidden on phones (display: none) have no offsetParent
  const visibleTitleKeys = () =>
    menus
      .map((m) => m.key)
      .filter((k) => titleRefs.current.get(k)?.offsetParent != null);

  const stepTitle = (from: string, dir: 1 | -1, keepOpen: boolean) => {
    const keys = visibleTitleKeys();
    const next = keys[(keys.indexOf(from) + dir + keys.length) % keys.length];
    if (!next) return;
    titleRefs.current.get(next)?.focus();
    const nextMenu = menus.find((m) => m.key === next);
    if (keepOpen && nextMenu?.entries) openWithFocus(next, 'first');
    else setOpenMenu(null);
  };

  const onTitleKeyDown = (
    e: React.KeyboardEvent<HTMLSpanElement>,
    menu: (typeof menus)[number],
  ) => {
    // Keys pressed inside the open dropdown bubble up here; they're its own
    if (e.target !== e.currentTarget) return;
    switch (e.key) {
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (menu.action) {
          setOpenMenu(null);
          menu.action();
        } else {
          openWithFocus(menu.key, 'first');
        }
        break;
      case 'ArrowDown':
      case 'ArrowUp':
        if (!menu.entries) return;
        e.preventDefault();
        openWithFocus(menu.key, e.key === 'ArrowDown' ? 'first' : 'last');
        break;
      case 'ArrowRight':
      case 'ArrowLeft':
        e.preventDefault();
        stepTitle(menu.key, e.key === 'ArrowRight' ? 1 : -1, false);
        break;
    }
  };

  const onDropdownKeyDown = (e: React.KeyboardEvent, menuKey: string) => {
    const items = enabledItems();
    const i = items.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        items[(i + 1) % items.length]?.focus();
        break;
      case 'ArrowUp':
        e.preventDefault();
        items[(i - 1 + items.length) % items.length]?.focus();
        break;
      case 'Home':
        e.preventDefault();
        focusItem('first');
        break;
      case 'End':
        e.preventDefault();
        focusItem('last');
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        items[i]?.click();
        titleRefs.current.get(menuKey)?.focus();
        break;
      case 'Escape':
        e.preventDefault();
        close();
        titleRefs.current.get(menuKey)?.focus();
        break;
      case 'ArrowRight':
      case 'ArrowLeft':
        e.preventDefault();
        stepTitle(menuKey, e.key === 'ArrowRight' ? 1 : -1, true);
        break;
      case 'Tab':
        close();
        break;
    }
  };

  return (
    <>
      {/* Transparent catcher closes any open menu on an outside click */}
      {openMenu && (
        <div
          onClick={close}
          style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-menu-catcher)' }}
        />
      )}

      <div className="menu-bar">
        {menus.map((menu) => (
          <div
            key={menu.key}
            className={`menu-title${
              menu.desktopOnly ? ' menu-title--desktop-only' : ''
            }${openMenu === menu.key ? ' open' : ''}`}
            style={{ position: 'relative' }}
            onClick={() => {
              if (menu.action) {
                // Direct-open title: fire the action and dismiss any open menu.
                setOpenMenu(null);
                menu.action();
                return;
              }
              setOpenMenu(openMenu === menu.key ? null : menu.key);
            }}
            // Hovering a direct-open title while another menu is open should
            // close that menu (there's nothing to switch to here).
            onMouseEnter={() =>
              openMenu && setOpenMenu(menu.action ? null : menu.key)
            }
          >
            {/* The focusable part is the label alone: a button's contents are
                hidden from screen readers, and the dropdown lives in here */}
            <span
              ref={(el) => {
                if (el) titleRefs.current.set(menu.key, el);
                else titleRefs.current.delete(menu.key);
              }}
              className="menu-title-label"
              role="button"
              tabIndex={0}
              aria-label={menu.key === 'apple' ? 'Apple menu' : undefined}
              aria-haspopup={menu.entries ? 'menu' : undefined}
              aria-expanded={menu.entries ? openMenu === menu.key : undefined}
              onKeyDown={(e) => onTitleKeyDown(e, menu)}
            >
              {menu.label}
            </span>

            {openMenu === menu.key && menu.entries && (
              <div
                ref={dropdownRef}
                className="menu-dropdown"
                role="menu"
                aria-label={menu.key === 'apple' ? 'Apple' : menu.key}
                style={{ left: 0 }}
                onKeyDown={(e) => onDropdownKeyDown(e, menu.key)}
              >
                {menu.entries.map((entry, i) =>
                  entry.kind === 'sep' ? (
                    <div key={i} className="menu-separator" role="separator" />
                  ) : (
                    <div
                      key={i}
                      role="menuitem"
                      tabIndex={-1}
                      aria-disabled={entry.disabled || undefined}
                      className={`menu-item${
                        entry.disabled ? ' disabled' : ''
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (entry.disabled) return;
                        entry.onClick?.();
                        close();
                      }}
                    >
                      {entry.label}
                    </div>
                  ),
                )}
              </div>
            )}
          </div>
        ))}

        <NewsTicker onOpenNews={() => onOpenWindow('news')} />

        <button
          type="button"
          className="menu-now-playing menu-title--desktop-only"
          onClick={() => onOpenWindow('music')}
          title={`Now playing: ${nowPlaying.title} — ${nowPlaying.artist}`}
          aria-label={`Now playing ${nowPlaying.title} by ${nowPlaying.artist} — open AndyMusic`}
        >
          <span className="menu-now-playing-note" aria-hidden>
            ♪
          </span>
          <span className="menu-now-playing-text">
            {nowPlaying.title} — {nowPlaying.artist}
          </span>
        </button>

        <div
          className="menu-sfx-wrap"
          onMouseEnter={() => setVolumeOpen(true)}
          onMouseLeave={() => setVolumeOpen(false)}
        >
          <button
            type="button"
            className="menu-sfx"
            onClick={toggleMute}
            title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          >
            {muted || volume === 0 ? (
              <SpeakerOffIcon className="h-3.5 w-3.5" />
            ) : (
              <SpeakerOnIcon className="h-3.5 w-3.5" />
            )}
          </button>

          {volumeOpen && (
            <div className="menu-volume-panel">
              <input
                type="range"
                className="menu-volume-slider"
                min={0}
                max={100}
                step={1}
                value={Math.round(volume * 100)}
                onChange={(e) => changeVolume(Number(e.target.value) / 100)}
                aria-label="Sound effects volume"
              />
              <div className="menu-volume-label">
                {muted ? 'MUTE' : `${Math.round(volume * 100)}%`}
              </div>
            </div>
          )}
        </div>

        <div className="menu-clock">{clock}</div>
      </div>
    </>
  );
}

/* The items of an open dropdown that can be picked */
function enabledMenuItems(dropdown: HTMLElement | null): HTMLElement[] {
  return Array.from(
    dropdown?.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    ) ?? [],
  );
}

function focusMenuItem(dropdown: HTMLElement | null, which: 'first' | 'last') {
  const items = enabledMenuItems(dropdown);
  items[which === 'first' ? 0 : items.length - 1]?.focus();
}

/* "10:30 PM" — classic 12-hour clock */
function formatClock(): string {
  return new Date().toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}
