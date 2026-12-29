/* octagonCalls — what the screen says at a fight (OctagonHud.tsx), and what colour it is: how hurt a part of somebody looks, the
   few words over their plate as something happens, and which of the keys you've shown you know. */

import { STRIKES } from './octagonMoves';
import type { Fighter, FightEvent, Who } from './octagonState';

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

/** What's to be said over somebody's plate for a thing that's just happened: next to nothing, most of the time */
export function callOf(e: FightEvent): { who: Who; text: string; big?: boolean } | null {
  const blow = e.strike ? STRIKES[e.strike].name : '';
  switch (e.kind) {
    case 'land':
      if (e.landed === 'checked') return { who: e.on, text: 'Checked' };
      if (e.landed !== 'clean') return null;
      if (e.counter) return { who: e.by, text: `Counter · ${blow}` };
      if ((e.combo ?? 0) >= 3) return { who: e.by, text: `${e.combo} in a row` };
      return null;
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

/** What of it somebody's just shown they know */
export function learnt(f: Fighter): string[] {
  const out: string[] = [];
  const m = f.strike ? STRIKES[f.strike.id] : null;
  if (m) {
    out.push(m.limb === 'hand' ? 'punch' : 'kick');
    if (m.limb === 'hand' && (m.path === 'round' || m.path === 'spin')) out.push('tech');
    if (m.limb === 'leg' && m.zone === 'head') out.push('tech');
    if (m.zone === 'body') out.push('body');
  }
  if (f.block > 0.5) out.push('block');
  if (f.act === 'slip' || f.act === 'duck' || f.act === 'pull') out.push('slip');
  return out;
}
