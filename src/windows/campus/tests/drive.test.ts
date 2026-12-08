import { describe, expect, it } from 'vitest';
import { LAUNCH_SPEED, along, initialRide, stepRide, type RideState } from '../drive';
import { BUGGY, specFor, type Garage } from '../vehicle';
import { COURSE } from '../trialState';
import { PITCHES } from '../world';

const DT = 1 / 60;
const SPORT: Garage = { body: 'sport', wheels: 'standard', paint: 'cmu' };
const coast = { throttle: 0, brake: 0, steer: 0, drift: false };

describe('braking', () => {
  it('stops from 15 m/s in about v²/2a on flat ground', () => {
    // down the middle of Gesling's gridiron: level, and nothing in the way
    const g = PITCHES.find((p) => p.kind === 'football' && Math.hypot(p.x - 213.8, p.z - 1.4) < 2)!;
    const heading = Math.atan2(-g.ux, -g.uz);
    const start = { x: g.x - g.ux * 30, z: g.z - g.uz * 30 };
    const r = initialRide(start.x, start.z, heading);
    r.speed = 15;
    const spec = specFor(SPORT);
    let t = 0;
    while (r.speed > 0.3 && t < 5) {
      stepRide(r, spec, { throttle: 0, brake: 1, steer: 0, drift: false }, DT);
      t += DT;
    }
    const d = Math.hypot(r.x - start.x, r.z - start.z);
    // 21 m/s² of brakes: 15² / 42 = 5.36 m, give or take a frame
    expect(d).toBeGreaterThan(5.0);
    expect(d).toBeLessThan(5.7);
    expect(r.airborne).toBe(false);
  });
});

/** A ride put down at metre `d` of the buggy course at `speed`, then left to
    roll for a few frames: whether it took off, and how */
function rollOver(d: number, speed: number, garage: Garage): RideState {
  const i = Math.round(d / 2);
  const a = COURSE[i];
  const b = COURSE[i + 1];
  const heading = Math.atan2(-(b.x - a.x), -(b.z - a.z));
  // a few metres back, so it's already rolling over the brow
  const back = along(heading);
  const r = initialRide(a.x - back.x * 2, a.z - back.z * 2, heading);
  r.speed = speed;
  const spec = specFor(garage);
  for (let k = 0; k < 20 && !r.airborne; k++) stepRide(r, spec, coast, DT);
  return r;
}

/** Somewhere on the course where the motorcycle launches at 20 m/s */
const BROW = (() => {
  for (let d = 30; d < COURSE[COURSE.length - 1].d - 10; d += 2) {
    const r = rollOver(d, 20, SPORT);
    if (r.airborne && r.launched) return d;
  }
  return null;
})();

describe('crests', () => {
  it('has a brow on the course to try', () => {
    expect(BROW).not.toBeNull();
  });

  it('launches a motorcycle over a brow at speed', () => {
    const r = rollOver(BROW!, 20, SPORT);
    expect(r.airborne).toBe(true);
    expect(r.launched).toBe(true);
    expect(r.vy).toBeGreaterThan(0);
  });

  it('keeps it on the ground below LAUNCH_SPEED', () => {
    const r = rollOver(BROW!, LAUNCH_SPEED - 0.5, SPORT);
    expect(r.launched).toBe(false);
  });

  it('never launches the buggy', () => {
    const r = rollOver(BROW!, 20, BUGGY);
    expect(r.launched).toBe(false);
  });
});
