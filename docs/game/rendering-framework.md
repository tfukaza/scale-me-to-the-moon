# Classic rendering framework proposal

This design describes the archived Classic simulator. For active development, see [Workshop world coordinates and depth](workshop-world-space.md), [WorkshopCamera](../../app/src/lib/pallet/works/workshop-camera.ts) and the [renderer tests](../../app/src/lib/pallet/works/__tests__/render-engine.test.ts).

Unified node + connection rendering framework. Combines:
1. **Design** — *what* and *why* (root-causes, target model, visual rules, deletion list).
2. **Implementation plan** — *how* and *when* (file-by-file, phase-by-phase).

Each phase ships independently and pays back its own cost.

---

## 1. Design

### Context

The renderer works for one tuned scenario (Moonberry Pi) but is fragile in a way that will block adding a 2nd server, a 9th pipeline, inline editing, or any new container node type. Two unrelated decisions are the root cause; everything else in this doc is downstream of them.

**Root cause 1 — two coordinate systems with no shared transform.**
`GameRenderer.worldContainer` holds nodes at scenario coords; each server's interior holds a `ProcessRenderer` whose `worldContainer` applies a `fitWorld` scale + offset (`app/src/lib/renderer/process-renderer.ts:495`). Anything bridging the two does manual world↔container math:

- `boundaryStubGraphics` per-frame redraw computes `queueLocalX = queuePos.x - serverNode.x` etc. via `pr.getNodeWorldPos(...)` (`app/src/lib/renderer/renderer.ts:965`).
- `alignPortToContainerAdapter` overrides the Y of grid-computed ports because the wire and the boundary adapter live in different spaces (`app/src/lib/renderer/renderer.ts:369`).

**Root cause 2 — no node-owned visuals.** Decorations (rings, glows, fills, stub lines) are stored as parallel `Map<nodeId, Graphics>` siblings of the node, not as children of the node visual:

- `boundaryStubGraphics`, `boundaryAdapterRings` (`renderer.ts:154`)
- `nodeGlowOverlay`, `adapterQueueRings`, `queueBufferFills` (`process-renderer.ts:166,178,180`)

Every frame, render code looks them up by id and redraws. The drawing logic doesn't live with the thing it decorates.

The two combine into compounding pain: any new container node type needs its own per-frame stub bookkeeping in two coord systems, plus its own parallel decoration maps. Adding a 2nd server multiplies the glue.

### Goal

A unified framework where:

1. Every visible thing is a **NodeVisual** with declared ports and self-owned decorations. No external `Map<id, Graphics>` lookups in the per-frame path.
2. **Adapters are first-class nodes** — same `NodeVisual` machinery as servers/databases — with `inside` and `outside` ports. The boundary `10.0.0.2` adapter and the shared inner `__shared__adapter-in` collapse into one node type with two placement variants.
3. **Connections are a single primitive** — one `Connection` class draws every line. Default geometry is **orthogonal with rounded corners** and optional arrowheads. Pair-lines (forward/reverse), bezier, and straight are options on the same class.
4. **Connections are declarative** — `from: nodeId.portId, to: nodeId.portId` — and auto-thread through container adapters. `internet → server.queue` becomes `internet → server/adapter@10.0.0.2 → server/queue` with no stub line.
5. **One coordinate system per node tree.** `fitWorld`'s implicit scale goes away; container interiors are laid out 1:1 in the parent's local space.
6. **Layout is declarative** via named slots inside container nodes. No hardcoded `header / pipelines / storage` switch.
7. **Node visuals follow consistent rules** (sizing, corner radius, header, icon, snap-to-grid). The framework enforces them so they can't drift again.

### The model

#### NodeVisual

A class hierarchy: `NodeVisual` → {`SimpleNode`, `ContainerNode`, `AdapterNode`, `RelayNode`, `LandmarkNode`, `QueueBufferNode`, …}. Each instance owns:

- A Pixi `Container` for its body + children. **The container's parent is the visual's logical parent** (server container's child = inner adapter's pixi container). Pixi's existing world-vs-local transform becomes the single source of truth — no manual `getNodeWorldPos` math, no fitWorld scaling.
- A `ports: Record<portId, PortSpec>` declared statically per node type, optionally extended per-instance.
- A flat `decorations: Decoration[]` list. Each Decoration has its own `update(snap)` method and Graphics children. Replaces the parallel `Map<id, Graphics>` stores entirely.
- An `update(snapshot)` method called once per frame from the registry walk. Replaces `drawBoundaryAdapterRing`, `updateBoundaryStubLine`, the per-Map redraw passes inside `ProcessRenderer`, and the icon switch in `renderer.ts:1112`.

#### Per-frame walk

One pass per frame: for each registered visual, call `visual.update(simNode.getRenderSnapshot())`. The visual sets its own positions / decoration values; Pixi handles the GPU upload on its next render tick.

```ts
abstract class NodeVisual<S = unknown> {
  readonly id: string;
  readonly container: Container;
  readonly ports: Record<string, PortSpec>;
  abstract layout(bounds: Rect): void;        // resolve port coords
  abstract update(snapshot: S): void;          // per-frame, snapshot-driven
}
```

The framework owns the registry: one `NodeVisual` per node id, walked in tree order each frame. Snapshots come from the simulation (`getMonitoringSnapshot`-style methods on the sim node), so the visual never reaches into sim internals.

#### PortSpec

```ts
type PortSpec =
  | { kind: 'side';   side: 'left'|'right'|'top'|'bottom'; align?: SlotRef | number }
  | { kind: 'inside'; slot: SlotRef; anchor?: 'top'|'bottom'|'center' }
  | { kind: 'corner'; corner: 'tl'|'tr'|'bl'|'br' }
  | { kind: 'proxy';  through: NodeRef; port: PortRef };  // forwarded port
```

The framework computes coords from the spec exactly once per layout pass. There is no "default then override" — the override hook (`alignPortToContainerAdapter`) deletes. The `proxy` kind is how a container exposes the port of its boundary adapter as one of its own ports.

#### AdapterNode (first-class)

```ts
defineNode('adapter', {
  size: { width: 52, height: 52 },
  ports: {
    outside: { kind: 'side', side: 'left' },   // toward parent's exterior
    inside:  { kind: 'side', side: 'right' },  // toward parent's interior
  },
  decorations: ['queue-ring', 'ip-label', 'arrow'],
  update: (self, snap: AdapterSnapshot) => {
    self.dec('queue-ring').setRatio(snap.queue.usedRatio);
    self.dec('ip-label').setText(snap.ip);
  },
});
```

Both flavors of adapter today collapse into this one type:

- The boundary `10.0.0.2` adapter (`renderer.ts:840-874`) is an `AdapterNode` placed at the server's `left-edge` slot, aligned with `pipelines`.
- The shared inner `__shared__adapter-in` (`process-graph.ts:103-113`) is the same `AdapterNode` placed at an interior slot.
- The loopback `127.0.0.1` adapter (`renderer.ts:793-823`) is the same node placed at a `bottom-edge` slot.

The ring, label, arrow, and circle are children of the adapter's container — no `boundaryAdapterRings` map lookup needed.

#### ContainerNode + slots

```ts
defineNode('server', {
  layout: 'container',
  size: { width: 1080, height: 760 },
  slots: {
    header:       { region: 'top',         height: 32 },
    'adapter-in': { region: 'left-edge',   alignWith: 'pipelines' },
    pipelines:    { region: 'middle',      height: 528, layout: 'flow-rows' },
    storage:      { region: 'bottom',      height: 200 },
  },
  ports: {
    'in@10.0.0.2':   { kind: 'proxy', through: 'adapter-in.adapter', port: 'outside' },
    'out@127.0.0.1': { kind: 'inside', slot: 'storage', anchor: 'top' },
  },
});
```

Scenarios attach child nodes to named slots; the layout solver positions them. `flow-rows` is the layout strategy currently implemented in `process-graph.ts:43-55` (`ROW_HEIGHT`, `X_SPACING`, `X_START`) — it becomes one strategy among several.

`fitWorld`'s implicit scale (`process-renderer.ts:495`) is replaced by a slot-bounded 1:1 layout. `fitWorld` survives only as a clamp-to-fit fallback for oversized content.

#### Connection (the single line primitive)

One class draws every line. Six call sites collapse into instances of it. **Default geometry is orthogonal with rounded corners and optional arrowheads** — the most common case matches the most common style without configuration.

```ts
new Connection({
  from: { x, y, side: 'right' },        // PortInfo-shaped — feeds in directly from grid.ts
  to:   { x, y, side: 'left' },
  geometry: 'orthogonal',                // default — rounded Manhattan paths
  // | 'straight'                        // direct line, e.g. loopback ethernet
  // | 'bezier'                          // smooth curves, e.g. internet-box agent flows
  style: {
    color, width,
    alpha?, dash?: { len, gap },
    cornerRadius?: number,               // default 4 — applied at every corner
  },
  pair?:  { offset: 5, reverseStyle? },  // forward/reverse double-line (replaces drawOffsetPolyline)
  arrow?: { at: 'end' | 'start' | 'both', size },
});
```

Public surface:
- `.container` — the Pixi Container to add to the scene
- `.pointAt(t, direction)` — replaces `interpolatePolyline` lookups for packet animation
- `.update(from, to)` — re-route when endpoints move
- `.destroy()`

Replaces:

| Today | Becomes |
|---|---|
| `drawEdges` + `drawOffsetPolyline` (`renderer.ts:1163`) | `Connection` with `pair: { offset: 5 }` |
| `drawConnections` (`process-renderer.ts:1171`) | one `Connection` per pipeline link |
| Loopback ethernet line (`renderer.ts:781`) | `Connection` geometry `straight` |
| Boundary stubs (`renderer.ts:947`) | `Connection` geometry `orthogonal` (deleted entirely in phase 3) |
| Internet-box bezier curves (`internet-box-renderer.ts:438`) | `Connection` geometry `bezier` |
| `boundaryStubGraphics` per-frame redraw | the regular registry walk |

#### Connection wiring (declarative)

Higher-level: scenarios declare ports as data, `connect()` ties them together, the framework instantiates a `Connection` and routes through container adapters automatically:

```ts
connect('internet.out',                'server.in@10.0.0.2');
connect('server.in@10.0.0.2',          'server.pipelines.shared-queue.in');
connect('server.pipelines.relay.out',  'server.in@10.0.0.2');
connect('server.out@127.0.0.1',        'pi-db.in@127.0.0.1');
```

Because the adapter is a real node parented under the server's Pixi container, the connection `server.in@10.0.0.2 → server.pipelines.shared-queue.in` is just a regular `Connection`. No `boundaryStubGraphics`. No coordinate conversion.

### Visual consistency rules

The current code has accreted three independent sizing systems, four corner radii, two icon systems, and inconsistent grid snapping. The framework standardizes these. Each rule ships with a single source of truth.

**Snap-to-grid.** `GRID_SPACING = 20` is the only spacing constant. **All node positions and all port positions snap to it.** Today this happens inconsistently — `snapToGrid` is called on drag (`renderer.ts:432`) and on multi-port distribution (`grid.ts:140-162`) but not on scenario-defined positions or `process-renderer` inner nodes. The framework applies snap once, in the layout pass, to everything.

**Sizing.** One source of truth per node type, defined in the registry:

```ts
defineNode('server',  { size: { width: 1080, height: 760 } });
defineNode('database', { size: { width: 160,  height: 120 } });
defineNode('adapter', { size: { width: 52,   height: 52  } });   // boundary
defineNode('adapter-inner', { size: { width: 28, height: 28 } }); // loopback / shared
```

Scenarios *override* via `containerSize` when they need a non-default container. Process nodes — trigger, queue-buffer, relay, landmark — get registry defaults too. The hardcoded `NODE_WIDTH=160 / NODE_HEIGHT=120` constants and per-type widths in `process-renderer.ts:1005` collapse into defineNode calls.

**Corner radius.** One global constant: `CORNER_RADIUS = 8`. Applied to every roundRect-shaped node body. Container nodes don't get a special radius — visual hierarchy comes from size, not from a 12-vs-8 switch. Today's mix of `{4, 6, 8, 12}` collapses to one value.

**Header bars.** A node's registry entry declares `header: 'normal' | 'compact' | 'none'`:
- `'normal'` → 32px header strip, label + stats
- `'compact'` → 22px header (current process-renderer style), label only
- `'none'` → no header

The framework draws the header strip itself; node subclasses don't re-implement it.

**Icon system.** One icon system: emoji-as-Text (current process-renderer style). The Graphics-path icons in `renderer.ts:1064-1143` (10+ hand-drawn shapes) are removed. Reasons: emoji icons are simpler to author, render at any size, accessible to designers, stay consistent across node tiers. Each defineNode entry declares its `icon: string` (e.g. `'🌐'`, `'🗄️'`).

**Adapter rendering.** One `AdapterNode` class with two registry entries:
- `'adapter'` (boundary form, radius 26, ring decoration enabled)
- `'adapter-inner'` (loopback / shared form, radius 14, no ring)

The empty-stub `buildAdapterNode` in `process-renderer.ts:628` deletes.

**Decoration rules.** A node's registry entry declares which decorations attach:

```ts
defineNode('server', { decorations: ['queue-bar', 'cpu-meter'] });
defineNode('adapter', { decorations: ['queue-ring', 'ip-label', 'arrow-glyph'] });
defineNode('trigger', { decorations: ['count-badge', 'pulse-glow'] });
```

Decorations are children of the node's container, not external Maps. Today's `nodeGlowOverlay`, `queueBufferFills`, `boundaryAdapterRings`, `adapterQueueRings`, `nodeQueueBars`, `nodeCountText` parallel maps all delete.

### Reused building blocks

The framework builds on what exists rather than replacing it:

| Existing | File | Used as |
|---|---|---|
| `NodeDef`, `EdgeDef`, `NodeType` | `app/src/lib/game/types.ts:9` | Extended with `ports` + `slots`. |
| `PortInfo`, `PortSide`, `computePortPositions` | `app/src/lib/game/grid.ts:71` | The single port resolver. No more overrides. |
| `ProcessNodeDef`, `ProcessConnectionDef`, `ProcessPort` | `app/src/lib/renderer/process-renderer-types.ts:34` | Promote to top-level (drop the `Process` prefix). |
| `getPortPos` | `app/src/lib/renderer/process-renderer.ts:1081` | Canonical port→coord resolver. |
| `interpolatePolyline` | `app/src/lib/renderer/renderer.ts:1360` | Reused by the unified edge renderer. |
| `SegmentDef` flow layout | `app/src/lib/renderer/process-renderer-types.ts:53` | The `flow-rows` slot layout strategy. |
| `getMonitoringSnapshot` pattern | (sim nodes — see CLAUDE.md) | Every NodeVisual takes a snapshot, never reads sim internals. |

### What deletes when this lands

Each item below is a candidate for removal once the corresponding phase ships. Anyone making rendering changes today should treat these as **temporary glue** and not extend them.

| Deletes | Anchor |
|---|---|
| `boundaryStubGraphics` Map + `setupBoundaryAdapterStub` + `updateBoundaryStubLine` | `renderer.ts:154,950,965` |
| `boundaryAdapterRings` + `drawBoundaryAdapterRing` | `renderer.ts:883` |
| `alignPortToContainerAdapter` | `renderer.ts:369` (✅ done in phase 1) |
| `nodeGlowOverlay`, `adapterQueueRings`, `queueBufferFills`, `queueBufferTexts`, `nodeCountText` parallel maps | `process-renderer.ts:166-182` |
| `nodeQueueBars` parallel map | `renderer.ts:109` |
| Per-type Graphics-path icon switch (10+ shapes) | `renderer.ts:1064-1143` |
| Per-type widths/heights switch | `process-renderer.ts:1005-1035` |
| Hardcoded `NODE_WIDTH=160 / NODE_HEIGHT=120` constants | `renderer.ts:17` |
| `containerSize` ad-hoc binary switch | `renderer.ts:595` |
| `ProcessRenderer.fitWorld` (typical-case scaling) | `process-renderer.ts:495` (kept only as fallback clamp) |
| `drawEdges`, `drawOffsetPolyline`, `drawConnections`, internet-box bezier loop, loopback line draw, boundary stub draw | replaced by `Connection` instances |
| Empty-stub `buildAdapterNode` | `process-renderer.ts:628` |
| Mixed corner radii (4, 6, 8, 12) | replaced by single `CORNER_RADIUS=8` |

### Until this lands

When making rendering changes today, prefer:
- Adding to `ProcessRenderer`'s existing per-frame draw cycle instead of spawning a new top-level `Graphics` in `GameRenderer`
- Re-using `getNodeWorldPos` (`process-renderer.ts:291`) for cross-coord queries rather than recomputing `fitWorld` math by hand
- Treating `boundaryStubGraphics` and the parallel `Map<nodeId, Graphics>` stores as **TEMPORARY GLUE** — every entry there is a candidate for deletion when the framework lands. Don't add new entries
- Following the rule from CLAUDE.md: simulation owns state and math; the visual layer is read-only. New per-frame stub bookkeeping is a smell — it almost always means a missing `getXxxSnapshot` method on the sim node

---

## 2. Implementation plan

### Constraints that apply to every phase

- The Moonberry Pi scenario must look identical after each phase (same pixels, same animations, same packet timing). Visual regressions are caught by `npm run dev` + manual screenshot comparison and by the existing test suite (`npx vitest run`).
- No `as any`. Define new types in `app/src/lib/game/types.ts` or a new `app/src/lib/renderer/framework/` directory. Use type guards.
- No new `Map<id, Graphics>` parallel stores. If a phase wants to add one, that's the signal to start the phase that retires it.
- Run `npx vitest run` and `npm run build` before each phase merges.
- No new entries to the deletion list — every phase only removes from it.

**Status:** Phase 1 ✅ done (port specs as data; `alignPortToContainerAdapter` deleted). Next up: Phase 0 (Connection primitive — discovered post-phase-1 that line standardization needs to land before phase 2 to make adapter migration cleaner).

### Phase 0 — `Connection` primitive

**Goal:** One class draws every line in the renderer. Default geometry is **orthogonal with rounded corners and optional arrowheads**. Replaces 6 ad-hoc drawing call sites.

**Files**

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/connection.ts` (new) | The `Connection` class. Owns its `Container`, `Graphics`, computed path. Geometries: `'orthogonal'` (default, rounded), `'straight'`, `'bezier'`. Optional `pair`, `arrow`. Public: `pointAt(t, dir)`, `update(from, to)`, `destroy()`. |
| `app/src/lib/renderer/framework/connection-paths.ts` (new) | Pure path-building functions: `orthogonalPath(from, to, cornerRadius)`, `bezierPath(from, to)`, `pairOffset(path, offset)`, `applyArrowhead(graphics, point, dir, size)`. Reuses `polyline.ts` helpers. |
| `app/src/lib/renderer/framework/__tests__/connection.test.ts` (new) | Geometry, pointAt across geometries, arrow placement, pair offset. |
| `app/src/lib/renderer/renderer.ts` | Migrate `drawEdges` + `drawOffsetPolyline` → one `Connection` per edge. Migrate loopback line + boundary stub. Replace `interpolatePolyline(path, t)` calls in `drawDots` with `connection.pointAt(t, dir)`. |
| `app/src/lib/renderer/process-renderer.ts` | Migrate pipeline `drawConnections` → `Connection` per pipeline link. Dashed/arrowed variants set on the spec. |
| `app/src/lib/renderer/internet-box-renderer.ts` | Migrate agent→button bezier curves → `Connection` with `geometry: 'bezier'`. Stub-line tails → `Connection` with `geometry: 'straight'`. |

**Design rules baked into the primitive**

- **Rounded corners by default** at every Manhattan turn (`cornerRadius=4`, configurable). Both directions of a turn use the same radius — no more outer-arc vs inner-needle asymmetry.
- **Orthogonal is the default geometry**. Omitting `geometry` gives orthogonal+rounded.
- **One stroke API** — width, color, alpha, dash all live in `style`. No per-call-site `stroke({...})` variations.
- **Animation goes through `pointAt`**. Callers don't reach into a raw path array. The renderer's `edgeForwardPaths` and `edgeReversePaths` Maps delete (replaced by `connection.pointAt`).

**Migration order within Phase 0** — each step is a green-on-green checkpoint:

1. Land `Connection` + `connection-paths` + tests with no callers.
2. Migrate the **loopback ethernet line** (`renderer.ts:781`) — simplest geometry, no animation.
3. Migrate the **boundary stub** (`renderer.ts:947`) — orthogonal, no animation. (Will delete entirely in Phase 3.)
4. Migrate **main edges** (`drawEdges` + `drawOffsetPolyline`, `renderer.ts:1163,1180`) — orthogonal pair-line + animation via `pointAt`.
5. Migrate **process-renderer pipeline connections** (`process-renderer.ts:1171`) — orthogonal single-line, dashed variants, arrows.
6. Migrate **internet-box bezier flows** (`internet-box-renderer.ts:438`) — bezier geometry.

**Deletes**

- `drawOffsetPolyline` (`renderer.ts:1180`).
- `drawEdges`'s manual two-pass forward/reverse loop (`renderer.ts:1163`).
- `edgeForwardPaths` and `edgeReversePaths` Maps + their recomputation passes.
- Manual orthogonal path building inside `process-renderer.ts:1171-1232`.
- Manual `bezierCurveTo` calls in `internet-box-renderer.ts:438-490`.

**Verification**

- `npx vitest run` — all green.
- `svelte-check` — no new errors over baseline.
- Dev server screenshot: every existing line type renders pixel-close (rounded-corner change is intentional).

**Risk:** Medium. Six call sites but the primitive is self-contained — each migration step is independently revertable. The intentional visual change is **all corners now consistently rounded**.

### Phase 1 — Promote ports to data ✅ DONE

**Goal:** Replace the `alignPortToContainerAdapter` Y-override with a declarative port spec on `NodeDef`. Grid resolves it; no override phase.

**Files**

| File | Change |
|---|---|
| `app/src/lib/game/types.ts` | New `PortSpec` type; add `ports?: Record<string, PortSpec>` to `NodeDef`. New `EdgeDef.fromPortId?` / `toPortId?`. |
| `app/src/lib/game/grid.ts` | `computePortPositions` consults `node.ports[edge.fromPortId]` (or `toPortId`) before falling back to grid distribution. |
| `app/src/lib/game/scenarios/basic-blog.ts` | Server `nodes` entry gets `ports: { 'in@10.0.0.2': {...}, 'out@127.0.0.1': {...} }`. Two edges set `fromPortId`/`toPortId`. |
| `app/src/lib/renderer/renderer.ts` | Delete `alignPortToContainerAdapter` (lines 369–392) and its call sites (lines 363–364). |

**New types**

```ts
// types.ts
export type PortSpec =
  | { kind: 'side'; side: PortSide; y?: number; x?: number }
  | { kind: 'inside'; x: number; y: number; side: PortSide };
// Phase-1 spec is intentionally narrow — slot refs and 'corner'/'proxy'
// kinds land in phase 5.
```

For Moonberry Pi, the boundary 10.0.0.2 spec is computed once from `containerSize` using the same math as today's `alignPortToContainerAdapter`. Move that math into a helper:

```ts
// app/src/lib/game/layout.ts (new file)
export function pipelineCenterY(c: { width: number; height: number }, type: NodeType): number {
  const interiorH = c.height - CONTAINER_HEADER_H;
  const pipelineH = Math.max(120, interiorH - (type === 'server' ? PIPELINE_BOTTOM_RESERVE : 0));
  return -c.height / 2 + CONTAINER_HEADER_H + pipelineH / 2;
}
```

**Resolution rule (grid.ts)**

```ts
// Inside computePortPositions, before falling back to side-slot distribution:
const portId = end === 'from' ? edge.fromPortId : edge.toPortId;
const spec = portId && node.ports?.[portId];
if (spec) {
  result.set(`${edge.id}-${end}`, resolvePortSpec(node, spec));
  continue;
}
```

`resolvePortSpec` returns `PortInfo` in world coords, taking `node.x/y` + the spec's relative offsets.

**Risk:** Low. The change is one helper function + one resolution branch in grid.ts. If wires misalign, revert is 4 files.

### Phase 2 — `AdapterNode` class

**Goal:** Build the first-class adapter visual, self-owning its ring. Migrate three existing adapter constructions onto it.

**New directory:** `app/src/lib/renderer/framework/`. Initially: `node-visual.ts`, `adapter-node.ts`.

**Files**

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/node-visual.ts` (new) | Abstract `NodeVisual<S>` base class: owns `container: Container`, `ports`, abstract `update(snap: S)`. |
| `app/src/lib/renderer/framework/adapter-node.ts` (new) | `AdapterNode` extends `NodeVisual<AdapterSnapshot>`: builds circle + ring + label + arrow as children; updates ring color/arc from the snapshot. |
| `app/src/lib/game/nodes/server.ts` | New `getAdapterSnapshot(edgeId): AdapterSnapshot` method returning ring ratio + IP + arrow direction. |
| `app/src/lib/game/nodes/database.ts` | Same. |
| `app/src/lib/renderer/renderer.ts` | Replace inline adapter construction (`renderer.ts:793–823` loopback, `840–874` boundary) with `new AdapterNode(...)`. Replace `boundaryAdapterRings`-based ring update with `adapterNode.update(snap)`. Delete `boundaryAdapterRings` map and `drawBoundaryAdapterRing`. |
| `app/src/lib/renderer/process-renderer.ts` | Inner shared adapter (`__shared__adapter-in`) becomes an `AdapterNode`. Delete `adapterQueueRings` map + the ring-redraw loop at line 329. |

**New types**

```ts
// node-visual.ts
export abstract class NodeVisual<S = unknown> {
  readonly id: string;
  readonly container: Container = new Container();
  abstract readonly ports: Record<string, PortSpec>;
  abstract layout(bounds: Rect): void;
  abstract update(snapshot: S): void;
  destroy() { this.container.destroy({ children: true }); }
}

// adapter-node.ts
export interface AdapterSnapshot {
  ip: string;
  arrow: '↔' | '↕';
  queueRatio: number;       // 0..1
  variant: 'boundary' | 'inner' | 'loopback';
}

export class AdapterNode extends NodeVisual<AdapterSnapshot> {
  readonly ports = {
    outside: { kind: 'side', side: 'left'  } as const,
    inside:  { kind: 'side', side: 'right' } as const,
  };
  layout(bounds: Rect) { /* size + position */ }
  update(snap: AdapterSnapshot) { /* ring color + arc, label text */ }
}
```

**Migration order:**

1. Land `NodeVisual` base + `AdapterNode` with no callers.
2. Migrate the **inner shared adapter** first (simplest coordinate space).
3. Migrate the **boundary 10.0.0.2 adapter**. Verify ring still animates and color thresholds still work (red ≥0.9, orange ≥0.6, green otherwise).
4. Migrate the **loopback 127.0.0.1 adapter**.
5. Delete `boundaryAdapterRings`, `drawBoundaryAdapterRing`, `adapterQueueRings` and their loops.

**Verification**

- Pause game, ratio=0 → ring drawn faint backdrop only.
- Crank traffic to overflow → ring turns red and arc fills 360°.
- Ring center sits exactly on the boundary circle center.

**Risk:** Medium. Three adapter call sites; if pixels move, the snapshot diff catches it.

### Phase 3 — One coord system inside the server

**Goal:** Drop `fitWorld`'s scale for the typical case so the boundary adapter and inner shared adapter are in the same coord space. The manual stub line becomes a regular declared edge.

**Files**

| File | Change |
|---|---|
| `app/src/lib/renderer/process-renderer.ts` | `fitWorld` becomes `clampToFit`: only scales **down** if content exceeds bounds, never scales up. Default scale is 1.0; offset is computed from interior origin only. |
| `app/src/lib/game/process-graph.ts` | Pipeline X/Y constants are recalibrated to fit the server's interior at 1:1. The shared adapter sits at the container's left edge in container-local coords. |
| `app/src/lib/renderer/renderer.ts` | Remove the post-process-renderer-fit `getNodeWorldPos` calls; query the inner adapter's port directly via the framework. Delete `boundaryStubGraphics`, `setupBoundaryAdapterStub`, `updateBoundaryStubLine`. |
| `app/src/lib/game/scenarios/basic-blog.ts` | Add a real edge: `boundary-adapter → shared-queue` (declared, not stub). |

**Why this is safe to do after phase 2**

After phase 2, both adapters are `AdapterNode` instances with stable `outside`/`inside` ports. Once `fitWorld` no longer warps the inner adapter's coords, both adapters live in the same coord system as the container. The connection from boundary's `inside` port to the queue's `in` port is just a regular edge.

**Verification**

- The two boundary stub lines (forward + return) disappear from the source but remain visually present (now drawn by the regular edge renderer).
- Resize the browser. The stub line used to depend on `getNodeWorldPos` recomputing each frame; the regular edge renderer already handles this.

**Risk:** Medium-high. Touching `fitWorld` is the riskiest change because it's the foundation for inner content sizing. Mitigation: ship the scale-1.0 path behind a flag for one PR cycle.

### Phase 4 — `NodeVisual` registry + self-owned decorations

**Goal:** Every node is a `NodeVisual` subclass. Decorations (`nodeGlowOverlay`, `queueBufferFills`) become children of their owning visual. The renderer drives a single `for (const v of registry) v.update(snap)` per frame.

**Files**

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/` (extend) | New subclasses: `SimpleNode`, `ContainerNode`, `LandmarkNode`, `QueueBufferNode`, `RelayNode`. |
| `app/src/lib/renderer/framework/registry.ts` (new) | `NodeVisualRegistry`: holds `Map<id, NodeVisual>`, factory dispatch by `node.type`, single per-frame walk. |
| `app/src/lib/renderer/process-renderer.ts` | Replace per-Map redraw loops with registry walk. Delete `nodeGlowOverlay`, `queueBufferFills` Maps. |
| `app/src/lib/renderer/renderer.ts` | Replace `buildSimpleNode` icon switch (`renderer.ts:1112+`) with subclass dispatch. The `containerSize` binary at `renderer.ts:595` becomes a registry factory call. |
| `app/src/lib/game/nodes/*.ts` | Each sim node type adds its `getRenderSnapshot()` returning the data its visual needs. |

**Snapshot pattern (per CLAUDE.md)**

```ts
// nodes/server.ts
getRenderSnapshot(): ServerSnapshot {
  return {
    cpu: this.compute.utilization(),
    queueDepth: this.queue.length,
    pipelines: this.pipelineSnapshots(),
    adapters: this.adapterSnapshots(),
  };
}
```

The visual's `update(snap)` is read-only against this snapshot — never reaches into sim internals.

**Verification**

- All decorations animate identically to pre-phase. Specifically: landmark glow pulse, queue buffer fill height, packet count text.
- Frame timing: registry walk should be **faster** than the parallel Map walks because there's one container traversal instead of three.

**Risk:** Medium. Lots of files touched but each subclass migration is independent. Ship one subclass per PR if needed.

### Phase 5 — Slot system + declarative `defineNode` / `connect`

**Goal:** Land the API the design sketches. Container interiors become declarative.

**Files**

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/define-node.ts` (new) | `defineNode(type, schema)` registers a node class with slots + ports. Returns the constructor. |
| `app/src/lib/renderer/framework/slots.ts` (new) | Slot resolver: takes a container's `slots` schema + outer `Rect`, returns named-rect Map. Implements regions: `top`, `bottom`, `left-edge`, `right-edge`, `middle`. Implements layouts: `flow-rows`, `single`. |
| `app/src/lib/game/scenarios/basic-blog.ts` | Server node uses the new declarative form. Connections use `connect('a.port', 'b.port')`. |
| `app/src/lib/game/process-graph.ts` | Pipeline-row math (`ROW_HEIGHT`, `X_SPACING`) becomes the implementation of the `flow-rows` slot layout strategy. |
| `app/src/lib/renderer/renderer.ts` | The `containerSize` switch at `renderer.ts:595` becomes a registry factory call dispatched on `node.layout`. |

**New API**

```ts
// framework/define-node.ts
export function defineNode(type: string, schema: NodeSchema): NodeClass;

interface NodeSchema {
  layout: 'simple' | 'container' | 'adapter';
  size?: { width: number; height: number };
  slots?: Record<string, SlotSpec>;
  ports?: Record<string, PortSpec>;
  decorations?: DecorationSpec[];
  update?: (self: NodeVisual, snap: unknown) => void;
}

interface SlotSpec {
  region: 'top' | 'bottom' | 'left-edge' | 'right-edge' | 'middle';
  height?: number; width?: number;
  alignWith?: SlotRef;
  layout?: 'single' | 'flow-rows';
}
```

`PortSpec` gains the `proxy` and `corner` kinds reserved in phase 1.

**Verification**

- Add a second container node type (e.g., a "worker pod") to a test scenario using only `defineNode`. It should render correctly with no changes to `renderer.ts`.
- Moonberry Pi pixels unchanged.

**Risk:** High in volume but low in subtlety. The hard work was done in phases 1–4; this is mostly relocating data into a structured form.

---

## Cross-phase verification checklist

After each phase merges:

- [ ] `npx vitest run` (from `app/`) — all green
- [ ] `npm run build` — green
- [ ] `npm run dev`, load `/`, screenshot full canvas, diff against pre-phase screenshot
- [ ] Open Moonberry Pi popup (press `o` if PixiJS click is needed per CLAUDE.md Playwright caveat), screenshot popup, diff
- [ ] Crank traffic slider to 100%, screenshot — ring colors should match pre-phase
- [ ] `git grep` the deletion list to confirm the symbols deleted in this phase no longer appear

## Rollout order recommendation

Phases 1 and 2 are decoupled — they could ship in parallel or reordered. Phase 3 hard-depends on phase 2 (needs `AdapterNode`'s stable inside/outside ports). Phase 4 is independent of phase 3 but naturally lands after, since once both adapters are visuals (phase 2), generalizing the pattern is the obvious next step. Phase 5 depends on phase 4's registry.

Default order: 1 → 2 → 3 → 4 → 5. Total: 5 PRs over an estimated 1–2 weeks of focused work.
