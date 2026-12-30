/* Locking on (lockOn.ts): a right click keeps the view on somebody, a flick is the next one over, and it lets go when there's nobody to be on. */
import { afterEach, describe, expect, it } from 'vitest';
import { askBlow, brawl } from '../brawl';
import { people } from '../crowdSim';
import { FLICK, LOST, askLock, dropLock, lock, stepLock, wayTo } from '../lockOn';
import type { PlayerState } from '../runner';
import { DT, clearRing, frame, ring, stand } from './fightRing';

afterEach(() => {
  dropLock();
  clearRing();
});

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Frames of it, with the mouse left alone (or turned so much on the first of them) */
function run(s: PlayerState, secs: number, turned = 0, eyes = false, able = true) {
  let own = false;
  for (let t = 0; t < secs; t += DT) own = stepLock(s, t === 0 ? turned : 0, DT, eyes, able);
  return own;
}

describe('locking on', () => {
  it('is whoever’s nearest the middle of the view, and the view comes round to them and stays', () => {
    // (one dead ahead and further off, one nearer but well off to the right)
    const { s, them } = ring(4, 2);
    stand(s, them[0], 7, 0.4);
    stand(s, them[1], 4, 3.4);
    askLock();
    expect(run(s, 1)).toBe(true);
    expect(lock.on).toBe(them[0]);
    expect(Math.abs(wrap(wayTo(s, them[0]) - s.yaw))).toBeLessThan(0.01);
    // (they go off round you: it goes with them, whatever the mouse does)
    stand(s, them[0], 5, -3);
    run(s, 1, 0.05);
    expect(Math.abs(wrap(wayTo(s, them[0]) - s.yaw))).toBeLessThan(0.01);
    // (and it's looking at them, not at the sky or your feet)
    expect(s.pitch).toBeGreaterThan(-0.6);
    expect(s.pitch).toBeLessThan(-0.2);
    // (in your own eyes, straight at them)
    run(s, 1, 0, true);
    expect(s.pitch).toBeGreaterThan(-0.2);
    expect(s.pitch).toBeLessThan(0.05);
  });

  it('is let go of by another right click, and the mouse has the view again', () => {
    const { s } = ring(4, 1);
    askLock();
    run(s, 0.5);
    expect(lock.on).not.toBeNull();
    askLock();
    expect(run(s, 0.2)).toBe(false);
    expect(lock.on).toBeNull();
  });

  it('goes to the next one over with a flick of the mouse that way, and not with a nudge', () => {
    const { s, them } = ring(4, 3);
    // (ahead; off to the right; off to the left)
    stand(s, them[0], 5, 0);
    stand(s, them[1], 5, 2.5);
    stand(s, them[2], 5, -2.5);
    askLock();
    run(s, 1);
    expect(lock.on).toBe(them[0]);
    run(s, 0.5, -FLICK * 0.5);
    expect(lock.on).toBe(them[0]);
    // (to the right is the view's yaw going down)
    run(s, 1, -FLICK * 1.5);
    expect(lock.on).toBe(them[1]);
    run(s, 1, FLICK * 1.5);
    expect(lock.on).toBe(them[0]);
    run(s, 1, FLICK * 1.5);
    expect(lock.on).toBe(them[2]);
    // (and with nobody further that way, it stays where it is)
    run(s, 1, FLICK * 1.5);
    expect(lock.on).toBe(them[2]);
  });

  it('lets go of somebody who’s gone, too far off, or somebody else by now; and when you’re not on your feet', () => {
    const { s, them } = ring(4, 1);
    const w = them[0];
    const on = () => {
      dropLock();
      stand(s, w, 4);
      askLock();
      run(s, 0.3);
      expect(lock.on).toBe(w);
    };
    on();
    w.dust = 0.1;
    run(s, 0.1);
    expect(lock.on).toBeNull();
    on();
    stand(s, w, LOST + 2);
    run(s, 0.1);
    expect(lock.on).toBeNull();
    on();
    w.comes = 1;
    run(s, 0.1);
    expect(lock.on).toBeNull();
    w.comes = undefined;
    on();
    people.splice(people.indexOf(w), 1);
    run(s, 0.1);
    expect(lock.on).toBeNull();
    people.push(w);
    on();
    expect(run(s, 0.1, 0, false, false)).toBe(false);
    expect(lock.on).toBeNull();
  });

  it('with nobody there, brings the view round behind you: till the mouse is moved', () => {
    const { s, them } = ring(4, 1);
    stand(s, them[0], 60);
    s.facing = s.yaw + 2;
    const to = s.facing;
    askLock();
    expect(run(s, 0.6)).toBe(false);
    expect(lock.on).toBeNull();
    expect(Math.abs(wrap(s.yaw - to))).toBeLessThan(0.05);
    // (again, and the mouse moved at once: it's the mouse's)
    s.facing = s.yaw + 2;
    askLock();
    const was = s.yaw;
    run(s, 0.02);
    run(s, 0.5, 0.01);
    expect(Math.abs(wrap(s.yaw - was))).toBeLessThan(1.2);
  });

  it('with nobody in view but somebody squared up to you behind, is them', () => {
    const { s, them } = ring(4, 2);
    // (one stood behind you minding their own business, one behind you who's come at you)
    stand(s, them[0], -2, 1);
    stand(s, them[1], -4, -1);
    them[1].scrap = { angry: true } as NonNullable<(typeof them)[1]['scrap']>;
    askLock();
    expect(run(s, 1)).toBe(true);
    expect(lock.on).toBe(them[1]);
    expect(Math.abs(wrap(wayTo(s, them[1]) - s.yaw))).toBeLessThan(0.02);
    them[1].scrap = null;
  });

  it('is who you hit, with somebody else nearer the way you’re facing', () => {
    const { s, them } = ring(4, 2);
    stand(s, them[0], 1.3, 0.5);
    stand(s, them[1], 1.1, -0.3);
    lock.on = them[0];
    askBlow();
    for (let i = 0; i < 20 && !brawl.at; i++) frame(s);
    expect(brawl.at).toBe(them[0]);
  });

  it('and still is, going round them or backing off as you throw it', () => {
    for (const key of ['KeyD', 'KeyA', 'KeyS']) {
      const { s, them } = ring(4, 1);
      stand(s, them[0], 1.2);
      lock.on = them[0];
      s.keys.add(key);
      askBlow();
      let landed = 0;
      for (let i = 0; i < 30; i++) {
        frame(s);
        landed = Math.max(landed, brawl.landed);
      }
      expect(brawl.at, key).toBe(them[0]);
      expect(landed, key).toBeGreaterThan(0);
      dropLock();
      clearRing();
    }
  });
});
