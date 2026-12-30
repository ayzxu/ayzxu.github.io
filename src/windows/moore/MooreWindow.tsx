/* Moore's War — two machines at either end of a desk, each sending little
   programs down the wire at the other. Bits buy programs and turrets; what
   you break teaches you, and enough of that rebuilds your machine a
   generation on: gears, valves, eight bits, the desktop, the cloud.

   The game is sim.ts (no drawing), the pictures are draw.ts (no rules); this
   is the window: the canvas, the buttons, the keys, and the loop that runs
   the one and shows it with the other. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { playMooreSound, setMooreMusic, type MooreSound } from '../../lib/sounds';
import { useSettings } from '../../lib/settings';
import { isCompactIcons } from '../../lib/windowBounds';
import { useViewport } from '../../hooks/useViewport';
import { DIFFS, ERAS, LAST_ERA, PERKS, QUEUE, SLOT_COST, WIDTH, type Diff } from './data';
import { VIEW_H, drawGame, drawMap, drawPortrait, newFx, noteFx, stepFx, viewWidth, type Fx, type Look } from './draw';
import {
  OVERHEAT,
  TICK,
  buyTurret,
  canEvolve,
  canTrain,
  evolve,
  newGame,
  overclock,
  pickPerk,
  policyFor,
  special,
  step,
  think,
  train,
  turretDeal,
  type Game,
  type TurretDeal,
} from './sim';

const DIFF_IDS: Diff[] = ['easy', 'normal', 'hard'];
const BEST_KEY = 'moore-best';
const DIFF_KEY = 'moore-diff';
const MUSIC_KEY = 'moore-music';
/** how long a machine takes to come apart before the card says so (ms) */
const FALL_MS = 2600;

type Best = Partial<Record<Diff, number>>;

function readBest(): Best {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}');
    const out: Best = {};
    if (raw && typeof raw === 'object') {
      for (const d of DIFF_IDS) {
        const v = (raw as Record<string, unknown>)[d];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[d] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function readDiff(): Diff {
  try {
    const d = localStorage.getItem(DIFF_KEY);
    return DIFF_IDS.includes(d as Diff) ? (d as Diff) : 'normal';
  } catch {
    return 'normal';
  }
}

function readMusic(): boolean {
  try {
    return localStorage.getItem(MUSIC_KEY) !== '0';
  } catch {
    return true;
  }
}

function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* nowhere to keep it: it's still good for this visit */
  }
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** What the buttons show: read off the game a few times a second */
type Hud = {
  bits: number;
  research: number;
  need: number;
  era: number;
  theirEra: number;
  hp: number;
  theirHp: number;
  queue: { slot: number; era: number; done: number }[];
  can: [boolean, boolean, boolean];
  deals: TurretDeal[];
  turrets: number[];
  special: number;
  overclock: number;
  fast: boolean;
  evolve: boolean;
  choice: Game['teams'][0]['choice'];
  t: number;
  hot: boolean;
  winner: Game['winner'];
  kills: number;
  made: number;
};

function hudOf(g: Game): Hud {
  const t = g.teams[0];
  return {
    bits: Math.floor(t.bits),
    research: t.research,
    need: ERAS[t.era].need,
    era: t.era,
    theirEra: g.teams[1].era,
    hp: t.hp / t.max,
    theirHp: g.teams[1].hp / g.teams[1].max,
    queue: t.queue.map((q) => ({ slot: q.slot, era: q.era, done: 1 - Math.max(0, q.left) / q.total })),
    can: [canTrain(g, 0, 0), canTrain(g, 0, 1), canTrain(g, 0, 2)],
    deals: SLOT_COST.map((_, i) => turretDeal(g, 0, i)),
    turrets: t.turrets.slice(),
    special: t.special,
    overclock: t.overclock,
    fast: t.fast > 0,
    evolve: canEvolve(g, 0),
    choice: t.choice,
    t: g.t,
    hot: g.t > OVERHEAT,
    winner: g.winner,
    kills: t.kills,
    made: t.made,
  };
}

/** A picture of one of the programs, for its button */
function Portrait({ era, slot, look }: { era: number; slot: number; look: Look }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d', { willReadFrequently: look === 'classic' });
    if (!cv || !ctx) return;
    const k = look === 'classic' ? Math.min(2, Math.max(1, Math.floor(window.devicePixelRatio || 1))) : Math.min(3, window.devicePixelRatio || 1);
    cv.width = 40 * k;
    cv.height = 40 * k;
    drawPortrait(ctx, look, era, slot, cv.width, cv.height, k);
  }, [era, slot, look]);
  return <canvas ref={ref} className="moore-portrait" aria-hidden="true" />;
}

export default function MooreWindow() {
  const look: Look = useSettings().theme === 'modern' ? 'modern' : 'classic';
  const phone = isCompactIcons(useViewport());

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);

  const [diff, setDiff] = useState<Diff>(readDiff);
  const [phase, setPhase] = useState<'title' | 'play' | 'over'>('title');
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [best, setBest] = useState<Best>(readBest);
  const [fresh, setFresh] = useState(false);
  const [music, setMusic] = useState(readMusic);
  /** the game's decided, and the loser's still coming apart */
  const [falling, setFalling] = useState(false);
  const fallTimer = useRef(0);

  const gameRef = useRef<Game>(newGame(diff, 1));
  const fxRef = useRef<Fx>(newFx());
  const camRef = useRef(0);
  const panRef = useRef(0);
  const lookRef = useRef(look);
  lookRef.current = look;
  const live = useRef({ phase, paused, speed });
  live.current = { phase, paused, speed };
  const [hud, setHud] = useState<Hud>(() => hudOf(gameRef.current));

  const sound = useRef<Partial<Record<MooreSound, number>>>({});
  const play = useCallback((name: MooreSound, gap = 0) => {
    const now = performance.now();
    if (now - (sound.current[name] ?? -1e9) < gap) return;
    sound.current[name] = now;
    playMooreSound(name);
  }, []);

  const start = useCallback(
    (d: Diff) => {
      gameRef.current = newGame(d, (Math.random() * 2 ** 32) >>> 0);
      fxRef.current = newFx();
      camRef.current = 0;
      setDiff(d);
      keep(DIFF_KEY, d);
      window.clearTimeout(fallTimer.current);
      setFalling(false);
      setPhase('play');
      setPaused(false);
      setFresh(false);
      setHud(hudOf(gameRef.current));
      play('buy');
      rootRef.current?.focus();
    },
    [play],
  );

  const toTitle = () => {
    gameRef.current = newGame(diff, 1);
    fxRef.current = newFx();
    camRef.current = 0;
    window.clearTimeout(fallTimer.current);
    setFalling(false);
    setPaused(false);
    setPhase('title');
    setHud(hudOf(gameRef.current));
  };

  /* --- the loop: the game stepped at its own pace, drawn at the screen's ------------------- */
  useEffect(() => {
    const cv = canvasRef.current;
    const stage = stageRef.current;
    const map = mapRef.current;
    if (!cv || !stage || !map) return;
    let ctx = cv.getContext('2d', { willReadFrequently: lookRef.current === 'classic' });
    const mctx = map.getContext('2d');
    if (!ctx || !mctx) return;

    let raf = 0;
    let last = -1;
    let owed = 0;
    let sinceHud = 0;
    let shownLook = lookRef.current;
    const size = { w: 0, h: 0, k: 1, font: 'sans-serif' };

    const fit = () => {
      const r = stage.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      // classic: whole pixels of the screen to each of the canvas's, so the dither's dots are whole
      const dpr = lookRef.current === 'classic' ? Math.min(2, Math.max(1, Math.floor(window.devicePixelRatio || 1))) : Math.min(2.5, window.devicePixelRatio || 1);
      size.w = Math.round(r.width * dpr);
      size.h = Math.round(r.height * dpr);
      size.k = size.h / VIEW_H;
      size.font = getComputedStyle(cv).fontFamily;
      cv.width = size.w;
      cv.height = size.h;
      const mr = map.getBoundingClientRect();
      map.width = Math.max(1, Math.round(mr.width * dpr));
      map.height = Math.max(1, Math.round(mr.height * dpr));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      // (the frame's own clock, from the first of them: never a step back)
      const dt = last < 0 ? 0 : Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      if (document.hidden || size.w === 0) return;
      if (shownLook !== lookRef.current) {
        shownLook = lookRef.current;
        fit();
        ctx = cv.getContext('2d', { willReadFrequently: shownLook === 'classic' }) ?? ctx;
      }
      if (!ctx) return;
      const g = gameRef.current;
      const fx = fxRef.current;
      const { phase: ph, paused: held, speed: sp } = live.current;
      const running = ph === 'play' && !held && !g.teams[0].choice;
      if (running) {
        owed = Math.min(owed + dt * sp, 0.25);
        const them = policyFor(g.diff);
        while (owed >= TICK) {
          owed -= TICK;
          think(g, 1, them);
          step(g, TICK);
        }
        if (g.happened.length) {
          noteFx(fx, g, shownLook, g.happened);
          for (const h of g.happened) {
            if (h.type === 'hit') play(h.base ? 'base' : 'hit', h.base ? 120 : 70);
            else if (h.type === 'die') play('die', 90);
            else if (h.type === 'spawn' && h.side === 0) play('spawn', 60);
            else if (h.type === 'era') play('era');
            else if (h.type === 'streak' && h.side === 0) play('buy', 100);
            else if (h.type === 'special') play('special');
            else if (h.type === 'boom' && (h.kind === 'bomb' || h.kind === 'block' || h.kind === 'bolt')) play('boom', 140);
            else if (h.type === 'over') {
              play('boom');
              setFalling(true);
              const won = h.winner === 0;
              window.clearTimeout(fallTimer.current);
              fallTimer.current = window.setTimeout(() => {
                play(won ? 'win' : 'lose');
                setFalling(false);
                setPhase('over');
              }, FALL_MS);
              if (h.winner === 0) {
                setBest((b) => {
                  if (b[g.diff] !== undefined && b[g.diff]! <= g.t) return b;
                  const next = { ...b, [g.diff]: g.t };
                  keep(BEST_KEY, JSON.stringify(next));
                  setFresh(true);
                  return next;
                });
              }
              camRef.current = h.winner === 0 ? WIDTH : 0;
            }
          }
          g.happened.length = 0;
        }
      }
      if (ph !== 'play' || !held) stepFx(fx, ph === 'play' ? dt * sp : dt);

      // looking along the wire
      const shown = { w: size.w, h: size.h, k: size.k, cam: 0, look: shownLook, font: size.font };
      const vw = viewWidth(shown);
      camRef.current += panRef.current * 620 * dt;
      camRef.current = vw >= WIDTH ? (WIDTH - vw) / 2 : Math.max(0, Math.min(WIDTH - vw, camRef.current));
      shown.cam = camRef.current;
      drawGame(ctx, g, fx, shown);
      drawMap(mctx, g, { w: map.width, h: map.height, look: shownLook, cam: Math.max(0, shown.cam), vw: Math.min(vw, WIDTH) });

      sinceHud += dt;
      if (sinceHud > 0.1) {
        sinceHud = 0;
        setHud(hudOf(g));
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.clearTimeout(fallTimer.current);
    };
  }, [play]);

  /* --- the band: playing while the game is, louder in the arrangement the further on you both are --- */
  const heat = Math.min(4, Math.max(hud.era, hud.theirEra) + (hud.hot ? 1 : 0));
  useEffect(() => {
    const on = () => setMooreMusic(music && phase === 'play' && !paused && !falling && !document.hidden ? heat : null);
    on();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [music, phase, paused, falling, heat]);
  useEffect(() => () => setMooreMusic(null), []);

  /* --- what you can do ------------------------------------------------------------------------ */
  const playing = phase === 'play' && !paused;
  const act = (ok: boolean) => {
    play(ok ? 'buy' : 'deny', 40);
    if (ok) setHud(hudOf(gameRef.current));
  };
  const doTrain = (slot: number) => playing && act(train(gameRef.current, 0, slot));
  const doTurret = (i: number) => playing && act(buyTurret(gameRef.current, 0, i));
  const doSpecial = () => playing && act(special(gameRef.current, 0));
  const doOverclock = () => playing && act(overclock(gameRef.current, 0));
  const doEvolve = () => playing && evolve(gameRef.current, 0) && setHud(hudOf(gameRef.current));
  const doPerk = (i: 0 | 1) => {
    if (pickPerk(gameRef.current, 0, i)) {
      play('buy');
      setHud(hudOf(gameRef.current));
      rootRef.current?.focus();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    let used = true;
    if (k === 'arrowleft' || k === 'a') panRef.current = -1;
    else if (k === 'arrowright' || k === 'd') panRef.current = 1;
    else if (phase !== 'play') used = false;
    else if (hud.choice && (k === '1' || k === '2')) doPerk(k === '1' ? 0 : 1);
    else if (k === '1' || k === '2' || k === '3') doTrain(Number(k) - 1);
    else if (k === 't') {
      const i = hud.deals.findIndex((d) => d.kind !== 'none' && d.cost <= hud.bits);
      doTurret(i < 0 ? hud.deals.findIndex((d) => d.kind !== 'none') : i);
    } else if (k === 'e') doSpecial();
    else if (k === 'r') doOverclock();
    else if (k === 'u') doEvolve();
    else if (k === 'p' || k === ' ') setPaused((p) => !p);
    else if (k === 'f') setSpeed((s) => (s === 1 ? 2 : 1));
    else if (k === 'm')
      setMusic((m) => {
        keep(MUSIC_KEY, m ? '0' : '1');
        return !m;
      });
    else used = false;
    if (used) e.preventDefault();
  };
  const onKeyUp = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (((k === 'arrowleft' || k === 'a') && panRef.current < 0) || ((k === 'arrowright' || k === 'd') && panRef.current > 0)) panRef.current = 0;
  };

  /* dragging the picture along */
  const drag = useRef<{ id: number; x: number; cam: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drag.current = { id: e.pointerId, x: e.clientX, cam: camRef.current };
    e.currentTarget.setPointerCapture(e.pointerId);
    rootRef.current?.focus();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const perPx = VIEW_H / e.currentTarget.getBoundingClientRect().height;
    camRef.current = d.cam - (e.clientX - d.x) * perPx;
  };
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const onMap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.type === 'pointermove' && e.buttons === 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const stage = stageRef.current?.getBoundingClientRect();
    const vw = stage ? (stage.width / stage.height) * VIEW_H : 700;
    camRef.current = ((e.clientX - r.left) / r.width) * WIDTH - vw / 2;
  };

  const era = ERAS[hud.era];
  const next = hud.era < LAST_ERA ? ERAS[hud.era + 1] : null;
  const learnt = next ? Math.min(1, hud.research / hud.need) : 1;
  const cd = (left: number) => (left > 0 ? `${Math.ceil(left)}s` : 'Ready');

  return (
    <div ref={rootRef} className="moore-content" tabIndex={0} onKeyDown={onKeyDown} onKeyUp={onKeyUp} onBlur={() => (panRef.current = 0)}>
      <div className="moore-top">
        <span className="moore-stat" title="Bits: what programs and turrets cost">
          <span className="moore-coin" aria-hidden="true" />
          <b>{hud.bits}</b> bits
        </span>
        <span className="moore-era">
          {era.name} <span className="moore-dim">· {era.years}</span>
        </span>
        <span className="moore-research" title="Research: from what you break, and from time. Enough of it and your machine can be rebuilt a generation on.">
          <span className="moore-meter" role="progressbar" aria-label="Research" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(learnt * 100)}>
            <span className="moore-meter-fill" style={{ width: `${learnt * 100}%` }} />
          </span>
          <button type="button" className={`mac-button moore-evolve${hud.evolve ? ' default' : ''}`} disabled={!hud.evolve || !playing} onClick={doEvolve}>
            {next ? `Upgrade: ${next.name}` : 'Latest model'}
            {next && !phone && <kbd>U</kbd>}
          </button>
        </span>
        <span className="moore-clock">
          {hud.hot && phase === 'play' ? <b className="moore-hot">OVERHEATING </b> : null}
          {clock(hud.t)}
        </span>
        <button
          type="button"
          className="mac-button moore-small"
          aria-pressed={music}
          onClick={() =>
            setMusic((m) => {
              keep(MUSIC_KEY, m ? '0' : '1');
              return !m;
            })
          }
          title="Music (M)"
        >
          {music ? '♪ On' : '♪ Off'}
        </button>
        <button type="button" className="mac-button moore-small" disabled={phase !== 'play'} onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))} title="Speed (F)">
          {speed}×
        </button>
        <button type="button" className="mac-button moore-small" disabled={phase !== 'play'} onClick={() => setPaused((p) => !p)} title="Pause (P)">
          {paused ? 'Resume' : 'Pause'}
        </button>
      </div>

      <div ref={stageRef} className="moore-stage">
        <canvas
          ref={canvasRef}
          className="moore-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-label="The battlefield: your machine on the left, theirs on the right"
        />
        {phase === 'play' && (
          <div className="moore-sides" aria-hidden="true">
            <span>You {Math.ceil(hud.hp * 100)}%</span>
            <span>
              {ERAS[hud.theirEra].name} · Them {Math.ceil(hud.theirHp * 100)}%
            </span>
          </div>
        )}

        {phase === 'title' && (
          <div className="moore-card moore-title">
            <h2 className="win-h">Moore’s War</h2>
            <p className="moore-lede">
              Two machines, one desk. Send programs down the wire, break theirs for bits, and rebuild yours a generation on, from gears to the cloud, before they do.
            </p>
            <div className="moore-diffs">
              {DIFF_IDS.map((d) => (
                <button key={d} type="button" className={`mac-button${d === diff ? ' default' : ''}`} onClick={() => start(d)}>
                  {DIFFS[d].name}
                  {best[d] !== undefined && <span className="moore-best">best {clock(best[d]!)}</span>}
                </button>
              ))}
            </div>
            <p className="moore-how">
              Small ones are cheap, throwers hit hardest at big ones, big ones crush a crowd. A blow at one stood in its own doorway goes through to the machine.
            </p>
          </div>
        )}

        {phase === 'play' && hud.choice && (
          <div className="moore-card">
            <h2 className="win-h">{era.name}</h2>
            <p className="moore-lede">Your machine’s been rebuilt. Fit one expansion card:</p>
            <div className="moore-perks">
              {hud.choice.map((p, i) => (
                <button key={p} type="button" className="mac-button moore-perk" onClick={() => doPerk(i as 0 | 1)}>
                  <b>{PERKS[p].name}</b>
                  <span>{PERKS[p].blurb}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {phase === 'play' && paused && !hud.choice && (
          <div className="moore-card">
            <h2 className="win-h">Paused</h2>
            <div className="moore-diffs">
              <button type="button" className="mac-button default" onClick={() => setPaused(false)}>
                Resume
              </button>
              <button type="button" className="mac-button" onClick={toTitle}>
                Give up
              </button>
            </div>
          </div>
        )}

        {phase === 'over' && (
          <div className="moore-card">
            <h2 className="win-h">{hud.winner === 0 ? 'Theirs is scrap!' : 'Sorry, a system error occurred.'}</h2>
            <p className="moore-lede">
              {hud.winner === 0 ? `${DIFFS[diff].name} beaten in ${clock(hud.t)}${fresh ? ', your best yet' : ''}.` : `Your machine lasted ${clock(hud.t)} on ${DIFFS[diff].name}.`} You made {hud.made} programs and broke{' '}
              {hud.kills} of theirs.
            </p>
            <div className="moore-diffs">
              <button type="button" className="mac-button default" onClick={() => start(diff)}>
                {hud.winner === 0 ? 'Again' : 'Restart'}
              </button>
              <button type="button" className="mac-button" onClick={toTitle}>
                Change difficulty
              </button>
            </div>
          </div>
        )}
      </div>

      <canvas ref={mapRef} className="moore-map" onPointerDown={onMap} onPointerMove={onMap} aria-hidden="true" />

      <div className="moore-bar">
        <div className="moore-group moore-units">
          {era.units.map((u, i) => (
            <button key={u.art} type="button" className="moore-unit" disabled={!playing || !hud.can[i]} onClick={() => doTrain(i)} title={u.blurb}>
              <Portrait era={hud.era} slot={i} look={look} />
              <span className="moore-unit-name">{u.name}</span>
              <span className="moore-cost">{u.cost}</span>
              {!phone && <kbd>{i + 1}</kbd>}
            </button>
          ))}
          <div className="moore-queue" aria-label={`${hud.queue.length} of ${QUEUE} being made`}>
            {Array.from({ length: QUEUE }, (_, i) => {
              const q = hud.queue[i];
              return (
                <span key={i} className={`moore-pip${q ? ' is-on' : ''}`}>
                  {q && i === 0 && <span className="moore-pip-fill" style={{ height: `${q.done * 100}%` }} />}
                </span>
              );
            })}
          </div>
        </div>

        <div className="moore-group moore-turrets">
          {hud.deals.map((d, i) => {
            const has = hud.turrets[i] !== undefined && hud.turrets[i] >= 0;
            const label = d.kind === 'unlock' ? 'New shelf' : d.kind === 'build' ? era.turret.name : d.kind === 'upgrade' ? `→ ${era.turret.name}` : has ? ERAS[hud.turrets[i]].turret.name : 'Shelf';
            return (
              <button key={i} type="button" className={`moore-turret${has ? ' is-built' : ''}`} disabled={!playing || d.kind === 'none' || d.cost > hud.bits} onClick={() => doTurret(i)} title="Turrets shoot whatever of theirs comes near your machine (T)">
                <span className="moore-unit-name">{label}</span>
                {d.kind !== 'none' && <span className="moore-cost">{d.cost}</span>}
              </button>
            );
          })}
        </div>

        <div className="moore-group moore-powers">
          <button type="button" className="moore-power" disabled={!playing || hud.special > 0} onClick={doSpecial} title={era.special.blurb}>
            <span className="moore-unit-name">{era.special.name}</span>
            <span className="moore-cd">{cd(hud.special)}</span>
            {!phone && <kbd>E</kbd>}
          </button>
          <button type="button" className={`moore-power${hud.fast ? ' is-live' : ''}`} disabled={!playing || hud.overclock > 0} onClick={doOverclock} title="Everything of yours moves and hits faster for a few seconds">
            <span className="moore-unit-name">Overclock</span>
            <span className="moore-cd">{hud.fast ? 'On!' : cd(hud.overclock)}</span>
            {!phone && <kbd>R</kbd>}
          </button>
        </div>
      </div>

      <p className="win-meta moore-hint">{phone ? 'Drag the picture to look along the wire.' : 'Drag the picture, or ← →, to look along the wire. Space pauses.'}</p>
    </div>
  );
}
