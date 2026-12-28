/* OctagonHud — what's on the screen at a fight, as it's done on television: who they are on the way in, and the tale of the tape; then
   along the foot of it a plate each (a figure of them that colours up where they've been hit, their wind, and how much guard they've
   got left) with the round and the clock in between; the count; how it's gone between rounds; and who won.

   What's hidden in the game's hidden here: that somebody's about to go is for you to see in their legs. When it's you, it's the
   edges of the picture that go.

   It reads octagonState.ts, re-rendering when that bumps its version; whatever moves is drawn straight to the page each frame. */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CursorFree } from './CursorFree';
import { HardTag, HardToggle } from './HardToggle';
import { callOf, learnt, toneOf } from './octagonCalls';
import { CARD, yourRecord } from './octagonCard';
import { REVEAL, ROUND } from './octagonGame';
import { STRIKES } from './octagonMoves';
import { setFightStill, show } from './octagonShow';
import { fight, hands, since, subscribeFight, type Fighter, type Finish } from './octagonState';
import { ReplayTag } from './ReplayTag';
import { sim } from './sim';
import './octagonHud.css';

export type FightHudProps = {
  /** the same again, on to the next of them, or out of the cage */
  onAgain: () => void;
  onNext: () => void;
  onLeave: () => void;
  /** give the cursor back, for the buttons at the end */
  onOver: () => void;
};

const version = () => fight.version;
const clockOf = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const stanceOf = (f: Fighter) => (f.lead > 0 ? 'Orthodox' : 'Southpaw');

/* --- The plates ---------------------------------------------------------------------------------- */

const PARTS = ['head', 'body', 'left', 'right'] as const;

/** Them, facing you: each part of them that can be hurt. (Their left leg's on your right) */
function Figure({ part }: { part: (which: (typeof PARTS)[number], el: SVGElement | null) => void }) {
  return (
    <svg className="cage-figure" viewBox="0 0 40 72" aria-hidden>
      <path className="cage-figure-arms" d="M9.5 19.5 5 33l4.2 6.4 3-1.4-2.6-5 3.6-7zM30.5 19.5 35 33l-4.2 6.4-3-1.4 2.6-5-3.6-7z" />
      <ellipse ref={(el) => part('head', el)} cx="20" cy="8.6" rx="5.6" ry="7" />
      <path ref={(el) => part('body', el)} d="M12 17.6h16l1.6 5-2.8 11.6.9 5H12.3l.9-5-2.8-11.6z" />
      <path ref={(el) => part('left', el)} d="M20.9 41h7l-.5 13.4.9 14.4h3v2h-7.2l-1.8-16z" />
      <path ref={(el) => part('right', el)} d="M19.1 41h-7l.5 13.4-.9 14.4h-3v2h7.2l1.8-16z" />
    </svg>
  );
}

type Live = {
  root: HTMLDivElement | null;
  wind: HTMLElement | null;
  gas: HTMLElement | null;
  guard: HTMLElement | null;
  call: HTMLElement | null;
  parts: Partial<Record<(typeof PARTS)[number], SVGElement | null>>;
};
const live = (): Live => ({ root: null, wind: null, gas: null, guard: null, call: null, parts: {} });

function Plate({ f, el, hard }: { f: Fighter; el: Live; hard: boolean }) {
  const part = useMemo(() => (which: (typeof PARTS)[number], node: SVGElement | null) => void (el.parts[which] = node), [el]);
  return (
    <div className="cage-plate" data-side={f.who ? 'them' : 'you'} ref={(n) => void (el.root = n)}>
      <Figure part={part} />
      <div className="cage-plate-lines">
        <b>
          {f.name}
          {hard && <HardTag on />}
        </b>
        <span className="cage-wind">
          <i data-part="gas" ref={(n) => void (el.gas = n)} />
          <i data-part="wind" ref={(n) => void (el.wind = n)} />
        </span>
        <span className="cage-guard">
          <i ref={(n) => void (el.guard = n)} />
        </span>
      </div>
      <p className="cage-call" ref={(n) => void (el.call = n)} />
    </div>
  );
}

/** Everything that moves while they're at it, drawn as it goes: the plates, the clock, what's called over them, and the edges of the picture */
function Going({ hard }: { hard: boolean }) {
  const [plates] = useState(() => [live(), live()]);
  const clock = useRef<HTMLSpanElement>(null);
  const edges = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  // how much of the picture that covers, for the camera to keep them clear of it
  useEffect(() => {
    const n = bar.current;
    const all = n?.closest<HTMLElement>('.cage-hud');
    if (!n || !all || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const high = all.clientHeight;
      if (high > 0) show.foot = (all.getBoundingClientRect().bottom - n.getBoundingClientRect().top) / high;
      const buttons = all.closest('.campus-hud')?.querySelector('.campus-side .campus-actions');
      if (high > 0) show.top = (buttons ? buttons.getBoundingClientRect().bottom - all.getBoundingClientRect().top + 4 : 44) / high;
    };
    const seen = new ResizeObserver(measure);
    seen.observe(n);
    seen.observe(all);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    let frame = 0;
    let said = fight.said;
    const was = plates.map(() => ({ call: 0, wind: -1, gas: -1, guard: -1, shown: false, parts: {} as Record<string, number> }));
    let shown = '';
    let rung = 0;
    const flash = (n: Element | null | undefined, from: Keyframe, ms: number) => n?.animate?.([from, {}], { duration: ms, easing: 'ease-out' });
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const got = since(said);
      said = got.now;
      for (const e of got.fresh) {
        const call = callOf(e);
        if (call) {
          const n = plates[call.who].call;
          if (n) {
            n.textContent = call.text;
            n.dataset.big = call.big ? 'yes' : '';
            was[call.who].call = performance.now() + (call.big ? 1700 : 1050);
          }
        }
        if (e.kind === 'land' && e.landed === 'clean') {
          const f = fight.fighters[e.on];
          // (which leg: the one that's in front takes it)
          const which = e.zone === 'leg' ? (f.lead > 0 ? 'left' : 'right') : e.zone === 'body' ? 'body' : 'head';
          flash(plates[e.on].parts[which], { fill: '#ffffff', transform: 'scale(1.16)' }, 180 + 260 * (e.power ?? 0.3));
          if ((e.power ?? 0) > 0.5) flash(plates[e.on].root, { transform: `translateX(${e.on ? 5 : -5}px)` }, 220);
        }
      }
      const at = performance.now();
      fight.fighters.forEach((f, i) => {
        const el = plates[i];
        const w = was[i];
        if (w.call && at > w.call && el.call) {
          el.call.textContent = '';
          w.call = 0;
        }
        const set = (n: HTMLElement | null, key: 'wind' | 'gas' | 'guard', v: number) => {
          if (!n || Math.abs(w[key] - v) < 0.3) return;
          w[key] = v;
          n.style.transform = `scaleX(${(v / 100).toFixed(3)})`;
        };
        set(el.wind, 'wind', f.wind);
        set(el.gas, 'gas', f.gas);
        set(el.guard, 'guard', f.guard);
        const low = f.wind < 25;
        if (el.root) {
          if ((el.root.dataset.low === 'yes') !== low) el.root.dataset.low = low ? 'yes' : '';
          // (the guard's only of any interest while it's up, or going)
          const up = f.block > 0.3 || f.guard < 70;
          if (up !== w.shown) {
            w.shown = up;
            el.root.dataset.guard = up ? 'yes' : '';
          }
        }
        for (const p of PARTS) {
          const v = f.health[p];
          const n = el.parts[p];
          if (!n || Math.abs((w.parts[p] ?? -1) - v) < 0.4) continue;
          w.parts[p] = v;
          n.style.fill = toneOf(v);
          // (and round the edge of it, what's never coming back)
          n.style.stroke = toneOf(f.most[p]);
        }
      });
      const now = clockOf(fight.left);
      if (now !== shown && clock.current) {
        clock.current.textContent = shown = now;
        clock.current.dataset.low = fight.left <= 10 ? 'yes' : '';
      }
      // your bell rung: the edges close in, and go in and out a bit
      const you = fight.fighters[0];
      const hurt = you.rocked > 0 ? Math.min(1, 0.55 + you.rocked * 0.25) : you.act === 'down' ? 0.8 : Math.max(0, (you.stun - 60) / 40) * 0.35;
      rung += (hurt - rung) * (hurt > rung ? 0.3 : 0.05);
      if (edges.current) edges.current.style.opacity = rung < 0.01 ? '0' : (rung * (0.86 + 0.14 * Math.sin(at / 170))).toFixed(3);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [plates]);
  const [you, them] = fight.fighters;
  return (
    <>
      <div className="cage-edges" ref={edges} aria-hidden />
      <div className="cage-foot" aria-hidden>
        <Keys />
        <div className="cage-bar" ref={bar}>
          <Plate f={you} el={plates[0]} hard={false} />
          <div className="cage-clock">
            <small>
              Round {fight.round} of {fight.rounds}
            </small>
            <span ref={clock} />
          </div>
          <Plate f={them} el={plates[1]} hard={hard} />
        </div>
      </div>
    </>
  );
}

/* --- What the keys are, the first time ------------------------------------------------------------- */

const SEEN = 'andyos-campus-fight-keys-v1';
type Lesson = { id: string; keys: string[]; what: string };
const LESSONS: Lesson[] = [
  { id: 'punch', keys: ['H', 'U'], what: 'Punch' },
  { id: 'kick', keys: ['J', 'I'], what: 'Kick' },
  { id: 'tech', keys: ['Shift'], what: 'Hooks, head kicks' },
  { id: 'body', keys: ['E'], what: 'To the body' },
  { id: 'block', keys: ['Space'], what: 'Block' },
  { id: 'slip', keys: ['K', 'L'], what: 'Slip, duck' },
];
const known = () => {
  try {
    return localStorage.getItem(SEEN) === 'yes';
  } catch {
    return false;
  }
};

function Keys() {
  const [on, setOn] = useState(() => !known());
  const list = useRef<HTMLUListElement>(null);
  const up = useRef(0);
  useEffect(() => {
    if (!on) return;
    const got = new Set<string>();
    const timer = setInterval(() => {
      if (fight.phase !== 'fight') return;
      up.current += sim.paused ? 0 : 0.09;
      for (const id of learnt(fight.fighters[0])) got.add(id);
      list.current?.querySelectorAll('li').forEach((n) => (n.dataset.done = got.has(n.dataset.id ?? '') ? 'yes' : ''));
      // (most of it's been done, or there's been long enough to read it: it's in the way of the fight)
      if (got.size >= LESSONS.length - 1 || up.current > 25 || fight.round > 1) {
        try {
          localStorage.setItem(SEEN, 'yes');
        } catch {
          // (not allowed: it's only for this visit)
        }
        setOn(false);
      }
    }, 90);
    return () => clearInterval(timer);
  }, [on]);
  if (!on) return null;
  return (
    <ul className="cage-keys" ref={list}>
      {LESSONS.map((l) => (
        <li key={l.id} data-id={l.id}>
          {l.keys.map((k) => (
            <kbd key={k}>{k}</kbd>
          ))}
          {l.what}
        </li>
      ))}
    </ul>
  );
}

/* --- The count --------------------------------------------------------------------------------------- */

function Count({ down }: { down: Fighter }) {
  const bar = useRef<HTMLElement>(null);
  const mine = down.who === 0;
  useEffect(() => {
    if (!mine) return;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, fight.fighters[0].rising).toFixed(3)})`;
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [mine]);
  return (
    <div className="cage-count" data-mine={mine ? 'yes' : undefined}>
      <small>{mine ? 'You’re down' : `${down.name} is down`}</small>
      <b key={fight.count}>{fight.count || ''}</b>
      {mine && (
        <span className="cage-rise">
          <em>
            Get up: mash <kbd>H</kbd> <kbd>U</kbd> <kbd>J</kbd> <kbd>I</kbd>
          </em>
          <span>
            <i ref={bar} />
          </span>
        </span>
      )}
    </div>
  );
}

/* --- How it's gone ------------------------------------------------------------------------------------- */

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–');
function Numbers() {
  const [a, b] = fight.tallies;
  const [you, them] = fight.fighters;
  const rows: [string, string, string][] = [
    ['Landed', `${a.landed} of ${a.thrown}`, `${b.landed} of ${b.thrown}`],
    ['Accuracy', pct(a.landed, a.thrown), pct(b.landed, b.thrown)],
    ['Head', String(a.head), String(b.head)],
    ['Body', String(a.body), String(b.body)],
    ['Legs', String(a.leg), String(b.leg)],
    ['Knockdowns', String(a.downs), String(b.downs)],
  ];
  return (
    <table className="cage-numbers">
      <thead>
        <tr>
          <th scope="col">{you.name}</th>
          <td />
          <th scope="col">{them.name}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([what, mine, theirs]) => (
          <tr key={what}>
            <td>{mine}</td>
            <th scope="row">{what}</th>
            <td>{theirs}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const HOW: Record<Finish, string> = { ko: 'by knockout', tko: 'by stoppage', legs: 'by leg kicks', body: 'to the body', cards: 'on the judges’ cards', draw: 'a draw' };

/** Nobody's told before the referee's put their arm up: until then there's only the waiting for it */
function Ending(props: FightHudProps) {
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (told) return;
    // (by the fight's clock: it stops when that does)
    const timer = setInterval(() => fight.phase === 'result' && fight.t > REVEAL + 1 && setTold(true), 100);
    return () => clearInterval(timer);
  }, [told]);
  if (told) return <Result {...props} />;
  const judged = fight.how === 'cards' || fight.how === 'draw';
  return judged ? <p className="cage-wait">It goes to the judges…</p> : null;
}

function Result({ onAgain, onNext, onLeave, onOver }: FightHudProps) {
  const { winner, how, last, round, cards, belt, foe } = fight;
  const [you, them] = fight.fighters;
  const mine = winner === 0;
  const next = mine && foe < CARD.length - 1;
  const judged = how === 'cards' || how === 'draw';
  const totals = cards.map((c) => c.reduce(([a, b], [x, y]) => [a + x, b + y] as [number, number], [0, 0] as [number, number]));
  const at = clockOf(ROUND - fight.left);
  return (
    <div className="campus-panel campus-hoops-final cage-final" data-side={winner === 1 ? 'left' : undefined} data-judged={judged ? 'yes' : undefined} role="dialog" aria-label="The fight’s over">
      <CursorFree free={onOver} />
      {belt && <span className="cage-belt">The belt’s yours</span>}
      <strong data-tone={mine ? 'good' : winner === null ? undefined : 'bad'}>{winner === null ? 'It’s a draw' : `${mine ? you.name : them.name} wins`}</strong>
      <span className="cage-how">
        {how && winner !== null && HOW[how]}
        {!judged && last && ` · ${STRIKES[last].name}`}
        {!judged && ` · round ${round}, ${at}`}
      </span>
      {judged && (
        <ol className="cage-cards">
          {totals.map(([a, b], i) => (
            <li key={i} data-for={a > b ? 'you' : b > a ? 'them' : undefined}>
              <b>{a}</b>–<b>{b}</b>
            </li>
          ))}
        </ol>
      )}
      <Numbers />
      <div className="campus-race-buttons">
        {next && (
          <button type="button" className="mac-button default" onClick={onNext}>
            Next opponent
          </button>
        )}
        <button type="button" className={`mac-button${next ? '' : ' default'}`} onClick={onAgain}>
          {mine ? 'Again' : 'Rematch'}
        </button>
        <button type="button" className="mac-button" onClick={onLeave}>
          Leave
        </button>
      </div>
      <HardToggle game="fight" />
    </div>
  );
}

/* --- On the way in ---------------------------------------------------------------------------------------- */

function Intro() {
  const [you, them] = fight.fighters;
  const foe = CARD[fight.foe];
  const { view } = show;
  const [won, lost, drawn] = yourRecord();
  if (fight.phase === 'faceoff')
    return (
      <div className="cage-tape">
        <p>Tale of the tape</p>
        <table>
          <thead>
            <tr>
              <th scope="col">{you.name}</th>
              <td>vs</td>
              <th scope="col">{them.name}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Carnegie Mellon</td>
              <th scope="row">Known for</th>
              <td>{foe?.style}</td>
            </tr>
            <tr>
              <td>{won + lost + drawn ? `${won}–${lost}${drawn ? `–${drawn}` : ''}` : 'First fight'}</td>
              <th scope="row">Record</th>
              <td>{foe && `${foe.record[0]}–${foe.record[1]}`}</td>
            </tr>
            <tr>
              <td>{stanceOf(you)}</td>
              <th scope="row">Stance</th>
              <td>{stanceOf(them)}</td>
            </tr>
          </tbody>
        </table>
        {foe && <p className="cage-about">{foe.about}</p>}
      </div>
    );
  if (view === 'them' || view === 'you') {
    const f = view === 'you' ? you : them;
    return (
      <div key={view} className="cage-name" data-side={view === 'you' ? 'you' : 'them'}>
        {view === 'them' && f.nick && <small>“{f.nick}”</small>}
        <b>{f.name}</b>
        <span>{view === 'you' ? 'Carnegie Mellon' : foe ? `${foe.record[0]}–${foe.record[1]} · ${foe.style}` : ''}</span>
      </div>
    );
  }
  return (
    <div className="cage-title">
      <small>College of Fine Arts lawn</small>
      <b>Fight night</b>
      <span>
        {you.name} <i>vs</i> {them.name}
      </span>
      <small>
        {foe?.title ? 'For the belt' : `Fight ${fight.foe + 1} of ${CARD.length}`}
        {fight.hard ? ' · Hard' : ''}
      </small>
    </div>
  );
}

/* --- For whoever's listening to it instead ------------------------------------------------------------------- */

function saying(): string {
  const [you, them] = fight.fighters;
  switch (fight.phase) {
    case 'walkout':
      return `Fight night: ${you.name} against ${them.name}. Space to go on.`;
    case 'fight':
      return `Round ${fight.round} of ${fight.rounds}. Fight.`;
    case 'count':
      return `${you.act === 'down' ? 'You’re down. Mash H, U, J and I to get up' : `${them.name} is down`}. ${fight.count || ''}`;
    case 'corner':
      return `End of round ${fight.round}. You landed ${fight.tallies[0].landed}, they landed ${fight.tallies[1].landed}.`;
    case 'result':
      if (fight.t < REVEAL && (fight.how === 'cards' || fight.how === 'draw')) return 'It goes to the judges.';
      return fight.winner === null ? 'It’s a draw.' : `${fight.winner ? them.name : you.name} wins ${fight.how ? HOW[fight.how] : ''}.`;
    default:
      return '';
  }
}

const STILL = '(prefers-reduced-motion: reduce)';

export function OctagonHud(props: FightHudProps) {
  useSyncExternalStore(subscribeFight, version);
  // (the cameras aren't React's: they're told here how much moving about there's to be)
  useEffect(() => {
    const q = window.matchMedia?.(STILL);
    if (!q) return;
    const say = () => setFightStill(q.matches);
    say();
    q.addEventListener('change', say);
    return () => q.removeEventListener('change', say);
  }, []);
  if (!fight.on) return null;
  const { phase } = fight;
  const [you] = fight.fighters;
  const inIt = phase === 'fight' || phase === 'count' || phase === 'stopped';
  return (
    <div className="cage-hud" data-phase={phase}>
      <p className="campus-visually-hidden" role="status">
        {saying()}
      </p>
      {(phase === 'walkout' || phase === 'faceoff') && <Intro />}
      {inIt && <Going hard={fight.hard} />}
      {phase === 'count' && <Count down={you.act === 'down' || you.act === 'rise' ? you : fight.fighters[1]} />}
      {phase === 'corner' && (
        <div className="cage-between">
          <p>
            End of round {fight.round}
            <small>The judges have marked their cards. You’ll see them if it goes the distance.</small>
          </p>
          <Numbers />
        </div>
      )}
      {phase === 'replay' && (
        <>
          <ReplayTag skip="Space to skip" />
          <div key={show.view} className="cage-wipe" aria-hidden />
        </>
      )}
      {(phase === 'walkout' || phase === 'corner') && (
        <button type="button" className="mac-button cage-skip" onMouseDown={(e) => e.preventDefault()} onClick={() => (hands.skip = true)}>
          {phase === 'corner' ? 'Next round' : 'Skip'} <kbd>Space</kbd>
        </button>
      )}
      {phase === 'result' && <Ending {...props} />}
    </div>
  );
}
