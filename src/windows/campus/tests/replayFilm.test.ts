/* A play shown again is what was played (film.ts): you, everybody else and the ball, each where they were drawn at that
   moment the first time, however slowly it's going. It once had a spike hit with the ends of the fingers, and a set with nobody's hands on it. */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import '../venues';
import { arena } from '../arena';
import { balls } from '../ballPhysics';
import { clearTouches } from '../contact';
import { people, stepCrowd } from '../crowdSim';
import { endFilm, film } from '../film';
import { lawnCourts } from '../lawn';
import { initialPlayer } from '../runner';
import { sim } from '../sim';
import { endVolley, joinVolley, rematchVolley, startVolley, stepVolley, volley, volleyInside, volleyKeep } from '../volleyGame';
import { groundAt } from '../world';
import { drawn } from './drawn';
import { restoreRandom, seedRandom } from './seeded';
import { afterFrame, botFrame, makeBot } from './volleyBot';
import { yourFigure } from './yourFigure';

afterEach(() => {
  if (volley.on) endVolley();
  endFilm();
  restoreRandom();
  clearTouches();
  people.length = 0;
  sim.rate = 1;
});

type Shot = { t: number; you: THREE.Vector3[]; them: (THREE.Vector3[] | null)[]; ball: THREE.Vector3; block: boolean };

/** `secs` of volleyball; how far off everything in each replay was from the first time (m): your joints, theirs, the ball */
function play(seed: number, secs: number) {
  seedRandom(seed);
  people.length = 0;
  balls.length = 0;
  clearTouches();
  joinVolley();
  const c = lawnCourts().volley!;
  const [x0, z0] = [c.x - c.ux * 6, c.z - c.uz * 6];
  const s = initialPlayer();
  Object.assign(s, { x: x0, z: z0, y: groundAt(x0, z0) });
  startVolley(x0, z0);
  arena.early = true;
  const bot = makeBot(x0, z0, seed, true);
  const fig = yourFigure();
  const live: Shot[] = [];
  const off = { you: [] as number[], them: [] as number[], ball: [] as number[], replays: 0 };
  const dt0 = 1 / 60;
  let shown = false;
  for (let t = 0; t < secs; t += dt0) {
    const dt = Math.min(0.05, sim.rate * dt0);
    sim.time += dt;
    arena.poseT += dt;
    if (arena.puppet?.done) arena.puppet = null;
    const me = botFrame(bot, dt);
    if (volley.replay) me.hit = me.alt = false;
    Object.assign(s, { x: bot.x, z: bot.z });
    stepVolley(dt, me);
    afterFrame(bot, dt);
    const keep = volleyKeep(bot.x, bot.z);
    if (keep) [bot.x, bot.z] = keep;
    if (volley.phase === 'over') rematchVolley();
    stepCrowd(dt, s, () => true);
    const p = volley.replay ? arena.puppet : null;
    fig.draw(p ? { ...me, x: p.x, y: p.y, z: p.z, vx: 0, vz: 0, facing: p.facing, airborne: p.airborne } : { ...me, x: bot.x, z: bot.z }, dt);
    const spot = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const now: Shot = {
      t: 0,
      you: [fig.rig.neck, fig.rig.hands[0], fig.rig.hands[1], fig.rig.ankle[0], fig.rig.ankle[1]].map(spot),
      them: volleyInside.players().map((w) => {
        if (!w) return null;
        const d = drawn(w, sim.time, dt);
        return [d.head, d.palm[0], d.palm[1], new THREE.Vector3().setFromMatrixPosition(d.foot[0]), new THREE.Vector3().setFromMatrixPosition(d.foot[1])].map((v) => v.clone());
      }),
      ball: new THREE.Vector3(volley.ball!.x, volley.ball!.y, volley.ball!.z),
      block: arena.pose === 'block',
    };
    const r = volleyInside.replay();
    if (!r.on) {
      now.t = r.clock;
      live.push(now);
      shown = false;
      continue;
    }
    if (!shown) {
      shown = true;
      off.replays++;
    }
    const i = live.findIndex((q, k) => k + 1 < live.length && q.t <= r.t && live[k + 1].t > r.t);
    if (i < 0) continue;
    const [a, b] = [live[i], live[i + 1]];
    const k = (r.t - a.t) / (b.t - a.t);
    const far = (n: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3) => n.distanceTo(x.clone().lerp(y, k));
    // (a block of yours is shown with your hands there on time, whenever they were)
    if (film.you) now.you.forEach((v, j) => off.you.push(far(v, a.you[j], b.you[j])));
    now.them.forEach((w, n) => {
      const [x, y] = [a.them[n], b.them[n]];
      if (w && x && y)
        w.forEach((v, j) => {
          const f = far(v, x[j], y[j]);
          off.them.push(f);
        });
    });
    off.ball.push(far(now.ball, a.ball, b.ball));
  }
  fig.dispose();
  endVolley();
  return off;
}

const most = (a: number[]) => a.reduce((m, v) => Math.max(m, v), 0);

describe('a play shown again', () => {
  it('has everybody just where they were, hands, heads and feet, and the ball', () => {
    let n = 0;
    for (const seed of [1, 2, 4]) {
      const off = play(seed, 60);
      n += off.replays;
      // (a centimetre or so's lost between one frame and the next, more for a hand that's going at ten metres a second)
      for (const [who, d] of [['you', off.you], ['the others', off.them]] as const) {
        const sorted = [...d].sort((a, b) => a - b);
        expect(sorted[Math.floor(d.length * 0.95)] ?? 0, `${who}, seed ${seed}`).toBeLessThan(0.04);
        expect(most(d), `${who}, seed ${seed}`).toBeLessThan(0.15);
      }
      expect(most(off.ball), `the ball, seed ${seed}`).toBeLessThan(0.12);
    }
    expect(n).toBeGreaterThan(2);
  }, 60000);
});
