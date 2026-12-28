/* OctagonHud — what's on the screen at a fight. */

export type FightHudProps = {
  /** the same again, on to the next of them, or out of the cage */
  onAgain: () => void;
  onNext: () => void;
  onLeave: () => void;
  /** give the cursor back, for the buttons at the end */
  onOver: () => void;
};
export function OctagonHud(_: FightHudProps) {
  return null;
}
