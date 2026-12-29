# tools/campus

Data tools that build `src/data/campus.json` (`fetch-campus.mjs`, `build-campus.mjs`, the `.py` passes), plus a small harness for checking the 3D campus in headless Chromium.

## People

`people.py` builds the campus's people from MakeHuman's CC0 assets: `public/campus/people.bin.gz` (every outfit's meshes at three levels of detail) and `public/campus/people.webp` (their texture atlas). Its docstring lists what it needs. As its last step it runs `people-pack.mjs`, so it needs Node and the site's `node_modules` too (`npm ci`).

`fighters.py` builds the two bodies fight night is fought in (`src/windows/campus/octagon*.ts`): `public/campus/fighters.bin.gz`, in the same format, packed the same way, and fetched only by somebody near the octagon. The people above have only as much body as shows round their clothes; these are one skin from the neck to the toes, more muscled than the campus's, with trunks (and a woman's top) cut from the suit MakeHuman fits its clothes with. They keep the campus's heads, so anybody's hair fits them, and use the same texture atlas: run it again if `people.py`'s outfits change, as that moves things about on it. It uses `people.py`'s sources and functions, and takes a few seconds once they're downloaded.

`people-pack.mjs` makes the meshes file smaller without losing anything. The campus's loading screen waits for this file, because the player's own body is in it.

```sh
node tools/campus/people-pack.mjs                     # pack public/campus/people.bin.gz in place
node tools/campus/people-pack.mjs --unpack > raw.bin  # the file as people.py wrote it, ungzipped
```

- **What it codes.** Positions, normals and texture coordinates go through meshoptimizer's vertex codec, and the triangles through its index codec. The same array of every figure is stored side by side. Gzipped, the file goes from 2.0 MB to 1.3 MB.
- **What it leaves alone.** Joints, weights, parts and the heavier morph are kept as they are, because the codec made them bigger.
- **Order.** Nothing is reordered: `humans.ts` relies on the order people.py wrote. The index codec can start a triangle at a different corner; two bits per triangle record how to turn it back.
- **Checks.** Before writing, the packer reads everything back with the decoder the site uses (three's copy of meshoptimizer's). Every array must match people.py's byte for byte.
- **Digests.** It writes each array's digest to `src/windows/campus/tests/fixtures/people.json`. `peopleFile.test.ts` checks that the site reads the shipped file back to those same arrays.
- **Old pages.** The packed header keeps people.py's header, but each figure's arrays sit under `packed` instead of `lods`. A page built before packing finds no `lods`, so it keeps its simple figures instead of misreading the file.
- **Reading it back.** `--unpack` reproduces people.py's file: the same arrays at the same offsets. `people.py --lighter` reads the full figures back this way.

## Gardens and trees from the air

`yards.mjs` writes `src/data/campusYards.json`: the lawns and trees the map doesn't have in the streets round the campus, read off the campus's own aerial photograph (`public/campus-aerial.jpg`, from `fetch-aerial.mjs`) at 4 m a pixel. `campus.json` isn't touched.

```sh
mkdir -p tools/campus/cache
sips -s format png -z 328 432 public/campus-aerial.jpg --out tools/campus/cache/aerial-4m.png   # a Mac; or ImageMagick's -resize '432x328!'
node tools/campus/yards.mjs
```

- **Lawn** is a cell that's green in the photograph (or in shadow, where a third or more of the open ground within 12 m is green: a street of gardens, not the alleys between Oakland's blocks of flats) where the map has nothing at all: no building, road, path, car park, plaza or water, and no lawn or wood of its own.
- **Trees** stand where the photograph shows a crown (dark and green: the rule `tools/world/build-world.mjs` uses), clear of walls and roads, 7 m or more from each other and from the trees the map has.
- **The heart of the campus** (the Cut, the Mall, the lawns from Hamerschlag to the Fine Arts) is left exactly as mapped. In the rest of the campus's rectangle only green counts as lawn, not shadow: the courts in its big buildings' shadows are paved.
- **The same PNG gives the same file.** `sips` and ImageMagick scale a little differently, so a cell here and there differs between them.
- **Checks.** `tests/yards.test.ts` checks that no tree stands in a building or a road or too near another, and that the heart of the campus is empty.

Run it again if `campus.json` or the photograph changes.

## Harness

Both scripts drive the real page, so start the dev server first:

```sh
npx vite --port 5173
```

They need Playwright with Chromium (it isn't a dependency of the site): `npm i -g playwright && npx playwright install chromium`, or any copy Node can resolve. Chromium runs WebGL on SwiftShader, at a few frames a second, so the scripts move the player by setting its state, not by holding keys.

`page.mjs` is the shared setup: it seeds the campus settings in localStorage, stubs pointer lock and adds two helpers to `window`:

- `__mod(name)` imports the live `src/windows/campus/<name>.ts`, the same module instance the scene uses.
- `__player()` returns the scene's `PlayerState`, found in React's fibers.

### `shoot.mjs`: screenshots

```sh
node tools/campus/shoot.mjs views.json --out shots --season summer --time afternoon --sheet
```

`views.json` is a list of `[name, x, z, targetX, targetHeight, targetZ, lift]`. The player stands at `(x, z)` and looks at the target, which is `targetHeight` metres above the ground there. `lift` is optional and raises the camera for an aerial view. Each view is saved as `<out>/<name>.png`. `--sheet` also makes a contact sheet, `<out>/sheet.png`, which needs Python with Pillow. Other options are `--size 1280x800` and `--url`.

```json
[
  ["gesling-goalpost", 280, 21, 268.3, 4, 17.0, 0],
  ["gesling-air", 213.8, -130, 213.8, 0, 1.4, 70]
]
```

The season setting "today" shows winter in December, so pass `--season` for summer shots.

### `audit-ground.mjs`: how bumpy the roads are

```sh
node tools/campus/audit-ground.mjs [--world pittsburgh|sanjose|sanfrancisco]
```

Measures, in the page, what it's like to be on the roads: how sharply the floor's slope changes along them and how big its steps are, how far the floor is from the road that's drawn, how much each road folds from one strip to the next, whether the ground stands over a road's edge (or the edge hangs over the ground), and whether two chunks of a city agree on the ground along the edge between them. With no world it's the campus's own roads and paths; with one, the chunks drawn round where that world sets you down. Run it before and after anything that moves the ground or the roads.

### `race.mjs`: buggy race autopilot

```sh
node tools/campus/race.mjs [chuteLimit=12] [--runs 3] [--log]
```

This script runs the buggy time trial inside the page with the real physics, course and world, at a fixed 1/60 s step. The autopilot steers at a point ahead on the course (further ahead the faster it goes) and brakes for The Chute down to `chuteLimit` m/s. It prints:

- the finish time
- wall hits (`bump > 0.9` at more than 3 m/s)
- the furthest it strayed from the centreline
- its time in the air
- any sudden loss of speed
- anything it knocked down

With `--log` it also prints a line per section. With `--runs N` it checks that the runs agree: the sim is deterministic, so they must.

While the run's loop is going, the scene's frame loop can't run. Traffic therefore never clears off the closed roads, and pedestrians stay frozen where they were. The script sets the cars and the people aside for the run and puts them back afterwards. Before that was done, a car left on Frew Street made the result depend on when the run started.

At a chute limit of 12 m/s it finished in 2:09.77 with no wall hits; at 16 m/s it finished in 2:05.90.
