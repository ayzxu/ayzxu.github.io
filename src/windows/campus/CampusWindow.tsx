/* CampusWindow — Carnegie Mellon, open world. Run around the campus as it
   is mapped in OpenStreetMap, on the real hills, or take the flyover. Ride
   a motorcycle (or a scooter, or a kart, made over in the garage) and drift
   it round corners; strap on a jetpack; throw snowballs.

   Click into the view and the mouse turns the camera, no dragging; Esc
   gives the cursor back (the window stays open). On touch, drag to look.

   Loaded only when opened (Three.js is large). It follows Settings →
   Appearance like the rest of the desktop, and has settings of its own:
   graphics (quality, the time of day, the camera, render distance, texture
   filtering), the view (field of view, bobbing, brightness, vignette,
   sharpness) and the controls (mouse sensitivity, inverted look). */

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useSettings } from '../../lib/settings';
import CampusScene, { type HudEls } from './CampusScene';
import { initialPlayer, parkBeside, type Mode, type PlayerState } from './runner';
import { dismount, mount, syncRider } from './drive';
import { LANDMARKS, floorAt, viewpointFor } from './world';
import {
  BODY_LABEL,
  PAINTS,
  STAT_LABEL,
  WHEEL_LABEL,
  loadGarage,
  saveGarage,
  specFor,
  statsFor,
  type Body,
  type Garage,
  type Paint,
  type Stats,
  type Wheels,
} from './vehicle';
import {
  ANISO_LABEL,
  DISTANCE_RANGE,
  FOV_RANGE,
  QUALITY,
  QUALITY_LABEL,
  TIME_LABEL,
  getCampusGraphics,
  resetViewSettings,
  sensitivityScale,
  setCampusGraphics,
  useCampusGraphics,
  type Anisotropy,
  type Quality,
  type TimeOfDay,
  type View,
} from './graphics';

/* Coats of paint the Fence gets, one per press */
const PAINT = ['#c41230', '#1f4fa3', '#f2b705', '#2a8c4a', '#7b3fa0', '#ef6c1a', '#111111', '#e7e2d6'];

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
]);

/** Mouse movement while the pointer is locked counts for less than a drag */
const LOCKED_LOOK = 0.6;

/** How each paint shows in the garage's swatches */
const SWATCH: Record<Paint, string> = {
  cmu: PAINTS.cmu.colour,
  tartan:
    'repeating-linear-gradient(90deg, rgba(20,20,20,0.7) 0 5px, transparent 5px 12px, rgba(255,255,255,0.8) 12px 13px, transparent 13px 20px), repeating-linear-gradient(0deg, rgba(20,20,20,0.7) 0 5px, transparent 5px 12px, rgba(255,255,255,0.8) 12px 13px, transparent 13px 20px), #b3122b',
  midnight: PAINTS.midnight.colour,
  green: PAINTS.green.colour,
  gold: `linear-gradient(135deg, #f3d27a, ${PAINTS.gold.colour} 55%, #8a6a1c)`,
  bubblegum: PAINTS.bubblegum.colour,
  pearl: `linear-gradient(135deg, #ffffff, ${PAINTS.pearl.colour} 60%, #d8d2c4)`,
  carbon: 'repeating-conic-gradient(#2a2c30 0 25%, #141518 0 50%) 0 0 / 6px 6px',
};

function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** A row of choices, Mac segmented-control style */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="campus-setting">
      <legend>{label}</legend>
      <div className="settings-segmented campus-segmented" role="radiogroup" aria-label={label}>
        {(Object.keys(options) as T[]).map((k) => (
          <label key={k} className={value === k ? 'is-selected' : ''}>
            <input type="radio" name={`campus-${label}`} checked={value === k} onChange={() => onChange(k)} />
            {options[k]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A labelled slider with its value read out */
function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="campus-slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{format(value)}</output>
      <input
        id={id}
        className="settings-slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/** An on/off setting, the System 1 checkbox */
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="campus-toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" className="settings-switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

const VIEW_LABEL: Record<View, string> = { behind: 'Behind', eyes: 'First person' };
const pct = (v: number) => `${Math.round(v * 100)}%`;

type Panel = 'settings' | 'garage' | null;

export default function CampusWindow() {
  const { theme } = useSettings();
  const graphics = useCampusGraphics();
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)');
  const touch = useMedia('(pointer: coarse)');
  const player = useRef<PlayerState>(initialPlayer());
  const [mode, setMode] = useState<Mode>('walk');
  const [jetOn, setJetOn] = useState(false);
  const [locked, setLocked] = useState(false);
  const [place, setPlace] = useState<string | null>(null);
  const [nearFence, setNearFence] = useState(false);
  const [coat, setCoat] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  const [garage, setGarage] = useState<Garage>(loadGarage);
  const [muted, setMuted] = useState(false);
  const hud = useRef<HudEls>({ speed: null, drift: null, fuel: null, fps: null });
  const root = useRef<HTMLDivElement>(null);

  const onPlace = useCallback((name: string | null) => setPlace(name), []);
  const onNearFence = useCallback((near: boolean) => setNearFence(near), []);

  useEffect(() => saveGarage(garage), [garage]);
  // with the garage open, the camera circles the ride
  useEffect(() => {
    player.current.showroom = panel === 'garage';
  }, [panel]);

  /* --- Pointer lock: click in, and the mouse turns the view --------------- */
  useEffect(() => {
    const el = root.current;
    const onChange = () => setLocked(!!el && document.pointerLockElement === el);
    const onMove = (e: MouseEvent) => {
      if (!el || document.pointerLockElement !== el) return;
      const g = getCampusGraphics();
      const k = LOCKED_LOOK * sensitivityScale(g.sensitivity);
      // (some browsers spike on the first event after locking)
      const dx = THREE.MathUtils.clamp(e.movementX, -300, 300);
      const dy = THREE.MathUtils.clamp(e.movementY, -300, 300);
      player.current.lookDX += dx * k;
      player.current.lookDY += dy * k * (g.invertY ? -1 : 1);
    };
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('mousemove', onMove);
    return () => {
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('mousemove', onMove);
      if (el && document.pointerLockElement === el) document.exitPointerLock();
    };
  }, []);

  const lock = () => {
    const el = root.current;
    if (!el?.requestPointerLock) return;
    try {
      // a promise in newer browsers; refused for a moment after Esc, so just try again on the next click
      const p = el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch {
      /* not allowed here (a sandboxed frame): dragging still works */
    }
  };
  const unlock = () => {
    if (document.pointerLockElement === root.current) document.exitPointerLock();
  };

  const openPanel = (p: Exclude<Panel, null>) => {
    const next = panel === p ? null : p;
    setPanel(next);
    unlock();
    if (next === 'garage') {
      // bring the ride over if it's been left across campus
      const s = player.current;
      if (s.mode === 'walk' && Math.hypot(s.ride.x - s.x, s.ride.z - s.z) > 10) Object.assign(s.ride, parkBeside(s.x, s.z, s.facing));
    }
  };

  /* --- Modes: on foot, riding, the flyover; the jetpack -------------------- */
  const focusView = () => root.current?.focus();

  const toggleRide = () => {
    const s = player.current;
    if (s.mode === 'ride') {
      dismount(s);
      setMode('walk');
    } else if (s.mode === 'walk') {
      mount(s, specFor(garage));
      setMode('ride');
    }
    focusView();
  };

  const toggleJet = () => {
    const j = player.current.jet;
    j.equipped = !j.equipped;
    j.thrust = 0;
    setJetOn(j.equipped);
    focusView();
  };

  const switchMode = (next: Mode) => {
    const s = player.current;
    if (s.mode === 'ride') dismount(s);
    s.mode = next;
    setMode(next);
    focusView();
  };

  const goTo = (name: string) => {
    const l = LANDMARKS.find((m) => m.n === name);
    if (!l) return;
    const v = viewpointFor(l.x, l.z, l.n);
    const behind = graphics.view === 'behind';
    const floor = floorAt(v.x, v.z);
    const s = player.current;
    const riding = s.mode === 'ride';
    Object.assign(s, {
      x: v.x,
      z: v.z,
      y: floor.y,
      vx: 0,
      vz: 0,
      vy: 0,
      airborne: false,
      onDeck: floor.deck,
      yaw: v.yaw,
      facing: v.yaw,
      // from behind, look a little lower so the runner and the landmark share the frame
      pitch: behind ? THREE.MathUtils.clamp(v.pitch - 0.1, -1.1, 0.5) : v.pitch,
      camY: floor.y + 1.75,
      mode: (riding ? 'ride' : 'walk') as Mode,
      goal: { n: name, x: v.x, z: v.z },
    });
    if (riding) {
      Object.assign(s.ride, { x: v.x, z: v.z, y: floor.y, onDeck: floor.deck, heading: v.yaw, speed: 0, vy: 0, airborne: false });
      Object.assign(s.ride, { drift: 0, tier: 0, boost: 0, slide: 0, pitch: 0, lean: 0 });
      syncRider(s);
    }
    setMode(riding ? 'ride' : 'walk');
    focusView();
  };

  const toggleView = () => setCampusGraphics({ view: graphics.view === 'behind' ? 'eyes' : 'behind' });

  /* --- Keyboard: only while the view itself has focus, so Space, the arrows
     and the letters still work the HUD's buttons, menus and sliders -------- */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && panel) {
      setPanel(null);
      focusView();
      return;
    }
    if (e.target !== e.currentTarget) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const s = player.current;
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (!e.repeat) s.jump = true;
        s.keys.add('Space');
        return;
      case 'KeyV':
        if (!e.repeat) toggleView();
        return;
      case 'KeyE':
        if (!e.repeat) toggleRide();
        return;
      case 'KeyJ':
        if (!e.repeat) toggleJet();
        return;
      case 'KeyF':
        s.throwAsk = true;
        return;
      case 'KeyG':
        if (!e.repeat) openPanel('garage');
        return;
      case 'KeyM':
        if (!e.repeat) setMuted((m) => !m);
        return;
    }
    if (!MOVE_KEYS.has(e.code)) return;
    e.preventDefault();
    s.keys.add(e.code);
  };
  const onKeyUp = (e: React.KeyboardEvent) => player.current.keys.delete(e.code);
  const onBlur = () => player.current.keys.clear();

  /* --- Clicks: into the view to lock the pointer (then a click throws);
     on touch, or where the pointer can't be locked, drag to look ---------- */
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    const s = player.current;
    if (document.pointerLockElement === root.current) {
      if (e.button === 0) s.throwAsk = true;
      return;
    }
    if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
    focusView();
    setPanel(null);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (e.pointerType === 'mouse') lock();
    else {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      s.fly.dragging = true;
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    // while locked the pointer's position holds still, so this adds nothing
    const g = getCampusGraphics();
    const k = sensitivityScale(g.sensitivity);
    player.current.lookDX += (e.clientX - d.x) * k;
    player.current.lookDY += (e.clientY - d.y) * k * (g.invertY ? -1 : 1);
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const endDrag = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    player.current.fly.dragging = false;
  };
  const onWheel = (e: React.WheelEvent) => {
    if ((e.target as HTMLElement).tagName !== 'CANVAS' && document.pointerLockElement !== root.current) return;
    const s = player.current;
    if (s.mode === 'fly') s.fly.radius = Math.max(180, Math.min(1100, s.fly.radius + e.deltaY * 0.6));
    else s.zoom = Math.max(2.4, Math.min(14, s.zoom * Math.exp(e.deltaY * 0.0012)));
  };

  /* --- Touch: a stick in the corner to run or ride (push it to the edge to
     sprint), and buttons for the rest ------------------------------------- */
  const stick = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const onStick = (e: React.PointerEvent) => {
    if (e.type === 'pointerdown') (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (e.type !== 'pointerdown' && !(e.buttons & 1)) return;
    const r = stick.current!.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    player.current.joy = { x, y };
    setKnob({ x, y });
  };
  const releaseStick = () => {
    player.current.joy = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  };
  /** A button held down, as a key */
  const holdKey = (code: string, also?: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      player.current.keys.add(code);
      also?.();
    },
    onPointerUp: () => player.current.keys.delete(code),
    onPointerCancel: () => player.current.keys.delete(code),
    onPointerLeave: () => player.current.keys.delete(code),
  });

  const modern = theme === 'modern';
  const q = QUALITY[graphics.quality];
  const stats = statsFor(garage);

  const hint =
    mode === 'fly'
      ? `${locked ? 'Move the mouse' : 'Click, then move the mouse'} to turn and climb · scroll to zoom`
      : mode === 'ride'
        ? `${locked ? '' : 'Click to look around · '}W go · S brake · A D steer · hold Shift to drift, let go to boost · E get off${locked ? ' · Esc frees the cursor' : ''}`
        : `${locked ? '' : 'Click to look around · '}WASD run · Shift sprint · Space ${jetOn ? 'jump, hold to fly' : 'jump'} · F throw · E ride · J jetpack · V view · M ${muted ? 'unmute' : 'mute'}${locked ? ' · Esc frees the cursor' : ''}`;

  return (
    <div
      ref={root}
      className={`campus-content${locked ? ' is-locked' : ''}`}
      tabIndex={0}
      role="application"
      aria-roledescription="3D campus"
      aria-label={
        mode === 'walk'
          ? 'Carnegie Mellon campus. Click to look around with the mouse; Escape gives the cursor back. Run with W A S D or the arrow keys, hold Shift to sprint, Space to jump, F to throw a snowball, E to ride, J for the jetpack, G for the garage, V to switch between the view from behind and first person, M to mute.'
          : mode === 'ride'
            ? 'Carnegie Mellon campus, riding. W to go, S to brake, A and D to steer; hold Shift while steering to drift and let go to boost. E to get off.'
            : 'Carnegie Mellon campus, flyover. Move the mouse to turn and climb; scroll to come closer.'
      }
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={onBlur}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onWheel={onWheel}
    >
      <Canvas
        className="campus-canvas"
        shadows="percentage"
        dpr={modern ? q.dpr : 1}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        camera={{ fov: graphics.fov, near: 0.25, far: 3200, position: [0, 30, 0] }}
      >
        <CampusScene
          theme={theme}
          graphics={graphics}
          reducedMotion={reducedMotion}
          player={player}
          garage={garage}
          hud={hud}
          fenceColour={PAINT[coat % PAINT.length]}
          volume={muted ? 0 : graphics.volume}
          onPlace={onPlace}
          onNearFence={onNearFence}
        />
      </Canvas>

      <div className="campus-hud">
        <p className="campus-place" aria-live="polite">
          {mode === 'fly' ? 'Flyover' : place ?? 'Carnegie Mellon University'}
        </p>
        {graphics.showFps && (
          <p
            className="campus-fps"
            ref={(el) => {
              hud.current.fps = el;
            }}
          />
        )}

        <div className="campus-side">
          <div className="campus-actions">
            {nearFence && mode !== 'fly' && (
              <button type="button" className="mac-button" onClick={() => setCoat((c) => c + 1)}>
                Paint the Fence
              </button>
            )}
            <label className="campus-goto">
              <span className="campus-visually-hidden">Go to a place on campus</span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) goTo(e.target.value);
                }}
              >
                <option value="">Go to…</option>
                {LANDMARKS.map((l) => (
                  <option key={l.n} value={l.n}>
                    {l.n}
                  </option>
                ))}
              </select>
            </label>
            {mode !== 'fly' && (
              <button type="button" className="mac-button" onClick={toggleRide}>
                {mode === 'ride' ? 'Get off' : 'Ride'}
              </button>
            )}
            {mode === 'walk' && (
              <button type="button" className="mac-button" aria-pressed={jetOn} onClick={toggleJet}>
                {jetOn ? 'Jetpack on' : 'Jetpack'}
              </button>
            )}
            <button
              type="button"
              className="mac-button"
              aria-expanded={panel === 'garage'}
              aria-controls="campus-garage"
              onClick={() => openPanel('garage')}
            >
              Garage
            </button>
            <button
              type="button"
              className="mac-button campus-gear"
              aria-expanded={panel === 'settings'}
              aria-controls="campus-settings"
              onClick={() => openPanel('settings')}
            >
              Settings
            </button>
            <button type="button" className="mac-button default" onClick={() => switchMode(mode === 'fly' ? 'walk' : 'fly')}>
              {mode === 'fly' ? 'Return to ground' : 'Flyover'}
            </button>
          </div>

          {panel === 'garage' && (
            <div className="campus-panel campus-garage" id="campus-garage" role="dialog" aria-label="Garage">
              <p className="campus-panel-title">Garage</p>
              <Segmented<Body> label="Ride" value={garage.body} options={BODY_LABEL} onChange={(body) => setGarage((g) => ({ ...g, body }))} />
              <Segmented<Wheels>
                label="Wheels"
                value={garage.wheels}
                options={WHEEL_LABEL}
                onChange={(wheels) => setGarage((g) => ({ ...g, wheels }))}
              />
              <fieldset className="campus-setting">
                <legend>Paint · {PAINTS[garage.paint].label}</legend>
                <div className="campus-swatches" role="radiogroup" aria-label="Paint">
                  {(Object.keys(PAINTS) as Paint[]).map((k) => (
                    <label key={k} className={garage.paint === k ? 'is-selected' : ''} title={PAINTS[k].label}>
                      <input type="radio" name="campus-paint" checked={garage.paint === k} onChange={() => setGarage((g) => ({ ...g, paint: k }))} />
                      <span className="campus-swatch" style={{ background: SWATCH[k] }} />
                      <span className="campus-visually-hidden">{PAINTS[k].label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <dl className="campus-stats">
                {(Object.keys(STAT_LABEL) as (keyof Stats)[]).map((k) => (
                  <div key={k}>
                    <dt>{STAT_LABEL[k]}</dt>
                    <dd>
                      <span className="campus-stat" style={{ '--v': stats[k] / 6 } as React.CSSProperties} />
                      <span className="campus-visually-hidden">{stats[k].toFixed(2)} of 6</span>
                    </dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                className="mac-button default"
                onClick={() => {
                  setPanel(null);
                  if (mode === 'walk') toggleRide();
                  else focusView();
                }}
              >
                {mode === 'ride' ? 'Done' : 'Ride it'}
              </button>
            </div>
          )}

          {panel === 'settings' && (
            <div className="campus-panel campus-settings" id="campus-settings" role="dialog" aria-label="Settings">
              <p className="campus-panel-title">Graphics</p>
              <Segmented<Quality>
                label="Quality"
                value={graphics.quality}
                options={QUALITY_LABEL}
                onChange={(quality) => setCampusGraphics({ quality })}
              />
              <Segmented<TimeOfDay> label="Time of day" value={graphics.time} options={TIME_LABEL} onChange={(time) => setCampusGraphics({ time })} />
              <Segmented<View> label="Camera" value={graphics.view} options={VIEW_LABEL} onChange={(view) => setCampusGraphics({ view })} />
              <Slider
                label="Render distance"
                value={graphics.distance}
                min={DISTANCE_RANGE[0]}
                max={DISTANCE_RANGE[1]}
                step={50}
                format={(v) => (v >= DISTANCE_RANGE[1] ? 'Far' : `${(v / 1000).toFixed(2)} km`)}
                onChange={(distance) => setCampusGraphics({ distance })}
              />
              <Segmented<`${Anisotropy}`>
                label="Anisotropic filtering"
                value={String(graphics.aniso) as `${Anisotropy}`}
                options={ANISO_LABEL}
                onChange={(a) => setCampusGraphics({ aniso: Number(a) as Anisotropy })}
              />
              <Toggle label="Clouds" checked={graphics.clouds} onChange={(clouds) => setCampusGraphics({ clouds })} />

              <p className="campus-panel-title">View</p>
              <Slider
                label="Field of view"
                value={graphics.fov}
                min={FOV_RANGE[0]}
                max={FOV_RANGE[1]}
                format={(v) => (v >= 110 ? 'Quake Pro' : `${v}°`)}
                onChange={(fov) => setCampusGraphics({ fov })}
              />
              <Slider
                label="FOV effects"
                value={Math.round(graphics.fovEffects * 100)}
                min={0}
                max={100}
                format={(v) => (v ? `${v}%` : 'Off')}
                onChange={(v) => setCampusGraphics({ fovEffects: v / 100 })}
              />
              <Toggle label="View bobbing" checked={graphics.bobbing} onChange={(bobbing) => setCampusGraphics({ bobbing })} />
              <Slider
                label="Brightness"
                value={Math.round(graphics.brightness * 100)}
                min={0}
                max={100}
                format={(v) => (v === 0 ? 'Moody' : v === 100 ? 'Bright' : `${v}%`)}
                onChange={(v) => setCampusGraphics({ brightness: v / 100 })}
              />
              <Slider
                label="Vignette"
                value={Math.round(graphics.vignette * 100)}
                min={0}
                max={100}
                format={(v) => (v ? `${v}%` : 'Off')}
                onChange={(v) => setCampusGraphics({ vignette: v / 100 })}
              />
              <Slider
                label="Sharpness"
                value={Math.round(graphics.sharpness * 100)}
                min={0}
                max={100}
                format={(v) => (v ? `${v}%` : 'Off')}
                onChange={(v) => setCampusGraphics({ sharpness: v / 100 })}
              />

              <p className="campus-panel-title">Sound</p>
              <Slider
                label="Volume"
                value={Math.round(graphics.volume * 100)}
                min={0}
                max={100}
                format={(v) => (v ? `${v}%` : 'Off')}
                onChange={(v) => setCampusGraphics({ volume: v / 100 })}
              />

              <p className="campus-panel-title">Controls</p>
              <Slider
                label="Mouse sensitivity"
                value={Math.round(graphics.sensitivity * 100)}
                min={0}
                max={100}
                format={(v) => pct(sensitivityScale(v / 100))}
                onChange={(v) => setCampusGraphics({ sensitivity: v / 100 })}
              />
              <Toggle label="Invert mouse" checked={graphics.invertY} onChange={(invertY) => setCampusGraphics({ invertY })} />
              <Toggle label="Show FPS" checked={graphics.showFps} onChange={(showFps) => setCampusGraphics({ showFps })} />
              <button type="button" className="mac-button" onClick={resetViewSettings}>
                Reset view settings
              </button>
              {!modern && <p className="campus-panel-note">Classic draws in one bit, always by day, so sharpness has nothing to do.</p>}
            </div>
          )}
        </div>

        {locked && mode === 'walk' && <span className="campus-crosshair" aria-hidden />}

        {mode === 'ride' && !panel && (
          <div className="campus-speedo" aria-hidden>
            <span
              className="campus-speed"
              ref={(el) => {
                hud.current.speed = el;
              }}
            >
              0
            </span>
            <small>km/h</small>
            <span
              className="campus-drift"
              ref={(el) => {
                hud.current.drift = el;
              }}
            />
          </div>
        )}

        {mode === 'walk' && jetOn && (
          <div
            className="campus-fuel"
            aria-hidden
            ref={(el) => {
              hud.current.fuel = el;
            }}
          >
            <span>Fuel</span>
            <i />
          </div>
        )}

        {mode !== 'fly' &&
          (touch ? (
            <>
              <div
                ref={stick}
                className="campus-stick"
                aria-hidden
                onPointerDown={onStick}
                onPointerMove={onStick}
                onPointerUp={releaseStick}
                onPointerCancel={releaseStick}
              >
                <span className="campus-stick-knob" style={{ transform: `translate(${knob.x * 26}px, ${knob.y * 26}px)` }} />
              </div>
              {mode === 'walk' ? (
                <div className="campus-touch-buttons">
                  <button type="button" className="mac-button" {...holdKey('Space', () => (player.current.jump = true))}>
                    {jetOn ? 'Jump / fly' : 'Jump'}
                  </button>
                  <button
                    type="button"
                    className="mac-button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      player.current.throwAsk = true;
                    }}
                  >
                    Throw
                  </button>
                </div>
              ) : (
                <div className="campus-touch-buttons">
                  <button type="button" className="mac-button" {...holdKey('Drift')}>
                    Drift
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="campus-hint">{hint}</p>
          ))}
        {mode === 'fly' && !touch && <p className="campus-hint">{hint}</p>}

        <p className="campus-credit">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap contributors
          </a>{' '}
          ·{' '}
          <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">
            Terrain: AWS Terrain Tiles
          </a>
        </p>
      </div>
    </div>
  );
}
