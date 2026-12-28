/* rising — whether the campus is still going up (InTurn.tsx), or being got ready for its first frame
   (Effects.tsx): there's nothing drawn till it's done, and the loading screen stays where it is. */

const waiting = new Set<object>();

export const rising = () => waiting.size > 0;
/** Not till `who` says so */
export const hold = (who: object) => void waiting.add(who);
export const release = (who: object) => void waiting.delete(who);
/** Whether there's anybody but `who` still to be waited for */
export const risingBut = (who: object) => waiting.size > (waiting.has(who) ? 1 : 0);
