#!/usr/bin/env node
/* shoot — screenshots of the campus from chosen spots.

     node tools/campus/shoot.mjs views.json [--out dir] [--time afternoon]
          [--season summer] [--size 1280x800] [--sheet]

   views.json is a list of [name, x, z, targetX, targetHeight, targetZ, lift]:
   the player stands at (x, z) looking at the target (targetHeight metres
   above the ground there); `lift` (optional) raises the camera that far for
   an aerial view. Each view is saved as <out>/<name>.png; --sheet also makes
   <out>/sheet.png, a contact sheet of them all (needs Python with Pillow).
   Needs the dev server: `npx vite --port 5173`. */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openCampus } from './page.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const out = opt('out', 'shots');
const time = opt('time', 'afternoon');
const season = opt('season', 'summer');
const [width, height] = opt('size', '1280x800').split('x').map(Number);
const url = opt('url', undefined);
const sheet = flag('sheet');
if (!args[0]) {
  console.error('usage: node tools/campus/shoot.mjs views.json [--out dir] [--time t] [--season s] [--size WxH] [--sheet]');
  process.exit(1);
}
const views = JSON.parse(fs.readFileSync(args[0], 'utf8'));
fs.mkdirSync(out, { recursive: true });

const { browser, page, errors } = await openCampus({ url, width, height, time, season });
// let the world build and the first frames settle
await page.waitForTimeout(7000);
await page.click('.campus-canvas canvas', { position: { x: width / 2, y: height / 2 } });

const files = [];
for (const [name, x, z, tx, th, tz, lift = 0] of views) {
  await page.evaluate(
    async ({ x, z, tx, th, tz, lift }) => {
      const world = await window.__mod('world');
      const s = window.__player();
      const y = world.floorAt(x, z).y + 0.2;
      const eye = y + 1.6 + lift;
      const targetY = world.groundAt(tx, tz) + th;
      const dist = Math.hypot(tx - x, tz - z);
      const yaw = Math.atan2(-(tx - x), -(tz - z));
      Object.assign(s, { x, z, y: y + lift, vx: 0, vz: 0, vy: 0, mode: 'walk', airborne: true, yaw, facing: yaw, pitch: Math.atan2(targetY - eye, dist) });
      if (lift) s.jet.thrust = 0;
    },
    { x, z, tx, th, tz, lift },
  );
  await page.waitForTimeout(2000);
  // a lifted view falls while we wait: put it back before the shot
  if (lift) {
    await page.evaluate(
      async ({ x, z, lift }) => {
        const world = await window.__mod('world');
        const s = window.__player();
        Object.assign(s, { x, z, y: world.floorAt(x, z).y + 0.2 + lift, vy: 0 });
      },
      { x, z, lift },
    );
    await page.waitForTimeout(400);
  }
  const file = path.join(out, `${name}.png`);
  await page.locator('.campus-canvas canvas').screenshot({ path: file });
  files.push(file);
  console.log(file);
}
if (errors.length) console.error('page errors:\n  ' + errors.join('\n  '));
await browser.close();

if (sheet && files.length) {
  const script = `
import sys, math
from PIL import Image, ImageDraw
files = sys.argv[2:]
ims = [Image.open(f) for f in files]
w = 480; h = int(ims[0].height * w / ims[0].width)
cols = min(3, len(ims)); rows = math.ceil(len(ims) / cols)
sheet = Image.new('RGB', (cols * w, rows * (h + 22)), 'white')
d = ImageDraw.Draw(sheet)
for i, (f, im) in enumerate(zip(files, ims)):
    x = (i % cols) * w; y = (i // cols) * (h + 22)
    sheet.paste(im.convert('RGB').resize((w, h)), (x, y + 22))
    d.text((x + 6, y + 5), f.split('/')[-1][:-4], fill='black')
sheet.save(sys.argv[1])
`;
  const target = path.join(out, 'sheet.png');
  execFileSync('python3', ['-I', '-c', script, target, ...files], { stdio: 'inherit' });
  console.log(target);
}
