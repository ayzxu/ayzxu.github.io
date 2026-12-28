/* octagonGame — a fight, from the walk in to somebody's arm held up. */

import { CAGE, keepIn } from './octagon';
import { CARD } from './octagonCard';
import { STRIKES } from './octagonMoves';
import { changed, facingCam, fight, hands, letGo, other, say, tally, type Fighter, type Who } from './octagonState';

function fighter(who: Who, name: string, nick: string, lead: 1 | -1): Fighter {
  return { who, name, nick, x: who ? 0.9 : -0.9, z: 0, yaw: who ? -Math.PI / 2 : Math.PI / 2, vx: 0, vz: 0, lead, swapped: 9, act: 'guard', t: 0, strike: null, slipTo: 1, block: 0, low: false, guard: 100, health: { head: 100, body: 100, left: 100, right: 100 }, most: { head: 100, body: 100, left: 100, right: 100 }, wind: 100, gas: 100, stun: 0, chin: 1, rocked: 0, bodied: 0, buckled: 0, lame: 1, downs: 0, downsAll: 0, rising: 0, lay: null };
}

/** The next on the card (or whoever's asked for) */
export function startFight(foe = fight.foe, hard = false) {
  const f = CARD[Math.min(foe, CARD.length - 1)];
  letGo();
  Object.assign(fight, { on: true, phase: 'fight', t: 0, clock: 0, foe, hard, round: 1, left: 180, fighters: [fighter(0, 'Andy', 'You', 1), fighter(1, f.name, f.nick, f.lead)], tallies: [tally(), tally()], cards: [[], [], []], count: 0, winner: null, how: null, last: null, belt: false, events: [], said: 0, held: false });
  Object.assign(fight.replay, { on: false, at: 0, of: 0, done: false });
  Object.assign(fight.ref, { x: 0, z: -2, yaw: 0, pose: 'watch', t: 0 });
  changed();
}
export function endFight() {
  if (!fight.on) return;
  fight.on = false;
  letGo();
  changed();
}
/** Again against the same one, or on to the next */
export const againFight = () => startFight(fight.foe, fight.hard);
export const nextFight = () => startFight(Math.min(fight.foe + 1, CARD.length - 1), fight.hard);

export function stepFight(dt: number) {
  if (!fight.on || dt <= 0) return;
  fight.clock += dt;
  fight.t += dt;
  const [you, they] = fight.fighters;
  you.vx = (hands.right * facingCam.rx + hands.up * facingCam.ux) * 1.8;
  you.vz = (hands.right * facingCam.rz + hands.up * facingCam.uz) * 1.8;
  for (const p of hands.presses.splice(0)) if (!you.strike) you.strike = { id: p.button === 'leftHand' ? 'jab' : p.button === 'rightHand' ? 'cross' : p.button === 'leftLeg' ? 'leadLegKick' : 'rearLegKick', n: (you.strike ? 0 : 0) + 1, t: 0, pace: 1, landed: null, feint: false };
  hands.slip = hands.duck = hands.swap = hands.taunt = hands.skip = false;
  for (const f of [you, they]) {
    f.t += dt;
    [f.x, f.z] = keepIn(f.x + f.vx * dt, f.z + f.vz * dt, 0.42);
    const o = fight.fighters[other(f.who)];
    f.yaw = Math.atan2(o.x - f.x, o.z - f.z);
    const st = f.strike;
    if (!st) continue;
    f.act = 'strike';
    const m = STRIKES[st.id];
    const was = st.t;
    st.t += dt * st.pace;
    if (was < m.hit && st.t >= m.hit) {
      st.landed = Math.hypot(o.x - f.x, o.z - f.z) < m.reach ? 'clean' : 'missed';
      say({ kind: 'land', by: f.who, on: o.who, strike: st.id, zone: m.zone, landed: st.landed, power: m.damage / 25, x: o.x, y: 1.5, z: o.z });
    }
    if (st.t >= m.end) {
      f.strike = null;
      f.act = 'guard';
      f.t = 0;
    }
  }
}
export const CANVAS = CAGE.y;
