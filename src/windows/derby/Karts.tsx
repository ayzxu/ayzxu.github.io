/* Karts — every racer drawn: their kart from the garage (vehicle.ts) where
   the race says it is, wheels rolling and steering, brake lights, and the
   campus ride's trail behind it (Ride.tsx's RideTrail: sparks in a drift
   in the mini-turbo's colour, flames in a boost, rubber on the road), all
   karts sharing one pool of sparks and one of skid marks. In each sits
   their rider, one of the campus's MakeHuman figures, posed holding the
   wheel and leaning with the kart: one instanced crowd for all six, each
   at the level of detail its distance from the camera calls for.

   A kart being lifted back onto the circuit rises on the end of a giant
   Mac arrow pointer, and is set down where it belongs. */

import { useEffect, useMemo, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildVehicle, type VehicleRig } from '../campus/vehicle';
import { RideTrail } from '../campus/Ride';
import { Particles } from '../campus/particles';
import { SkidMarks } from '../campus/skids';
import { buildRunner, fitRig, poseFigure, poseRider, type FigureRest, type Rig, type RunnerAnim } from '../campus/runner';
import { HumanCrowd, loadHumans } from '../campus/humans';
import type { DerbyRace } from './sim';

type Seat = { rig: Rig; anim: RunnerAnim; rest: FigureRest | null; model: number };

/** Metres to the camera within which a rider is drawn in each level of detail */
const LOD = [22, 70];

/** The classic arrow pointer, a unit tall, upside down: its tip at the
    origin, pointing down at the kart it's holding */
function arrowGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // the System 1 arrow on its 10 × 16 grid, tip at (0, 0)
  const pts: [number, number][] = [
    [0, 0], [0, 13], [3, 10], [5.2, 15], [7.2, 14.1], [5.1, 9.3], [9.3, 9.3],
  ];
  pts.forEach(([x, y], i) => (i ? s.lineTo(x / 16, y / 16) : s.moveTo(x / 16, y / 16)));
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

export function Karts({ race, modern }: { race: DerbyRace; modern: boolean }) {
  const camera = useThree((s) => s.camera);
  const rigs = useMemo(() => race.racers.map((r) => buildVehicle(r.profile.garage)), [race]);
  useEffect(() => () => rigs.forEach((r) => r.dispose()), [rigs]);
  const sparks = useMemo(() => new Particles(1600, 0.09, 13), []);
  const skids = useMemo(() => new SkidMarks({ count: 3200 }), []);
  useEffect(
    () => () => {
      sparks.dispose();
      skids.dispose();
    },
    [sparks, skids],
  );
  const trails = useMemo(() => race.racers.map((_, k) => new RideTrail(sparks, skids, null, k * 4)), [race, sparks, skids]);

  /* the riders: the turned stand-ins until the figures arrive */
  const seats = useMemo<Seat[]>(() => race.racers.map(() => ({ rig: buildRunner(), anim: { phase: 0, time: 0, air: 0, bank: 0 }, rest: null, model: 0 })), [race]);
  useEffect(
    () => () => {
      for (const s of seats) s.rig.dispose();
    },
    [seats],
  );
  const [crowd, setCrowd] = useState<HumanCrowd | null>(null);
  useEffect(() => {
    let live = true;
    let made: HumanCrowd | null = null;
    for (const s of seats) {
      s.rig.jet.visible = false;
      for (const o of s.rig.carried) o.visible = false;
    }
    loadHumans().then((set) => {
      if (!live || !set) return;
      made = new HumanCrowd(set, seats.length);
      race.racers.forEach((r, k) => {
        const f = r.profile.figure;
        const model = Math.max(
          0,
          set.models.findIndex((m) => m.name === f.outfit && m.sex === f.sex),
        );
        seats[k].model = model;
        seats[k].rest = fitRig(seats[k].rig, set.models[model].skeleton);
        for (const o of seats[k].rig.carried) o.visible = false;
        const c = (hex: string) => new THREE.Color(hex);
        made!.colours(k, c(f.skin), c(f.hair), c(f.top), c(f.bottom), f.heavy);
      });
      setCrowd(made);
    });
    return () => {
      live = false;
      made?.dispose();
    };
  }, [race, seats]);

  /* the pointer that lifts a kart back on */
  const arrow = useMemo(() => {
    const geo = arrowGeometry();
    const fill = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, fog: false });
    const ink = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.DoubleSide, fog: false });
    const group = new THREE.Group();
    const body = new THREE.Mesh(geo, fill);
    const outline = new THREE.Mesh(geo, ink);
    outline.scale.setScalar(1.16);
    outline.position.set(-0.035, -0.05, -0.01);
    group.add(outline, body);
    group.scale.setScalar(2.6);
    return { group: race.racers.map(() => group.clone()), geo, fill, ink };
  }, [race]);
  useEffect(
    () => () => {
      arrow.geo.dispose();
      arrow.fill.dispose();
      arrow.ink.dispose();
    },
    [arrow],
  );

  const tmp = useMemo(() => ({ v: new THREE.Vector3(), clock: { t: 0 } }), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const paused = race.paused;
    tmp.clock.t += paused ? 0 : dt;
    skids.tick(tmp.clock.t);
    crowd?.begin();
    race.racers.forEach((r, k) => {
      const g = r.ride;
      const rig: VehicleRig = rigs[k];
      const spec = r.spec;
      // lifted: up on the pointer, and back down
      const lift = r.rescue > 0 ? Math.sin(Math.min(1, (1.4 - r.rescue) / 1.4) * Math.PI) * 3.2 : 0;
      rig.root.position.set(g.x, g.y + lift, g.z);
      // (the slide drawn a little short of the physics', so a drift reads as a slide, not a spin)
      rig.root.rotation.set(-g.pitch, g.heading + g.slide * 0.8 + Math.PI, -g.lean, 'YXZ');
      const angle = g.drift ? -g.drift * spec.steerAngle * 0.65 + g.steer * 0.12 : g.steer * spec.steerAngle;
      for (const s of rig.steer) s.rotation.y += (angle - s.rotation.y) * Math.min(1, dt * 14);
      if (rig.steeringWheel) rig.steeringWheel.rotation.y = rig.steer[0].rotation.y * 2.6;
      for (const w of rig.wheels) w.group.rotation.x = g.rolled / w.r;
      rig.tail.emissiveIntensity = g.braking ? 7 : 1.4;
      if (!paused && r.rescue <= 0) trails[k].emit(rig, g, spec.body, dt, modern ? 1 : 0.4, true);

      const a = arrow.group[k];
      a.visible = r.rescue > 0;
      if (a.visible) {
        a.position.set(g.x, g.y + lift + 1.25, g.z);
        a.quaternion.copy(camera.quaternion);
      }

      // the rider, sat in the seat
      const seat = seats[k];
      rig.root.updateMatrixWorld(true);
      rig.seat.getWorldPosition(seat.rig.root.position);
      rig.seat.getWorldQuaternion(seat.rig.root.quaternion);
      poseRider(seat.rig, seat.anim, 'kart', g.steer, g.lean, Math.abs(g.speed), paused ? 0 : dt);
      seat.rig.root.visible = !crowd;
      if (crowd && seat.rest) {
        seat.rig.root.updateMatrixWorld(true);
        poseFigure(seat.rig, seat.rest, crowd, k);
        const far = camera.position.distanceTo(tmp.v.set(g.x, g.y, g.z));
        const lods = crowd.models[seat.model].lods.length;
        crowd.draw(seat.model, Math.min(lods - 1, far < LOD[0] ? 0 : far < LOD[1] ? 1 : 2), k);
      }
    });
    crowd?.end();
    if (!paused) sparks.update(dt);
  }, -1);

  return (
    <>
      {rigs.map((rig, k) => (
        <primitive key={`kart${k}`} object={rig.root} />
      ))}
      {seats.map((s, k) => (
        <primitive key={`rider${k}`} object={s.rig.root} />
      ))}
      {arrow.group.map((g, k) => (
        <primitive key={`arrow${k}`} object={g} />
      ))}
      <primitive object={sparks.points} />
      <primitive object={skids.mesh} />
      {crowd && crowd.meshes.flat().map((m, k) => <primitive key={`body${k}`} object={m} />)}
    </>
  );
}
