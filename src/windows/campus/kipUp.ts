/* kipUp — up off your back in one go: knees to the chest and back onto the
   shoulders, hands flat by your ears, then the legs thrown up and over, a
   push, and for a fifth of a second there's none of you on the ground. You
   come down on your feet, low, and stand.

   As numbers against the clock: how far back you're tipped, how high your
   hips are and how far along, where the feet are from them (which way, and how
   far: the legs are solved to reach, runner.ts poseKip, and once they're down
   they stay where they came down), and the arms. A curve goes through them all, so
   nothing starts or stops dead. thrown.ts says when. */

/** From lying to stood (s), and how much longer it is if you've to roll over first */
export const KIP = 0.95;
export const ROLL = 0.27;
/** When the legs go, and when the feet come down (s) */
export const WHIP = 0.27;
export const FEET = 0.6;
/** How far along the ground it takes you, the way your feet were pointing (m) */
export const ALONG = 0.42;
/** An ankle over the ground, stood on it (m) */
const ANKLE = 0.09;

const D = Math.PI / 180;

/** t; tipped (° about the hips, − is back); hips up (m); so much of the way along; and along besides (m); the feet: which way
    from the hips (° from straight down, round by the front) and how far (m); the arms: up in front, out, elbow; back; neck */
const KEYS = [
  [0, -90, 0.17, 0, 0, 87, 0.84, -0.35, 0.6, -0.3, 0, 0],
  [0.09, -108, 0.22, 0, -0.04, 128, 0.62, -1.9, 0.5, -1.5, 0.3, 0.25],
  [0.19, -136, 0.38, 0, -0.12, 208, 0.6, -2.7, 0.3, -1.9, 0.45, 0.4],
  [0.27, -134, 0.45, 0.02, -0.1, 196, 0.74, -2.75, 0.3, -1.8, 0.3, 0.25],
  [0.37, -104, 0.62, 0.26, 0, 122, 0.85, -2.9, 0.3, -0.6, -0.2, 0],
  [0.49, -58, 0.76, 0.68, 0, 42, 0.7, -2.3, 0.4, -0.5, -0.35, 0.25],
  [FEET, -22, 0.63, 0.93, 0, 0, 0, -1.45, 0.45, -0.5, -0.05, 0.15],
  [0.71, 6, 0.56, 1.01, 0, 0, 0, -0.95, 0.5, -0.75, 0.4, -0.25],
  [KIP, 0, 0.95, 1, 0, 0, 0, -0.1, 0.2, -0.25, 0, 0],
];
// (where the feet are as they come down, from where they'll be stood: the curve's to meet it)
{
  const at = KEYS.find((k) => k[0] === FEET)!;
  const [ahead, below] = [ALONG * (1 - at[3]), at[2] - ANKLE];
  at[5] = Math.atan2(ahead, below) / D;
  at[6] = Math.hypot(ahead, below);
  for (const k of KEYS) if (k[0] > FEET) [k[5], k[6]] = [0, k[2] - ANKLE];
}

/** One of them at `t`: a smooth curve through the keys, flat at either end */
function at(c: number, t: number): number {
  if (t <= 0) return KEYS[0][c];
  const last = KEYS.length - 1;
  if (t >= KEYS[last][0]) return KEYS[last][c];
  let i = 0;
  while (t > KEYS[i + 1][0]) i++;
  const slope = (j: number) => {
    if (j <= 0 || j >= last) return 0;
    const [a, b, d] = [KEYS[j - 1], KEYS[j], KEYS[j + 1]];
    const [s0, s1] = [(b[c] - a[c]) / (b[0] - a[0]), (d[c] - b[c]) / (d[0] - b[0])];
    // (over the top of a rise and it's level there, so the curve never goes past what's written)
    return s0 * s1 <= 0 ? 0 : (2 * s0 * s1) / (s0 + s1);
  };
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  const h = b[0] - a[0];
  const k = (t - a[0]) / h;
  const [m0, m1] = [slope(i) * h, slope(i + 1) * h];
  const [k2, k3] = [k * k, k * k * k];
  return (2 * k3 - 3 * k2 + 1) * a[c] + (k3 - 2 * k2 + k) * m0 + (-2 * k3 + 3 * k2) * b[c] + (k3 - k2) * m1;
}

const ease = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export type Kipping = {
  /** tipped (rad), the hips over the ground (m), how much of the way along, and besides (m) */
  tilt: number;
  hips: number;
  way: number;
  along: number;
  /** the ankles from the hips: ahead and below (m); whether they're down */
  ahead: number;
  below: number;
  stood: boolean;
  arm: number;
  out: number;
  elbow: number;
  /** how much the arms are held in to roll over (1 … 0), and which of them (left, right) up past the head */
  tucked: number;
  high: [boolean, boolean];
  spine: number;
  neck: number;
  /** how much the hands are flat on the ground, by where the ears were */
  hands: number;
};

/** Rolling over first, the arms are in line with the rest of you, down your sides or up past your head, whichever's nearer how
    each of them lay (up in front, out, elbow): out to the side, or in under your chest, they'd go round through the ground */
export const ROLLED = [
  [0, 0.06, -0.12],
  [-3, 0.12, -0.25],
];

/** You, `t` seconds into it, going `far` metres along altogether */
export function kipAt(t: number, far = ALONG, tucked = 0, high: [boolean, boolean] = [false, false]): Kipping {
  const hips = at(2, t);
  const way = at(3, t);
  const along = at(4, t);
  const stood = t >= FEET;
  const [a, r] = [at(5, t) * D, at(6, t)];
  return {
    tilt: at(1, t) * D,
    hips,
    way,
    along,
    ahead: stood ? far * (1 - way) - along : Math.sin(a) * r,
    below: stood ? hips - ANKLE : Math.cos(a) * r,
    stood,
    arm: at(7, t),
    out: at(8, t),
    elbow: at(9, t),
    tucked,
    high,
    spine: at(10, t),
    neck: at(11, t),
    hands: ease(0.07, 0.17, t) * (1 - ease(0.35, 0.44, t)),
  };
}
