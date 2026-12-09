#!/usr/bin/env node
/* shoot — screenshots of Desktop Derby in headless Chromium, for checking
   the race looks right. It opens /derby, finds the live race in React's
   fibers, and moves it along by stepping it directly (SwiftShader draws a
   few frames a second, far too slow to drive): the title card, the
   countdown, the pack after the start, mid-race behind your kart with the
   player on a CPU's brain, and the results.

     node tools/derby/shoot.mjs [--out shots] [--theme modern|classic] [--size 1280x800] [--phone] [--series 9]

   Needs the dev server: `npx vite --port 5173`. */

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? def : args[i + 1];
};
const out = opt('out', 'shots');
const theme = opt('theme', 'modern');
const [width, height] = opt('size', '1280x800').split('x').map(Number);
const url = opt('url', 'http://localhost:5173/derby');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// --phone: an iPhone, touch and all (the on-screen buttons show)
const ctx = await browser.newContext(args.includes('--phone') ? { ...devices['iPhone 13'], isMobile: true } : { viewport: { width, height } });
await ctx.addInitScript((theme) => {
  localStorage.setItem('andyos-campus-v1', JSON.stringify({ quality: 'balanced' }));
  localStorage.setItem('andyos-settings-v1', JSON.stringify({ theme, themeChosen: true }));
  window.__mod = (name) => {
    const path = `/src/windows/${name}.ts`;
    const hit = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(path));
    return import(/* @vite-ignore */ hit ?? path);
  };
  window.__race = () => {
    const el = document.querySelector('.derby-canvas');
    if (!el) return null;
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    for (let f = key ? el[key] : null; f; f = f.return) {
      for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) {
        const m = h.memoizedState;
        const c = Array.isArray(m) ? m[0] : m;
        if (c && typeof c === 'object' && 'racers' in c && 'track' in c) return c;
      }
    }
    return null;
  };
}, theme);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('.derby-canvas canvas', { timeout: 90000 });
await page.waitForFunction(() => !!window.__race?.(), null, { timeout: 60000 });
// let the figures and textures arrive, and a few frames draw
await page.waitForTimeout(6000);
/* held still for a picture without pausing it (which would bring up the menu) */
const hold = (on) =>
  page.evaluate((on) => {
    const r = window.__race();
    r.__update ??= r.update;
    r.update = on ? () => {} : r.__update;
  }, on);
const shot = async (name) => {
  await hold(true);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(`${out}/${name}.png`);
};
await shot('1-title');

// the lights: started, then held at "2"
await page.evaluate(() => {
  const r = window.__race();
  r.start();
  while (r.clock < -2.2) r.step(1 / 60);
});
await shot('2-countdown');

/** Step the race on `seconds`, your kart on a CPU's brain */
const run = (seconds) =>
  page.evaluate(async (seconds) => {
    const r = window.__race();
    const ai = await window.__mod('derby/ai');
    window.__brain ??= ai.makeAi(5);
    const you = r.player;
    for (let t = 0; t < seconds && !r.results; t += 1 / 60) {
      you.input = ai.aiInput(window.__brain, { skill: 0.92, drift: 0.7, lane: 0, wobble: 0.6 }, you.ride, you.spec, r.track, you.progress, [], 1 / 60, r.phase === 'racing');
      r.step(1 / 60);
    }
    you.input = { throttle: 0, brake: 0, steer: 0, drift: false };
    return { phase: r.phase, clock: r.clock.toFixed(1), place: you.place, lap: r.lap() };
  }, seconds);
console.log(await run(5.5));
await shot('3-start');
// a lap in pictures: every few seconds, behind your kart
const series = Number(opt('series', 1));
for (let k = 1; k <= series; k++) {
  console.log(await run(series > 1 ? 4.5 : 14));
  await shot(series > 1 ? `4-racing-${String(k).padStart(2, '0')}` : '4-racing');
}
console.log(await run(400));
await shot('5-results');
if (errors.length) console.error('page errors:\n  ' + errors.slice(0, 10).join('\n  '));
await browser.close();
