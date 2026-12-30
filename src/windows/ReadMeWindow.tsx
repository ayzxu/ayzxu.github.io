import { intro, socials } from '../data/experience';
import MacImg from '../components/MacImg';
import { ModernIcon } from '../components/ModernIcons';
import { AsteroidsIcon, ChessIcon, DerbyIcon, DocumentIcon, FolderIcon, AndyWriteIcon } from '../components/PixelIcons';
import type { WindowId } from '../components/windowConfig';
import { README_CHECKLIST as tour } from '../lib/readmeChecklist';
import { useSettings } from '../lib/settings';
import campus from '../assets/the-cut.svg';

type ReadMeWindowProps = {
  onOpenWindow: (id: WindowId) => void;
  visited: Set<WindowId>;
};

const classicIcons = {
  projects: FolderIcon,
  chess: ChessIcon,
  writings: AndyWriteIcon,
  derby: DerbyIcon,
  asteroids: AsteroidsIcon,
  about: DocumentIcon,
};

export default function ReadMeWindow({ onOpenWindow, visited }: ReadMeWindowProps) {
  const modern = useSettings().theme === 'modern';
  const done = tour.filter((item) => visited.has(item.id)).length;
  return (
    <div className="readme-content">
      <button type="button" className="readme-campus" onClick={() => onOpenWindow('campus')}>
        <img src={campus} width="800" height="176" alt="" />
        <span>Explore CMU in 3D <span aria-hidden>→</span></span>
      </button>
      <div className="readme-columns">
        <div className="readme-intro">
          <div className="readme-hello">
            <MacImg src={intro.portrait} alt="" width="96" height="96"
              className="bw-img readme-portrait" />
            <h1 className="win-h">{intro.heading}</h1>
          </div>
          <p>{intro.body}</p>
          <button type="button" className="mac-button default" onClick={() => onOpenWindow('resume')}>
            View Résumé
          </button>
          <div className="readme-links-row">
            {socials.map((s) => (
              <a key={s.name} href={s.url} target={s.url.startsWith('http') ? '_blank' : undefined}
                rel="noreferrer">{s.name}</a>
            ))}
          </div>
        </div>
        <div className="readme-tour-pane">
          <h2 className="win-sub">
            Things to try
            <span className="readme-tour-count" aria-live="polite">{done}/{tour.length}</span>
          </h2>
          <div className="readme-tour">
            {tour.map(({ id, label }) => {
              const checked = visited.has(id);
              const Icon = classicIcons[id];
              return (
                <button key={id} type="button" className={checked ? 'tour-item done' : 'tour-item'}
                  onClick={() => onOpenWindow(id)}>
                  <span className="tour-icon" aria-hidden>
                    {modern ? <ModernIcon id={id} /> : <Icon />}
                  </span>
                  <span className="tour-label">{label}</span>
                  <span className={checked ? 'tour-box checked' : 'tour-box'} aria-hidden />
                  {checked && <span className="sr-only"> (visited)</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
