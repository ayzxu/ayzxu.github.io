/* CampusScene — everything inside the campus canvas: the sky and the light
   for the time of day, the ground, the buildings, trees, lamps and grass,
   the landmarks, the runner and the camera that follows them (or the
   flyover). Modern draws it in full colour through Effects; Classic draws
   the same scene through the 1-bit pass. */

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
  buildingAt,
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
import { ROOF_COLOURS, facadeMaps } from './textures';
import { createOneBitPass } from './oneBit';
import { patchGroundMaterial } from './grass';
import { CROWN_SHAPES, LEAF_MODERN, LEAF_TURNING_FROM, crownGeometry, trunkGeometry, windPatch } from './trees';
import { QUALITY, type CampusGraphics, type QualitySpec } from './graphics';
import { easeLighting, lightingFor, type Lighting } from './sky';
import Character from './Character';
import GrassField from './GrassField';
import Effects from './Effects';
import Lamps from './Lamps';

const FLY_CENTRE = { x: -150, z: 40 };
const STYLES: BuildingStyle[] = ['cmu', 'stone', 'house', 'plain'];

/* Running: a jog by default, a sprint with Shift; the world is big */
const RUN = 6.4;
const SPRINT = 12.5;
const JUMP = 6.3;
const GRAVITY = 20;

function palettes(modern: boolean) {
  const c = (s: string) => new THREE.Color(s);
  return modern
    ? {
        ground: { pavement: c('#b2ada1'), lawn: c('#557f34'), lawnDry: c('#728a3f'), woods: c('#3d5a2a'), field: c('#5ca244'), water: c('#4f7ea6') },
        paths: { road: c('#4d5055'), walk: c('#d3ccbe'), deck: c('#c7c0b2') },
        lots: { parking: c('#7f8184'), plaza: c('#cbc3b2') },
      }
    : {
        // greys chosen so each surface dithers to its own density
        ground: { pavement: c('#dcdcdc'), lawn: c('#9c9c9c'), lawnDry: c('#a9a9a9'), woods: c('#5c5c5c'), field: c('#b4b4b4'), water: c('#7c7c7c') },
        paths: { road: c('#474747'), walk: c('#f4f4f4'), deck: c('#ececec') },
        lots: { parking: c('#8a8a8a'), plaza: c('#e6e6e6') },
      };
}

/* --- The scene ------------------------------------------------------------------ */

type SceneProps = {
  theme: Theme;
  graphics: CampusGraphics;
  reducedMotion: boolean;
  player: React.RefObject<PlayerState>;
  fenceColour: string;
  onPlace: (name: string | null) => void;
  onNearFence: (near: boolean) => void;
};

export default function CampusScene({ theme, graphics, reducedMotion, player, fenceColour, onPlace, onNearFence }: SceneProps) {
  const modern = theme === 'modern';
  const quality = QUALITY[graphics.quality];
  const light = useRef<Lighting>(lightingFor(modern ? graphics.time : 'afternoon'));

  return (
    <>
      <Walker player={player} view={graphics.view} reducedMotion={reducedMotion} onPlace={onPlace} onNearFence={onNearFence} />
      <Atmosphere modern={modern} graphics={graphics} quality={quality} player={player} light={light} still={reducedMotion} />
      <Ground modern={modern} />
      <Buildings modern={modern} light={light} />
      <Trees modern={modern} reducedMotion={reducedMotion} />
      <Lamps light={light} modern={modern} player={player} />
      <Landmarks fenceColour={fenceColour} />
      <Character player={player} view={graphics.view} />
      {modern && quality.grass > 0 && <GrassField count={quality.grass} still={reducedMotion} />}
      {modern ? <Effects quality={quality} light={light} /> : <OneBit />}
    </>
  );
}

/* --- Sky, sun and haze, eased between times of day ---------------------------------- */

type AtmosphereProps = {
  modern: boolean;
  /** reduced motion: the clouds hold still */
  still: boolean;
  graphics: CampusGraphics;
  quality: QualitySpec;
  player: React.RefObject<PlayerState>;
  light: React.RefObject<Lighting>;
};

function starField(): THREE.Points {
  const n = 2600;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let s = 99;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const y = 0.04 + rand() * 0.96;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 2400, y * 2400, Math.sin(a) * r * 2400], i * 3);
    const b = 0.22 + rand() * rand() * 0.75;
    const warm = rand();
    col.set([b * (0.85 + warm * 0.15), b * 0.9, b * (1.05 - warm * 0.15)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({
    size: 1.25,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

function moonSprite(): THREE.Sprite {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const halo = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  halo.addColorStop(0, 'rgba(220,228,255,0.35)');
  halo.addColorStop(1, 'rgba(220,228,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#f3efe2';
  g.beginPath();
  g.arc(64, 64, 20, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(160,160,150,0.35)';
  for (const [x, y, r] of [
    [58, 58, 5],
    [70, 66, 4],
    [62, 72, 3],
  ]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 });
  m.color.setScalar(3); // bright enough to bloom
  const sprite = new THREE.Sprite(m);
  sprite.scale.setScalar(150);
  return sprite;
}

function Atmosphere({ modern, still, graphics, quality, player, light }: AtmosphereProps) {
  const { scene, gl, camera } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const target = useMemo(() => lightingFor(modern ? graphics.time : 'afternoon'), [modern, graphics.time]);
  const sky = useMemo(() => {
    const s = new Sky();
    s.scale.setScalar(20000);
    return s;
  }, []);
  const stars = useMemo(() => starField(), []);
  const moon = useMemo(() => moonSprite(), []);
  useEffect(
    () => () => {
      sky.material.dispose();
      stars.geometry.dispose();
      (stars.material as THREE.Material).dispose();
      moon.material.map?.dispose();
      moon.material.dispose();
    },
    [sky, stars, moon],
  );

  // a fresh haze for this scene; coloured every frame below
  useEffect(() => {
    scene.fog = new THREE.Fog('#ffffff', 300, 2000);
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  // reflections: the sky (and a ground below it) baked into an environment map
  useEffect(() => {
    if (!modern) {
      scene.environment = null;
      scene.background = new THREE.Color('#ffffff');
      return;
    }
    scene.background = null;
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new THREE.Scene();
    const envSky = new Sky();
    envSky.scale.setScalar(900);
    const u = envSky.material.uniforms;
    u.sunPosition.value.copy(target.skySun).multiplyScalar(400);
    u.turbidity.value = target.turbidity;
    u.rayleigh.value = target.rayleigh;
    u.mieCoefficient.value = target.mie;
    u.mieDirectionalG.value = target.mieG;
    envScene.add(envSky);
    const groundDisc = new THREE.Mesh(
      new THREE.CircleGeometry(800, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: target.hemiGround.clone().multiplyScalar(0.6 + 0.4 * (1 - target.night)) }),
    );
    groundDisc.position.y = -20;
    envScene.add(groundDisc);
    const rt = pmrem.fromScene(envScene, 0.02, 0.1, 1000);
    scene.environment = rt.texture;
    return () => {
      scene.environment = null;
      rt.dispose();
      pmrem.dispose();
      envSky.material.dispose();
      groundDisc.geometry.dispose();
      groundDisc.material.dispose();
    };
  }, [modern, target, scene, gl]);

  // shadow quality
  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    const span = quality.shadowSpan;
    l.shadow.mapSize.set(quality.shadow, quality.shadow);
    l.shadow.map?.dispose();
    l.shadow.map = null;
    const cam = l.shadow.camera;
    cam.left = cam.bottom = -span;
    cam.right = cam.top = span;
    cam.near = 1;
    cam.far = 1600;
    cam.updateProjectionMatrix();
    l.shadow.bias = -0.0003;
    l.shadow.normalBias = 0.04 + (span / quality.shadow) * 6;
    l.shadow.radius = 2.5; // softened edges (filtered PCF)
  }, [quality]);

  const focus = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }, delta) => {
    const l = light.current;
    if (!l) return;
    easeLighting(l, target, 1 - Math.exp(-Math.min(delta, 0.1) * 2.4));

    const u = sky.material.uniforms;
    u.cloudCoverage.value = l.clouds;
    if (!still) u.time.value = clock.elapsedTime;
    u.sunPosition.value.copy(l.skySun).multiplyScalar(1000);
    u.turbidity.value = l.turbidity;
    u.rayleigh.value = l.rayleigh;
    u.mieCoefficient.value = l.mie;
    u.mieDirectionalG.value = l.mieG;

    // the shadows follow whoever is looking, snapped to the shadow map's texels
    const s = player.current;
    const fx = s && s.mode === 'walk' ? s.x : FLY_CENTRE.x;
    const fz = s && s.mode === 'walk' ? s.z : FLY_CENTRE.z;
    const texel = (2 * quality.shadowSpan) / quality.shadow;
    focus.set(Math.round(fx / texel) * texel, 0, Math.round(fz / texel) * texel);
    focus.y = groundAt(focus.x, focus.z);
    const d = sun.current;
    if (d) {
      d.position.copy(focus).addScaledVector(l.light, 700);
      d.target.position.copy(focus);
      d.target.updateMatrixWorld();
      if (modern) {
        d.color.copy(l.lightColor);
        d.intensity = l.lightIntensity;
      } else {
        d.color.set('#ffffff');
        d.intensity = 2.4;
      }
    }
    const h = hemi.current;
    if (h) {
      if (modern) {
        h.color.copy(l.hemiSky);
        h.groundColor.copy(l.hemiGround);
        h.intensity = l.hemiIntensity;
      } else {
        h.color.set('#ffffff');
        h.groundColor.set('#888888');
        h.intensity = 1.1;
      }
    }
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      if (modern) {
        fog.color.copy(l.fog);
        fog.near = l.fogNear;
        fog.far = l.fogFar;
      } else {
        // paper white: the far campus fades to sparse dots
        fog.color.set('#ffffff');
        fog.near = 260;
        fog.far = 1700;
      }
    }
    gl.toneMappingExposure = modern ? l.exposure : 0.9;
    scene.environmentIntensity = l.envIntensity;

    const night = modern ? l.night : 0;
    (stars.material as THREE.PointsMaterial).opacity = THREE.MathUtils.smoothstep(night, 0.5, 1);
    stars.visible = night > 0.5;
    stars.position.copy(camera.position);
    moon.material.opacity = THREE.MathUtils.smoothstep(night, 0.6, 1);
    moon.visible = night > 0.6;
    moon.position.copy(camera.position).addScaledVector(l.light, 2300);
  }, -1);

  return (
    <>
      <hemisphereLight ref={hemi} />
      <directionalLight ref={sun} castShadow />
      {modern && <primitive object={sky} />}
      {modern && <primitive object={stars} />}
      {modern && <primitive object={moon} />}
    </>
  );
}

/* --- The ground: terrain, car parks and plazas, roads and paths ---------------------- */

function Ground({ modern }: { modern: boolean }) {
  const pal = useMemo(() => palettes(modern), [modern]);
  const terrain = useMemo(() => terrainGeometry(pal.ground), [pal]);
  const paths = useMemo(() => pathGeometry(pal.paths), [pal]);
  const lots = useMemo(() => flatAreaGeometry(['parking', 'plaza'], pal.lots), [pal]);
  const groundMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    patchGroundMaterial(m, pal.ground);
    return m;
  }, [pal]);
  useEffect(() => () => terrain.dispose(), [terrain]);
  useEffect(() => () => paths.dispose(), [paths]);
  useEffect(() => () => lots.dispose(), [lots]);
  useEffect(() => () => groundMat.dispose(), [groundMat]);

  return (
    <>
      <mesh geometry={terrain} material={groundMat} receiveShadow />
      <mesh geometry={lots} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <mesh geometry={paths} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.9} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
    </>
  );
}

/* --- Buildings: brick and stone by day, glass that reflects, windows lit at night ---- */

function Buildings({ modern, light }: { modern: boolean; light: React.RefObject<Lighting> }) {
  const { gl } = useThree();
  const geometry = useMemo(() => buildingGeometry(), []);
  useEffect(
    () => () => {
      for (const s of Object.values(geometry)) {
        s.walls.dispose();
        s.roofs.dispose();
      }
    },
    [geometry],
  );
  const materials = useMemo(() => {
    const aniso = gl.capabilities.getMaxAnisotropy();
    return Object.fromEntries(
      STYLES.map((s) => {
        const maps = facadeMaps(s, Math.min(8, aniso));
        const walls = modern
          ? new THREE.MeshStandardMaterial({
              map: maps.map,
              roughnessMap: maps.orm,
              metalnessMap: maps.orm,
              roughness: 1,
              metalness: 1,
              emissiveMap: maps.glow,
              emissive: '#ffffff',
              emissiveIntensity: 0,
            })
          : new THREE.MeshStandardMaterial({ map: maps.map, roughness: 0.88 });
        const roofs = new THREE.MeshStandardMaterial({ color: ROOF_COLOURS[s], roughness: 0.9 });
        return [s, { walls, roofs }];
      }),
    ) as Record<BuildingStyle, { walls: THREE.MeshStandardMaterial; roofs: THREE.MeshStandardMaterial }>;
  }, [modern, gl]);
  useEffect(
    () => () => {
      for (const m of Object.values(materials)) {
        m.walls.dispose();
        m.roofs.dispose();
      }
    },
    [materials],
  );

  useFrame(() => {
    if (!modern) return;
    const night = light.current?.night ?? 0;
    for (const m of Object.values(materials)) m.walls.emissiveIntensity = night * 2.2;
  });

  return (
    <>
      {STYLES.map((s) => (
        <group key={s}>
          <mesh geometry={geometry[s].walls} material={materials[s].walls} castShadow receiveShadow />
          <mesh geometry={geometry[s].roofs} material={materials[s].roofs} castShadow receiveShadow />
        </group>
      ))}
    </>
  );
}

/* --- Trees ------------------------------------------------------------------------- */

const CLASSIC_LEAF = ['#6a6a6a', '#5a5a5a', '#747474', '#626262'];

function Trees({ modern, reducedMotion }: { modern: boolean; reducedMotion: boolean }) {
  const crownRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useMemo(() => CROWN_SHAPES.map(crownGeometry), []);
  const trunkGeo = useMemo(() => trunkGeometry(), []);
  const wind = useMemo(() => ({ value: 0 }), []);
  const crownMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, envMapIntensity: 0.45 });
    windPatch(m, wind, 0.03, 'campus-crown');
    return m;
  }, [wind]);
  const trunkMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#4b3d31', roughness: 1 }), []);
  useEffect(
    () => () => {
      crowns.forEach((g) => g.dispose());
      trunkGeo.dispose();
      crownMat.dispose();
      trunkMat.dispose();
    },
    [crowns, trunkGeo, crownMat, trunkMat],
  );

  // which crown shape each tree gets
  const byShape = useMemo(() => {
    const out: number[][] = CROWN_SHAPES.map(() => []);
    TREES.forEach(([x, z], i) => out[(Math.abs(Math.floor(x * 7 + z * 3)) + i) % CROWN_SHAPES.length].push(i));
    return out;
  }, []);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const colour = new THREE.Color();
    const leaf = modern ? LEAF_MODERN : CLASSIC_LEAF;
    TREES.forEach(([x, z, s], i) => {
      const g = groundAt(x, z);
      q.setFromAxisAngle(up, (i * 2.399) % (Math.PI * 2));
      m.compose(p.set(x, g, z), q, sc.set(s, s, s));
      trunks.current!.setMatrixAt(i, m);
    });
    byShape.forEach((list, k) => {
      const mesh = crownRefs.current[k]!;
      list.forEach((i, j) => {
        const [x, z, s] = TREES[i];
        const g = groundAt(x, z);
        q.setFromAxisAngle(up, (i * 1.7) % (Math.PI * 2));
        m.compose(p.set(x, g + 5.4 * s, z), q, sc.set(3.1 * s, 3.1 * s, 3.1 * s));
        mesh.setMatrixAt(j, m);
        // most trees green; about one in seven turning for autumn
        const h = ((i * 2654435761) >>> 0) % 1000;
        const pick = modern && h < 140 ? LEAF_TURNING_FROM + (h % (leaf.length - LEAF_TURNING_FROM)) : h % (modern ? LEAF_TURNING_FROM : leaf.length);
        mesh.setColorAt(j, colour.set(leaf[pick]));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
    trunks.current!.instanceMatrix.needsUpdate = true;
    trunks.current!.computeBoundingSphere();
  }, [modern, byShape]);

  useFrame(({ clock }) => {
    if (!reducedMotion) wind.value = clock.elapsedTime;
  });

  return (
    <>
      <instancedMesh ref={trunks} args={[trunkGeo, trunkMat, TREES.length]} castShadow receiveShadow />
      {crowns.map((g, k) => (
        <instancedMesh
          key={k}
          ref={(el) => {
            crownRefs.current[k] = el;
          }}
          args={[g, crownMat, byShape[k].length]}
          castShadow
          receiveShadow
        />
      ))}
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
          <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={0.3} roughness={0.35} />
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
        <cylinderGeometry args={[0.28, 0.42, len, 12]} />
        <meshStandardMaterial color="#c9ccd0" metalness={0.9} roughness={0.25} />
      </mesh>
      {figures.map((f, i) => (
        <mesh key={i} position={[f.x, f.y + 1.1, f.z]} castShadow>
          <capsuleGeometry args={[0.2, 1.3, 4, 8]} />
          <meshStandardMaterial color="#3c4046" roughness={0.6} />
        </mesh>
      ))}
      {[-2.5, -1.2, 1.4, 2.6].map((dx, i) => (
        <mesh key={`base${i}`} position={[x + dx, groundAt(x + dx, z + 1.5) + 0.85, z + 1.5 - i * 0.6]} castShadow>
          <capsuleGeometry args={[0.2, 1.3, 4, 8]} />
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
        <meshStandardMaterial color="#3e352d" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[0.62, 1.72, 0]} castShadow>
        <boxGeometry args={[0.42, 0.42, 0.36]} />
        <meshStandardMaterial color="#3e352d" metalness={0.7} roughness={0.4} />
      </mesh>
    </group>
  );
}

/* --- The runner's movement, and the camera that follows ----------------------------- */

type WalkerProps = {
  player: React.RefObject<PlayerState>;
  view: CampusGraphics['view'];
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

/** The shortest way round from angle a to angle b */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function Walker({ player, view, reducedMotion, onPlace, onNearFence }: WalkerProps) {
  const { camera } = useThree();
  const lastPlace = useRef<string | null | undefined>(undefined);
  const lastNear = useRef(false);
  const since = useRef(1);

  useFrame((_, delta) => {
    const s = player.current;
    if (!s) return;
    const dt = Math.min(delta, 0.05);
    const cam = camera as THREE.PerspectiveCamera;
    const eyes = view === 'eyes';
    let fov = 58;

    if (s.mode === 'walk') {
      s.yaw -= s.lookDX * 0.0042;
      s.pitch = THREE.MathUtils.clamp(s.pitch - s.lookDY * 0.0042, eyes ? -1.25 : -1.1, eyes ? 1.25 : 0.5);
      s.lookDX = s.lookDY = 0;

      // which way, relative to the camera
      const k = s.keys;
      let fwd = 0;
      let side = 0;
      if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) side += 1;
      fwd -= s.joy.y;
      side += s.joy.x;
      let mag = Math.hypot(fwd, side);
      if (mag > 1) {
        fwd /= mag;
        side /= mag;
        mag = 1;
      }
      const sprinting = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(s.joy.x, s.joy.y) > 0.94;
      const top = sprinting ? SPRINT : RUN;
      const sin = Math.sin(s.yaw);
      const cos = Math.cos(s.yaw);
      const tx = (-sin * fwd + cos * side) * top;
      const tz = (-cos * fwd - sin * side) * top;
      const grip = s.airborne ? 2.2 : mag > 0 ? 7 : 11;
      s.vx += (tx - s.vx) * Math.min(1, dt * grip);
      s.vz += (tz - s.vz) * Math.min(1, dt * grip);

      // slide along walls: try each axis on its own
      const nx = s.x + s.vx * dt;
      if (isFree(nx, s.z, 0.38)) s.x = nx;
      else s.vx = 0;
      const nz = s.z + s.vz * dt;
      if (isFree(s.x, nz, 0.38)) s.z = nz;
      else s.vz = 0;
      s.speed = Math.hypot(s.vx, s.vz);

      // turn the body toward where it's going (or where the eyes look)
      const before = s.facing;
      if (eyes) s.facing = s.yaw;
      else if (s.speed > 0.35) s.facing += wrap(Math.atan2(-s.vx, -s.vz) - s.facing) * Math.min(1, dt * 11);
      s.turnRate = dt > 0 ? wrap(s.facing - before) / dt : 0;

      // feet on the ground; jumping and falling
      const ground = groundAt(s.x, s.z);
      if (s.jump && !s.airborne) {
        s.vy = JUMP;
        s.airborne = true;
      }
      s.jump = false;
      if (s.airborne) {
        s.vy -= GRAVITY * dt;
        s.y += s.vy * dt;
        if (s.y <= ground) {
          s.y = ground;
          s.vy = 0;
          s.airborne = false;
        }
      } else if (s.y - ground > 0.5) {
        s.airborne = true;
        s.vy = 0;
      } else {
        s.y += (ground - s.y) * Math.min(1, dt * 20);
      }

      if (eyes) {
        camera.position.set(s.x, s.y + 1.66, s.z);
        camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ');
        fov = 66 + 8 * THREE.MathUtils.smoothstep(s.speed, RUN, SPRINT);
      } else {
        // aim over the runner's head, and back off along the view
        s.camY += (s.y + 1.75 - s.camY) * Math.min(1, dt * (s.airborne ? 4 : 10));
        const cp = Math.cos(s.pitch);
        const dx = -Math.sin(s.yaw) * cp;
        const dy = Math.sin(s.pitch);
        const dz = -Math.cos(s.yaw) * cp;
        const want = s.zoom + s.speed * 0.1;
        let room = want;
        for (let t = 0.6; t <= want; t += 0.35) {
          const px = s.x - dx * t;
          const py = s.camY - dy * t;
          const pz = s.z - dz * t;
          const b = buildingAt(px, pz);
          if ((b && py < b.top + 0.6) || py < groundAt(px, pz) + 0.25) {
            room = Math.max(0.8, t - 0.45);
            break;
          }
        }
        // pull in at once when something's in the way; ease back out
        s.camDist = room < s.camDist ? room : s.camDist + (room - s.camDist) * Math.min(1, dt * 2.5);
        const cx = s.x - dx * s.camDist;
        const cz = s.z - dz * s.camDist;
        const cy = Math.max(s.camY - dy * s.camDist, groundAt(cx, cz) + 0.3);
        camera.position.set(cx, cy, cz);
        camera.lookAt(s.x, s.camY, s.z);
        fov = 58 + 9 * THREE.MathUtils.smoothstep(s.speed, RUN, SPRINT);
      }
    } else {
      s.speed = 0;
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

    // a wider view at a sprint, eased
    const nextFov = cam.fov + (fov - cam.fov) * Math.min(1, dt * 4);
    if (Math.abs(nextFov - cam.fov) > 0.01) {
      cam.fov = nextFov;
      cam.updateProjectionMatrix();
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
  }, -2);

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
