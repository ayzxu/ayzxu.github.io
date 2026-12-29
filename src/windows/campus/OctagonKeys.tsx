/* OctagonKeys — what the keys do in the octagon, on the screen, where your hands are: on the right the four that hit, laid out as they are on
   the keyboard, and on the left what the other hand holds down to change them. Each says what it would throw this very moment (so with Shift
   down they're hooks and head kicks, and up close an uppercut), lights as it's pressed, and fills up as it's held. G puts them away,
   and gets them out again. */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { STRIKES, type Button } from './octagonMoves';
import { drill, subscribeDrill } from './octagonDrill';
import { keysShown, subscribeKeys } from './octagonKept';
import { blowOf, towards } from './octagonRules';
import { fight, hands } from './octagonState';

const HITS: [Button, string][] = [
  ['rightHand', 'U'],
  ['rightLeg', 'I'],
  ['leftHand', 'H'],
  ['leftLeg', 'J'],
];
/** Short enough to go on a key */
const SHORT: Partial<Record<string, string>> = {
  'Lead hook': 'Hook',
  'Rear hook': 'Hook',
  'Lead uppercut': 'Uppercut',
  'Rear uppercut': 'Uppercut',
  'Jab to the body': 'Body jab',
  'Cross to the body': 'Body cross',
  'Lead hook to the body': 'Body hook',
  'Rear hook to the body': 'Body hook',
  'Lead leg kick': 'Leg kick',
  'Rear leg kick': 'Leg kick',
  'Lead body kick': 'Body kick',
  'Rear body kick': 'Body kick',
  'Lead head kick': 'Head kick',
  'Rear head kick': 'Head kick',
  'Spinning backfist': 'Backfist',
  'Spinning back kick': 'Spin kick',
};

export function FightKeys() {
  const on = useSyncExternalStore(subscribeKeys, keysShown);
  const teaching = useSyncExternalStore(subscribeDrill, () => drill.on);
  const root = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<string[]>([]);
  useEffect(() => {
    if (!on && !teaching) return;
    let frame = 0;
    let was = '';
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const n = root.current;
      if (!n || !fight.on) return;
      const [you, they] = fight.fighters;
      const [dx, dz] = [they.x - you.x, they.z - you.z];
      const far = Math.hypot(dx, dz);
      const toward = towards(you.vx, you.vz, dx, dz);
      const now = HITS.map(([button]) => {
        const name = STRIKES[blowOf({ button, tech: hands.tech, low: hands.low }, you.lead, toward, far)].name;
        return SHORT[name] ?? name;
      });
      const key = now.join('|');
      if (key !== was) {
        was = key;
        setLabels(now);
      }
      // (straight to the page: they go up and down with your fingers)
      const st = you.act === 'strike' ? you.strike : null;
      n.querySelectorAll<HTMLElement>('[data-hit]').forEach((el) => {
        const b = el.dataset.hit as Button;
        const down = hands.held[b];
        if ((el.dataset.down === 'yes') !== down) el.dataset.down = down ? 'yes' : '';
        const load = down && st?.loading ? st.load : 0;
        el.style.setProperty('--load', load.toFixed(3));
      });
      for (const [k, v] of [['tech', hands.tech], ['low', hands.low], ['block', hands.block]] as const) {
        const el = n.querySelector<HTMLElement>(`[data-held="${k}"]`);
        if (el && (el.dataset.down === 'yes') !== v) el.dataset.down = v ? 'yes' : '';
      }
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [on, teaching]);
  if (!on && !teaching) return null;
  return (
    <div className="cage-hands" ref={root}>
      <ul className="cage-hold">
        <li data-held="tech">
          <kbd>Shift</kbd> bigger
        </li>
        <li data-held="low">
          <kbd>E</kbd> body
        </li>
        <li data-held="block">
          <kbd>Space</kbd> block
        </li>
        <li>
          <kbd>Q</kbd> dodge
        </li>
        <li>
          <kbd>C</kbd> duck
        </li>
      </ul>
      <div className="cage-hits">
        {HITS.map(([button, key], i) => (
          <span key={button} data-hit={button}>
            <kbd>{key}</kbd>
            {labels[i]}
          </span>
        ))}
        <small>
          Hold one: harder · <kbd>G</kbd> hides this
        </small>
      </div>
    </div>
  );
}
