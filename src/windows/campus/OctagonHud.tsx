/* OctagonHud — what's on the screen at a fight, as it's done on television: who they are on the way in, and the tale of the tape; then
   along the top a bar each (what their head's got left, and how near they are to going; their body, their legs and their wind) with the
   round and the clock in between; what's just been landed under whoever landed it, and the big things across the middle; the
   count; how it's gone between rounds; and who won.

   Nothing that decides it's hidden: how near somebody is to being rocked creeps along under their bar. When it's you, the
   edges of the picture go as well.

   It reads octagonState.ts, re-rendering when that bumps its version; whatever moves is drawn straight to the page each frame. */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CursorFree } from './CursorFree';
import { HardTag, HardToggle } from './HardToggle';
import { callOf, shoutOf } from './octagonCalls';
import { CARD, yourRecord } from './octagonCard';
import { drill, LESSONS, subscribeDrill } from './octagonDrill';
import { dazeOf, REVEAL, ROUND } from './octagonGame';
import { FightKeys } from './OctagonKeys';
import { hardness } from './octagonRules';
import { STRIKES } from './octagonMoves';
import { setFightStill, show } from './octagonShow';
import { fight, hands, since, subscribeFight, type Fighter, type Finish } from './octagonState';
import { ReplayTag } from './ReplayTag';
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

/* --- The bars ------------------------------------------------------------------------------------ */

type Live = {
  root: HTMLDivElement | null;
  head: HTMLElement | null;
  most: HTMLElement | null;
  lag: HTMLElement | null;
  daze: HTMLElement | null;
  body: HTMLElement | null;
  legs: HTMLElement | null;
  wind: HTMLElement | null;
  gas: HTMLElement | null;
  guard: HTMLElement | null;
  call: HTMLElement | null;
  run: HTMLElement | null;
};
const live = (): Live => ({ root: null, head: null, most: null, lag: null, daze: null, body: null, legs: null, wind: null, gas: null, guard: null, call: null, run: null });

/** One of them along the top: their name, what their head's got left (and the most it'll come back to), their body and their legs, their wind,
    and under it what they've just landed */
function Bar({ f, el, hard }: { f: Fighter; el: Live; hard: boolean }) {
  return (
    <div className="cage-side" data-side={f.who ? 'them' : 'you'} ref={(n) => void (el.root = n)}>
      <div className="cage-who">
        <b>
          {f.name}
          {hard && <HardTag on />}
        </b>
        <span className="cage-downs" aria-hidden>
          {Array.from({ length: Math.min(3, f.downsAll) }, (_, i) => (
            <i key={i} />
          ))}
        </span>
      </div>
      <span className="cage-life">
        <i data-part="most" ref={(n) => void (el.most = n)} />
        <i data-part="lag" ref={(n) => void (el.lag = n)} />
        <i data-part="head" ref={(n) => void (el.head = n)} />
        <i data-part="daze" ref={(n) => void (el.daze = n)} />
      </span>
      <div className="cage-rest">
        <span className="cage-part">
          <small>Body</small>
          <span>
            <i ref={(n) => void (el.body = n)} />
          </span>
        </span>
        <span className="cage-part">
          <small>Legs</small>
          <span>
            <i ref={(n) => void (el.legs = n)} />
          </span>
        </span>
        <span className="cage-part" data-kind="wind">
          <small>Wind</small>
          <span>
            <i data-part="gas" ref={(n) => void (el.gas = n)} />
            <i data-part="wind" ref={(n) => void (el.wind = n)} />
          </span>
        </span>
      </div>
      <span className="cage-guard">
        <i ref={(n) => void (el.guard = n)} />
      </span>
      <div className="cage-said">
        <b className="cage-run" ref={(n) => void (el.run = n)} />
        <p className="cage-call" ref={(n) => void (el.call = n)} />
      </div>
    </div>
  );
}

/** Everything that moves while they're at it, drawn as it goes: the bars, the clock, what's called, and what the picture does as something lands */
function Going({ hard }: { hard: boolean }) {
  const [bars] = useState(() => [live(), live()]);
  const clock = useRef<HTMLSpanElement>(null);
  const edges = useRef<HTMLDivElement>(null);
  const flashed = useRef<HTMLDivElement>(null);
  const shout = useRef<HTMLParagraphElement>(null);
  const top = useRef<HTMLDivElement>(null);
  // how much of the picture that covers, for the camera to keep them clear of it
  useEffect(() => {
    const n = top.current;
    const all = n?.closest<HTMLElement>('.cage-hud');
    if (!n || !all || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const high = all.clientHeight;
      if (high <= 0) return;
      // (under the campus's own buttons, wherever those are: behind a title bar or not)
      const buttons = all.closest('.campus-hud')?.querySelector('.campus-side .campus-actions');
      if (buttons) n.style.top = `${Math.round(buttons.getBoundingClientRect().bottom - all.getBoundingClientRect().top + 8)}px`;
      // (down to the bars themselves: what's under them is small, and what's said there comes and goes)
      const bar = n.querySelector('.cage-life') ?? n;
      show.top = (bar.getBoundingClientRect().bottom - all.getBoundingClientRect().top + 6) / high;
      show.foot = 0.05;
      const under = n.querySelector('.cage-rest');
      const loud = all.querySelector<HTMLElement>('.cage-shout');
      if (under && loud) loud.style.top = `${Math.round(under.getBoundingClientRect().bottom - all.getBoundingClientRect().top + 8)}px`;
    };
    const seen = new ResizeObserver(measure);
    seen.observe(n);
    seen.observe(all);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    let frame = 0;
    let said = fight.said;
    const was = bars.map(() => ({ call: 0, run: 0, shown: false, lag: 100, held: 0, v: {} as Record<string, number> }));
    let shown = '';
    let rung = 0;
    let shouted = 0;
    let before = performance.now();
    const quiet = () => typeof window.matchMedia === 'function' && window.matchMedia(STILL).matches;
    const flash = (n: Element | null | undefined, frames: Keyframe[], ms: number) => n?.animate?.(frames, { duration: ms, easing: 'ease-out' });
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const at = performance.now();
      const dt = Math.min(0.1, (at - before) / 1000);
      before = at;
      const got = since(said);
      said = got.now;
      for (const e of got.fresh) {
        const call = callOf(e);
        if (call) {
          const n = bars[call.who].call;
          if (n) {
            n.textContent = call.text;
            n.dataset.big = call.big ? 'yes' : '';
            flash(n, [{ opacity: 0, transform: `translateX(${call.who ? 14 : -14}px)` }, {}], 160);
            was[call.who].call = at + (call.big ? 1700 : 1100);
          }
        }
        const loud = shoutOf(e);
        if (loud && shout.current) {
          shout.current.textContent = loud.text;
          shout.current.dataset.tone = loud.tone;
          flash(shout.current, [{ opacity: 0, transform: 'translateX(-50%) scale(1.9) skewX(-10deg)' }, { opacity: 1, transform: 'translateX(-50%) scale(0.96) skewX(-10deg)', offset: 0.6 }, {}], 260);
          shouted = at + 1500;
        }
        if (e.kind === 'land' && e.landed === 'clean') {
          const hardly = hardness(e.power ?? 0);
          // (how many they've landed without one coming back)
          const n = bars[e.by].run;
          if (n && (e.combo ?? 0) >= 2) {
            n.textContent = `${e.combo} hits`;
            flash(n, [{ transform: 'scale(1.5)' }, {}], 180);
            was[e.by].run = at + 1300;
          }
          if (was[e.on].run) was[e.on].run = at;
          flash(bars[e.on].root?.querySelector('.cage-life'), [{ transform: `translate(${e.on ? 4 : -4}px, ${hardly > 1 ? 3 : 1}px)`, filter: 'brightness(2.2)' }, {}], 150 + 70 * hardly);
          if (hardly > 1 && !quiet()) flash(flashed.current, [{ opacity: e.on ? 0.07 + 0.04 * hardly : 0.3 + 0.12 * hardly }, { opacity: 0 }], 150 + 90 * hardly);
          if (flashed.current && hardly > 1) flashed.current.dataset.on = e.on ? 'them' : 'you';
        }
      }
      if (shouted && at > shouted && shout.current) {
        shout.current.textContent = '';
        shouted = 0;
      }
      fight.fighters.forEach((f, i) => {
        const el = bars[i];
        const w = was[i];
        if (w.call && at > w.call && el.call) {
          el.call.textContent = '';
          w.call = 0;
        }
        if (w.run && at > w.run && el.run) {
          el.run.textContent = '';
          w.run = 0;
        }
        const set = (n: HTMLElement | null, key: string, v: number, fine = 0.3) => {
          if (!n || Math.abs((w.v[key] ?? -1) - v) < fine) return;
          w.v[key] = v;
          n.style.transform = `scaleX(${(Math.max(0, v) / 100).toFixed(3)})`;
        };
        const head = f.health.head;
        // (what's just gone stays a moment, white, and then follows it down)
        if (head < w.lag - 0.5) {
          if (!w.held) w.held = at + 420;
          if (at > w.held) w.lag = Math.max(head, w.lag - 70 * dt);
        } else {
          w.lag = head;
          w.held = 0;
        }
        set(el.head, 'head', head);
        set(el.most, 'most', f.most.head);
        set(el.lag, 'lag', w.lag, 0.1);
        set(el.daze, 'daze', f.rocked > 0 ? 100 : dazeOf(f.who) * 100, 1);
        set(el.body, 'body', f.health.body);
        set(el.legs, 'legs', Math.min(f.health.left, f.health.right));
        set(el.wind, 'wind', f.wind);
        set(el.gas, 'gas', f.gas);
        set(el.guard, 'guard', f.guard);
        if (el.root) {
          const state = f.rocked > 0 ? 'rocked' : head < 30 ? 'low' : '';
          if ((el.root.dataset.state ?? '') !== state) el.root.dataset.state = state;
          const puffed = f.wind < 25;
          if ((el.root.dataset.puffed === 'yes') !== puffed) el.root.dataset.puffed = puffed ? 'yes' : '';
          for (const [key, v] of [['body', f.health.body], ['legs', Math.min(f.health.left, f.health.right)]] as const) {
            const low = v < 35 ? 'yes' : '';
            if ((el.root.dataset[key] ?? '') !== low) el.root.dataset[key] = low;
          }
          // (the guard's only of any interest while it's up, or going)
          const up = f.block > 0.3 || f.guard < 70;
          if (up !== w.shown) {
            w.shown = up;
            el.root.dataset.guard = up ? 'yes' : '';
          }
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
  }, [bars]);
  const [you, them] = fight.fighters;
  const warm = useSyncExternalStore(subscribeDrill, () => drill.on);
  return (
    <>
      <div className="cage-edges" ref={edges} aria-hidden />
      <div className="cage-flash" ref={flashed} aria-hidden />
      <WarmUp />
      <div className="cage-top" ref={top} aria-hidden>
        <Bar f={you} el={bars[0]} hard={false} />
        <div className="cage-clock">
          <small>{warm ? 'Warm-up' : `Round ${fight.round}`}</small>
          <span ref={clock} />
          {!warm && (
            <em>
              {Array.from({ length: fight.rounds }, (_, i) => (
                <i key={i} data-at={i + 1 < fight.round ? 'done' : i + 1 === fight.round ? 'now' : undefined} />
              ))}
            </em>
          )}
        </div>
        <Bar f={them} el={bars[1]} hard={hard} />
      </div>
      <p className="cage-shout" ref={shout} aria-hidden />
      <div className="cage-foot" aria-hidden>
        <FightKeys />
      </div>
    </>
  );
}

/* --- The warm-up ------------------------------------------------------------------------------------- */

function WarmUp() {
  useSyncExternalStore(subscribeDrill, () => `${drill.on} ${drill.at} ${drill.done}`);
  if (!drill.on) return null;
  const l = LESSONS[drill.at];
  return (
    <div className="cage-warm" role="status">
      <small>{l ? `Warm-up · ${drill.at + 1} of ${LESSONS.length}` : 'Warm-up'}</small>
      <b key={drill.at}>{l ? l.say : 'That’s all there is to it'}</b>
      {l && (
        <span className="cage-warm-keys">
          {l.keys.map((k) => (
            <kbd key={k}>{k}</kbd>
          ))}
          {l.times > 1 &&
            Array.from({ length: l.times }, (_, i) => <i key={i} data-done={i < drill.done ? 'yes' : undefined} />)}
        </span>
      )}
      <small>
        <kbd>Enter</kbd> straight to the fight
      </small>
    </div>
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
