import { describe, expect, it } from 'vitest';
import { Track, type TrackDef } from '../track';
import { advance, formatTime, lapOf, lapTimes, ordinal, standings, startProgress, wrongWay, type Progress } from '../race';

/** A 100 m square, driven anticlockwise seen from above (north is −z) */
const SQUARE: TrackDef = {
  id: 'test',
  name: 'Test',
  blurb: '',
  line: [0, 0, 0, 25, 25, 25, 25, 0],
  half: 4,
  laps: 2,
  start: 0,
  scenery: 'campus',
  smooth: 0,
};
const track = new Track(SQUARE);

/** Drive a progress round the line from `from` to `to` metres (along the
    line's own run), a metre at a time, facing the way it runs (or not) */
function drive(p: Progress, from: number, to: number, clock: { t: number }, backwards = false) {
  const events: { lap?: number; finished?: boolean }[] = [];
  const dir = to >= from ? 1 : -1;
  for (let d = from; dir > 0 ? d <= to : d >= to; d += dir) {
    const at = track.pointAt(d);
    clock.t += 0.1;
    const heading = backwards ? at.heading + Math.PI : at.heading;
    const e = advance(p, track, at.x, at.z, heading, backwards ? 8 : 8 * dir, clock.t, 0.1, SQUARE.laps);
    if (e.lap || e.finished) events.push(e);
  }
  return events;
}

describe('the track', () => {
  it('measures the loop and its turns', () => {
    expect(track.length).toBeCloseTo(100, 5);
    // four left turns of a quarter each: the bends add up to a whole turn
    const total = track.pts.reduce((a, p) => a + p.curve, 0) * (track.length / track.pts.length);
    expect(Math.abs(total)).toBeCloseTo(Math.PI * 2, 1);
  });

  it('projects a point beside the line', () => {
    // 10 m down the first side (running south, +z), a metre to its east
    const p = track.project(1, 10);
    expect(p.s).toBeCloseTo(10, 0);
    // running south, east is to the left
    expect(p.lateral).toBeCloseTo(1, 1);
  });
});

describe('laps', () => {
  it('counts a lap each time round, and finishes after the last', () => {
    const p = startProgress(track, track.pointAt(-5).x, track.pointAt(-5).z, -5);
    const clock = { t: 0 };
    const events = drive(p, -5, 205, clock);
    expect(events).toEqual([{ lap: 1 }, { lap: 2, finished: true }]);
    expect(p.laps).toBe(2);
    expect(p.finished).not.toBeNull();
    expect(lapTimes(p)).toHaveLength(2);
    expect(lapOf(p, 2)).toBe(2);
  });

  it("doesn't count a lap twice for going back over the line", () => {
    const p = startProgress(track, 0, 0, 0);
    const clock = { t: 0 };
    drive(p, 0, 102, clock);
    expect(p.laps).toBe(1);
    // reverse back over the line, then forward again
    drive(p, 102, 95, clock);
    const again = drive(p, 95, 110, clock);
    expect(again).toEqual([]);
    expect(p.laps).toBe(1);
  });

  it('ignores a shortcut across the middle', () => {
    const p = startProgress(track, 0, 0, 0);
    const clock = { t: 0 };
    drive(p, 0, 20, clock);
    const run = p.run;
    // straight across to the far side: the run hardly moves
    advance(p, track, 25, 20, 0, 8, 1, 0.1, 2);
    expect(p.run - run).toBeLessThan(7);
  });
});

describe('wrong way', () => {
  it('is called after a moment of driving against the line, and cleared after', () => {
    const p = startProgress(track, 0, 0, 0);
    const clock = { t: 0 };
    drive(p, 0, 30, clock);
    expect(wrongWay(p)).toBe(false);
    drive(p, 30, 15, clock, true);
    expect(wrongWay(p)).toBe(true);
    drive(p, 15, 40, clock);
    expect(wrongWay(p)).toBe(false);
  });

  it("isn't called for a moment's spin", () => {
    const p = startProgress(track, 0, 0, 0);
    const clock = { t: 0 };
    drive(p, 0, 30, clock);
    drive(p, 30, 26, clock, true);
    expect(wrongWay(p)).toBe(false);
  });
});

describe('standings', () => {
  const at = (run: number, finished: number | null = null): Progress => ({ i: 0, s: 0, run, lateral: 0, laps: 0, splits: [], finished, backwards: 0 });

  it('orders by distance run, finishers first by time', () => {
    const order = standings([at(150), at(310, 61.2), at(240), at(305, 60.1), at(-3)]);
    expect(order).toEqual([3, 1, 2, 0, 4]);
  });

  it('keeps grid order for a tie', () => {
    expect(standings([at(0), at(0), at(0)])).toEqual([0, 1, 2]);
  });

  it('says places and times', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
    expect(formatTime(83.456)).toBe('1:23.46');
    expect(formatTime(9.5)).toBe('0:09.50');
  });
});
