# Unified node + connection rendering framework

## Context

The renderer works for one tuned scenario (Moonberry Pi) but is fragile
in a way that will block adding a 2nd server, a 9th pipeline, inline
editing, or any new container node type. Two unrelated decisions are
the root cause; everything else in this doc is downstream of them.

**Root cause 1 — two coordinate systems with no shared transform.**
`GameRenderer.worldContainer` holds nodes at scenario coords; each
server's interior holds a `ProcessRenderer` whose `worldContainer`
applies a `fitWorld` scale + offset (`app/src/lib/renderer/process-renderer.ts:495`).
Anything bridging the two does manual world↔container math:

- `boundaryStubGraphics` per-frame redraw computes
  `queueLocalX = queuePos.x - serverNode.x` etc. via
  `pr.getNodeWorldPos(...)` (`app/src/lib/renderer/renderer.ts:965`).
- `alignPortToContainerAdapter` overrides the Y of grid-computed
  ports because the wire and the boundary adapter live in different
  spaces (`app/src/lib/renderer/renderer.ts:369`).

**Root cause 2 — no node-owned visuals.** Decorations (rings, glows,
fills, stub lines) are stored as parallel `Map<nodeId, Graphics>`
siblings of the node, not as children of the node visual:

- `boundaryStubGraphics`, `boundaryAdapterRings`
  (`app/src/lib/renderer/renderer.ts:154`)
- `nodeGlowOverlay`, `adapterQueueRings`, `queueBufferFills`
  (`app/src/lib/renderer/process-renderer.ts:166,178,180`)

Every frame, render code looks them up by id and redraws. The drawing
logic doesn't live with the thing it decorates.

The two combine into compounding pain: any new container node type
needs its own per-frame stub bookkeeping in two coord systems, plus
its own parallel decoration maps. Adding a 2nd server multiplies the
glue.

## Goal

A unified framework where:

1. Every visible thing is a **NodeVisual** with declared ports and
   self-owned decorations. No external `Map<id, Graphics>` lookups in
   the per-frame path.
2. **Adapters are first-class nodes** — same `NodeVisual` machinery
   as servers/databases — with `inside` and `outside` ports. The
   boundary `10.0.0.2` adapter and the shared inner
   `__shared__adapter-in` collapse into one node type with two
   placement variants.
3. **Connections are a single primitive** — one `Connection` class
   draws every line. Default geometry is **orthogonal with rounded
   corners** and optional arrowheads. Pair-lines (forward/reverse),
   bezier, and straight are options on the same class. `drawEdges`,
   `drawConnections`, `drawOffsetPolyline`, `boundaryStubGraphics`,
   loopback ethernet line, and internet-box bezier curves all
   collapse into instances of this one type.
4. **Connections are declarative** — `from: nodeId.portId, to:
   nodeId.portId` — and auto-thread through container adapters.
   `internet → server.queue` becomes
   `internet → server/adapter@10.0.0.2 → server/queue` with no stub
   line.
5. **One coordinate system per node tree.** `fitWorld`'s implicit
   scale goes away; container interiors are laid out 1:1 in the
   parent's local space. Cross-tree queries return the same units
   the renderer draws in.
6. **Layout is declarative** via named slots inside container nodes.
   No hardcoded `header / pipelines / storage` switch.
7. **Node visuals follow consistent rules** (sizing, corner radius,
   header, icon, snap-to-grid). See "Visual consistency rules"
   below — the framework enforces them so they can't drift again.

## The model

### NodeVisual

A class hierarchy: `NodeVisual` → {`SimpleNode`, `ContainerNode`,
`AdapterNode`, `RelayNode`, `LandmarkNode`, `QueueBufferNode`, …}.
Each instance owns:

- A Pixi `Container` for its body + children. **The container's
  parent is the visual's logical parent** (server container's child =
  inner adapter's pixi container). This makes Pixi's existing
  world-vs-local transform the single source of truth — no manual
  `getNodeWorldPos` math, no fitWorld scaling that warps inner
  coords.
- A `ports: Record<portId, PortSpec>` declared statically per node
  type, optionally extended per-instance.
- A flat `decorations: Decoration[]` list. Each Decoration has its
  own `update(snap)` method and Graphics children. Replaces the
  parallel `Map<id, Graphics>` stores entirely.
- An `update(snapshot)` method called once per frame from the
  registry walk. Replaces `drawBoundaryAdapterRing`,
  `updateBoundaryStubLine`, the per-Map redraw passes inside
  `ProcessRenderer`, and the icon switch in
  `app/src/lib/renderer/renderer.ts:1112`.

### Per-frame walk

One pass per frame: for each registered visual, call
`visual.update(simNode.getRenderSnapshot())`. The visual sets its own
positions / decoration values; Pixi handles the actual GPU upload on
its next render tick. No batching machinery needed — pixels don't
have DOM layout thrashing to fight.

```ts
abstract class NodeVisual<S = unknown> {
  readonly id: string;
  readonly container: Container;
  readonly ports: Record<string, PortSpec>;
  abstract layout(bounds: Rect): void;        // resolve port coords
  abstract update(snapshot: S): void;          // per-frame, snapshot-driven
}
```

The framework owns the registry: one `NodeVisual` per node id, walked
in tree order each frame. Snapshots come from the simulation
(`getMonitoringSnapshot`-style methods on the sim node), so the visual
never reaches into sim internals.

### PortSpec

```ts
type PortSpec =
  | { kind: 'side';   side: 'left'|'right'|'top'|'bottom'; align?: SlotRef | number }
  | { kind: 'inside'; slot: SlotRef; anchor?: 'top'|'bottom'|'center' }
  | { kind: 'corner'; corner: 'tl'|'tr'|'bl'|'br' }
  | { kind: 'proxy';  through: NodeRef; port: PortRef };  // forwarded port
```

The framework computes coords from the spec exactly once per layout
pass. There is no "default then override" — the override hook
(`alignPortToContainerAdapter`) deletes. The `proxy` kind is how a
container exposes the port of its boundary adapter as one of its own
ports.

### AdapterNode (first-class)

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

- The boundary `10.0.0.2` adapter (currently in
  `app/src/lib/renderer/renderer.ts:840-874`) is an `AdapterNode`
  placed at the server's `left-edge` slot, aligned with `pipelines`.
- The shared inner `__shared__adapter-in` (currently in
  `app/src/lib/game/process-graph.ts:103-113`) is the same
  `AdapterNode` placed at an interior slot.
- The loopback `127.0.0.1` adapter (currently in
  `app/src/lib/renderer/renderer.ts:793-823`) is the same node placed
  at a `bottom-edge` slot.

The ring, label, arrow, and circle are children of the adapter's
container — no `boundaryAdapterRings` map lookup needed.

### ContainerNode + slots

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

Scenarios attach child nodes to named slots; the layout solver
positions them. `flow-rows` is the layout strategy currently
implemented in `process-graph.ts:43-55` (`ROW_HEIGHT`, `X_SPACING`,
`X_START`) — it becomes one strategy among several.

`fitWorld`'s implicit scale (`app/src/lib/renderer/process-renderer.ts:495`)
is replaced by a slot-bounded 1:1 layout. `fitWorld` survives only as
a clamp-to-fit fallback for oversized content (e.g., 50 pipelines in a
small container) — not part of the typical render path.

### Connection (the single line primitive)

One class draws every line in the system. Six call sites collapse
into instances of it. **Default geometry is orthogonal with rounded
corners and optional arrowheads** — the most common case
matches the most common style without configuration.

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
- `.pointAt(t, direction)` — replaces `interpolatePolyline` lookups
  for packet animation
- `.update(from, to)` — re-route when endpoints move (the per-frame
  WRITE phase calls this)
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

Once it lands, "draw a line between two ports" is one constructor.

### Connection wiring (declarative)

Higher-level: scenarios declare ports as data, `connect()` ties them
together, the framework instantiates a `Connection` and routes
through container adapters automatically:

```ts
connect('internet.out',                'server.in@10.0.0.2');
connect('server.in@10.0.0.2',          'server.pipelines.shared-queue.in');
connect('server.pipelines.relay.out',  'server.in@10.0.0.2');
connect('server.out@127.0.0.1',        'pi-db.in@127.0.0.1');
```

Because the adapter is a real node parented under the server's Pixi
container, the connection
`server.in@10.0.0.2 → server.pipelines.shared-queue.in` is just a
regular `Connection`. No `boundaryStubGraphics`. No coordinate
conversion. No `getNodeWorldPos` round-trip — Pixi's parent chain
handles it.

## Visual consistency rules

The current code has accreted three independent sizing systems, four
corner radii, two icon systems, and inconsistent grid snapping. The
framework standardizes these into a small set of rules. Each rule
ships with a single source of truth (a constant or a registry
default) so divergence becomes impossible without editing the rule.

### Snap-to-grid

`GRID_SPACING = 20` is the only spacing constant. **All node
positions and all port positions snap to it.** Today this happens
inconsistently — `snapToGrid` is called on drag (`renderer.ts:432`)
and on multi-port distribution (`grid.ts:140-162`) but not on
scenario-defined positions or `process-renderer` inner nodes. The
framework applies snap once, in the layout pass, to everything.

### Sizing

One source of truth per node type, defined in the registry:

```ts
defineNode('server',  { size: { width: 1080, height: 760 } });
defineNode('database', { size: { width: 160,  height: 120 } });
defineNode('adapter', { size: { width: 52,   height: 52  } });   // boundary
defineNode('adapter-inner', { size: { width: 28, height: 28 } }); // loopback / shared
```

Scenarios *override* via `containerSize` (still supported) when they
need a non-default container. Process nodes — trigger, queue-buffer,
relay, landmark — get registry defaults too. The hardcoded
`NODE_WIDTH=160 / NODE_HEIGHT=120` constants in `renderer.ts:17` and
the per-type widths in `process-renderer.ts:1005` collapse into
defineNode calls.

### Corner radius

One global constant: `CORNER_RADIUS = 8`. Applied to every
roundRect-shaped node body. Container nodes don't get a special
radius — visual hierarchy comes from size, not from a 12-vs-8
switch. Today's mix of `{4, 6, 8, 12}` (`renderer.ts:594, 645, 1056`,
`process-renderer.ts:705, 648`, `internet-box-renderer.ts:219`)
collapses to one value.

### Header bars

A node's registry entry declares `header: 'normal' | 'compact' |
'none'`:

- `'normal'` → 32px header strip (CONTAINER_HEADER_H), label + stats
- `'compact'` → 22px header (current process-renderer style), label only
- `'none'` → no header (current generic-node style, used for adapters
  and tiny visuals)

The framework draws the header strip itself; node subclasses don't
re-implement it. Today's three header styles
(`renderer.ts:651`, `process-renderer.ts:711`, none) collapse into
this enum.

### Icon system

One icon system: emoji-as-Text (current process-renderer style,
`process-renderer.ts:1045`). The Graphics-path icons in
`renderer.ts:1064-1143` (10+ hand-drawn shapes) are removed. Reasons:
emoji icons are simpler to author, render at any size, accessible to
designers, and stay consistent across node tiers. Each
defineNode entry declares its `icon: string` (e.g. `'🌐'`,
`'🗄️'`).

### Adapter rendering

One `AdapterNode` class with two registry entries:

- `'adapter'` (boundary form, radius 26, ring decoration enabled)
- `'adapter-inner'` (loopback / shared form, radius 14, no ring)

The third "adapter" today (process-graph's shared adapter) is rendered
by the same class. The empty-stub `buildAdapterNode` in
`process-renderer.ts:628` deletes.

### Decoration rules

A node's registry entry declares which decorations attach to it:

```ts
defineNode('server', {
  decorations: ['queue-bar', 'cpu-meter'],
});
defineNode('adapter', {
  decorations: ['queue-ring', 'ip-label', 'arrow-glyph'],
});
defineNode('trigger', {
  decorations: ['count-badge', 'pulse-glow'],
});
```

Decorations are children of the node's container, not external Maps.
Today's `nodeGlowOverlay`, `queueBufferFills`, `boundaryAdapterRings`,
`adapterQueueRings`, `nodeQueueBars`, `nodeCountText` parallel maps
all delete.

## Reused building blocks

The framework builds on what exists rather than replacing it:

| Existing | File | Used as |
|---|---|---|
| `NodeDef`, `EdgeDef`, `NodeType` | `app/src/lib/game/types.ts:9` | Extended with `ports` + `slots`. |
| `PortInfo`, `PortSide`, `computePortPositions` | `app/src/lib/game/grid.ts:71` | The single port resolver. No more overrides. |
| `ProcessNodeDef`, `ProcessConnectionDef`, `ProcessPort` | `app/src/lib/renderer/process-renderer-types.ts:34` | Promote to top-level (drop the `Process` prefix). Already supports `from`/`to` + `fromPort`/`toPort`. |
| `getPortPos` | `app/src/lib/renderer/process-renderer.ts:1081` | Canonical port→coord resolver across both layers. |
| `interpolatePolyline` | used in `app/src/lib/renderer/renderer.ts:1360` | Reused by the unified edge renderer. |
| `SegmentDef` flow layout | `app/src/lib/renderer/process-renderer-types.ts:53` | The `flow-rows` slot layout strategy. |
| `getMonitoringSnapshot` pattern | (sim nodes — see `CLAUDE.md`) | Extended: every NodeVisual takes a snapshot, never reads sim internals. |

## What deletes when this lands

Each item below is a candidate for removal once the corresponding
phase ships. Anyone making rendering changes today should treat these
as **temporary glue** and not extend them.

| Deletes | Anchor |
|---|---|
| `boundaryStubGraphics` Map + `setupBoundaryAdapterStub` + `updateBoundaryStubLine` | `app/src/lib/renderer/renderer.ts:154,950,965` |
| `boundaryAdapterRings` + `drawBoundaryAdapterRing` | `app/src/lib/renderer/renderer.ts:883` |
| `alignPortToContainerAdapter` | `app/src/lib/renderer/renderer.ts:369` (✅ done in phase 1) |
| `nodeGlowOverlay`, `adapterQueueRings`, `queueBufferFills`, `queueBufferTexts`, `nodeCountText` parallel maps | `app/src/lib/renderer/process-renderer.ts:166-182` |
| `nodeQueueBars` parallel map | `app/src/lib/renderer/renderer.ts:109` |
| Per-type Graphics-path icon switch (10+ shapes) | `app/src/lib/renderer/renderer.ts:1064-1143` |
| Per-type widths/heights switch | `app/src/lib/renderer/process-renderer.ts:1005-1035` |
| Hardcoded `NODE_WIDTH=160 / NODE_HEIGHT=120` constants | `app/src/lib/renderer/renderer.ts:17` |
| `containerSize` ad-hoc binary switch | `app/src/lib/renderer/renderer.ts:595` |
| `ProcessRenderer.fitWorld` (typical-case scaling) | `app/src/lib/renderer/process-renderer.ts:495` (kept only as fallback clamp) |
| `drawEdges`, `drawOffsetPolyline`, `drawConnections`, internet-box bezier loop, loopback line draw, boundary stub draw | replaced by `Connection` instances |
| Empty-stub `buildAdapterNode` | `app/src/lib/renderer/process-renderer.ts:628` |
| Mixed corner radii (4, 6, 8, 12) | replaced by single `CORNER_RADIUS=8` |

## Phased migration

Phases are ordered so each ships independently and pays back its own
cost. Phases 1–3 deliver the bulk of the simplification; 4–5 lock in
the abstraction so the next container node type is free.

### Phase 1 — Promote ports to data

- Add `ports?: Record<string, PortSpec>` to `NodeDef`
  (`app/src/lib/game/types.ts:9`).
- `computePortPositions` (`app/src/lib/game/grid.ts:71`) consults the
  node's port spec before falling back to grid distribution.
- Boundary `10.0.0.2` gets a `{ kind: 'side', side: 'left',
  align: 'pipelines' }` spec; `127.0.0.1` gets `{ kind: 'inside',
  slot: 'storage' }`.
- **Deletes:** `alignPortToContainerAdapter`.

### Phase 2 — AdapterNode class

- Build the first-class adapter visual: ring + circle + label + arrow
  as children of one `Container`.
- Migrate the boundary adapter (`renderer.ts:840-874`) and inner
  shared adapter (`process-graph.ts:103-113`) to use it. Loopback
  adapter too (`renderer.ts:793-823`).
- Each adapter consumes an `AdapterSnapshot` from the sim and updates
  itself. No external lookup map for the ring.
- **Deletes:** `boundaryAdapterRings`, `drawBoundaryAdapterRing`,
  `adapterQueueRings`.

### Phase 3 — One coord system inside the server

- Drop `fitWorld`'s scaling for typical sizes; lay pipelines out at
  1:1 inside the container's interior bounds. Keep `fitWorld` only as
  a clamp-to-fit fallback for oversized cases.
- With both adapters now in the parent's coord space, the boundary
  stub becomes a regular declared edge.
- **Deletes:** `boundaryStubGraphics`, `setupBoundaryAdapterStub`,
  `updateBoundaryStubLine`.

### Phase 4 — NodeVisual registry + self-owned decorations

- Extract `NodeVisual` base class. Move `nodeGlowOverlay` and
  `queueBufferFills` onto their owning visuals as private children.
- Replace the per-frame Map walks in `ProcessRenderer` with a single
  registry `update(snapshot)` pass.
- Replace the icon switch in `buildSimpleNode` (`renderer.ts:1112`)
  with subclass dispatch.
- **Deletes:** `nodeGlowOverlay`, `queueBufferFills` Maps; the
  per-type icon switch.

### Phase 5 — Slot system + declarative `defineNode` / `connect`

- Land the `defineNode({ slots, ports }) ` and `connect(from, to)` API.
- Container interiors become declarative; the server's hardcoded
  `header / pipelines / storage` layout in `buildContainerNode` is
  replaced by slot resolution.
- The `containerSize` binary switch in `renderer.ts:595` becomes a
  registry dispatch on node `layout` ( `'simple'` | `'container'` |
  `'adapter'` | …).
- A second container node type (e.g., a worker pod) costs only its
  own `defineNode` call.
- **Deletes:** `containerSize` switch; hardcoded interior layout in
  `buildContainerNode`.

## Until this lands

When making rendering changes today, prefer:

- Adding to `ProcessRenderer`'s existing per-frame draw cycle instead
  of spawning a new top-level `Graphics` in `GameRenderer`.
- Re-using `getNodeWorldPos` (`process-renderer.ts:291`) for
  cross-coord queries rather than recomputing `fitWorld` math by
  hand.
- Treating `boundaryStubGraphics` and the parallel `Map<nodeId,
  Graphics>` stores as **TEMPORARY GLUE** — every entry there is a
  candidate for deletion when the framework lands. Don't add new
  entries; if you need a new decoration, that's a signal to start
  Phase 2 or Phase 4 for that node type.
- Following the rule from `CLAUDE.md`: simulation owns state and
  math; the visual layer is read-only. New per-frame stub bookkeeping
  is a smell — it almost always means a missing `getXxxSnapshot`
  method on the sim node.
