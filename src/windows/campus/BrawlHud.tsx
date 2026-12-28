/* BrawlHud — how many you've landed in a row, and what the last of them was
   called (brawl.ts): a line that jumps a little with each one, and fades once it's over. */

import { useSyncExternalStore } from 'react';
import { brawl, subscribeBrawl } from './brawl';
import { ladder } from './ladder';

export function BrawlHud() {
  const version = useSyncExternalStore(subscribeBrawl, () => brawl.version);
  const { count, called } = brawl;
  // (one straight after another: it only jumps)
  const quick = brawl.rush > 2 || ladder.n > 1;
  const beam = called.startsWith('Ka');
  // (one punch isn't anything to shout about)
  if (!version || (count < 2 && !called)) return null;
  return (
    <p key={version} className="campus-brawl" data-big={count >= 100 ? 'most' : count >= 30 ? 'more' : count >= 5 ? 'yes' : undefined} data-rush={quick || undefined} data-beam={beam || undefined} role={quick ? undefined : 'status'}>
      {called && <span>{called}</span>}
      {count > 1 && (
        <b>
          {count} <small>hits</small>
        </b>
      )}
    </p>
  );
}
