/* AboutWindow — the About Me folder contents: portraits, background blurb,
   the full work-experience history and a closing note. */

import { about, experience } from '../data/experience';
import Thumb from '../components/Thumb';
import { useSectionScroll, type SectionTarget } from '../hooks/useSectionScroll';

type AboutWindowProps = {
  onOpenImage: (src: string, alt: string) => void;
  /** The workplace to scroll to */
  section?: SectionTarget;
};

export default function AboutWindow({ onOpenImage, section }: AboutWindowProps) {
  const firstRef = useSectionScroll(section);
  return (
    <>
      <div ref={firstRef} className="win-h">About Me</div>

      <div className="thumb-row">
        {about.portraits.map((img) => (
          <Thumb key={img.src} src={img.src} alt={img.alt} onOpen={onOpenImage} />
        ))}
      </div>

      <p style={{ marginTop: 10 }}>{about.background}</p>

      <hr className="mac-rule" />

      <div className="win-sub">Experience</div>

      {experience.map((exp, i) => (
        <div key={`${exp.org}-${exp.dates}`} data-section={exp.org} className="win-block">
          <div className="win-sub" style={{ fontSize: 8, marginTop: 12 }}>
            {exp.role}
          </div>
          <div className="win-meta">
            {exp.logo && (
              <img
                src={exp.logo}
                alt={`${exp.org} logo`}
                className="exp-logo pixelated"
                decoding="async"
              />
            )}
            <a href={exp.url} target="_blank" rel="noreferrer">
              {exp.org}
            </a>{' '}
            — {exp.location} — {exp.dates}
          </div>

          <div style={{ marginTop: 6 }}>
            {exp.bullets.map((b, j) => (
              <p key={j} style={{ margin: '3px 0' }}>
                • {b}
              </p>
            ))}
          </div>

          {exp.images && exp.images.length > 0 && (
            <div className="thumb-row">
              {exp.images.map((img) => (
                <Thumb
                  key={img.src}
                  src={img.src}
                  alt={img.alt}
                  onOpen={onOpenImage}
                />
              ))}
            </div>
          )}

          {i < experience.length - 1 && <hr className="mac-rule" />}
        </div>
      ))}

      <hr className="mac-rule" />

      <p>{about.closing}</p>
    </>
  );
}
