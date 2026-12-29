/* octagonCalls — what the screen says at a fight (OctagonHud.tsx), and what colour it is: how hurt a part of somebody looks, and
   the few words over their plate as something happens. */

import { STRIKES } from './octagonMoves';
import { hardness } from './octagonRules';
import type { FightEvent, Who } from './octagonState';

/** Untouched, through amber, to nearly gone */
const TONES: [number, number, number][] = [
  [226, 232, 240],
  [255, 199, 44],
  [240, 122, 34],
  [214, 24, 44],
];
/** What colour a part with so much left (0 … 100) is */
export function toneOf(left: number): string {
  const at = Math.max(0, Math.min(1, 1 - left / 100)) * (TONES.length - 1);
  const i = Math.min(TONES.length - 2, Math.floor(at));
  const k = at - i;
  return `rgb(${TONES[i].map((v, c) => Math.round(v + (TONES[i + 1][c] - v) * k)).join(' ')})`;
}

const HOW_HARD = ['', '', 'Hard', 'Huge'];
function hard(e: FightEvent, blow: string): ReturnType<typeof callOf> {
  const k = hardness(e.power ?? 0);
  const said = k > 1 ? `${HOW_HARD[k]} ${blow.toLowerCase()}` : blow;
  if (e.counter) return { who: e.by, text: `Counter · ${said}`, big: k > 2 };
  if (k > 1) return { who: e.by, text: said, big: k > 2 };
  return (e.combo ?? 0) >= 3 ? { who: e.by, text: `${e.combo} in a row` } : null;
}

/** What's to be said over somebody's plate for a thing that's just happened: next to nothing, most of the time */
export function callOf(e: FightEvent): { who: Who; text: string; big?: boolean } | null {
  const blow = e.strike ? STRIKES[e.strike].name : '';
  switch (e.kind) {
    case 'land':
      if (e.landed === 'checked') return { who: e.on, text: 'Checked' };
      if (e.landed !== 'clean') return null;
      // (how hard it was comes first: it's what there is to know about it)
      return hard(e, blow);
    case 'guardBreak':
      return { who: e.by, text: 'Through the guard' };
    case 'rocked':
      return { who: e.by, text: `${e.on ? 'Rocked them' : 'Rocked you'} · ${blow}`, big: true };
    case 'bodied':
      return { who: e.by, text: 'Hurt to the body', big: true };
    case 'buckled':
      return { who: e.by, text: 'The leg’s going', big: true };
    default:
      return null;
  }
}
