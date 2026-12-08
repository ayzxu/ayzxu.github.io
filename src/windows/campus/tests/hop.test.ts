import { describe, expect, it } from 'vitest';
import { airSteer, SAME_SIDE, strafeGain } from '../hop';

const DT = 1 / 60;
/* a hop's time in the air: 6.3 m/s up against 20 m/s² */
const AIR = (2 * 6.3) / 20;

/** Hold W and Space, and strafe the way `sides` says each hop: the speed after */
function hopRun(start: number, sides: number[]) {
  let [vx, vz] = [0, -start];
  let last = 0;
  for (const side of sides) {
    // W plus a strafe: the keys point 45° off the way you're looking (north)
    const wx = side * Math.SQRT1_2;
    const wz = -Math.SQRT1_2;
    for (let t = 0; t < AIR; t += DT) {
      [vx, vz] = airSteer(vx, vz, wx, wz, 1, DT);
      const v = Math.hypot(vx, vz);
      const g = strafeGain(v, side * Math.SQRT1_2, last, DT);
      vx *= (v + g) / v;
      vz *= (v + g) / v;
    }
    last = Math.sign(side);
  }
  return { speed: Math.hypot(vx, vz), vx, vz };
}

describe('bunny hopping', () => {
  it('speeds you up with every hop when you strafe left, right, left…, with no top speed', () => {
    const sides = Array.from({ length: 40 }, (_, i) => (i % 2 ? 1 : -1));
    const speeds = [10, 20, 40].map((n) => hopRun(12.5, sides.slice(0, n)).speed);
    expect(speeds[0]).toBeGreaterThan(20);
    expect(speeds[1]).toBeGreaterThan(speeds[0] + 10);
    expect(speeds[2]).toBeGreaterThan(speeds[1] + 20);
  });

  it('still goes mostly forward, zigzagging', () => {
    const run = hopRun(12.5, Array.from({ length: 20 }, (_, i) => (i % 2 ? 1 : -1)));
    // heading within 50° of north
    expect(Math.abs(Math.atan2(run.vx, -run.vz))).toBeLessThan(0.87);
  });

  it('rewards swapping sides over strafing the same side', () => {
    const swap = hopRun(12.5, Array.from({ length: 10 }, (_, i) => (i % 2 ? 1 : -1))).speed;
    const same = hopRun(12.5, Array.from({ length: 10 }, () => 1)).speed;
    expect(swap).toBeGreaterThan(same + 3);
    expect(strafeGain(20, 1, 1, 1)).toBeCloseTo(strafeGain(20, 1, -1, 1) * SAME_SIDE);
  });

  it('adds nothing without a strafe', () => {
    expect(strafeGain(30, 0, 0, 1)).toBe(0);
    expect(hopRun(12.5, Array(10).fill(0)).speed).toBeCloseTo(12.5, 6);
  });
});

describe('air steering', () => {
  it('turns the way you go without losing speed', () => {
    let [vx, vz] = [0, -30];
    // keys pointing east, a second of steering
    for (let i = 0; i < 60; i++) [vx, vz] = airSteer(vx, vz, 1, 0, 1, DT);
    expect(Math.hypot(vx, vz)).toBeCloseTo(30, 6);
    expect(vx).toBeGreaterThan(20);
  });

  it('brakes when pressing against it', () => {
    const [vx, vz] = airSteer(0, -30, 0, 1, 1, 0.5);
    expect(Math.hypot(vx, vz)).toBeCloseTo(26, 6);
    expect(vz).toBeLessThan(0);
  });
});
