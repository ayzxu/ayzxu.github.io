/* page — opens the campus (/cmu) in headless Chromium for the tools in this
   folder: settings seeded in localStorage, pointer lock stubbed out, and two
   helpers installed on window:

     __mod(name)   the live module src/windows/campus/<name>.ts, the same
                   instance the scene uses (so its state is the scene's)
     __player()    the scene's PlayerState, dug out of React's fibers

   Needs the dev server: `npx vite --port 5173`. */

import { createRequire } from 'node:module';

// Playwright isn't a dependency of the site: use whichever is installed,
// here or globally (`npm i -g playwright && npx playwright install chromium`)
const { chromium } = createRequire(import.meta.url)('playwright');

export const URL_DEFAULT = 'http://localhost:5173/cmu';

/** SwiftShader WebGL (no GPU in CI or a container) */
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export async function openCampus({ url = URL_DEFAULT, width = 1280, height = 800, time = 'afternoon', season = 'summer', fov = 55, scale = 1 } = {}) {
  const browser = await chromium.launch({ args: ARGS });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
  await ctx.addInitScript(
    ({ time, season, fov }) => {
      localStorage.setItem('andyos-campus-v1', JSON.stringify({ quality: 'balanced', time, season, view: 'eyes', fov }));
      localStorage.setItem('andyos-settings-v1', JSON.stringify({ theme: 'modern', themeChosen: true }));

      // pointer lock can't be had headless: pretend it was granted
      let locked = null;
      Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
      Element.prototype.requestPointerLock = function () {
        locked = this;
        document.dispatchEvent(new Event('pointerlockchange'));
        return Promise.resolve();
      };
      Document.prototype.exitPointerLock = function () {
        locked = null;
        document.dispatchEvent(new Event('pointerlockchange'));
      };

      window.__mod = (name) => {
        const path = `/src/windows/campus/${name}.ts`;
        const hit = performance
          .getEntriesByType('resource')
          .map((e) => e.name)
          .find((n) => n.includes(path));
        return import(/* @vite-ignore */ hit ?? path);
      };

      window.__player = () => {
        const el = document.querySelector('.campus-canvas');
        if (!el) return null;
        const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
        for (let f = key ? el[key] : null; f; f = f.return) {
          for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) {
            const c = h.memoizedState?.current;
            if (c && typeof c === 'object' && 'ride' in c && 'jet' in c) return c;
          }
        }
        return null;
      };
    },
    { time, season, fov },
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('.campus-canvas canvas', { timeout: 60000 });
  await page.waitForFunction(() => !!window.__player?.(), null, { timeout: 60000 });
  return { browser, ctx, page, errors };
}
