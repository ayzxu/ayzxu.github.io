/* sounds — tiny fire-and-forget audio helpers for System 1 sound effects.
   All playback is best-effort: if the browser blocks or fails to play a clip
   (autoplay policy, unsupported codec), the UI carries on silently. */

import bassoUrl from '../assets/audio/basso.wav';
import clickUrl from '../assets/audio/click.mp3';
import startupDesktopUrl from '../assets/audio/startup-desktop.mp3';
import startupIphoneUrl from '../assets/audio/startup-iphone.mp3';

// Chess clips — filenames denominate the game event they accompany
import chessCaptureUrl from '../assets/audio/chess/capture.mp3';
import chessCastleUrl from '../assets/audio/chess/castle.mp3';
import chessGameEndUrl from '../assets/audio/chess/game-end.mp3';
import chessGameStartUrl from '../assets/audio/chess/game-start.mp3';
import chessIllegalUrl from '../assets/audio/chess/illegal.mp3';
import chessMoveCheckUrl from '../assets/audio/chess/move-check.mp3';
import chessMoveOpponentUrl from '../assets/audio/chess/move-opponent.mp3';
import chessMoveSelfUrl from '../assets/audio/chess/move-self.mp3';
import chessPromoteUrl from '../assets/audio/chess/promote.mp3';


/* --- Mute & volume (SFX controls in the menu bar) ------------------------- */

const MUTE_STORAGE_KEY = 'sfx-muted';
const VOLUME_STORAGE_KEY = 'sfx-volume';

function readStoredMute(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false; // storage unavailable (private mode, etc.)
  }
}

function readStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null || raw.trim() === '') return 0.7;
    const parsed = Number(raw);
    // a garbled value falls back to the default, not full blast
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.7;
  } catch {
    return 0.7;
  }
}

let muted = readStoredMute();
let masterVolume = readStoredVolume();

/* The menu bar and Settings both show volume and mute; each listens here so a
   change made in one shows up in the other */
const sfxListeners = new Set<() => void>();
const notifySfx = () => sfxListeners.forEach((fn) => fn());

export function subscribeSfx(fn: () => void): () => void {
  sfxListeners.add(fn);
  return () => sfxListeners.delete(fn);
}

/** Master SFX volume, 0–1. Scales every clip's own mix level. */
export function getSfxVolume(): number {
  return masterVolume;
}

/** Set master SFX volume (clamped to 0–1); persists across reloads. */
export function setSfxVolume(value: number): void {
  masterVolume = Math.min(1, Math.max(0, value));
  try {
    localStorage.setItem(VOLUME_STORAGE_KEY, String(masterVolume));
  } catch {
    /* storage unavailable — volume still applies for this session */
  }
  notifySfx();
}

/** Whether all sound effects are currently muted. */
export function isSfxMuted(): boolean {
  return muted;
}

/** Mute/unmute every sound effect; the choice persists across reloads. */
export function setSfxMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, value ? '1' : '0');
  } catch {
    /* storage unavailable — mute still applies for this session */
  }
  notifySfx();
}

/* --- Preloading ------------------------------------------------------------
   `new Audio(url)` only starts downloading when it's created, so a clip
   played for the first time lags behind the UI by its fetch+decode time.
   For sounds that must land on a precise beat (the startup chime against the
   boot animation), we buffer them ahead of time and play the warm element. */
const preloaded = new Map<string, HTMLAudioElement>();

function preload(url: string): void {
  if (preloaded.has(url)) return;
  try {
    const audio = new Audio(url);
    audio.preload = 'auto';
    preloaded.set(url, audio);
  } catch {
    /* no audio support — play() will fall back to a cold element */
  }
}

/** Warm the startup chime this device will play: App calls it as a startup
    film begins (long before power-on, which is seconds into it) and as the
    machine shuts down (before it can be switched back on). Not on a link to
    a window, which opens on the desktop with no chime: on a slow line that
    window wants the bandwidth. */
export function warmStartupChime(compact: boolean): void {
  preload(compact ? startupIphoneUrl : startupDesktopUrl);
}
// The AndyAI tour clicks right after boot — warm its mouse click too.
preload(clickUrl);

function play(url: string, volume = 1): void {
  if (muted || masterVolume <= 0) return;
  try {
    const audio = preloaded.get(url) ?? new Audio(url);
    audio.currentTime = 0;
    audio.volume = Math.min(1, Math.max(0, volume * masterVolume));
    void audio.play().catch(() => {});
  } catch {
    /* no audio support — stay silent */
  }
}

/** Classic "Basso" error beep — e.g. dropping a folder on the Trash. */
export function playBasso(): void {
  play(bassoUrl, 0.7);
}

/** Startup chime on power-on: Mac chime on desktop, iPhone chime on the
    phone-sized layout (which renders home-screen style app tiles). */
export function playStartupChime(compact: boolean): void {
  play(compact ? startupIphoneUrl : startupDesktopUrl, 0.3);
}

/* --- AndyAI tour clicks ------------------------------------------------------
   One soft mouse click per ghost press-down (releases are silent). Warmed at
   load: the tour plays right after boot and its clicks land on exact beats. */

export function playTourClick(): void {
  play(clickUrl, 0.6);
}

/* --- Synthesized UI sounds (WebAudio, no assets) --------------------------
   A few interface sounds are generated on the fly rather than shipped as
   files — small, tunable, and no download. They share one lazily-created
   AudioContext and, like the sampled clips, stay silent while muted or
   before the browser has unlocked audio (first user gesture). */

let uiCtx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

/* A running context keeps the browser's audio thread and the sound device
   awake even while it plays nothing, for the rest of the visit. So a few
   seconds after the last sound it is put to sleep, and woken for the next.
   Only a context that has been running is put to sleep: the browser has
   unlocked it by then, so it can be woken from a timer as well as a click. */
const SLEEP_AFTER_MS = 5000;
/* Waking takes about 10 ms. A wake that takes much longer (iOS has
   interrupted the audio, or the browser holds the context back) would play
   the sound late, out of step with what it marks, so that sound is cut off,
   as it would be dropped on a context that isn't running. */
const WAKE_GIVE_UP_MS = 250;
let sleepTimer = 0;
/** Suspended by us, so the next sound wakes it; set before suspend() settles,
    while `state` may still read 'running'. */
let asleep = false;
/** Wakes asked for and not yet settled; a sound asked for meanwhile wakes it too */
let waking = 0;

function sleepLater(ctx: AudioContext): void {
  window.clearTimeout(sleepTimer);
  sleepTimer = window.setTimeout(() => {
    if (ctx.state !== 'running' || waking > 0) return;
    asleep = true;
    void ctx.suspend().catch(() => {});
  }, SLEEP_AFTER_MS);
}

function createUiContext(): AudioContext {
  const ctx = new AudioContext();
  // Whenever it starts running (unlocked by the first gesture, or back from
  // an iOS interruption) it starts counting down to sleep.
  ctx.addEventListener('statechange', () => {
    if (ctx.state === 'running' && !asleep) sleepLater(ctx);
  });
  return ctx;
}

/** Run `fn` with a live, unlocked AudioContext; a no-op when muted, when the
    volume is zero, or before the browser lets audio play. `fn` connects its
    sound to `out`. */
function withAudio(
  fn: (ctx: AudioContext, t: number, level: number, out: AudioNode) => void,
): void {
  if (muted || masterVolume <= 0) return;
  try {
    uiCtx = uiCtx ?? createUiContext();
    const ctx = uiCtx;
    if (asleep || waking > 0) {
      // Put to sleep by us: wake it. The sound is scheduled now, on the
      // stopped clock, so it starts the moment the device is back, however
      // busy the page is with whatever the click set off. Each sound asks to
      // wake, as a click may get through where a timer was held back.
      asleep = false;
      window.clearTimeout(sleepTimer);
      const out = ctx.createGain();
      out.connect(ctx.destination);
      fn(ctx, ctx.currentTime, masterVolume, out);
      const giveUp = window.setTimeout(() => out.disconnect(), WAKE_GIVE_UP_MS);
      waking += 1;
      void ctx
        .resume()
        .finally(() => {
          waking -= 1;
        })
        .then(() => {
          window.clearTimeout(giveUp);
          if (ctx.state === 'running') sleepLater(ctx);
        })
        .catch(() => {});
      return;
    }
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {}); // unlocks after the first gesture
      return;
    }
    sleepLater(ctx);
    fn(ctx, ctx.currentTime, masterVolume, ctx.destination);
  } catch {
    /* no audio support — stay silent */
  }
}

/** A short buffer of white noise to slice clicks and slides out of. */
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    const len = Math.ceil(ctx.sampleRate * 0.2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** Quiet tick as a window opens or closes — a touch brighter on open, lower
    on close. Deliberately soft: it fires on every window. */
export function playWindowClick(open: boolean): void {
  withAudio((ctx, t, level, out) => {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = open ? 1500 : 950;
    bp.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16 * level, t);
    gain.gain.exponentialRampToValueAtTime(0.0004, t + 0.03);
    src.connect(bp).connect(gain).connect(out);
    src.start(t);
    src.stop(t + 0.035);
  });
}

/** A soft slide as a Puzzle tile skids into the gap — noise through a
    bandpass whose pitch sweeps down, like something sliding to a stop. */
export function playTileSlide(): void {
  withAudio((ctx, t, level, out) => {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1300, t);
    bp.frequency.exponentialRampToValueAtTime(520, t + 0.09);
    bp.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.14 * level, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0004, t + 0.1);
    src.connect(bp).connect(gain).connect(out);
    src.start(t);
    src.stop(t + 0.11);
  });
}

/* --- Moore's War ---------------------------------------------------------- */

export type MooreSound = 'spawn' | 'hit' | 'die' | 'base' | 'buy' | 'deny' | 'era' | 'special' | 'boom' | 'win' | 'lose';

/** The game's noises: all of them a tone or two, or a puff of noise */
export function playMooreSound(name: MooreSound): void {
  withAudio((ctx, t, level, out) => {
    const tone = (type: OscillatorType, from: number, to: number, at: number, dur: number, vol: number) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t + at);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + at + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t + at);
      gain.gain.exponentialRampToValueAtTime(vol * level, t + at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + at + dur);
      osc.connect(gain).connect(out);
      osc.start(t + at);
      osc.stop(t + at + dur + 0.02);
    };
    const puff = (freq: number, dur: number, vol: number, kind: BiquadFilterType = 'bandpass') => {
      const src = ctx.createBufferSource();
      src.buffer = noise(ctx);
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = kind;
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(freq * 0.4, t + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol * level, t);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + dur);
      src.connect(f).connect(gain).connect(out);
      src.start(t);
      src.stop(t + dur + 0.02);
    };
    const run = (notes: number[], step: number, type: OscillatorType, vol: number) => notes.forEach((n, i) => tone(type, n, n, i * step, step * 1.6, vol));
    switch (name) {
      case 'spawn':
        tone('square', 300, 520, 0, 0.06, 0.05);
        break;
      case 'hit':
        puff(1800, 0.03, 0.07);
        break;
      case 'die':
        tone('square', 380, 110, 0, 0.13, 0.06);
        puff(700, 0.09, 0.06);
        break;
      case 'base':
        tone('sine', 110, 48, 0, 0.16, 0.22);
        break;
      case 'buy':
        run([660, 880], 0.05, 'square', 0.05);
        break;
      case 'deny':
        tone('sawtooth', 150, 120, 0, 0.09, 0.07);
        break;
      case 'era':
        run([392, 494, 587, 784, 988], 0.07, 'triangle', 0.14);
        break;
      case 'special':
        tone('sawtooth', 180, 900, 0, 0.3, 0.07);
        break;
      case 'boom':
        puff(500, 0.4, 0.3, 'lowpass');
        tone('sine', 90, 36, 0, 0.35, 0.3);
        break;
      case 'win':
        run([523, 659, 784, 1047, 1319], 0.1, 'triangle', 0.16);
        break;
      case 'lose':
        run([392, 330, 262, 196], 0.14, 'triangle', 0.16);
        break;
    }
  });
}

/* The game's own score, made as it goes: a march in D minor for low strings,
   drums and a tune over the top, a bar scheduled at a time through the same
   context as everything else (so the site's volume and mute hold for it).
   `heat` (0 to 4) is how far on the war's got: more of the band comes in. */

const MOORE_BPM = 132;
const MOORE_STEP = 60 / MOORE_BPM / 4;
const MOORE_BAR = MOORE_STEP * 16;
/* Sixteen bars round: each a bass note and the three notes over it (MIDI) */
const DM = [38, 62, 65, 69];
const BB = [34, 58, 62, 65];
const FM = [41, 60, 65, 69];
const CM = [36, 60, 64, 67];
const GM = [43, 58, 62, 67];
const AM = [33, 61, 64, 69];
const MOORE_CHORDS = [DM, BB, FM, CM, DM, BB, FM, CM, DM, BB, GM, AM, DM, BB, CM, DM];
/* The tune, bar by bar: [step it starts on, note, steps it lasts] */
const TUNE_A = [
  [[0, 74, 6], [6, 77, 2], [8, 76, 4], [12, 74, 4]],
  [[0, 70, 6], [6, 74, 2], [8, 77, 8]],
  [[0, 81, 6], [6, 79, 2], [8, 77, 4], [12, 72, 4]],
  [[0, 76, 6], [6, 74, 2], [8, 72, 4], [12, 76, 4]],
];
const TUNE_B = [
  [[0, 74, 6], [6, 81, 2], [8, 79, 4], [12, 77, 4]],
  [[0, 77, 6], [6, 74, 2], [8, 82, 8]],
  [[0, 81, 4], [4, 79, 4], [8, 82, 4], [12, 79, 4]],
  [[0, 81, 10], [10, 85, 2], [12, 88, 4]],
  [[0, 86, 6], [6, 84, 2], [8, 81, 8]],
  [[0, 82, 6], [6, 81, 2], [8, 77, 8]],
  [[0, 79, 4], [4, 76, 4], [8, 72, 4], [12, 76, 4]],
  [[0, 74, 14]],
];
const MOORE_TUNE = [...TUNE_A, ...TUNE_A, ...TUNE_B];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const mooreMusic = { timer: 0, bus: null as GainNode | null, next: 0, bar: 0, heat: 0 };

export function mooreBar(ctx: BaseAudioContext, bus: AudioNode, t0: number, bar: number, heat: number) {
  const at = (step: number) => t0 + step * MOORE_STEP;
  const chord = MOORE_CHORDS[bar % 16];
  /** a note: `type` wave at `f`, through a low-pass at `cut`, `vol` at its loudest */
  const note = (type: OscillatorType, f: number, t: number, dur: number, vol: number, cut: number, attack = 0.01, detune = 0) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = f;
    osc.detune.value = detune;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cut;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + Math.max(attack, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    osc.connect(lp).connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  };
  const drum = (t: number, from: number, to: number, dur: number, vol: number) => {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };
  const hiss = (t: number, dur: number, vol: number, freq: number, type: BiquadFilterType = 'highpass') => {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t);
    src.stop(t + dur + 0.02);
  };

  // low strings, sawing away on the root (and up the octave, once it's warmed up)
  for (let i = 0; i < 8; i++) {
    const up = heat >= 2 && i % 4 === 3 ? 12 : 0;
    note('sawtooth', hz(chord[0] + up), at(i * 2), MOORE_STEP * 1.7, 0.2, 420 + heat * 60);
  }
  // the chord held under it all
  for (const [i, m] of chord.slice(1).entries()) {
    note('sawtooth', hz(m - 12), t0, MOORE_BAR * 0.98, 0.05, 1100, 0.2, i * 7 - 7);
    note('sawtooth', hz(m), t0, MOORE_BAR * 0.98, 0.035, 1500, 0.25, 6 - i * 5);
  }
  // fiddles, short and busy
  if (heat >= 1) {
    const run = [1, 2, 3, 2, 1, 2, 3, 2, 1, 3, 2, 3, 1, 2, 3, 2];
    for (let i = 0; i < 16; i++) note('sawtooth', hz(chord[run[i]] + (heat >= 3 && i % 8 > 5 ? 12 : 0)), at(i), MOORE_STEP * 0.8, i % 4 === 0 ? 0.075 : 0.05, 2600, 0.006);
  }
  // the tune (after four bars of getting going), with horns under it later on
  if (bar >= 4) {
    for (const [step, m, len] of MOORE_TUNE[bar % 16]) {
      note('square', hz(m), at(step), len * MOORE_STEP * 0.96, 0.06, 2200, 0.02);
      note('triangle', hz(m), at(step), len * MOORE_STEP * 0.96, 0.11, 3000, 0.03);
      if (heat >= 3) note('sawtooth', hz(m - 12), at(step), len * MOORE_STEP * 0.96, 0.06, 1300, 0.04, 5);
    }
  }
  // brass on the downbeat
  if (heat >= 2) for (const m of chord.slice(1)) note('sawtooth', hz(m - 12), t0, MOORE_STEP * 3.4, 0.07, 900 + heat * 150, 0.02);
  // drums: the big one on one and three, war drums between, a snare when it's hot
  const beats = heat >= 1 ? [0, 8] : [0];
  for (const s of beats) drum(at(s), 130, 42, 0.28, 0.5);
  const toms = heat >= 2 ? [3, 6, 10, 11, 14, 15] : heat >= 1 ? [6, 14, 15] : [14];
  for (const s of toms) drum(at(s), s % 2 ? 170 : 120, s % 2 ? 90 : 70, 0.16, 0.26);
  if (heat >= 1) for (const s of [4, 12]) hiss(at(s), 0.14, 0.16, 1400, 'bandpass');
  if (heat >= 3) for (let s = 2; s < 16; s += 4) hiss(at(s), 0.05, 0.05, 6000);
  if (bar % 8 === 0) hiss(t0, 1.4, 0.1, 4000);
}

/** The game's music: on at `heat` (0 to 4), or off (null). Safe to call as often as it changes. */
export function setMooreMusic(heat: number | null): void {
  const m = mooreMusic;
  if (heat === null) {
    window.clearInterval(m.timer);
    m.timer = 0;
    const bus = m.bus;
    m.bus = null;
    if (bus) {
      try {
        bus.gain.setTargetAtTime(0.0001, bus.context.currentTime, 0.08);
        window.setTimeout(() => bus.disconnect(), 700);
      } catch {
        /* the context's gone: so has the sound */
      }
    }
    return;
  }
  m.heat = heat;
  if (m.timer) return;
  m.bar = 0;
  m.next = 0;
  const tick = () =>
    withAudio((ctx, t, level) => {
      if (!m.bus || m.bus.context !== ctx) {
        const squash = ctx.createDynamicsCompressor();
        squash.connect(ctx.destination);
        m.bus = ctx.createGain();
        m.bus.gain.value = 0.0001;
        m.bus.connect(squash);
        m.next = 0;
      }
      m.bus.gain.setTargetAtTime(level * 0.55, t, 0.2);
      if (m.next < t + 0.03) m.next = t + 0.08;
      while (m.next < t + 0.6) {
        mooreBar(ctx, m.bus, m.next, m.bar++, m.heat);
        m.next += MOORE_BAR;
      }
    });
  tick();
  m.timer = window.setInterval(tick, 250);
}

/* --- Chess (Andy Chess Bot) ---------------------------------------------- */

const CHESS_SOUNDS = {
  'capture': chessCaptureUrl,
  'castle': chessCastleUrl,
  'game-end': chessGameEndUrl,
  'game-start': chessGameStartUrl,
  'illegal': chessIllegalUrl,
  'move-check': chessMoveCheckUrl,
  'move-opponent': chessMoveOpponentUrl,
  'move-self': chessMoveSelfUrl,
  'promote': chessPromoteUrl,
} as const;

export type ChessSound = keyof typeof CHESS_SOUNDS;

/** One clip per chess event — keys mirror the filenames in assets/audio/chess. */
export function playChessSound(name: ChessSound): void {
  play(CHESS_SOUNDS[name], 0.8);
}

