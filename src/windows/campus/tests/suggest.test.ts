import { describe, expect, it } from 'vitest';
import { QUALITY, renderDpr, startingQuality, detailed } from '../graphics';
import { QUALITY_ORDER, lesser, lower, stepWatch, suggestFor, type Step } from '../suggest';

const desk = (gpu: string) => suggestFor({ gpu, coarse: false, memory: 0 });

describe('the quality suggested for a machine', () => {
  it('is the lowest with no graphics card', () => {
    expect(desk('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe('low');
    expect(desk('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe('low');
    expect(desk('Microsoft Basic Render Driver')).toBe('low');
  });

  it('is Balanced on graphics built into a processor', () => {
    expect(desk('ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('balanced');
    expect(desk('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics, D3D11)')).toBe('balanced');
  });

  it('is High on a card of its own, or one it knows nothing of, and never more', () => {
    expect(desk('ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)')).toBe('high');
    expect(desk('ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('high');
    expect(desk('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics, D3D11)')).toBe('high');
    expect(desk('ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('high');
    expect(desk('ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)')).toBe('high');
    expect(desk('Apple GPU')).toBe('high');
    expect(desk('')).toBe('high');
  });

  it('is Balanced on a phone, Low on one short of memory', () => {
    expect(suggestFor({ gpu: 'Apple GPU', coarse: true, memory: 0 })).toBe('balanced');
    expect(suggestFor({ gpu: 'Adreno (TM) 740', coarse: true, memory: 8 })).toBe('balanced');
    expect(suggestFor({ gpu: 'Mali-G52', coarse: true, memory: 2 })).toBe('low');
  });
});

describe('the qualities in order', () => {
  it('has every quality once, least first', () => {
    expect([...QUALITY_ORDER].sort()).toEqual(Object.keys(QUALITY).sort());
    expect(QUALITY_ORDER[0]).toBe('low');
  });

  it('steps down to Low and no further', () => {
    expect(lower('uber')).toBe('ultra');
    expect(lower('balanced')).toBe('low');
    expect(lower('low')).toBeNull();
    expect(lesser('high', 'balanced')).toBe('balanced');
    expect(lesser('low', 'ultra')).toBe('low');
  });

  it('keeps the finer world for High and up', () => {
    expect(QUALITY_ORDER.filter(detailed)).toEqual(['high', 'ultra', 'uber']);
  });
});

describe('running slowly', () => {
  /** frames fed at a steady rate for some seconds: everything it said */
  const run = (tick: (dt: number) => Step, fps: number, seconds: number) => {
    const said: Step[] = [];
    for (let i = 0; i < fps * seconds; i++) {
      const step = tick(1 / fps);
      if (step !== 'none') said.push(step);
    }
    return said;
  };

  it('says nothing at a good rate, however long', () => {
    expect(run(stepWatch(), 60, 120)).toEqual([]);
    expect(run(stepWatch(), 52, 120)).toEqual([]);
  });

  it('tries a step down after two slow stretches running, not one', () => {
    const tick = stepWatch(40, 6, 10, 2);
    expect(run(tick, 25, 6 + 10 + 5)).toEqual([]);
    expect(run(tick, 25, 6)).toEqual(['down']);
  });

  it('forgets a slow stretch once a good one follows', () => {
    const tick = stepWatch(40, 6, 10, 2);
    expect(run(tick, 25, 6 + 11)).toEqual([]);
    expect(run(tick, 60, 11)).toEqual([]);
    expect(run(tick, 25, 11)).toEqual([]);
  });

  it('keeps the step when the frames come faster for it, and goes on watching', () => {
    const tick = stepWatch(40, 6, 10, 2);
    expect(run(tick, 20, 27)).toEqual(['down']);
    // faster, but still slow: kept, and then another step is tried
    expect(run(tick, 30, 17)).toEqual(['keep']);
    expect(run(tick, 30, 21)).toEqual(['down']);
    expect(run(tick, 60, 17)).toEqual(['keep']);
    expect(run(tick, 60, 60)).toEqual([]);
  });

  it('goes back up, for good, when a step down made no difference', () => {
    // a screen that shows 30 frames a second, whatever's drawn
    const tick = stepWatch(40, 6, 10, 2);
    expect(run(tick, 30, 600)).toEqual(['down', 'back']);
  });

  it('takes a pause for a pause', () => {
    // a frame every two seconds, as a hidden tab's might come: never slow, only stopped
    expect(run(stepWatch(40, 0, 10, 1), 0.5, 120)).toEqual([]);
    // (three frames a second is slow, though, and what a machine that needs this most would do)
    expect(run(stepWatch(40, 0, 10, 1), 3, 12)).toEqual(['down']);
  });
});

describe('the pixel ratio a canvas is drawn at', () => {
  it('is the screen’s own, held to the quality’s range', () => {
    expect(renderDpr(QUALITY.high, 960, 640, 2)).toBe(1.5);
    expect(renderDpr(QUALITY.high, 960, 640, 1)).toBe(1);
    expect(renderDpr(QUALITY.ultra, 960, 640, 2)).toBe(2);
    expect(renderDpr(QUALITY.balanced, 960, 640, 3)).toBe(1);
    expect(renderDpr(QUALITY.low, 960, 640, 2)).toBe(0.75);
  });

  it('comes down on a big canvas till it’s within the quality’s pixels', () => {
    // full screen on a 3456 × 2234 display: one and a half, where Ultra and Uber used to be two
    expect(renderDpr(QUALITY.ultra, 1728, 1117, 2)).toBe(1.5);
    expect(renderDpr(QUALITY.uber, 1728, 1117, 2)).toBe(1.5);
    expect(renderDpr(QUALITY.high, 1728, 1117, 2)).toBe(1.5);
    // Balanced and High keep every pixel of a 4K screen
    expect(renderDpr(QUALITY.balanced, 3840, 2160, 1)).toBe(1);
    expect(renderDpr(QUALITY.high, 3840, 2160, 1)).toBe(1);
    expect(renderDpr(QUALITY.high, 2560, 1440, 2)).toBe(1.5);
    for (const q of Object.values(QUALITY)) {
      for (const [w, h, d] of [[1728, 1117, 2], [2560, 1440, 1], [3840, 2160, 1], [2560, 1440, 2], [5120, 2880, 1]] as const) {
        const r = renderDpr(q, w, h, d);
        // (never under half the page's own resolution, whatever the screen)
        if (r > 0.5) expect(w * r * h * r).toBeLessThanOrEqual(q.pixels * 1e6);
        expect(r).toBeGreaterThanOrEqual(0.5);
      }
    }
  });

  it('is the range’s own before the canvas has a size', () => {
    expect(renderDpr(QUALITY.ultra, 0, 0, 2)).toBe(2);
  });

  it('has each quality drawing no fewer pixels than the one below', () => {
    for (let i = 1; i < QUALITY_ORDER.length; i++) {
      const [a, b] = [QUALITY[QUALITY_ORDER[i - 1]], QUALITY[QUALITY_ORDER[i]]];
      expect(renderDpr(b, 1728, 1117, 2)).toBeGreaterThanOrEqual(renderDpr(a, 1728, 1117, 2));
    }
  });
});

describe('the quality a visit starts on', () => {
  it('is the suggestion when nothing was saved', () => {
    expect(startingQuality({}, 'balanced', false)).toEqual({ quality: 'balanced', qualityAuto: true, qualityCap: null });
  });

  it('keeps one that was picked', () => {
    expect(startingQuality({ quality: 'uber', qualityAuto: false }, 'balanced', false)).toEqual({ quality: 'uber', qualityAuto: false, qualityCap: null });
  });

  it('follows the suggestion while none was', () => {
    expect(startingQuality({ quality: 'high', qualityAuto: true }, 'balanced', false).quality).toBe('balanced');
  });

  it('goes no higher than the campus was found to manage', () => {
    expect(startingQuality({ quality: 'balanced', qualityAuto: true, qualityCap: 'balanced' }, 'ultra', false)).toEqual({ quality: 'balanced', qualityAuto: true, qualityCap: 'balanced' });
    expect(startingQuality({ qualityAuto: true, qualityCap: 'ultra' }, 'high', false).quality).toBe('high');
  });

  it('reads settings from before: the old starting quality wasn’t picked, any other was', () => {
    expect(startingQuality({ quality: 'high' }, 'balanced', false)).toMatchObject({ quality: 'balanced', qualityAuto: true });
    expect(startingQuality({ quality: 'ultra' }, 'balanced', false)).toMatchObject({ quality: 'ultra', qualityAuto: false });
    expect(startingQuality({ quality: 'balanced' }, 'low', true)).toMatchObject({ quality: 'low', qualityAuto: true });
    expect(startingQuality({ quality: 'high' }, 'balanced', true)).toMatchObject({ quality: 'high', qualityAuto: false });
  });

  it('falls back past anything that is no quality', () => {
    expect(startingQuality({ quality: 'toString', qualityCap: 'constructor', qualityAuto: 'yes' }, 'high', false)).toEqual({ quality: 'high', qualityAuto: true, qualityCap: null });
  });
});
