import { describe, expect, it } from 'vitest';
import { QUALITY, renderDpr, startingQuality, detailed } from '../graphics';
import { QUALITY_ORDER, lesser, lower, slowWatch, suggestFor } from '../suggest';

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

  it('is High on a card of its own, or one it knows nothing of', () => {
    expect(desk('ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)')).toBe('high');
    expect(desk('ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('high');
    expect(desk('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics, D3D11)')).toBe('high');
    expect(desk('Apple GPU')).toBe('high');
    expect(desk('')).toBe('high');
  });

  it('is Ultra on the strongest cards', () => {
    expect(desk('ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 SUPER Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('ultra');
    expect(desk('ANGLE (AMD, AMD Radeon RX 7900 XT Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('ultra');
    expect(desk('ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)')).toBe('ultra');
    expect(desk('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('high');
  });

  it('is Balanced on a phone, Low on one short of memory', () => {
    expect(suggestFor({ gpu: 'Apple GPU', coarse: true, memory: 0 })).toBe('balanced');
    expect(suggestFor({ gpu: 'Adreno (TM) 740', coarse: true, memory: 8 })).toBe('balanced');
    expect(suggestFor({ gpu: 'Mali-G52', coarse: true, memory: 2 })).toBe('low');
  });

  it('never asks for Uber', () => {
    for (const gpu of ['RTX 5090', 'Apple M9 Ultra', 'RX 9070']) expect(desk(gpu)).not.toBe('uber');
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
  /** frames fed at a steady rate for some seconds: whether it said to come down */
  const run = (tick: (dt: number) => boolean, fps: number, seconds: number) => {
    let said = false;
    for (let i = 0; i < fps * seconds; i++) said = tick(1 / fps) || said;
    return said;
  };

  it('says nothing at a good rate, however long', () => {
    expect(run(slowWatch(), 60, 120)).toBe(false);
    expect(run(slowWatch(), 45, 120)).toBe(false);
  });

  it('comes down after two slow stretches running, not one', () => {
    const tick = slowWatch(40, 6, 10, 2);
    expect(run(tick, 25, 6 + 10 + 5)).toBe(false);
    expect(run(tick, 25, 6)).toBe(true);
  });

  it('forgets a slow stretch once a good one follows', () => {
    const tick = slowWatch(40, 6, 10, 2);
    expect(run(tick, 25, 6 + 11)).toBe(false);
    expect(run(tick, 60, 11)).toBe(false);
    expect(run(tick, 25, 11)).toBe(false);
  });

  it('takes a pause for a pause', () => {
    const tick = slowWatch(40, 0, 10, 1);
    // a frame every two seconds, as a hidden tab's might come: never slow, only stopped
    expect(run(tick, 0.5, 120)).toBe(false);
    // (three frames a second is slow, though, and what a machine that needs this most would do)
    expect(run(slowWatch(40, 0, 10, 1), 3, 12)).toBe(true);
  });

  it('gives the next quality its own time to settle', () => {
    const tick = slowWatch(40, 6, 10, 1);
    expect(run(tick, 20, 17)).toBe(true);
    expect(run(tick, 20, 15)).toBe(false);
    expect(run(tick, 20, 2)).toBe(true);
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
    expect(startingQuality({}, 'ultra', false)).toEqual({ quality: 'ultra', qualityAuto: true, qualityCap: null });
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
    expect(startingQuality({ quality: 'high' }, 'ultra', false)).toMatchObject({ quality: 'ultra', qualityAuto: true });
    expect(startingQuality({ quality: 'ultra' }, 'balanced', false)).toMatchObject({ quality: 'ultra', qualityAuto: false });
    expect(startingQuality({ quality: 'balanced' }, 'low', true)).toMatchObject({ quality: 'low', qualityAuto: true });
    expect(startingQuality({ quality: 'high' }, 'balanced', true)).toMatchObject({ quality: 'high', qualityAuto: false });
  });

  it('falls back past anything that is no quality', () => {
    expect(startingQuality({ quality: 'toString', qualityCap: 'constructor', qualityAuto: 'yes' }, 'high', false)).toEqual({ quality: 'high', qualityAuto: true, qualityCap: null });
  });
});
