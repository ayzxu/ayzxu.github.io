/* HoopsHud — a 2-on-2's scoreboard over the view: the score to 11, whose
   ball it is, whether it has to go back out past the arc, a shot meter while
   F is held (let go in the green), what just happened, and at the end who
   won with a rematch. Reads hoopsGame.ts's match; the meter's drawn every
   frame without React. */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { match, matchVersion, subscribeMatch, SWEET, TARGET } from './hoopsGame';

type Props = { touch: boolean; onRematch: () => void; onLeave: () => void };

export function HoopsHud({ touch, onRematch, onLeave }: Props) {
  useSyncExternalStore(subscribeMatch, matchVersion);
  const meter = useRef<HTMLDivElement>(null);

  // the shot meter, straight from the match each frame
  useEffect(() => {
    let raf = 0;
    let shown = false;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const el = meter.current;
      if (!el) return;
      const c = match.charge;
      const on = c > 0.02 && match.holder === 'you';
      if (on !== shown) el.hidden = !(shown = on);
      if (on) {
        el.style.setProperty('--charge', String(Math.min(1, c / 1.2)));
        el.dataset.zone = Math.abs(c - SWEET) < 0.06 ? 'green' : c > SWEET ? 'late' : '';
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!match.on) return null;
  const { score, names, poss, phase, banner } = match;
  const yours = match.holder === 'you';
  const clear = match.clear && phase === 'live' && match.poss === 'us' && (yours || match.holder === match.mate);
  const point = (n: number) => n >= TARGET - 2 && n < TARGET;
  return (
    <>
      <div className="campus-hoops" role="status" aria-label={`2-on-2: you and ${names.mate} ${score.us}, ${names.opp[0]} and ${names.opp[1]} ${score.them}, first to ${TARGET}`}>
        <div className="campus-hoops-team" data-side="us" data-ball={poss === 'us' && phase !== 'over'}>
          <span className="campus-hoops-names">You &amp; {names.mate}</span>
          <b data-point={point(score.us)}>{score.us}</b>
        </div>
        <div className="campus-hoops-mid">
          <small>to {TARGET}</small>
        </div>
        <div className="campus-hoops-team" data-side="them" data-ball={poss === 'them' && phase !== 'over'}>
          <b data-point={point(score.them)}>{score.them}</b>
          <span className="campus-hoops-names">
            {names.opp[0]} &amp; {names.opp[1]}
          </span>
        </div>
      </div>
      {clear && <p className="campus-hoops-clear">Take it back past the arc</p>}
      {banner && phase !== 'over' && (
        <p key={banner.id} className="campus-hoops-banner" data-tone={banner.tone} aria-live="polite">
          {banner.text}
        </p>
      )}
      <div ref={meter} className="campus-hoops-meter" hidden aria-hidden>
        <i />
        <span style={{ bottom: `${(SWEET / 1.2) * 100}%` }} />
      </div>
      {phase === 'over' && (
        <div className="campus-panel campus-hoops-final" role="dialog" aria-label="Game over">
          <strong data-tone={match.winner === 'us' ? 'good' : 'bad'}>{match.winner === 'us' ? 'You win' : `${names.opp[0]} & ${names.opp[1]} win`}</strong>
          <span className="campus-hoops-final-score">
            {score.us} – {score.them}
          </span>
          <div className="campus-race-buttons">
            <button type="button" className="mac-button default" onClick={onRematch}>
              Run it back
            </button>
            <button type="button" className="mac-button" onClick={onLeave}>
              Done
            </button>
          </div>
        </div>
      )}
      {!touch && phase !== 'over' && (
        <p className="campus-hoops-keys" aria-hidden>
          {yours ? 'Hold F, let go in the green to shoot · jump in close to dunk · Q pass' : poss === 'us' ? 'Q calls for the ball' : 'F to reach for a steal · Space to jump and block'}
        </p>
      )}
    </>
  );
}
