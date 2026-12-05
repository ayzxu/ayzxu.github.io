/* AppsWindow — the Apps folder, Finder's Applications: every app that isn't
   on the desktop, sorted by name, so the desktop and the phone's home screen
   stay uncluttered. (Calculator and Puzzle are desk accessories in the Apple
   menu, where System 1 kept them.) */

import {
  AndyWriteIcon,
  AsteroidsIcon,
  CampusIcon,
  MusicIcon,
  PaintIcon,
  SettingsIcon,
  TerminalIcon,
} from '../components/PixelIcons';
import { ModernIcon, type ModernIconId } from '../components/ModernIcons';
import type { WindowId } from '../components/windowConfig';
import { settingsTitle, useSettings } from '../lib/settings';

type AppsWindowProps = {
  onOpenWindow: (id: WindowId) => void;
};

const APPS: { id: WindowId; label: string; icon: React.ReactNode }[] = [
  { id: 'music', label: 'AndyMusic', icon: <MusicIcon className="folder-app-glyph" /> },
  { id: 'andywrite', label: 'AndyWrite', icon: <AndyWriteIcon className="folder-app-glyph" /> },
  { id: 'asteroids', label: 'Asteroids', icon: <AsteroidsIcon className="folder-app-glyph" /> },
  { id: 'campus', label: 'Campus', icon: <CampusIcon className="folder-app-glyph" /> },
  { id: 'terminal', label: 'MacTerminal', icon: <TerminalIcon className="folder-app-glyph" /> },
  { id: 'paint', label: 'Paint', icon: <PaintIcon className="folder-app-glyph" /> },
  { id: 'settings', label: 'Settings', icon: <SettingsIcon className="folder-app-glyph" /> },
];

export default function AppsWindow({ onOpenWindow }: AppsWindowProps) {
  const { theme } = useSettings();
  return (
    <>
      <p className="win-meta" style={{ marginTop: 0 }}>
        {APPS.length} items
      </p>
      <div className="folder-app-row">
        {APPS.map((a) => (
          <button
            key={a.id}
            type="button"
            className="folder-app"
            data-app={a.id}
            onClick={() => onOpenWindow(a.id)}
          >
            <span className="folder-app-icon">
              {theme === 'modern' ? (
                <ModernIcon id={a.id as ModernIconId} className="folder-app-glyph" />
              ) : (
                a.icon
              )}
            </span>
            <span className="folder-app-label">
              {a.id === 'settings' ? settingsTitle(theme) : a.label}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
