# Scale Me to the Moon — Development Conventions

## Project structure

```
backend_game/
├── SPEC.md, DESIGN.md, POC.md, README.md   — project documentation
├── docs/                                     — detailed spec documents
├── app/                                      — SvelteKit application
│   ├── src/lib/game/                         — simulation engine (pure logic, no rendering)
│   │   ├── types.ts                          — all interfaces, type aliases, constants
│   │   ├── simulation-v2.ts                  — thin orchestrator (~200 lines)
│   │   ├── compute.ts                        — ComputeEngine (vHz CPU budget model)
│   │   ├── adapter.ts                        — Adapter (per-edge network I/O)
│   │   ├── queue.ts                          — ProcessingQueue (simple countdown queue)
│   │   ├── pool.ts                           — ConnectionPool (acquire/release tracking)
│   │   ├── store.ts                          — DataStore (key-value with LRU/FIFO eviction)
│   │   ├── routing.ts                        — RoutingEngine (rule matching, IP resolution)
│   │   ├── transport.ts                      — PacketTransport (wire physics)
│   │   ├── users.ts                          — UserManager (user profiles, spawn timing)
│   │   ├── requests.ts                       — RequestTracker (timeouts, fulfillment)
│   │   ├── stats.ts                          — StatsCollector (per-node/edge metrics)
│   │   ├── nodes/                            — one class per node type
│   │   │   ├── base.ts                       — GameNode abstract base class
│   │   │   ├── server.ts, database.ts, ...   — node implementations
│   │   │   └── index.ts                      — factory function + re-exports
│   │   ├── scenarios/                        — scenario definitions (data, not logic)
│   │   └── __tests__/                        — unit tests (vitest)
│   ├── src/lib/renderer/                     — PixiJS rendering (canvas)
│   ├── src/lib/ui/                           — Svelte UI components (DOM overlays)
│   │   ├── theme.css                         — CSS custom properties (design tokens)
│   │   └── *.svelte                          — Button, Card, GameHUD, NodeSidePanel, etc.
│   ├── src/lib/guide/                        — learning guide content
│   └── src/routes/                           — SvelteKit pages
```

## Architecture principles

### Simulation is pure logic, rendering is separate
The game simulation (`src/lib/game/`) has zero dependencies on PixiJS, Svelte, or DOM. It operates on plain TypeScript classes and interfaces. The renderer (`src/lib/renderer/`) reads simulation state and draws it. UI components (`src/lib/ui/`) overlay the canvas as Svelte components.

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

### Game time
- All game logic uses **inflated time** (1 game-ms ≈ 100 real-world ms) for visual clarity.
- All **displayed values** are divided by `DISPLAY_TIME_SCALE = 100` to show realistic numbers.
- Never show raw game-time to the player. Always scale for display.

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
npm run test         # vitest (unit tests)
npm run test:watch   # vitest in watch mode
```

## Key pages
- `/` — main game
- `/preview` — design system preview
- `/guide` — learning guide (backend concepts)
- `/guide/[id]` — individual guide article
