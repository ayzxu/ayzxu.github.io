/* CampusWindow — Carnegie Mellon, open world. Walk the campus as it is
   mapped in OpenStreetMap, on the real hills, or take the flyover. Loaded
   only when opened (Three.js is large), and it follows Settings → Appearance
   like the rest of the desktop. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useSettings } from '../../lib/settings';
import CampusScene from './CampusScene';
import { initialPlayer, viewpointFor, type Mode, type PlayerState } from './player';
import { LANDMARKS } from './world';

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

export default function CampusWindow() {
  const { theme } = useSettings();
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)');
  const touch = useMedia('(pointer: coarse)');
  const player = useRef<PlayerState>(initialPlayer());
  const [mode, setMode] = useState<Mode>('walk');
  const [place, setPlace] = useState<string | null>(null);
  const [nearFence, setNearFence] = useState(false);
  const [coat, setCoat] = useState(0);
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
    Object.assign(player.current, {
      x: v.x,
      z: v.z,
      yaw: v.yaw,
      pitch: v.pitch,
      mode: 'walk' as Mode,
      goal: { n: name, x: v.x, z: v.z },
    });
    setMode('walk');
    root.current?.focus();
  };

  /* --- Keyboard: only while the campus has focus ------------------------- */
  const onKeyDown = (e: React.KeyboardEvent) => {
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
    if (player.current.mode !== 'fly') return;
    const f = player.current.fly;
    f.radius = Math.max(180, Math.min(1100, f.radius + e.deltaY * 0.6));
  };

  /* --- Touch: a stick in the corner to walk ------------------------------ */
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

  return (
    <div
      ref={root}
      className="campus-content"
      tabIndex={0}
      role="application"
      aria-roledescription="3D campus"
      aria-label={
        mode === 'walk'
          ? 'Carnegie Mellon campus. Walk with W A S D or the arrow keys, hold Shift to run, drag to look around.'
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
        shadows
        dpr={modern ? [1, 1.5] : 1}
        gl={{ antialias: modern, powerPreference: 'high-performance' }}
        camera={{ fov: 62, near: 0.5, far: 3200, position: [0, 30, 0] }}
      >
        <CampusScene
          theme={theme}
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
            className="mac-button default"
            onClick={() => switchMode(mode === 'walk' ? 'fly' : 'walk')}
          >
            {mode === 'walk' ? 'Flyover' : 'Return to ground'}
          </button>
        </div>

        {mode === 'walk' &&
          (touch ? (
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
          ) : (
            <p className="campus-hint">WASD or arrows to walk · Shift to run · drag to look</p>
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
