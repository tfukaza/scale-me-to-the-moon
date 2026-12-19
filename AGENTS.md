# Scale Me to the Moon — Development Conventions

## Top priority — one entity, one visual identity, one simulation

**Check the [Entity gallery](http://localhost:5173/gallery) and its [source register](app/src/lib/gallery/index.ts) before adding or changing any entity, sprite or animation.** Search by name, role, asset and related equipment. Inspect the poses, variants and source, then visit its playable floor. Reuse and repair the shared original. If the gallery does not cover a real entity, register it with the change. Verify the updated gallery and actual gameplay. See the [gallery checklist](docs/game/entity-gallery.md).

**Apply this before changing any level, sprite, mechanic, layout or replay.** A player who learns a machine in the Tutorial must recognize it and predict its behavior in the largest factory. This applies across Campaign, practice, workshops and every browser size. Resolve conflicts in the shared source. Record unresolved differences in the [identity audit](docs/game/entity-identity-audit.md), [viewport review](docs/game/viewport-identity-audit.md) or [simulation inventory](docs/game/engine-coverage-audit.md).

- Use the [same platform tiles](http://localhost:5173/gallery#deck-tile) and [fiber modem](http://localhost:5173/gallery#works-fiber) in every level. Draw the deck with `factory/deck-sprites.ts`, the public connection with `pallet/works/modem.ts` and its loading bed with `pallet/works/uplink.ts`. Reuse the [Node.js platform](http://localhost:5173/gallery#works-platform) and its modular sockets wherever the player programs a service. Size the camera for the arm and its two strands. Keep internal benches without public traffic internal.
- Use the [same PostgreSQL vault](http://localhost:5173/gallery#works-pg) for every standalone table. Reuse `pallet/vault.ts`, `pallet-vault.png` and the registered 3×3 base. The standby adds the replication coupling. Compare the primary, replica, drawing archive and workshop desk **against each other** as well as across viewports. A passing phone comparison alone can hide a different model on another floor.
- Identify each entity by its job and physical type. Reuse its model, sheet, frame lookup, pivot, footprint, ports, depth and motion on every floor. Never choose a skin or behavior by scenario, goal, display name, rank, camera, screen size or DPR. Reuse registered parts for icons and inspectors. Let measured state, installed equipment and actual part variants explain visual changes.
- **One Node.js platform.** Use the same modular grid for every Node.js application, open or closed. Start at 4×4 by default. Follow the [resizable roof design](docs/game/node-platforms.md#resizing-the-roof) so players can drag the footprint larger or smaller in whole tiles. Keep the modules at their registered size across every valid footprint. Build programs with `game/resources/node-program.ts` and resolve contacts through `module-grid.ts`. Use `grid-floor.ts` for their real fittings and `service-grid.ts` for a fixed service span. Show only work that the simulation actually ran. Keep processor count, concurrency, Pod replicas and roof size independent. Use the shared platform for every footprint.
- Build scale by repeating recognizable machines, as in a factory game. Keep the editable Node.js platform and its connected modules for application and query logic. A host supplies slots. A Pod runs a copy of a service. Scaling a service should replicate its program. Keep the program accessible from its machines. A compact host, the program and the Kubernetes controller have distinct jobs.
- **Fabric connects panels.** Use ordinary fiber for a point-to-point link and for every building lead into a Fabric panel. Adjacency to a trunk, crossing it or standing beside a panel never attaches a building. A shared panel accepts individual fibers without a separate Switch. Keep a clear aisle around full-size cabinets. A bank places the same panels and explicit fibers a player could place by hand.
- Carry data between buildings as directional light pulses **inside physical cable sprites**. Use the actual payload to color the signal. Keep address-only reads neutral. Show the actual part at a machine, on its belt or at delivery. Preserve the measured flight interval, fork, direction and interrupted distance. Never invent traffic to animate a connected cable.
- Every playable path runs through the shared simulation engine. Show the same captured events in the world, inspector, replay and score. A renderer may project a machine or sample recorded motion. Never give a level its own clock, processing model, query behavior, or estimated results.
- Before adding an entity, locate its earlier use. When changing a shared entity, compare the same idle, busy and failed or recovered state across two installations and desktop and phone, including a fractional DPR. Check the actual pixels and service events. Keep a remaining discrepancy open until verified.

## Every puzzle uses the same rules

**Apply this to every mechanic change, scenario edit, new goal, balance pass and bug fix, whoever proposes it.** Players solve a puzzle by combining existing rules. The same equipment, operations, inputs, state and seed must produce the same behavior on every floor. Never add an exception for one scenario or goal, even as a temporary fix.

1. **Start with the puzzle.** Name the player decision, the existing rules it combines and the customer outcome that will reveal the tradeoff. First try changing the starting position, records, traffic, incident, budget or target. If every sensible design wins, change the pressure or retire the goal. A clever early design may keep winning.
2. **Keep each change in its layer.** A scenario declares equipment, inputs, objectives and feedback as data. An application composes reusable typed operations such as read, enqueue, retry and write. The shared engine owns time, scheduling, capacity, storage, failures and measurements. Every change to a mechanic belongs in the shared implementation and applies wherever its conditions hold.
3. **Extend the shared rules only when needed.** If a rule is missing, implement it once in the shared engine or shared operation library. Demonstrate it with a second, unrelated workload. A small synthetic example is enough. If you touch an existing exception, replace it with a general rule or remove the dependency on it.
4. **Grade what happened.** Compare measured outcomes with declared promises. Accept every qualifying build. Use the same evidence for replay, visuals and coaching. Never force the intended answer, script a failure or alter the run to meet a target.

Scenario IDs, goal numbers, rank, labels and progress can select content, navigation and saves. **They must never decide how work executes or scores.** This applies in adapters, profiles, graders, UI and replay as well as the engine. A callback, magic flag, hard-coded layout check or special multiplier for one puzzle still violates this rule.

**Cable length is visual.** Each crossing has the latency of its logical link, independent of tile distance, bends, zoom or camera. Animate from the measured departure to the measured arrival. A longer drawing moves faster on screen. Keep queue waits, bandwidth, service time, additional calls, actual regional links and interruptions separate. Verify the same topology on a compact and a spread-out floor. Both runs must have identical timestamps, results and cost.

For example, to expose a shortage of workers, send a burst of rocket orders through the existing queue. Let actual worker slots, service time and the pickup deadline determine which orders finish. Never make the last order late just because this is goal three.

For [client satisfaction](docs/game/user-system.md), vary personal expectations through reusable profile data. Keep one outcome per intent across retries and status checks. Freeze the entitled answer at the operation’s cutoff using confirmed memory or independent ground truth. Never let the player’s storage or route define the expected answer, or leak it into requests. Only an actual delivery can satisfy a waiting pilot.

**Keep people and machines separate.** Use the shared Customers list for measured visits. Show each person once at the replay cursor. Selecting them reveals their expectation, current satisfaction and a short reason. Keep queues, CPU, storage and request traces in the service view. When only group totals exist, label them as groups. Never invent individual histories.

For [blueprint library puzzles](docs/game/blueprint-library.md#one-postgres-building-per-table), each Postgres building represents one table. Fit Join on Node.js and bind fields on the connected buildings. A customer ticket describes the action, address and requested fields independently of the player's layout. Grow demand by combining the shared slots and operations. Never add a special handler for one requested rocket part. Use the [shared catalog](docs/game/blueprint-library.md#disassemble-and-assemble) in both directions. Validate the whole value before releasing one layer of named slots. Preserve supplied optional parts. A schema rejection must leave the old record intact and be distinguishable from a lost packet.

**Before finishing**, trace one failure and one win to the shared rules. Check that renaming or reordering the puzzle leaves a fixed run unchanged and that changing only a grading threshold leaves the work unchanged. State which rules the puzzle reused and where any new behavior lives. See [simulation boundaries and examples](docs/game/simulation-engine.md#three-responsibilities-for-every-scenario).

**Keep the rocket visible as the architecture grows.** Name the part the customer saves or requests. A read carries its address. The returned light pulse and delivered pallet show the actual stored or cached variant, even when wrong. Keep that vocabulary on large installations. Add a capability, dependency or failure mode before raising the traffic again, unless fleet sizing is itself the lesson.

**Buildings must teach the right mental model.** Trace the customer’s request and reply separately from scheduling, health checks, discovery and telemetry. A cable, stop, queue or actuator implies real work at that machine. Show only the participants in each measured exchange. In Kubernetes the control plane arranges placement. The service routes application traffic to ready Pods, which handle the work. A stable fleet should keep serving while the scheduler sits still. Test a placement without traffic and a busy service without new placements. Verify both directions on the actual floor with the inspector closed.

## Greenfield campaign

This is a greenfield game. Change the curriculum, retire weak puzzles and replace awkward interfaces when the game improves. Old scenario counts, menus, names and save formats are design history. Keep useful work and compatible progress where practical. Never apply an old win to a different challenge.

The playable Campaign is `/campaign`. Start in `app/src/lib/pallet/works/course.ts` and the rank profiles beside it. The Tutorial and individual workshop boards can exercise smaller skills independently.

Design each Campaign scenario as one long-running system design interview. Give the player a team, a concrete rocket order or schematic, and a simple first promise. Each follow-up tests their installed architecture with a new capability, audience, failure or limit. Prefer a few substantial scenarios per rank. Four to six goals is a useful starting point. Extend a scenario when the new question depends on the existing design. Start a new one when ownership or the architecture really changes.

- Keep the same physical equipment, cables, settings and placement across goals. Change the demand or incident. Start a fresh deterministic measurement with the player's build. Explain which promises still apply and which the customer has renegotiated.
- Let the floor teach. A saved edit must have a reader, a queued job must have a worker, and a Pod must fit on a host. Prefer fitting, wiring and moving things on the platform. Keep diagnostics optional.
- Play from the first goal through the last. Replay the previous passing build under the next workload. Record the customer consequence, a passing alternative and what the player should infer. A clever early design can keep working. If every sensible build coasts through, revise or remove the follow-up.

## High priority — one pixel grid for all artwork

Every piece of pixel art in a scene must share the same pixel size and grid origin. This includes backgrounds, stars, the moon, satellites, wordmarks, platforms, machines, cables, particles and animated frames. A single art pixel spans the same whole number of physical display pixels on both axes across all layers.

- Align game objects to the world grid. A pallet, packet box or individual part has a **½×½ tile** footprint. A [Node.js module](docs/game/node-platforms.md#programming-the-roof) occupies **1×1 tile** by default. Intake sits on an edge. Call and SQL occupy **1×3 whole tiles** along one edge, with Send on the left and two return wells to its right when facing the rim from the work area. Adjacent modules touch. Use the orthographic deck axes for machines, loads and moving parts. Rotate the model in world space. Never turn it to face the camera.
- Design each module as one coherent machine. Bake its fixed base and independently moving hardware as separate, registered sprites from the same 3D model and camera. Give each lift, belt and diverter its own measured motion. Two tickets can drive different parts of the same module at once. Verify overlap against the assembled model. Keep half-tile cargo independent and cables between buildings.
- Use the shared density calculation in `app/src/lib/factory/pixel-density.ts` and `--art-unit`. Snap positions, motion and tile origins to that grid. Apply camera zoom consistently to the whole world.
- Use the same desktop sprites on phones. For the same state, keep the same sheet, frame, pivot, cable anchors and depth order. Screen width and device density never select alternate artwork. Zoom the whole scene out in integer physical pixel steps. At the one-pixel minimum, reframe the camera or rearrange the floor and controls. Preserve usable touch targets. Use nearest-neighbor sampling and disable smoothing.
- Verify alignment in screenshots at desktop and phone sizes, including fractional device pixel ratios, after resizing and during motion. Check the actual rendered pixel widths where layers meet.

### Art direction and playtest evidence

Redesign existing sprites, interfaces and mechanics when it makes the work easier to follow. Aim for a 1950s launch range with painted metal, nickel, cream instruments and small futuristic accents. Let moving hardware reveal what the system is doing. Keep a part’s identity through the whole trip. Separate a receipt for admission from delivery of a finished job.

Review each building, module, load and mechanism in place. Ask a second agent to critique the handoff with labels hidden. Track observed states and untested cases in the [art playtest log](docs/game/art-playtest-loop.md). Record every new demo in the playable game on the space platform, with the neighboring buildings and their real cables in view. Use isolated renders for internal sprite inspection only.

## Release project structure

The active SvelteKit game lives in `app/`. Every level, drill, sandbox and the tutorial runs on one engine in `src/lib/game/`: `engine/` holds the clock, the event queue, ids and seeded draws, `stations/` says what each kind of machine does with a packet, `resources/` holds the shared queues, worker slots, stores, locks and logs, and `traffic.ts` is the packet record the floor plays back. The rocket campaign uses `src/lib/pallet/works/PalletWorks.svelte` and `playback.ts` to replay measured orders. Its scenarios share the board library and application profiles with practice. Models and profile data live in `src/lib/factory/`, `src/lib/campaign/` and `src/lib/redundancy/`; `startPaceLoop` in `src/lib/ui/pace-loop.ts` plays the floor. Placeables live in `src/lib/game/placeables/` (see CLAUDE.md, "Add or change a placeable"). A page hands the player a model and never runs a timer of its own. Workshop applications receive their operational profile through `bindBoard`, which removes curriculum metadata before measurement. See [the simulation architecture](docs/game/simulation-engine.md) for the current component inventory.

The Classic simulator is a source archive outside the app. Keep its runtime, UI and tests out of active imports and release builds. Historical class names in the examples below refer to that archived implementation.

## Architecture principles

### One shared simulation core, profiles for differences

Follow [Every puzzle uses the same rules](#every-puzzle-uses-the-same-rules). Look in `app/src/lib/game/` and the shared factory transport and service code before adding behavior. Workshop registration strips curriculum metadata in `bindBoard`. Keep this boundary intact when adding application operations.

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
- **No array allocation in hot paths.** Use in-place compaction (`writeIdx` pattern) instead of `.filter()` or `.splice()` in loops. Keep every frame within budget.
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

### Game time
- Calendar scenarios use the same millisecond clock with hourly accounting and 24-hour days. At 1×, one simulated day plays in 250 real milliseconds. Report actual simulated durations and quote fictional infrastructure rates per day. Remeasuring starts a fresh portfolio with the edited policy and the same workload.
- The engine runs in **realistic simulated milliseconds**: a 4 ms hop is 4 ms in the model, in its metrics and on screen.
- **Pace** (`app/src/lib/game/pace.ts`) decides how slowly those milliseconds play on the floor. Changing the pace or the speed never changes an outcome.
- **Animation** targets 30 fps across gameplay, previews and new recordings. Sample the existing frame callback with `app/src/lib/ui/animation-frames.ts`. Share the sampled time across layers. Keep input, exact seeks, simulated deadlines and scoring independent of frame rate.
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

Use declarative profiles for the starting position, permitted equipment, requests, incidents and promises. Campaign goals share one installation and tool palette. Keep authoring metadata separate from the operational profile. See [Every puzzle uses the same rules](#every-puzzle-uses-the-same-rules).

## Design system

- **Fonts:** Super Pixel Bitmap throughout the game with Pixelify Sans as the pixel fallback. Use the shared game typography tokens in `app/src/lib/ui/lunar.css`.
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
- `/` — main game
- `/gallery` — search game entities, inspect poses and open the art source or playable floor
- `/campaign` — long-running rocket scenarios across all four ranks
- `/shipyard` — opens [Sky prints](docs/game/scripts/sky-prints.md), the Staff scenario after Moonshot
- `/tutorial` — independent guided workshop
- `/preview/factory-windows` — factory design preview
- `/guide` — learning guide (backend concepts)
- `/guide/[id]` — individual guide article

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
