/* CampusWindow — Carnegie Mellon, open world. Run around the campus as it
   is mapped in OpenStreetMap, on the real hills, or take the flyover.
   Loaded only when opened (Three.js is large). It follows Settings →
   Appearance like the rest of the desktop, and has graphics settings of its
   own: quality, the time of day, and the camera. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useSettings } from '../../lib/settings';
import CampusScene from './CampusScene';
import { initialPlayer, type Mode, type PlayerState } from './runner';
import { LANDMARKS, floorAt, viewpointFor } from './world';
import {
  QUALITY,
  QUALITY_LABEL,
  TIME_LABEL,
  setCampusGraphics,
  useCampusGraphics,
  type Quality,
  type TimeOfDay,
  type View,
} from './graphics';

/* Coats of paint the Fence gets, one per press */
const PAINT = ['#c41230', '#1f4fa3', '#f2b705', '#2a8c4a', '#7b3fa0', '#ef6c1a', '#111111', '#e7e2d6'];

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
]);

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

const VIEW_LABEL: Record<View, string> = { behind: 'Behind', eyes: 'First person' };

export default function CampusWindow() {
  const { theme } = useSettings();
  const graphics = useCampusGraphics();
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)');
  const touch = useMedia('(pointer: coarse)');
  const player = useRef<PlayerState>(initialPlayer());
  const [mode, setMode] = useState<Mode>('walk');
  const [place, setPlace] = useState<string | null>(null);
  const [nearFence, setNearFence] = useState(false);
  const [coat, setCoat] = useState(0);
  const [panel, setPanel] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const onPlace = useCallback((name: string | null) => setPlace(name), []);
  const onNearFence = useCallback((near: boolean) => setNearFence(near), []);

  const switchMode = (next: Mode) => {
    player.current.mode = next;
    setMode(next);
    root.current?.focus();
  };

  const goTo = (name: string) => {
    const l = LANDMARKS.find((m) => m.n === name);
    if (!l) return;
    const v = viewpointFor(l.x, l.z, l.n);
    const behind = graphics.view === 'behind';
    const floor = floorAt(v.x, v.z);
    Object.assign(player.current, {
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
      mode: 'walk' as Mode,
      goal: { n: name, x: v.x, z: v.z },
    });
    setMode('walk');
    root.current?.focus();
  };

  const toggleView = () => setCampusGraphics({ view: graphics.view === 'behind' ? 'eyes' : 'behind' });

  /* --- Keyboard: only while the view itself has focus, so Space, the arrows
     and V still work the HUD's buttons, menu and radios ------------------- */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) player.current.jump = true;
      return;
    }
    if (e.code === 'KeyV' && !e.repeat && !e.metaKey && !e.ctrlKey) {
      toggleView();
      return;
    }
    if (!MOVE_KEYS.has(e.code)) return;
    e.preventDefault();
    player.current.keys.add(e.code);
  };
  const onKeyUp = (e: React.KeyboardEvent) => player.current.keys.delete(e.code);
  const onBlur = () => player.current.keys.clear();

  /* --- Drag to look (or, in the flyover, to turn and climb) --------------- */
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
    root.current?.focus();
    setPanel(false);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    player.current.fly.dragging = true;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    player.current.lookDX += e.clientX - d.x;
    player.current.lookDY += e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const endDrag = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    player.current.fly.dragging = false;
  };
  const onWheel = (e: React.WheelEvent) => {
    if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
    const s = player.current;
    if (s.mode === 'fly') s.fly.radius = Math.max(180, Math.min(1100, s.fly.radius + e.deltaY * 0.6));
    else s.zoom = Math.max(2.4, Math.min(14, s.zoom * Math.exp(e.deltaY * 0.0012)));
  };

  /* --- Touch: a stick in the corner to run (push it to the edge to sprint) */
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

  const modern = theme === 'modern';
  const q = QUALITY[graphics.quality];

  return (
    <div
      ref={root}
      className="campus-content"
      tabIndex={0}
      role="application"
      aria-roledescription="3D campus"
      aria-label={
        mode === 'walk'
          ? 'Carnegie Mellon campus. Run with W A S D or the arrow keys, hold Shift to sprint, Space to jump, drag to look around, V to switch between the view from behind and first person.'
          : 'Carnegie Mellon campus, flyover. Drag to turn and climb; scroll to come closer.'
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
        camera={{ fov: 58, near: 0.25, far: 3200, position: [0, 30, 0] }}
      >
        <CampusScene
          theme={theme}
          graphics={graphics}
          reducedMotion={reducedMotion}
          player={player}
          fenceColour={PAINT[coat % PAINT.length]}
          onPlace={onPlace}
          onNearFence={onNearFence}
        />
      </Canvas>

      <div className="campus-hud">
        <p className="campus-place" aria-live="polite">
          {mode === 'fly' ? 'Flyover' : place ?? 'Carnegie Mellon University'}
        </p>

        <div className="campus-actions">
          {nearFence && mode === 'walk' && (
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
          <button
            type="button"
            className="mac-button campus-gear"
            aria-expanded={panel}
            aria-controls="campus-graphics"
            onClick={() => setPanel((p) => !p)}
          >
            Graphics
          </button>
          <button
            type="button"
            className="mac-button default"
            onClick={() => switchMode(mode === 'walk' ? 'fly' : 'walk')}
          >
            {mode === 'walk' ? 'Flyover' : 'Return to ground'}
          </button>
        </div>

        {panel && (
          <div className="campus-panel" id="campus-graphics" role="dialog" aria-label="Graphics">
            <Segmented<Quality>
              label="Quality"
              value={graphics.quality}
              options={QUALITY_LABEL}
              onChange={(quality) => setCampusGraphics({ quality })}
            />
            <Segmented<TimeOfDay>
              label="Time of day"
              value={graphics.time}
              options={TIME_LABEL}
              onChange={(time) => setCampusGraphics({ time })}
            />
            <Segmented<View>
              label="Camera"
              value={graphics.view}
              options={VIEW_LABEL}
              onChange={(view) => setCampusGraphics({ view })}
            />
            {!modern && <p className="campus-panel-note">Classic draws in one bit, always by day.</p>}
          </div>
        )}

        {mode === 'walk' &&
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
              <button
                type="button"
                className="mac-button campus-jump"
                onPointerDown={(e) => {
                  e.preventDefault();
                  player.current.jump = true;
                }}
              >
                Jump
              </button>
            </>
          ) : (
            <p className="campus-hint">WASD to run · Shift to sprint · Space to jump · drag to look · scroll to zoom · V for first person</p>
          ))}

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
