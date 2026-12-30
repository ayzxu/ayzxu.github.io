/* Impossible mode at the volleyball (hardMode.ts, volleyGame.ts): the two across the net hammer it, and nothing but a block that's square to it at the top of your jump stops that. */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { levelOf, nextLevel, readHard, setHard, setLevel, TOP_GAMES } from '../hardMode';
import { PASS_BACK, volley, volleyInside } from '../volleyGame';
import { playVolley } from './volleyPlayer';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
afterAll(() => {
  setLevel('volley', 0);
  vi.unstubAllGlobals();
});

type How = { blocks?: 0 | 1 | 2 | 3 | 4; hammers?: boolean; slips?: number; sees?: number; masher?: boolean; spam?: boolean; /** every serve of yours is a jump serve timed just right */ aces?: boolean };
/** A few matches of it, played by the bot as it's told: who won them, the points, how many of theirs were hammered, and what became of those */
function matches(level: 0 | 1 | 2, how: How, seeds: number[]) {
  setLevel('volley', level);
  const out = { wins: 0, us: 0, them: 0, hammered: 0, roofed: 0, mine: 0, passed: 0, dug: 0, mates: 0, tips: 0, tipped: 0, swatted: 0, again: 0, served: 0, free: 0, covered: 0, lost: 0, depth: {} as Record<string, number[]>, beat: [] as (string | null)[] };
  for (const seed of seeds) {
    let gen = -1;
    let hot = -1;
    let tip = -1;
    let passed = '';
    let was = { kind: '', by: -1, slam: false };
    const g = playVolley(
      seed,
      true,
      (you) => {
        const f = volleyInside.flight();
        if (!f) return;
        // (a serve of yours, as good as it gets)
        if (how.aces && f.live && f.kind === 'serve' && f.by === volleyInside.you()) f.slam = true;
        if (f.gen === gen) {
          // (one of theirs that was tipped, down on your side with nobody having touched it)
          if (tip === gen && !f.live && f.u < 0) {
            out.tipped++;
            tip = -1;
          }
          return;
        }
        const me = volleyInside.you();
        // (off their block, and you've swung at it again)
        if (was.kind === 'block' && was.by >= 2 && f.by === me && f.kind === 'spike') out.again++;
        // (a tip of theirs, swatted out of the air)
        if (tip === gen && f.by === me && f.kind === 'spike') out.swatted++;
        // (what they made of a perfect serve)
        if (was.kind === 'serve' && was.by === me && was.slam && f.by >= 2) {
          out.served++;
          if (f.kind === 'over') out.free++;
        }
        // (one of yours that's come back off their block, and you've got your arms to it: how that went)
        if (was.kind === 'block' && was.by >= 2 && f.by === me && f.kind === 'pass') {
          if (/Mashed|Shanked/.test(volley.grade?.text ?? '')) out.lost++;
          else out.covered++;
        }
        // (how far off the net a pass of yours from the back of the court came down, by how it was timed)
        if (passed && f.by !== me && f.by < 2) (out.depth.all ??= []).push(Math.abs(f.u));
        passed = f.by === me && f.kind === 'pass' && was.kind !== 'block' && !/Mashed|Shanked/.test(volley.grade?.text ?? '') && volleyInside.local(you.x, you.z)[0] < -3.8 ? 'all' : '';
        was = { kind: f.kind, by: f.by, slam: f.slam };
        tip = -1;
        if (f.kind === 'tip' && f.by >= 2) {
          out.tips++;
          tip = f.gen;
        }
        // (whatever's touched one of theirs that was hammered, the touch after it)
        if (hot === gen) {
          if (f.kind === 'block' && f.by === volleyInside.you()) out.roofed++;
          // (got under: not a serve, which is the next thing you touch if theirs was out or in the net)
          else if (f.by === volleyInside.you() && f.kind !== 'serve') out.passed++;
          else if (f.by < 2 && f.kind !== 'serve') out.dug++;
        }
        gen = f.gen;
        hot = -1;
        if (f.slam && f.kind === 'spike') {
          if (f.by >= 2) {
            out.hammered++;
            hot = gen;
          } else if (f.by === volleyInside.you()) out.mine++;
          else out.mates++;
        }
      },
      true,
      how,
    );
    out.us += g.us;
    out.them += g.them;
    if (g.us > g.them) out.wins++;
    out.beat.push(g.beat);
  }
  return { ...out, share: out.us / (out.us + out.them) };
}

describe('how hard it’s to be', () => {
  it('goes round off, hard, impossible at the volleyball, and off and on at the rest', () => {
    setLevel('volley', 0);
    expect(TOP_GAMES).toContain('volley');
    const seen = [0, 1, 2].map(() => {
      setLevel('volley', nextLevel('volley'));
      return levelOf('volley');
    });
    expect(seen).toEqual([1, 2, 0]);
    setLevel('tennis', nextLevel('tennis'));
    expect(levelOf('tennis')).toBe(1);
    // (there's no impossible tennis: asked for, it's hard)
    setLevel('tennis', 2);
    expect(levelOf('tennis')).toBe(1);
    setLevel('tennis', nextLevel('tennis'));
    expect(levelOf('tennis')).toBe(0);
    // the old switch still does what it did
    setLevel('volley', 2);
    setHard('volley', true);
    expect(levelOf('volley')).toBe(1);
    setHard('volley', false);
    expect(levelOf('volley')).toBe(0);
  });

  it('reads back what was kept before there was an impossible mode, and nothing that isn’t ours', () => {
    const old = readHard(JSON.stringify({ on: { volley: true, hoops: false }, beat: { volley: 3 } }));
    expect(old.on.volley).toBe(true);
    expect(old.top.volley).toBe(false);
    expect(old.beat.volley).toBe(3);
    expect(old.topBeat.volley).toBe(0);
    const now = readHard(JSON.stringify({ on: { volley: true, tennis: true }, top: { volley: true, tennis: true }, topBeat: { volley: 2, tennis: 'x' } }));
    expect(now.top.volley).toBe(true);
    expect(now.top.tennis).toBe(false);
    expect(now.topBeat.volley).toBe(2);
    expect(now.topBeat.tennis).toBe(0);
    // (impossible's only ever on with hard)
    expect(readHard(JSON.stringify({ on: { volley: false }, top: { volley: true } })).top.volley).toBe(false);
    expect(readHard('not json').top.volley).toBe(false);
  });
});

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const usual = matches(0, {}, [1, 2, 3]);
const hard = matches(1, {}, [1, 2, 3, 4, 5, 6, 7, 8]);
const plain = matches(2, {}, SEEDS);
// (by eye, the way anybody would: at the net in front of whoever's coming in to hit it, and off the ground a beat after they are)
const late = matches(2, { blocks: 4, sees: 0.3, hammers: true }, SEEDS);
// (and one that's told where it's going and when, but is late for half of them)
const sloppy = matches(2, { blocks: 1, hammers: true, slips: 0.5 }, SEEDS);
const exact = matches(2, { blocks: 4, sees: 0.2, hammers: true }, SEEDS);

describe('impossible volleyball', () => {
  it('is the only one where they hammer it', () => {
    expect(usual.hammered).toBe(0);
    expect(hard.hammered).toBe(0);
    expect(usual.mates).toBe(0);
    expect(hard.mates).toBe(0);
    // (several a match, there: and your partner the odd one back)
    expect(plain.hammered).toBeGreaterThan(SEEDS.length * 4);
    expect(plain.mates + exact.mates).toBeGreaterThan(0);
  });

  it('has one of theirs that’s hammered stopped by nothing but your block: never got under, and never by hands that are late', () => {
    for (const m of [plain, late, sloppy, exact]) {
      expect(m.passed).toBe(0);
      // (nor by your partner)
      expect(m.dug).toBe(0);
    }
    expect(plain.roofed).toBe(0);
    expect(late.hammered).toBeGreaterThan(SEEDS.length * 4);
    expect(late.roofed).toBe(0);
    // square to it and at the top of the jump, it's roofed, as a rule (the rest of the time you weren't up at the net for it)
    expect(exact.roofed / exact.hammered).toBeGreaterThan(0.4);
    expect(sloppy.roofed / sloppy.hammered).toBeLessThan(exact.roofed / exact.hammered - 0.15);
  });

  it('isn’t won by anybody who doesn’t stop them, or stops half of them', () => {
    console.log(
      `impossible volley, ${SEEDS.length} matches each: no blocks ${plain.wins} won (${(plain.share * 100).toFixed(0)}% of the points); a beat too late every time ${late.wins} (${(late.share * 100).toFixed(0)}%); late for half ${sloppy.wins} (${(sloppy.share * 100).toFixed(0)}%); on time ${exact.wins} (${(exact.share * 100).toFixed(0)}%, ${exact.roofed} of ${exact.hammered} roofed)`,
    );
    console.log(`  theirs hammered: ${plain.hammered}, ${late.hammered}, ${sloppy.hammered}, ${exact.hammered}; roofed: ${plain.roofed}, ${late.roofed}, ${sloppy.roofed}, ${exact.roofed}; your partner's: ${plain.mates}, ${exact.mates}; hard ${(hard.share * 100).toFixed(0)}%, usual ${(usual.share * 100).toFixed(0)}%`);
    expect(plain.wins).toBeLessThanOrEqual(1);
    expect(late.wins).toBeLessThanOrEqual(1);
    expect(plain.share).toBeLessThan(0.43);
    expect(late.share).toBeLessThan(0.47);
    expect(sloppy.wins).toBeLessThanOrEqual(SEEDS.length / 2 - 1);
    expect(plain.beat.filter(Boolean).length).toBe(plain.wins);
  });

  it('and is there to be won by somebody who stops every one of them', () => {
    // (most of them, here; a few at the least, wherever it's run)
    expect(exact.wins).toBeGreaterThanOrEqual(3);
    expect(exact.wins).toBeGreaterThan(Math.max(plain.wins, late.wins) + 1);
    expect(exact.share).toBeGreaterThan(0.46);
    expect(exact.share).toBeGreaterThan(sloppy.share + 0.04);
    expect(exact.share).toBeGreaterThan(plain.share + 0.12);
  });

  it('is a good deal harder than hard', () => {
    // (the same bot, that never goes up to block: a few points in the hundred fewer, and never a match)
    expect(plain.share).toBeLessThan(hard.share + 0.02);
    expect(plain.wins).toBeLessThanOrEqual(hard.wins);
    expect(hard.share).toBeLessThan(usual.share);
  });
});

describe('what they do instead of hammering it', () => {
  it('tips it round you when you’re up at the net for it, to where nobody is: and that’s not swatted on the way down', () => {
    console.log(`  their tips: ${plain.tips} with nobody up (${plain.tipped} down), ${exact.tips} with you up (${exact.tipped} down, ${exact.swatted} swatted)`);
    // (a good few a match, with somebody up in front of them; hardly any with nobody)
    expect(exact.tips).toBeGreaterThan(SEEDS.length * 2);
    expect(exact.tips).toBeGreaterThan(plain.tips * 2);
    // still mostly hammered
    expect(exact.hammered).toBeGreaterThan(exact.tips);
    // and they go down, more often than not
    expect(exact.tipped / exact.tips).toBeGreaterThan(0.45);
    for (const m of [plain, late, sloppy, exact]) expect(m.swatted).toBe(0);
  });
});

describe('one that comes back off their block', () => {
  const spammed = matches(1, { spam: true }, [1, 2, 3, 4, 5, 6, 7, 8]);
  it('isn’t swung at again, however the buttons are mashed', () => {
    const mashed = matches(0, { masher: true }, [1, 2, 3, 4]);
    expect(mashed.again).toBe(0);
    for (const m of [usual, hard, plain, exact, spammed]) expect(m.again).toBe(0);
  });

  it('isn’t got up by pressing F over and over: it’s off your arms and away, as a rule', () => {
    console.log(`  off their block, F pressed over and over: ${spammed.lost} lost off the arms, ${spammed.covered} got up`);
    expect(spammed.lost + spammed.covered).toBeGreaterThanOrEqual(4);
    expect(spammed.lost).toBeGreaterThan(spammed.covered);
  });
});

describe('timing', () => {
  it('a jump serve timed just right comes back a free ball, whoever it’s served at', () => {
    for (const level of [0, 1, 2] as const) {
      const m = matches(level, { aces: true }, [1, 2, 3]);
      expect(m.served, `level ${level}`).toBeGreaterThan(3);
      expect(m.free, `level ${level}`).toBe(m.served);
    }
  });

  it('a pass from the back of the court comes down nearer the net timed well than pressed for over and over', () => {
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    // (the bot presses once, as the ball gets to it: well timed, by and large. The other one never stops pressing)
    const well = [...(usual.depth.all ?? []), ...(hard.depth.all ?? []), ...(plain.depth.all ?? [])];
    const badly = matches(0, { spam: true }, [1, 2, 3, 4, 5, 6]).depth.all ?? [];
    console.log(`  passes from the back, where your partner took them: timed well ${well.length} (${mean(well).toFixed(2)} m off the net), mashed ${badly.length} (${mean(badly).toFixed(2)} m)`);
    expect(well.length).toBeGreaterThan(12);
    expect(badly.length).toBeGreaterThan(12);
    // (a good stride further off it, on the whole)
    expect(mean(badly)).toBeGreaterThan(mean(well) + 0.15);
  });

  it('a pass comes down on the setter’s spot timed just right, and further off the net the worse it’s timed', () => {
    expect(PASS_BACK.perfect).toBe(0);
    expect(PASS_BACK.great).toBeGreaterThan(PASS_BACK.perfect);
    expect(PASS_BACK.good).toBeGreaterThan(PASS_BACK.great);
    expect(PASS_BACK.early).toBeGreaterThan(PASS_BACK.good + 0.4);
    expect(PASS_BACK.late).toBe(PASS_BACK.early);
    // (pressing nothing at all isn't as good as pressing well)
    expect(PASS_BACK.auto).toBeGreaterThan(PASS_BACK.good);
  });
});
