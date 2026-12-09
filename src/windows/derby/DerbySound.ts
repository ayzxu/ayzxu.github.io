/* DerbySound — what a race sounds like, made on the spot with Web Audio
   through the campus's synth (audio.ts): every kart's engine where the kart
   is (yours loudest, a blatty square climbing through the gears), your
   tyres squealing in a drift, the hop, the mini-turbo's chime as it charges
   and the whoosh when it fires, the knocks and crashes, and the race's own
   cues: the countdown beeps, GO, a jingle for each lap (brighter for the
   last), the flag, a rocket start, a flooded one, and the pointer's blip
   as it picks you up. The site's mute and volume (the menu bar's) apply. */

import * as THREE from 'three';
import { Synth, level, param, type Voice } from '../campus/audio';
import { sfxQueue } from '../campus/sfx';
import type { Cue, DerbyRace } from './sim';

type Engine = { voice: Voice; osc: OscillatorNode; sub: OscillatorNode; filter: BiquadFilterNode; gear: number };

/** Fraction of top speed where each gear runs out */
const GEARS = [0.24, 0.46, 0.7, 1.05];

export class DerbyAudio {
  readonly synth = new Synth();
  private engines: Engine[];
  private squeal: { voice: Voice; gain: GainNode; band: BiquadFilterNode };
  private wind: { gain: GainNode; band: BiquadFilterNode };
  private cues: GainNode;
  private fwd = new THREE.Vector3();
  private up = new THREE.Vector3();
  private prevTier = 0;

  constructor(racers: number) {
    const { ctx } = this.synth;
    this.engines = Array.from({ length: racers }, () => {
      const voice = this.synth.voice(true, 5);
      const osc = ctx.createOscillator();
      osc.type = 'square';
      const sub = ctx.createOscillator();
      sub.type = 'sawtooth';
      const subGain = ctx.createGain();
      subGain.gain.value = 0.5;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2;
      osc.connect(filter);
      sub.connect(subGain).connect(filter);
      filter.connect(voice.out);
      osc.start();
      sub.start();
      return { voice, osc, sub, filter, gear: 0 };
    });
    {
      const voice = this.synth.voice(true, 4);
      level(voice, 1, this.synth.now);
      const n = this.synth.noiseSource(false, true);
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 2100;
      band.Q.value = 12;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      n.connect(band).connect(gain).connect(voice.out);
      n.start();
      this.squeal = { voice, gain, band };
    }
    {
      const n = this.synth.noiseSource(false, true);
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 300;
      band.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      n.connect(band).connect(gain).connect(this.synth.bed);
      n.start(0, 0.5);
      this.wind = { gain, band };
    }
    this.cues = ctx.createGain();
    this.cues.gain.value = 0.5;
    this.cues.connect(this.synth.master);
  }

  volume(v: number) {
    level(this.synth.master, v * v * 1.4, this.synth.now, 0.05);
  }

  /** A frame: the listener at the camera, every engine where its kart is */
  frame(race: DerbyRace, camera: THREE.Camera) {
    const t = this.synth.now;
    const c = camera.position;
    camera.getWorldDirection(this.fwd);
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this.synth.listen(c.x, c.y, c.z, this.fwd.x, this.fwd.y, this.fwd.z, this.up.x, this.up.y, this.up.z);
    const quiet = race.paused || race.phase === 'title';
    race.racers.forEach((r, k) => {
      const e = this.engines[k];
      const g = r.ride;
      e.voice.at(g.x, g.y + 0.5, g.z);
      const v = Math.abs(g.speed);
      const top = r.top + 7.5;
      const f = Math.min(1.1, v / top);
      // through the gears: the revs climb in each and drop at the change
      let gear = 0;
      while (gear < GEARS.length - 1 && f > GEARS[gear]) gear++;
      const lo = gear ? GEARS[gear - 1] : 0;
      const rpm = (f - lo) / (GEARS[gear] - lo);
      const revving = race.phase === 'countdown' && r === race.player && r.input.throttle > 0;
      const hz = 38 + (revving ? 70 : 0) + rpm * 85 + gear * 9 + (g.boost > 0 ? 18 : 0);
      param(e.osc.frequency, hz, t, 0.04);
      param(e.sub.frequency, hz / 2, t, 0.04);
      param(e.filter.frequency, 380 + rpm * 1400 + (g.boost > 0 ? 900 : 0), t, 0.05);
      const you = r === race.player;
      level(e.voice, quiet ? 0 : (you ? 0.16 : 0.1) * (0.55 + 0.45 * Math.min(1, v / 6 + (revving ? 0.5 : 0))), t, 0.08);
    });
    const p = race.player.ride;
    this.squeal.voice.at(p.x, p.y, p.z);
    const drifting = p.drift !== 0 && !p.airborne && !quiet;
    level(this.squeal.gain, drifting ? 0.08 + 0.04 * p.tier : 0, t, 0.05);
    param(this.squeal.band.frequency, 1800 + p.tier * 260, t, 0.1);
    const v = Math.abs(p.speed);
    level(this.wind.gain, quiet ? 0 : Math.min(0.12, v * v * 0.0002), t, 0.2);
    param(this.wind.band.frequency, 200 + v * 25, t, 0.2);
    // the mini-turbo charging up a tier
    if (p.tier > this.prevTier && p.drift) this.chime(p.tier);
    this.prevTier = p.drift ? p.tier : 0;

    for (const e of sfxQueue.splice(0)) {
      const here = this.synth.place(e.x, e.y, e.z, 6);
      const at = t + 0.01;
      switch (e.kind) {
        case 'hop':
          this.synth.tone(here, at, { type: 'square', f: 420, f2: 720, gain: 0.08, decay: 0.09, filter: 2400 });
          break;
        case 'boost':
          this.synth.burst(here, at, { type: 'bandpass', f: 500, f2: 3200, q: 1.2, gain: 0.5, attack: 0.03, decay: 0.45 });
          break;
        case 'crash':
        case 'carHit':
          this.synth.thud(here, at, 0.6 * Math.min(1.5, e.power + 0.3));
          this.synth.crackle(here, at, 6, 0.08, 800, 3000, 0.2);
          break;
        case 'rideLand':
          this.synth.thud(here, at, 0.25 * Math.min(1.5, e.power), 80, 0.1);
          break;
        case 'treeHit':
        case 'fenceHit':
          this.synth.crackle(here, at, 14, 0.25, 500, 4000, 0.35);
          this.synth.thud(here, at, 0.4);
          break;
        case 'lampHit':
          this.synth.clang(here, at, 340, 0.25, 0.6);
          break;
        case 'treeLand':
        case 'lampLand':
          this.synth.thud(here, at, 0.5, 70, 0.3);
          this.synth.crackle(here, at, 10, 0.3, 300, 2500, 0.25);
          break;
        default:
          break;
      }
      // the panner is thrown away with the sound
      window.setTimeout(() => here.disconnect(), 2000);
    }
  }

  private chime(tier: number) {
    const t = this.synth.now + 0.01;
    const f = [0, 880, 1175, 1568][tier] ?? 1568;
    this.synth.tone(this.cues, t, { type: 'square', f, gain: 0.06, decay: 0.12, filter: 4000 });
    this.synth.tone(this.cues, t + 0.06, { type: 'square', f: f * 1.5, gain: 0.05, decay: 0.14, filter: 4000 });
  }

  /** A note of the race's own music, square and short */
  private note(f: number, at: number, len: number, gain = 0.12, type: OscillatorType = 'square') {
    this.synth.tone(this.cues, this.synth.now + at, { type, f, gain, attack: 0.008, decay: len, filter: 5200 });
  }

  cue(c: Cue) {
    switch (c.kind) {
      case 'count':
        this.note(523, 0, 0.16);
        break;
      case 'go':
        this.note(1047, 0, 0.5, 0.14);
        this.note(523, 0, 0.5, 0.1, 'triangle');
        break;
      case 'lap':
        if (c.final) [659, 784, 988, 1319].forEach((f, k) => this.note(f, k * 0.09, 0.16, 0.12));
        else [523, 659, 784].forEach((f, k) => this.note(f, k * 0.08, 0.14, 0.1));
        break;
      case 'finish': {
        // a little flourish: up, a held top, and a bass under it
        const up = c.place <= 3 ? [523, 659, 784, 1047, 1319] : [392, 466, 523, 587];
        up.forEach((f, k) => this.note(f, k * 0.11, 0.18, 0.12));
        this.note(up[up.length - 1], up.length * 0.11, 0.7, 0.12);
        this.note(131, 0, 1.2, 0.14, 'triangle');
        break;
      }
      case 'rocket':
        this.synth.burst(this.cues, this.synth.now, { type: 'bandpass', f: 400, f2: 4200, q: 1.5, gain: 0.5, attack: 0.02, decay: 0.6 });
        break;
      case 'stall':
        this.note(98, 0, 0.5, 0.18, 'sawtooth');
        break;
      case 'stunt':
        [784, 988, 1175, 1568].forEach((f, k) => this.note(f, k * 0.05, 0.08, 0.08));
        break;
      case 'rescue':
        this.note(1568, 0, 0.05, 0.08);
        this.note(2093, 0.07, 0.08, 0.08);
        break;
      case 'bump': {
        const here = this.synth.place(c.x, c.y, c.z, 5);
        this.synth.thud(here, this.synth.now, 0.35 * c.power + 0.1, 110, 0.12);
        window.setTimeout(() => here.disconnect(), 1500);
        break;
      }
    }
  }

  /** The wrong-way warning, two notes */
  warn() {
    this.note(740, 0, 0.12, 0.08);
    this.note(554, 0.14, 0.16, 0.08);
  }

  close() {
    void this.synth.ctx.close().catch(() => {});
  }
}
