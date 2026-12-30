/* HardToggle — hard mode, on or off for one of the games (hardMode.ts): by
   the button that starts it, by the one that has you go again, and at the chess boards. A
   star once you've beaten it. And the word on the score while you're playing it. */

import { useSyncExternalStore } from 'react';
import { hardVersion, hardWins, levelOf, nextLevel, setLevel, subscribeHard, topWins, TOP_GAMES, type HardGame } from './hardMode';

const TIMES = (n: number) => (n === 1 ? 'once' : `${n} times`);

export function HardToggle({ game, cap = null, short = false }: { game: HardGame; /** the key that does it too */ cap?: React.ReactNode; short?: boolean }) {
  useSyncExternalStore(subscribeHard, hardVersion);
  const level = levelOf(game);
  const won = hardWins(game);
  const top = TOP_GAMES.includes(game);
  const wonTop = top ? topWins(game) : 0;
  // (a game with an impossible mode goes round all three)
  const what = level === 2 ? 'Impossible' : short ? 'Hard' : 'Hard mode';
  const title = wonTop
    ? `You’ve beaten impossible ${TIMES(wonTop)}${won ? `, and hard mode ${TIMES(won)}` : ''}`
    : won
      ? `You’ve beaten hard mode ${TIMES(won)}${top && level < 2 ? '. Press again for impossible' : ''}`
      : level === 2
        ? 'Nothing but getting it exactly right gets by them'
        : top && level === 1
          ? 'Much better opponents. Press again for impossible'
          : 'Much better opponents';
  const beaten = [won ? `hard mode beaten ${TIMES(won)}` : '', wonTop ? `impossible beaten ${TIMES(wonTop)}` : ''].filter(Boolean).join(', ');
  return (
    <button
      type="button"
      className={`mac-button campus-hard${level === 2 ? ' is-top' : ''}`}
      aria-pressed={level > 0}
      aria-label={`${level === 2 ? 'Impossible mode' : 'Hard mode'} ${level ? 'on' : 'off'}${beaten ? `, ${beaten}` : ''}`}
      title={title}
      // (the keys stay with the game)
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => setLevel(game, nextLevel(game))}
    >
      {what}
      {won > 0 && <i aria-hidden>★</i>}
      {wonTop > 0 && <i aria-hidden>★</i>}
      <b aria-hidden>{level ? 'on' : 'off'}</b>
      {cap}
    </button>
  );
}

/** On the score, while it's a hard one */
export const HardTag = ({ on, top = false }: { on: boolean; top?: boolean }) => (on ? <small className={`campus-hard-tag${top ? ' is-top' : ''}`}>{top ? 'Impossible' : 'Hard'}</small> : null);

/** Under the result, if you've just beaten it */
export const HardWon = ({ beat, top = false }: { beat: 'first' | 'again' | null; top?: boolean }) =>
  beat ? (
    <span className="campus-hard-won">
      {top ? (beat === 'first' ? 'You beat impossible ★★' : 'Impossible, beaten again ★★') : beat === 'first' ? 'You beat hard mode ★' : 'Hard mode, beaten again ★'}
    </span>
  ) : null;
