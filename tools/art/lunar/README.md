# Lunar Industrial sprites

These scripts bake the sprite sheets the game loads from `app/static`. Each `bake-*.mjs` renders its models in a headless browser and writes one sheet, with a JSON of frame positions beside it where the painter needs one.

Run a script from this folder:

```sh
npm install
node bake-vault.mjs
```

Most scripts take `--verify`, which renders the sheet again and fails if it differs from the file in `app/static`.

| Script | Sheet |
| --- | --- |
| `bake-release.mjs` | The machine sheets in `machines/motion/` and `machines/stack/motion/`: a row each for a machine at rest, at work and overloaded, 16 poses to a loop |
| `../stack_machines.py` | The Trigger, Cron and Pgpool sheets, in the same layout |
| `bake-platform.mjs`, `bake-module-grid.mjs`, `bake-cutaway.mjs` | The server platform: its deck, module grid and supports |
| `bake-grid-cargo.mjs`, `bake-kit-cargo.mjs`, `bake-pack-hatch.mjs`, `bake-intake-shutters.mjs` | Trays and the modules that handle them |
| `bake-vault.mjs` | PostgreSQL |
| `bake-modem.mjs` | The public fiber's dock |
| `bake-jacks.mjs` | Cable jacks |
| `bake-orbital.mjs` | The ships that cross the sky, one pose for each frame of a turn |
| `bake-scenarios.mjs` | Menu thumbnails |

A sheet stands with its base's ground center on the building's deck point: column 68, 38 px above the frame's bottom edge (`sheetFoot` in the app's sprite registry). Keep that when adding a tier, so cables still plug into the visible base.

## Poses

The floor draws 30 pictures a second of stage time, and a moving part shows a new one on every frame in which it crosses an art pixel. Bake at least one pose for each frame the motion lasts at 1×, or one for each art pixel it travels when that is fewer. `poseCount` in `module-grid.js` holds the counts for the server platform's parts, `loop` in `bake-release.mjs` the count for a machine's loops, and `ships` in `bake-orbital.mjs` the counts for the sky. The app's render test (`app/src/lib/floor/__tests__/render-engine.test.ts`) checks the platform's strips against the catalog's module times.

`bake-module-grid.mjs` crops each strip to the box its poses paint and writes `[x, y, width, height, left, top, poses]` for it to `module-grid.json`.
