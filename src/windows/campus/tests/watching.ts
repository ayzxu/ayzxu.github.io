/* A pair of eyes through a whole game (courtEyes.ts), as the scene has them: what they saw, and how calmly. */
import { arena } from '../arena';
import { headBack, makeCourtEyes, openEyes, standEyes, turnEyes } from '../courtEyes';
import { people } from '../crowdSim';
import { eyesFrom } from '../ownBody';

export type Watched = {
  /** in the picture when it was wanted, by what for: frames of it, and how many it was */
  seen: Record<string, [of: number, seen: number]>;
  /** how fast they turned, and gathered to (rad/s, rad/s²), each frame; and how hard they were thrown about (m/s²) */
  turning: number[];
  gathering: number[];
  jolts: number[];
};
export const share = (w: Watched, k: string) => (w.seen[k] ? w.seen[k][1] / w.seen[k][0] : 1);
/** The most of it but for the worst few: `p` of the way up */
export const mostly = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))] ?? 0;
export const average = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

/** `aspect`: the screen's */
export function watcher(aspect = 1.6, fov = 70) {
  const e = makeCourtEyes();
  const out: Watched = { seen: {}, turning: [], gathering: [], jolts: [] };
  e.tall = (fov * Math.PI) / 360;
  e.wide = Math.atan(Math.tan(e.tall) * aspect);
  let on = false;
  let was = [0, 0];
  let p = [0, 0, 0];
  let v = [0, 0, 0];
  let fresh = 0;
  const from = { ahead: 0, up: 0 };
  /** On a frame; `want`: what there is to see, and what for */
  const frame = (s: { x: number; y: number; z: number }, dt: number, want: Iterable<readonly [what: string, at: { x: number; y: number; z: number }]>) => {
    if (!arena.look || arena.shown || arena.puppet) {
      on = false;
      return;
    }
    if (!on) openEyes(e, s.x, s.y, s.z, arena.look);
    if (!on) fresh = 3;
    on = true;
    turnEyes(e, arena.look, 0, 0, 99, dt);
    if (standEyes(e, s.x + arena.nudge.x, s.y, s.z + arena.nudge.z, dt)) fresh = 3;
    const back = headBack(e, people.filter((w) => w.play && Math.hypot(w.x - s.x, w.z - s.z) < 3 && Math.abs(w.y + w.hop - s.y) < 1.4).map((w) => [w.x, w.z] as const), dt);
    const { ahead, up } = eyesFrom(e.pitch, from);
    const at = [e.p[0] + e.lean[0] - Math.sin(e.yaw) * (ahead - back), e.p[1] + e.lean[1] + up, e.p[2] + e.lean[2] - Math.cos(e.yaw) * (ahead - back)];
    const go = at.map((q, i) => (q - p[i]) / dt);
    if (fresh-- <= 0) {
      out.turning.push(Math.hypot(e.yawV, e.pitchV));
      out.gathering.push(Math.hypot(e.yawV - was[0], e.pitchV - was[1]) / dt);
      out.jolts.push(Math.hypot(go[0] - v[0], go[1] - v[1], go[2] - v[2]) / dt);
    }
    was = [e.yawV, e.pitchV];
    p = at;
    v = go;
    for (const [what, q] of want) {
      const d = [q.x - at[0], q.y - at[1], q.z - at[2]];
      const flat = -d[0] * Math.sin(e.yaw) - d[2] * Math.cos(e.yaw);
      const right = d[0] * Math.cos(e.yaw) - d[2] * Math.sin(e.yaw);
      const deep = flat * Math.cos(e.pitch) + d[1] * Math.sin(e.pitch);
      const high = d[1] * Math.cos(e.pitch) - flat * Math.sin(e.pitch);
      const inIt = deep > 0 && Math.abs(high) < deep * Math.tan(e.tall) && Math.abs(right) < deep * Math.tan(e.wide);
      const n = (out.seen[what] ??= [0, 0]);
      n[0]++;
      n[1] += +inIt;
    }
  };
  return { eyes: e, out, frame };
}
