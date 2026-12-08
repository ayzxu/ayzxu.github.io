# tools/campus

Data tools that build `src/data/campus.json` (`fetch-campus.mjs`, `build-campus.mjs`, the `.py` passes), plus a small harness for checking the 3D campus in headless Chromium.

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
