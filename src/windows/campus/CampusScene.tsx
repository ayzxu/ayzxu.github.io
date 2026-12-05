/* CampusScene — everything inside the campus canvas: ground, buildings,
   roads and paths, trees, the landmarks, the sun, and the walker or the
   flyover camera. The look follows Settings: full colour with sky and haze
   in Modern; in Classic the same scene goes through the 1-bit pass. */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { Theme } from '../../lib/settings';
import {
  BUILDINGS,
  FENCE,
  LANDMARKS,
  TREES,
  buildingGeometry,
  flatAreaGeometry,
  groundAt,
  isFree,
  pathGeometry,
  placeNear,
  terrainGeometry,
  type BuildingStyle,
} from './world';
import type { PlayerState } from './player';
import { ROOF_COLOURS, facadeTexture } from './textures';
import { createOneBitPass } from './oneBit';

/* --- Palettes ----------------------------------------------------------------- */

const SUN = new THREE.Vector3(-0.52, 0.72, 0.46).normalize();
const FLY_CENTRE = { x: -150, z: 40 };

function palettes(modern: boolean) {
  const c = (s: string) => new THREE.Color(s);
  return modern
    ? {
        ground: { pavement: c('#b5b0a4'), lawn: c('#6d9a47'), woods: c('#4b6d33'), field: c('#5ca244'), water: c('#4f7ea6') },
        paths: { road: c('#55585d'), walk: c('#d5cfc2'), deck: c('#c7c0b2') },
        lots: { parking: c('#8d8f92'), plaza: c('#cdc6b6') },
        leaf: ['#79a64c', '#679a42', '#86b257', '#6f9a47'],
      }
    : {
        // greys chosen so each surface dithers to its own density
        ground: { pavement: c('#dcdcdc'), lawn: c('#9c9c9c'), woods: c('#5c5c5c'), field: c('#b4b4b4'), water: c('#7c7c7c') },
        paths: { road: c('#474747'), walk: c('#f4f4f4'), deck: c('#ececec') },
        lots: { parking: c('#8a8a8a'), plaza: c('#e6e6e6') },
        leaf: ['#6a6a6a', '#5a5a5a', '#747474', '#626262'],
      };
}

/* --- The scene ------------------------------------------------------------------ */

type SceneProps = {
  theme: Theme;
  reducedMotion: boolean;
  player: React.RefObject<PlayerState>;
  fenceColour: string;
  onPlace: (name: string | null) => void;
  onNearFence: (near: boolean) => void;
};

export default function CampusScene({ theme, reducedMotion, player, fenceColour, onPlace, onNearFence }: SceneProps) {
  const modern = theme === 'modern';
  const pal = useMemo(() => palettes(modern), [modern]);
  const terrain = useMemo(() => terrainGeometry(pal.ground), [pal]);
  const paths = useMemo(() => pathGeometry(pal.paths), [pal]);
  const lots = useMemo(() => flatAreaGeometry(['parking', 'plaza'], pal.lots), [pal]);
  const buildings = useMemo(() => buildingGeometry(), []);
  useEffect(() => () => terrain.dispose(), [terrain]);
  useEffect(() => () => paths.dispose(), [paths]);
  useEffect(() => () => lots.dispose(), [lots]);
  useEffect(
    () => () => {
      for (const s of Object.values(buildings)) {
        s.walls.dispose();
        s.roofs.dispose();
      }
    },
    [buildings],
  );

  const sun = useRef<THREE.DirectionalLight>(null);

  return (
    <>
      <Atmosphere modern={modern} />
      <hemisphereLight args={[modern ? '#d4e6ff' : '#ffffff', modern ? '#6b6a52' : '#888888', modern ? 0.9 : 1.1]} />
      <directionalLight
        ref={sun}
        color={modern ? '#fff1dc' : '#ffffff'}
        intensity={modern ? 2.6 : 2.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.5}
        shadow-camera-left={-190}
        shadow-camera-right={190}
        shadow-camera-top={190}
        shadow-camera-bottom={-190}
        shadow-camera-near={1}
        shadow-camera-far={1400}
      />

      <mesh geometry={terrain} receiveShadow>
        <meshStandardMaterial vertexColors roughness={1} />
      </mesh>
      <mesh geometry={lots} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <mesh geometry={paths} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>

      {(Object.keys(buildings) as BuildingStyle[]).map((s) => (
        <group key={s}>
          <mesh geometry={buildings[s].walls} castShadow receiveShadow>
            <meshStandardMaterial map={facadeTexture(s)} roughness={0.88} />
          </mesh>
          <mesh geometry={buildings[s].roofs} castShadow receiveShadow>
            <meshStandardMaterial color={ROOF_COLOURS[s]} roughness={0.95} />
          </mesh>
        </group>
      ))}

      <Trees leaf={pal.leaf} />
      <Landmarks fenceColour={fenceColour} />

      <Walker
        player={player}
        sun={sun}
        reducedMotion={reducedMotion}
        onPlace={onPlace}
        onNearFence={onNearFence}
      />
      {!modern && <OneBit />}
    </>
  );
}

/* --- Sky and haze ----------------------------------------------------------------- */

function Atmosphere({ modern }: { modern: boolean }) {
  const { scene, gl } = useThree();
  const sky = useMemo(() => {
    const s = new Sky();
    s.scale.setScalar(20000);
    const u = s.material.uniforms;
    u.turbidity.value = 4.5;
    u.rayleigh.value = 1.3;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.82;
    u.sunPosition.value.copy(SUN).multiplyScalar(1000);
    return s;
  }, []);
  useEffect(() => () => sky.material.dispose(), [sky]);

  useEffect(() => {
    if (modern) {
      scene.background = null;
      scene.fog = new THREE.Fog('#c9d7e4', 380, 2800);
      gl.toneMappingExposure = 0.72;
    } else {
      // paper white: the far campus fades to sparse dots
      scene.background = new THREE.Color('#ffffff');
      scene.fog = new THREE.Fog('#ffffff', 260, 1700);
      gl.toneMappingExposure = 0.9;
    }
  }, [modern, scene, gl]);

  return modern ? <primitive object={sky} /> : null;
}

/* --- Trees ------------------------------------------------------------------------- */

function Trees({ leaf }: { leaf: string[] }) {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.26, 3.2, 6), []);
  const crownGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  useEffect(
    () => () => {
      trunkGeo.dispose();
      crownGeo.dispose();
    },
    [trunkGeo, crownGeo],
  );

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const colour = new THREE.Color();
    TREES.forEach(([x, z, s], i) => {
      const g = groundAt(x, z);
      p.set(x, g + 1.5 * s, z);
      sc.set(s, s, s);
      m.compose(p, q, sc);
      trunks.current!.setMatrixAt(i, m);
      p.set(x, g + 3.2 * s + 2.4 * s, z);
      sc.set(3.1 * s, 3.5 * s, 3.1 * s);
      m.compose(p, q, sc);
      crowns.current!.setMatrixAt(i, m);
      crowns.current!.setColorAt(i, colour.set(leaf[i % leaf.length]));
    });
    trunks.current!.instanceMatrix.needsUpdate = true;
    crowns.current!.instanceMatrix.needsUpdate = true;
    if (crowns.current!.instanceColor) crowns.current!.instanceColor.needsUpdate = true;
  }, [leaf]);

  return (
    <>
      <instancedMesh ref={trunks} args={[trunkGeo, undefined, TREES.length]} castShadow>
        <meshStandardMaterial color="#5b4636" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[crownGeo, undefined, TREES.length]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.95} flatShading />
      </instancedMesh>
    </>
  );
}

/* --- Landmarks --------------------------------------------------------------------- */

function Landmarks({ fenceColour }: { fenceColour: string }) {
  const sky = LANDMARKS.find((l) => l.n === 'Walking to the Sky');
  const scotty = LANDMARKS.find((l) => l.n === 'Scotty');
  return (
    <>
      {FENCE && <Fence colour={fenceColour} />}
      {sky && <WalkingToTheSky x={sky.x} z={sky.z} />}
      {scotty && <Scotty x={scotty.x} z={scotty.z} />}
      {BUILDINGS.filter((b) => b.spire).map((b) => (
        <mesh
          key={b.name}
          position={[b.centre[0], b.top + (b.spire! - (b.top - b.base)) / 2, b.centre[1]]}
          castShadow
        >
          <coneGeometry args={[3.6, b.spire! - (b.top - b.base), 8]} />
          <meshStandardMaterial color="#8a8478" roughness={0.9} />
        </mesh>
      ))}
    </>
  );
}

/** The Fence on the Cut, under its many coats of paint */
function Fence({ colour }: { colour: string }) {
  const segs = useMemo(() => {
    const out: { pos: [number, number, number]; len: number; rot: number }[] = [];
    for (let i = 1; i < FENCE!.length; i++) {
      const [ax, az] = FENCE![i - 1];
      const [bx, bz] = FENCE![i];
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      out.push({ pos: [mx, groundAt(mx, mz) + 0.8, mz], len: Math.hypot(bx - ax, bz - az), rot: -Math.atan2(bz - az, bx - ax) });
    }
    return out;
  }, []);
  return (
    <>
      {segs.map((s, i) => (
        <mesh key={i} position={s.pos} rotation={[0, s.rot, 0]} castShadow receiveShadow>
          <boxGeometry args={[s.len + 0.3, 1.6, 0.5]} />
          <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={0.35} roughness={0.55} />
        </mesh>
      ))}
    </>
  );
}

/** Jonathan Borofsky's sculpture: figures walking up a 30 m pole into the sky */
function WalkingToTheSky({ x, z }: { x: number; z: number }) {
  const g = groundAt(x, z);
  const lean = 0.34; // radians from vertical, leaning north-east
  const dir = new THREE.Vector3(Math.sin(lean) * 0.7, Math.cos(lean), -Math.sin(lean) * 0.7).normalize();
  const len = 30;
  const centre = new THREE.Vector3(x, g, z).addScaledVector(dir, len / 2);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const figures = [0.18, 0.32, 0.46, 0.6, 0.74, 0.88].map((t) => new THREE.Vector3(x, g, z).addScaledVector(dir, len * t));
  return (
    <>
      <mesh position={centre} quaternion={quat} castShadow>
        <cylinderGeometry args={[0.28, 0.42, len, 10]} />
        <meshStandardMaterial color="#c9ccd0" metalness={0.8} roughness={0.3} />
      </mesh>
      {figures.map((f, i) => (
        <mesh key={i} position={[f.x, f.y + 1.1, f.z]} castShadow>
          <boxGeometry args={[0.45, 1.7, 0.32]} />
          <meshStandardMaterial color="#3c4046" roughness={0.6} />
        </mesh>
      ))}
      {[-2.5, -1.2, 1.4, 2.6].map((dx, i) => (
        <mesh key={`base${i}`} position={[x + dx, groundAt(x + dx, z + 1.5) + 0.85, z + 1.5 - i * 0.6]} castShadow>
          <boxGeometry args={[0.45, 1.7, 0.32]} />
          <meshStandardMaterial color="#3c4046" roughness={0.6} />
        </mesh>
      ))}
    </>
  );
}

/** The Scottish terrier, in bronze on his plinth */
function Scotty({ x, z }: { x: number; z: number }) {
  const g = groundAt(x, z);
  return (
    <group position={[x, g, z]}>
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 1.1, 1.0]} />
        <meshStandardMaterial color="#9d968a" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.42, 0]} castShadow>
        <boxGeometry args={[1.15, 0.55, 0.42]} />
        <meshStandardMaterial color="#3e352d" metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[0.62, 1.72, 0]} castShadow>
        <boxGeometry args={[0.42, 0.42, 0.36]} />
        <meshStandardMaterial color="#3e352d" metalness={0.5} roughness={0.5} />
      </mesh>
    </group>
  );
}

/* --- The walker and the flyover camera ---------------------------------------------- */

type WalkerProps = {
  player: React.RefObject<PlayerState>;
  sun: React.RefObject<THREE.DirectionalLight | null>;
  reducedMotion: boolean;
  onPlace: (name: string | null) => void;
  onNearFence: (near: boolean) => void;
};

function centreOf(points: [number, number][]): [number, number] {
  return points.reduce<[number, number]>(
    (a, [x, z]) => [a[0] + x / points.length, a[1] + z / points.length],
    [0, 0],
  );
}

const fenceCentre = FENCE ? centreOf(FENCE) : null;

function Walker({ player, sun, reducedMotion, onPlace, onNearFence }: WalkerProps) {
  const { camera } = useThree();
  const lastPlace = useRef<string | null | undefined>(undefined);
  const lastNear = useRef(false);
  const since = useRef(1);

  useFrame((_, delta) => {
    const s = player.current;
    if (!s) return;
    const dt = Math.min(delta, 0.05);

    if (s.mode === 'walk') {
      s.yaw -= s.lookDX * 0.0042;
      s.pitch = Math.max(-1.25, Math.min(1.25, s.pitch - s.lookDY * 0.0042));
      s.lookDX = s.lookDY = 0;

      const k = s.keys;
      let fwd = 0;
      let side = 0;
      if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) side += 1;
      fwd -= s.joy.y;
      side += s.joy.x;
      const mag = Math.hypot(fwd, side);
      if (mag > 1) {
        fwd /= mag;
        side /= mag;
      }
      const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 9 : 4.5;
      const sin = Math.sin(s.yaw);
      const cos = Math.cos(s.yaw);
      const vx = (-sin * fwd + cos * side) * speed * dt;
      const vz = (-cos * fwd - sin * side) * speed * dt;
      // slide along walls: try each axis on its own
      if (vx && isFree(s.x + vx, s.z)) s.x += vx;
      if (vz && isFree(s.x, s.z + vz)) s.z += vz;
      const eye = groundAt(s.x, s.z) + 1.7;
      s.y += (eye - s.y) * Math.min(1, dt * 12);
      camera.position.set(s.x, s.y, s.z);
      camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ');
    } else {
      s.fly.angle -= s.lookDX * 0.004;
      s.fly.height = Math.max(60, Math.min(600, s.fly.height + s.lookDY * 0.8));
      s.lookDX = s.lookDY = 0;
      // the flyover drifts on its own unless reduced motion is asked for
      if (!reducedMotion && !s.fly.dragging) s.fly.angle += dt * 0.045;
      const gy = groundAt(FLY_CENTRE.x, FLY_CENTRE.z);
      camera.position.set(
        FLY_CENTRE.x + Math.sin(s.fly.angle) * s.fly.radius,
        gy + s.fly.height,
        FLY_CENTRE.z + Math.cos(s.fly.angle) * s.fly.radius,
      );
      camera.lookAt(FLY_CENTRE.x, gy + 25, FLY_CENTRE.z);
    }

    // the sun's shadows follow whoever is looking
    const light = sun.current;
    if (light) {
      const fx = s.mode === 'walk' ? s.x : FLY_CENTRE.x;
      const fz = s.mode === 'walk' ? s.z : FLY_CENTRE.z;
      const fy = groundAt(fx, fz);
      light.position.set(fx + SUN.x * 500, fy + SUN.y * 500, fz + SUN.z * 500);
      light.target.position.set(fx, fy, fz);
      light.target.updateMatrixWorld();
    }

    // where you are, a few times a second
    since.current += delta;
    if (since.current > 0.3) {
      since.current = 0;
      let place = s.mode === 'walk' ? placeNear(s.x, s.z) : null;
      if (s.goal) {
        if (s.mode === 'walk' && Math.hypot(s.x - s.goal.x, s.z - s.goal.z) < 8) place = s.goal.n;
        else s.goal = null;
      }
      if (place !== lastPlace.current) {
        lastPlace.current = place;
        onPlace(place);
      }
      const near = s.mode === 'walk' && !!fenceCentre && Math.hypot(s.x - fenceCentre[0], s.z - fenceCentre[1]) < 16;
      if (near !== lastNear.current) {
        lastNear.current = near;
        onNearFence(near);
      }
    }
  });

  return null;
}

/* --- Classic: the 1-bit pass ---------------------------------------------------------- */

function OneBit() {
  const { gl, size, scene, camera } = useThree();
  const pass = useMemo(() => createOneBitPass(), []);
  useEffect(() => () => pass.dispose(), [pass]);
  useEffect(() => {
    const dpr = gl.getPixelRatio();
    pass.setSize(Math.round(size.width * dpr), Math.round(size.height * dpr), Math.max(2, Math.round(2 * dpr)));
  }, [gl, size, pass]);
  // priority 1: this takes over rendering from the canvas
  useFrame(() => pass.render(gl, scene, camera as THREE.PerspectiveCamera), 1);
  return null;
}
