# Scale Me to the Moon — Development Conventions

### Three responsibilities for every scenario

1. **Universal engine** owns simulated time, seeded events, resource state, latency, queueing, failures, storage behavior and measured observations. The same machine receiving the same operations under the same conditions must behave identically across floors.
2. **Application profile** defines what requests mean. Compose reusable operations for routing, key selection, reads, writes, authorization, delivery and retries. Resolve player-facing choices to typed operations at this boundary. Use the shared resources and clock.
3. **Scenario profile** supplies the starter board, allowed buildings and settings across all goals, application selection, records, traffic, timed incidents, objectives, grading and feedback. Keep these definitions declarative. Goals can change the workload and targets while retaining the scenario's available tools.

Before writing a new puzzle, identify the existing pieces it recombines and record which layer owns each proposed change. A new mechanism needs a second example using unrelated data. Check that renaming the story and menu labels leaves the simulation unchanged, changing a target only changes grading, and the same operations reproduce the same measurements with a fixed seed. Test a plausible failure and a passing design. Run the engine boundary and simulation profile tests. Never branch on curriculum identifiers in shared behavior, copy a machine implementation into a profile, or add a second clock.

## High priority — one pixel grid for all artwork

Every piece of pixel art in a scene must share the same pixel size and grid origin. This includes backgrounds, stars, the moon, satellites, wordmarks, platforms, machines, cables, particles and animated frames. A single art pixel spans the same whole number of physical display pixels on both axes across all layers.

- Use the shared density calculation in `app/src/lib/factory/pixel-density.ts` and `--art-unit`. Snap positions, motion and tile origins to that grid. Apply camera zoom consistently to the whole world.
- Choose native sprite variants or rasterize at the target grid resolution when composition changes. Never independently stretch sprites to arbitrary viewport percentages. Use nearest-neighbor sampling and disable smoothing. Pixelated filtering alone cannot correct a mismatched scale.
- Verify alignment in screenshots at desktop and phone sizes, including fractional device pixel ratios, after resizing and during motion. Check the actual rendered pixel widths where layers meet.

## Release project structure

The active SvelteKit game lives in `app/`. Every level, drill, sandbox and the tutorial runs on one engine in `src/lib/game/`: `engine/` holds the clock, the event queue, ids and seeded draws, `stations/` says what each kind of machine does with a packet, `resources/` holds the shared queues, worker slots, stores, locks and logs, and `traffic.ts` is the packet record the floor plays back. Models and their profile data live in `src/lib/factory/`, `src/lib/campaign/` and `src/lib/redundancy/`. One loop in `src/lib/ui/GameShell.svelte` plays every floor and every measurement; a page hands it a model and never runs a timer of its own. The floor renderer lives alongside the factory UI. `src/lib/game/__tests__/engine-rules.test.ts` enforces these rules. See [the simulation architecture](docs/game/simulation-engine.md) for the current component inventory.

The Classic simulator is a source archive outside the app. Keep its runtime, UI and tests out of active imports and release builds. Historical class names in the examples below refer to that archived implementation.

## Architecture principles

### One shared simulation core, profiles for differences
Any change to how the simulation behaves goes into the shared core (`app/src/lib/game/` and the shared factory transport and service code) so every level, drill and sandbox gets it. A scenario, level or use case customizes behaviour only through profile data (plans, offers, settings), never through its own copy of simulation logic.

- ❌ Don't patch one level's model to change how requests queue, travel or are counted.
- ✅ Change the shared class or function, and expose the difference as a profile value the level sets.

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
- Use **vitest** for unit tests.
- Test files in `__tests__/` directories adjacent to the code they test.
- Each class gets its own test file.
- Use helper functions like `makePacket()` to create test data.
- Test edge cases: buffer full, queue full, pool exhausted, budget compounding.
- Run with `npx vitest run` (from the `app/` directory).

### Visual/integration testing with Playwright MCP
- **PixiJS canvas interactions cannot be tested via Playwright.** PixiJS uses WebGL hit testing and its own pointer event system. DOM-level `click()`, `dblclick()`, or `dispatchEvent(new PointerEvent(...))` do NOT reach PixiJS node containers. Playwright's `page.click()` fires DOM events that PixiJS ignores.
- **Workaround for testing PixiJS-triggered UI:** Add temporary keyboard shortcuts (e.g., press 'o' to force open a popup) to trigger Svelte state changes without going through PixiJS. Verify the UI renders, then remove the shortcuts.
- **What Playwright CAN test:** DOM overlays (HUD, tooltips, side panels, popups), scenario switching via `<select>` elements, slider inputs, page navigation, and screenshot verification.
- **What requires manual testing:** Node clicking/dragging, double-click to open popup, packet clicking for tooltips, adapter port clicking, canvas panning/zooming.
- **Use `browser_take_screenshot`** to verify visual state. Use `browser_console_messages` to check for errors. Use `browser_run_code` for complex interactions.
- **Use `browser_fill_form`** with `type: "slider"` to change the traffic rate slider programmatically.
- **Always `sleep` after navigation** before taking screenshots — give the simulation a few seconds to generate visible traffic.

### Scenarios
- Scenarios are pure data (no logic). They define nodes, edges, user profiles, and routing rules.
- Each scenario has a `ScenarioDef` with all the information needed to instantiate a simulation.
- Scenarios should be self-documenting — labels, IPs, and routing rules should make the topology clear.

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
npm run test         # vitest (unit tests)
npm run test:watch   # vitest in watch mode
```

## Key pages
- `/` — main game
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

Grade the observed outcome. A reference design is a test fixture. Verify that a plausible incomplete or expensive alternative fails for a visible reason.

Number direct sequels in the shared series registry across difficulties. Keep each subtitle, give returning players one bridge from the earlier outcome and keep direct entry understandable. Sharing a company alone does not make a sequel. Preserve IDs and progress.
