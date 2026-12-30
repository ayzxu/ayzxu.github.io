/* A match of volleyball played to its end by volleyBot.ts, who goes up for everything (commits) and, `smart`, aims where they aren't. */
import { arena } from '../arena';
import { balls } from '../ballPhysics';
import { clearTouches } from '../contact';
import { people, stepCrowd } from '../crowdSim';
import { stepHoopers } from '../hoopers';
import { lawnCourts } from '../lawn';
import { initialPlayer } from '../runner';
import { sim } from '../sim';
import { endVolley, joinVolley, startVolley, stepVolley, volley, volleyKeep } from '../volleyGame';
import { groundAt } from '../world';
import type { LawnYou } from '../spikeballGame';
import { restoreRandom, seedRandom } from './seeded';
import { afterFrame, botFrame, makeBot } from './volleyBot';

/** (`each`: every frame of it, you as you're stood; `reads`: it goes by whoever's about to hit it) */
export function playVolley(seed: number, smart: boolean, each?: (you: LawnYou, dt: number) => void, reads = false, how: { blocks?: 0 | 1 | 2 | 3 | 4; hammers?: boolean; slips?: number; sees?: number; masher?: boolean; spam?: boolean } = {}): { us: number; them: number; beat: typeof volley.beat } {
  seedRandom(seed);
  people.length = balls.length = 0;
  clearTouches();
  joinVolley();
  const c = lawnCourts().volley!;
  const [x0, z0] = [c.x - c.ux * 6, c.z - c.uz * 6];
  const s = initialPlayer();
  Object.assign(s, { x: x0, z: z0, y: groundAt(x0, z0) });
  startVolley(x0, z0);
  const bot = makeBot(x0, z0, seed, smart, how.masher ?? false);
  bot.commits = true;
  bot.reads = reads;
  bot.blocks = how.blocks ?? 0;
  bot.hammers = how.hammers ?? false;
  bot.slips = how.slips ?? 0;
  bot.sees = how.sees ?? 0.15;
  bot.spam = how.spam ?? false;
  const dt = 1 / 60;
  for (let t = 0; t < 900 && volley.phase !== 'over'; t += dt) {
    sim.rate = 1;
    sim.time += dt;
    arena.poseT += dt;
    const me = botFrame(bot, dt);
    Object.assign(s, { x: bot.x, z: bot.z });
    stepVolley(dt, me);
    afterFrame(bot, dt);
    const k = volleyKeep(bot.x, bot.z);
    if (k) [bot.x, bot.z] = k;
    stepCrowd(dt, s, () => true);
    stepHoopers(dt);
    each?.(me, dt);
  }
  const { us, them } = volley.score;
  const { beat } = volley;
  endVolley();
  restoreRandom();
  return { us, them, beat };
}
