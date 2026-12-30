/* The house lights (octagonHouse.ts), the light off what lands (octagonSparks.ts), and what's shouted about (octagonCalls.ts). */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { shoutOf } from '../octagonCalls';
import { house, houseLights, stepHouse } from '../octagonHouse';
import { Sparks } from '../octagonSparks';
import { fight } from '../octagonState';

afterEach(() => {
  fight.on = false;
  house.dark = 0;
});

describe('the house lights', () => {
  it('go down for a fight, and come back up after it; and never in black and white', () => {
    fight.on = true;
    for (let i = 0; i < 240; i++) stepHouse(1 / 60, true);
    expect(house.dark).toBe(1);
    fight.on = false;
    stepHouse(1 / 60, true);
    expect(house.dark).toBeLessThan(1);
    for (let i = 0; i < 600; i++) stepHouse(1 / 60, true);
    expect(house.dark).toBe(0);
    fight.on = true;
    for (let i = 0; i < 240; i++) stepHouse(1 / 60, false);
    expect(house.dark).toBe(0);
  });
  it('leave everything alone when they are up, and with them down it is dark past the cage, whatever time it is', () => {
    const sun = new THREE.DirectionalLight('#ffd9a0', 1.2);
    sun.position.set(300, 500, 100);
    const hemi = new THREE.HemisphereLight('#bcd4ff', '#6a7a4a', 1.4);
    const fog = new THREE.Fog('#cfe0ff', 300, 2000);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(-60, 30, 190);
    const gl = { toneMappingExposure: 1.3 } as THREE.WebGLRenderer;
    const all = { sun, hemi, fog, gl, scene, camera, focus: new THREE.Vector3(), bright: 1 };
    houseLights(all);
    expect([sun.intensity, hemi.intensity, fog.far]).toEqual([1.2, 1.4, 2000]);
    house.dark = 1;
    houseLights(all);
    expect(fog.far).toBeLessThan(60);
    expect(fog.color.getHex()).toBeLessThan(0x101010);
    expect(hemi.intensity).toBeLessThan(0.6);
    expect(sun.intensity).toBeGreaterThan(2);
    // (from over them)
    expect(sun.position.clone().normalize().y).toBeGreaterThan(0.8);
  });
});

describe('the light off one that lands', () => {
  it('is more of it the harder it was, next to nothing off a guard, and all gone inside a second', () => {
    const s = new Sparks();
    s.hit(0, 1.6, 0, 1, 0, 0, 0.2);
    const light = s.live;
    s.clear();
    s.hit(0, 1.6, 0, 1, 0, 0, 1);
    const heavy = s.live;
    s.clear();
    s.hit(0, 1.6, 0, 1, 0, 0, 0.5, true);
    const stopped = s.live;
    expect(heavy).toBeGreaterThan(light);
    expect(stopped).toBeLessThan(light + 4);
    s.hit(0, 1.6, 0, 1, 0, 0, 1);
    for (let i = 0; i < 60; i++) s.step(1 / 60, 800);
    expect(s.live).toBe(0);
    expect(s.root.children[0].visible).toBe(false);
    s.dispose();
  });
});

describe('what is shouted', () => {
  it('is only ever the big things, and says whose good news it is', () => {
    const e = { at: 0, by: 0 as const, on: 1 as const };
    expect(shoutOf({ ...e, kind: 'land', landed: 'clean', power: 0.3 })).toBeNull();
    expect(shoutOf({ ...e, kind: 'throw' })).toBeNull();
    expect(shoutOf({ ...e, kind: 'rocked' })?.tone).toBe('good');
    expect(shoutOf({ ...e, kind: 'rocked', by: 1, on: 0 })?.tone).toBe('bad');
    expect(shoutOf({ ...e, kind: 'down', by: 1, on: 0 })?.text).toBe('Knockdown!');
    expect(shoutOf({ ...e, kind: 'land', landed: 'clean', counter: true, power: 0.7 })?.text).toBe('Counter!');
    expect(shoutOf({ ...e, kind: 'land', landed: 'slipped', by: 1, on: 0 })?.tone).toBe('good');
  });
});
