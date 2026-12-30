/* OctagonCast — the two of them, and the referee, drawn as the fight has them (octagonState.ts).

   They've bodies of their own (octagonSkin.ts), with anybody on campus's hair; the referee's one of those (humans.ts). They're on rigs hung in
   the cage: octagonActor.ts says what each of them's doing with their body, octagonOfficial.ts what the referee is. What's drawn is kept as
   it goes (octagonTape.ts), to be seen again at the end. */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FITS, HAIRS, type Closet } from './closet';
import { HumanCrowd, loadHumans, withHair, type HumanModel, type HumanSet } from './humans';
import { fightKit } from './kits';
import { CAGE } from './octagon';
import { Actor, drawPair } from './octagonActor';
import type { FighterLook } from './octagonCard';
import { CARD } from './octagonCard';
import { drawn, seen } from './octagonDrawn';
import { drill } from './octagonDrill';
import { BREAK, PACE } from './octagonGame';
import { Gloves } from './octagonGloves';
import { Official } from './octagonOfficial';
import { smooth } from './octagonPose';
import { fight, since, subscribeFight } from './octagonState';
import { FIGHT_LOOK, fringeUp, HIPS, loadFighters, PLAIN_LOOK, woundTexels } from './octagonSkin';
import { Sparks } from './octagonSparks';
import { Spray } from './octagonSpray';
import { Tape } from './octagonTape';
import { Wounds } from './octagonWounds';
import { buildRunner, fitRig, HIP_Y, poseFigure, sizeOf, type FigureRest, type Rig } from './runner';
import { stepOf } from './sim';

/** You, in the red corner */
const yourLook = (c: Closet): FighterLook => ({
  skin: c.skin,
  hair: [HAIRS[c.hair].model, HAIRS[c.hair].build === 'm' ? 'male' : 'female'],
  hairColour: c.hairColour,
  trunks: '#b3122b',
  trim: '#f4f1ea',
  gloves: '#b3122b',
  build: FITS[c.fit].build,
  heavy: 0.12,
});

type One = { rig: Rig; rest: FigureRest; size: number };
/** Something to sit on between rounds: one each, slid in through the gate as they get there, and out again */
function stools(): THREE.InstancedMesh {
  const seat = new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20).translate(0, 0.44, 0);
  const legs = [0, 1, 2, 3].map((i) => new THREE.CylinderGeometry(0.014, 0.014, 0.44, 8).rotateX(0.13).translate(0, 0.21, 0.13).rotateY((i * Math.PI) / 2 + 0.785));
  const g = mergeGeometries([seat, ...legs])!;
  [seat, ...legs].forEach((q) => q.dispose());
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#23262e', roughness: 0.5 }), 2);
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  m.visible = false;
  return m;
}
const AWAY = 1.6;

type Bodies = NonNullable<Awaited<ReturnType<typeof loadFighters>>>;
type Made = {
  stools: THREE.InstancedMesh;
  /** the two of them, and the referee */
  human: HumanCrowd;
  third: HumanCrowd;
  gloves: Gloves;
  /** what's been done to each of them, where that's kept to be drawn; and what's come off them */
  hurt: [Wounds, Wounds];
  marks: Float32Array[];
  spray: Spray;
  /** the light off whatever lands */
  sparks: Sparks;
  actors: [Actor, Actor];
  official: Official;
  ones: One[];
  tape: Tape;
  dispose: () => void;
};

const IN_CAGE = new THREE.Matrix4();
const AT = new THREE.Matrix4();

/** A moment for everything else there is to be done: all of this in one go was a fifth of a second of nothing moving */
const breath = () => new Promise<void>((r) => setTimeout(r));

async function make(people: HumanSet, bodies: Bodies | null, looks: [FighterLook, FighterLook]): Promise<Made> {
  const find = (name: string, sex: 'male' | 'female') => people.models.find((m) => m.name === name && m.sex === sex) ?? people.models.find((m) => m.sex === sex)!;
  const haired: HumanModel[] = [];
  for (const [body, donor] of [...looks.map((l) => [bodies?.[l.build] ?? find(l.build === 'm' ? 'tee-jeans' : 'sport', l.build === 'm' ? 'male' : 'female'), find(...l.hair)] as const), [find('polo-cargo', 'male'), find('white-tee', 'male')] as const]) {
    const lods = [withHair(body, donor)];
    if (haired.length < 2) fringeUp(lods[0], { y: body.skeleton.neck[1] + 0.1, z: body.sex === 'male' ? 0.174 : 0.134 });
    haired.push({ ...body, lods });
    await breath();
  }
  const spliced = haired.map((m) => m.lods[0]);
  const human = new HumanCrowd({ models: haired.slice(0, 2), atlas: people.atlas }, 2, false, bodies ? FIGHT_LOOK : PLAIN_LOOK);
  const third = new HumanCrowd({ models: haired.slice(2), atlas: people.atlas }, 1);
  const ones: One[] = [];
  for (const body of haired) {
    await breath();
    const rig = buildRunner();
    const rest = fitRig(rig, body.skeleton);
    for (const o of [...rig.pack, ...rig.straps, rig.jet, rig.racket, ...rig.wings]) o.visible = false;
    // (measured the usual way, before octagonBody.ts has it)
    ones.push({ rig, rest, size: sizeOf(rig) });
  }
  await breath();
  const gloves = new Gloves(2);
  looks.forEach((l, i) => {
    const skin = new THREE.Color(l.skin);
    human.colours(i, skin, new THREE.Color(l.hairColour), new THREE.Color(l.trunks), new THREE.Color(l.trunks), l.heavy, bodies ? fightKit(l.build, l.trunks, l.trim) : null);
    gloves.colour(i, skin.clone().multiplyScalar(0.9), new THREE.Color(l.gloves));
  });
  third.colours(0, new THREE.Color('#d9a684'), new THREE.Color('#3a3a3e'), new THREE.Color('#0d0e11'), new THREE.Color('#15161a'), 0.35);
  const actors: [Actor, Actor] = [new Actor(ones[0].rig, ones[0].rest, 0.37), new Actor(ones[1].rig, ones[1].rest, 1.81)];
  const official = new Official(ones[2].rig, ones[2].rest);
  const sat = stools();
  const spray = new Spray();
  const sparks = new Sparks();
  return {
    human,
    third,
    stools: sat,
    gloves,
    hurt: [new Wounds(), new Wounds()],
    marks: [woundTexels(human, 0), woundTexels(human, 1)],
    spray,
    sparks,
    actors,
    official,
    ones,
    tape: new Tape(() => [human.jointsOf(0), human.texelsOf(0, 0, 3), human.jointsOf(1), human.texelsOf(1, 0, 3), third.jointsOf(0), gloves.at]),
    dispose: () => {
      human.dispose();
      third.dispose();
      gloves.dispose();
      spray.dispose();
      sparks.dispose();
      sat.geometry.dispose();
      (sat.material as THREE.Material).dispose();
      sat.dispose();
      for (const o of ones) o.rig.dispose();
      for (const g of spliced) g.dispose();
    },
  };
}

export function OctagonCast({ closet, still: quiet }: { closet: Closet; still: boolean }) {
  // (or about to be: they're got ready as you walk up)
  const on = useSyncExternalStore(subscribeFight, () => fight.on || fight.near);
  const foe = useSyncExternalStore(subscribeFight, () => fight.foe);
  const [people, setPeople] = useState<[HumanSet, Bodies | null] | null>(null);
  useEffect(() => {
    let live = true;
    if (on) void Promise.all([loadHumans(), loadFighters()]).then(([set, bodies]) => live && set && setPeople([set, bodies]));
    return () => {
      live = false;
    };
  }, [on]);
  return on && people ? <Cast key={`${foe} ${closet.skin} ${closet.hair} ${closet.hairColour} ${FITS[closet.fit].build}`} people={people} closet={closet} foe={foe} quiet={quiet} /> : null;
}

function Cast({ people, closet, foe, quiet }: { people: [HumanSet, Bodies | null]; closet: Closet; foe: number; quiet: boolean }) {
  const [group, setGroup] = useState<Made | null>(null);
  useEffect(() => {
    const you = yourLook(closet);
    const them = CARD[foe];
    let live = true;
    let made: Made | null = null;
    void make(...people, [you, them.looks?.[you.build] ?? them.look]).then((m) => {
      made = m;
      if (!live) m.dispose();
      else setGroup(m);
    });
    return () => {
      live = false;
      seen.on = false;
      made?.dispose();
    };
    // (remounted for anybody else: see its key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people]);

  still = quiet;
  useFrame(({ gl, size, viewport }, delta) => {
    if (!group) return;
    if (!fight.on) {
      if (seen.on || group.gloves.root.visible) away(group);
      return;
    }
    const dt = stepOf(delta) * PACE;
    stepCast(group, dt);
    group.spray.step(dt, size.height * viewport.dpr, gl.toneMappingExposure);
    group.sparks.step(dt, size.height * viewport.dpr);
  }, -2.5);

  if (!group) return null;
  return (
    <>
      {[...group.human.meshes.flat(), ...group.third.meshes.flat()].map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      <primitive object={group.gloves.root} />
      <primitive object={group.stools} />
      <group position={[CAGE.x, CAGE.y, CAGE.z]} rotation-y={CAGE.yaw}>
        <primitive object={group.spray.root} />
        <primitive object={group.sparks.root} />
      </group>
    </>
  );
}

let last = 0;
let clock = -1;
let dripping = 0;
let begun = -1;
/** The last one that landed hard: when (the fight's clock), where, and which way it was going */
let told: { at: number; x: number; y: number; z: number; dx: number; dy: number; dz: number } | null = null;
let again1 = Infinity;
/** reduced motion: nothing flashes */
let still = false;

/** Nobody there: not begun yet, or it's over */
function away({ human, third, gloves, stools, spray, sparks }: Made) {
  for (const c of [human, third]) {
    c.begin();
    c.end();
  }
  gloves.root.visible = stools.visible = spray.root.visible = sparks.root.visible = false;
  seen.on = false;
}

/** Everybody on by dt, and where they all are by then */
function stepCast(g: Made, dt: number) {
  const { actors, ones, human, third, gloves, tape, official } = g;
  // (a fight begun again: nobody's come from anywhere)
  const again = fight.clock < clock - 0.01 || !seen.on;
  clock = fight.clock;
  if (begun !== fight.begun) {
    begun = fight.begun;
    if (!again) {
      for (const a of actors) a.reset();
      official.reset();
    }
  }
  if (again) {
    for (const a of actors) a.reset();
    for (const w of g.hurt) w.reset();
    g.spray.clear();
    g.sparks.clear();
    told = null;
    dripping = 0;
    official.reset();
    tape.clear();
    last = fight.said;
  }
  IN_CAGE.makeRotationY(CAGE.yaw).setPosition(CAGE.x, CAGE.y, CAGE.z);
  const back = fight.replay.on && tape.show(fight.replay.at);
  // (seen again, it lands again)
  if (back && told && !still && again1 < told.at && fight.replay.at >= told.at && fight.replay.at - told.at < 0.2) g.sparks.hit(told.x, told.y, told.z, told.dx, told.dy, told.dz, 1);
  again1 = back ? fight.replay.at : Infinity;
  if (!back) {
    const { now, fresh } = since(last);
    last = now;
    for (const e of fresh) {
      actors[e.on].feel(e, actors[e.by]);
      // (the light off it: where it landed, or on the gloves that stopped it)
      if (e.kind === 'land' && !still && (e.landed === 'clean' || e.landed === 'blocked' || e.landed === 'checked')) {
        const p = e.landed !== 'clean' || e.zone === 'leg' ? null : e.zone === 'head' ? drawn[e.on].head : drawn[e.on].chest;
        const [x, y, z] = p ? [p[0], p[1], p[2]] : [e.x ?? 0, e.y ?? 1, e.z ?? 0];
        g.sparks.hit(x, y, z, e.dx ?? 0, e.dy ?? 0, e.dz ?? 0, e.power ?? 0.3, e.landed !== 'clean');
        // (the last big one: it's what the end's shown again for)
        if (e.landed === 'clean' && (e.power ?? 0) > 0.3) told = { at: e.at, x, y, z, dx: e.dx ?? 0, dy: e.dy ?? 0, dz: e.dz ?? 0 };
      }
      if (drill.on) continue;
      const open = g.hurt[e.on].hit(e, fight.fighters[e.by], fight.fighters[e.on]);
      if (e.kind !== 'land' || e.landed !== 'clean' || e.zone === 'leg') continue;
      const at = e.zone === 'head' ? drawn[e.on].head : drawn[e.on].chest;
      g.spray.burst(at[0], at[1], at[2], e.dx ?? 0, e.dy ?? 0, e.dz ?? 0, (e.power ?? 0.3) * (e.zone === 'head' ? 1 : 0.6), g.hurt[e.on].get('sweat'), e.zone === 'head' ? open : 0);
    }
    // (and what's running drips, a spot at a time)
    dripping += dt;
    if (dripping > 0.55 && (fight.phase === 'fight' || fight.phase === 'count')) {
      dripping = 0;
      g.hurt.forEach((w, i) => {
        if (Math.random() < (w.bleeding() - 0.35) * 0.8) g.spray.drip(drawn[i].head[0], drawn[i].head[1] - 0.14, drawn[i].head[2]);
      });
    }
    g.hurt.forEach((w, i) => w.step(fight.fighters[i], fight.phase, dt));
    drawPair(actors, dt);
    official.step(fight.ref, dt, actors);
    ones.forEach((o, i) => {
      // (the rig's in the cage; what's drawn's in the world)
      o.rig.root.updateMatrix();
      o.rig.root.matrix.premultiply(IN_CAGE);
      o.rig.root.matrixAutoUpdate = false;
      o.rig.root.updateMatrixWorld(true);
      if (i === 2) {
        poseFigure(o.rig, o.rest, third, 0);
        return;
      }
      poseFigure(o.rig, o.rest, human, i);
      human.joint(i, HIPS, o.rig.pelvis.matrixWorld, 0, HIP_Y, 0);
      gloves.put(i, o.rig, o.rest.fore, o.size);
    });
    tape.keep();
    g.marks.forEach((m, i) => m.set(g.hurt[i].shown));
    actors.forEach((a, i) => a.body.show(drawn[i], !!a.doll));
  }
  // (there when they are, and gone before the horn)
  const { phase, t } = fight;
  const here = phase === 'corner' ? smooth(0.35, 0.9, t) * (1 - smooth(BREAK - 0.7, BREAK - 0.2, t)) : 0;
  g.stools.visible = here > 0.01;
  if (here > 0.01) {
    actors.forEach((a, i) => {
      const x = (i ? 1 : -1) * (Math.max(3.2, Math.abs(a.body.hips.x)) + AWAY * (1 - here));
      g.stools.setMatrixAt(i, AT.makeTranslation(x, 0, a.body.hips.z).premultiply(IN_CAGE));
    });
    g.stools.instanceMatrix.needsUpdate = true;
  }
  human.begin();
  human.draw(0, 0, 0);
  human.draw(1, 0, 1);
  human.end();
  third.begin();
  third.draw(0, 0, 0);
  third.end();
  gloves.show();
  gloves.root.visible = g.spray.root.visible = g.sparks.root.visible = true;
  seen.on = true;
}
