/* OctagonCast — the two of them, and the referee, drawn as the fight has them (octagonState.ts).

   They're the same figures as everybody on campus (humans.ts), stripped to fight (octagonStrip.ts), on rigs of their own hung in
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
import { BREAK } from './octagonGame';
import { Gloves } from './octagonGloves';
import { Official } from './octagonOfficial';
import { smooth } from './octagonPose';
import { fight, since, subscribeFight } from './octagonState';
import { stripped } from './octagonStrip';
import { Tape } from './octagonTape';
import { buildRunner, fitRig, poseFigure, sizeOf, type FigureRest, type Rig } from './runner';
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

type One = { rig: Rig; rest: FigureRest; model: number; size: number };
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

type Made = {
  stools: THREE.InstancedMesh;
  human: HumanCrowd;
  gloves: Gloves;
  actors: [Actor, Actor];
  official: Official;
  ones: One[];
  tape: Tape;
  dispose: () => void;
};

const IN_CAGE = new THREE.Matrix4();
const AT = new THREE.Matrix4();

function make(people: HumanSet, looks: [FighterLook, FighterLook]): Made {
  const find = (name: string, sex: 'male' | 'female') => people.models.find((m) => m.name === name && m.sex === sex) ?? people.models.find((m) => m.sex === sex)!;
  const spliced: THREE.BufferGeometry[] = [];
  const models: HumanModel[] = [];
  const bodyOf = (body: HumanModel, hair: [string, 'male' | 'female']) => {
    const donor = find(...hair);
    const g = donor.name === body.name && donor.sex === body.sex ? body.lods[0] : withHair(body, donor);
    if (g !== body.lods[0]) spliced.push(g);
    return models.push({ ...body, lods: [g] }) - 1;
  };
  const which = looks.map((l) => bodyOf(stripped(find(l.build === 'm' ? 'tee-jeans' : 'sport', l.build === 'm' ? 'male' : 'female')), l.hair));
  which.push(bodyOf(find('polo-cargo', 'male'), ['white-tee', 'male']));
  const human = new HumanCrowd({ models, atlas: people.atlas }, 3);
  const ones = which.map((model): One => {
    const rig = buildRunner();
    const rest = fitRig(rig, models[model].skeleton);
    for (const o of [...rig.pack, ...rig.straps, rig.jet, rig.racket, ...rig.wings]) o.visible = false;
    // (measured the usual way, before octagonBody.ts has it)
    return { rig, rest, model, size: sizeOf(rig) };
  });
  const gloves = new Gloves(2);
  looks.forEach((l, i) => {
    const skin = new THREE.Color(l.skin);
    human.colours(i, skin, new THREE.Color(l.hairColour), new THREE.Color(l.trunks), new THREE.Color(l.trunks), l.heavy, fightKit(l.build, l.trunks, l.trim));
    gloves.colour(i, skin.clone().multiplyScalar(0.9), new THREE.Color(l.gloves));
  });
  human.colours(2, new THREE.Color('#d9a684'), new THREE.Color('#3a3a3e'), new THREE.Color('#0d0e11'), new THREE.Color('#15161a'), 0.35);
  const actors: [Actor, Actor] = [new Actor(ones[0].rig, ones[0].rest, 0.37), new Actor(ones[1].rig, ones[1].rest, 1.81)];
  const official = new Official(ones[2].rig, ones[2].rest);
  const sat = stools();
  return {
    human,
    stools: sat,
    gloves,
    actors,
    official,
    ones,
    tape: new Tape(() => [human.jointsOf(0), human.jointsOf(1), human.jointsOf(2), gloves.at]),
    dispose: () => {
      human.dispose();
      gloves.dispose();
      sat.geometry.dispose();
      (sat.material as THREE.Material).dispose();
      sat.dispose();
      for (const o of ones) o.rig.dispose();
      for (const g of spliced) g.dispose();
    },
  };
}

export function OctagonCast({ closet }: { closet: Closet; still: boolean }) {
  const on = useSyncExternalStore(subscribeFight, () => fight.on);
  const foe = useSyncExternalStore(subscribeFight, () => fight.foe);
  const [people, setPeople] = useState<HumanSet | null>(null);
  useEffect(() => {
    let live = true;
    if (on) void loadHumans().then((set) => live && set && setPeople(set));
    return () => {
      live = false;
    };
  }, [on]);
  return on && people ? <Cast key={`${foe} ${closet.skin} ${closet.hair} ${closet.hairColour} ${FITS[closet.fit].build}`} people={people} closet={closet} foe={foe} /> : null;
}

function Cast({ people, closet, foe }: { people: HumanSet; closet: Closet; foe: number }) {
  const [group, setGroup] = useState<Made | null>(null);
  useEffect(() => {
    const you = yourLook(closet);
    const them = CARD[foe];
    const made = make(people, [you, them.looks?.[you.build] ?? them.look]);
    setGroup(made);
    return () => {
      seen.on = false;
      made.dispose();
    };
    // (remounted for anybody else: see its key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people]);

  useFrame((_, delta) => {
    if (!group || !fight.on) return;
    stepCast(group, stepOf(delta));
  }, -2.5);

  if (!group) return null;
  return (
    <>
      {group.human.meshes.flat().map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      <primitive object={group.gloves.root} />
      <primitive object={group.stools} />
    </>
  );
}

let last = 0;
let clock = -1;

/** Everybody on by dt, and where they all are by then */
function stepCast(g: Made, dt: number) {
  const { actors, ones, human, gloves, tape, official } = g;
  // (a fight begun again: nobody's come from anywhere)
  const again = fight.clock < clock - 0.01 || !seen.on;
  clock = fight.clock;
  if (again) {
    for (const a of actors) a.reset();
    official.reset();
    tape.clear();
    last = fight.said;
  }
  IN_CAGE.makeRotationY(CAGE.yaw).setPosition(CAGE.x, CAGE.y, CAGE.z);
  const back = fight.replay.on && tape.show(fight.replay.at);
  if (!back) {
    const { now, fresh } = since(last);
    last = now;
    for (const e of fresh) actors[e.on].feel(e, actors[e.by]);
    drawPair(actors, dt);
    official.step(fight.ref, dt, actors);
    ones.forEach((o, i) => {
      // (the rig's in the cage; what's drawn's in the world)
      o.rig.root.updateMatrix();
      o.rig.root.matrix.premultiply(IN_CAGE);
      o.rig.root.matrixAutoUpdate = false;
      o.rig.root.updateMatrixWorld(true);
      poseFigure(o.rig, o.rest, human, i);
      if (i < 2) gloves.put(i, o.rig, o.rest.fore, o.size);
    });
    tape.keep();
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
  ones.forEach((o, i) => human.draw(o.model, 0, i));
  human.end();
  gloves.show();
  seen.on = true;
}
