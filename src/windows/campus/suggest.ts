/* suggest — the quality a machine starts on, before anyone's picked one.

   Two things decide it. What the machine says it is: its graphics card's
   name, whether it's a phone, how much memory it owns up to. And then how
   it actually does: if the campus runs slowly for long enough at what was
   suggested, a step down is tried, and kept (for later visits too) if the
   frames come faster for it. It never goes up by itself: with the screen's
   own refresh as the ceiling there's no telling from the frames how much is
   being held back.

   None of what's read here leaves the page or is kept: only the quality it
   comes to is saved, with the rest of the settings (graphics.ts). */

import type { Quality } from './graphics';

/** The qualities, from the least to the most */
export const QUALITY_ORDER: readonly Quality[] = ['low', 'balanced', 'high', 'ultra', 'uber'];

/** The next quality down, or null from the lowest */
export const lower = (q: Quality): Quality | null => QUALITY_ORDER[QUALITY_ORDER.indexOf(q) - 1] ?? null;

/** The lesser of two qualities */
export const lesser = (a: Quality, b: Quality): Quality => (QUALITY_ORDER.indexOf(a) <= QUALITY_ORDER.indexOf(b) ? a : b);

/** What a machine says of itself */
export type Machine = {
  /** its graphics card as the browser names it ('' where it won't say) */
  gpu: string;
  /** a touch screen's the main way in: a phone or a tablet */
  coarse: boolean;
  /** gigabytes of memory, as far as the browser lets on (0: it doesn't) */
  memory: number;
};

/** Drawn by the processor, with no graphics card at all */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/;
/** Graphics built into a processor, and a phone's */
const MODEST = /intel|iris|uhd|hd graphics|mali|adreno|powervr|videocore/;

/** The quality to start a machine on. Never more than High, which is what
    everybody started on before: how the strongest cards do on Ultra hasn't
    been measured on any but one, and Ultra is there to be picked. */
export function suggestFor(m: Machine): Quality {
  const gpu = m.gpu.toLowerCase();
  if (SOFTWARE.test(gpu)) return 'low';
  if (m.coarse) return m.memory > 0 && m.memory <= 3 ? 'low' : 'balanced';
  // (Intel's own cards, the Arc, aren't the graphics built into its processors)
  if (MODEST.test(gpu) && !/\barc\b/.test(gpu)) return 'balanced';
  return 'high';
}

/** This machine, as the browser describes it */
export function thisMachine(): Machine {
  const none: Machine = { gpu: '', coarse: false, memory: 0 };
  if (typeof window === 'undefined' || typeof document === 'undefined') return none;
  let gpu = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    const named = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && named) gpu = String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL) ?? '');
    // (a page can only have so many of these: hand this one straight back)
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    /* no WebGL to ask: nothing known */
  }
  return {
    gpu,
    coarse: typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches,
    memory: Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 0,
  };
}

let suggested: Quality | null = null;
/** What's suggested for this machine by what it says of itself (worked out once a visit) */
export function suggestedHere(): Quality {
  return (suggested ??= suggestFor(thisMachine()));
}

/** Frames a second below which the campus counts as running slowly */
export const SLOW_FPS = 40;

/** What the watch says of a frame: nothing; come down a quality; that helped,
    stay down; or it didn't, go back up and leave it be */
export type Step = 'none' | 'down' | 'keep' | 'back';

/** Told how long each frame took (seconds), says when to try a lower
    quality and whether it helped.

    'down' comes once the campus has run under `floor` frames a second over
    `need` stretches of `span` seconds running, after `warm` seconds to
    settle. The next stretch, at the lower quality, is the test: `gain` times
    the frames or more and it's 'keep', and the watch goes on from there;
    less and it's 'back', and the watch is over for the visit. A screen that
    only shows 30 frames a second, a phone saving its battery, a browser
    saving energy: all of them look slow, and no quality makes them faster.

    A frame that took a second or more isn't slowness but a pause (a hidden
    tab coming back): the stretch starts again. */
export function stepWatch(floor = SLOW_FPS, warm = 6, span = 10, need = 2, gain = 1.15): (dt: number) => Step {
  let settle = warm;
  let time = 0;
  let frames = 0;
  let slow = 0;
  /** the rate it was running at when a lower quality was tried (0: none's being tried) */
  let before = 0;
  let over = false;
  return (dt) => {
    if (over) return 'none';
    if (!(dt > 0) || dt >= 1) {
      time = 0;
      frames = 0;
      return 'none';
    }
    if (settle > 0) {
      settle -= dt;
      return 'none';
    }
    time += dt;
    frames++;
    if (time < span) return 'none';
    const rate = frames / time;
    time = 0;
    frames = 0;
    if (before > 0) {
      const helped = rate >= before * gain;
      before = 0;
      slow = 0;
      over = !helped;
      return helped ? 'keep' : 'back';
    }
    slow = rate < floor ? slow + 1 : 0;
    if (slow < need) return 'none';
    // down a step: what comes next gets its own time to settle
    before = rate;
    settle = warm;
    return 'down';
  };
}
