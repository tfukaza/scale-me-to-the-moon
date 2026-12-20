# Scale Me to the Moon — Development Conventions

## Every puzzle uses the same rules

Follow [the shared-engine rule in AGENTS.md](AGENTS.md#every-puzzle-uses-the-same-rules) for every gameplay change, scenario edit, balance adjustment and bug fix. Build puzzles from existing operations, equipment, workloads and measured promises. Implement missing mechanics once in the shared engine and demonstrate reuse with unrelated data. Never introduce a scenario or goal exception in a model, adapter, grader, replay or UI. Accept every design that meets the measured promises.

## Release project structure

The active SvelteKit game lives in `app/`. Every level, drill, sandbox and the tutorial runs on one engine in `src/lib/game/`: `engine/` holds the clock, the event queue, ids and seeded draws, `stations/` says what each kind of machine does with a packet, `resources/` holds the shared queues, worker slots, stores, locks and logs, `traffic.ts` is the packet record the floor plays back, and `placeables/` holds every ploppable thing (see below). Models and their profile data live in `src/lib/factory/`, `src/lib/campaign/` and `src/lib/redundancy/`. One loop, `startPaceLoop` in `src/lib/ui/pace-loop.ts`, plays every floor; a page hands it a model and never runs a timer of its own. `WorkshopCamera` in `src/lib/render/` projects world positions onto the 2D orthographic floor. The visible game is the main menu and `/campaign`. The campaign floor is `src/lib/pallet/live/LiveWorks.svelte`: every level runs as a live service on `LiveFloor` (`src/lib/game/live/`) from the moment it opens, and is won by keeping its promises for an unbroken stretch (see [Live service](docs/game/simulation-engine.md#live-service)). See [the simulation architecture](docs/game/simulation-engine.md) for the current component inventory.

The Classic simulator is a source archive outside the app. Keep its runtime, UI and tests out of active imports and release builds. Historical class names in the examples below refer to that archived implementation.

## Add or change a placeable

Buildings, roof modules and cables are placeables (`app/src/lib/game/placeables/`). Each type is one entry in `catalog.ts`; every instance is an entity with an id, that definition and one `WorldPoint`. See [Placeables](docs/game/simulation-engine.md#placeables).

1. **Facts about a type** (name, roles, footprint, ports, art family, badge, shop price and tier, roof grid, module service time): edit its entry in `catalog.ts`. Nothing else stores these. Campaign equipment, product names, roof timings and pad footprints read them from there.
2. **A new type**: add a catalog entry. Campaign pads name it with `type` (`{ kind: 'cache', name: 'Redis', type: 'redis' }`); generic pads leave `type` out and `padType` in `pallet/works/pad-type.ts` gives them the standard building for their job.
3. **Placing, moving, removing, mounting or cabling**: go through `Floor` in `floor.ts`. It checks footprints and port protocols; don't edit entity lists by hand. On the live campaign floor, go through `LiveFloor` (`game/live/live-floor.ts`), which checks the change on its `Floor` and then applies it to the running service. `floor-board.ts` decides what each building, roof and cable runs as. Roof cells take their position from `Platform.cellPosition`.
4. **A building's controls**: a campaign socket (`Socket` in `pallet/works/types.ts`) is one control on one pad. What it controls is at most one kind from `ControlKinds` (a router arc, a roof cell, a Pod gauge, …); a socket with none is a plain choice of parts, a dial when `dial` is set, a cable when it has a `jack`. To add a kind, add it to `ControlKinds` and `kindSet` and handle it where it is read.
5. **Engine kinds**: the installation builder's sixteen machine kinds (price, capacity, which kinds a cable may feed) are in `game/placeables/engine-kinds.ts`. A catalog building that can be bought there names one in `shop.kind`; `factory/topology.ts` keeps `machines`, `Kind` and `compatible` as views.
6. **How it looks**: on the live campaign floor, `spriteOf` in `pallet/live/live-paint.ts` draws a building with the factory machine sprite of its catalog `badge` or `art` (when one is registered in `factory/machine-sprites.ts`), or else of its engine kind. New art means a new sprite sheet registered there. The Server platform (its module deck at its own size, via `roofRenderer`), PostgreSQL (the vault) and the launch dock (the lunar crane) have their own painters in `live-paint.ts`; their old machine sheets were deleted, so never draw them with `machineSprite`. A sheet stands with its base's ground center (`sheetFoot`: column 68, 38 px above the frame's bottom) on the building's deck point, and the catalog footprint is the base the art stands on (2 tiles for a standard sheet), so cables plug into the visible base.
7. **How it behaves**: machine behavior belongs in the shared engine (`game/stations/`, `game/resources/`), never in a scenario or the renderer. A server platform runs its modules in the shared app station (`game/stations/modules.ts`, routing by `walkModules` in `module-grid.ts`) on every floor; a cable on a platform is its In's or Call's connector (`game/placeables/ports.ts`).

## Architecture principles

### One shared simulation core, profiles for differences

Use the [simulation boundaries](docs/game/simulation-engine.md#three-responsibilities-for-every-scenario). Profiles supply data. Application code composes shared operations. Machine behavior belongs in `app/src/lib/game/` and shared factory services.

### Simulation is pure logic, rendering is separate
The game simulation (`src/lib/game/`) has zero dependencies on PixiJS, Svelte, or DOM. It operates on plain TypeScript classes and interfaces. The floor renderer reads simulation state and draws it. UI components (`src/lib/ui/`) overlay the canvas as Svelte components.

**This separation is strict: simulation owns the state + the math, the visual layer is read-only.** Any aggregation, history tracking, derived statistics, or counter advancement must live inside the simulator (typically the relevant node class, e.g. `ServerNode.getMonitoringSnapshot()`). PixiJS / Svelte do not "compute" anything — they consume snapshot objects and draw them. Concretely:
- ❌ Don't iterate `compute.allTasks` from a Svelte `$effect` to compute per-rule counts. The popup brought itself to its knees once doing exactly this — every push/shift on a $state ring buffer fired a notification per element.
- ✅ Add a method like `ServerNode.getMonitoringSnapshot()` that returns a fresh, fully-aggregated object. The popup runs one rAF, calls the method, assigns to a single `$state`, and renders.
- ❌ Don't keep `ruleHistory` arrays inside Svelte components. They're sim state.
- ✅ Keep ring buffers in the node, sample them on the sim's tick, expose via the snapshot.

This rule extends to PixiJS too: renderers like `ProcessRenderer` and `InternetBoxRenderer` read `compute.allTasks` and the agent simulation each frame, but they never *advance* state. If a renderer needs derived data (e.g. live concurrency per rule), expose it from the simulator.

### Modular classes with clean interfaces
Each game concept is its own class with a clear API:
- `Adapter.enqueueSend(packet)` returns `boolean` (true if accepted, false if buffer full)
- `ProcessingQueue.enqueue(packet, time)` returns `boolean`
- `ConnectionPool.tryAcquire()` returns `boolean`
- `DataStore.write(key, size)` returns `boolean`
- `GameNode.onPacketProcessed(packet, edges)` returns `EmitResult[]`

Callers decide what to do with failures. Classes don't reach into each other's internals.

### No god classes
The Simulation class is a thin orchestrator (~200 lines) that composes subsystems. It does not contain game logic — that lives in the node classes, compute engine, adapter, etc.

### Nodes own their behavior
Each node type (ServerNode, DatabaseNode, CacheNode, etc.) implements `onPacketProcessed()` with its specific logic. The simulation doesn't switch on node types — it calls the virtual method.

ServerNode is special: it uses `ComputeEngine` instead of `ProcessingQueue` for two-phase processing (parse → wait for DB → respond).

## Coding conventions

### TypeScript
- Strict types. **Never use `as any`** — use type guards instead:
  ```typescript
  // BAD: (node as any).store
  // GOOD:
  function hasStore(node: GameNode): node is GameNode & { store: DataStore } {
    return 'store' in node && (node as any).store !== null;
  }
  if (hasStore(node)) { node.store.usedBytes; } // type-safe
  ```
- Interfaces for data shapes, classes for behavior.
- `readonly` on fields that shouldn't change after construction.
- Use `type` imports (`import type { ... }`) when importing only type information.

### DRY: Extract repeated patterns into base classes
When the same code pattern appears in 3+ files, extract it:
```typescript
// BAD: repeated in every node type
const srcEdge = meta.sourceEdgeId
  ? edges.find(e => e.id === meta.sourceEdgeId)
  : edges.find(e => e.to === this.def.id);

// GOOD: extracted to GameNode base class
const srcEdge = this.findArrivalEdge(edges, meta.sourceEdgeId);
```
The GameNode base class provides: `findArrivalEdge()`, `findReturnEdge()`, `findOutgoingEdge()`, `emitBack()`, `emitForward()`.

### Use Set for membership checks, Array for ordered/random access
```typescript
// BAD: O(n) per check, gets worse as the list grows
if (!this.writtenKeys.includes(key)) { this.writtenKeys.push(key); }

// GOOD: O(1) membership check + separate list for random access
if (!this.writtenKeysSet.has(key)) {
  this.writtenKeysSet.add(key);
  this.writtenKeysList.push(key);
}
```

### Performance
- **No array allocation in hot paths.** Use in-place compaction (`writeIdx` pattern) instead of `.filter()` or `.splice()` in loops. The game runs at 60fps — every frame matters.
  ```typescript
  // BAD: creates new array every frame
  this.packets = this.packets.filter(p => p.id !== arrivedId);
  
  // GOOD: in-place compaction, zero allocations
  let writeIdx = 0;
  for (let i = 0; i < this.packets.length; i++) {
    if (this.packets[i].id !== arrivedId) {
      this.packets[writeIdx++] = this.packets[i];
    }
  }
  this.packets.length = writeIdx;
  ```
- **Reusable arrays in classes.** For methods called every frame, declare arrays as class fields and `.length = 0` to reset instead of creating new arrays:
  ```typescript
  private _activeTasks: ComputeTask[] = []; // allocated once
  tick(dt: number) {
    this._activeTasks.length = 0; // reuse, no GC
  }
  ```
- **Object pooling for PixiJS.** The renderer pools dot Graphics objects. Never create/destroy Graphics objects per frame.
- **Single-pass counting.** When counting packets per edge, do one pass over all packets with a Map, not `.filter()` per edge.
- **Bounded arrays.** Any array that grows over time must have a cap (e.g., `writtenKeys` capped at 500, `processedTimestamps` pruned by time window).
- **Use Maps for lookups, not .find().** Build `Map<id, object>` in the constructor or once per frame, not `.find()` per packet.
- **Amortize expensive operations.** E.g., only `splice()` timestamp arrays when >50% is stale, not every frame.

### Common pitfalls caught in this project
1. **Passthrough nodes sending responses back the wrong way.** When a gateway/firewall/loadbalancer receives a response, it must go to the *incoming* edge (toward internet), not the *arrival* edge (where it just came from). Use `findReturnEdge()` not `findArrivalEdge()` for response routing in passthrough nodes.
2. **Connection pool deadlocks.** Never hard-block on pool exhaustion. A full pool should degrade performance (add latency) or drop, not freeze the queue. Pool-blocked items in a queue prevent other items from being processed, causing cascading deadlock.
3. **Queue modification during iteration.** Never push/splice the queue array while iterating over it. Process finished items into a separate list, then remove after iteration.
4. **Multiple edges from the same node.** `.find()` returns the first match. If a node has multiple outgoing edges (e.g., internet → CDN and internet → firewall), `.find(e => e.from === nodeId)` always returns the first one. Be explicit about which edge you want.
5. **sourceEdgeId confusion.** `meta.sourceEdgeId` is set when a packet enters a node's processing queue. It's the edge the packet arrived on. For passthrough nodes, the response should NOT go back on this edge — it should go to a *different* incoming edge. For database/cache/queue nodes, the response SHOULD go back on this edge.
6. **Large `{#snippet}` blocks in a big component.** Svelte checks each style rule against every place a snippet might render, and it counts every child component with a non-literal prop as such a place. The old campaign floor once took 53 s to compile this way. Put a large markup block in a child component instead. `npm run check` fails when any component takes more than 5 s to compile (`app/scripts/compile-budget.mjs`).

### Game time
- The engine runs in **realistic simulated milliseconds**: a 4 ms hop is 4 ms in the model, in its metrics and on screen.
- **Pace** (`app/src/lib/game/pace.ts`) decides how slowly those milliseconds play on the floor. Changing the pace or the speed never changes an outcome.
- Show simulated time to the player as it is. There is no display scale to apply.

### Testing

Run `npm test`, `npm run check` and `npm run build` from `app/`. Keep Vitest focused on two shared contracts.

- [Simulation engine](app/src/lib/game/__tests__/simulation-engine.test.ts) covers clock ordering, deterministic replay, resource behavior and the connection between registered boards and the engine. Exercise new mechanics with small synthetic workloads.
- [Rendering engine](app/src/lib/pallet/works/__tests__/render-engine.test.ts) covers projection, shared anchors, depth and pointer alignment. Register world positions and footprints through `WorkshopCamera` so artwork and controls use the same geometry.

Add a case only for a distinct framework invariant. Keep class-by-class cases, source scans, per-goal answers and golden recordings out of the suite. Play the actual game to evaluate balance, feedback and visual seams. Record useful observations in the relevant study.

### Visual/integration testing with Playwright MCP
- **PixiJS canvas interactions cannot be tested via Playwright.** PixiJS uses WebGL hit testing and its own pointer event system. DOM-level `click()`, `dblclick()`, or `dispatchEvent(new PointerEvent(...))` do NOT reach PixiJS node containers. Playwright's `page.click()` fires DOM events that PixiJS ignores.
- **Workaround for testing PixiJS-triggered UI:** Add temporary keyboard shortcuts (e.g., press 'o' to force open a popup) to trigger Svelte state changes without going through PixiJS. Verify the UI renders, then remove the shortcuts.
- **What Playwright CAN test:** DOM overlays (HUD, tooltips, side panels, popups), scenario switching via `<select>` elements, slider inputs, page navigation, and screenshot verification.
- **What requires manual testing:** Node clicking/dragging, double-click to open popup, packet clicking for tooltips, adapter port clicking, canvas panning/zooming.
- **Use `browser_take_screenshot`** to verify visual state. Use `browser_console_messages` to check for errors. Use `browser_run_code` for complex interactions.
- **Use `browser_fill_form`** with `type: "slider"` to change the traffic rate slider programmatically.
- **Always `sleep` after navigation** before taking screenshots — give the simulation a few seconds to generate visible traffic.

### Scenarios

Use declarative profiles and keep story, rank, progress and goal identity out of execution and scoring. See [the authoring rules](AGENTS.md#every-puzzle-uses-the-same-rules).

### Add a level

A campaign level is a `LiveLevel` in `src/lib/campaign/live/` and nothing else:

1. Give it a starting `FloorRecord` (buildings with catalog types and deck positions, cables between them), the `palette` of types the player may add, its request classes, a `timeline` of loop and random events (`burst`, `outage` of a building or a zone, `hotKey`), and optional settings: `economy`, `meters` (window), `copies` (replica warm-up), `zones` (sites an outage takes down whole), `scaleWarmMs` and `autoscale` (whether the inspector offers the autoscaler).
2. Promise shared meters only (`goals`, each `atLeast` or `atMost`, `once` for a milestone) and set `holdMs`, the unbroken stretch that wins it.
3. Add it to a chapter and the chapter to `course.ts`.
4. Play it: the starting floor should fail, and at least one honest design should hold on several seeds. Tune with a scratch Vitest that opens `LiveFloor.open(setupOf(level, seed))`, runs reference `FloorCommand`s and checks `world.won`; then play it in the browser. If the level needs behavior the engine lacks, add it once to the shared engine (a station, a resource, an event kind or a meter) and never to the level.

## Design system

- **Fonts:** Space Mono for headings/labels/metrics, Geist for body text.
- **Colors:** Monochrome primary (`#1b2332`). Accents only for status (green/orange/red/blue).
- **Flat:** No box shadows. Borders and spacing for hierarchy.
- **Canvas for graphics, Svelte for UI.** Nodes/edges/dots on PixiJS canvas. Menus/panels/tooltips as Svelte overlays.
- Design tokens in `theme.css` as CSS custom properties.

## Running the project

```bash
cd app
npm install
npm run dev          # dev server at localhost:5173
npm run build        # production build
npm run test         # shared engine contracts
npm run test:watch   # vitest in watch mode
```

## Key pages
- `/` — main menu
- `/campaign` — the live campaign floor
