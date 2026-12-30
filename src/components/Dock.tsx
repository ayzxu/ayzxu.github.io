/* Dock — the modern theme's app dock along the bottom of the screen.
   Mounted by Desktop only in the modern theme on non-phone screens.

   Kept apps on the left, then a divider and the places (Projects, Writings,
   Trash), the way a Mac keeps folders and the Trash at the Dock's end. A desk
   accessory (Calculator, Puzzle) joins the kept apps while its window is
   open, as a running app does. A dot marks every app with a window
   open. No magnification: the Dock answers a press and stays still. */

import { ModernIcon, type ModernIconId } from './ModernIcons';
import type { WindowId } from './windowConfig';

export type DockProps = {
  /** Every open window, rearmost first (the last one is frontmost) */
  openIds: WindowId[];
  /** Opens a window, or brings it to the front if it's already open */
  onOpen: (id: WindowId) => void;
};

type DockItem = { id: WindowId & ModernIconId; label: string };

const KEPT_APPS: DockItem[] = [
  { id: 'chess', label: 'Andy Chess' },
  { id: 'campus', label: 'Carnegie Mellon' },
  { id: 'derby', label: 'Desktop Derby' },
  { id: 'music', label: 'AndyMusic' },
  { id: 'andywrite', label: 'AndyWrite' },
  { id: 'paint', label: 'Paint' },
  { id: 'terminal', label: 'MacTerminal' },
  { id: 'asteroids', label: 'Asteroids' },
  { id: 'moore', label: 'Moore’s War' },
  { id: 'settings', label: 'System Settings' },
];

/* Shown only while their window is open */
const VISITING_APPS: DockItem[] = [
  { id: 'calc', label: 'Calculator' },
  { id: 'puzzle', label: 'Puzzle' },
];

const PLACES: DockItem[] = [
  { id: 'projects', label: 'Projects' },
  { id: 'writings', label: 'Writings' },
  { id: 'trash', label: 'Trash' },
];

function DockButton({
  item,
  running,
  onOpen,
}: {
  item: DockItem;
  running: boolean;
  onOpen: (id: WindowId) => void;
}) {
  return (
    <li className="m-dock-item">
      <button
        data-window={item.id}
        type="button"
        className="m-dock-btn"
        aria-label={running ? `${item.label}, open` : item.label}
        onClick={() => onOpen(item.id)}
      >
        <ModernIcon id={item.id} className="m-dock-icon" />
        <span className="m-dock-tip" aria-hidden>
          {item.label}
        </span>
        {running && <span className="m-dock-dot" aria-hidden />}
      </button>
    </li>
  );
}

export default function Dock({ openIds, onOpen }: DockProps) {
  // An essay opens in AndyWrite's reader, so it lights AndyWrite
  const running = new Set<WindowId>(
    openIds.map((id) => (id.startsWith('writing-') ? 'andywrite' : id)),
  );
  const apps = [...KEPT_APPS, ...VISITING_APPS.filter((a) => running.has(a.id))];

  return (
    <nav className="m-dock" aria-label="Dock">
      <ul className="m-dock-shelf">
        {apps.map((a) => (
          <DockButton key={a.id} item={a} running={running.has(a.id)} onOpen={onOpen} />
        ))}
        <li className="m-dock-divider" aria-hidden />
        {PLACES.map((a) => (
          <DockButton key={a.id} item={a} running={false} onOpen={onOpen} />
        ))}
      </ul>
    </nav>
  );
}
