# Implementation plan: rendering framework

Companion to `docs/TODO-rendering-framework.md`. The design doc explains
*what* and *why*; this doc explains *how* — file-by-file, phase by
phase. Each phase is a single PR that leaves the game shippable.

## Constraints that apply to every phase

- The Moonberry Pi scenario must look identical after each phase (same
  pixels, same animations, same packet timing). Visual regressions are
  caught by `npm run dev` + manual screenshot comparison and by the
  existing test suite (`npx vitest run`).
- No `as any`. Define new types in `app/src/lib/game/types.ts` or a
  new `app/src/lib/renderer/framework/` directory. Use type guards.
- No new `Map<id, Graphics>` parallel stores. If a phase wants to add
  one, that's the signal to start the phase that retires it.
- Run `npx vitest run` and `npm run build` before each phase merges.
- No new entries to the deletion list in `TODO-rendering-framework.md`
  — every phase only removes from it.

**Status:** Phase 1 ✅ done (port specs as data; alignPortToContainerAdapter
deleted). Next up: Phase 0 (Connection primitive — discovered
post-phase-1 that line standardization needs to land before phase 2 to
make adapter migration cleaner).

---

## Phase 0 — `Connection` primitive

**Goal:** One class draws every line in the renderer. Default
geometry is **orthogonal with rounded corners and optional
arrowheads**. Replaces 6 ad-hoc drawing call sites.

### Files

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/connection.ts` (new) | The `Connection` class. Owns its `Container`, `Graphics`, computed path. Geometries: `'orthogonal'` (default, rounded), `'straight'`, `'bezier'`. Optional `pair`, `arrow`. Public: `pointAt(t, dir)`, `update(from, to)`, `destroy()`. |
| `app/src/lib/renderer/framework/connection-paths.ts` (new) | Pure path-building functions: `orthogonalPath(from, to, cornerRadius)`, `bezierPath(from, to)`, `pairOffset(path, offset)`, `applyArrowhead(graphics, point, dir, size)`. Reuses `polyline.ts` helpers. |
| `app/src/lib/renderer/framework/__tests__/connection.test.ts` (new) | Geometry, pointAt across geometries, arrow placement, pair offset. |
| `app/src/lib/renderer/renderer.ts` | Migrate `drawEdges` + `drawOffsetPolyline` → one `Connection` per edge. Migrate loopback line + boundary stub. Replace `interpolatePolyline(path, t)` calls in `drawDots` with `connection.pointAt(t, dir)`. |
| `app/src/lib/renderer/process-renderer.ts` | Migrate pipeline `drawConnections` → `Connection` per pipeline link. Dashed/arrowed variants set on the spec. |
| `app/src/lib/renderer/internet-box-renderer.ts` | Migrate agent→button bezier curves → `Connection` with `geometry: 'bezier'`. Stub-line tails → `Connection` with `geometry: 'straight'`. |

### Design rules baked into the primitive

- **Rounded corners by default** at every Manhattan turn
  (`cornerRadius=4`, configurable). Both directions of a turn use
  the same radius — no more outer-arc vs inner-needle asymmetry.
- **Orthogonal is the default geometry**. `geometry` is optional in
  the constructor; omitting it gives orthogonal+rounded.
- **One stroke API** — width, color, alpha, dash all live in
  `style`. No per-call-site `stroke({...})` variations.
- **Animation goes through `pointAt`**. Callers don't reach into a
  raw path array. The renderer's `edgeForwardPaths` and
  `edgeReversePaths` Maps delete (replaced by `connection.pointAt`).

### API

```ts
new Connection({
  from: { x, y, side: 'right' },         // PortInfo-shaped
  to:   { x, y, side: 'left' },
  geometry?: 'orthogonal' | 'straight' | 'bezier',  // default 'orthogonal'
  style: { color, width, alpha?, dash?, cornerRadius? },
  pair?:  { offset: 5, reverseStyle? },  // forward/reverse pair line
  arrow?: { at: 'end' | 'start' | 'both', size },
});

connection.container        // Pixi Container — add to scene
connection.pointAt(t, dir)  // packet animation hook
connection.update(from, to) // re-route on endpoint move
connection.destroy()
```

### Migration order within Phase 0

Each step is a green-on-green checkpoint:

1. Land `Connection` + `connection-paths` + tests with no callers.
2. Migrate the **loopback ethernet line** (`renderer.ts:781`) —
   simplest geometry, no animation.
3. Migrate the **boundary stub** (`renderer.ts:947`) — orthogonal,
   no animation. (Will delete entirely in Phase 3.)
4. Migrate **main edges** (`drawEdges` + `drawOffsetPolyline`,
   `renderer.ts:1163,1180`) — orthogonal pair-line + animation via
   `pointAt`.
5. Migrate **process-renderer pipeline connections**
   (`process-renderer.ts:1171`) — orthogonal single-line, dashed
   variants, arrows.
6. Migrate **internet-box bezier flows**
   (`internet-box-renderer.ts:438`) — bezier geometry.

### Deletes

- `drawOffsetPolyline` (`renderer.ts:1180`).
- `drawEdges`'s manual two-pass forward/reverse loop (`renderer.ts:1163`).
- `edgeForwardPaths` and `edgeReversePaths` Maps + their
  recomputation passes.
- Manual orthogonal path building inside
  `process-renderer.ts:1171-1232`.
- Manual `bezierCurveTo` calls in
  `internet-box-renderer.ts:438-490`.

### Tests

- `framework/__tests__/connection.test.ts` — geometry math, pointAt
  parametric position across orthogonal/straight/bezier, arrow tip
  position, pair-offset symmetry.

### Verification

- `npx vitest run` — all green.
- `svelte-check` — no new errors over baseline.
- Dev server screenshot: every existing line type renders pixel-close
  (rounded-corner change is intentional). Console clean.

### Risk / rollback

Medium. Six call sites but the primitive is self-contained — each
migration step is an independently revertable commit. The intentional
visual change is **all corners now consistently rounded**.

---

## Phase 1 — Promote ports to data ✅ DONE

**Goal:** Replace the `alignPortToContainerAdapter` Y-override with a
declarative port spec on `NodeDef`. Grid resolves it; no override
phase.

### Files

| File | Change |
|---|---|
| `app/src/lib/game/types.ts` | New `PortSpec` type; add `ports?: Record<string, PortSpec>` to `NodeDef`. New `EdgeDef.fromPortId?` / `toPortId?` (optional named-port reference). |
| `app/src/lib/game/grid.ts` | `computePortPositions` consults `node.ports[edge.fromPortId]` (or `toPortId`) before falling back to grid distribution. |
| `app/src/lib/game/scenarios/basic-blog.ts` | Server `nodes` entry gets `ports: { 'in@10.0.0.2': {...}, 'out@127.0.0.1': {...} }`. The two edges that reference them set `fromPortId`/`toPortId`. |
| `app/src/lib/renderer/renderer.ts` | Delete `alignPortToContainerAdapter` (lines 369–392) and its call sites (lines 363–364). Delete the explanatory comment block (356–361). |

### New types

```ts
// types.ts
export type PortSpec =
  | { kind: 'side'; side: PortSide; y?: number; x?: number }
  | { kind: 'inside'; x: number; y: number; side: PortSide };
// Phase-1 spec is intentionally narrow — slot refs and 'corner'/'proxy'
// kinds land in phase 5.
```

For Moonberry Pi, the boundary 10.0.0.2 spec is computed once from
`containerSize` using the same math as today's
`alignPortToContainerAdapter`. Move that math into a helper:

```ts
// app/src/lib/game/layout.ts (new file)
export function pipelineCenterY(c: { width: number; height: number }, type: NodeType): number {
  const interiorH = c.height - CONTAINER_HEADER_H;
  const pipelineH = Math.max(120, interiorH - (type === 'server' ? PIPELINE_BOTTOM_RESERVE : 0));
  return -c.height / 2 + CONTAINER_HEADER_H + pipelineH / 2;
}
```

Scenario uses it:

```ts
ports: {
  'in@10.0.0.2': { kind: 'side', side: 'left', y: pipelineCenterY(SERVER_SIZE, 'server') },
}
```

### Resolution rule (grid.ts)

```ts
// Inside computePortPositions, before falling back to side-slot distribution:
const portId = end === 'from' ? edge.fromPortId : edge.toPortId;
const spec = portId && node.ports?.[portId];
if (spec) {
  result.set(`${edge.id}-${end}`, resolvePortSpec(node, spec));
  continue; // skip default distribution for this edge end
}
```

`resolvePortSpec` returns `PortInfo` in world coords, taking
`node.x/y` + the spec's relative offsets.

### Deletes

- `alignPortToContainerAdapter` and call sites
  (`renderer.ts:363,364,369–392`).
- The explanatory comment about `pipelineH` math
  (`renderer.ts:356–361`) — replaced by the helper's docstring.

### Tests

- `app/src/lib/game/__tests__/grid.test.ts` (new, if not present): one
  test confirms a node with a `ports` spec returns the spec'd
  coordinate; another confirms the default distribution still applies
  when no spec is present.

### Verification

- `npx vitest run` passes.
- `npm run dev` → load `/`, screenshot. Diff against pre-phase
  screenshot: the wire from internet to the boundary 10.0.0.2 adapter
  ends at the same pixel.
- Open Moonberry Pi popup, verify packet flow looks unchanged.

### Risk / rollback

Low. The change is one helper function + one resolution branch in
grid.ts. If wires misalign, revert is 4 files.

---

## Phase 2 — `AdapterNode` class

**Goal:** Build the first-class adapter visual, self-owning its ring.
Migrate three existing adapter constructions onto it.

### New directory

`app/src/lib/renderer/framework/` — for the new node-visual classes.
Initially: `node-visual.ts`, `adapter-node.ts`.

### Files

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/node-visual.ts` (new) | Abstract `NodeVisual<S>` base class: owns `container: Container`, `ports`, abstract `update(snap: S)`. |
| `app/src/lib/renderer/framework/adapter-node.ts` (new) | `AdapterNode` extends `NodeVisual<AdapterSnapshot>`: builds circle + ring + label + arrow as children; updates ring color/arc from the snapshot. |
| `app/src/lib/game/nodes/server.ts` | New `getAdapterSnapshot(edgeId): AdapterSnapshot` method returning ring ratio + IP + arrow direction. |
| `app/src/lib/game/nodes/database.ts` | Same. |
| `app/src/lib/renderer/renderer.ts` | Replace inline adapter construction (`renderer.ts:793–823` loopback, `840–874` boundary) with `new AdapterNode(...)`. Replace `boundaryAdapterRings`-based ring update with `adapterNode.update(snap)`. Delete `boundaryAdapterRings` map and `drawBoundaryAdapterRing` (lines ~154 ish, 883–899, 1066). |
| `app/src/lib/renderer/process-renderer.ts` | Inner shared adapter (`__shared__adapter-in`) becomes an `AdapterNode`. Delete `adapterQueueRings` map + the ring-redraw loop at line 329. |
| `app/src/lib/game/process-graph.ts` | The shared-adapter `ProcessNodeDef` keeps its slot in the data; the renderer instantiates `AdapterNode` from it. |

### New types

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
  // private circle, ring, label, arrow Graphics/Text children
  layout(bounds: Rect) { /* size + position */ }
  update(snap: AdapterSnapshot) { /* ring color + arc, label text */ }
}
```

### Migration order within the phase

1. Land `NodeVisual` base + `AdapterNode` with no callers. Just types.
2. Migrate the **inner shared adapter** first (it has the simplest
   coordinate space). Verify Moonberry Pi unchanged.
3. Migrate the **boundary 10.0.0.2 adapter**. Verify ring still
   animates and color thresholds still work (red ≥0.9, orange ≥0.6,
   green otherwise).
4. Migrate the **loopback 127.0.0.1 adapter**.
5. Delete `boundaryAdapterRings`, `drawBoundaryAdapterRing`,
   `adapterQueueRings` and their loops.

Each step is a green-on-green checkpoint.

### Deletes

- `boundaryAdapterRings: Map<string, Graphics>` (`renderer.ts:154`-ish).
- `drawBoundaryAdapterRing` (`renderer.ts:883–899`) and call site
  (`renderer.ts:1066`).
- `adapterQueueRings` map + redraw loop
  (`process-renderer.ts:178,329`).
- Inline adapter construction blocks in `renderer.ts:793–823, 840–874`.

### Tests

- `framework/__tests__/adapter-node.test.ts`: stub `Container`, run
  `update()` with snapshots at ratio=0, 0.5, 0.95; verify ring's
  recorded `arc` calls and color choice.
- Reuse existing simulation tests — none should change.

### Verification

- Pause game, ratio=0 → ring drawn faint backdrop only.
- Crank traffic to overflow → ring turns red and arc fills 360°.
- Ring center sits exactly on the boundary circle center (use
  Playwright `browser_take_screenshot` of the canvas region).

### Risk / rollback

Medium. Three adapter call sites; if pixels move, the snapshot
diff catches it. Revert is contained to `framework/` + `renderer.ts`
+ `process-renderer.ts`.

---

## Phase 3 — One coord system inside the server

**Goal:** Drop `fitWorld`'s scale for the typical case so the boundary
adapter and inner shared adapter are in the same coord space. The
manual stub line becomes a regular declared edge.

### Files

| File | Change |
|---|---|
| `app/src/lib/renderer/process-renderer.ts` | `fitWorld` becomes `clampToFit`: only scales **down** if content exceeds bounds, never scales up. Default scale is 1.0; offset is computed from interior origin only. |
| `app/src/lib/game/process-graph.ts` | Pipeline X/Y constants (`X_START=80`, `ROW_TOP=60`, `ROW_HEIGHT=80`, `X_SPACING=110`) are recalibrated to fit the server's interior at 1:1. The shared adapter sits at the container's left edge in container-local coords. |
| `app/src/lib/renderer/renderer.ts` | Remove the post-process-renderer-fit `getNodeWorldPos` calls; query the inner adapter's port directly via the framework. Delete `boundaryStubGraphics`, `setupBoundaryAdapterStub`, `updateBoundaryStubLine`. |
| `app/src/lib/game/scenarios/basic-blog.ts` | Add a real edge: `boundary-adapter → shared-queue` (declared, not stub). |

### Why this is safe to do after phase 2

After phase 2, both adapters are `AdapterNode` instances with stable
`outside`/`inside` ports. Once `fitWorld` no longer warps the inner
adapter's coords, both adapters live in the same coord system as the
container. The connection from boundary's `inside` port to the
queue's `in` port is just a regular edge.

### Deletes

- `boundaryStubGraphics` Map (`renderer.ts:154`).
- `setupBoundaryAdapterStub` (`renderer.ts:950–956`).
- `updateBoundaryStubLine` (`renderer.ts:965–999`).
- `boundaryStubGraphics.clear()` (`renderer.ts:1788`).
- The scale-up branch of `fitWorld` (`process-renderer.ts:495–520`) —
  reduced to a clamp-to-fit fallback.

### Tests

- Existing tests should still pass.
- New: `process-graph.test.ts` test that the shared adapter's
  declared position matches the boundary adapter's `inside` port
  position when both are placed in the server's interior coord space
  (catches future drift).

### Verification

- The two boundary stub lines (forward + return) disappear from the
  source but remain visually present (now drawn by the regular edge
  renderer). Pixel-diff Moonberry Pi screenshot: the lines are at the
  same coords, just routed through the standard polyline path.
- Resize the browser. The stub line used to depend on
  `getNodeWorldPos` recomputing each frame; the regular edge renderer
  already handles this.

### Risk / rollback

Medium-high. Touching `fitWorld` is the riskiest change in the
roadmap because it's the foundation for inner content sizing. Mitigation:
ship the scale-1.0 path behind a flag for one PR cycle to confirm no
scenarios trip it, then delete the scale-up branch.

---

## Phase 4 — `NodeVisual` registry + self-owned decorations

**Goal:** Every node is a `NodeVisual` subclass. Decorations
(`nodeGlowOverlay`, `queueBufferFills`) become children of their
owning visual. The renderer drives a single `for (const v of
registry) v.update(snap)` per frame.

### Files

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/` (extend) | New subclasses: `SimpleNode`, `ContainerNode`, `LandmarkNode`, `QueueBufferNode`, `RelayNode`. |
| `app/src/lib/renderer/framework/registry.ts` (new) | `NodeVisualRegistry`: holds `Map<id, NodeVisual>`, factory dispatch by `node.type`, single per-frame walk. |
| `app/src/lib/renderer/process-renderer.ts` | Replace per-Map redraw loops with registry walk. Delete `nodeGlowOverlay`, `queueBufferFills` Maps and their setup paths. |
| `app/src/lib/renderer/renderer.ts` | Replace `buildSimpleNode` icon switch (`renderer.ts:1112+`) with subclass dispatch. The `containerSize` binary at `renderer.ts:595` becomes a registry factory call. |
| `app/src/lib/game/nodes/*.ts` | Each sim node type adds its `getRenderSnapshot()` returning the data its visual needs. |

### Snapshot pattern (per `CLAUDE.md`)

```ts
// nodes/server.ts
getRenderSnapshot(): ServerSnapshot {
  return {
    cpu: this.compute.utilization(),
    queueDepth: this.queue.length,
    pipelines: this.pipelineSnapshots(),  // already exists
    adapters: this.adapterSnapshots(),
  };
}
```

The visual's `update(snap)` is read-only against this snapshot —
never reaches into sim internals.

### Deletes

- `nodeGlowOverlay` Map + redraw loop
  (`process-renderer.ts:166, 468`).
- `queueBufferFills` Map + redraw loop
  (`process-renderer.ts:180, 343, 656`).
- The per-type icon switch in `buildSimpleNode`
  (`renderer.ts:1112+`).
- Manual `landmarkNode glow` setup at `process-renderer.ts:752`.

### Tests

- `framework/__tests__/registry.test.ts`: factory dispatch picks the
  right subclass for each node `type`.
- Per-subclass `update()` tests with frozen snapshots.

### Verification

- All decorations animate identically to pre-phase. Specifically:
  landmark glow pulse, queue buffer fill height, packet count text.
- Frame timing: registry walk should be **faster** than the parallel
  Map walks because there's one container traversal instead of three.

### Risk / rollback

Medium. Lots of files touched but each subclass migration is
independent. Ship one subclass per PR if needed.

---

## Phase 5 — Slot system + declarative `defineNode` / `connect`

**Goal:** Land the API the design doc sketches. Container interiors
become declarative.

### Files

| File | Change |
|---|---|
| `app/src/lib/renderer/framework/define-node.ts` (new) | `defineNode(type, schema)` registers a node class with slots + ports. Returns the constructor. |
| `app/src/lib/renderer/framework/slots.ts` (new) | Slot resolver: takes a container's `slots` schema + outer `Rect`, returns named-rect Map. Implements regions: `top`, `bottom`, `left-edge`, `right-edge`, `middle`. Implements layouts: `flow-rows`, `single`. |
| `app/src/lib/game/scenarios/basic-blog.ts` | Server node uses the new declarative form. Connections use `connect('a.port', 'b.port')`. |
| `app/src/lib/game/process-graph.ts` | Pipeline-row math (`ROW_HEIGHT`, `X_SPACING`) becomes the implementation of the `flow-rows` slot layout strategy. |
| `app/src/lib/renderer/renderer.ts` | The `containerSize` switch at `renderer.ts:595` becomes a registry factory call dispatched on `node.layout`. |

### New API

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

### Deletes

- The hardcoded `header / pipelines / storage` interior layout in
  `buildContainerNode` (renderer.ts).
- The binary `containerSize ? buildContainerNode : buildSimpleNode`
  switch (`renderer.ts:595`).
- Pipeline-row constants in `process-graph.ts:43–55` move into the
  `flow-rows` layout strategy.

### Tests

- `framework/__tests__/slots.test.ts`: each region resolves to the
  expected sub-rect; `flow-rows` distributes children correctly;
  `alignWith` ties two slots' Y centers together.
- `define-node.test.ts`: `defineNode` returns a working
  `NodeClass`; instantiation produces ports at the slot-resolved
  positions.

### Verification

- Add a second container node type (e.g., a "worker pod") to a test
  scenario using only `defineNode`. It should render correctly with
  no changes to `renderer.ts`.
- Moonberry Pi pixels unchanged.

### Risk / rollback

High in volume but low in subtlety. The hard work was done in phases
1–4; this phase is mostly relocating data into a structured form.

---

## Cross-phase verification checklist

After each phase merges:

- [ ] `npx vitest run` (from `app/`) — all green.
- [ ] `npm run build` — green.
- [ ] `npm run dev`, load `/`, screenshot full canvas, diff against
      pre-phase screenshot saved in `docs/screenshots/`.
- [ ] Open Moonberry Pi popup (press `o` if PixiJS click is needed
      per `CLAUDE.md` Playwright caveat), screenshot popup, diff.
- [ ] Crank traffic slider to 100%, screenshot — ring colors should
      match pre-phase.
- [ ] `git grep` the deletion list in `TODO-rendering-framework.md` to
      confirm the symbols deleted in this phase no longer appear.

## Rollout order recommendation

Phases 1 and 2 are decoupled — they could ship in parallel or
reordered. Phase 3 hard-depends on phase 2 (needs `AdapterNode`'s
stable inside/outside ports). Phase 4 is independent of phase 3 but
naturally lands after, since once both adapters are visuals (phase
2), generalizing the pattern is the obvious next step. Phase 5
depends on phase 4's registry.

Default order: 1 → 2 → 3 → 4 → 5. Total: 5 PRs over an estimated 1–2
weeks of focused work, depending on test coverage at each step.
