/* Not a test of anything: a look at the fighters, for whoever's working on how they move. `OCTAGON_AUDIT=1 npx vitest run octagonAudit`
   writes strips of pictures (a knockdown and getting up from it, of each sort; rocked; hurt to the body; a leg gone) into the temporary
   folder, and says how far anybody ever was into the canvas, themselves or each other, by what they were doing. */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, it } from 'vitest';
import { bodiesIn, type HumanModel } from '../humans';
import { Actor, drawPair } from '../octagonActor';
import { autopilot, endFight, RISE, startFight, stepFight } from '../octagonGame';
import { STRIKES, type StrikeId, type Zone } from '../octagonMoves';
import { fight, hands, say, since } from '../octagonState';
import { buildRunner, fitRig } from '../runner';
import { inFloor, inOther, inSelf, isTrunk, overFloor, rodsOf, strip, type Deep, type Still } from './octagonLook';

const OUT = process.env.OCTAGON_OUT ?? join(tmpdir(), 'octagon-audit');
const DT = 1 / 60;
/** How big the pictures are (pixels a metre) */
const SCALE = Number(process.env.OCTAGON_SCALE ?? 105);
/** OCTAGON_END=1: every blow from behind whoever's throwing it, down the line of them, and not from the side */
const END = !!process.env.OCTAGON_END;

let bodies: Record<'m' | 'f', HumanModel>;
beforeAll(async () => {
  const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../../../public/campus/fighters.bin.gz', import.meta.url))));
  const all = await bodiesIn(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  bodies = { m: all.find((m) => m.sex === 'male')!, f: all.find((m) => m.sex === 'female')! };
  mkdirSync(OUT, { recursive: true });
});
const actor = (b: 'm' | 'f', seed: number) => {
  const rig = buildRunner();
  return new Actor(rig, fitRig(rig, bodies[b].skeleton), seed);
};

function pair(far: number, at: [number, number] = [0, 0]) {
  startFight(0);
  fight.phase = 'fight';
  const [p, q] = fight.fighters;
  Object.assign(p, { x: at[0] - far / 2, z: at[1], yaw: Math.PI / 2, act: 'guard' });
  Object.assign(q, { x: at[0] + far / 2, z: at[1], yaw: -Math.PI / 2, act: 'guard' });
  const actors: [Actor, Actor] = [actor('m', 0.37), actor('m', 1.81)];
  let last = fight.said;
  const step = (dt = DT) => {
    fight.clock += dt;
    fight.t += dt;
    for (const f of fight.fighters) {
      f.t += dt;
      if (f.strike) f.strike.t += dt * f.strike.pace;
      for (const k of ['rocked', 'bodied', 'buckled'] as const) f[k] = Math.max(0, f[k] - dt);
    }
    for (const e of fight.events.slice(fight.events.length - (fight.said - last))) actors[e.on].feel(e, actors[e.by]);
    last = fight.said;
    drawPair(actors, dt);
  };
  for (let i = 0; i < 40; i++) step();
  return { actors, step, you: p, them: q };
}
let nth = 0;

/** You throw one, and it does `then` to them when it lands; and on from there for `secs`, a picture every `every` */
function scene(name: string, id: StrikeId, then: (b: ReturnType<typeof pair>, t: number) => void, secs: number, every: number, at: [number, number] = [0, 0], end = false, from = 0) {
  const b = pair(STRIKES[id].reach * 0.85, at);
  const { you, them, step, actors } = b;
  const m = STRIKES[id];
  Object.assign(you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
  const stills: Still[] = [];
  let [t0, next] = [-1, from];
  const worst: Record<string, Deep> = {};
  // (and how much of the time they're in themselves, by what they're doing)
  const share: Record<string, [number, number]> = {};
  for (let t = 0; t0 < 0 || t - t0 < secs; t += DT) {
    if (you.strike && t0 < 0 && you.strike.t + DT >= m.hit) {
      you.strike.landed = 'clean';
      step();
      say({ kind: 'land', by: 0, on: 1, strike: id, zone: m.zone, landed: 'clean', power: 0.9 });
      t0 = t;
      then(b, 0);
    } else {
      if (t0 >= 0) then(b, t - t0);
      step();
    }
    if (you.strike && you.strike.t >= m.end) Object.assign(you, { act: 'guard', t: 0, strike: null });
    const since = t0 >= 0 ? t - t0 : t - m.hit;
    if (t0 < 0 && from >= 0) continue;
    const rods = actors.map(rodsOf);
    for (const [k, d] of [['floor', inFloor(rods[1])], ['self', inSelf(rods[1])], ['other', inOther(rods[1], rods[0])]] as const) if (d.by > (worst[k]?.by ?? 0)) worst[k] = { by: d.by, what: `${d.what} ${since.toFixed(2)} ${them.act}` };
    const sh = (share[them.act] ??= [0, 0]);
    sh[1]++;
    if (inSelf(rods[1]).by > 0.03) sh[0]++;
    if (since >= next - 1e-6) {
      next += every;
      stills.push({ rods, label: `${since.toFixed(2)} ${them.act}`, x: actors[1].body.hips.x, z: actors[1].body.hips.z });
    }
  }
  writeFileSync(join(OUT, `${name}.png`), strip(stills, 8, 105, end));
  if (process.env.OCTAGON_SAY) process.stderr.write(`${name}: ${Object.entries(share).map(([k, [n, of]]) => `${k} ${((100 * n) / of).toFixed(0)}% of ${of}`).join(', ')}; ${Object.entries(worst).map(([k, d]) => `${k} ${(d.by * 100).toFixed(1)}cm (${d.what})`).join('; ')}\n`);
  console.log(name, Object.entries(worst).map(([k, d]) => `${k} ${(d.by * 100).toFixed(1)}cm (${d.what})`).join('; '));
  endFight();
}

/** Put down by it, counted over for a bit as they get it together, and up */
const knockdown = (zone: Zone, getsUp = 2.2) => (b: ReturnType<typeof pair>, t: number) => {
  const f = b.them;
  if (t === 0) {
    Object.assign(f, { act: 'down', t: 0, rising: 0, lay: null });
    if (zone === 'leg') f.lame = 1;
    fight.phase = 'count';
    return;
  }
  if (f.act === 'down') {
    f.rising = Math.min(1, Math.max(0, (t - 0.9) / (getsUp - 0.9)));
    if (t >= getsUp) {
      if (f.lay) Object.assign(f, { x: f.lay.x, z: f.lay.z, yaw: f.lay.yaw });
      Object.assign(f, { act: 'rise', t: 0 });
    }
  } else if (f.act === 'rise' && f.t >= RISE) {
    Object.assign(f, { act: 'guard', t: 0, lay: null, rising: 0, rocked: 0.7 });
    fight.phase = 'fight';
  }
};

describe.skipIf(!process.env.OCTAGON_AUDIT)('a look at them', () => {
  it('knockdowns, and getting up', () => {
    scene('down-cross', 'cross', knockdown('head'), 4.4, 0.14);
    scene('down-hook', 'leadHook', knockdown('head'), 4.4, 0.14);
    scene('down-upper', 'rearUpper', knockdown('head'), 4.4, 0.14);
    scene('down-headkick', 'rearHeadKick', knockdown('head'), 4.4, 0.14);
    scene('down-body', 'rearBodyHook', knockdown('body'), 4.4, 0.14);
    scene('down-leg', 'rearLegKick', knockdown('leg'), 4.4, 0.14);
    scene('down-fence', 'cross', knockdown('head'), 4.4, 0.14, [3.6, 0]);
    scene('rise-close', 'cross', knockdown('head'), 3.75, 0.05, [0, 0], false, 2.1);
    scene('rise-end', 'cross', knockdown('head'), 3.75, 0.05, [0, 0], true, 2.1);
    scene('rise-close-hook', 'leadHook', knockdown('head'), 3.75, 0.05, [0, 0], false, 2.1);
    scene('flash', 'cross', knockdown('head', 1.17), 3.2, 0.06);
    scene('flash-hook', 'leadHook', knockdown('head', 1.17), 3.2, 0.06);
    scene('rise-close-body', 'rearBodyHook', knockdown('body'), 3.75, 0.05, [0, 0], false, 2.1);
  });
  it('hurt, and still up', () => {
    scene('rocked', 'cross', ({ them }, t) => t === 0 && Object.assign(them, { act: 'hit', t: 0, rocked: 3 }) && void 0, 3, 0.1);
    scene('rocked-hook', 'leadHook', ({ them }, t) => {
      if (t === 0) Object.assign(them, { act: 'hit', t: 0, rocked: 3 });
      if (them.act === 'hit' && them.t > 0.35) Object.assign(them, { act: 'guard', t: 0 });
    }, 3, 0.1);
    scene('bodied', 'rearBodyHook', ({ them }, t) => {
      if (t === 0) Object.assign(them, { act: 'hit', t: 0, bodied: 2.5 });
      if (them.act === 'hit' && them.t > 0.35) Object.assign(them, { act: 'guard', t: 0 });
    }, 2.4, 0.1);
    scene('buckled', 'rearLegKick', ({ them }, t) => {
      if (t === 0) Object.assign(them, { act: 'hit', t: 0, buckled: 3, lame: 1 });
      if (them.act === 'hit' && them.t > 0.35) Object.assign(them, { act: 'guard', t: 0 });
    }, 2.4, 0.1);
    for (const id of ['rearBodyKick', 'rearHeadKick', 'leadLegKick', 'leadHook', 'rearUpper'] as const) {
      scene(`throw-${id}`, id, ({ them }, t) => {
        if (t === 0) Object.assign(them, { act: 'hit', t: 0 });
        if (them.act === 'hit' && them.t > 0.35) Object.assign(them, { act: 'guard', t: 0 });
      }, STRIKES[id].end - STRIKES[id].hit + 0.1, 0.04, [0, 0], false, -STRIKES[id].hit);
    }
    scene('folded', 'rearBodyHook', ({ them }, t) => t === 0 && Object.assign(them, { act: 'folded', t: 0 }) && void 0, 2.4, 0.15);
  });

  /** One of them thrown, and how it went: eight pictures of it, from as it starts to just after they're back on guard
      (OCTAGON_TIMES=1.3,1.4,…: eight other times to look at, 1 as it lands and 2 as it's over) */
  /** OCTAGON_FAR=0.95: how far apart they are for what lands or is blocked (m), not as far as it's thrown from by rights */
  const FAR = Number(process.env.OCTAGON_FAR ?? 0);
  const TIMES = process.env.OCTAGON_TIMES?.split(',').map(Number) ?? [0.3, 0.62, 0.85, 1, 1.12, 1.3, 1.62, 2.05];
  const thrown = (id: StrikeId, how: 'clean' | 'blocked' | 'missed', power = 0.6, times = TIMES, back?: { theirs: StrikeId; power: number; late: number }): Still[] => {
    const m = STRIKES[id];
    const b = pair(how === 'missed' ? m.reach * 1.22 : FAR || Math.max(m.near + 0.1, m.reach * 0.82));
    const { you, them, step, actors } = b;
    if (how === 'blocked') Object.assign(them, { block: 1, low: m.zone !== 'head' });
    for (let i = 0; i < 20; i++) step();
    Object.assign(you, { act: 'strike', t: 0, strike: { id, n: ++nth, t: 0, pace: 1, landed: null, feint: false, load: 0, loading: false } });
    const stills: Still[] = [];
    const total = m.end + 0.16;
    let [done, shown] = [false, 0];
    for (let t = 0; t < total + 1e-6; t += DT) {
      if (you.strike && !done && you.strike.t + DT >= m.hit) {
        done = true;
        you.strike.landed = how;
        step();
        say({ kind: 'land', by: 0, on: 1, strike: id, zone: m.zone, landed: how, power });
        if (how === 'clean') Object.assign(them, { act: 'hit', t: 0 });
      } else step();
      // (and hit back, that many frames after theirs got there)
      if (back && you.strike && done && you.strike.t >= m.hit + back.late * DT) {
        Object.assign(you, { act: 'hit', t: 0, strike: null });
        say({ kind: 'land', by: 1, on: 0, strike: back.theirs, zone: STRIKES[back.theirs].zone, landed: 'clean', power: back.power });
      }
      if (you.act === 'hit' && you.t > 0.32) Object.assign(you, { act: 'guard', t: 0 });
      if (them.act === 'hit' && them.t > 0.32) Object.assign(them, { act: 'guard', t: 0 });
      if (you.strike && you.strike.t >= m.end) Object.assign(you, { act: 'guard', t: 0, strike: null });
      // (thick about when it lands: that's where there's most to see)
      const at = times[shown];
      const when = at <= 1 ? at * m.hit : m.hit + ((at - 1) / 1) * (m.end - m.hit);
      if (shown < 8 && t + DT > when) {
        shown++;
        stills.push({ rods: actors.map(rodsOf), label: `${how} ${power} ${t.toFixed(2)}`, x: (actors[0].body.hips.x + actors[1].body.hips.x) / 2, z: 0 });
      }
    }
    endFight();
    return stills;
  };
  it('every blow: clean, blocked, and missed', () => {
    const only = process.env.OCTAGON_ONLY?.split(',');
    for (const id of Object.keys(STRIKES) as StrikeId[]) {
      if (only && !only.includes(id)) continue;
      writeFileSync(join(OUT, `blow-${id}.png`), strip([...thrown(id, 'clean'), ...thrown(id, 'blocked'), ...thrown(id, 'missed')], 8, SCALE, END));
    }
  }, 120000);

  it('taking one: a light one, a fair one, and a hard one, wherever it lands', () => {
    const AFTER = [0.9, 1, 1.1, 1.25, 1.45, 1.7, 2, 2.3];
    for (const id of ['jab', 'leadHook', 'rearUpper', 'overhand', 'bodyCross', 'leadBodyHook', 'rearBodyKick', 'rearLegKick', 'rearHeadKick', 'teep'] as StrikeId[]) {
      writeFileSync(join(OUT, `took-${id}.png`), strip([0.2, 0.55, 0.95].flatMap((p) => thrown(id, 'clean', p, AFTER)), 8, SCALE));
    }
  }, 120000);

  it('hit as their own lands: by a jab, and by a cross', () => {
    const AFTER = [0.95, 1.04, 1.1, 1.16, 1.24, 1.34, 1.5, 1.8];
    for (const id of ['cross', 'leadHook', 'leadUpper', 'rearBodyHook'] as StrikeId[]) {
      writeFileSync(join(OUT, `back-${id}.png`), strip([...thrown(id, 'clean', 0.6, AFTER, { theirs: 'jab', power: 0.35, late: 1 }), ...thrown(id, 'clean', 0.6, AFTER, { theirs: 'cross', power: 0.9, late: 1 }), ...thrown(id, 'missed', 0.6, AFTER, { theirs: 'cross', power: 0.9, late: 4 })], 8, SCALE));
    }
  }, 120000);

  it('getting about, and getting out of the way', () => {
    /** They do `what`, with a jab coming at them or nothing; a picture every `every` */
    const shown = (name: string, secs: number, every: number, what: (b: ReturnType<typeof pair>, t: number) => void, jab = false) => {
      const b = pair(1.25);
      const { you, them, step, actors } = b;
      const stills: Still[] = [];
      let next = 0;
      for (let t = 0; t < secs; t += DT) {
        if (jab && Math.abs(t - 0.1) < DT / 2) Object.assign(you, { act: 'strike', t: 0, strike: { id: 'jab', n: ++nth, t: 0, pace: 1, landed: 'slipped', feint: false, load: 0, loading: false } });
        if (you.strike && you.strike.t >= STRIKES.jab.end) Object.assign(you, { act: 'guard', t: 0, strike: null });
        what(b, t);
        for (const f of [you, them]) {
          f.x += f.vx * DT;
          f.z += f.vz * DT;
        }
        step();
        if (t >= next - 1e-6) {
          next += every;
          stills.push({ rods: actors.map(rodsOf), label: `${name} ${t.toFixed(2)} ${them.act}`, x: actors[1].body.hips.x - 0.3, z: actors[1].body.hips.z });
        }
      }
      endFight();
      return stills;
    };
    const dodge = (act: 'slip' | 'duck' | 'pull', to: 1 | -1 = 1) => ({ them }: ReturnType<typeof pair>, t: number) => {
      if (Math.abs(t - 0.14) < DT / 2) Object.assign(them, { act, t: 0, slipTo: to });
      if (them.act === act && them.t > 0.42) Object.assign(them, { act: 'guard', t: 0 });
    };
    writeFileSync(join(OUT, 'move-dodges.png'), strip([...shown('slip', 0.8, 0.1, dodge('slip', 1), true), ...shown('slip', 0.8, 0.1, dodge('slip', -1), true), ...shown('duck', 0.8, 0.1, dodge('duck'), true), ...shown('pull', 0.8, 0.1, dodge('pull'), true)], 8, 105));
    const walk = (vx: number, vz: number) => ({ them }: ReturnType<typeof pair>, t: number) => {
      const on = t > 0.2 && t < 1.2;
      // (eased on and off, as the fight does it)
      them.vx += ((on ? vx : 0) - them.vx) * 0.25;
      them.vz += ((on ? vz : 0) - them.vz) * 0.25;
    };
    writeFileSync(join(OUT, 'move-walks.png'), strip([...shown('back', 0.8, 0.05, walk(1.6, 0)), ...shown('in', 0.5, 0.05, walk(-1.6, 0)).slice(0, 8), ...shown('round', 0.8, 0.05, walk(0, 1.6))], 8, 105));
    writeFileSync(join(OUT, 'move-guard.png'), strip([...shown('guard', 2.4, 0.15, () => {}), ...shown('hands up', 1.6, 0.2, ({ them }, t) => void (them.block = t > 0.3 && t < 1.1 ? 1 : 0))], 8, 105));
  }, 120000);

  it('whole fights: how far into anything anybody ever is, by what they were doing', () => {
    const random = Math.random;
    let seed = 7;
    Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const worst: Record<string, Deep & { n: number; frames: number }> = {};
    // (and a strip of one bit of one of them, to look at: OCTAGON_SHOT=foe:who:from:to)
    const shot = (process.env.OCTAGON_SHOT ?? '').split(':').map(Number);
    const stills: Still[] = [];
    const note = (key: string, d: Deep, what: string, least: number) => {
      const w = (worst[key] ??= { by: 0, what: '', n: 0, frames: 0 });
      w.frames++;
      if (d.by > least) w.n++;
      if (d.by > w.by) Object.assign(w, { by: d.by, what: `${d.what} @ ${what}` });
    };
    try {
      for (const [foe, sex] of [[0, 'm'], [2, 'f'], [4, 'm'], [1, 'f'], [3, 'm']] as const) {
        autopilot(0.8);
        startFight(foe);
        const actors: [Actor, Actor] = [actor(sex, 0.37), actor(sex, 1.81)];
        let last = 0;
        for (let t = 0; t < 60 && !(fight.phase === 'result' && fight.t > 3); t += DT) {
          hands.skip = fight.phase === 'walkout' || fight.phase === 'faceoff' || fight.phase === 'corner';
          stepFight(DT);
          for (const e of since(last).fresh) actors[e.on].feel(e, actors[e.by]);
          last = fight.said;
          drawPair(actors, DT);
          const rods = actors.map(rodsOf);
          if (shot.length === 4 && foe === shot[0] && t >= shot[2] && t <= shot[3] && Math.round(t / DT) % 5 === 0) {
            const who = fight.fighters[shot[1]];
            stills.push({ rods: [rods[shot[1] ? 0 : 1], rods[shot[1]]], label: `${t.toFixed(2)} ${who.act} ${who.t.toFixed(2)}`, x: actors[shot[1]].body.hips.x, z: actors[shot[1]].body.hips.z });
          }
          actors.forEach((_, w) => {
            const f = fight.fighters[w];
            const o = fight.fighters[w ? 0 : 1];
            const what = `foe ${foe} t ${t.toFixed(2)} ${fight.phase} ${f.act} ${f.strike?.id ?? ''} ${f.strike?.t.toFixed(2) ?? ''} vs ${o.act} ${o.strike?.id ?? ''}`;
            note(`floor ${f.act}`, inFloor(rods[w]), what, 0.02);
            note(`self ${f.act}${f.act === 'strike' ? ' ' + f.strike!.id : ''}`, inSelf(rods[w]), what, 0.03);
            if (w === 0) note(`other ${f.act}/${o.act}`, inOther(rods[0], rods[1]), what, 0.04);
            // (and what's thrown, by what it is and how far through: into whoever it's thrown at, or they into it)
            if (f.act === 'strike' && f.strike && !f.strike.feint) {
              const m = STRIKES[f.strike.id];
              note(`into ${f.strike.id} ${f.strike.t < m.hit - 0.03 ? 'on its way' : f.strike.t < m.hit + 0.12 ? 'landing' : 'coming back'}${f.strike.landed ? ' ' + f.strike.landed : ''}`, inOther(rods[w], rods[w ? 0 : 1]), what, 0.04);
            }
            if (w === 0) note(`trunks ${f.act}/${o.act}`, inOther(rods[0], rods[1], isTrunk), what, 0.04);
            if (w === 0 && fight.phase === 'fight') note('trunks, all the fight', inOther(rods[0], rods[1], isTrunk), what, 0.04);
            if (f.act === 'down' || f.act === 'out' || f.act === 'rise') note(`hover ${f.act}`, { by: Math.max(0, overFloor(rods[w])), what: '' }, what, 0.03);
          });
        }
      }
    } finally {
      Math.random = random;
      autopilot(null);
      endFight();
    }
    const lines = Object.entries(worst)
      .filter(([, w]) => w.by > 0.02)
      .sort((a, b) => b[1].by - a[1].by)
      .map(([k, w]) => `${k.padEnd(28)} worst ${(w.by * 100).toFixed(1).padStart(5)}cm  over ${((100 * w.n) / w.frames).toFixed(1).padStart(5)}% of ${String(w.frames).padStart(5)}  ${w.what}`);
    writeFileSync(join(OUT, 'depths.txt'), lines.join('\n'));
    if (stills.length) writeFileSync(join(OUT, 'shot.png'), strip(stills, 8, 105));
    console.log(lines.join('\n'));
  }, 120000);
});
