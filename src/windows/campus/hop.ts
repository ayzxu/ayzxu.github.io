/* hop — bunny hopping on foot, made easy. Run, jump, and keep jumping (hold
   Space and you hop again the moment you land): landing and taking off
   again straight away, the ground never gets the chance to slow you. In
   the air, strafing — A or D, with W or without — speeds you up, more the
   faster you're already going, and swapping sides from one hop to the next
   (left, right, left…) is worth the most. There is no top speed. Stop
   hopping and the ground takes it all back.

   In the air, past running pace, the keys and the mouse steer the way
   you're going without slowing it (pressing back brakes), so a chain can
   be carried round corners, and zigzags left and right with the strafes. */

/** Seconds after landing (or before it, pressed in the air) that a jump
    still carries the hop on; holding Space always does */
export const HOP_WINDOW = 0.15;
/** How fast the way you're going turns toward the keys in the air (rad/s) */
export const AIR_TURN = 2.6;
/** Strafing in the air: speed gained, m/s², plus this share of your speed a second */
export const STRAFE_ACCEL = 3;
export const STRAFE_SHARE = 0.045;
/** What strafing the same side as last hop is worth (alternating is worth 1) */
export const SAME_SIDE = 0.4;

export type HopState = {
  /** hops in a row */
  chain: number;
  /** seconds on the ground since landing (Infinity in the air, or long since) */
  landed: number;
  /** seconds since jump was pressed in the air (Infinity if not) */
  pressed: number;
  /** the side strafed on the last hop (−1 left, 1 right, 0 neither), and on this one */
  side: number;
  airSide: number;
  /** speeding up right now */
  gaining: boolean;
};

export const initialHop = (): HopState => ({ chain: 0, landed: Infinity, pressed: Infinity, side: 0, airSide: 0, gaining: false });

/**
 * The speed strafing adds this frame (m/s): `side` is the strafe input
 * (−1 … 1), `last` the side strafed on the previous hop. Swapping sides
 * earns it all, the same side again less.
 */
export function strafeGain(speed: number, side: number, last: number, dt: number): number {
  if (Math.abs(side) < 0.2) return 0;
  const swap = Math.sign(side) !== last ? 1 : SAME_SIDE;
  return (STRAFE_ACCEL + STRAFE_SHARE * speed) * Math.min(1, Math.abs(side)) * swap * dt;
}

/**
 * Steer a velocity in the air toward the way the keys point (wx, wz, a
 * unit vector, `push` 0…1 how hard), keeping its speed; pressing against
 * it brakes instead. Returns the new velocity.
 */
export function airSteer(vx: number, vz: number, wx: number, wz: number, push: number, dt: number): [number, number] {
  const speed = Math.hypot(vx, vz);
  if (speed < 1e-6 || push <= 0) return [vx, vz];
  const dx = vx / speed;
  const dz = vz / speed;
  const angle = Math.atan2(dx * wz - dz * wx, dx * wx + dz * wz);
  if (Math.abs(angle) > 2) {
    // backward: slow down
    const s = Math.max(0, speed - 8 * push * dt);
    return [dx * s, dz * s];
  }
  const turn = Math.sign(angle) * Math.min(Math.abs(angle), AIR_TURN * push * dt);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [(dx * c - dz * s) * speed, (dx * s + dz * c) * speed];
}
