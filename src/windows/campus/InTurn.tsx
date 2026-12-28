/* InTurn — things in the scene put up one after another as it opens, and not all in one go.

   Building the campus is a second or two of work: the ground, the buildings, the
   stadium, each with everything it's made of. All of it at once was all of that time with the page
   stuck, the loading screen's own bar along with it. There's nobody to see it half done
   (nothing's drawn till the last of it's up: rising.ts), so each piece has a go of its own, and in
   between the page gets on with whatever else there is.

   Once they're up they're up: this is only the first time. */

import { Children, useEffect, useState } from 'react';
import { hold, release } from './rising';

const queue: (() => void)[] = [];
let going = 0;
/** One of them, and then the rest after a breath. (Not by the frame: there are none, in a tab that's not looked at) */
function next() {
  going = queue.length ? window.setTimeout(next) : 0;
  queue.shift()?.();
}

export function InTurn({ children }: { children: React.ReactNode }) {
  const all = Children.toArray(children);
  const [up, setUp] = useState(0);
  const total = all.length;
  /** (they've all been up once: whatever comes and goes after that, comes and goes) */
  const [done, setDone] = useState(false);
  const [me] = useState(() => ({}));
  // (from before the first frame there is, and not after it)
  useState(() => hold(me));
  useEffect(() => {
    hold(me);
    return () => release(me);
  }, [me]);
  useEffect(() => {
    if (done) return;
    const step = () => {
      if (up >= total) {
        release(me);
        setDone(true);
      } else setUp((n) => n + 1);
    };
    queue.push(step);
    going ||= window.setTimeout(next);
    return () => {
      const i = queue.indexOf(step);
      if (i >= 0) queue.splice(i, 1);
    };
  }, [up, total, done, me]);
  return <>{done ? all : all.slice(0, up)}</>;
}
