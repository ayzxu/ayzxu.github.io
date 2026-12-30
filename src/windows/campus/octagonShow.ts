/* octagonShow — where the cameras are at a fight. It's filmed as a fight on television is: in over the lawn to begin with,
   each of them as they come in, nose to nose; then for the fighting itself one camera, side on, that keeps you on the left and
   them on the right and goes round with the two of them; down by whoever's down while they're counted; and at the end of it the end of it
   again, slowly, from the other side and from the floor.

   While they're fighting there are no cuts. The keys go by the picture (right's right), so the picture never turns
   quicker than you can turn with it: if the two of you change sides, the camera comes round after you
   and the keys come round with it.

   Everything's worked out in the cage's own frame (octagon.ts), y up from the canvas. */

import { arena } from './arena';
import { damp, ease } from './courtCam';
import { CAGE, HALF_SIDE, toWorld, unseen } from './octagon';
import { drawn, seen } from './octagonDrawn';
import { REVEAL } from './octagonGame';
import { hardness } from './octagonRules';
import { changed, facingCam, fight, other, since, type Fighter, type Who } from './octagonState';
import { sim } from './sim';

export type View =
  /** in over the lawn; each of them on the way in; nose to nose */
  | 'sweep'
  | 'them'
  | 'you'
  | 'nose'
  /** the fight */
  | 'round'
  /** down by whoever's down; between rounds; the fall that ends it, and whoever's glad of it; their arm held up */
  | 'floor'
  | 'corner'
  | 'fall'
  | 'glad'
  | 'arm'
  /** the end again: from the other side, and from the canvas */
  | 'again back'
  | 'again low';

export type P3 = [number, number, number];
export type Shot = { at: P3; look: P3; fov: number };

/** What's on now, for whatever's written over it */
export const show = { view: 'sweep' as View, /** seconds it's been up */ t: 0, /** the fight's from behind your shoulder, not from the side */ shoulder: false, /** how much of the foot of the picture, and of the top, has something written over it (0 … 1): OctagonHud.tsx measures it */ foot: 0.2, top: 0.12 };

/** The fight's own camera: its angle of view (°), and half of what it shows from top to bottom at the nearest it comes (m) */
export const FOV = 36;
const TAN = Math.tan((FOV * Math.PI) / 360);
export const TIGHT = 1.1;
/** Head to foot, with a bit over (m) */
const TALL = 1.86;
/** …or as near as leaves the whole of them clear of what's written along the top and the foot of it */
/** (their shins can go down behind it: there's nothing in the middle but the clock) */
const underfoot = () => 0.6 * clamp(show.foot, 0, 0.4);
export const tightest = () => Math.max(TIGHT, TALL / 2 / (1 - underfoot() - clamp(show.top, 0, 0.24)));
/** …the most of its width anybody's to be out to, so there's always some room either side of them */
const EDGE = 0.84;
/** half as wide as somebody with their arms about them (m) */
const BODY = 0.42;
/** How far round the two of them can get before it really goes after them (rad), and the quickest it goes (rad/s) */
const LAZY = 0.2;
const SWING = 1.25;
/** How far off square on to them it'll stay, if it's to have the College behind them (rad) */
const LEANS = 0.38;
/** No further out than the edge of the walkway, if it can be helped (m): past that there's the steps, and people. Closer in it's a
    wider picture, up to so wide */
const OUT = CAGE.apothem + CAGE.walk - 0.25;
const WIDE = Math.tan((60 * Math.PI) / 360);

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const mixed = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const between = (a: Shot, b: Shot, k: number): Shot => ({ at: mixed(a.at, b.at, k), look: mixed(a.look, b.look, k), fov: lerp(a.fov, b.fov, k) });

/** Reduced motion: nothing shakes, lurches or drifts, and it's only the replay that's slowed */
let still = false;
export const setFightStill = (on: boolean) => void (still = on);
/** From the side, or from behind your shoulder */
export function swapFightView() {
  show.shoulder = !show.shoulder;
}

/* --- The camera on the fight ------------------------------------------------------------------- */

const eye = {
  /** which way it's looking from (0: with the College behind them), and how fast that's changing */
  a: 0,
  av: 0,
  /** the middle of the two of them, and how far off it is (m) */
  x: 0,
  z: 0,
  far: TIGHT / TAN,
  v: [0, 0, 0],
  /** how much of it's from behind your shoulder; and the way you're looking, from there */
  w: 0,
  b: 0,
  bv: [0],
  t: 0,
};

/** The way it'd look from to have you on the left and them on the right */
const sideOn = (dx: number, dz: number) => Math.atan2(-dz, dx);
/** …and to be looking over your shoulder at them */
const behindYou = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** Where somebody is: off their feet, the middle of them as they've been drawn, wherever that's ended up */
function spot(f: Fighter): [number, number] {
  const d = drawn[f.who];
  if (seen.on && d.down) return [(d.head[0] + d.hips[0]) / 2, (d.head[2] + d.hips[2]) / 2];
  return f.lay && (f.act === 'down' || f.act === 'out' || f.act === 'folded') ? [f.lay.x, f.lay.z] : [f.x, f.z];
}
/** …and whoever's down, followed without a jolt as they go over */
const fallen = { x: 0, z: 0, v: [0, 0] };

/** How far off it's to be, looking from `a` at their middle, for the both of them to be in it: the nearer of them's the bigger */
export function farFor(you: readonly [number, number], them: readonly [number, number], a: number, aspect: number): number {
  const [mx, mz] = [(you[0] + them[0]) / 2, (you[1] + them[1]) / 2];
  const [s, c] = [Math.sin(a), Math.cos(a)];
  let far = 0;
  const near = tightest() / TAN;
  for (const [x, z] of [you, them]) {
    const across = Math.abs((x - mx) * c - (z - mz) * s) + BODY;
    const nearer = (x - mx) * s + (z - mz) * c;
    far = Math.max(far, across / (EDGE * TAN * aspect) + nearer, near + nearer);
  }
  return far;
}

function stepEye(dt: number, you: Fighter, them: Fighter, aspect: number, fresh: boolean) {
  const [p, q] = [spot(you), spot(them)];
  const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
  const apart = Math.hypot(dx, dz);
  const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  // (right on top of one another there's no saying which side anyone's on: as it was)
  const to = apart > 0.35 ? sideOn(dx, dz) : eye.a;
  const over = apart > 0.35 ? behindYou(dx, dz) : eye.b;
  if (fresh) {
    Object.assign(eye, { a: to, av: 0, x: mx, z: mz, far: farFor(p, q, to, aspect), v: [0, 0, 0], w: show.shoulder ? 1 : 0, b: over, bv: [0], t: 0 });
    return;
  }
  eye.t += dt;
  // (with the College behind them, or as near as makes no odds: not once they've gone right round, or it'd not know which way)
  const lean = LEANS * clamp((2.6 - Math.abs(to)) / 0.8, 0, 1);
  let off = wrap(to - clamp(to, -lean, lean) - eye.a);
  // (right round the other side: on the way it was already going, and not to and fro)
  if (Math.abs(off) > 2.5 && Math.abs(eye.av) > 0.05 && off * eye.av < 0) off += Math.PI * 2 * Math.sign(eye.av);
  const swing = clamp(off * 0.4 + Math.sign(off) * Math.max(0, Math.abs(off) - LAZY) * 1.7, -SWING, SWING);
  eye.av += (swing - eye.av) * (1 - Math.exp(-dt * 3.2));
  eye.a = wrap(eye.a + eye.av * dt);
  eye.x = damp(eye.x, mx, eye.v, 0, 5.5, dt);
  eye.z = damp(eye.z, mz, eye.v, 1, 5.5, dt);
  const far = farFor(p, q, eye.a, aspect);
  // (back in good time as they part, and in again without any hurry)
  eye.far = damp(eye.far, far, eye.v, 2, far > eye.far ? 9 : 3.4, dt);
  eye.w += clamp((show.shoulder ? 1 : 0) - eye.w, -dt / 0.55, dt / 0.55);
  eye.b = wrap(eye.b + damp(0, wrap(over - eye.b), eye.bv, 0, 7, dt));
}

/** How far it is from (x, z) out to the edge of the walkway, going the way `a` looks from */
function toEdge(x: number, z: number, a: number): number {
  let far = Infinity;
  for (let k = 0; k < 8; k++) {
    const [nx, nz] = [Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)];
    const by = nx * Math.sin(a) + nz * Math.cos(a);
    if (by > 0.05) far = Math.min(far, (OUT - x * nx - z * nz) / by);
  }
  return far;
}

/** The picture it takes */
export function fightShot(): Shot {
  const { a, x, z, far } = eye;
  const half = far * TAN;
  // (a hand on it: never quite still)
  const sway = still ? 0 : 0.012;
  const [n1, n2] = [Math.sin(eye.t * 0.83) + 0.5 * Math.sin(eye.t * 1.9 + 1), Math.sin(eye.t * 0.61 + 2) + 0.5 * Math.sin(eye.t * 1.43)];
  // (their feet just clear of the names and the bars, however far off it is: the nearer of the two's are the lowest)
  const high = 1.08 + 0.16 * (half - TIGHT) + n2 * sway * 0.6;
  const foot = 1 - 2 * underfoot() - 0.03;
  const [you, them] = fight.fighters;
  const [p, q] = [spot(you), spot(them)];
  const nearer = Math.abs((p[0] - q[0]) * Math.sin(a) + (p[1] - q[1]) * Math.cos(a)) / 2;
  // (in as far as the walkway goes, and the picture as much wider as it's nearer)
  const wide = TAN * (far - nearer);
  const off = clamp(toEdge(x, z, a), nearer + wide / WIDE, far);
  const tan = wide / (off - nearer);
  const down = Math.atan2(high, off - nearer - 0.15) - Math.atan(foot * tan);
  const side: Shot = {
    at: [x + Math.sin(a) * off + n1 * sway, high, z + Math.cos(a) * off],
    look: [x, high - Math.tan(down) * off, z],
    fov: (Math.atan(tan) * 360) / Math.PI,
  };
  if (eye.w <= 0) return side;
  const [s, c] = [Math.sin(eye.b), Math.cos(eye.b)];
  const apart = Math.hypot(them.x - you.x, them.z - you.z);
  // (behind you and out past your right shoulder: them beside you in it, not behind you)
  const over: Shot = {
    at: [you.x + s * 1.75 + c * 0.72, 1.78, you.z + c * 1.75 - s * 0.72],
    look: [you.x - s * Math.max(1, apart) + c * 0.12, 1.02, you.z - c * Math.max(1, apart) - s * 0.12],
    fov: 50,
  };
  return between(side, over, ease(eye.w));
}

/** The way the picture's taken from, for the keys: it goes with whichever of the two it is */
const lookingFrom = () => wrap(eye.a + wrap(eye.b - eye.a) * ease(eye.w));

/* --- Everything else --------------------------------------------------------------------------- */

/** Where to look, from `high` up, for the floor `far` off to be `foot` of the way up the picture (and it's that far off it's looking) */
const aimed = (high: number, far: number, foot: number, fov: number) => high - Math.tan(Math.atan2(high, far) - Math.atan((1 - 2 * foot) * Math.tan((fov * Math.PI) / 360))) * far;

/** The last few seconds as they went, so the end of it can be found again */
type Then = { at: number; p: [number, number, number, number] };
const kept: Then[] = [];
const KEEP = 18;
/** Where the two of them were at `at` (the fight's clock): yours, and theirs */
function then(at: number): [number, number, number, number] {
  let k = kept.length - 1;
  while (k > 0 && kept[k].at > at) k--;
  const a = kept[k];
  const b = kept[k + 1];
  if (!a) return [fight.fighters[0].x, fight.fighters[0].z, fight.fighters[1].x, fight.fighters[1].z];
  if (!b || b.at <= a.at) return a.p;
  const u = clamp((at - a.at) / (b.at - a.at), 0, 1);
  return a.p.map((v, i) => lerp(v, b.p[i], u)) as Then['p'];
}

/** Which of them it was that was put down */
const beaten = (): Who => {
  if (fight.winner !== null) return other(fight.winner);
  return fight.fighters[1].act === 'down' || fight.fighters[1].act === 'out' ? 1 : 0;
};

/** The picture for any of them that isn't the fight's own. `t`: seconds since the cut to it */
export function shotFor(view: View, t: number, aspect: number): Shot {
  const [you, them] = fight.fighters;
  /** a narrower window's to be stood further back for */
  const room = clamp(1.6 / aspect, 0.9, 1.7);
  /** somebody, from in front of them and a bit to the side */
  const facing = (f: Fighter, far: number, y: number, aim: number, aside: number, fov: number): Shot => {
    const [x, z] = spot(f);
    const a = f.yaw + aside;
    return { at: [x + Math.sin(a) * far * room, y, z + Math.cos(a) * far * room], look: [x, aim, z], fov };
  };
  switch (view) {
    case 'sweep': {
      // down out of the evening over everybody's heads, the College behind it all
      const k = ease(t / 3.4);
      const a = lerp(-0.62, 0.06, k);
      const r = lerp(25, 10.5, k);
      return { at: [Math.sin(a) * r, lerp(10.5, 2.6, k), Math.cos(a) * r], look: [0, lerp(1.8, -0.2, k), 0], fov: lerp(52, 40, k) };
    }
    case 'them':
      return facing(them, 2.9 - 0.12 * Math.min(4, t), 1.12, 1.36, 0.42, 36);
    case 'you':
      return facing(you, 2.9 - 0.12 * Math.min(4, t), 1.12, 1.36, -0.42, 36);
    case 'nose': {
      // the two of them and nothing else: in on it slowly
      const [mx, mz] = [(you.x + them.x) / 2, (you.z + them.z) / 2];
      const a = sideOn(them.x - you.x, them.z - you.z);
      const wide = Math.max(1.5, Math.hypot(them.x - you.x, them.z - you.z) + 0.75);
      const tan = Math.tan((34 * Math.PI) / 360);
      const far = Math.max(wide / 2 / (tan * aspect), 0.62 / tan) * (1.12 - 0.05 * Math.min(3, t));
      return { at: [mx + Math.sin(a) * far, 1.42, mz + Math.cos(a) * far], look: [mx, 1.34, mz], fov: 34 };
    }
    case 'floor': {
      // down on the canvas by them, with whoever's counting stood over the both of you
      const down = fight.fighters[you.act === 'down' || you.act === 'rise' ? 0 : 1];
      const { x, z } = down.act === 'down' || down.act === 'rise' ? fallen : down;
      const { ref } = fight;
      const far = 2.55 * room;
      const a = eye.a + 0.16 * Math.sin(t * 0.3);
      // (in between the one lying there and the one counting, so there's some of each)
      const k = Math.hypot(ref.x - x, ref.z - z) < 3 ? 0.3 : 0;
      const [mx, mz] = [lerp(x, ref.x, k), lerp(z, ref.z, k)];
      return { at: [mx + Math.sin(a) * far, 0.62, mz + Math.cos(a) * far], look: [mx, aimed(0.62, far - 0.55, 0.09, 46), mz], fov: 46 };
    }
    case 'corner': {
      // the whole of it from up over the fence, and off to the right of the picture: the figures go on the left
      const a = 0.5 - 0.035 * t;
      const far = 9 * room;
      const over = 1.05 * aspect;
      return { at: [Math.sin(a) * far, 4.3, Math.cos(a) * far], look: [-Math.cos(a) * over, 0.4, Math.sin(a) * over], fov: 44 };
    }
    case 'fall': {
      // down with them, and the one who did it stood behind
      const l = beaten();
      const { x, z } = fallen;
      const [wx, wz] = spot(fight.fighters[other(l)]);
      const k = ease(t / 1.3);
      const far = lerp(3.3, 2.7, k) * room;
      // (a bit toward them: only a bit, if they've gone off to the far side of it)
      const u = Math.min(0.22, 0.4 / Math.max(0.1, Math.hypot(wx - x, wz - z)));
      const [mx, mz] = [lerp(x, wx, u), lerp(z, wz, u)];
      const high = lerp(1.05, 0.6, k);
      return { at: [mx + Math.sin(eye.a) * far, high, mz + Math.cos(eye.a) * far], look: [mx, aimed(high, far - 0.5, 0.09, 46), mz], fov: 46 };
    }
    case 'glad':
      return facing(fight.fighters[fight.winner ?? 0], 3.1 - 0.1 * Math.min(4, t), 1.02, 1.28, 0.3, 40);
    case 'arm': {
      // the three of them, square on; and once it's been said, over to whoever's won it, with room by them for how it went
      const k = ease((t - REVEAL - 0.4) / 1.1);
      const fov = 42;
      const far = lerp(4.1, 3.7, k) * room;
      const half = far * Math.tan((fov * Math.PI) / 360) * aspect;
      const w = fight.winner === null ? null : fight.fighters[fight.winner];
      const x = lerp((you.x + them.x) / 2, w ? w.x + (w.who ? -0.42 : 0.42) * half : half * 0.42, k);
      const z = w ? w.z : (you.z + them.z) / 2;
      return { at: [x + (still ? 0 : 0.25 * Math.sin(t * 0.3)), 1.15, z + far], look: [x, 1.12, z], fov };
    }
    case 'again back':
    case 'again low': {
      // as they were then, and not as they are now
      const [ax, az, bx, bz] = then(fight.replay.at);
      const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
      const s = sideOn(bx - ax, bz - az);
      const hit = beaten();
      if (view === 'again back') {
        // the other side of them from where it was seen the first time, and round behind the shoulder of whoever landed it
        const a = s + Math.PI + (hit ? 0.62 : -0.62);
        const far = 2.75 * room;
        return { at: [mx + Math.sin(a) * far, 1.5, mz + Math.cos(a) * far], look: [mx, 1.12, mz], fov: 40 };
      }
      const [hx, hz] = hit ? [bx, bz] : [ax, az];
      const a = s + (hit ? -0.5 : 0.5);
      const far = 2.5 * room;
      const [lx, lz] = [lerp(mx, hx, 0.45), lerp(mz, hz, 0.45)];
      return { at: [lx + Math.sin(a) * far, 0.42, lz + Math.cos(a) * far], look: [lx, 1.0, lz], fov: 46 };
    }
    case 'round':
      return fightShot();
  }
}

/** The end again: which camera, from when to when (s, either side of it), and how fast it's shown */
type Pass = { view: 'again back' | 'again low'; from: number; to: number };
export const PASSES: Pass[] = [
  { view: 'again back', from: -1.6, to: 0.5 },
  { view: 'again low', from: -0.5, to: 1 },
];
/** How fast it goes by, `u` seconds from the moment it landed: near enough stopped as it does */
export const againRate = (u: number) => {
  const near = Math.exp(-((u / 0.17) ** 2));
  return lerp(u < 0 ? 1 : 0.62, 0.2, near);
};
const again = { pass: 0, at: 0 };

/** What there is to see `t` seconds into each part of it */
function viewOf(t: number): View {
  switch (fight.phase) {
    case 'walkout':
      return t < 2.9 ? 'sweep' : t < 4.75 ? 'them' : 'you';
    case 'faceoff':
      return 'nose';
    case 'fight':
      return 'round';
    case 'count':
      return 'floor';
    case 'corner':
      return 'corner';
    case 'stopped':
      return t < 2.2 || fight.winner === null ? 'fall' : 'glad';
    case 'replay':
      return PASSES[Math.min(again.pass, PASSES.length - 1)].view;
    case 'result':
      return 'arm';
  }
}
/** From one straight into another without a cut (s): there's only ever one camera while they're at it */
const moves: Partial<Record<View, Partial<Record<View, number>>>> = {
  nose: { round: 1 },
  round: { floor: 0.9, fall: 0.8, nose: 0.9 },
  floor: { round: 0.9, fall: 0.6 },
};

/* --- Slow motion, and being knocked about ------------------------------------------------------- */

const slow = { rate: 1, hold: 0, back: 0, over: 0.45, mine: false };
/** Everything at `rate` for `hold` seconds, and back up to speed over `over` more */
function slowTo(rate: number, hold: number, over = 0.45) {
  if (still) return;
  Object.assign(slow, { rate, hold, back: 0, over, mine: true });
}
function stepSlow(dt: number) {
  if (!slow.mine) return;
  if (slow.hold > 0) {
    slow.hold -= dt;
    sim.rate = slow.rate;
    return;
  }
  slow.back += dt;
  const k = ease(slow.back / slow.over);
  sim.rate = lerp(slow.rate, 1, k);
  if (k >= 1) {
    sim.rate = 1;
    slow.mine = false;
  }
}

/** What's made of one by how hard it was, 0 … 3 (octagonRules.ts's `hardness`): how far the lens goes in at it, how much the picture jumps, and how long
    it's all but stopped for as it lands, at what rate, and getting going again (s) */
const FELT = { lens: [0, 0.05, 0.13, 0.24], jump: [0.03, 0.1, 0.3, 0.62], stop: [0, 0.02, 0.045, 0.08], rate: [1, 0.3, 0.18, 0.08], back: [0, 0.05, 0.1, 0.22] } as const;

const on = { going: false, fell: null as { at: number; who: Who } | null, phase: null as typeof fight.phase | null, t: 0, said: 0, from: null as Shot | null, over: 0, last: null as Shot | null, punch: 0, begun: -1 };

function react() {
  const { now, fresh } = since(on.said);
  on.said = now;
  for (const e of fresh) {
    const power = e.power ?? 0;
    if (e.kind === 'land' && e.landed === 'clean' && !still) {
      // (nothing at all for a touch; and the bigger it is the more everything stops for it, the lens goes in, and it jumps)
      const hard = hardness(power);
      on.punch = Math.max(on.punch, FELT.lens[hard]);
      arena.shake = Math.max(arena.shake, FELT.jump[hard]);
      if (FELT.stop[hard]) slowTo(FELT.rate[hard], FELT.stop[hard], FELT.back[hard]);
    } else if (e.kind === 'land' && e.landed === 'blocked' && power > 0.6 && !still) arena.shake = Math.max(arena.shake, 0.22 * power);
    else if (e.kind === 'rocked' && !still) {
      on.punch = 0.26;
      slowTo(0.14, 0.085, 0.5);
    } else if (e.kind === 'down') {
      on.fell = { at: e.at, who: e.on };
      slowTo(0.32, 0.6);
    } else if (e.kind === 'over' && e.how !== 'cards' && e.how !== 'draw') {
      // (counted out: what's worth seeing again's what put them there, not the ten)
      if (e.how === 'ko' && on.fell && on.fell.who === e.on && fight.replay.of - on.fell.at > 5) fight.replay.of = on.fell.at;
      else slowTo(0.26, 0.9);
    }
  }
}

/* --- The fence ----------------------------------------------------------------------------------- */

/** Whether panel k's between the lens and anything there is to look at: a line to each of `at` goes out through it */
export function inTheWay(k: number, lens: P3, at: readonly (readonly [number, number])[]): boolean {
  const a = (k * Math.PI) / 4;
  const [nx, nz] = [Math.sin(a), Math.cos(a)];
  const out = lens[0] * nx + lens[2] * nz - CAGE.apothem;
  if (out < -0.12) return false;
  for (const [x, z] of at) {
    const inside = x * nx + z * nz - CAGE.apothem;
    if (inside >= out) continue;
    const u = clamp(out / (out - inside), 0, 1);
    const [hx, hz] = [lens[0] + (x - lens[0]) * u, lens[2] + (z - lens[2]) * u];
    // (a post's width over, or there's half of one left standing in the picture)
    if (Math.abs(hx * nz - hz * nx) < HALF_SIDE + 0.3) return true;
  }
  return false;
}

function clearFence(dt: number, s: Shot, cut: boolean) {
  // everybody there is, and out to the edges of the picture where they are
  const [dx, dz] = [s.look[0] - s.at[0], s.look[2] - s.at[2]];
  const far = Math.hypot(dx, dz) || 1;
  const half = far * Math.tan((s.fov * Math.PI) / 360) * (arena.aspect || 1.6);
  const [rx, rz] = [-dz / far, dx / far];
  const at: [number, number][] = [...fight.fighters.map(spot), [s.look[0], s.look[2]]];
  for (const k of [-0.9, -0.45, 0.45, 0.9]) at.push([s.look[0] + rx * half * k, s.look[2] + rz * half * k]);
  // (from well outside, and up over it, the cage is what there is to see: it stays)
  const wide = show.view === 'sweep' || show.view === 'corner';
  for (let k = 0; k < 8; k++) {
    const to = !wide && inTheWay(k, s.at, at) ? 1 : 0;
    unseen[k] = cut ? to : unseen[k] + clamp(to - unseen[k], -dt * 2.6, dt * 5);
  }
}

/* --- Every frame --------------------------------------------------------------------------------- */

/** The cameras on by dt, in real time, after the fight's own step: where the picture's taken from, and which way the keys go in it */
export function stepShow(dt: number) {
  if (!fight.on) return;
  const [you, them] = fight.fighters;
  const aspect = arena.aspect || 1.6;
  // (put on their marks: it's a cut to them there, and not a swing round after them)
  const marks = on.going && on.begun !== fight.begun && fight.phase === 'fight';
  on.begun = fight.begun;
  if (marks) eye.far = -1;
  const fresh = !on.going;
  if (fresh) {
    Object.assign(on, { going: true, fell: null, phase: null, t: 0, said: 0, from: null, over: 0, last: null, punch: 0 });
    kept.length = 0;
  }
  // (the same again, or the next of them, straight from the end of the last: from the top)
  if (kept.length && fight.clock < kept[kept.length - 1].at - 0.5) {
    kept.length = 0;
    on.said = 0;
    on.phase = null;
  }
  if (fight.phase !== on.phase) {
    if (fight.phase === 'replay') Object.assign(again, { pass: 0, at: PASSES[0].from });
    // (a round begins from wherever they're stood: no swinging round to them from the last one)
    if (fight.phase === 'walkout' || fight.phase === 'faceoff') eye.far = -1;
    on.phase = fight.phase;
    on.t = 0;
  } else on.t += dt;
  if (dt > 0 && fight.phase !== 'replay' && fight.phase !== 'result' && fight.clock > (kept[kept.length - 1]?.at ?? -1) + 0.012) {
    kept.push({ at: fight.clock, p: [...spot(you), ...spot(them)] });
    while (kept.length && kept[0].at < fight.clock - KEEP) kept.shift();
  }
  react();
  stepSlow(dt);
  // (whoever's on the floor, or whoever's just been stopped)
  const low = fight.how && fight.winner !== null ? fight.fighters[beaten()] : you.act === 'down' || you.act === 'rise' ? you : them;
  const [fx, fz] = spot(low);
  if (fresh || Math.hypot(fx - fallen.x, fz - fallen.z) > 1.6) Object.assign(fallen, { x: fx, z: fz, v: [0, 0] });
  else {
    fallen.x = damp(fallen.x, fx, fallen.v, 0, 7, dt);
    fallen.z = damp(fallen.z, fz, fallen.v, 1, 7, dt);
  }
  if (fight.phase === 'replay') stepAgain(dt);
  stepEye(dt, you, them, aspect, fresh || eye.far < 0);

  const view = viewOf(on.t);
  let cut = fresh || (marks && show.view === view);
  if (view !== show.view || fresh) {
    const over = fresh ? undefined : moves[show.view]?.[view];
    on.from = over && on.last ? on.last : null;
    on.over = over ?? 0;
    cut ||= !on.from;
    show.view = view;
    show.t = 0;
    changed();
  } else show.t += dt;

  let shot = shotFor(view, show.t, aspect);
  if (on.from) {
    const k = ease(show.t / on.over);
    if (k >= 1) on.from = null;
    else shot = between(on.from, shot, k);
  }
  on.last = shot;
  // (in at them as one lands, and back)
  on.punch *= Math.exp(-dt * 6);
  arena.punch = view === 'round' && !still ? on.punch : 0;

  clearFence(dt, shot, cut);
  const [x, z] = toWorld(shot.at[0], shot.at[2]);
  const [lx, lz] = toWorld(shot.look[0], shot.look[2]);
  Object.assign(arena.cam, { x, y: CAGE.y + shot.at[1], z, lx, ly: CAGE.y + shot.look[1], lz, fov: shot.fov });
  arena.tight = true;
  if (cut) arena.cut = true;
  const a = lookingFrom();
  Object.assign(facingCam, { rx: Math.cos(a), rz: -Math.sin(a), ux: -Math.sin(a), uz: -Math.cos(a) });
}

/** The end of it, seen again: on by dt */
function stepAgain(dt: number) {
  const r = fight.replay;
  if (r.done) {
    r.on = false;
    return;
  }
  r.on = true;
  const p = PASSES[again.pass];
  again.at += dt * againRate(again.at);
  if (again.at >= p.to) {
    again.pass++;
    const next = PASSES[again.pass];
    if (next) again.at = next.from;
    else {
      r.done = true;
      r.on = false;
      return;
    }
  }
  r.at = r.of + again.at;
}

/** Out of it: everything of the world's that it had hold of, put back */
export function endShow() {
  if (slow.mine) sim.rate = 1;
  Object.assign(slow, { rate: 1, hold: 0, back: 0, over: 0.45, mine: false });
  on.going = false;
  on.last = on.from = null;
  kept.length = 0;
  unseen.fill(0);
  arena.punch = 0;
  arena.tight = false;
  Object.assign(facingCam, { rx: 1, rz: 0, ux: 0, uz: -1 });
}
