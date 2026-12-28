/* octagonJudge — three people at the side of the cage with a card each. A round's scored on what landed and what it did: whoever won it
   gets ten, and the other nine, or eight if they were put down or never in it. They're honest, but they don't sit in the same seat: each
   of them likes something a bit more than the others do, and sees it a bit differently. */

/** What somebody's done with a round */
export type Work = {
  /** what they've done to the head, the body and the legs (points of it) */
  head: number;
  body: number;
  legs: number;
  /** how many got there, how many times the other one went down, and was left on bad legs */
  landed: number;
  downs: number;
  rocked: number;
};
export const work = (): Work => ({ head: 0, body: 0, legs: 0, landed: 0, downs: 0, rocked: 0 });

/** What each of them has an eye for */
const EYES: { head: number; body: number; legs: number; landed: number }[] = [
  { head: 1.05, body: 0.95, legs: 0.85, landed: 0.7 },
  { head: 0.95, body: 1.1, legs: 1, landed: 0.9 },
  { head: 1, body: 1, legs: 0.75, landed: 1.2 },
];
export const JUDGES = EYES.length;

const worth = (w: Work, eye: (typeof EYES)[number]) => w.head * eye.head + w.body * eye.body + w.legs * eye.legs + w.landed * eye.landed + w.downs * 28 + w.rocked * 9;

/** Judge `j`'s card for the round: [yours, theirs]. `luck` −1 … 1: how they happened to see it */
export function scored(j: number, yours: Work, theirs: Work, luck = 0): [number, number] {
  const eye = EYES[j % EYES.length];
  const [a, b] = [worth(yours, eye) * (1 + 0.05 * luck) + 0.5, worth(theirs, eye) * (1 - 0.05 * luck) + 0.5];
  const lead = (a - b) / (a + b);
  // (nothing in it at all: they can't split them)
  if (Math.abs(lead) < 0.004) return [10, 10];
  const net = yours.downs - theirs.downs;
  const loser = Math.abs(lead) > 0.5 || (net !== 0 && Math.sign(net) === Math.sign(lead)) ? 8 : 9;
  return lead > 0 ? [10, loser] : [loser, 10];
}

/** Whoever's got it on more of the cards (0 you, 1 them, null: it's a draw) */
export function decided(cards: readonly (readonly [number, number])[][]): 0 | 1 | null {
  let [a, b] = [0, 0];
  for (const c of cards) {
    const sum = c.reduce((n, [y, t]) => n + y - t, 0);
    if (sum > 0) a++;
    else if (sum < 0) b++;
  }
  return a > b ? 0 : b > a ? 1 : null;
}
