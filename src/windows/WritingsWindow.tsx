/* WritingsWindow — the Writings folder. Each essay ships as an "AndyWrite
   document" icon; opening one launches a read-only AndyWrite reader window
   (`writing-<slug>`). */

import { writings } from '../data/writings';
import { AndyWriteIcon } from '../components/PixelIcons';
import { ModernIcon } from '../components/ModernIcons';
import { writingWindowId, type WindowId } from '../components/windowConfig';
import { useSettings } from '../lib/settings';

type WritingsWindowProps = {
  onOpenWindow: (id: WindowId) => void;
};

export default function WritingsWindow({ onOpenWindow }: WritingsWindowProps) {
  const { theme } = useSettings();
  return (
    <>
      <p className="win-meta" style={{ marginTop: 0 }}>
        {writings.length} items — AndyWrite documents
      </p>
      <div className="folder-doc-grid">
        {writings.map((w) => (
          <button
            key={w.slug}
            type="button"
            className="folder-app folder-doc"
            onClick={() => onOpenWindow(writingWindowId(w.slug))}
            title={w.blurb}
          >
            <span className="folder-app-icon">
              {theme === 'modern' ? (
                <ModernIcon id="andywrite-doc" className="folder-app-glyph" />
              ) : (
                <AndyWriteIcon className="folder-app-glyph" />
              )}
            </span>
            <span className="folder-app-label">{w.title}</span>
            {/* Date and read time get a line each: as one line it broke
                inside "4 min read" */}
            <span className="folder-doc-meta">
              <span>{w.date}</span>
              <span>{w.readTime}</span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
