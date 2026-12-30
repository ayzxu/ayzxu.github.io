/* hardMode — the same games against people who are really good at them.

   Not quicker, stronger or luckier than anyone's allowed to be: the bodies and the
   rules are the ones you've got (at volleyball they jump higher and hit harder than the usual pair,
   and still not as high or as hard as you can). They see the open man, hit where you aren't, get
   back to where they should be, and hardly ever give one away. What each game makes of it is in the game
   (hoopsGame.ts and the dunk contest's contestJudge.ts, volleyGame.ts, spikeballGame.ts, tennisGame.ts, penalty.ts, octagonGame.ts,
   and the chess's andyBot.worker.ts); here's only whether it's on, for which, and
   whether you've ever beaten it. It's read as a match begins and kept to the end of it.
   With other people in a game it's off: whoever's page plays the computer's, everyone's got to
   have the same.

   And past hard, where a game has it (the volleyball, so far), impossible: there they are
   better than you're allowed to be, and nothing but getting it exactly right gets by them. */

export type HardGame = 'hoops' | 'volley' | 'tennis' | 'spike' | 'penalty' | 'chess' | 'fight';
export const HARD_GAMES: readonly HardGame[] = ['hoops', 'volley', 'tennis', 'spike', 'penalty', 'chess', 'fight'];

const KEY = 'andyos-campus-hard-v1';

/** The games with an impossible mode past the hard one */
export const TOP_GAMES: readonly HardGame[] = ['volley'];

/** (`top`: it's the impossible one that's on; `topBeat`: how many times that's been beaten) */
type Kept = { on: Record<HardGame, boolean>; beat: Record<HardGame, number>; top: Record<HardGame, boolean>; topBeat: Record<HardGame, number> };
const each = <T,>(v: T): Record<HardGame, T> => ({ hoops: v, volley: v, tennis: v, spike: v, penalty: v, chess: v, fight: v });
const none = (): Kept => ({ on: each(false), beat: each(0), top: each(false), topBeat: each(0) });

/** What was kept, whatever state it's in */
export function readHard(raw: string | null): Kept {
  const out = none();
  try {
    const got = JSON.parse(raw ?? '{}') as Partial<Record<keyof Kept, Partial<Record<HardGame, unknown>>>> | null;
    for (const k of HARD_GAMES) {
      if (typeof got?.on?.[k] === 'boolean') out.on[k] = got.on[k] as boolean;
      if (TOP_GAMES.includes(k) && got?.top?.[k] === true && out.on[k]) out.top[k] = true;
      for (const which of ['beat', 'topBeat'] as const) {
        const n = got?.[which]?.[k];
        if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[which][k] = Math.floor(n);
      }
    }
  } catch {
    // (not ours, or cut short: as if there were nothing)
  }
  return out;
}

function load(): Kept {
  try {
    return readHard(localStorage.getItem(KEY));
  } catch {
    return none();
  }
}

const kept = load();
let version = 0;
const listeners = new Set<() => void>();
export const subscribeHard = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const hardVersion = () => version;

function changed() {
  version++;
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // (no room, or not allowed: it's only for this visit)
  }
  listeners.forEach((f) => f());
}

/** Whether the next one of these is to be a hard one (or harder) */
export const isHard = (game: HardGame) => kept.on[game];
export function setHard(game: HardGame, on: boolean) {
  setLevel(game, on ? 1 : 0);
}

/** How hard the next one's to be: 0 as it comes, 1 hard, 2 impossible (where there is one) */
export type Level = 0 | 1 | 2;
export const levelOf = (game: HardGame): Level => (!kept.on[game] ? 0 : kept.top[game] ? 2 : 1);
export function setLevel(game: HardGame, level: Level) {
  const to: Level = level === 2 && !TOP_GAMES.includes(game) ? 1 : level;
  if (levelOf(game) === to) return;
  kept.on[game] = to > 0;
  kept.top[game] = to === 2;
  changed();
}
/** The next one up, and round again: off, hard, impossible (where there is one), off */
export const nextLevel = (game: HardGame): Level => (((levelOf(game) + 1) % (TOP_GAMES.includes(game) ? 3 : 2)) as Level);

/** How many times you've beaten it */
export const hardWins = (game: HardGame) => kept.beat[game];
/** You have, again. (True: for the first time) */
export function beatHard(game: HardGame): boolean {
  kept.beat[game]++;
  changed();
  return kept.beat[game] === 1;
}

/** How many times you've beaten the impossible one */
export const topWins = (game: HardGame) => kept.topBeat[game];
/** You have, again. (True: for the first time) */
export function beatTop(game: HardGame): boolean {
  kept.topBeat[game]++;
  changed();
  return kept.topBeat[game] === 1;
}
