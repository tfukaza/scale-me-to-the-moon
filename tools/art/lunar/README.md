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
| `bake-release.mjs` | The machine sheets in `machines/stack/` and their motion strips |
| `bake-platform.mjs`, `bake-module-grid.mjs`, `bake-cutaway.mjs` | The server platform: its deck, module grid and supports |
| `bake-grid-cargo.mjs`, `bake-kit-cargo.mjs`, `bake-pack-hatch.mjs`, `bake-intake-shutters.mjs` | Trays and the modules that handle them |
| `bake-vault.mjs` | PostgreSQL |
| `bake-modem.mjs` | The public fiber's dock |
| `bake-jacks.mjs` | Cable jacks |
| `bake-orbital.mjs` | The sky, the moon and orbital traffic |
| `bake-scenarios.mjs` | Menu thumbnails |

A sheet stands with its base's ground center on the building's deck point: column 68, 38 px above the frame's bottom edge (`sheetFoot` in the app's sprite registry). Keep that when adding a tier, so cables still plug into the visible base.

The `record-*.mjs` scripts capture the running game for review and need the dev server at `localhost:5173`.
