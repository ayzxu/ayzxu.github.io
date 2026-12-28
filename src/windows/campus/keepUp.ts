/* keepUp — as sharp as it can be and still keep up.

   What a frame costs the graphics card is mostly how many pixels there are to
   it, and that's the one thing that can be changed from one moment to the
   next with nothing else in the picture any different. So the frames are timed,
   and when they're coming slower than they should the scene's drawn a bit
   smaller (and put back up to size, sharpened, as the last thing that's done to it:
   Effects.tsx); and when they've been coming easily for a while, a bit bigger again, to
   see. If that was too much it's put back, and left longer before it's tried again.

   Smaller doesn't always help. A screen that only shows thirty a second, a phone that's
   saving its battery, a page that's busy with something else: then it's back to how it
   was, and left alone. (suggest.ts is what comes down a whole quality, when this isn't enough.)

   Plain numbers, a frame at a time. */

/** How much smaller than the canvas the scene's being drawn just now (1: it isn't). For whatever has to know how many
    pixels there are to something: points of light, flakes of snow. And `spent`: there's no more to be had that way */
export const drawnAt = { scale: 1, spent: true };

/** So many seconds of frames to a reading; and so long let go by first, after anything's changed (s) */
const SPAN = 0.7;
const SETTLE = 0.35;
/** A frame that long isn't a slow one, it's a stop: something loading, or a tab come back to (s). Unless it's this many of
    them running: then that's how slow it is, and it's who needs it most */
const STOP = 0.25;
const RUNNING = 4;
/** This much over time and it's slow; and this much under it, there's plenty in hand */
const LATE = 1.09;
const EASY = 0.72;
/** Easily for this long, and it's worth trying more (s): twice as long each time that turns out not so, up to this */
const PATIENCE = 6;
const LONGEST = 90;
/** It's not the pixels, then: not tried again for this long (s) */
const REST = 120;
/** It goes by twentieths */
const snap = (k: number) => Math.round(k * 20) / 20;

export type Keeper = {
  /** what to draw it at */
  readonly scale: number;
  /** there's no more to be had this way: it's as small as it goes, or it made no odds */
  readonly spent: boolean;
  /** a frame's gone by, that took `dt` (s); true if the scale's changed */
  frame(dt: number): boolean;
};

/** `target` frames a second, and never smaller than `least` */
export function keeper(start = 1, least = 0.6, target = 60, warm = 3): Keeper {
  const want = 1 / target;
  let scale = Math.min(1, Math.max(least, snap(start)));
  let settle = warm;
  let stops = 0;
  let times: number[] = [];
  let sum = 0;
  let calm = 0;
  let rest = 0;
  let patience = PATIENCE;
  /** what it was at before a step up that's on trial */
  let from = 0;
  /** how long a frame took before the first step down of so many, and what it was at then; and it's been settled whether that was any use */
  let before = 0;
  let first = 1;
  let steps = 0;
  let judged = false;
  const to = (k: number) => {
    const was = scale;
    scale = Math.min(1, Math.max(least, snap(k)));
    settle = SETTLE;
    return scale !== was;
  };
  return {
    get scale() {
      return scale;
    },
    get spent() {
      return rest > 0 || scale <= least + 1e-6;
    },
    frame(dt) {
      stops = dt > STOP ? stops + 1 : 0;
      if (!(dt > 0) || (stops && stops < RUNNING)) {
        times = [];
        sum = 0;
        settle = Math.max(settle, SETTLE);
        return false;
      }
      if (settle > 0) {
        settle -= dt;
        return false;
      }
      times.push(dt);
      sum += dt;
      if (sum < SPAN || times.length < (stops ? 3 : 6)) return false;
      // (but for the slowest tenth of them: a hitch now and then's not the pixels either)
      times.sort((a, b) => a - b);
      const kept = times.slice(0, times.length - Math.max(1, Math.round(times.length / 10)));
      const each = kept.reduce((a, b) => a + b, 0) / kept.length;
      const span = sum;
      times = [];
      sum = 0;
      if (rest > 0) {
        rest -= span;
        return false;
      }
      if (each > want * LATE) {
        calm = 0;
        if (from) {
          // that was too much
          const back = from;
          from = 0;
          patience = Math.min(LONGEST, patience * 2);
          return to(back);
        }
        const bottom = scale <= least + 1e-6;
        // (against how it was to begin with: two of them, or as far as there is to go, and no odds to speak of)
        if (steps && !judged && (steps >= 2 || bottom)) {
          if (each > before * 0.92) {
            steps = 0;
            rest = REST;
            return to(first);
          }
          judged = true;
        }
        if (bottom) return false;
        if (!steps) [before, first] = [each, scale];
        steps++;
        return to(Math.min(scale - 0.05, scale * Math.max(0.75, Math.sqrt((want * 0.95) / each))));
      }
      steps = 0;
      judged = false;
      if (from) {
        from = 0;
        patience = PATIENCE;
      }
      if (scale >= 1) return false;
      calm += span;
      const easy = each < want * EASY;
      if (calm < (easy ? 1.4 : patience)) return false;
      calm = 0;
      from = scale;
      return to(scale + (easy ? 0.15 : 0.1));
    },
  };
}

/* What each quality came to here, for the next visit to start from */
const KEY = 'andyos-campus-pace-v1';
export function keptScale(quality: string): number {
  try {
    const v = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>)[quality];
    return typeof v === 'number' && v > 0 && v <= 1 ? v : 1;
  } catch {
    return 1;
  }
}
export function keepScale(quality: string, scale: number) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as object), [quality]: scale }));
  } catch {
    /* (private mode: only for now, then) */
  }
}
