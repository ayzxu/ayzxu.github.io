/* octagonActor — a fighter as they're drawn: what the fight says they're doing (octagonState.ts) made into what their body's told to look like
   (octagonPose.ts), and done (octagonBody.ts).

   Where a blow lands is worked out here. It's drawn as thrown at somebody stood in front of them; and on the way it's bent, a little more the
   nearer it is, to end on whoever it's really at: their jaw, their ribs, the outside of their thigh, wherever those are that very frame. If
   they've got their hands up in the way it's a glove it ends on, or a forearm; if they've slipped it, it goes through where their head
   was. */

import * as THREE from 'three';
import { lieRig, stanceOfRig } from './fallRig';
import { CAGE, keepIn, outside } from './octagon';
import { Body } from './octagonBody';
import { HOLDS, ON_ALL_FOURS, SITTING, toward, turnsOf } from './octagonFloor';
import { BREAK, RISE } from './octagonGame';
import { STRIKES, type Strike, type StrikeId, type Zone } from './octagonMoves';
import { ARMS_UP, BEATEN, C, CHANNELS, CHECK, CROUCHED, DUCK, EASY, FOLDED_OVER, GUARD, KNEELING, LOW, mix, ONE_KNEE, PULL, ROCKED, SAT, SHELL, SLIP_BACK, SLIP_FRONT, smooth, SPENT, strikeAt, type Pose } from './octagonPose';
import { meet } from './octagonRules';
import { fight, type Fighter, type FightEvent, type Landed } from './octagonState';
import { drive, letGo, lyingOf, Part, PARTS, push, spotAt, stance, stanceOf, stepRagdoll, tumble, type Around, type Pole, type Ragdoll, type Stance } from './ragdoll';
import type { FigureRest, Rig } from './runner';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const v3 = () => new THREE.Vector3();

/** How long a blow that's landed stays there: a fist, a shin, and one that only got as far as their arms (s) */
const STAYS = { hand: 0.045, leg: 0.065, blocked: 0.035 };
/** The furthest anybody goes to reach with a hand, and with a foot, over where the fight has them (m) */
const FURTHEST = { hand: 0.68, leg: 0.74 };
/** How quickly a limb goes back to how it's drawn, once it's done with what it was landing on (a second) */
const LETS_GO = 16;
/** And how fast it can still be going, let go of for the next thing (m/s) */
const CARRIED = 4;
/** How far they sit back from somebody who's too near to throw it at (m) */
const ROOM = -0.22;
/** How far apart two thighs are kept by whoever's stepping in, middle to middle: of a leg */
const THIGHS = 0.21;
/** How much of what the two of them would close by, going as they are till it lands, a step in is kept short by: they don't keep that
   speed all the way, and all of it has them hang back and then lurch */
const CLOSING = 0.35;
/** The most of how it was going that any bit of them's let keep, put down: m/s, and rad/s round */
const WENT = 9;
const SPUN = 25;
/** How long a joint that was drawn past where it goes is given to get back to it, put down (s) */
const EASED = 0.35;
/** How much sooner in the front foot's step the back one's brought after it, stepping in a long way to punch (of the step) */
const SOONER = 0.25;
/** How much further off a leg that's up off the canvas, kicking, counts as being, to a kick at their legs (m) */
const UP_AT = 0.8;
/** And the middle of them from a thigh that's up at them (of a leg); and how far up that is: its knee no further below its hip than this much of the thigh */
const MIDDLES = 0.34;
const RAISED = 0.6;
/** Hips to hips, the nearest anybody goes (m) */
const CLOSEST = 0.5;
/** How thick a glove is over the knuckles; a shin, to the front of it; and how far down it they kick with (m, and a part of it): from there to the
    instep, the further off they are */
const GLOVE = 0.012;
const SHIN = 0.042;
/** How far out from the middle of them their side is, where a shin is laid on it (of a leg) */
const FLANK = 0.135;
const DOWN_SHIN = { leg: 0.62, body: 0.68, head: 0.9 };
const INSTEP = 1.13;

/** What there is to fall on, and into */
const others: Pole[] = [];
const ring: Around = { floor: () => 0, wall: (x, y, z) => y < CAGE.fence && outside(x, z).by > -0.02, hulls: [], poles: others };
/** How big somebody stood there is, to somebody falling past them (m) */
const STOOD = { r: 0.17, top: 1.5, soft: 0.06 };
/** And the shins of them, from the ankle up */
const SHINS = { r: 0.08, top: 0.5, soft: 0.3 };
/** And their feet, under that */
const FEET = { r: 0.14, top: 0.2, soft: 0.2 };
/** Their ankles, as the ragdoll has them (ragdoll.ts's spots) */
const [ANKLE_L, ANKLE_R] = [11, 13];
/** The furthest anybody's knocked off where the fight has them stood (m) */
const REELS = 0.3;
/** How fast a loose hand's put out of their own head (m/s) */
const OFF_HEAD = 4;
/** How fast one that's missed takes them on after it, the heaviest of them: a kick, and a punch (m/s) */
const MISSED = { leg: 3.1, hand: 3.9 };
/** How much of the fold that a miss puts into a straight one goes into one thrown over the top */
const OVER_BENT = 0.25;
/** Getting up: on the canvas till here; over their feet by here; and from here it's their own body again (parts of the whole of it) */
const GETS = { floor: 0.2, feet: 0.62, stood: 0.8 };

/** Which part of whom a blow's to end on, and which way's out from there */
/** `k` of the way from `a` to `b`, for an elbow or a hand of theirs: round the middle of them and not through it. A straight line
    from a hand held up in front of them to one hanging by their hip cuts through their belly, though neither end is in it; so
    what's that far along the line is put out from the line up their middle, the way it already is from it, to as far out as the
    two ends are between them. (Only so many times further out than it was, `OUT`: right on that line there's no way out to go, and
    it would be one side of them in one frame and the other in the next.) Over their head there's no middle to go round */
function roundThem(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, k: number, body: Body) {
  out.lerpVectors(a, b, k);
  r1.subVectors(body.neck, body.hips);
  const tall = r1.length();
  if (tall < 1e-6) return out;
  r1.divideScalar(tall);
  const off = (p: THREE.Vector3) => r2.subVectors(p, body.hips).addScaledVector(r1, -r2.dot(r1)).length();
  const want = off(a) * (1 - k) + off(b) * k;
  const h = r2.subVectors(out, body.hips).dot(r1);
  // (r2: how it is from the line up them, on the level across it)
  const is = r2.addScaledVector(r1, -h).length();
  const w = 1 - smooth(tall, tall + 0.15, h);
  if (w <= 0 || is < 1e-6 || want <= is) return out;
  return out.addScaledVector(r2, (Math.min(want / is, OUT) - 1) * w);
}
const OUT = 2;
/** How near a glove of theirs, coming through, one of their own is let be (of a leg: two gloves, near enough); how much of the way
    it gives is out to its own side; and how fast it gives (1/s) */
const GLOVES = 0.105;
const ASIDE = 0.8;
const GIVES_WAY = 16;
/** How fast a foot that's coming back down off them goes out round them, and comes back in (1/s); and how soon after it's landed (s) */
const ROUND_THEM = 30;
const BACK_IN = 8;
const COMES_OFF = 0.06;
/** How far off them it's kept, going by: it's started out round them that much before it's on them (m) */
const WELL_OFF = 0.07;
/** Into `to` (it's along `way`, level, and only ever made longer): how far that way something this big at `p` is to go to be
    out of their head, their chest and their belly, as octagonLook.ts has them: or, for a kick at a leg, out of that leg */
function roundTrunk(to: THREE.Vector3, way: THREE.Vector3, p: THREE.Vector3, them: Body, r: number, which: -1 | 0 | 1) {
  const k = them.leg;
  const leg = (which < 0 ? 0 : which) as 0 | 1;
  const head = f1.set(0, 0.13 * k, 0.025 * k).applyQuaternion(them.qHead).add(them.neck);
  const chest = f2.addVectors(them.shoulder[0], them.shoulder[1]).multiplyScalar(0.5).lerp(them.waist, 0.3);
  const low = f3.copy(them.waist).lerp(chest, 0.35);
  let far = to.dot(way);
  const all = which < 0 ? ([[head, head, 0.095], [chest, low, 0.125], [them.waist, them.hips, 0.115]] as const) : ([[them.hip[leg], them.knee[leg], 0.068], [them.knee[leg], them.ankle[leg], 0.045]] as const);
  for (const [a, b, wide] of all) {
    f4.subVectors(b, a);
    const along = clamp(f5.subVectors(p, a).dot(f4) / Math.max(1e-6, f4.lengthSq()), 0, 1);
    f5.addScaledVector(f4, -along);
    const [least, on] = [wide * k + r, f5.dot(way)];
    const in2 = least * least - f5.lengthSq();
    if (in2 > 0) far = Math.max(far, Math.sqrt(on * on + in2) - on);
  }
  to.copy(way).multiplyScalar(far);
}
const [f1, f2, f3, f4, f5] = [v3(), v3(), v3(), v3(), v3()];
/** The nearest its own shoulder a hand's sent by what's left of what it was bent by (of a forearm) */
const OFF_SHOULDER = 0.4;
const r1 = v3();
const r2 = v3();
const t1 = v3();
const t2 = v3();
const t3 = v3();
const t4 = v3();
const t5 = v3();
const t6 = v3();
const side = v3();

export class Actor {
  readonly body: Body;
  private readonly want: Pose = Float64Array.from(GUARD);
  private readonly then: Pose = new Float64Array(CHANNELS);
  private readonly now: Pose = new Float64Array(CHANNELS);
  private key = '';
  private clock: number;
  /** each eased, 0 … 1 */
  private rocked = 0;
  private bodied = 0;
  private buckled = 0;
  /** Which leg's the sore one, come to: 1 the front one, −1 the back; and how sore it is, for how hurt it is */
  private lameFront = NaN;
  private soreLeg = 0;
  private spent = 0;
  private low = 0;
  private check = 0;
  private checkV = 0;
  private moving = 0;
  /** Which way they're leant, going somewhere: ahead and across (−1 … 1) */
  private leanZ = 0;
  private leanX = 0;
  /** what's being thrown: at where, and how that was off from how it's drawn when it got there */
  private readonly aim = { n: -1, id: 'jab' as StrikeId, limb: 0 as 0 | 1, at: v3(), off: v3(), far: 0, down: 0.7, ux: 0, uz: 1, landed: null as Landed | null, block: 0, stepped: false, dragged: false, fromX: 0, fromZ: 0, leg: -1 as -1 | 0 | 1, nearer: 0 };
  private readonly frame = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0 };
  /** the last thing they were caught with: where, how much of one it was (0 … 1), and which way it was going (as they see it) */
  private readonly caught = { zone: 'head' as Zone, much: 0, x: 0, z: 0, up: 0 };
  /** down: a ragdoll, and how it's lying */
  doll: Ragdoll | null = null;
  private readonly lying = stance();
  private layYaw = 0;
  /** on their back: they'll sit up, and facing the way their feet are; or on their front, and it's onto their hands and knees */
  private onBack = false;
  /** how much of how they are's the ragdoll's (1: all of it) */
  private limp = 1;
  /** what they're making of it, down there: what their muscles are pulling toward; how they'd be stood, as the drawings have it (where their
      hips and their ankles would be, and every joint); and which hand's the one they push up off */
  private readonly drv = drive();
  private readonly floor = new Float64Array(PARTS * 4);
  private readonly kin = stance();
  private seen = stance();
  private readonly fixed = stance();
  private before = stance();
  private seenFor = 0;
  private seenOver = 0;
  private lastDt = 0;
  private readonly kinAnkle = [v3(), v3()];
  private kinned = false;
  private together = 0;
  private readonly was = [v3(), v3(), v3()];
  /** on their feet and not all there: a ragdoll of them from the waist up, hung on their hips, with only so much holding it to how they're
      meant to be; what's hit it since it was last moved on; how loose they are (0 … 1), and how much of that's from the last thing
      that caught them */
  private soft: Ragdoll | null = null;
  private readonly held = drive();
  private readonly blows: [part: number, x: number, y: number, z: number][] = [];
  private slack = 0;
  /** and how much of them is the loose one's by now, of that */
  private loosed = 0;
  private readonly limpArm = [0, 0];
  private readonly limpV = [0, 0];
  private jarred = 0;
  /** knocked off where they stand: how fast */
  private readonly reel = { vx: 0, vz: 0 };
  private started = false;
  sat = false;

  constructor(
    rig: Rig,
    rest: FigureRest,
    private readonly seed: number,
  ) {
    this.body = new Body(rig, rest);
    this.clock = seed * 7;
    this.dice = 1 + Math.floor(seed * 9973);
  }

  /** What's happened to them */
  feel(e: FightEvent, foe: Actor) {
    if (e.kind === 'guardBreak') {
      // (both hands gone, and nothing in front of them)
      const { body } = this;
      body.push(C.LX, 3.4);
      body.push(C.RX, -3.4);
      for (const h of [C.LY, C.RY]) body.push(h, -3);
      body.push(C.CPitch, -3.2);
      body.push(C.PZ, -0.9);
      return;
    }
    if (e.kind !== 'land' || !e.landed) return;
    const p = clamp(e.power ?? 0.4, 0.05, 1);
    const { body } = this;
    // which way it was going: as it's said, or else as it's thrown
    let [dx, dy, dz] = [e.dx ?? 0, e.dy ?? 0, e.dz ?? 0];
    const path = e.strike ? STRIKES[e.strike].path : 'straight';
    if (!dx && !dy && !dz) {
      const f = foe.body;
      const left = foe.aim.limb === 0 ? 1 : -1;
      const [ax, az] = [Math.sin(f.yaw), Math.cos(f.yaw)];
      const across = path === 'round' ? 0.85 : path === 'over' ? 0.5 : path === 'spin' ? -0.85 : 0;
      dx = ax * (1 - Math.abs(across) * 0.6) - Math.cos(f.yaw) * left * across;
      dz = az * (1 - Math.abs(across) * 0.6) + Math.sin(f.yaw) * left * across;
      dy = path === 'up' ? 1.1 : path === 'over' ? -0.4 : 0;
    }
    const [s, c] = [Math.sin(body.yaw), Math.cos(body.yaw)];
    const lx = (dx * c - dz * s) * body.lead;
    const lz = dx * s + dz * c;
    if (e.landed === 'blocked') {
      // (a jab on the gloves is nothing much; a shin on the arms is felt all the way down, and they're put back half a step by it)
      // (and a leg's heavier than a hand, whatever it does to them)
      const heavy = e.strike ? clamp((STRIKES[e.strike].damage / 17) * (STRIKES[e.strike].limb === 'leg' ? 1.6 : 1), 0.3, 1.3) : 0.5;
      const k = (0.5 + p) * (0.6 + 0.9 * heavy);
      const shove = 0.9 * heavy * (0.4 + p);
      this.reel.vx += dx * shove;
      this.reel.vz += dz * shove;
      body.push(C.HPitch, 1.1 * k * lz);
      body.push(C.CPitch, 1.3 * k * lz);
      body.push(C.CRoll, 1.6 * k * lx);
      body.push(C.PZ, 0.5 * k * lz);
      body.push(C.PX, 0.4 * k * lx);
      body.push(C.HRoll, 1.4 * k * lx);
      for (const h of [C.LX, C.RX]) body.push(h, 0.8 * k * lx);
      for (const h of [C.LZ, C.RZ]) body.push(h, 0.9 * k * lz);
      return;
    }
    if (e.landed === 'checked') {
      body.push(C.PX, 0.5 * lx);
      body.push(C.PRoll, 1.2 * lx);
      body.push(C.CRoll, 1.2 * lx);
      return;
    }
    if (e.landed !== 'clean') return;
    // (a jab's a nuisance; one with everything behind it takes the head round, and the shoulders after it. There's no mistaking the one for
    // the other: six times as much of it, from the least to the most)
    const k = 0.16 + 2.55 * p;
    Object.assign(this.caught, { zone: e.zone ?? 'head', much: smooth(0.12, 0.72, p), x: lx, z: lz, up: Math.max(0, dy) });
    // (caught again before they're over the last one: how they're thrown off by this one's come to from how they are, not jumped to)
    this.key = '';
    // In layers, by how hard it was. A light one's a flinch: the head, and nothing under it. A fair one snaps the head round, takes the
    // shoulders after it and puts them back a step. A hard one has them loose from the hips up as well (`sway`), and what's left of them
    // goes with it: the head first, the arms after, and their feet after all of that
    const hard = smooth(0.3, 0.85, p);
    this.jarred = Math.max(this.jarred, hard * (0.4 + 0.6 * hard));
    // (and never the same way twice running: more of it round or more of it over, the hands dropped or brought in, and off to one side or
    // the other of the way it came)
    const [round, tip, arms, veer] = this.another();
    const [vs, vc] = [Math.sin(veer), Math.cos(veer)];
    const flat = Math.hypot(dx, dz);
    const [fx, fz] = flat > 0.05 ? [(dx * vc - dz * vs) / flat, (dx * vs + dz * vc) / flat] : [0, 0];
    // (how much of it their body takes, with the springs: less, where they're loose and it's the ragdoll that has it)
    const kc = k * (1 - 0.5 * hard) * (0.55 + 0.45 * hard);
    const step = 0.4 * smooth(0.18, 0.5, p) + 1.3 * hard * (0.35 + 0.65 * hard);
    if (e.zone === 'head') {
      this.blows.push([Part.Head, dx * 5 * hard, dy * 2.6 * hard, dz * 5 * hard], [Part.Chest, dx * 1.1 * hard, 0, dz * 1.1 * hard]);
      this.reel.vx += fx * step;
      this.reel.vz += fz * step;
    } else if (e.zone === 'body') {
      this.blows.push([Part.Chest, dx * 1.9 * hard, -0.5 * hard, dz * 1.9 * hard], [Part.Head, -dx * 1.3 * hard, -0.9 * hard, -dz * 1.3 * hard]);
      this.reel.vx += fx * step * 0.65;
      this.reel.vz += fz * step * 0.65;
    } else {
      this.reel.vx += fx * step * 0.4;
      this.reel.vz += fz * step * 0.4;
    }
    if (e.zone === 'head') {
      body.push(C.HYaw, 13 * k * lx * round);
      body.push(C.HPitch, (10 * lz - 12 * dy) * k);
      body.push(C.HRoll, 10 * k * lx * tip);
      // (one from underneath lifts the head, and them a little: it doesn't bend them over backwards)
      body.push(C.CPitch, (3.4 * lz - 1.1 * dy) * kc);
      body.push(C.CYaw, 5.4 * kc * lx * round);
      body.push(C.CRoll, 4.6 * kc * lx * tip);
      body.push(C.PRoll, 1.4 * kc * lx);
      body.push(C.PPitch, (1 * lz - 0.3 * dy) * kc);
      body.push(C.PD, -0.5 * dy * kc);
      body.push(C.PZ, 0.6 * kc * lz);
      body.push(C.PX, 0.75 * kc * lx);
      body.push(C.PD, 0.75 * kc * p);
      // (the hands: knocked down and apart, or brought in to cover up)
      for (const h of [C.LY, C.RY]) body.push(h, (arms > 0 ? 0.5 : -1.7) * k * p);
      body.push(C.LX, (lx - 0.3 * arms) * k);
      body.push(C.RX, (lx + 0.3 * arms) * k);
      for (const h of [C.LZ, C.RZ]) body.push(h, (0.8 * lz - 0.3 * Math.max(0, arms)) * k);
    } else if (e.zone === 'body') {
      // (folded round it)
      body.push(C.CPitch, 5.2 * kc);
      body.push(C.PPitch, 1.5 * kc);
      body.push(C.HPitch, 4.6 * kc);
      body.push(C.CRoll, -4.2 * kc * lx * tip);
      body.push(C.CYaw, 2.6 * kc * lx * round);
      body.push(C.PZ, 1.15 * kc * lz);
      body.push(C.PX, 1 * kc * lx);
      body.push(C.PRoll, 1.6 * kc * lx);
      body.push(C.PD, 1 * kc);
      // (an elbow in over where it landed, or both hands down to it)
      body.push(C.LY, (arms > 0 ? -2.4 : -1.4) * k);
      body.push(C.RY, (arms > 0 ? -1.2 : -2) * k);
      for (const h of [C.LZ, C.RZ]) body.push(h, -0.6 * k);
    } else {
      // (the leg's kicked in under them)
      // (a knee's worth, not a seat: the hips went down a quarter of a metre under one that was only fair)
      body.push(C.FKnee, -6.5 * k);
      body.push(C.PD, 1.0 * k);
      body.push(C.PX, 1.1 * k * lx);
      body.push(C.PRoll, -3 * k * lx);
      body.push(C.CRoll, -4.6 * k * lx);
      body.push(C.CPitch, 3 * k);
      body.push(C.HRoll, -2.4 * k * lx);
    }
  }

  /** How this one's taken, as against the last: how much of it's round and how much over, what the hands do (1 in, −1 down and apart),
      and how far off the line of it they're put (rad). Never the one they had last time */
  private another(): [number, number, number, number] {
    this.dice = (this.dice * 48271 + 11) % 2147483647;
    this.took = (this.took + 1 + (this.dice % (TAKEN.length - 1))) % TAKEN.length;
    return TAKEN[this.took];
  }
  private dice = 1;
  private took = 0;

  /** On by dt: what they're told to look like, where their feet are, and everything above them. The arms and the legs come after
      (`land`), once it's known where the other one's got to */
  think(f: Fighter, dt: number, foe: Actor | null) {
    const { body } = this;
    this.clock += dt;
    // (how they were last seen, all of them: it's from that they go down, if they do, and not from what they'd have been told to be next)
    // (and the time before that: how they were going)
    if (this.started && !this.doll) {
      [this.before, this.seen] = [this.seen, this.before];
      stanceOfRig(body.rig, this.seen);
      this.seenOver = this.seenFor++ ? this.lastDt : 0;
    } else this.seenFor = 0;
    this.lastDt = dt;
    this.settleFrame(f, dt);
    // (not in the frame they're back on their own feet: it's from how they got up that they change over, the frame after)
    if (this.started && f.lead !== body.lead && !this.doll) body.swap(f.lead);
    this.statuses(f, dt, foe);
    this.tell(f);
    if (!this.started) {
      this.started = true;
      body.place(this.frame.x, this.frame.z, this.frame.yaw, f.lead, this.want);
    }
    Object.assign(body, { x: this.frame.x, z: this.frame.z, yaw: this.frame.yaw, vx: this.frame.vx, vz: this.frame.vz });
    // (where the other one's legs are: not to be trodden on, or stepped through)
    body.shun.length = 0;
    if (foe && !foe.doll && !this.doll) {
      const o = foe.body;
      for (const i of [0, 1] as const) {
        if (o.at[o.isLead(i) ? C.FAir : C.BAir] > 0.3) continue;
        body.shun.push({ x: o.ball[i].x, z: o.ball[i].z, r: 0.2 * o.leg }, { x: o.knee[i].x, z: o.knee[i].z, r: 0.17 * o.leg });
      }
    }
    this.reachFor(f, dt, foe);
    body.pose(this.want, dt);
    body.trunk();
    if (dt > 0) body.walk(dt);
    body.trunk();
    body.settle(dt);
    this.fall(f, dt, foe);
  }

  /** Put somewhere else altogether: nothing to come from */
  reset() {
    this.started = false;
    this.doll = null;
    this.key = '';
    this.aim.n = -1;
    this.rocked = this.bodied = this.buckled = 0;
    this.lameFront = NaN;
    this.soft = null;
    this.blows.length = 0;
    this.slack = this.jarred = this.reel.vx = this.reel.vz = 0;
  }

  /** Where they stand, without the corners the fight's own sums have */
  private settleFrame(f: Fighter, dt: number) {
    const { frame } = this;
    let [gx, gz, gyaw] = [f.x, f.z, f.yaw];
    if (f.act === 'rise' && this.started) {
      // (from the way they lay, round to the way they're to face)
      const k = smooth(RISE * 0.3, RISE * 0.92, f.t);
      gyaw = this.layYaw + wrap(f.yaw - this.layYaw) * k;
      if (f.lay) [gx, gz] = [f.lay.x + (f.x - f.lay.x) * k, f.lay.z + (f.z - f.lay.z) * k];
    } else if ((f.act === 'down' || f.act === 'out') && this.doll) {
      const h = f.lay ?? this.lying;
      [gx, gz, gyaw] = [h.x, h.z, this.layYaw];
    }
    // (put somewhere else, or stood up out of a heap with nothing in between: nobody's meant to have seen it)
    // (but one who's got all the way up is on their own feet already: there's nothing to cut from)
    const heaped = !!this.doll && this.limp > 0.02 && f.act !== 'rise' && f.act !== 'down' && f.act !== 'out' && f.act !== 'folded';
    const jump = heaped || (Math.hypot(gx - frame.x, gz - frame.z) > 1.2 && !this.doll);
    if (!this.started || jump) {
      Object.assign(frame, { x: gx, z: gz, yaw: gyaw, vx: 0, vz: 0, w: 0 });
      if (jump) this.started = false;
      return;
    }
    if (dt <= 0) return;
    // (on a stiff spring: a hand's breadth behind at a run, and never a jolt)
    const w = 30;
    const e = Math.exp(-w * dt);
    for (const [k, v, to] of [['x', 'vx', gx], ['z', 'vz', gz]] as const) {
      const off = frame[k] - to;
      const j = frame[v] + w * off;
      frame[k] = to + (off + j * dt) * e;
      frame[v] = (frame[v] - w * j * dt) * e;
    }
    const wy = 17;
    const ey = Math.exp(-wy * dt);
    const off = wrap(frame.yaw - gyaw);
    const j = frame.w + wy * off;
    frame.yaw = gyaw + (off + j * dt) * ey;
    frame.w = (frame.w - wy * j * dt) * ey;
  }

  private statuses(f: Fighter, dt: number, foe: Actor | null) {
    const to = (now: number, goal: number, up: number, down: number) => now + (goal - now) * (1 - Math.exp(-dt * (goal > now ? up : down)));
    const standing = f.act !== 'down' && f.act !== 'out' && f.act !== 'rise' && f.act !== 'folded';
    this.rocked = to(this.rocked, standing ? clamp(f.rocked / 1.3, 0, 1) : 0, 9, 3);
    this.bodied = to(this.bodied, standing ? clamp(f.bodied / 1.1, 0, 1) : 0, 10, 3);
    this.buckled = to(this.buckled, standing ? clamp(f.buckled / 1.1, 0, 1) : 0, 12, 2.5);
    const lameFront = f.lame === f.lead ? 1 : -1;
    const soreLeg = 0.4 * smooth(45, 12, f.lame === 1 ? f.health.left : f.health.right);
    if (Number.isNaN(this.lameFront)) [this.lameFront, this.soreLeg] = [lameFront, soreLeg];
    this.lameFront = clamp(to(this.lameFront, lameFront, LAME_GOES, LAME_GOES), -1, 1);
    this.soreLeg = to(this.soreLeg, soreLeg, LAME_GOES, LAME_GOES);
    this.spent = to(this.spent, standing ? smooth(45, 12, f.wind) : 0, 1.5, 0.8);
    this.low = to(this.low, f.low ? 1 : 0, 16, 16);
    this.moving = to(this.moving, clamp(Math.hypot(f.vx, f.vz) / 1.6, 0, 1), 8, 5);
    const [sy, cy] = [Math.sin(this.body.yaw), Math.cos(this.body.yaw)];
    this.leanZ = to(this.leanZ, clamp((f.vx * sy + f.vz * cy) / 1.8, -1, 1), 9, 9);
    this.leanX = to(this.leanX, clamp(((f.vx * cy - f.vz * sy) / 1.8) * this.body.lead, -1, 1), 9, 9);
    // (a kick at their legs on its way, and the guard low: the leg comes up to meet it)
    const st = foe ? fight.fighters[f.who ? 0 : 1].strike : null;
    const m = st ? STRIKES[st.id] : null;
    const coming = !!st && !!m && m.zone === 'leg' && !st.feint && st.landed !== 'missed' && f.block > 0.4 && f.low && st.t > m.hit * 0.25 && st.t < m.hit + 0.14;
    // (up, and down again, the way a leg is: got going and brought to rest, and not at full pace from the off. Let go of as it's on
    // its way up, for something of their own, it's not going up in one frame and coming down in the next)
    for (let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n, k = 0; k < n; k++) {
      const w = coming ? CHECK_SPRING.up : CHECK_SPRING.down;
      this.checkV += (w * w * ((coming ? 1 : 0) - this.check) - 2 * w * this.checkV) * h;
      this.check = clamp(this.check + this.checkV * h, 0, 1);
    }
    if (this.check <= 0 || this.check >= 1) this.checkV = 0;
    this.body.checking = this.check;
    // how loose they are: rocked, or just caught with something, or with nothing left
    this.jarred *= Math.exp(-dt * 2.6);
    const striking = f.act === 'strike' && !f.strike?.feint;
    const slack = !standing || f.act === 'wait' || f.act === 'won' || f.act === 'lost' ? 0 : clamp(Math.max(0.92 * this.rocked, 0.8 * this.jarred, 0.35 * this.bodied, 0.2 * this.spent) * (striking ? 0.45 : 1), 0, 1);
    this.slack = standing ? to(this.slack, slack, 30, 7) : 0;
    // (an arm with something to do's their own again, and quickly; and one that's up in the way of something is mostly)
    const mine = striking ? STRIKES[f.strike!.id] : null;
    for (const i of [0, 1] as const) {
      // (the one that's thrown; or the one on the side a leg's thrown from, that's drawn out of the way of it and is to stay there)
      const busy = mine && (mine.side === 'lead') === this.body.isLead(i);
      if (!standing) {
        this.limpArm[i] = this.limpV[i] = 0;
        continue;
      }
      // (taken up to be thrown, it's got going, and not snatched: all of how loose it was isn't gone in the first frame of it)
      const goal = busy ? 0 : 1 - 0.75 * f.block;
      if (goal < this.limpArm[i] && dt > 0) {
        const w = 30;
        const e = Math.exp(-w * dt);
        const off = this.limpArm[i] - goal;
        const j = this.limpV[i] + w * off;
        this.limpArm[i] = goal + (off + j * dt) * e;
        this.limpV[i] = (this.limpV[i] - w * j * dt) * e;
      } else {
        this.limpArm[i] = to(this.limpArm[i], goal, 12, 26);
        this.limpV[i] = 0;
      }
    }
    this.stagger(f, dt, standing);
  }

  /** Knocked off where they stand, and coming back to it: slowly, with their legs gone, and never quite getting there */
  private stagger(f: Fighter, dt: number, standing: boolean) {
    const { body, reel } = this;
    if (dt <= 0) return;
    if (!standing) {
      body.reelX = body.reelZ = reel.vx = reel.vz = 0;
      return;
    }
    const r = this.rocked;
    const s = (hz: number, at = 0) => Math.sin(TAU * hz * this.clock + at + this.seed * 3);
    const w = 7.5 - 4.6 * r;
    const z = 0.85 - 0.45 * r;
    // (the canvas tilting under them)
    const [ax, az] = [r * (1.5 * s(0.47) + 0.9 * s(1.13, 2)), r * (1.5 * s(0.39, 1.3) + 0.9 * s(0.97, 4))];
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      reel.vx += (ax - w * w * body.reelX - 2 * z * w * reel.vx) * h;
      reel.vz += (az - w * w * body.reelZ - 2 * z * w * reel.vz) * h;
      body.reelX += reel.vx * h;
      body.reelZ += reel.vz * h;
    }
    const far = Math.hypot(body.reelX, body.reelZ);
    if (far > REELS) {
      body.reelX *= REELS / far;
      body.reelZ *= REELS / far;
      const out = (reel.vx * body.reelX + reel.vz * body.reelZ) / (REELS * REELS);
      if (out > 0) {
        reel.vx -= body.reelX * out;
        reel.vz -= body.reelZ * out;
      }
    }
    void f;
  }

  /** From the waist up, as loose as they are: what's become of their chest, their head and their arms, with only so much holding them to
      how they were told to be. Their hips are where their legs have them */
  /** How much of a loose arm's let be loose: less, while that'd have it through them */
  private free = [1, 1];
  /** Where each arm's elbow and hand are held, and where they're hanging */
  private readonly armHeld = [[v3(), v3()], [v3(), v3()]];
  /** How far each hand's put out of their own head, hanging loose */
  private readonly offHead = [v3(), v3()];
  private readonly armHung = [[v3(), v3()], [v3(), v3()]];
  /** How long they've been loose (s) */
  private softFor = 0;
  private sway(f: Fighter, dt: number) {
    const { body, held, kin } = this;
    const { rig } = body;
    const slack = this.slack;
    if (slack < 0.004) {
      this.soft = null;
      this.blows.length = 0;
      body.loose.much = 0;
      this.loosed = 0;
      return;
    }
    stanceOfRig(rig, kin);
    q1.copy(body.qHips).invert().multiply(body.qChestTold).toArray(kin.turns, Part.Chest * 4);
    q1.copy(body.qChestTold).invert().multiply(body.qHeadTold).toArray(kin.turns, Part.Head * 4);
    if (!this.soft) {
      this.soft = letGo(body.build(), 1, kin, body.vx, 0, body.vz, this.seed % 1);
      this.soft.drive = held;
      held.upper = true;
      this.softFor = 0;
    }
    const d = this.soft;
    // (it's begun as they were, but stood still: it's a moment before it's going the way they are, and it's not theirs till then)
    this.softFor += dt;
    // (and hit again with a little of the last one still in them, they're not that much looser all at once: what's hanging is nowhere
    // near what's held by then, and a third of the way to it in a frame is a hand dropped a foot)
    const much = Math.min(slack * smooth(0, 0.14, this.softFor), this.loosed + (dt > 0 ? dt * LOOSENS : Infinity));
    this.loosed = much;
    held.held = { x: kin.x, y: kin.y, z: kin.z, q: [kin.turns[0], kin.turns[1], kin.turns[2], kin.turns[3]] };
    held.turns.set(kin.turns);
    // (how hard they're held to it: hardly at all, with their legs gone, and the arms least of all)
    const firm = (1 - slack) ** 2;
    held.pull[Part.Chest] = 420 + 1400 * firm;
    held.pull[Part.Head] = 30 + 160 * firm;
    held.pull[Part.ArmL] = held.pull[Part.ArmR] = 9 + 260 * firm;
    held.pull[Part.ForeL] = held.pull[Part.ForeR] = 5 + 120 * firm;
    held.drag = 5 + 10 * firm;
    for (const [part, x, y, z] of this.blows) push(d, part, x, y, z);
    this.blows.length = 0;
    if (dt > 0) stepRagdoll(d, Math.min(dt, 0.05), ring);
    stanceOf(d, this.lying);
    const t = this.lying.turns;
    body.loose.much = much;
    body.loose.chest.fromArray(t, Part.Chest * 4);
    body.loose.head.fromArray(t, Part.Head * 4);
    // the chest and the head, as much theirs as they are; and the arms, but for one that's got something to do
    q1.fromArray(kin.turns, Part.Chest * 4).slerp(body.loose.chest, much);
    rig.spine.quaternion.copy(q1);
    body.seatSpine();
    q2.copy(body.qHips).multiply(q1);
    q3.copy(body.qHeadTold).slerp(q4.copy(q2).multiply(body.loose.head), much);
    rig.neck.quaternion.copy(q2.invert()).multiply(q3);
    void f;
    body.readBack();
    // The arms: where each is held, and where it's hanging; and it's put that much of the way from the one to the other. (Where its elbow
    // and its hand are, that is, and not how its bones are turned: half a turn apart there are two ways round from one turn to another,
    // the shorter's a different one from one frame to the next, and the arm's somewhere else altogether)
    const [kept, hung] = [this.armHeld, this.armHung];
    for (const i of [0, 1] as const) {
      kept[i][0].copy(body.elbow[i]);
      kept[i][1].copy(body.fist[i]);
      rig.shoulder[i].quaternion.fromArray(t, (Part.ArmL + i) * 4);
      rig.elbow[i].quaternion.fromArray(t, (Part.ForeL + i) * 4);
    }
    body.readBack();
    for (const i of [0, 1] as const) {
      hung[i][0].copy(body.elbow[i]);
      hung[i][1].copy(body.fist[i]);
    }
    for (const i of [0, 1] as const) {
      // (somewhere between where it's hanging and where it's held can be through their own ribs, though neither is: it's taken round
      // them from the one to the other, see `roundThem`; and for what's still in them, it's let go of less for as long as it would be, and
      // eased back to it after)
      for (const again of [false, true]) {
        const k = much * this.limpArm[i] * this.free[i];
        roundThem(t2, kept[i][1], hung[i][1], k, body);
        // (nor through their own head, that's been knocked to where the hand is)
        // (come to at a hand's pace: the head's knocked into it in a frame, and the hand's not thrown out of it in one)
        const off = this.offHead[i];
        r1.copy(t2);
        body.clearOfHead(r1, i);
        r1.sub(t2);
        if (!again) {
          r2.subVectors(r1, off);
          const far = r2.length();
          const most = OFF_HEAD * dt;
          off.addScaledVector(r2, far > most ? most / far : 1);
        }
        // (and what it's given way to one of theirs by, coming through it: `land` has that for as much of it as is held)
        t2.addScaledVector(this.shove[i], k);
        t2.add(off);
        body.armAt(i, roundThem(t1, kept[i][0], hung[i][0], k, body), t2, this.softFor <= dt);
        if (again) break;
        const deep = body.inChest(i, true);
        // (nor through a leg: one that's come up under it, kicking, or that it's dropped onto. That's quicker)
        const leg = body.inLegs(i);
        if (deep > 0.02 || leg > 0.005) this.free[i] *= Math.exp(-dt * Math.max(6 * smooth(0.02, 0.3, deep), 10 * smooth(0.005, 0.05, leg)));
        else this.free[i] += (1 - this.free[i]) * (1 - Math.exp(-dt * 1.5));
      }
    }
    body.readBack();
  }


  /** How far through a duck they're drawn as being, and when that was */
  private readonly ducking = { t: 0, clock: -1 };
  /** Into `want`: how they should look */
  private tell(f: Fighter) {
    const { want, body, clock } = this;
    const { act, t } = f;
    const st = act === 'strike' && f.strike && !f.strike.feint ? f.strike : null;
    const [r, b, l] = [this.rocked, this.bodied, this.buckled];
    const s = (hz: number, at = 0) => Math.sin(TAU * hz * clock + at + this.seed);
    let key: string = act;
    let over = 0.24;
    this.sat = false;
    want.set(GUARD);
    const alert = act === 'guard' || act === 'strike' || act === 'slip' || act === 'duck' || act === 'pull' || act === 'hit';
    if (alert) {
      mix(want, SPENT, this.spent);
      const calm = 1 - Math.max(r, b);
      // never still: up and down on the balls of the feet, the head off the line a little, the hands feeling about
      const live = calm * (1 - 0.55 * this.spent) * (st ? 0.25 : 1);
      const beat = 1.75 + 0.35 * this.moving;
      want[C.PD] += live * 0.017 * (1 + s(beat)) + this.moving * 0.018;
      // (and into the way they're going: the shoulders ahead of the hips, and over toward it)
      want[C.CPitch] += 0.075 * this.leanZ;
      want[C.PZ] += 0.03 * this.leanZ;
      want[C.CRoll] += 0.07 * this.leanX;
      want[C.PX] += 0.025 * this.leanX;
      want[C.HRoll] -= 0.04 * this.leanX;
      want[C.PZ] += live * (0.022 * s(0.43) + 0.008 * s(beat, 1));
      want[C.PX] += live * 0.018 * s(0.31, 2);
      want[C.CRoll] += live * (0.045 * s(0.37, 1) + 0.02 * s(0.83));
      want[C.CYaw] += live * (0.05 * s(0.29, 4) + 0.02 * s(0.71));
      want[C.HRoll] += live * 0.045 * s(0.41, 3);
      want[C.HYaw] += live * 0.03 * s(0.23, 1);
      want[C.LX] += live * 0.014 * s(0.53, 1);
      want[C.LY] += live * (0.016 * s(0.67) + 0.007 * s(beat, 0.6));
      want[C.LZ] += live * 0.03 * s(0.49, 2);
      want[C.RX] += live * 0.008 * s(0.59, 5);
      want[C.RY] += live * (0.01 * s(0.61, 1) + 0.006 * s(beat, 0.9));
      want[C.RZ] += live * 0.012 * s(0.47, 3);
      want[C.FHeel] += live * 0.05 * (1 + s(beat, 0.4));
      want[C.BHeel] += live * 0.05 * (1 + s(beat));
      // breathing: hard, when there's not much left
      const breath = s(0.32 + 0.45 * this.spent);
      want[C.CPitch] += (0.012 + 0.045 * this.spent) * breath;
      want[C.LUp] += (0.004 + 0.022 * this.spent) * (1 + breath);
      want[C.RUp] += (0.004 + 0.022 * this.spent) * (1 + breath);
      // hands up
      const guard = f.block * (1 - 0.35 * r) * (1 - 0.4 * b);
      mix(want, SHELL, guard * (1 - this.low));
      mix(want, LOW, guard * this.low);
      mix(want, CHECK, this.check * (1 - l));
    }
    if (act === 'slip') {
      const front = f.slipTo === f.lead;
      mix(want, front ? SLIP_FRONT : SLIP_BACK, 1);
      key += front ? 'f' : 'b';
      over = 0.13;
    } else if (act === 'duck') {
      mix(want, DUCK, 1);
      // (how far through it they are: the fight has them a good way further on all at once, when whatever it was has gone over them.
      // They get there three times as fast, and not in no time at all)
      const d = this.ducking;
      const since = clock - d.clock;
      d.t = since > 0 && since < 0.1 && t >= d.t ? Math.min(t, d.t + since * 3) : t;
      d.clock = clock;
      // (under it and up the other side)
      want[C.PX] += 0.1 * Math.sin(clamp(d.t / 0.45, 0, 1) * Math.PI * 2 - Math.PI / 2) * f.lead;
      want[C.CRoll] += 0.16 * Math.sin(clamp(d.t / 0.45, 0, 1) * Math.PI * 2 - Math.PI / 2) * f.lead;
      over = 0.15;
    } else if (act === 'pull') {
      mix(want, PULL, 1);
      over = 0.15;
    } else if (act === 'hit') {
      // thrown off it, for as long as that is: back on their heels and the hands gone, or doubled up, or down over the leg
      over = 0.16;
      const { zone, much, x, z, up } = this.caught;
      if (zone === 'head') {
        want[C.CPitch] += 0.34 * much * z - 0.26 * much * up;
        want[C.CRoll] += 0.3 * much * x;
        want[C.CYaw] += 0.34 * much * x;
        want[C.HYaw] += 0.42 * much * x;
        want[C.HPitch] += 0.3 * much * z - 0.4 * much * up;
        want[C.HRoll] += 0.24 * much * x;
        want[C.PZ] += 0.1 * much * z;
        want[C.PX] += 0.06 * much * x;
        want[C.PD] += 0.05 * much;
        want[C.LY] -= 0.05 + 0.2 * much;
        want[C.LX] += 0.09 * much;
        want[C.RY] -= 0.03 + 0.18 * much;
        want[C.RX] -= 0.08 * much;
        want[C.RZ] += 0.06 * much;
        want[C.FHeel] += 0.14 * much;
      } else if (zone === 'body') {
        mix(want, FOLDED_OVER, 0.2 + 0.6 * much);
      } else {
        want[C.PD] += 0.05 + 0.09 * much;
        want[C.CPitch] += 0.16 * much;
        want[C.CRoll] -= 0.16 * much * x;
        want[C.FKnee] -= 0.7 * much;
        want[C.FHeel] += 0.4 * much;
        want[C.LY] -= 0.12 * much;
      }
    } else if (act === 'folded') {
      mix(want, KNEELING, 1);
      want[C.CPitch] += 0.03 * s(0.4);
      over = 0.55;
    } else if (act === 'down' || act === 'out') {
      // (getting it together: up as far as they can, as much as they've got)
      // (what they'll be, once they're over their feet: octagonFloor.ts has what they are till then)
      mix(want, this.onBack ? CROUCHED : ONE_KNEE, 1);
      over = 0.3;
    } else if (act === 'rise') {
      mix(want, this.onBack ? CROUCHED : ONE_KNEE, 1 - smooth(RISE * (GETS.feet - 0.1), RISE * 0.97, t));
      over = 0.2;
    } else if (act === 'taunt') {
      this.taunt(t, s);
      over = 0.22;
    } else if (act === 'won') {
      mix(want, EASY, 1);
      mix(want, ARMS_UP, smooth(0.1, 0.6, t));
      const hop = Math.max(0, 1 - t / 5);
      want[C.PD] += 0.05 * hop * (1 + s(1.6));
      want[C.LY] += 0.05 * s(1.6) * (0.3 + hop);
      want[C.RY] += 0.05 * s(1.6, 0.5) * (0.3 + hop);
      want[C.CYaw] += 0.12 * s(0.35);
      want[C.HYaw] += 0.3 * s(0.22);
      over = 0.45;
    } else if (act === 'lost') {
      mix(want, EASY, 1);
      mix(want, BEATEN, 1);
      want[C.HYaw] += 0.12 * s(0.3);
      want[C.CPitch] += 0.02 * s(0.36);
      over = 0.6;
    } else if (act === 'wait') {
      key += this.waiting(f, s);
      over = 0.45;
    }
    if (st) {
      const m = STRIKES[st.id];
      key = `strike ${st.n}`;
      over = clamp(m.hit * 0.85, 0.12, 0.26);
      this.wentTo = this.heldBack(f);
      // (one that's landed on something stops there: it's not swung on through them the way one that's missed is. It's still where it
      // landed, mostly, till what's drawn of it's on its way home)
      const solid = st.landed === 'clean' || st.landed === 'blocked' || st.landed === 'checked';
      // (taken up over a few frames, as what it's hit gives: nothing stops dead)
      // (what's hit their arms comes off them sooner than what's sunk in)
      const off = st.landed === 'clean' ? 0 : 0.1;
      const stuck = solid ? smooth(0, 0.07, st.t - m.hit) * (1 - smooth(0.16 - off, 0.52 - off, (st.t - m.hit) / (m.end - m.hit))) : 0;
      strikeAt(st.id, this.wentTo, want, 1 - stuck);
      if (stuck > 0) strikeAt(st.id, m.hit, want, stuck);
      if (st.load > 0) this.windUp(st, m, s);
      if (st.landed === 'missed' || st.landed === 'slipped') this.through(st, m);
      else if (st.landed === 'blocked' || st.landed === 'checked') this.bounce(st, m);
    }
    // legs that aren't theirs any more: the knees knocking, the hips going one way and the head another
    if (r > 0.004) {
      const w = st ? 0.45 * r : r;
      mix(want, ROCKED, w * 0.9);
      // (where they're knocked to, and their feet after them, is `stagger`'s; and from the waist up they're as loose as `sway` has them)
      want[C.PX] += w * 0.03 * s(2.1, 1);
      want[C.PZ] -= w * 0.03;
      // (and every so often they very nearly go)
      want[C.PD] += w * (0.036 * (1 + s(1.7, 1)) + 0.13 * Math.max(0, s(0.85, 1.9)) ** 3);
      want[C.PRoll] += w * 0.12 * s(0.85, 1.4);
      want[C.CRoll] += w * 0.3 * s(0.85, -0.9);
      want[C.CPitch] += w * (0.2 * s(0.62, 1.1) + 0.12 * Math.max(0, s(0.85, 1.9)) ** 3);
      want[C.CYaw] += w * 0.2 * s(0.5, 2);
      want[C.HRoll] += w * 0.4 * s(0.85, -1.8);
      want[C.HPitch] += w * 0.16 * s(1.2, 1);
      want[C.HYaw] += w * 0.24 * s(0.66, 2.2);
      want[C.LX] += w * 0.07 * s(0.7, -1);
      want[C.LY] += w * 0.09 * s(0.9, 2);
      want[C.RY] += w * 0.09 * s(0.8, 4);
      want[C.RX] += w * 0.06 * s(0.75, 0.6);
      want[C.FKnee] += w * 0.6 * s(1.7);
      want[C.BKnee] += w * 0.55 * s(1.7, 2.5);
    }
    if (b > 0.004) {
      mix(want, FOLDED_OVER, b * (st ? 0.35 : 0.85));
      want[C.CPitch] += b * 0.05 * s(1.1);
      want[C.PZ] -= b * 0.03;
    }
    // the leg that's been kicked: it goes, under them; and after that they're careful with it
    // (which one it is comes over from the one to the other, and so does how sore it is: checked twice, it's the leg they kicked with
    // that goes, and that can be the other one from the one that was. They're not over the one and then, a frame on, over the other)
    const side = this.lameFront;
    const [wf, wb] = [(1 + side) / 2, (1 - side) / 2];
    const sore = Math.max(l, this.soreLeg) * (alert ? 1 : 0);
    if (sore > 0.004) {
      const give = l * (0.75 + 0.25 * s(1.5));
      const limp = sore * this.moving * Math.max(0, s(1.45));
      want[C.PD] += 0.15 * give + 0.05 * limp;
      want[C.PX] += side * (0.05 * give - 0.05 * sore);
      want[C.PZ] -= side * 0.06 * sore;
      want[C.PRoll] += side * (0.16 * give + 0.08 * limp);
      want[C.CRoll] += side * (0.2 * give + 0.08 * limp);
      want[C.CPitch] += 0.18 * give;
      want[C.FKnee] -= wf * 0.9 * give;
      want[C.BKnee] += wb * 0.9 * give;
      want[C.FHeel] += wf * 0.35 * sore;
      want[C.BHeel] += wb * 0.35 * sore;
      want[C.LY] -= wf * 0.18 * give;
      want[C.RY] -= wb * 0.18 * give;
    }
    if (key !== this.key) {
      // (snapped to, for one to the head or the body. A kicked leg gives under them: that's let go into, and not sprung to)
      if (this.started) body.turnTo(over, act === 'hit' && this.caught.zone !== 'leg');
      this.key = key;
    }
    // (their feet are where they're throwing it from, till it's on its way home)
    const s0 = st ? STRIKES[st.id] : null;
    const long = smooth(0.15, 0.3, this.aim.far);
    const [from, to] = [0.45 - 0.35 * long, 0.7 - 0.4 * long];
    body.hold = st && s0 ? 1 - smooth(s0.hit + (s0.end - s0.hit) * from, s0.hit + (s0.end - s0.hit) * to, st.t) : 0;
    body.overFeet = st && s0 ? smooth(s0.hit, s0.hit + (s0.end - s0.hit) * 0.3, st.t) : 1;
  }

  /** How far through a blow its drawing is: a moment longer at the end of it, when it's landed, and on to catch up */
  private heldBack(f: Fighter): number {
    const st = f.strike!;
    const m = STRIKES[st.id];
    const past = st.t - m.hit;
    if (past <= 0 || !st.landed || st.landed === 'missed' || st.landed === 'slipped') return st.t;
    const hold = this.stays(m.limb, st.landed) * 0.8;
    return st.t - hold * smooth(0, hold * 1.4, past) * (1 - smooth(0.1, Math.max(0.16, (m.end - m.hit) * 0.75), past));
  }
  /** One that's hit nothing: there was weight behind it, and it goes on after it. They're over their front foot, or round further than
      they meant, for a moment, and a step's taken to get back under themselves; the more, the more there was in it */
  private through(st: NonNullable<Fighter['strike']>, m: Strike) {
    const { want, body, reel } = this;
    const u = (st.t - m.hit) / (m.end - m.hit);
    if (u <= 0) return;
    const w = clamp(m.damage / 17, 0.3, 1);
    const e = smooth(0, 0.2, u) * (1 - smooth(0.42, 0.96, u)) * w;
    // (the way it turns them: a rear one brings that side round, a lead one the other way)
    const way = m.side === 'rear' ? 1 : -1;
    if (m.path === 'round' || m.path === 'spin') {
      want[C.CYaw] += way * (m.limb === 'leg' ? 0.12 : 0.5) * e;
      want[C.PYaw] += way * (m.limb === 'leg' ? 0.75 : 0.26) * e;
      // (a leg that's met nothing goes on across them)
      if (m.limb === 'leg' && m.path === 'round') want[m.side === 'rear' ? C.BAx : C.FAx] += way * 0.3 * e;
      want[C.CRoll] += way * 0.1 * e;
      want[C.HYaw] -= way * 0.3 * e;
      want[C.PD] += 0.04 * e;
      if (m.limb === 'leg') want[m.side === 'rear' ? C.FYaw : C.BYaw] += way * 0.4 * e;
    } else {
      // (one over the top is bent well over already, as it's drawn: it's not folded any further for having missed)
      const bent = m.path === 'over' ? OVER_BENT : 1;
      want[C.PZ] += 0.075 * e * bent;
      want[C.CPitch] += (m.path === 'up' ? -0.1 : 0.22 * bent) * e;
      want[C.HPitch] -= 0.1 * e;
      want[C.CYaw] += way * 0.2 * e;
      want[C.PD] += (m.path === 'up' ? -0.02 : 0.045 * bent) * e;
      want[m.limb === 'leg' ? C.PPitch : C.BHeel] += (m.limb === 'leg' ? 0.12 : 0.2) * e;
    }
    // (and off balance by it, once: on after it, or round with it, and their feet have to follow)
    if (this.fell === st.n) return;
    this.fell = st.n;
    const [fx, fz] = [Math.sin(body.yaw), Math.cos(body.yaw)];
    const across = m.path === 'round' || m.path === 'spin' ? -way * body.lead * 0.7 : 0;
    // (far enough that a foot has to be put down under them for it: the heavier it was, the further)
    // (one over the top has them bent well over it already: less of the rest)
    const push = (m.limb === 'leg' ? MISSED.leg : MISSED.hand) * Math.max(w, 0.55) * (m.path === 'over' ? 0.75 : 1);
    reel.vx += (fx * (1 - Math.abs(across) * 0.4) + fz * across) * push;
    reel.vz += (fz * (1 - Math.abs(across) * 0.4) - fx * across) * push;
  }
  /** The last one that put them off balance, missing */
  private fell = -1;
  /** One that's been stopped on their arms, or a shin: it comes back off them, and whoever threw it's jarred by it, a little */
  private bounce(st: NonNullable<Fighter['strike']>, m: (typeof STRIKES)[StrikeId]) {
    if (this.bounced === st.n) return;
    this.bounced = st.n;
    const { body } = this;
    const w = clamp(m.damage / 17, 0.3, 1);
    body.push(C.CPitch, -1.2 * w);
    body.push(C.PZ, -0.3 * w);
    body.push(C.HPitch, -0.8 * w);
    if (m.limb === 'hand') body.push(body.isLead(this.aim.limb) ? C.LZ : C.RZ, -1.5 * w);
    else body.push(C.PRoll, (m.side === 'rear' ? 1 : -1) * 0.9 * w);
  }
  private bounced = -1;

  /** Drawn back, the further the longer it's held, and shaking with it; and all of that undone as it goes */
  private windUp(st: NonNullable<Fighter['strike']>, m: Strike, s: (hz: number, at?: number) => number) {
    const { want } = this;
    const k = smooth(0, 0.22, st.load) * (0.62 + 0.38 * st.load) * (st.loading ? 1 : 1 - smooth(m.commit * 0.4, m.hit * 0.75, st.t));
    if (k <= 0) return;
    // (away from whichever side it's to come from)
    const side = m.side === 'lead' ? 1 : -1;
    const shake = st.loading ? 0.012 * st.load * s(9) : 0;
    want[C.CYaw] += 0.36 * side * k + shake;
    want[C.PYaw] += 0.2 * side * k;
    want[C.PD] += 0.055 * k;
    want[C.PZ] -= 0.06 * k;
    want[C.CRoll] += 0.07 * side * k;
    want[C.HYaw] -= 0.1 * side * k;
    if (m.limb === 'leg') {
      want[m.side === 'lead' ? C.FHeel : C.BHeel] += 0.3 * k;
      return;
    }
    const [x, y, z, up] = m.side === 'lead' ? [C.LX, C.LY, C.LZ, C.LUp] : [C.RX, C.RY, C.RZ, C.RUp];
    want[x] += 0.09 * side * k;
    want[y] -= 0.05 * k + shake;
    want[z] -= 0.13 * k;
    want[up] += 0.02 * k;
  }
  private wentTo = 0;
  private stays = (limb: 'hand' | 'leg', landed: Landed) => (landed === 'clean' ? STAYS[limb] : STAYS.blocked);

  private taunt(t: number, s: (hz: number, at?: number) => number) {
    const { want } = this;
    if (this.seed % 2 < 1) {
      // come on, then: the front hand out, and the fingers of it
      const k = smooth(0.1, 0.3, t);
      want[C.CPitch] -= 0.14 * k;
      want[C.HPitch] -= 0.16 * k;
      want[C.LZ] += (0.14 - 0.09 * Math.max(0, s(2.3))) * k;
      want[C.LY] += (-0.12 + 0.07 * Math.max(0, s(2.3))) * k;
      want[C.LRoll] = -1.2 * k;
      want[C.RY] -= 0.2 * k;
      want[C.HRoll] += 0.1 * s(1.1) * k;
    } else {
      // the hands down, and here's my chin
      const k = smooth(0.05, 0.3, t);
      mix(want, { [C.LX]: 0.56, [C.LY]: -0.27, [C.LZ]: 0.22, [C.LEx]: 0, [C.LEy]: -1, [C.LEz]: -0.4, [C.RX]: -0.56, [C.RY]: -0.27, [C.RZ]: 0.22, [C.REx]: 0, [C.REy]: -1, [C.REz]: -0.4, [C.CPitch]: 0.06, [C.HPitch]: -0.16, [C.CYaw]: -0.2, [C.PYaw]: -0.2 }, k);
      want[C.HRoll] += 0.16 * s(1.3) * k;
      want[C.PX] += 0.05 * s(1.3, -0.6) * k;
      want[C.CRoll] += 0.08 * s(1.3, -0.3) * k;
    }
  }

  /** Not fighting: walking in, nose to nose, in the corner, waiting on the cards. Which of those it is comes back */
  private waiting(f: Fighter, s: (hz: number, at?: number) => number): string {
    const { want } = this;
    const go = Math.hypot(this.frame.vx, this.frame.vz);
    mix(want, EASY, 1);
    want[C.CPitch] += 0.014 * s(0.34);
    want[C.LUp] += 0.006 * (1 + s(0.34));
    want[C.RUp] += 0.006 * (1 + s(0.34));
    if (go > 0.35) {
      // (walking: the arms with the other leg)
      const k = smooth(0.35, 1.1, go);
      const [a, b] = [this.body.feet[0], this.body.feet[1]];
      const ahead = ((a.x - b.x) * Math.sin(this.frame.yaw) + (a.z - b.z) * Math.cos(this.frame.yaw)) * f.lead;
      want[C.LZ] -= k * (ahead * 0.75 - 0.03);
      want[C.RZ] += k * (ahead * 0.75 + 0.03);
      want[C.LY] += k * (0.02 + Math.abs(ahead) * 0.12);
      want[C.RY] += k * (0.02 + Math.abs(ahead) * 0.12);
      want[C.CYaw] += k * ahead * 0.35;
      want[C.PD] += k * 0.03;
      return ' walk';
    }
    if (fight.phase === 'corner') {
      // (once there's something to sit on; and up again for the horn)
      this.sat = fight.t > 0.9 && fight.t < BREAK - 0.9;
      if (this.sat) {
        mix(want, SAT, 1);
        want[C.CPitch] += 0.05 * s(0.55);
        want[C.LUp] += 0.012 * (1 + s(0.55));
        want[C.RUp] += 0.012 * (1 + s(0.55));
        return ' sat';
      }
    }
    if (fight.phase === 'faceoff') {
      // (loose, a foot back, and never taking their eyes off them)
      mix(want, { [C.FX]: 0.13, [C.FZ]: 0.13, [C.BX]: -0.14, [C.BZ]: -0.14, [C.BYaw]: -0.5, [C.PYaw]: -0.25, [C.CYaw]: -0.3, [C.LY]: -0.5, [C.LZ]: 0.18, [C.RY]: -0.5, [C.RZ]: 0.16, [C.PD]: 0.04 }, 1);
      want[C.HPitch] += 0.08;
      want[C.PD] += 0.01 * (1 + s(1.5));
      // (gloves touched)
      const k = smooth(0.7, 1, fight.t) * (1 - smooth(1.35, 1.7, fight.t));
      if (k > 0) mix(want, { [C.LX]: 0, [C.LY]: -0.12, [C.LZ]: this.halfway(), [C.LEx]: 0.6, [C.LEy]: -0.9, [C.CPitch]: 0.16, [C.CYaw]: -0.55, [C.LRoll]: 0.8 }, k);
      return ' face';
    }
    if (fight.phase === 'walkout') {
      // loosening up: from foot to foot, and the shoulders shaken out
      want[C.PX] += 0.05 * s(0.8);
      want[C.PD] += 0.02 * (1 + s(1.6));
      want[C.LX] += 0.04 * s(1.6);
      want[C.RX] -= 0.04 * s(1.6, 0.7);
      want[C.LUp] += 0.02 * (1 + s(0.8));
      want[C.RUp] += 0.02 * (1 - s(0.8));
      want[C.HRoll] += 0.16 * s(0.4);
    }
    return '';
  }

  /** As far as the middle of the two of them, from the neck (as the drawings have it): where their gloves meet */
  private halfway(): number {
    const [a, b] = fight.fighters;
    return clamp((Math.hypot(a.x - b.x, a.z - b.z) / 2 - 0.045) / this.body.arm - 0.02, 0.3, 0.62);
  }

  /** What's being thrown, and who at: where it's to end, and how far they've to go to get it there */
  private reachFor(f: Fighter, dt: number, foe: Actor | null) {
    const { aim, body } = this;
    const st = f.act === 'strike' && f.strike && !f.strike.feint ? f.strike : null;
    const fresh = !!st && !!foe && aim.n !== st.n;
    if (st && foe && fresh) {
      const m = STRIKES[st.id];
      Object.assign(aim, { n: st.n, id: st.id, limb: (m.side === 'lead') === (f.lead === 1) ? 0 : 1, landed: null, block: 0, stepped: false, dragged: false, fromX: body.carryX, fromZ: body.carryZ, leg: -1, nearer: 0 });
      this.mark(foe, null, aim.at);
      aim.off.set(0, 0, 0);
    }
    if (!st) aim.n = -1;
    // (a leg that's landed on something and is held there's left as it landed: its knee's not turned about under it)
    const kick = st && STRIKES[st.id].limb === 'leg' ? STRIKES[st.id] : null;
    body.landedLeg = kick ? aim.limb : -1;
    // (and on its way there, over the last of it: drawn up at the start of one, the knee's still its own to turn)
    body.landedBy = !st || !kick ? 0 : st.landed === 'clean' || st.landed === 'blocked' || st.landed === 'checked' ? 1 : smooth(kick.hit * KNEE_OWN, kick.hit * KNEE_SET, st.t) * (1 - smooth(kick.hit, kick.hit + KNEE_BACK, st.t));
    if (!st || !foe) {
      const k = Math.exp(-dt * 7);
      body.goX *= k;
      body.goZ *= k;
      aim.far *= k;
      this.carry(dt, -1);
      return;
    }
    const m = STRIKES[st.id];
    const fo = fight.fighters[f.who ? 0 : 1];
    aim.landed = st.landed;
    // what'll come of it, as things are: the fight's own rule for it. Their guard in the way, and it's that it's going to end on
    const will = st.landed ?? meet({ strike: m, far: Math.min(m.reach, Math.hypot(fo.x - f.x, fo.z - f.z)), off: 0, act: fo.act, t: fo.t + (m.hit - st.t) / st.pace, slipTo: fo.slipTo, from: aim.limb ? 1 : -1, block: fo.block, low: fo.low, guard: fo.guard }).landed;
    const block = will === 'blocked' || will === 'checked';
    aim.block += ((block ? 1 : 0) - aim.block) * (1 - Math.exp(-dt * (st.landed ? 60 : 34)));
    // off the line of it already: it goes where they were
    // (and nobody's leg follows them down to the floor)
    const gone = fo.act === 'down' || fo.act === 'out' || fo.act === 'folded' || ((fo.act === 'slip' || fo.act === 'duck' || fo.act === 'pull') && m.zone === 'head' && st.landed !== 'clean' && (st.landed !== null || will !== 'clean'));
    if (!gone && st.landed !== 'slipped' && st.landed !== 'missed') {
      this.mark(foe, st.landed, t1);
      // (a guard that's only just come up is nearer than where it was going, and it's past there by now: it comes back off that,
      // over a few frames, and isn't snatched back onto it in one)
      const back = !fresh && (t1.x - aim.at.x) * aim.ux + (t1.z - aim.at.z) * aim.uz < -BACK;
      aim.at.lerp(t1, fresh ? 1 : 1 - Math.exp(-dt * (back ? COMES_BACK[m.limb] : st.landed ? 90 : 50)));
      // (but they're not stepped in any further for where it's still on its way back from)
      aim.nearer = Math.max(0, (aim.at.x - t1.x) * aim.ux + (aim.at.z - t1.z) * aim.uz);
    }
    // how far that is from where the shoulder, or the hip, is going to be; and how far this one's meant to be at from there
    if (st.t < m.hit) {
      const at = this.whereAt(m.hit);
      const kick = m.limb === 'leg' && m.path === 'round';
      let L = m.limb === 'hand' ? body.upper + body.fore : body.thigh + body.shin * (kick ? DOWN_SHIN[m.zone] : 1) + (st.id === 'teep' ? 0.1 : m.path === 'spin' ? 0.05 : 0) * body.leg;
      const straight = m.limb === 'leg' ? 0.965 : m.path === 'straight' ? 0.985 : m.path === 'spin' ? 0.97 : m.path === 'over' ? 0.9 : m.path === 'up' ? 0.74 : 0.77;
      // (a long way in, and their hips are down between their feet for it, and the shoulder with them)
      const legs = (body.thigh + body.shin) * 0.985;
      const wide = Math.min(legs * 0.9, Math.max(0, aim.far) + 0.26 * body.leg);
      const drop = m.limb === 'hand' ? Math.max(0, body.high(this.then[C.PD]) - Math.sqrt(legs * legs - wide * wide) - body.sunk) : 0;
      const [x, y, z] = [aim.at.x - at.x, aim.at.y - at.y + drop, aim.at.z - at.z];
      const flat = Math.hypot(x, z) || 1;
      const short = () => flat - Math.sqrt(Math.max(0.01, (L * straight) ** 2 - y * y));
      const k = fresh ? 1 : 1 - Math.exp(-dt * 24);
      // (the way to them: and right on top of them, where that's any way at all, the way they're facing)
      const [bx, bz] = [x + Math.sin(body.yaw) * 0.3, z + Math.cos(body.yaw) * 0.3];
      const b = Math.hypot(bx, bz) || 1;
      aim.ux = bx / b;
      aim.uz = bz / b;
      if (kick) {
        const more = clamp((short() - 0.16) / body.shin, 0, INSTEP - DOWN_SHIN[m.zone]);
        aim.down += (DOWN_SHIN[m.zone] + more - aim.down) * k;
        L += body.shin * more;
      }
      // (and somebody who's out of it altogether isn't thrown themselves at: it's short, and they know it)
      const most = FURTHEST[m.limb] / body.leg;
      const need = short() - aim.nearer;
      const over = Math.max(0, Math.hypot(fo.x - f.x, fo.z - f.z) - m.reach);
      // (and no nearer than chest to chest, if they're both coming)
      let room = (foe.body.hips.x - body.x) * aim.ux + (foe.body.hips.z - body.z) * aim.uz - CLOSEST * body.leg;
      // (nor with a thigh into one of theirs: as far as they've come by now, and what there is between the two that are in each
      // other's way from there. It's whoever's stepping in that stops short: being pushed off again, after, is too late to be seen to)
      const went = body.carryX * aim.ux + body.carryZ * aim.uz;
      const thick = THIGHS * (body.leg + foe.body.leg) * 0.5;
      for (const i of [0, 1] as const)
        for (const j of [0, 1] as const) {
          nearest(body.hip[i], body.knee[i], foe.body.hip[j], foe.body.knee[j], t1, t2);
          t3.subVectors(t2, t1);
          const along = t3.x * aim.ux + t3.z * aim.uz;
          const beside = t3.lengthSq() - along * along;
          // (and with them stepping in as well, only half of what's between the two is this one's to take)
          if (along > 0 && beside < thick * thick) room = Math.min(room, went + (along - Math.sqrt(thick * thick - beside)) * (foe.aim.n !== -1 && foe.aim.far > 0.05 ? 0.5 : 1));
        }
      // (nor onto a leg that's up at them, kicking: it's the middle of them that'd be through that)
      for (const j of [0, 1] as const) {
        const [h, kn] = [foe.body.hip[j], foe.body.knee[j]];
        if (kn.y < h.y - RAISED * foe.body.thigh) continue;
        // (the middle of them as it'll be when it lands, that `whereAt` has just left it as, and as far in as they've come by now)
        t5.set(body.hips.x + body.carryX, body.hips.y, body.hips.z + body.carryZ);
        t6.set(body.neck.x + body.carryX, body.neck.y, body.neck.z + body.carryZ);
        nearest(t5, t6, h, kn, t1, t2);
        t3.subVectors(t2, t1);
        const along = t3.x * aim.ux + t3.z * aim.uz;
        const beside = t3.lengthSq() - along * along;
        const wide = MIDDLES * (body.leg + foe.body.leg) * 0.5;
        if (along > 0 && beside < wide * wide) room = Math.min(room, went + along - Math.sqrt(wide * wide - beside));
      }
      // (and right on top of them there's some room to be made for it, back off the front foot)
      // (and with the two of them closing as it's thrown, there's less of it by the time it lands than there is now: some of what's
      // still to close is left for that, and not stepped into ahead of it)
      room += Math.min(0, (fo.vx - f.vx) * aim.ux + (fo.vz - f.vz) * aim.uz) * Math.max(0, (m.hit - st.t) / st.pace) * CLOSING;
      const go = clamp(need, ROOM, Math.max(ROOM, Math.min(room, Math.max(0.2, most * (1 - 2.5 * over)))));
      aim.far += (go - aim.far) * k;
      body.goX = aim.ux * aim.far;
      body.goZ = aim.uz * aim.far;
      // a punch from further off is stepped in with: the front foot goes with it, and the back one's brought up after
      const front = (f.lead === 1 ? 0 : 1) as 0 | 1;
      if (m.limb === 'hand' && !aim.stepped && aim.far > 0.09 && st.t < m.hit * 0.45) {
        aim.stepped = true;
        if (body.feet[front].k >= 1) body.stepNow(front, clamp(m.hit * 0.75, 0.11, 0.2));
      }
      // (and from a long way off, sooner than that: left where it is till the front one's nearly down, they're sat down between the two)
      if (m.limb === 'hand' && !aim.dragged && aim.far > 0.24 * body.leg && body.feet[front].k > 0.45 - SOONER * smooth(0.3, 0.55, aim.far / body.leg) && body.feet[front ? 0 : 1].k >= 1) {
        aim.dragged = true;
        body.stepNow(front ? 0 : 1, 0.15);
      }
      // a kick's stepped into: the other foot goes first
      if (m.limb === 'leg' && !aim.stepped && st.t < m.hit * 0.3) {
        aim.stepped = true;
        const stood = (aim.limb ? 0 : 1) as 0 | 1;
        if (body.feet[stood].k >= 1) body.stepNow(stood, m.hit * 0.4);
      }
    } else {
      const k = Math.exp(-dt * (3.4 / (m.end - m.hit)) * smooth(0, 0.12, st.t - m.hit));
      body.goX *= k;
      body.goZ *= k;
    }
    // (a little ahead of itself, for it to be there by then)
    this.carry(dt, smooth(0, m.hit * 0.97, st.t + 0.034 * st.pace));
  }
  /** Their weight after their feet: to there from wherever it was when they began it, this much of it; or, with nothing on, back over them */
  private carry(dt: number, much: number) {
    const { body, aim } = this;
    if (dt <= 0) return;
    const w = much >= 0 ? 55 : 9;
    const e = Math.exp(-w * dt);
    for (const [c, v, from, go] of [['carryX', 'carryVX', aim.fromX, body.goX], ['carryZ', 'carryVZ', aim.fromZ, body.goZ]] as const) {
      const to = much >= 0 ? from + (go - from) * much : 0;
      const off = body[c] - to;
      const j = body[v] + w * off;
      body[c] = to + (off + j * dt) * e;
      body[v] = (body[v] - w * j * dt) * e;
    }
  }

  /** Where the shoulder (or the hip) this one's thrown from will be, `t` into it, before they've gone any further to reach */
  private whereAt(t: number): THREE.Vector3 {
    const { body, aim, then } = this;
    then.set(GUARD);
    strikeAt(aim.id, t, then);
    keep.set(body.at);
    const [cx, cz] = [body.carryX, body.carryZ];
    body.at.set(then);
    body.carryX = body.carryZ = 0;
    body.trunk();
    t4.copy(STRIKES[aim.id].limb === 'hand' ? body.shoulder[aim.limb] : body.hip[aim.limb]);
    body.at.set(keep);
    [body.carryX, body.carryZ] = [cx, cz];
    return t4;
  }

  /** The place on them it's for, into `to` */
  private mark(foe: Actor, landed: Landed | null, to: THREE.Vector3) {
    const { aim, body } = this;
    const b = foe.body;
    const m = STRIKES[aim.id];
    // which side of them it's coming at: a right hand's at their left, face to face; and one that's come all the way round is at the other
    const mine = (aim.limb === 0 ? 1 : -1) * (m.path === 'spin' && m.limb === 'hand' ? -1 : 1);
    const theirs = Math.cos(body.yaw) * Math.cos(b.yaw) + Math.sin(body.yaw) * Math.sin(b.yaw) > 0 ? mine : -mine;
    const arm = theirs > 0 ? 0 : 1;
    if (m.zone === 'head') {
      const q = b.qHead;
      if (m.path === 'straight') to.set(0, 0.07, 0.125);
      else if (m.path === 'up') to.set(theirs * 0.008, 0.02, 0.085);
      else if (m.path === 'over') to.set(theirs * 0.05, 0.1, 0.1);
      else if (m.path === 'spin') to.set(theirs * 0.066, 0.08, 0.06);
      else if (m.limb === 'leg') to.set(theirs * 0.074, 0.05, 0.03);
      else to.set(theirs * 0.062, 0.055, 0.068);
      to.applyQuaternion(q).add(b.neck);
    } else if (m.zone === 'body') {
      const k = b.leg;
      if (m.path === 'round') to.set(theirs * 0.135, m.limb === 'leg' ? 0.2 : 0.17, m.limb === 'leg' ? 0.035 : 0.055);
      else to.set(0, aim.id === 'teep' ? 0.1 : m.path === 'spin' ? 0.13 : 0.17, 0.1);
      if (m.path === 'round' && m.limb === 'leg') {
        // (a shin's laid along their side from where it's kicked from, and not along whichever way their chest is turned: on the
        // side they've turned away, the end of it was 6 to 9 cm into their ribs)
        to.x = 0;
        to.multiplyScalar(k).applyQuaternion(b.qChest).add(b.waist);
        to.addScaledVector(side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine), FLANK * k);
      } else to.multiplyScalar(k).applyQuaternion(b.qChest).add(b.waist);
    } else {
      // (whichever's the nearer: and not one and then the other, with the two of them as near)
      // (nor, once it's on one, the other for that one having been kicked out from under them)
      const leg = (aim.leg = landed && aim.leg !== -1 ? aim.leg : kicked(b, body, aim.leg));
      const [h, kn] = [b.hip[leg], b.knee[leg]];
      to.lerpVectors(h, kn, 0.62);
      // (the outside of it, toward whoever's kicking)
      side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine);
      to.addScaledVector(side, 0.068 * b.leg);
      to.x -= Math.sin(body.yaw) * 0.02;
      to.z -= Math.cos(body.yaw) * 0.02;
    }
    if (aim.block > 0.001 || landed === 'blocked' || landed === 'checked') {
      const toward = t3.set(-Math.sin(body.yaw), 0, -Math.cos(body.yaw));
      if (m.zone === 'leg') {
        const leg = b.isLead(0) ? 0 : 1;
        t2.lerpVectors(b.knee[leg], b.ankle[leg], 0.4).addScaledVector(toward, 0.05);
      } else if (m.path === 'straight' || m.path === 'up' || (m.path === 'spin' && m.limb === 'leg')) {
        // both gloves, together in front (and a heel thrust straight back's met there too: it's not come round the side)
        t2.addVectors(b.fist[0], b.fist[1]).multiplyScalar(0.5);
        if (m.path === 'up' || m.zone === 'body') t2.addScaledVector(b.elbow[0], 0.5).addScaledVector(b.elbow[1], 0.5).multiplyScalar(0.5);
        t2.addScaledVector(toward, m.path === 'up' ? 0.02 : 0.05);
      } else {
        side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine);
        t2.lerpVectors(b.elbow[arm], b.fist[arm], m.zone === 'body' ? 0.12 : 0.62).addScaledVector(side, 0.045).addScaledVector(toward, 0.01);
      }
      to.lerp(t2, aim.block);
    }
    // (and that's where the skin is: how thick what's hitting it is, on top)
    if (m.limb === 'hand') {
      const g = m.path === 'round' ? 0.3 : 1;
      to.x -= Math.sin(body.yaw) * GLOVE * g;
      to.z -= Math.cos(body.yaw) * GLOVE * g;
    } else if (m.path === 'round') {
      side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine);
      to.addScaledVector(side, SHIN);
    }
  }

  /** How far each hand and each foot is from where it's drawn to be, for something it's landing on; what of that's left over from the last thing
      it was landing on; and how fast that's going */
  private readonly bent = [v3(), v3(), v3(), v3()];
  /** Where a hand landed, from their own chest, and how much it's kept there after: jammed up against somebody, see `bend` */
  private readonly jammed = { n: -1, at: v3(), much: 0 };
  private readonly left = [v3(), v3(), v3(), v3()];
  /** How far each glove's given way to one of theirs coming through it */
  private readonly shove = [v3(), v3()];
  /** How far out round them each foot's gone, coming back down off them: see `land` */
  private readonly wide = [v3(), v3()];
  /** Each arm's elbow and fist: where they'll be this time, going on as they were last drawn; and where they were then */
  readonly drawn = [[v3(), v3()], [v3(), v3()]];
  readonly drawnAt = [[v3(), v3()], [v3(), v3()]];
  private readonly leftV = [v3(), v3(), v3(), v3()];
  private readonly bentV = [v3(), v3(), v3(), v3()];
  private landing = -1;

  /** The arms and the legs, everybody being where they are by now; and whatever's being thrown, onto who it's at. Nothing's
      let go of at once, though: whatever it was bent by to land goes in its own time, whatever they're doing by then */
  land(f: Fighter, foe: Actor | null, dt: number) {
    const { body, aim } = this;
    if (this.doll) {
      for (let q = 0; q < 4; q++) for (const v of [this.bent[q], this.left[q], this.leftV[q], this.bentV[q]]) v.set(0, 0, 0);
      for (const v of [...this.shove, ...this.wide]) v.set(0, 0, 0);
      return;
    }
    body.solve();
    const st = f.act === 'strike' && f.strike && !f.strike.feint && foe && aim.n === f.strike.n ? f.strike : null;
    const limb = st ? (STRIKES[st.id].limb === 'hand' ? 0 : 2) + aim.limb : -1;
    const n = st ? st.n : -1;
    const fresh = n !== this.landing;
    this.landing = n;
    for (let q = 0; q < 4; q++) {
      const [was, left, v] = [this.bent[q], this.left[q], this.leftV[q]];
      const i = (q % 2) as 0 | 1;
      const now = q === limb ? this.bend(st!, dt) : NONE;
      // (what it's bent by isn't the last blow's any more: the difference is what's left over)
      if (fresh) {
        left.add(was).sub(now);
        // (and it's still going as it was: what it was bent by was on its way off, and that's not stopped dead for being the last blow's)
        v.copy(this.bentV[q]).clampLength(0, CARRIED);
      } else if (dt > 0) this.bentV[q].subVectors(now, was).divideScalar(dt);
      was.copy(now);
      if (dt > 0) {
        const e = Math.exp(-LETS_GO * dt);
        for (const c of ['x', 'y', 'z'] as const) {
          const j = v[c] + LETS_GO * left[c];
          left[c] = (left[c] + j * dt) * e;
          v[c] = (v[c] - LETS_GO * j * dt) * e;
        }
      }
      // (and a glove that's where a punch is coming through gives way to it: out to its own side, and round it. One that's landed
      // clean on them has got past their hands, and it was through one of them to do it: a glove in a glove, most of the frames
      // one lands. Not one that's for their guard, though: that's where it's stopped)
      const push = q < 2 ? this.shove[i] : NONE;
      if (q < 2 && dt > 0) {
        t6.set(0, 0, 0);
        const theirs = foe?.aim;
        if (foe && theirs && theirs.n >= 0 && q !== limb && STRIKES[theirs.id].limb === 'hand') {
          const least = (GLOVES * (body.leg + foe.body.leg)) / 2;
          // (the whole of the arm it's on the end of, as it was last drawn: bent to where it's going, that is)
          const [el, fi] = foe.drawn[theirs.limb];
          t4.subVectors(fi, el);
          const along = clamp(t5.subVectors(body.fist[i], el).dot(t4) / Math.max(1e-6, t4.lengthSq()), 0.25, 1);
          t5.addScaledVector(t4, -along);
          const d = t5.length();
          if (d < least) {
            const mine = i ? -1 : 1;
            t4.copy(t5);
            if (d > 1e-4) t5.divideScalar(d);
            t5.x += Math.cos(body.yaw) * mine * ASIDE;
            t5.z -= Math.sin(body.yaw) * mine * ASIDE;
            // (as far that way as has it clear: which is further than it's in by, going out to the side and not straight off it)
            const on = t4.dot(t5.normalize());
            t6.copy(t5).multiplyScalar((Math.sqrt(on * on + least * least - d * d) - on) * (1 - smooth(0.1, 0.5, theirs.block)));
          }
        }
        push.lerp(t6, 1 - Math.exp(-dt * (t6.lengthSq() > push.lengthSq() ? GIVES_WAY : 9)));
        if (push.lengthSq() < 1e-8) push.set(0, 0, 0);
      }
      // (working out how far it's to be bent's moved it: it's put back, or on to there, either way)
      if (q !== limb && was.lengthSq() + left.lengthSq() + push.lengthSq() + (q < 2 ? 0 : this.wide[i].lengthSq()) < 1e-10) continue;
      if (q < 2) {
        body.handAt(i, t1, t2);
        body.clearOf(t1, i);
        t3.copy(t1);
        t1.add(was).add(left);
        if (push.lengthSq() > 0) body.clearOfHead(t1.add(push), i);
        body.shoulderBack(i);
        // (what's left of what the last one was bent by is where they were then: and brought home through it, hit, the hand's been
        // sent to its own shoulder, to the centimetre. There's no arm that goes there: the elbow was anywhere, a different way every
        // frame, and the forearm through their ribs. It's no nearer the shoulder than that, out the way it is from there, or, right
        // on it, the way it'd be with nothing left over. Not by much, and no further than the pose has it: a guard held up's a hand
        // by its own shoulder, and at most of a forearm it was pushed 11 cm out of one, and back the frame a jab was thrown from it)
        {
          const S = body.shoulder[i];
          const least = Math.min(OFF_SHOULDER * body.fore, t3.distanceTo(S));
          const d = t1.distanceTo(S);
          if (d < least) {
            t4.subVectors(t3, S);
            if (t4.lengthSq() > 1e-8) t4.normalize();
            else t4.set(0, -1, 0);
            t5.subVectors(t1, S).divideScalar(least).addScaledVector(t4, 2 * (1 - d / least));
            if (t5.lengthSq() < 1e-6) t5.copy(t4);
            t1.copy(S).addScaledVector(t5.normalize(), least);
          }
        }
        body.reach(i, t1, t2);
      } else {
        const air = body.foot(i, t1, t2);
        t1.add(was).add(left);
        t1.y = Math.max(t1.y, Math.min(0.07, t1.y - was.y - left.y));
        // (and a kick that's come round onto them comes back off them the way it went: out round the side of them it landed on. Let
        // go of from there it's drawn straight to where it'd be by now, and from close in that's down through their neck and their
        // chest, the foot having been round the back of them: 6 to 14 cm into them, on its way)
        const round = this.wide[i];
        if (dt > 0) {
          t6.set(0, 0, 0);
          if (q === limb && foe && STRIKES[st!.id].path === 'round' && st!.landed === 'clean') {
            const mine = aim.limb === 0 ? 1 : -1;
            side.set(Math.cos(body.yaw) * mine, 0, -Math.sin(body.yaw) * mine);
            const leg = STRIKES[st!.id].zone === 'leg' ? aim.leg : -1;
            roundTrunk(t6, side, t1, foe.body, 0.045 * body.leg + WELL_OFF, leg);
            roundTrunk(t6, side, t5.set(0, -0.045, 0.14).multiplyScalar(body.leg).applyQuaternion(body.footTurn(i)).add(t1), foe.body, 0.032 * body.leg + WELL_OFF, leg);
            roundTrunk(t6, side, t5.set(0, -0.045, -0.04).multiplyScalar(body.leg).applyQuaternion(body.footTurn(i)).add(t1), foe.body, 0.032 * body.leg + WELL_OFF, leg);
            t6.multiplyScalar(smooth(0, COMES_OFF, st!.t - STRIKES[st!.id].hit));
          }
          round.lerp(t6, 1 - Math.exp(-dt * (t6.lengthSq() > round.lengthSq() ? ROUND_THEM : BACK_IN)));
          if (round.lengthSq() < 1e-8) round.set(0, 0, 0);
        }
        t1.add(round);
        body.offTrunk(t1, air);
        body.stretch(i, t1, t2, air);
      }
    }
  }

  /** How far from where it's drawn whatever they're throwing is to be, this far into it */
  private bend(st: NonNullable<Fighter['strike']>, dt: number): THREE.Vector3 {
    const { body, aim, then, now } = this;
    const m = STRIKES[st.id];
    const landed = st.landed === 'clean' || st.landed === 'blocked' || st.landed === 'checked';
    const past = st.t - m.hit;
    const hold = st.landed ? this.stays(m.limb, st.landed) : 0;
    // (a leg that's landed comes back the way it went, from where it landed: it's not let go to where it was drawn, further on through
    // them, till it's most of the way home)
    const back = m.end - m.hit;
    const much = past < 0 ? smooth(m.hit * 0.2, m.hit, st.t) : !landed ? 1 - smooth(0.02, back * 0.7, past) : m.limb === 'leg' && m.path !== 'spin' && st.landed === 'clean' ? 1 - smooth(back * 0.4, back * 0.82, past) : 1 - smooth(hold, hold + Math.max(0.1, back * 0.42), past);
    if (much <= 0) return NONE;
    then.set(GUARD);
    strikeAt(aim.id, m.hit, then);
    now.set(GUARD);
    strikeAt(aim.id, this.wentTo, now);
    const i = aim.limb;
    const lead = body.isLead(i);
    if (m.limb === 'hand') {
      const k = lead ? C.LX : C.RX;
      body.handAt(i, t1, t2);
      body.clearOf(t1, i);
      if (past < 0) {
        // where it's going to be, from where it is and how much more there is of it drawn (one that's coming round with them's all of the
        // way there at the end, from wherever it is)
        t3.set((then[k] - now[k]) * body.lead, then[k + 1] - now[k + 1], then[k + 2] - now[k + 2]).multiplyScalar(m.path === 'spin' ? 0 : body.arm);
        t3.applyAxisAngle(UP, body.yaw + body.lead * body.at[C.Turn]).add(t1);
        aim.off.subVectors(aim.at, t3);
        // (one thrown straight, that is: a hook's drawn back before it's swung, and is all of the way out in the last few frames)
        // (and it's bent there as the arm goes out, not as the time does: right on top of them what it's for is a hand's breadth from
        // their own chin, most of an arm short of where it's drawn going, and half of that taken off a hand that's not left yet is
        // a fist behind their own neck with the forearm through their chest)
        const [gx, gy, gz] = [then[k] - GUARD[k], then[k + 1] - GUARD[k + 1], then[k + 2] - GUARD[k + 2]];
        const all = gx * gx + gy * gy + gz * gz;
        this.gone = all < 0.01 ? 1 : clamp(((now[k] - GUARD[k]) * gx + (now[k + 1] - GUARD[k + 1]) * gy + (now[k + 2] - GUARD[k + 2]) * gz) / all, 0, 1);
      } else if (landed) {
        // (it stays on what it landed on: but landed right up by its own shoulder, with the two of them on top of each other, what it
        // landed on's as likely to fall in through that shoulder, and a hand asked to be there has its elbow anywhere at all, and
        // somewhere else the next frame. That near, it's left where it landed, from their own chest, and they come off it)
        const { jammed } = this;
        if (jammed.n !== st.n) {
          jammed.n = st.n;
          jammed.much = 1 - smooth(JAMMED[0], JAMMED[1], aim.at.distanceTo(body.shoulder[i]) / Math.max(1e-3, body.upper + body.fore));
          jammed.at.subVectors(aim.at, body.waist).applyQuaternion(q1.copy(body.qChest).invert());
        }
        t3.copy(jammed.at).applyQuaternion(body.qChest).add(body.waist).lerp(aim.at, 1 - jammed.much);
        aim.off.subVectors(t3, t1);
      }
    } else {
      const c = lead ? C.FAir : C.BAir;
      const air = body.foot(i, t1, t2);
      if (past < 0 || landed) {
        // (the ankle that has what they're hitting with on it)
        if (past < 0) t3.set((then[c + 1] - now[c + 1]) * body.lead, then[c + 2] - now[c + 2], then[c + 3] - now[c + 3]).multiplyScalar(body.leg).applyAxisAngle(UP, body.yaw).add(t1);
        if (past < 0) {
          // (and a foot that's come round with them, the same: from right up by them, it's pulled back to what it's for through the thigh
          // they're stood on, still chambered. One swung straight up is steered round that leg by being bent early, and is left as it was)
          const [gx, gy, gz] = [then[c + 1] - GUARD[c + 1], then[c + 2] - GUARD[c + 2], then[c + 3] - GUARD[c + 3]];
          const all = gx * gx + gy * gy + gz * gz;
          this.gone = all < 0.01 ? 1 : clamp(((now[c + 1] - GUARD[c + 1]) * gx + (now[c + 2] - GUARD[c + 2]) * gy + (now[c + 3] - GUARD[c + 3]) * gz) / all, 0, 1);
        }
        else t3.copy(t1);
        t4.copy(t3);
        for (let n = 0; n < 4; n++) {
          body.stretch(i, t4, t2, air, true);
          this.tip(false, i, side);
          // (from the ankle to what's hitting them, and no more than that: with it still out of reach there's no getting any nearer by asking)
          t4.copy(body.ankle[i]).sub(side).add(aim.at);
        }
        aim.off.subVectors(t4, t3);
      }
    }
    // (what it's for can be somewhere else all at once, when it lands on somebody who's in the middle of something: it's gone after, not
    // jumped to)
    // (and once it's landed, and stayed as long as it's staying, it's on its way back: it's not theirs to push about any more, however
    // they're thrown around by it. It only goes after them slowly, from there)
    const done = landed && past > hold;
    // (and on its way there, where it's to be bent to's worked out again every frame, from where they both are: with what it's for
    // out of reach, that's a different answer each time. It's come round to, not taken as it comes)
    if (this.aimed.n === st.n && dt > 0 && past < 0 && m.path !== 'spin') aim.off.lerpVectors(this.aimed.off, aim.off, 1 - Math.exp(-dt * SETTLES));
    if (this.aimed.n === st.n && dt > 0 && (m.path !== 'spin' || done)) {
      const far = t3.subVectors(aim.off, this.aimed.off).length();
      const chases = CHASES[m.limb];
      const most = (done ? chases + (LEAVES - chases) * smooth(hold, hold + 0.12, past) : chases) * dt;
      if (far > most) aim.off.copy(this.aimed.off).addScaledVector(t3, most / far);
    }
    this.aimed.n = st.n;
    this.aimed.off.copy(aim.off);
    out.copy(aim.off).multiplyScalar(past < 0 && (m.path === 'straight' || m.path === 'spin') ? Math.min(much, m.path === 'spin' && m.limb === 'hand' ? SPUN_EARLY + (1 - SPUN_EARLY) * this.gone : this.gone) : much);
    return out;
  }
  /** How much of the way out a hand or a foot that's being thrown is drawn, yet */
  private gone = 1;
  private readonly aimed = { n: -1, off: v3() };

  /** What they're hitting with, as it's drawn, and where it's meant to be (null: they're not hitting anything) */
  touch(foe: Actor): { with: THREE.Vector3; on: THREE.Vector3 } | null {
    const { aim } = this;
    if (aim.n < 0) return null;
    const m = STRIKES[aim.id];
    const on = v3();
    this.mark(foe, aim.landed, on);
    return { with: this.tip(m.limb === 'hand', aim.limb, v3()), on };
  }
  /** The knuckles, the shin, the ball of the foot or the heel: whichever it's with */
  private tip(hand: boolean, i: 0 | 1, to: THREE.Vector3): THREE.Vector3 {
    const { body, aim } = this;
    const m = STRIKES[aim.id];
    if (hand) return to.copy(body.fist[i]);
    if (aim.id === 'teep') return to.copy(body.ball[i]);
    if (m.path === 'spin') return to.set(0, -0.055, -0.05).applyQuaternion(body.footTurn(i)).add(body.ankle[i]);
    return to.lerpVectors(body.knee[i], body.ankle[i], aim.down);
  }

  /** Off their feet: limp from however they were, and the blow still in them */
  private fall(f: Fighter, dt: number, foe: Actor | null) {
    const { body } = this;
    const floored = f.act === 'down' || f.act === 'out';
    if (!floored && !(f.act === 'rise' && this.doll)) {
      this.doll = null;
      return;
    }
    if (!this.doll) {
      // (from however they were last seen: and what was loose of them's going on the way it was)
      const soft = this.soft;
      if (!soft) body.write();
      body.unhunch();
      const d = (this.doll = letGo(body.build(), 1, hinged(this.started ? this.seen : stanceOfRig(body.rig), this.fixed), body.vx * 0.5, 0, body.vz * 0.5, this.seed % 1));
      d.whole = true;
      // (and however they were drawn, past what a joint of theirs goes to or not: it's let be, and taken back to that a bit at a time)
      d.twisted = { by: [], over: EASED };
      if (soft) {
        for (const i of [Part.Chest, Part.Head, Part.ArmL, Part.ArmR, Part.ForeL, Part.ForeR]) {
          const [to, from] = [d.bodies[i], soft.bodies[i]];
          Object.assign(to, { vx: from.vx * 0.6, vy: from.vy * 0.6, vz: from.vz * 0.6, wx: from.wx * 0.6, wy: from.wy * 0.6, wz: from.wz * 0.6 });
        }
      }
      // (and every bit of them going on as it was seen to be going: a hand that was on its way out, a foot that was up and round, doesn't
      // stop dead where it was for their having been put down. No quicker than a limb's let go, though: it was thrown, and isn't now)
      if (this.started && this.seenOver > 0) {
        const was = letGo(body.build(), 1, hinged(this.before, this.fixed), 0, 0, 0, this.seed % 1);
        const h = 1 / this.seenOver;
        d.bodies.forEach((to, i) => {
          const from = was.bodies[i];
          t1.set(to.x - from.x, to.y - from.y, to.z - from.z).multiplyScalar(h).clampLength(0, WENT);
          q1.set(to.qx, to.qy, to.qz, to.qw).multiply(q2.set(-from.qx, -from.qy, -from.qz, from.qw));
          t2.set(q1.x, q1.y, q1.z).multiplyScalar((q1.w < 0 ? -2 : 2) * h).clampLength(0, SPUN);
          Object.assign(to, { vx: t1.x, vy: t1.y, vz: t1.z, wx: t2.x, wy: t2.y, wz: t2.z });
        });
      }
      this.soft = null;
      this.blows.length = 0;
      const e = [...fight.events].reverse().find((k) => k.kind === 'land' && k.on === f.who && k.landed === 'clean');
      const p = 0.55 + 0.6 * clamp(e?.power ?? 0.7, 0, 1);
      const out = f.act === 'out';
      d.tone = out ? 0.12 : 0.45;
      let [dx, dy, dz] = [e?.dx ?? 0, e?.dy ?? 0, e?.dz ?? 0];
      if (!dx && !dz && foe) {
        const y = foe.body.yaw;
        const across = e?.strike && STRIKES[e.strike].path === 'round' ? (foe.aim.limb === 0 ? -0.8 : 0.8) : 0;
        [dx, dz] = [Math.sin(y) * (1 - 0.4 * Math.abs(across)) + Math.cos(y) * across, Math.cos(y) * (1 - 0.4 * Math.abs(across)) - Math.sin(y) * across];
        dy = e?.strike && STRIKES[e.strike].path === 'up' ? 0.9 : 0;
      }
      const give = (part: Part, k: number, up = 0) => push(d, part, dx * k * p, (dy * k + up) * p, dz * k * p);
      if (e?.zone === 'leg') {
        for (const part of f.lame === 1 ? [Part.ThighL, Part.ShinL, Part.FootL] : [Part.ThighR, Part.ShinR, Part.FootR]) give(part, 3.4, 0.6);
        give(Part.Hips, 0.7, -0.6);
        give(Part.Chest, -0.6, -0.4);
        tumble(d, dz * 1.2, 0, -dx * 1.2);
      } else if (e?.zone === 'body') {
        give(Part.Hips, 1.5, -0.4);
        give(Part.Chest, 0.4, -0.9);
        give(Part.Head, 0, -0.8);
        for (const part of [Part.ThighL, Part.ThighR]) give(part, 1, -0.3);
      } else {
        const kick = !!e?.strike && STRIKES[e.strike].limb === 'leg';
        give(Part.Head, kick ? 4.6 : 3.6, 0.5);
        give(Part.Chest, kick ? 2.3 : 1.7);
        give(Part.Hips, 0.7, -0.5);
        for (const part of [Part.ArmL, Part.ArmR]) give(part, 1.4);
        // (over the way it was going, and a bit of a turn with it)
        tumble(d, dz * 0.9 * p, (dx * Math.cos(body.yaw) - dz * Math.sin(body.yaw)) * 1.6 * p, -dx * 0.9 * p);
      }
      f.lay = null;
      this.limp = 1;
      this.together = 0;
      this.kinned = false;
      stanceOf(d, this.lying);
    }
    const d = this.doll;
    this.pull(f, d, dt);
    // (whoever's stood there's in the way of them)
    others.length = 0;
    if (foe && !foe.doll) {
      others.push({ x: foe.body.hips.x, z: foe.body.hips.z, ...STOOD });
      // (and their legs, that are out from under that with their feet apart: whoever goes down at their feet isn't sat in their shins)
      // (and all of the foot, wide enough that a forearm can't lie across it with its two ends either side: 5 to 6 cm into it, lain
      // there for a second, by somebody put down by a kick at their leg)
      for (const i of [0, 1] as const) {
        const [an, ba] = [foe.body.ankle[i], foe.body.ball[i]];
        others.push({ x: an.x, z: an.z, ...SHINS }, { x: an.x, z: an.z, ...FEET }, { x: (an.x + ba.x) / 2, z: (an.z + ba.z) / 2, ...FEET }, { x: ba.x, z: ba.z, ...FEET });
      }
    }
    if (f.act !== 'rise') others.push({ x: fight.ref.x, z: fight.ref.z, ...STOOD });
    if (dt > 0) stepRagdoll(d, dt, ring);
    stanceOf(d, this.lying);
    if (f.act === 'rise') return;
    // (made up their mind which way up they are by the time they're down, and stuck to; and which way they lie's as it was when they began to
    // do something about it)
    if (this.together < 0.02) {
      const l = lyingOf(d);
      if (!f.lay) this.onBack = l.back > 0;
      this.layYaw = this.onBack ? Math.atan2(-l.hx, -l.hz) : Math.atan2(l.hx, l.hz);
    }
    // (still enough to say where they'll stand: sat up, that's toward their feet. And the way they'll be facing once they're up is at the
    // other one)
    if (f.lay || d.settled || (d.grounded && f.t > 0.95)) {
      const ahead = this.onBack ? 0.3 * this.body.leg : 0;
      const [x, z] = keepIn(this.lying.x + Math.sin(this.layYaw) * ahead, this.lying.z + Math.cos(this.layYaw) * ahead, 0.5);
      const o = fight.fighters[f.who ? 0 : 1];
      if (!f.lay || Math.hypot(f.lay.x - x, f.lay.z - z) > 0.04) f.lay = { x, z, yaw: Math.atan2(o.x - x, o.z - z) };
      else f.lay.yaw = Math.atan2(o.x - x, o.z - z);
    }
  }

  /** What they're trying to do about it, down there: nothing, out cold; as much as they've got together, counted over; and getting up, all
      of it, and onto their feet */
  /** How far they'd got themselves together on the canvas, before they began to get up off it */
  private ready = 0;
  private pull(f: Fighter, d: Ragdoll, dt: number) {
    const rising = f.act === 'rise';
    const goal = rising ? 1 : f.act === 'down' && d.grounded > 0.25 ? smooth(0.04, 0.85, f.rising) : 0;
    this.together += (goal - this.together) * (1 - Math.exp(-dt * (rising ? 9 : 5)));
    const much = this.together;
    if (much < 0.004) {
      d.drive = null;
      return;
    }
    const { drv, floor, kin, body } = this;
    d.drive = drv;
    turnsOf(this.onBack ? SITTING : ON_ALL_FOURS, this.layYaw, this.seed % 0.2 < 0.1, floor);
    drv.turns.set(floor);
    // (onto their feet: toward how they'd be stood, and their hips and their feet brought, from where they were on the canvas, to where those
    // would be: the feet in under them as their weight comes forward and up over those)
    const from = this.was;
    // (somebody who's sat up already, or on their hands and knees, has done the first of it: they're straight on to their feet)
    if (!rising) this.ready = much;
    const begun = RISE * GETS.floor * (1 - 0.8 * this.ready);
    if (!rising || f.t <= begun || !this.kinned) {
      from[0].set(this.lying.x, this.lying.y, this.lying.z);
      [ANKLE_L, ANKLE_R].forEach((spot, i) => from[1 + i].fromArray(spotAt(d, spot)));
    }
    const feet = rising && this.kinned ? smooth(begun, RISE * GETS.feet, f.t) : 0;
    if (feet > 0) toward(drv.turns, kin.turns, feet);
    const firm = much * much * (0.55 + 0.45 * feet);
    for (let i = 0; i < PARTS; i++) drv.pull[i] = HOLDS[i] * firm * (i === 0 ? 1 + 2 * feet : 1);
    drv.drag = 6 + 14 * much;
    // (they've only so much in them, down there: it's got to, not sprung to. All of it, by the time it's their feet they're finding)
    drv.most = 0.35 + 1.2 * feet;
    drv.ties.length = 0;
    if (feet > 0) {
      const k = smooth(0, 0.12, feet);
      // (forward before up: nobody gets off the canvas with their weight behind their feet. And from their knees it's a foot at a time:
      // the one that'll be in front's brought through and put down, and they're up over it as the other comes after)
      const [sy, cy] = [Math.sin(body.yaw), Math.cos(body.yaw)];
      const ahead = (i: 0 | 1) => this.kinAnkle[i].x * sy + this.kinAnkle[i].z * cy;
      const first = this.onBack ? -1 : ahead(0) > ahead(1) ? 0 : 1;
      const to = (part: number, y: number, a: THREE.Vector3, b: { x: number; y: number; z: number }, stiff: number, along: number, up: number, lift = 0) =>
        drv.ties.push({ part, x: 0, y, z: 0, tx: a.x + (b.x - a.x) * along, ty: a.y + (b.y - a.y) * up + lift, tz: a.z + (b.z - a.z) * along, k: stiff * k });
      to(Part.Hips, 0, from[0], kin, 30000, feet, this.onBack ? feet * feet : feet * feet * feet);
      for (const i of [0, 1] as const) {
        const by = first === -1 ? feet : i === first ? smooth(0, 0.6, feet) : smooth(0.4, 1, feet);
        to(i ? Part.ShinR : Part.ShinL, -body.shin, from[1 + i], this.kinAnkle[i], 16000, by, by, first === -1 ? 0 : 0.07 * Math.sin(Math.PI * by));
      }
    }
  }

  /** Onto their rig, however they are */
  write(f: Fighter, dt: number) {
    const { body } = this;
    if (!this.doll) {
      body.write();
      this.sway(f, dt);
      return;
    }
    this.soft = null;
    body.loose.much = 0;
    // they're the ragdoll's, all of them, till they're as good as stood: and then their own again
    this.limp = f.act === 'rise' ? 1 - smooth(RISE * GETS.stood, RISE * 0.985, f.t) : 1;
    const k = this.limp > 0.9995 ? 1 : this.limp;
    body.solve();
    body.write();
    body.unhunch();
    // (how they'd be stood, for them to be getting to)
    stanceOfRig(body.rig, this.kin);
    for (const i of [0, 1]) this.kinAnkle[i].copy(body.ankle[i]);
    this.kinned = true;
    lieRig(body.rig, this.lying, k);
    body.seatSpine();
    body.readBack();
    // (a joint of them a hair under the canvas, for a frame, on the way down: all of them's up by that, and it's never seen to be)
    let under = 0;
    for (const p of [body.hips, body.neck, ...body.elbow, ...body.fist, ...body.knee, ...body.ankle]) under = Math.min(under, p.y);
    if (under < 0) {
      body.rig.root.position.y += Math.min(0.03, -under);
      body.readBack();
    }
    if (k < 1) body.clear(smooth(0, 0.12, 1 - k));
    else body.flat();
  }
}

/** The two of them: each thinks, and then lands what they're landing on where the other one's got to */
export function drawPair(actors: readonly [Actor, Actor], dt: number) {
  const [a, b] = fight.fighters;
  actors[0].think(a, dt, actors[1]);
  actors[1].think(b, dt, actors[0]);
  between(actors, dt, a.act === 'strike' || b.act === 'strike');
  // (arms and legs where they'd be, both of them, before either's put anywhere on the other; and whoever's hitting goes last)
  for (const one of actors)
    for (const i of [0, 1] as const) {
      // (and where they'll be by the time they're drawn again, going on as they are: a punch is a hand's breadth on in a frame)
      for (const [k, now] of [[0, one.body.elbow[i]], [1, one.body.fist[i]]] as const) {
        const [next, was] = [one.drawn[i][k], one.drawnAt[i][k]];
        if (dt > 0 && was.lengthSq() > 0 && now.distanceToSquared(was) < 0.09) next.copy(now).multiplyScalar(2).sub(was);
        else next.copy(now);
        was.copy(now);
      }
    }
  actors[0].body.solve();
  actors[1].body.solve();
  for (const i of a.act === 'strike' && b.act !== 'strike' ? [1, 0] : [0, 1]) actors[i].land(fight.fighters[i], actors[i ? 0 : 1], dt);
  actors[0].write(a, dt);
  actors[1].write(b, dt);
}

/** How far off where they stand one's pushed by the other being there (m) */
const SHOVED = 0.15;

/** Never in the same place: the fight keeps where they stand apart, and this keeps what's drawn of them apart, however far each has leant
    or lunged or been knocked from there. Each gives way by half of it, the way they'd be knocked */
/** How near they're let (1, as near as two stood there get; less, with one stepped in to hit): eased, so nobody's shoved when a blow ends */
let nearness = 1;
function between(actors: readonly [Actor, Actor], dt: number, close = false) {
  if (dt > 0) nearness += ((close ? 0.85 : 1) - nearness) * (1 - Math.exp(-dt * 6));
  const [p, q] = [actors[0].body, actors[1].body];
  p.splay[0] = p.splay[1] = q.splay[0] = q.splay[1] = 0;
  if (actors[0].doll || actors[1].doll || dt <= 0) return;
  let [most, nx, nz] = [0, 0, 0];
  // (and a leg that's in another has its knee turned out of it: that's what a leg does, and nobody's moved for it)
  for (const i of [0, 1] as const)
    for (const j of [0, 1] as const) {
      // (the nearest of it: half way down the one and the other, or a knee)
      nearest(p.hip[i], p.knee[i], q.hip[j], q.knee[j], t1, t2);
      const far = t1.distanceTo(t2);
      // (and which side of the other it's on, by where the feet under them are: so a shin's never crossed over the other's, and it's
      // never turned one way and then the other)
      const [dx, dz] = [q.ankle[j].x - p.ankle[i].x, q.ankle[j].z - p.ankle[i].z];
      const in_ = clamp((0.22 * (p.leg + q.leg) * 0.5 - far) / 0.06, 0, 1);
      if (in_ <= 0) continue;
      for (const [body, k, sx, sz] of [[p, i, -dx, -dz], [q, j, dx, dz]] as const) {
        // (which way round takes it away from them)
        const [fx, fz] = [body.knee[k].x - body.hip[k].x, body.knee[k].z - body.hip[k].z];
        const turn = Math.sign(sx * fz - sz * fx) * 0.45 * in_;
        if (Math.abs(turn) > Math.abs(body.splay[k])) body.splay[k] = turn;
      }
    }
  for (const [a, b, least, tall] of [[p.hips, q.hips, 0.4, 0.4], [p.neck, q.neck, 0.36, 0.26], [p.waist, q.waist, 0.38, 0.4]] as const) {
    if (Math.abs(a.y - b.y) > tall) continue;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const d = Math.hypot(dx, dz);
    // (one of them's stepped in to hit: that's as near as it's drawn to be, and they're let nearer for it)
    const by = least * nearness * (p.leg + q.leg) * 0.5 - d;
    if (by > most && d > 1e-4) [most, nx, nz] = [by, dx / d, dz / d];
  }
  // (and a thigh of the one against a thigh of the other, wherever along them they're nearest: they cross anywhere, not only at the knee)
  for (const i of [0, 1] as const)
    for (const j of [0, 1] as const) {
      nearest(p.hip[i], p.knee[i], q.hip[j], q.knee[j], t1, t2);
      const by = 0.19 * (p.leg + q.leg) * 0.5 - t1.distanceTo(t2);
      if (by <= most) continue;
      // (apart the way they are, on the level; or, one right over the other, the way the two of them are)
      let [dx, dz] = [t2.x - t1.x, t2.z - t1.z];
      if (Math.hypot(dx, dz) < 0.03) [dx, dz] = [q.hips.x - p.hips.x, q.hips.z - p.hips.z];
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) [most, nx, nz] = [by, dx / d, dz / d];
    }
  if (most <= 0) return;
  // (most of the way at once: it's not much, and it's never let build up)
  const by = Math.min(0.5 * most, 0.2) * (1 - Math.exp(-dt * 24));
  // (and no further off their feet for it than a lean: it's a foot that'd be dragged, past that)
  for (const [body, way] of [[p, -1], [q, 1]] as const) {
    const most = Math.max(SHOVED, Math.hypot(body.reelX, body.reelZ));
    body.reelX += nx * by * way;
    body.reelZ += nz * by * way;
    const far = Math.hypot(body.reelX, body.reelZ);
    if (far > most) {
      body.reelX *= most / far;
      body.reelZ *= most / far;
    }
  }
  p.trunk();
  q.trunk();
}

/** The ways there are of taking one */
const TAKEN: [number, number, number, number][] = [[1, 1, -1, 0], [1.3, 0.7, 1, 0.45], [0.75, 1.3, -1, -0.45], [1.15, 0.85, 1, -0.25], [0.9, 1.15, -1, 0.3]];
const UP = new THREE.Vector3(0, 1, 0);
const NONE = v3();
/** How much nearer (m) what it's to end on has to have got, all at once, for it to be come back to and not gone straight onto; and how quick that is (/s): a leg's the longer, and has the further to come */
const BACK = 0.05;
const COMES_BACK = { hand: 30, leg: 14 };
/** How near its own shoulder a hand lands, of the arm's length, for it to be left where it landed and not taken after them: all of it, to none */
const JAMMED = [0.24, 0.5];
/** How fast what a blow's bent by, to land, can change (m/s): a leg's not flicked from their belt up onto a guard that's only just come up in a frame */
/** How far through a kick's way out its knee stops being turned out of the way of their other leg, and is all the kick's (of its hit) */
/** How much of the way a spinning backfist's bent to what it's for before the arm's out at all: it's all of the way out in its last
    few frames, and bent there only as it goes it's a fist thrown a foot in one of them */
const SPUN_EARLY = 0.3;
/** How fast they're any looser than they were (1/s) */
const LOOSENS = 4;
const KNEE_OWN = 0.45;
const KNEE_SET = 0.8;
/** and how long after one that's hit nothing it's turned out of the way again (s). One that's landed is left be all the way back:
 * turned out on its way down from there, its thigh's put into the shin they're stood on, 8.8 cm */
const KNEE_BACK = 0.12;
/** How fast a leg comes up to check a kick, and goes back down: a spring's own pace, and it never overshoots (rad/s) */
const CHECK_SPRING = { up: 34, down: 16 };
/** How fast being lame comes over from one leg to the other (1/s) */
const LAME_GOES = 7;
const CHASES = { hand: 14, leg: 8 };
/** How quickly it comes round to where it's to be bent to, on its way there (1/s) */
const SETTLES = 36;
/** And how fast, once it's landed and is coming back from them (m/s) */
const LEAVES = 1.5;
const out = v3();
const keep: Pose = new Float64Array(CHANNELS);
/** A stance with its arms as a ragdoll can have them: each elbow bent about its own hinge. A posed arm's put where its elbow and its
    hand are to be, and turned about its own length however that came out; a ragdoll's elbow only folds the one way, and one let go
    of with it folded another has the forearm thrown round onto its hinge in a frame. The upper arm's turned about its length till
    the fold's about the hinge, and the forearm turned back about its own by as much: nothing of the arm is anywhere else for it */
function hinged(from: Stance, to: Stance): Stance {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.turns.set(from.turns);
  for (const [upper, lower] of [[Part.ArmL, Part.ForeL], [Part.ArmR, Part.ForeR]]) {
    const fore = q5.fromArray(to.turns, lower * 4);
    // which way the forearm goes, as the upper arm has it: and so what it's folded about (it's along −y, both of them)
    const way = h1.set(0, -1, 0).applyQuaternion(fore);
    const bent = Math.hypot(way.x, way.z);
    // (straight, near enough: there's nothing it's folded about to be wrong)
    if (bent < 0.05) continue;
    const roll = q6.setFromAxisAngle(Y, Math.atan2(way.x / bent, way.z / bent));
    q7.fromArray(to.turns, upper * 4).multiply(roll).toArray(to.turns, upper * 4);
    fore.premultiply(roll.invert());
    // (and the forearm's own hinge onto that)
    const hinge = h1.set(1, 0, 0).applyQuaternion(q7.copy(fore).invert());
    fore.multiply(q6.setFromAxisAngle(Y, Math.atan2(-hinge.z, hinge.x))).toArray(to.turns, lower * 4);
  }
  return to;
}
const h1 = v3();
const Y = new THREE.Vector3(0, 1, 0);
const q5 = new THREE.Quaternion();
const q6 = new THREE.Quaternion();
const q7 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const q4 = new THREE.Quaternion();

/** Where two lengths of something are nearest each other: on the one (into `on`), and on the other (`at`) */
function nearest(a0: THREE.Vector3, a1: THREE.Vector3, b0: THREE.Vector3, b1: THREE.Vector3, on: THREE.Vector3, at: THREE.Vector3) {
  const [ux, uy, uz] = [a1.x - a0.x, a1.y - a0.y, a1.z - a0.z];
  const [vx, vy, vz] = [b1.x - b0.x, b1.y - b0.y, b1.z - b0.z];
  const [wx, wy, wz] = [a0.x - b0.x, a0.y - b0.y, a0.z - b0.z];
  const [a, b, c, d, e] = [ux * ux + uy * uy + uz * uz, ux * vx + uy * vy + uz * vz, vx * vx + vy * vy + vz * vz, ux * wx + uy * wy + uz * wz, vx * wx + vy * wy + vz * wz];
  const den = a * c - b * b;
  let s = den > 1e-9 ? clamp((b * e - c * d) / den, 0, 1) : 0;
  const t = c > 1e-9 ? clamp((b * s + e) / c, 0, 1) : 0;
  s = a > 1e-9 ? clamp((b * t - d) / a, 0, 1) : 0;
  on.set(a0.x + ux * s, a0.y + uy * s, a0.z + uz * s);
  at.set(b0.x + vx * t, b0.y + vy * t, b0.z + vz * t);
}

/** The leg a kick at the legs meets: the one in front, unless it's gone round behind them. And the one they're stood on, if the other's
    up, kicking (its foot well off the canvas, that is: one that's buckled under them, or bent to duck, is still stood on): that one's on its way to somewhere over their own hips, and a kick at the legs that goes up after it is no such thing */
function kicked(b: Body, from: Body, was: -1 | 0 | 1 = -1): 0 | 1 {
  const near = (i: 0 | 1) => Math.hypot((b.hip[i].x + b.knee[i].x) / 2 - from.x, (b.hip[i].z + b.knee[i].z) / 2 - from.z) + UP_AT * smooth(0.22, 0.42, b.ankle[i].y / b.leg);
  // (the other one's to be a good way nearer, to be gone to instead)
  const [a, c] = [near(0) + (was === 1 ? 0.1 : 0), near(1) + (was === 0 ? 0.1 : 0)];
  return a < c ? 0 : 1;
}
