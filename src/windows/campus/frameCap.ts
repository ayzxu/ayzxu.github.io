/* frameCap — no more frames a second than you've asked for.

   The browser offers a frame every time the screen's ready for one; with a
   cap on, those that come too soon are let go by. Which ones is worked out
   from when the next is due, not from how long it's been since the last:
   a 60 cap on a 144 Hz screen comes out at 60, not at the 48 that every
   third frame would be. */

/** Frames a second at most (0: as many as the screen shows) */
export const FPS_CAPS = [0, 30, 60, 90, 120] as const;
export type FpsCap = (typeof FPS_CAPS)[number];
export const FPS_CAP_LABEL: Record<`${FpsCap}`, string> = { 0: 'Off', 30: '30', 60: '60', 90: '90', 120: '120' };

/** Frames a second while there's another window in front of it: it still goes on, and it's still there to be seen round the
    edges, but it's not what anybody's looking at, and what they are has the use of the machine */
export const BEHIND = 24;
/** What it's held to: what's been asked for, and no more than that with something in front (0: as many as the screen shows) */
export const capFor = (asked: number, behind: boolean) => (!behind ? asked : asked > 0 ? Math.min(asked, BEHIND) : BEHIND);

/** Told the time (ms) at each frame that's offered, whether to draw it */
export function pacer(cap: number): (now: number) => boolean {
  const every = 1000 / cap;
  // (a frame's never offered at quite the moment it's due: this near will do,
  // or a 60 cap on a 60 Hz screen would drop one every so often)
  const near = Math.min(2.5, every * 0.25);
  let due = -Infinity;
  return (now) => {
    if (now < due - near) return false;
    // (behind, after a slow frame or a hidden tab: from here on, no catching up)
    due = now - due > every ? now + every : due + every;
    return true;
  };
}
