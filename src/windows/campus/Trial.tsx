/* Trial — the time trial on the ground (trialState.ts runs the race): a banner
   over the start and over the finish, a pair of cones at each gate with
   beacons lit on the next one, hay bales round the outside of the Chute, and
   the ghost of your best run, a pale buggy racing alongside. All of it
   hidden unless a race is on. */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BUGGY, buildVehicle } from './vehicle';
import { FINISH, GATES, SECTIONS, START, ghostAt, pointAt, trial } from './trialState';
import { groundAt } from './world';

/** Metres from the centreline to a gate's cones, and to a banner's posts */
const HALF = 5.4;
const POST = 6.2;

/** The course's sideways (to the right) at a distance along it */
function across(d: number) {
  const p = pointAt(d);
  const fx = -Math.sin(p.heading);
  const fz = -Math.cos(p.heading);
  return { ...p, rx: -fz, rz: fx };
}

function bannerTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#f4f1ea';
  g.fillRect(0, 0, 512, 96);
  // a chequered edge top and bottom
  for (let x = 0; x < 512; x += 12) {
    for (const y of [0, 12, 72, 84]) {
      if (((x + y) / 12) % 2 === 0) {
        g.fillStyle = '#141414';
        g.fillRect(x, y, 12, 12);
      }
    }
  }
  g.fillStyle = '#c41230';
  g.font = 'bold 46px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 49);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A banner across the course on two posts, readable from both sides */
function gantry(d: number, text: string, mats: { post: THREE.Material }) {
  const a = across(d);
  const group = new THREE.Group();
  const width = POST * 2;
  const tex = bannerTexture(text);
  const banner = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 4.4, 10);
  const top = Math.max(groundAt(a.x + a.rx * POST, a.z + a.rz * POST), groundAt(a.x - a.rx * POST, a.z - a.rz * POST)) + 3.6;
  for (const side of [-1, 1]) {
    const x = a.x + a.rx * POST * side;
    const z = a.z + a.rz * POST * side;
    const post = new THREE.Mesh(postGeo, mats.post);
    const g = groundAt(x, z);
    post.scale.y = (top + 0.5 - g) / 4.4;
    post.position.set(x, (g + top + 0.5) / 2, z);
    post.castShadow = true;
    group.add(post);
  }
  const plane = new THREE.PlaneGeometry(width, 1.1);
  for (const flip of [0, Math.PI]) {
    const m = new THREE.Mesh(plane, banner);
    m.position.set(a.x, top, a.z);
    // facing back down the course (toward the oncoming buggy), and the other way
    m.rotation.y = a.heading + flip;
    m.castShadow = flip === 0;
    group.add(m);
  }
  return {
    group,
    dispose() {
      tex.dispose();
      banner.dispose();
      postGeo.dispose();
      plane.dispose();
    },
  };
}

export function Trial() {
  const root = useRef<THREE.Group>(null);
  const ghost = useRef<THREE.Group>(null);
  const beacons = useRef<THREE.InstancedMesh>(null);

  const parts = useMemo(() => {
    const post = new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.5, metalness: 0.4 });
    const start = gantry(START, 'START', { post });
    const finish = gantry(FINISH, 'FINISH', { post });
    // cones at every gate but the finish (which has its banner)
    const coneGeo = new THREE.ConeGeometry(0.2, 0.62, 14);
    coneGeo.translate(0, 0.31, 0);
    const coneMat = new THREE.MeshStandardMaterial({ color: '#ff6a13', roughness: 0.55 });
    const gates = GATES.slice(0, -1);
    const cones = new THREE.InstancedMesh(coneGeo, coneMat, gates.length * 2);
    const m = new THREE.Matrix4();
    gates.forEach((d, i) => {
      const a = across(d);
      for (const [k, side] of [
        [0, -1],
        [1, 1],
      ]) {
        const x = a.x + a.rx * HALF * side;
        const z = a.z + a.rz * HALF * side;
        cones.setMatrixAt(i * 2 + k, m.makeTranslation(x, groundAt(x, z), z));
      }
    });
    cones.castShadow = true;
    cones.receiveShadow = true;
    // hay bales round the outside (the left) of the Chute
    const chute = SECTIONS.find((s) => s.name === 'The Chute')!.from + 55;
    const baleGeo = new THREE.BoxGeometry(1.15, 0.5, 0.55);
    const baleMat = new THREE.MeshStandardMaterial({ color: '#d6b35a', roughness: 0.95 });
    const spots: number[] = [];
    for (let d = chute - 30; d <= chute + 22; d += 1.25) spots.push(d);
    const bales = new THREE.InstancedMesh(baleGeo, baleMat, spots.length);
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    spots.forEach((d, i) => {
      const a = across(d);
      const x = a.x - a.rx * (HALF + 1.4);
      const z = a.z - a.rz * (HALF + 1.4);
      q.setFromAxisAngle(up, a.heading + Math.PI / 2);
      bales.setMatrixAt(i, m.compose(new THREE.Vector3(x, groundAt(x, z) + 0.25, z), q, new THREE.Vector3(1, 1, 1)));
    });
    bales.castShadow = true;
    bales.receiveShadow = true;
    const beaconGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8);
    beaconGeo.translate(0, 1.3, 0);
    const beaconMat = new THREE.MeshStandardMaterial({ color: '#ffb066', emissive: '#ff7a1a', emissiveIntensity: 3, roughness: 0.4 });
    return { post, start, finish, cones, coneGeo, coneMat, bales, baleGeo, baleMat, beaconGeo, beaconMat };
  }, []);
  useEffect(
    () => () => {
      const p = parts;
      p.start.dispose();
      p.finish.dispose();
      p.post.dispose();
      p.cones.dispose();
      p.coneGeo.dispose();
      p.coneMat.dispose();
      p.bales.dispose();
      p.baleGeo.dispose();
      p.baleMat.dispose();
      p.beaconGeo.dispose();
      p.beaconMat.dispose();
    },
    [parts],
  );

  // the ghost: the buggy in pale, see-through glass, casting no shadow
  const phantom = useMemo(() => {
    const rig = buildVehicle(BUGGY);
    const glass = new THREE.MeshStandardMaterial({
      color: '#8fcbff',
      emissive: '#3d8bff',
      emissiveIntensity: 1.3,
      roughness: 0.3,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    rig.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.material = glass;
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    return { rig, glass };
  }, []);
  useEffect(
    () => () => {
      phantom.rig.dispose();
      phantom.glass.dispose();
    },
    [phantom],
  );

  const lit = useRef(-1);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame(() => {
    const g = root.current;
    if (!g) return;
    const on = trial.phase !== 'off';
    g.visible = on;
    if (!on) return;

    // beacons on the next gate
    const b = beacons.current;
    if (b && lit.current !== trial.gate) {
      lit.current = trial.gate;
      const d = GATES[trial.gate];
      b.visible = d !== undefined;
      if (d !== undefined) {
        const a = across(d);
        for (const [k, side] of [
          [0, -1],
          [1, 1],
        ]) {
          const x = a.x + a.rx * HALF * side;
          const z = a.z + a.rz * HALF * side;
          b.setMatrixAt(k, m.makeTranslation(x, groundAt(x, z) + 0.6, z));
        }
        b.instanceMatrix.needsUpdate = true;
        b.computeBoundingSphere();
      }
    }

    // the ghost, where the best run was this far in
    const gh = ghost.current;
    if (gh) {
      const p = ghostAt(Math.max(0, trial.clock));
      gh.visible = !!p;
      if (p) {
        const fx = -Math.sin(p.heading);
        const fz = -Math.cos(p.heading);
        const front = groundAt(p.x + fx * 0.85, p.z + fz * 0.85);
        const back = groundAt(p.x - fx * 0.85, p.z - fz * 0.85);
        gh.position.set(p.x, (front + back) / 2, p.z);
        gh.rotation.set(-Math.atan2(front - back, 1.7), p.heading + Math.PI, 0, 'YXZ');
      }
    }
  });

  return (
    <group ref={root} visible={false}>
      <primitive object={parts.start.group} />
      <primitive object={parts.finish.group} />
      <primitive object={parts.cones} />
      <primitive object={parts.bales} />
      <instancedMesh ref={beacons} args={[parts.beaconGeo, parts.beaconMat, 2]} frustumCulled={false} />
      <group ref={ghost}>
        <primitive object={phantom.rig.root} />
      </group>
    </group>
  );
}
