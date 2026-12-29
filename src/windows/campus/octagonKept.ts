/* octagonKept — whether what the keys do is up on the screen (OctagonKeys.tsx): it is, till it's put away, and it's remembered. */

const KEPT = 'andyos-campus-fight-keys-v2';
const listeners = new Set<() => void>();
let shown = (() => {
  try {
    return localStorage.getItem(KEPT) !== 'no';
  } catch {
    return true;
  }
})();
export function swapKeys() {
  shown = !shown;
  try {
    localStorage.setItem(KEPT, shown ? 'yes' : 'no');
  } catch {
    // (not allowed: it's only for this visit)
  }
  listeners.forEach((f) => f());
}
export const subscribeKeys = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const keysShown = () => shown;
