/* Gondola — the gondola up to the park on the Transit Center (bayGondola.ts),
   as it's seen: the pylon in the square, the mast on the roof's edge, the
   cable between them and on down to the lawn, and the car on it. Only drawn
   from near enough to see. */
import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CREST, FOOT, HALF, HEAD, OVER, carAt } from './bayGondola';
import { ROOF } from './bayTerminal';
import { outskirts } from './outskirts';
import { sim } from './sim';
import { groundAt } from './world';

const DX = 32768;
/** How far off it's drawn from (m) */
const SEEN = 700;
/** The cable over the car's floor, and the car's roof (m) */
const HANG = 3.6;
const TALL = 2.5;

export default function Gondola({ modern }: { modern: boolean }) {
  const camera = useThree((s) => s.camera);
  const all = useRef<THREE.Group>(null);
  const car = useRef<THREE.Group>(null);
  const made = useMemo(() => {
    const steel = new THREE.MeshStandardMaterial({ color: modern ? '#d9dbdc' : '#9a9a9a', roughness: 0.5, metalness: modern ? 0.6 : 0 });
    const dark = new THREE.MeshStandardMaterial({ color: modern ? '#2b2f33' : '#3a3a3a', roughness: 0.7 });
    const glass = new THREE.MeshStandardMaterial({ color: modern ? '#bcd6e2' : '#cfcfcf', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const rod = new THREE.CylinderGeometry(1, 1, 1, 10);
    return { steel, dark, glass, box, rod };
  }, [modern]);
  /** the ground in the square, once the square's there to stand it on (null till then: nothing's drawn) */
  const [foot, setFoot] = useState<number | null>(null);
  // the line's three points, in the game's frame, at the cable's height
  const line = useMemo(
    () => [
      new THREE.Vector3(FOOT[0] - DX, (foot ?? 0) + 0.25 + HANG, FOOT[1]),
      new THREE.Vector3(CREST[0] - DX, ROOF + OVER + HANG, CREST[1]),
      new THREE.Vector3(HEAD[0] - DX, ROOF + 0.12 + HANG, HEAD[1]),
    ],
    [foot],
  );
  /** a rod from one point to another */
  const span = (a: THREE.Vector3, b: THREE.Vector3, r: number, key: string, material = made.steel) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return <mesh key={key} geometry={made.rod} material={material} position={mid} quaternion={turn} scale={[r, a.distanceTo(b), r]} castShadow />;
  };
  const yaw = Math.atan2(CREST[0] - FOOT[0], CREST[1] - FOOT[1]);
  useFrame(() => {
    const [x, z] = [FOOT[0] - DX, FOOT[1]];
    const seen = Math.hypot(camera.position.x - x, camera.position.z - z) < SEEN;
    if (all.current) all.current.visible = seen;
    // (the chunk the square is in has arrived: its ground is the ground now)
    if (seen && foot === null && [...outskirts.chunks.keys()].some((k) => k.endsWith(`/${Math.floor(FOOT[0] / 256)}_${Math.floor(FOOT[1] / 256)}`))) setFoot(groundAt(x, z));
    if (!seen || !car.current) return;
    const at = carAt(sim.time);
    car.current.position.set(at.x, at.y, at.z);
  });
  if (foot === null) return <group ref={all} />;
  const back = new THREE.Vector3(FOOT[0] - DX - (CREST[0] - FOOT[0]) * 0.45, foot, FOOT[1] - (CREST[1] - FOOT[1]) * 0.45);
  return (
    <group ref={all}>
      {/* the pylon in the square, leaning into the pull, and the mast on the roof's edge */}
      {span(back, line[0], 0.28, 'pylon')}
      {span(new THREE.Vector3(CREST[0] - DX + (CREST[0] - FOOT[0]) * 0.42, ROOF, CREST[1] + (CREST[1] - FOOT[1]) * 0.42), line[1], 0.26, 'mast')}
      {span(new THREE.Vector3(HEAD[0] - DX + (HEAD[0] - CREST[0]) * 0.3, ROOF, HEAD[1] + (HEAD[1] - CREST[1]) * 0.3), line[2], 0.14, 'post')}
      {/* the cable */}
      {span(line[0], line[1], 0.035, 'cable-up', made.dark)}
      {span(line[1], line[2], 0.035, 'cable-over', made.dark)}
      {/* where it waits in the square */}
      <mesh geometry={made.box} material={made.dark} position={[FOOT[0] - DX, foot + 0.11, FOOT[1]]} rotation={[0, yaw, 0]} scale={[HALF * 2 + 1.2, 0.22, HALF * 2 + 1.2]} receiveShadow />
      {/* the car: a floor, four posts, a roof, glass round it, and the arm it hangs by */}
      <group ref={car} rotation={[0, 0, 0]}>
        <mesh geometry={made.box} material={made.dark} position={[0, -0.07, 0]} scale={[HALF * 2, 0.14, HALF * 2]} castShadow receiveShadow />
        <mesh geometry={made.box} material={made.steel} position={[0, TALL + 0.07, 0]} scale={[HALF * 2 + 0.1, 0.14, HALF * 2 + 0.1]} castShadow />
        {[-1, 1].flatMap((i) => [-1, 1].map((j) => <mesh key={`${i}${j}`} geometry={made.box} material={made.steel} position={[i * (HALF - 0.05), TALL / 2, j * (HALF - 0.05)]} scale={[0.1, TALL, 0.1]} castShadow />))}
        {/* (glass on the two sides it doesn't open on, and a rail's height of it on the others) */}
        {[-1, 1].map((i) => (
          <mesh key={`side${i}`} geometry={made.box} material={made.glass} position={[i * (HALF - 0.03), TALL / 2, 0]} scale={[0.04, TALL, HALF * 2 - 0.2]} />
        ))}
        <mesh geometry={made.rod} material={made.steel} position={[0, TALL + (HANG - TALL) / 2, 0]} scale={[0.07, HANG - TALL, 0.07]} />
        <mesh geometry={made.box} material={made.dark} position={[0, HANG, 0]} scale={[0.5, 0.3, 0.5]} />
      </group>
    </group>
  );
}
