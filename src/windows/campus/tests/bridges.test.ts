import { describe, expect, it } from 'vitest';
import raw from '../../../data/campus.json';
import { clearRoadways, settleBridges, type TidyPath } from '../pathsTidy';
import { BUILDINGS, STRIPS, bridgeGeometry, floorAt, groundAt, isFree } from '../world';

const paths = (raw as unknown as { paths: (TidyPath & { n?: string })[] }).paths;
const settled = settleBridges(clearRoadways(paths), groundAt);
const ends = (p: TidyPath): [number, number][] => [
  [p.p[0] / 10, p.p[1] / 10],
  [p.p[p.p.length - 2] / 10, p.p[p.p.length - 1] / 10],
];
const named = (n: string, k: string) => settled.filter((p) => p.b && p.k === k && (p as { n?: string }).n === n);

describe('the bridges, audited', () => {
  it('leaves every way that is not a bridge as the map has it, bar a pavement moved out of a road', () => {
    expect(settled.length).toBe(paths.length);
    settled.forEach((p, i) => {
      expect(p.k).toBe(paths[i].k);
      expect(p.p.length).toBe(paths[i].p.length);
      if (!p.b) expect(p.y).toEqual(paths[i].y);
    });
  });

  it('meets the street at each deck end: level with the ground, or the street held up to the deck', () => {
    let met = 0;
    for (const p of settled.filter((p) => p.b)) {
      ends(p).forEach(([x, z], k) => {
        const joined = settled.filter((o) => !o.b && ends(o).some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 0.35));
        if (!joined.length) return;
        met++;
        const over = p.y![k] - groundAt(x, z);
        expect(over, `a deck's end under the ground at ${x}, ${z}`).toBeGreaterThan(-0.02);
        // no cliff: within two storeys of the ground (the land has often begun to fall away
        // at the abutment itself), and every way that starts here is held up to it
        expect(over, `a deck's end high over the street at ${x}, ${z}`).toBeLessThan(6.2);
        if (over < 0.05) return;
        for (const o of joined) {
          const e = ends(o).findIndex(([ox, oz]) => Math.hypot(ox - x, oz - z) < 0.35);
          expect(o.fill?.[e], `the way onto the deck at ${x}, ${z}`).toBeGreaterThanOrEqual(p.y![k] - 0.01);
        }
      });
    }
    expect(met).toBeGreaterThanOrEqual(10);
  });

  it('makes the Forbes Avenue bridge one bridge: its footways and bike lane at the roadway height, no wall between', () => {
    const [road] = named('Forbes Avenue', 'road');
    expect(road).toBeTruthy();
    // its footway and bike lane are both on one side: the parapet is gone from that side only
    expect([1, 2]).toContain(road.rail);
    const beside = settled.filter((p) => p.b && p.k === 'walk' && ends(p).every(([x, z]) => x < -295 && x > -380 && z < -138 && z > -160));
    expect(beside.length).toBeGreaterThanOrEqual(3);
    const at = (x: number) => road.y![0] + ((road.y![1] - road.y![0]) * (x - road.p[0] / 10)) / (road.p[road.p.length - 2] / 10 - road.p[0] / 10);
    let footways = 0;
    let crossings = 0;
    const rails: number[] = [];
    for (const w of beside) {
      const long = Math.hypot(ends(w)[1][0] - ends(w)[0][0], ends(w)[1][1] - ends(w)[0][1]) > 40;
      if (long) {
        footways++;
        ends(w).forEach(([x], k) => expect(Math.abs(w.y![k] - at(Math.max(-373, Math.min(-302, x)))), 'a footway off the deck').toBeLessThan(0.6));
        rails.push(w.rail ?? 3);
      } else {
        crossings++;
        expect(w.rail).toBe(0);
        expect(w.y![0]).toBe(w.y![1]);
      }
    }
    expect(footways).toBe(2);
    expect(crossings).toBeGreaterThanOrEqual(1);
    // the bike lane next the roadway has no parapet; the footway beyond it has one, on its outside
    expect(rails.sort()).toEqual([0, expect.toBeOneOf([1, 2])]);
  });

  it('keeps Schenley Drive one deck where its two halves meet, open to its footways', () => {
    const halves = named('Schenley Drive', 'road');
    expect(halves.length).toBe(2);
    const joint = halves[0].y![1];
    expect(halves[1].y![0]).toBe(joint);
    for (const h of halves) expect(h.rail).toBe(0);
  });

  it('runs Schenley Bridge straight from end to end: no dip where its halves meet, its footways level with it', () => {
    const [a, b] = named('Schenley Drive', 'road');
    const length = (p: TidyPath) => {
      let len = 0;
      for (let i = 2; i + 1 < p.p.length; i += 2) len += Math.hypot(p.p[i] - p.p[i - 2], p.p[i + 1] - p.p[i - 1]) / 10;
      return len;
    };
    const [la, lb] = [length(a), length(b)];
    // (the joint was left where the map has it, 2.6 m under the line between the bridge's ends)
    expect(a.y![1]).toBeCloseTo(a.y![0] + ((b.y![1] - a.y![0]) * la) / (la + lb), 6);
    // each footway runs the bridge's whole length: at any share of the way along, the roadway's height
    const beside = settled.filter((p) => p.b && p.k === 'walk' && length(p) > 150 && Math.abs(length(p) - (la + lb)) < 12);
    expect(beside.length).toBe(2);
    for (const walk of beside) {
      for (const share of [0.25, 0.5, 0.75]) {
        const at = walk.y![0] + (walk.y![1] - walk.y![0]) * share;
        const road = Math.min(a.y![0], b.y![1]) + Math.abs(b.y![1] - a.y![0]) * (walk.y![0] > walk.y![1] ? 1 - share : share);
        expect(Math.abs(at - road), `a footway ${share} of the way along`).toBeLessThan(0.35);
      }
    }
  });

  it('has you stand on the road that’s drawn, off each end of Schenley Bridge and the Forbes one', () => {
    // (a wide road climbing steeply: the floor was the next strip's start, up to 1.9 m over the tarmac)
    for (const [cx, cz] of [
      [-463, 262],
      [-294, -152],
      [-608, 158],
    ]) {
      for (const s of STRIPS) {
        // (the roadway itself: a lane that drops away beside it starts off inside its width)
        if (!s.road || s.half < 5 || Math.hypot((s.ax + s.bx) / 2 - cx, (s.az + s.bz) / 2 - cz) > 14) continue;
        for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const [x, z, top] = [s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, s.ya + (s.yb - s.ya) * t];
          expect(Math.abs(floorAt(x, z, top + 0.45).y - top), `the floor off the road at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.5);
        }
      }
    }
  });

  it('roofs the walkway over Forbes at the Litchfield Towers, and leaves its decks and the street under it open', () => {
    // the two unnamed buildings the map wraps round it
    const covers = BUILDINGS.filter((b) => !b.name && b.bottom - b.base > 2 && b.centre[0] < -1040 && b.centre[0] > -1110 && b.centre[1] > 55 && b.centre[1] < 125);
    expect(covers.length).toBe(2);
    let deck = 0;
    for (const s of STRIPS) {
      if (!s.bridge || s.road) continue;
      for (const t of [0.25, 0.75]) {
        const [x, z, top] = [s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, s.ya + (s.yb - s.ya) * t];
        const cover = covers.find((b) => x > b.box[0] + 1 && x < b.box[2] - 1 && z > b.box[1] + 1 && z < b.box[3] - 1);
        if (!cover) continue;
        deck++;
        // room to walk under the roof, all the way along
        expect(cover.bottom - top, `headroom at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(2.5);
      }
    }
    expect(deck).toBeGreaterThan(20);
    // the street that runs under its west end, at the ground
    for (const [x, z] of [
      [-1091, 79],
      [-1096, 73],
      [-1100, 69],
    ])
      expect(isFree(x, z, 0.4, groundAt(x, z)), `the street under it at ${x}, ${z}`).toBe(true);
  });

  it('leaves a bridge that lands on a building where it is', () => {
    const [pausch] = named('Randy Pausch Memorial Bridge', 'walk');
    // its Gates end is storeys above the ground: untouched; and it keeps both parapets
    expect(pausch.y![0] - groundAt(...ends(pausch)[0])).toBeGreaterThan(8);
    expect(pausch.rail).toBe(3);
  });

  it('can be walked across: no step along the Forbes deck or onto it', () => {
    // (from the last few metres of the street, across, and off the far end)
    let last = floorAt(-299, -148.5 + ((-299 + 285) / 107) * 3.5).y;
    for (let x = -299; x >= -385; x -= 0.5) {
      const y = floorAt(x, -148.5 + ((x + 285) / 107) * 3.5).y;
      expect(Math.abs(y - last), `a step at x = ${x}`).toBeLessThan(0.4);
      last = y;
    }
  });

  it('builds parapets only where a deck has an open side', () => {
    const strip = { ax: 0, az: 0, bx: 10, bz: 0, half: 3, ya: 5, yb: 5, bridge: true, road: true, at: 0 };
    const count = (rail: number) => bridgeGeometry([{ ...strip, rail }]).getAttribute('position').count;
    expect(count(0)).toBeLessThan(count(1));
    expect(count(1)).toBe(count(2));
    expect(count(2)).toBeLessThan(count(3));
  });
});
