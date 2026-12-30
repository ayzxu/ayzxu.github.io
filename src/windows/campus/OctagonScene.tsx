/* OctagonScene — the cage on the lawn in front of the College of Fine Arts (octagon.ts says where), what stands over it, and
   everybody round it when there's a fight.

   The octagon and the claw are always there: five things to draw, and nothing to be done about them unless you're near enough to
   see. The stands, the floor and the lights come with a fight, and go with it. */

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { boardTexture, crowdUniforms, fansMaterial, FLASH_FRAG, FLASH_VERT, PAPER_FRAG, PAPER_VERT, rng, stepsMaterial } from './bowl';
import type { Lighting } from './graphics';
import { drawnAt } from './keepUp';
import { CAGE, toCage, unseen } from './octagon';
import { claw, clawMaterial, clawUniforms, RIG, screenFaces } from './octagonClaw';
import { drawScreen, saying, SCREEN } from './octagonScreens';
import { bodyMaterial, canvasFloor, canvasPaint, fenceWire, floorMaterial, skirtPrints, stageBody, stageUniforms, wireMaterial } from './octagonStage';
import { BACK, beamMaterial, beams, boardOf, camerasIn, crowdIn, deskPeople, floorAndDesk, FRONT, seats, SIDES, standOn, tape, tiers } from './octagonStands';
import { house } from './octagonHouse';
import { fight, subscribeFight } from './octagonState';
import { GATE } from './octagonVenue';
import { stands } from './stands';

type Props = { light: React.RefObject<Lighting>; modern: boolean; /** 0 … 1: how much of a crowd there's room for */ full: number; /** reduced motion: nothing flickers, or runs */ still: boolean };

/** Further off than this and there's nothing about it that needs seeing to (m) */
const FAR = 260;

export function Octagon(props: Props) {
  const on = useSyncExternalStore(subscribeFight, () => fight.on);
  const soon = useSyncExternalStore(subscribeFight, () => fight.near);
  return (
    <group position={[CAGE.x, CAGE.y, CAGE.z]} rotation-y={CAGE.yaw}>
      <Always {...props} />
      {/* (there before it's wanted, and not to be seen: warmUp.ts gets it ready, a bit at a time) */}
      {(on || soon) && (
        <group visible={on}>
          <Night {...props} />
        </group>
      )}
    </group>
  );
}

function Always({ light, modern, still }: Props) {
  const kit = useMemo(() => {
    const own = stageUniforms();
    const over = clawUniforms();
    const [paint, print] = [canvasPaint(), skirtPrints()];
    const picture = document.createElement('canvas');
    [picture.width, picture.height] = SCREEN;
    const shown = new THREE.CanvasTexture(picture);
    shown.colorSpace = THREE.SRGBColorSpace;
    shown.flipY = false;
    shown.anisotropy = 4;
    const faces = new THREE.MeshBasicMaterial({ map: shown });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = shadow;
      o.receiveShadow = true;
      return o;
    };
    const floor = mesh(canvasFloor(), floorMaterial(own, paint), false);
    const body = mesh(stageBody().geometry(), bodyMaterial(own, print), true);
    const wire = mesh(fenceWire(), wireMaterial(own), false);
    wire.userData.noAO = true;
    wire.renderOrder = 2;
    const arms = mesh(claw().geometry(), clawMaterial(over), true);
    const screens = mesh(screenFaces(), faces, false);
    const all = [floor, body, wire, arms, screens];
    return {
      own,
      over,
      picture: picture.getContext('2d')!,
      shown,
      faces,
      all,
      dispose() {
        for (const o of all) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
        for (const t of [paint, print, shown]) t.dispose();
      },
    };
  }, []);
  useEffect(() => () => kit.dispose(), [kit]);
  const state = useRef({ said: '', looked: 0, t: 0 });

  useFrame(({ camera }, delta) => {
    const s = state.current;
    if (!fight.on && Math.hypot(camera.position.x - CAGE.x, camera.position.z - CAGE.z) > FAR && s.said) return;
    const dt = Math.min(delta, 0.05);
    const { own, over } = kit;
    const night = modern ? (light.current?.night ?? 0) : 0;
    s.t += dt;
    // (its own lights are on before it's dark: whenever the sun's low enough for there to be long shadows over it)
    const low = modern ? THREE.MathUtils.smoothstep(0.5 - (light.current?.light.y ?? 1), 0, 0.32) * (1 - night) : 0;
    if (!still) own.uT.value = over.uT.value = s.t;
    own.uGlow.value = over.uGlow.value = Math.max(night, 0.5 * low);
    // (a little of its own on a fight night: it's the floodlight over it that lights it, and them, CampusScene.tsx. Before it's dark
    // that isn't on, so there's more)
    own.uLit.value += ((fight.on ? 0.04 * (1 - night) + 0.3 * low : 0.24 * night) - own.uLit.value) * Math.min(1, dt * 4);
    over.uUp.value = 0.3 * night;
    over.uRun.value += ((fight.on && !still ? 1 : 0) - over.uRun.value) * Math.min(1, dt * 2);
    for (let k = 0; k < 8; k++) own.uUnseen.value[k + 1] = unseen[k];
    // (the lamp's on the two of them, and goes with them)
    const [p, q] = fight.fighters;
    const spot = own.uSpot.value;
    if (fight.on && p && q) {
      const k = Math.min(1, dt * 3);
      spot.x += ((p.x + q.x) / 2 - spot.x) * k;
      spot.y += ((p.z + q.z) / 2 - spot.y) * k;
    }
    spot.z = house.dark;
    // the gates: yours stands open for anybody who likes to go in, till there's a fight; and both of them for the walk in, and at the end
    const wide = fight.on && (fight.phase === 'walkout' || fight.phase === 'result');
    const to = (now: number, open: boolean) => now + ((open ? GATE.open : 0) - now) * Math.min(1, dt * 3.5);
    own.uOpen.value.set(to(own.uOpen.value.x, !fight.on || wide), to(own.uOpen.value.y, wide));
    // the screens, a few times a second at the most
    s.looked -= dt;
    if (s.looked <= 0 || !s.said) {
      s.looked = 0.2;
      const said = saying();
      if (said !== s.said) {
        s.said = said;
        drawScreen(kit.picture, said);
        kit.shown.needsUpdate = true;
      }
    }
    kit.faces.color.setScalar(modern ? 0.92 - 0.1 * night : 1);
  });

  return (
    <>
      {kit.all.map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
    </>
  );
}

const WORDS = ['FIGHT NIGHT', 'andyxu.dev', 'CARNEGIE MELLON', 'MY HEART IS IN THE WORK', 'SCHENLEY PARK'];

function Night({ light, modern, full, still }: Props) {
  const kit = useMemo(() => {
    const rand = rng(23);
    const root = new THREE.Group();
    const own = crowdUniforms();
    const steps = stepsMaterial(own);
    const cloth = fansMaterial(own);
    const says = boardTexture(WORDS, ['#c41230', '#f4f4f2', '#1b3a78', '#7a0b1e', '#13203f']);
    const lit = new THREE.MeshBasicMaterial({ map: says, side: THREE.DoubleSide });
    const flash = new THREE.ShaderMaterial({ vertexShader: FLASH_VERT, fragmentShader: FLASH_FRAG, uniforms: own, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const ball = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 26);
    let people = 0;
    const sides = SIDES.map((k) => {
      const s = standOn(k);
      const side = new THREE.Group();
      side.position.y = s.y;
      const at = seats(s, 0.56 / Math.max(0.4, full), rand);
      people += at.length;
      const tier = new THREE.Mesh(tiers(s), steps);
      tier.receiveShadow = tier.castShadow = true;
      const crowd = crowdIn(at, rand, cloth);
      const board = new THREE.Mesh(boardOf(s), lit);
      // (they're lit from inside: no creases. And seen from behind as they are, they came out as one long black one, right across
      // anybody stood in front of it)
      board.userData.noAO = true;
      const pops = new THREE.Points(camerasIn(at, 46, rand), flash);
      pops.frustumCulled = false;
      pops.userData.noAO = true;
      side.add(tier, crowd, board, pops);
      root.add(side);
      return { side, way: s.way, high: s.y + 5, pops };
    });
    const floor = new THREE.Mesh(floorAndDesk(), steps);
    floor.receiveShadow = true;
    const press = crowdIn(deskPeople(rand), rand, cloth);
    press.geometry.boundingSphere = ball;
    const bits = new THREE.Mesh(tape(Math.round(700 * Math.max(0.5, full)), rand), new THREE.ShaderMaterial({ vertexShader: PAPER_VERT, fragmentShader: PAPER_FRAG, uniforms: own, side: THREE.DoubleSide }));
    bits.frustumCulled = false;
    const uBeam = { value: 0 };
    const beam = new THREE.Mesh(beams(RIG.y - 0.5, RIG.r - 0.2), beamMaterial(uBeam));
    beam.userData.noAO = true;
    beam.renderOrder = 4;
    root.add(floor, press, bits, beam);
    return {
      root,
      own,
      says,
      lit,
      sides,
      bits,
      beam,
      uBeam,
      people,
      dispose() {
        root.traverse((o) => {
          const q = o as THREE.Mesh;
          q.geometry?.dispose();
          if (q.material) (q.material as THREE.Material).dispose();
        });
        says.dispose();
      },
    };
  }, [full]);
  useEffect(() => () => kit.dispose(), [kit]);
  const clock = useRef(0);
  const look = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, size, viewport }, delta) => {
    if (!fight.on) return;
    const { own, sides, bits, says, lit, beam, uBeam } = kit;
    camera.getWorldDirection(look);
    const [cx, cz] = toCage(camera.position.x, camera.position.z);
    const [lx, lz] = toCage(CAGE.x + look.x, CAGE.z + look.z);
    for (const s of sides) {
      const out = cx * s.way[0] + cz * s.way[1];
      const to = lx * s.way[0] + lz * s.way[1];
      // whichever's behind the camera isn't drawn; nor is one it's in, or looking through the back of from low down
      const behind = to < -0.35 && out < FRONT + 0.5;
      const through = to < -0.15 && out >= FRONT - 0.4 && camera.position.y - CAGE.y < s.high + (out - BACK) * 0.35;
      s.side.visible = !behind && !through;
      s.pops.visible = !still;
    }
    // (their own time, whatever the fight's is)
    clock.current += Math.min(delta, 0.05);
    own.uT.value = clock.current;
    const { joy, woe } = stands;
    own.uFeel.value.set(joy.us, joy.them, woe.us, woe.them);
    own.uAll.value.set(stands.tense, stands.chant, stands.jeer);
    own.uFlash.value = Math.min(1, stands.flash);
    own.uGo.value = Math.min(1, joy.us + 0.5 * stands.chant);
    own.uTape.value = stands.tape;
    own.uHigh.value = size.height * viewport.dpr * drawnAt.scale;
    bits.visible = stands.tape >= 0;
    const night = modern ? (light.current?.night ?? 0) : 0;
    // (the house lights are down: octagonHouse.ts. Everybody watching's only just to be made out)
    const dark = house.dark;
    own.uLit.value = (0.02 + 0.06 * night) * (1 - 0.7 * dark);
    own.uDim.value = 1 - 0.86 * dark;
    own.uDay.value = (1 - 0.35 * night) * (1 - 0.5 * dark);
    says.offset.x = still ? 0 : clock.current * 0.012;
    // (at night they're about the brightest thing there is: any more, and they're a glare behind whoever's fighting)
    lit.color.setScalar((0.85 - 0.5 * night) * (1 - 0.45 * dark));
    uBeam.value = Math.max(night * 0.3, dark * 0.55);
    beam.visible = uBeam.value > 0.02;
  });

  return <primitive object={kit.root} />;
}
