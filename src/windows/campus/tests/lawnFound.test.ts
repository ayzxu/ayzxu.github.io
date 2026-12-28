/* What's been found already (lawnFound.ts) is what there is to be found: every search the campus makes for a clear bit of
   lawn, made again, comes to the same place. */
import { expect, it } from 'vitest';
import { lifeSpots } from '../campusLife';
import { lawnCourts, listen } from '../lawn';
import { FOUND, type Found } from '../lawnFound';

it('everything set out on the grass is where it would be if it were looked for', () => {
  const said = { ...FOUND };
  for (const k of Object.keys(FOUND)) delete FOUND[k];
  const looked = new Map<string, Found | null>();
  listen(looked);
  lawnCourts();
  lifeSpots();
  listen(null);
  const now = Object.fromEntries(looked);
  const table = Object.entries(now).map(([k, v]) => `  '${k}': ${v ? `[${v.join(', ')}]` : 'null'},`).join('\n');
  expect(said, `put this in lawnFound.ts:\n${table}`).toEqual(now);
  expect(looked.size).toBeGreaterThan(8);
});
