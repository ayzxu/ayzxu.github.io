/* holes — where the ground isn't, for whatever draws it (craters.ts puts them
   there). On its own, with nothing it needs: the ground's drawn without the
   whole of what makes a hole in it being there first. */

/** The most there are at once */
export const MOST = 8;
/** How many there are, and each one's middle and how wide (x, z, r, –) */
export const HOLES = { n: { value: 0 }, at: { value: new Float32Array(MOST * 4) } };
