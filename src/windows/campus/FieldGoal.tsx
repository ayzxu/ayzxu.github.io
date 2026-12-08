/* FieldGoal — the field-goal kick on the ground (kicking.ts runs it): the
   ball on its holder's block, a chalk line showing where you're aiming, and
   the ball tumbling end over end once it's kicked. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { aimHeading, kick } from './kicking';
import { groundAt } from './world';

/** metres of aim line ahead of the ball */
const LINE = 14;

export function FieldGoal() {
  const parts = useMemo(() => {
    const group = new THREE.Group();
    group.visible = false;

    // the ball: a prolate leather spheroid, its long axis along local z, with laces
    const ball = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: '#7b3f1e', roughness: 0.62 });
    const white = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.7 });
    const bodyGeo = new THREE.SphereGeometry(1, 24, 16);
    const body = new THREE.Mesh(bodyGeo, leather);
    body.scale.set(0.085, 0.085, 0.142);
    body.castShadow = true;
    const laceGeo = new THREE.BoxGeometry(0.012, 0.008, 0.075);
    const lace = new THREE.Mesh(laceGeo, white);
    lace.position.y = 0.085;
    const stitchGeo = new THREE.BoxGeometry(0.03, 0.006, 0.005);
    const stitches: THREE.Mesh[] = [];
    for (let i = -2; i <= 2; i++) {
      const st = new THREE.Mesh(stitchGeo, white);
      st.position.set(0, 0.086, i * 0.016);
      stitches.push(st);
    }
    ball.add(body, lace, ...stitches);

    // the holder's block, a little orange plastic stand
    const blockGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.05, 12);
    const blockMat = new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.55 });
    const block = new THREE.Mesh(blockGeo, blockMat);

    // the aim line: a strip of chalk from the ball toward the posts
    const lineGeo = new THREE.PlaneGeometry(0.12, LINE).rotateX(-Math.PI / 2).translate(0, 0, -LINE / 2 - 0.4);
    const lineMat = new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0.55, depthWrite: false });
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.renderOrder = 2;

    group.add(ball, block, line);
    return { group, ball, block, line, dispose: [leather, white, bodyGeo, laceGeo, stitchGeo, blockGeo, blockMat, lineGeo, lineMat] };
  }, []);

  useEffect(() => () => parts.dispose.forEach((d) => d.dispose()), [parts]);

  useFrame(() => {
    const { group, ball, block, line } = parts;
    const on = kick.phase !== 'off';
    group.visible = on;
    if (!on) return;
    const g = groundAt(kick.spot.x, kick.spot.z);
    block.position.set(kick.spot.x, g + 0.025, kick.spot.z);
    const lining = kick.phase === 'aim' || kick.phase === 'meter';
    line.visible = lining;
    if (lining) {
      line.position.set(kick.spot.x, g + 0.03, kick.spot.z);
      line.rotation.set(0, aimHeading(), 0);
    }
    const b = kick.ball;
    if (b) {
      // tumbling end over end about the axis across its flight
      ball.position.set(b.x, b.y, b.z);
      const heading = Math.atan2(-b.vx, -b.vz);
      ball.rotation.set(-b.spin, heading, 0, 'YXZ');
    } else {
      // held up on the block, tipped back a little, laces to the posts
      ball.position.set(kick.spot.x, g + 0.05 + 0.13, kick.spot.z);
      ball.rotation.set(Math.PI / 2 - 0.2, aimHeading(), 0, 'YXZ');
    }
  });

  return <primitive object={parts.group} />;
}
