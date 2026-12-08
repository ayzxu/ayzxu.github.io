/* Ride — the motorcycle (or scooter, or kart) in the scene: put where its
   physics says, turned, pitched and banked, wheels rolling and the front
   steering (against the turn, in a drift), the brake light on when you
   brake, sparks off the back tyres in a drift in the colour of the
   mini-turbo it's charged, flames from the exhaust in a boost, and black
   rubber left on the ground behind a hard stop or a drift (and, in snow,
   tracks pressed wherever it rolls). */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildVehicle, specFor, type Garage } from './vehicle';
import { along } from './drive';
import { Particles } from './particles';
import { SkidMarks } from './skids';
import { onSnow, SNOW_MARK } from './snowy';
import type { PlayerState } from './runner';
import { sim } from './sim';

/** How wide each body's back tyres lay rubber (metres) */
const TYRE = { sport: 0.15, scooter: 0.11, kart: 0.2, buggy: 0.07 } as const;

/** Spark colours for each mini-turbo: none yet, blue, orange, purple */
const TIER = ['#ffe6b0', '#3fa9ff', '#ff8a1f', '#c74bff'].map((c) => new THREE.Color(c));

export function Ride({
  player,
  garage,
  seat,
  modern,
}: {
  player: React.RefObject<PlayerState>;
  garage: Garage;
  seat: React.RefObject<THREE.Object3D | null>;
  modern: boolean;
}) {
  const rig = useMemo(() => buildVehicle(garage), [garage]);
  const spec = useMemo(() => specFor(garage), [garage]);
  useEffect(() => () => rig.dispose(), [rig]);
  const sparks = useMemo(() => new Particles(320, 0.09, 13), []);
  useEffect(() => () => sparks.dispose(), [sparks]);
  const skids = useMemo(() => new SkidMarks(), []);
  useEffect(() => () => skids.dispose(), [skids]);
  // and the tracks pressed into snow, wherever it rolls
  const tracks = useMemo(() => new SkidMarks({ colour: SNOW_MARK, lit: true, count: 4000 }), []);
  useEffect(() => () => tracks.dispose(), [tracks]);
  const clock = useRef(0);
  const owed = useRef(0);
  const at = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const s = player.current;
    if (!s) return;
    const r = s.ride;
    const dt = Math.min(delta, 0.05);
    seat.current = rig.seat;
    if (sim.paused) return;

    rig.root.position.set(r.x, r.y, r.z);
    rig.root.rotation.set(-r.pitch, r.heading + r.slide + Math.PI, -r.lean, 'YXZ');
    // in a drift the front points back along the way you're going
    const angle = r.drift ? -r.drift * spec.steerAngle * 0.65 + r.steer * 0.12 : r.steer * spec.steerAngle;
    for (const g of rig.steer) g.rotation.y += (angle - g.rotation.y) * Math.min(1, dt * 14);
    if (rig.steeringWheel) rig.steeringWheel.rotation.y = rig.steer[0].rotation.y * 2.6;
    for (const w of rig.wheels) w.group.rotation.x = r.rolled / w.r;
    rig.tail.emissiveIntensity = r.braking ? 7 : 1.4;

    // rubber: a hard stop from speed, or any drift, on the ground; in snow,
    // a track pressed by every turn of the wheels instead
    clock.current += dt;
    skids.tick(clock.current);
    tracks.tick(clock.current);
    const v = Math.abs(r.speed);
    const snowy = !r.airborne && v > 0.3 && onSnow(r.x, r.z, r.y);
    const dark = r.airborne || s.mode !== 'ride' || snowy ? 0 : r.drift ? 0.34 + 0.08 * r.tier : r.braking && v > 4 ? 0.55 * Math.min(1, (v - 3) / 7) : 0;
    const press = snowy ? (r.drift ? 0.75 : 0.55) : 0;
    if (dark > 0 || press > 0) rig.root.updateMatrixWorld(true);
    const ahead = along(r.heading + r.slide);
    rig.rear.forEach((p, k) => {
      if (dark > 0 || press > 0) p.getWorldPosition(at);
      skids.tyre(k, at.x, at.y - 0.01, at.z, ahead.x, ahead.z, TYRE[garage.body], dark);
      tracks.tyre(k, at.x, at.y - 0.01, at.z, ahead.x, ahead.z, TYRE[garage.body] * 1.4, press);
    });

    // sparks and flames
    const glow = modern ? 1 : 0.4;
    const drifting = r.drift !== 0 && !r.airborne;
    const boosting = r.boost > 0;
    if (drifting || boosting) {
      rig.root.updateMatrixWorld(true);
      const fwd = along(r.heading);
      owed.current += dt * (drifting ? (r.tier ? 110 : 40) : 0);
      while (owed.current >= 1) {
        owed.current -= 1;
        const p = rig.rear[(Math.random() * rig.rear.length) | 0];
        p.getWorldPosition(at);
        const out = (1.4 + Math.random() * 2.2) * r.drift;
        const lag = r.speed * 0.25 + Math.random() * 2;
        // thrown back, out from the turn (to the right in a left drift), and up
        sparks.emit(
          at.x,
          at.y + 0.02,
          at.z,
          -fwd.x * lag - fwd.z * out + (Math.random() - 0.5),
          1.2 + Math.random() * 2.6,
          -fwd.z * lag + fwd.x * out + (Math.random() - 0.5),
          TIER[r.tier],
          (r.tier ? 6 : 2) * glow,
          0.16 + Math.random() * 0.22,
        );
      }
      if (boosting) {
        for (const e of rig.exhaust) {
          e.getWorldPosition(at);
          for (let i = 0; i < 3; i++) {
            const j = () => (Math.random() - 0.5) * 0.8;
            sparks.emit(at.x, at.y, at.z, -fwd.x * 5 + j(), 0.4 + j(), -fwd.z * 5 + j(), TIER[r.boostTier] ?? TIER[2], 7 * glow, 0.1 + Math.random() * 0.12);
          }
        }
      }
    }
    sparks.update(dt);
  }, -1);

  return (
    <>
      <primitive object={rig.root} />
      <primitive object={sparks.points} />
      <primitive object={skids.mesh} />
      <primitive object={tracks.mesh} />
    </>
  );
}
