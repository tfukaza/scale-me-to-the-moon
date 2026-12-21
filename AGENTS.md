# Scale Me to the Moon — Development Conventions

## Top priority — one entity, one visual identity, one simulation

**Search the source for an existing entity, sprite or animation before adding or changing one.** Reuse and repair the shared original, and verify the change in actual gameplay.

**Apply this before changing any level, sprite, mechanic, layout or playback.** A player who learns a machine on the first level must recognize it and predict its behavior on the largest floor, at every browser size. Resolve conflicts in the shared source.

- **One framework.** Every level runs on one simulation engine (`app/src/lib/game/`), plays from one record (`Traffic`), is drawn by one painter (`app/src/lib/floor/paint.ts`) and uses one window kit (`app/src/lib/ui/kit/`). Never give a level its own clock, processing model, painter, window style or estimated results. This is a greenfield project: when something replaces something else, delete what it replaced in the same change. `npm run check` fails on source no page runs.
- Use the same platform tiles, launch crane and fiber modem on every level. Draw the public connection with `floor/buildings/modem.ts` and the crane with `floor/buildings/lunar-crane.ts`.
- Use the same PostgreSQL vault for every table: `floor/buildings/vault.ts` and its registered 3×3 base. A replica adds the replication coupling. Compare the primary and the replica against each other as well as across viewports.
- Identify each entity by its job and physical type. Reuse its model, sheet, frame lookup, pivot, footprint, ports, depth and motion on every floor. Never choose a skin or behavior by level, goal, display name, rank, camera, screen size or DPR. Reuse registered parts for icons and inspectors. Let measured state, installed equipment and actual part variants explain visual changes.
- **One server platform.** Every app server is the same module grid, dragged to size in whole tiles. Call it a server platform or a deck, never a roof. Keep the modules at their registered size on every footprint. The engine routes a request across the modules with `walkModules` (`game/resources/module-grid.ts`) and the deck painter (`floor/deck/`) moves a tray along the recorded walk. Show only work the simulation ran. Keep processor count, concurrency, copies and platform size independent.
- **Performance and throughput are two settings.** Performance is the platform's tier (`level`): its CPU speed. Throughput is its `storeys` setting: it stacks up to four decks of the same modules (`platformDeck.storeys`), each running its own trays. The platform shares requests between its decks by itself: a request goes to the deck with the fewest trays, in turn among equals, and its trays stay on that deck (`game/stations/trays.ts`). The player fits and finds modules on the top deck, and every deck has the same layout (`onTopDeck` in `floor/deck/platform-modules.ts` maps the pointer). A deck after the first costs half the platform's rent (`rentOf` in `game/service/topology.ts`). Never give a deck its own modules, speed or cables.
- **A platform is a factory, a cable is a link.** On a platform each module holds one tray and takes its own travel and work time (`moveMs` and `workMs` in the catalog's `modules`), so a longer belt takes longer and a slow module backs trays up behind it. CPU speed, the platform's tier, divides every time on the platform and nothing off it. A stacked deck adds another tray to every module and changes no time. Between buildings a link has one latency whatever its length.
- Build scale by repeating recognizable machines, as in a factory game. Keep the editable server platform and its modules for application and query logic. A host supplies slots. A Pod runs a copy of a service. Scaling a service should replicate its program, and the program stays accessible from its machines.
- Carry data between buildings as directional light pulses **inside physical cable sprites**. Use the actual payload to color the signal. Keep address-only reads neutral. Show the actual part at a machine, on its belt or at delivery. Preserve the measured flight interval, fork, direction and interrupted distance. Never invent traffic to animate a connected cable.
- A cable is a real connection. It snaps to the nearest edge cell of a building. On a server platform it plugs into the connector of an Ethernet module (incoming) or a Query (outgoing), named in the cable's `ports`; dropping a cable on an edge cell fits that connector there. Standing beside a building never attaches to it.
- Before adding an entity, locate its earlier use. When changing a shared entity, compare the same idle, busy and failed or recovered state on two floors and on desktop and phone, including a fractional DPR. Check the actual pixels and service events.

## Every puzzle uses the same rules

**Apply this to every mechanic change, level edit, new goal, balance pass and bug fix, whoever proposes it.** Players solve a puzzle by combining existing rules. The same equipment, operations, inputs, state and seed must produce the same behavior on every floor. Never add an exception for one level or goal, even as a temporary fix.

1. **Start with the puzzle.** Name the player decision, the existing rules it combines and the customer outcome that will reveal the tradeoff. First try changing the starting floor, records, traffic, timeline, budget or promise. If every sensible design wins, change the pressure or retire the level. A clever early design may keep winning.
2. **Keep each change in its layer.** A level declares equipment, request classes, a timeline and promises as data. A request class composes shared operations such as read, write, enqueue, retry and copy. The shared engine owns time, scheduling, capacity, storage, failures and meters. Every change to a mechanic belongs in the shared implementation and applies wherever its conditions hold.
3. **Extend the shared rules only when needed.** If a rule is missing, implement it once in the engine as a station, a resource, a timeline event or a meter. Demonstrate it in the engine test with a small synthetic floor that is not the level. If you touch an existing exception, replace it with a general rule or remove the dependency on it.
4. **Judge what happened.** Compare the shared meters with the declared promises. Accept every design that keeps them. Use the same record for the floor, the inspector and coaching. Never force the intended answer, script a failure or alter the run to meet a target.

Level ids, chapter, rank, labels and progress can select content, navigation and saves. **They must never decide how work executes or is judged.** This applies in the floor bridge, the meters, the UI and playback as well as the engine. A callback, magic flag, hard-coded layout check or special multiplier for one puzzle still violates this rule.

**Cable length is visual.** Each crossing has the latency of its logical link, independent of tile distance, bends, zoom or camera. Animate from the measured departure to the measured arrival. A longer drawing moves faster on screen. Keep queue waits, bandwidth, service time, additional calls and interruptions separate. The same topology on a compact and a spread-out floor must give identical timestamps, results and cost.

For example, to expose a shortage of workers, send a burst of rocket orders through the existing queue. Let actual worker slots, service time and the deadline determine which orders finish. Never make an order late because of which level this is.

For client satisfaction, vary expectations through request-class data. Keep one outcome per intent across retries and status checks. Never let the player's storage or route define the expected answer. Only an actual delivery can satisfy a waiting customer. When only group totals exist, label them as groups and never invent individual histories.

For data puzzles, each PostgreSQL building is one table. Join, filter and pack on the server platform with modules. A request names the action, key and fields independently of the player's layout. Grow demand by combining the shared modules and operations. Never add a special handler for one requested rocket part.

**Before finishing**, trace one failure and one win to the shared rules. Check that renaming or reordering the level leaves a fixed run unchanged and that changing only a promise's threshold leaves the work unchanged. State which rules the puzzle reused and where any new behavior lives. See [the simulation engine](docs/game/simulation-engine.md#three-responsibilities).

**Keep the rocket visible as the architecture grows.** Name the part the customer saves or requests. A read carries its address. The returned light pulse and delivered pallet show the actual stored or cached variant, even when wrong. Add a capability, dependency or failure mode before raising the traffic again, unless fleet sizing is itself the lesson.

**Buildings must teach the right mental model.** Trace the customer's request and reply separately from scheduling, health checks, discovery and telemetry. A cable, stop, queue or actuator implies real work at that machine. Show only the participants in each measured exchange. In Kubernetes the control plane arranges placement, the service routes application traffic to ready Pods, and a stable fleet keeps serving while the scheduler sits still.

## Greenfield campaign

This is a greenfield game. Change the curriculum, retire weak puzzles and replace awkward interfaces when the game improves. Old level counts, menus, names and save formats are design history, and nothing keeps compatibility with them. Never apply an old win to a different challenge.

The playable game is the main menu and `/campaign`. A level is a `LiveLevel` in `app/src/lib/campaign/`, grouped into chapters by rank in `course.ts`. See [the curriculum](docs/game/curriculum.md).

Design each level as one running service the player keeps alive, like a park in a management game. It starts when it opens and never ends; the player builds while it runs and wins by keeping every promise for an unbroken stretch. Give the player a concrete rocket order and a simple first promise, and let the timeline bring a new audience, failure or limit against the installation they have built.

- Keep the same physical equipment, cables, settings and placement as pressure changes. Change the demand or the event, never the rules.
- Let the floor teach. A saved edit must have a reader, a queued job must have a worker, and a copy must fit on a host. Prefer fitting, wiring and moving things on the platform. Keep diagnostics optional.
- The starting floor should fail for a visible reason, and at least one honest design should hold on several seeds. If every sensible build coasts through, revise or remove the level.

## High priority — one pixel grid for all artwork

Every piece of pixel art in a scene must share the same pixel size and grid origin. This includes backgrounds, stars, the moon, satellites, wordmarks, platforms, machines, cables, particles and animated frames. A single art pixel spans the same whole number of physical display pixels on both axes across all layers.

- Align game objects to the world grid. A pallet, packet box or individual part has a **½×½ tile** footprint. A module occupies **1×1 tile** by default. Ethernet sits on an edge. Query occupies **1×3 whole tiles** along one edge, with Send on the left and two return wells to its right when facing the rim from the work area. Their connector housings reach 0.4 of a tile past the deck's wall, and a cable's jack meets the housing's tip. A Router is a strip 1 to N tiles long along its direction, with 2N+1 outlets: one on the left and one on the right of each tile, and one straight on. Adjacent modules touch. Use the orthographic deck axes for machines, loads and moving parts. Rotate the model in world space. Never turn it to face the camera.
- Design each module as one coherent machine. Bake its fixed base and independently moving hardware as separate, registered sprites from the same 3D model and camera. Give each lift, belt and diverter its own measured motion. Two trays can drive different parts of the same module at once. Keep half-tile cargo independent and cables between buildings.
- Use the shared density calculation in `app/src/lib/floor/camera/pixel-density.ts` and `--art-unit`. Snap positions, motion and tile origins to that grid. Apply camera zoom consistently to the whole world.
- Use the same desktop sprites on phones. For the same state, keep the same sheet, frame, pivot, cable anchors and depth order. Screen width and device density never select alternate artwork. Zoom the whole scene out in integer physical pixel steps. Preserve usable touch targets. Use nearest-neighbor sampling and disable smoothing.
- Verify alignment in screenshots at desktop and phone sizes, including fractional device pixel ratios, after resizing and during motion. Check the actual rendered pixel widths where layers meet.

### Art direction

Redesign existing sprites, interfaces and mechanics when it makes the work easier to follow. Aim for a 1950s launch range with painted metal, nickel, cream instruments and small futuristic accents. Let moving hardware reveal what the system is doing. Keep a part's identity through the whole trip.

Review each building, module, load and mechanism in place, in the playable game on the space platform, with the neighboring buildings and their real cables in view. Art sources and bake scripts are in `tools/art/`.

## Project structure

The game is a SvelteKit app in `app/`. [The simulation engine](docs/game/simulation-engine.md) describes every part; this is the map.

| Folder (`app/src/lib/`) | Holds | May import |
| --- | --- | --- |
| `game/` | The simulation: `engine/` (clock, event queue, ids, seeded draws, faults), `service/` (the running service `Factory`, request classes, pools, records, job queues), `stations/` (what each kind of machine does with a request), `resources/` (queues, worker slots, locks, caches, the module grid and its deck), `placeables/` (catalog and `Floor`), `live/` (`LiveFloor`, `LiveWorld`, timeline, meters, streak), `traffic.ts` (the record the floor plays back) | Itself only: no DOM, canvas or Svelte |
| `floor/` | Drawing: `paint.ts` (one frame), `camera/`, `cable/`, `deck/` (the module grid and its trays), `buildings/` (sprites, vault, crane, modem), `effects/`, `animation/` (pose indices) | `game/` |
| `ui/` | Svelte: `kit/` (windows, toolbar, picker, icons, tooltips), `floor/` (the campaign page and its panels), `menu/`, `pace-loop.ts` | `game/`, `floor/`, `campaign/` |
| `campaign/` | Levels and chapters as data | `game/` types |
| `audio/` | Music and cues | Nothing |

One loop, `startPaceLoop` in `ui/pace-loop.ts`, plays the floor: it advances the model and calls the painter. A page never runs a timer of its own; cosmetic loops go through `ui/animation-frames.ts`.

`npm run check` includes `check:dead` (`app/scripts/dead-code.mjs`): a source file must be run by a page, or, for simulation files, by the engine test; a data file must be imported. Its `pending` list names mechanisms kept for future levels that the live service does not run yet. That list only shrinks.

## Add or change a placeable

Buildings, modules and cables are placeables (`game/placeables/`). Each type is one entry in `catalog.ts`; every instance is an entity with an id, that definition and one `WorldPoint`.

1. **Facts about a type** (name, roles, footprint, ports, art family, badge, shop price and tier, deck grid, a module's `moveMs` and `workMs`): edit its entry in `catalog.ts`. Nothing else stores these.
2. **A new type**: add a catalog entry and name it in a level's starting floor or `palette`.
3. **Placing, moving, removing, mounting or cabling**: on a running level go through `LiveFloor` (`game/live/live-floor.ts`), which checks the change on its `Floor` (`placeables/floor.ts`) and applies it to the running service. Never edit entity lists by hand. `floor-board.ts` decides what each building, platform and cable runs as. Module cells take their position from `Platform.cellPosition`.
4. **A building's controls** are numeric `settings` changed with `LiveFloor.set` and read in `machineOf` (`game/live/floor-board.ts`). What a Query asks, where a Router sends and what a Cron sends is its `config` (`PartConfig`), changed with the `configure` command. The engine doc lists both.
5. **Engine kinds**: the machine kinds the engine runs (price, capacity, which kinds a cable may feed) are in `placeables/engine-kinds.ts`. A catalog building names one in `shop.kind`.
6. **How it looks**: `spriteOf` in `floor/paint.ts` draws a building with the sheet registered for its catalog `badge` or `art` in `floor/buildings/machine-sprites.ts`, or else for its engine kind. The server platform, PostgreSQL and the launch dock have their own painters. A sheet stands with its base's ground center (`sheetFoot`) on the building's deck point, and the catalog footprint is that base, so cables plug into the visible base.
7. **How it behaves**: machine behavior belongs in `game/stations/` and `game/resources/`, never in a level or the painter.

## Add a level

A level is a `LiveLevel` in `app/src/lib/campaign/` and nothing else:

1. Give it a starting `FloorRecord` (buildings with catalog types and deck positions, cables between them; `servingLayout`, `endpointPlatform`, `cacheAsidePlatform` and `building` in `placeables/layouts.ts` fit platforms with Queries set to statements; a cache fills only through the Queries, Triggers and Crons that send it statements), the `palette` of types the player may add, its request classes (an `endpoint` and `table` each when customers carry rows), optional `tables` and `users`, a `timeline` of loop and random events (`burst`, `outage`, `hotKey`, `loss`, `reclaim`), and optional settings: `economy`, `meters` (window), `copies`, `zones`, `scaleWarmMs`, `autoscale`, `dns`.
2. Promise shared meters only (`goals`, each `atLeast` or `atMost`, `once` for a milestone) and set `holdMs`, the unbroken stretch that wins it.
3. Add it to a chapter and the chapter to `course.ts`.
4. Play it. Tune with a scratch Vitest that opens `LiveFloor.open(setupOf(level, seed))`, runs reference `FloorCommand`s and checks `world.won`; then play it in the browser. If the level needs behavior the engine lacks, add it once to the engine and never to the level.

## Architecture principles

### Simulation is pure logic, drawing is read-only

`game/` has no dependency on Svelte, canvas or the DOM. **The simulation owns the state and the math.** Any aggregation, history, derived statistic or counter lives in the simulation and reaches the screen as a snapshot: a meter reading, `world.engine.utilization(id)`, a `Traffic` record. Painters and components draw what they are given and never advance or accumulate anything.

- ❌ Don't iterate requests from a Svelte `$effect` to compute counts, and don't keep history arrays in a component.
- ✅ Add the reading to the simulation (a meter, or a method that returns a fresh aggregated object), read it once per frame and assign it to one `$state`.

### Stations own their behavior

Each kind of machine is a station (`game/engine/station.ts`): `admit`, `serve`, `returned`, `receive`, `wake`, `powerLost`, `edited`. The engine never switches on a machine's type outside its station. Resources have small APIs that return whether a reservation succeeded; callers decide what to do with a failure, and no class reaches into another's internals.

### Everything a station remembers is saved

State a station or resource needs between events is plain data reachable from `Factory.checkpoint()`. A level saved in the middle of a request, a job or a module walk must resume exactly. Every new mechanism's test includes a save and restore in the middle.

The campaign page resumes each level from the checkpoint it stored in the browser. **When a change alters the shape of saved state, raise `saveFormat` in `game/live/live-floor.ts` in the same change.** `LiveFloor.restore` refuses a save of another format and the level starts over. Without it an old save resumes into state the engine cannot read: the platforms stop and requests pile up.

## Coding conventions

### TypeScript
- Strict types. **Never use `as any`**: use a type guard.
- Interfaces for data shapes, classes for behavior. `readonly` on fields that don't change after construction.
- Use `import type` when importing only types.
- When the same pattern appears in three files, extract it.

### Performance
- **No array allocation in hot paths.** Compact in place with a write index instead of `.filter()` or `.splice()` in a loop. For methods called every frame, keep arrays as fields and reset `.length = 0`.
- **Sets for membership, Maps for lookup.** Never `.find()` per packet; never `.includes()` on a growing list.
- **Single-pass counting.** One pass with a Map, not a `.filter()` per item.
- **Bounded arrays.** Anything that grows over time has a cap or a time window, pruned when more than half is stale.
- **Sprites are loaded once** through the sheet cache; never create an image or canvas per frame.

### Pitfalls caught in this project
1. **Pool exhaustion must not freeze a queue.** A full pool adds latency or refuses; an item blocked on a pool must not stop the items behind it.
2. **Never push or splice a queue while iterating it.** Collect finished items, then remove them.
3. **A cable out of a server platform plugs into a Query.** The floor refuses one that names no Query, and a Query with no statement asks nothing.
4. **Large `{#snippet}` blocks in a big component** make Svelte check each style rule against every place the snippet might render; one once took 53 s to compile. Put a large markup block in a child component. `npm run check` fails when a component takes more than 5 s to compile (`app/scripts/compile-budget.mjs`).
5. **`vitest -u <file>` updates the whole suite.** Put `-u` last.
6. **A floor entity is edited in place.** Configuring, moving or turning a module changes the same `Module` object, so Svelte sees no change in a prop that holds it. A component that shows an entity reads it inside a `$derived` that also reads the floor's `version` (`revision` in `ModuleWindow.svelte`), or its window shows the old values until it is reopened.

### Game time
- The engine runs in **realistic simulated milliseconds**: a 4 ms hop is 4 ms in the model, in its meters and on screen. Show simulated time as it is.
- **Pace** (`game/pace.ts`) decides how slowly those milliseconds play: at 1×, one simulated millisecond takes 100 real ms. Pace and speed never change an outcome.
- **Animation** samples the shared frame callback in `ui/animation-frames.ts`. Input, seeks, deadlines and meters are independent of the frame rate.

### Animation

**Apply these four rules to every sprite, effect and moving part, whatever its size or speed.** The render test holds them.

1. **One clock.** Draw everything in the world from the playhead: simulated time for what the simulation recorded, and the clock's `stageMs` (screen time at 1×) for a mechanism that only cycles, such as a building's loop, the crane, the stars and the moon. Pause freezes all of it and 4× plays all of it four times faster. Only window chrome (hover, drag) reads real time.
2. **The engine states the timing.** Speeds and durations are simulation facts: a module's `moveMs` and `workMs` over the platform's CPU speed, a link's latency, a machine's service time. The record (`Traffic`, and `Step` for a platform walk) says when each phase starts and ends. To change how fast something moves, change that fact.
3. **The painter only interpolates.** A position or a pose is a function of the record and the playhead. Never keep a timer, accumulate state or guess a duration in a painter or a component. Several loads at once each drive their own part from their own record.
4. **30 fps poses.** At 1× a moving sprite shows a new picture on every 30 fps frame in which it crosses an art pixel. Bake a pose for each frame the motion lasts at 1×, never hold a pose by a timer, and compute every pose index with `floor/animation/clip.ts`. When a time in the catalog changes, bake the strips it drives again.

### Testing

Run `npm test`, `npm run check` and `npm run build` from `app/`. Vitest holds two shared contracts.

- [Simulation engine](app/src/lib/game/__tests__/simulation-engine.test.ts): clock order, exact replay, and each mechanism on a small synthetic floor with a save and restore in the middle.
- [Rendering engine](app/src/lib/floor/__tests__/render-engine.test.ts): projection, shared anchors, depth, and the seams between cable and deck.

Add a case only for a distinct engine behavior. Keep class-by-class cases, source scans, per-level answers and golden recordings out of the suite. Play the game to evaluate balance, feedback and visual seams.

The floor is a 2D canvas with DOM overlays. A headless Chromium can drive it with real pointer events (drags included), capture frames and read the DOM windows; wait a few seconds after navigation so the service has traffic to show.

## Design system

- **Font:** Super Pixel Bitmap, with Pixelify Sans as the fallback (`app/src/lib/ui/lunar.css`).
- **Windows:** every window is `ui/kit/Window.svelte`: Windows 98 chrome, a × and a draggable title bar. The floor is full screen and everything else overlays it.
- **Tooltips:** `ui/kit/HelpTip.svelte`, yellow.
- **Colors:** tokens in `app/src/lib/ui/theme.css`. Accents only for status (green, orange, red, blue).
- **Canvas for the floor, Svelte for UI.**

### One target, one highlight

Hover, selection and removal work the same way for a module, a building and a cable. Never add another lookup, hover state, outline or selection mark beside these.

- **One target.** `targetAt` (`app/src/lib/floor/target.ts`) is the only answer to "what is under the pointer": the module standing on that cell, else its building, else a cable. A module is found by any cell it stands on: `moduleOn` and `moduleTiles` (`floor/deck/platform-modules.ts`) know a Query's return wells and a Router's strip.
- **One highlight.** The page gives the painter one list, `LiveView.highlights`, of a target and its tone. Every target glows the same way (`floor/effects/glow.ts`): a rim one art pixel wide round its sprite, and a wash over it.

  | Tone | Look | When |
  | --- | --- | --- |
  | `hover` | white rim and wash | the pointer is over something the tool in hand acts on |
  | `selected` | blue rim | its window is open, or it is the first end of a cable being laid |
  | `remove` | red rim and wash | a click would remove it |

- **One table of tools.** A tool names the kinds of target it acts on (`wanted` in `ui/floor/CampaignFloor.svelte`). The target under the pointer glows and a click acts on that same target. Select opens a module or a building, Move picks up a module, Fiber takes a building, Remove takes a module, a building or a cable. The green and red cells of a module being fitted or carried are a separate preview (`CellMark`).
- **Removing.** Every removal goes through `removeTarget`, and Undo puts back what it took with its cables. A right-click removes the module under the pointer with any tool, and does nothing anywhere else. The Remove tool removes what glows red: the module under the pointer, or the whole platform over an empty cell. Delete removes the open module, else the open building.

## Running the project

```bash
cd app
npm install
npm run dev          # dev server at localhost:5173
npm run build        # production build
npm run check        # compile budget, dead source, types
npm run test         # shared engine contracts
```

## Key pages
- `/` — main menu
- `/campaign` — the campaign floor

## Campaign difficulty

Design Campaigns like chess puzzles. Give the player a specific position, a reason to change it and a small set of consequential moves. Keep routine infrastructure in place. Expose equipment and settings that support a plausible experiment anywhere in the scenario. Keep that menu stable across goals.

Count independent decisions whose consequences interact. A machine and its required cable usually represent one decision. Aim for roughly two or three linked decisions across a New Grad Campaign and three to five in Junior. A quick first goal works when a later goal makes players reconcile earlier choices. Let harder puzzles grow through conflicting constraints, competing designs and timing. Reserve a full construction kit for genuinely open play.

A single safe outcome can make an excellent puzzle. Show why reasonable alternatives fail through measured evidence. Accept any design that meets the promises. The optional experiment should help the player interpret a result and leave a real decision to make. See docs/game/curriculum.md and the Campaign playtest report.

### Architectural independence

Explicit strategy selectors can help in Tutorials and introductory New Grad puzzles. In Junior and harder Campaigns let players compose familiar components, routes and independent policies. For example, let delivery filters and read sources produce a hybrid feed. Name the pattern in the debrief. Keep routine machinery installed and the available choices bounded.

Check whether a label gives away the solution, whether general controls can express it, and whether every setting matters to the lesson. Try an incomplete design, a plausible inefficient one and alternative wins. Require visible consequences and grade customer outcomes. Remove unrelated tuning and avoid turning one answer selector into several disguised ones.

### Reuse the pieces

Design a new position using familiar parts. Inventory what earlier boards teach and try different traffic, records, wiring, faults and budgets first. A familiar control can be explicit and still make a good puzzle. Check what it does in combination. Keep routine setup installed. Tutorials may preset operations that Campaigns let players compose.

Grade the observed outcome. Keep example designs in playtest notes, separate from the grader. Verify that a plausible incomplete or expensive alternative fails for a visible reason.

Keep requirements for one evolving system inside its scenario. For a genuine sequel across difficulties, bridge from the earlier outcome and make direct entry understandable. Sharing a company alone does not make a sequel.
