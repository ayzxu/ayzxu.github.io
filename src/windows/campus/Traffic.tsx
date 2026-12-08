/* Traffic — draws the cars (traffic.ts drives them): one instanced mesh per
   part (body, glasshouse, roof, wheels, head- and tail-lights), filled each
   frame with just the cars in view. Lights glow after dark, tail-lights
   brighter under braking, and a knocked car flashes its hazards. */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { network, spotAround } from './routes';
import { BUS, CAR_TYPES, PAINTS, cars, driveCars, newCar, placeCar, recycleCar, type Hazard } from './traffic';
import { hazardsFromPeople } from './crowd';
import type { PlayerState } from './runner';
import type { Lighting } from './graphics';

/** Cars this far away aren't drawn; this far, they're brought back nearer */
const DRAW = 520;
const RECYCLE = 760;

/** A unit box with its top drawn in, for a raked windscreen and back glass */
function rakedCabin(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) * 0.86);
      pos.setZ(i, pos.getZ(i) * 0.66 - 0.04);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** A unit body with a darker sill and bumpers, as vertex colours */
function bodyGeometry(): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(1, 1, 1, 2, 0.14);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = Math.abs(pos.getZ(i));
    const k = y < -0.28 || (z > 0.48 && y < 0.05) ? 0.42 : 1;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A pair of lamps at one end of a unit car (scaled by the car's size) */
function lampPair(front: boolean): THREE.BufferGeometry {
  const parts = [-0.34, 0.34].map((x) => new THREE.BoxGeometry(0.14, 0.11, 0.012).translate(x, 0, front ? 0.502 : -0.502));
  const g = mergeGeometries(parts);
  parts.forEach((q) => q.dispose());
  return g;
}

type Props = { player: React.RefObject<PlayerState>; light: React.RefObject<Lighting>; count: number; modern: boolean };

export function Traffic({ player, light, count, modern }: Props) {
  const { camera } = useThree();
  const parts = useMemo(() => {
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45, envMapIntensity: 0.9 });
    const glass = new THREE.MeshStandardMaterial({ color: '#1a232b', roughness: 0.12, metalness: 0.6, envMapIntensity: 1.2 });
    const rubber = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.9 });
    const lamp = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const geos = {
      body: bodyGeometry(),
      raked: rakedCabin(),
      boxy: new RoundedBoxGeometry(1, 1, 1, 1, 0.06),
      roof: new RoundedBoxGeometry(1, 1, 1, 1, 0.3),
      wheel: new THREE.CylinderGeometry(1, 1, 1, 14).rotateZ(Math.PI / 2),
      head: lampPair(true),
      tail: lampPair(false),
    };
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow: boolean) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = shadow;
      m.count = 0;
      return m;
    };
    const meshes = {
      body: make(geos.body, paint, count, true),
      raked: make(geos.raked, glass, count, true),
      boxy: make(geos.boxy, glass, count, true),
      roof: make(geos.roof, paint, count, false),
      wheels: make(geos.wheel, rubber, count * 4, false),
      head: make(geos.head, lamp, count, false),
      tail: make(geos.tail, lamp, count, false),
    };
    // instance colours on: paint for the body and roof, brightness for lamps
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < count; i++) {
      for (const m of [meshes.body, meshes.roof, meshes.head, meshes.tail]) m.setColorAt(i, white);
    }
    for (const m of [meshes.head, meshes.tail]) m.userData.noAO = true;
    return { paint, glass, rubber, lamp, geos, meshes };
  }, [count]);
  useEffect(
    () => () => {
      for (const g of Object.values(parts.geos)) g.dispose();
      parts.paint.dispose();
      parts.glass.dispose();
      parts.rubber.dispose();
      parts.lamp.dispose();
    },
    [parts],
  );

  const paints = useMemo(() => {
    const busWhite = new THREE.Color('#f2f1ec');
    return { list: PAINTS.map((c) => new THREE.Color(c)), bus: busWhite };
  }, []);

  /* put the cars on the roads around where you start */
  const placed = useRef(false);
  useEffect(() => {
    const s = player.current;
    if (!s) return;
    const net = network(true);
    cars.length = 0;
    for (let i = 0; i < count; i++) {
      const c = newCar();
      const spot = spotAround(net, s.x, s.z, 30, 650, (q) => !cars.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 16));
      if (!spot) continue;
      placeCar(c, net, spot.route, spot.d);
      cars.push(c);
    }
    placed.current = true;
    return () => {
      cars.length = 0;
    };
  }, [count, player]);

  const tmp = useMemo(
    () => ({
      base: new THREE.Matrix4(),
      part: new THREE.Matrix4(),
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      e: new THREE.Euler(0, 0, 0, 'YXZ'),
      v: new THREE.Vector3(),
      s: new THREE.Vector3(),
      one: new THREE.Vector3(1, 1, 1),
      c: new THREE.Color(),
      frustum: new THREE.Frustum(),
      pv: new THREE.Matrix4(),
      sphere: new THREE.Sphere(),
      fwd: new THREE.Vector3(),
      blockers: [] as Hazard[],
    }),
    [],
  );

  useFrame((_, delta) => {
    const s = player.current;
    if (!s || !placed.current) return;
    const dt = Math.min(delta, 0.05);
    const px = s.mode === 'ride' ? s.ride.x : s.x;
    const pz = s.mode === 'ride' ? s.ride.z : s.z;

    /* drive: stopping for the player and for people in the road */
    const blockers = tmp.blockers;
    blockers.length = 0;
    if (s.mode !== 'fly') blockers.push({ x: px, z: pz });
    // and the ride, if it's been left in the road
    if (s.mode !== 'ride') blockers.push({ x: s.ride.x, z: s.ride.z });
    hazardsFromPeople(blockers);
    for (const c of cars) c.far = Math.hypot(c.x - px, c.z - pz);
    driveCars(dt, blockers);

    /* bring far-off cars back nearer, out of sight */
    camera.getWorldDirection(tmp.fwd);
    const unseen = (x: number, z: number) => {
      const dx = x - camera.position.x;
      const dz = z - camera.position.z;
      return dx * tmp.fwd.x + dz * tmp.fwd.z < 0 || Math.hypot(dx, dz) > 420;
    };
    if (s.mode !== 'fly') {
      let budget = 2;
      for (const c of cars) if (budget > 0 && c.far > RECYCLE && recycleCar(c, px, pz, unseen)) budget--;
    }

    /* draw the ones in view */
    tmp.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    tmp.frustum.setFromProjectionMatrix(tmp.pv);
    const M = parts.meshes;
    const night = modern ? (light.current?.night ?? 0) : 0;
    let n = 0;
    const camX = camera.position.x;
    const camZ = camera.position.z;
    for (const c of cars) {
      const t = CAR_TYPES[c.type];
      if (Math.hypot(c.x - camX, c.z - camZ) > DRAW) continue;
      tmp.sphere.center.set(c.x, c.y + 1, c.z);
      tmp.sphere.radius = t.len / 2 + 1;
      if (!tmp.frustum.intersectsSphere(tmp.sphere)) continue;
      tmp.e.set(-c.pitch, c.yaw, 0, 'YXZ');
      tmp.q.setFromEuler(tmp.e);
      tmp.base.compose(tmp.v.set(c.x, c.y, c.z), tmp.q, tmp.one);
      const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
        tmp.part.makeScale(sx, sy, sz).setPosition(x, y, z);
        mesh.setMatrixAt(i, tmp.m.multiplyMatrices(tmp.base, tmp.part));
      };
      const bodyY = t.clear + t.bodyH / 2;
      put(M.body, n, 0, bodyY, 0, t.wid, t.bodyH, t.len);
      const cabinY = t.clear + t.bodyH + t.cabinH / 2 - 0.02;
      const cabinZ = -t.cabinBack;
      const cab = t.boxy ? M.boxy : M.raked;
      const other = t.boxy ? M.raked : M.boxy;
      put(cab, n, 0, cabinY, cabinZ, t.wid * 0.94, t.cabinH, t.cabinLen);
      // park the unused glasshouse out of sight
      other.setMatrixAt(n, tmp.m.makeScale(0, 0, 0));
      const roofW = t.boxy ? t.wid * 0.94 : t.wid * 0.94 * 0.86;
      const roofL = t.boxy ? t.cabinLen : t.cabinLen * 0.66;
      put(M.roof, n, 0, t.clear + t.bodyH + t.cabinH - 0.02, cabinZ - (t.boxy ? 0 : 0.04 * t.cabinLen), roofW, 0.07, roofL);
      for (let w = 0; w < 4; w++) {
        const side = w & 1 ? 1 : -1;
        const end = w & 2 ? 1 : -1;
        put(M.wheels, n * 4 + w, side * (t.wid / 2 - 0.12), t.wheelR, end * (t.wheelbase / 2), 0.24, t.wheelR, t.wheelR);
      }
      const lampY = t.clear + t.bodyH * (c.type === BUS ? 0.25 : 0.62);
      put(M.head, n, 0, lampY, 0, t.wid, 1, t.len);
      put(M.tail, n, 0, lampY, 0, t.wid, 1, t.len);

      M.body.setColorAt(n, c.type === BUS ? paints.bus : paints.list[c.paint]);
      M.roof.setColorAt(n, c.type === BUS ? paints.bus : paints.list[c.paint]);
      const blink = c.hazard > 0 && Math.sin(c.hazard * 12) > 0 ? 1 : 0;
      const head = 0.55 + night * 3.5;
      M.head.setColorAt(n, blink ? tmp.c.setRGB(3, 1.6, 0.3) : tmp.c.setRGB(head, head * 0.96, head * 0.86));
      const tail = 0.5 + night * 1.6 + (c.braking ? 2.2 : 0);
      M.tail.setColorAt(n, blink ? tmp.c.setRGB(3, 1.6, 0.3) : tmp.c.setRGB(tail, tail * 0.08, tail * 0.06));
      n++;
    }
    for (const mesh of Object.values(M)) {
      mesh.count = mesh === M.wheels ? n * 4 : n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      {Object.entries(parts.meshes).map(([k, m]) => (
        <primitive key={k} object={m} />
      ))}
    </>
  );
}

