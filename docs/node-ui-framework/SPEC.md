# Node UI Framework — Specification

## 1. Overview

This framework is the substrate for the game's node-based canvas UI.
It defines a small set of primitives — **objects**, **nodes**,
**adapters**, **links** — and the rules they follow (coordinate
systems, draggability, hit-testing, click/hover/focus state, z-order,
geometry of connecting lines). The framework is the load-bearing
core; everything _drawn_ on the canvas is a consumer of it.

The framework lives in `app/src/lib/renderer/framework/` and contains
**only** the spec-derived primitives:

- `object.ts` — `CanvasObject`, the root class (§2.1)
- `canvas.ts` — single-canvas registry + z-order policy
- `adapter.ts` — `Adapter` (§2.3)
- `link.ts` — `Link` (§2.4)
- `link-arranger.ts` — auto-offset for parallel / fan-out links
- `perimeter.ts` — pure geometry helpers used by adapters and links
- `coords.ts` — world ↔ camera ↔ parent-local conversions (§3)

Game-specific visuals (the look of a server, the queue's fill bar,
the boundary-adapter NIC ring, etc.) live in
`app/src/lib/renderer/visuals/` and are consumer code on top of the
framework. They have no special privileges; any other consumer could
build alternative visuals against the same framework.

### 1.1 Style-less

This framework is **style-less**. It defines the structural and
behavioural concepts (objects, nodes, adapters, links, coordinate
systems) and the functionality that ties them together — but it does
not dictate how any of those elements look. Colours, fills, strokes,
fonts, corner radii, glyphs, drop shadows, and every other visual
detail are out of scope for the framework itself. (Note: the
framework _does_ track selection and hover **state** — see §2.1 —
but how a selected or hovered object should _appear_ is still
consumer territory.)

Code that uses this framework is responsible for providing the
concrete visual representation of every object it creates. The
framework guarantees that those visuals will be positioned, sized,
hit-tested, and connected correctly; the look-and-feel is entirely
the consumer's choice.

## 2. Concepts

### 2.1 Object

An **object** is the root concept of the framework. Everything in this
framework is an object, and every other concept defined below —
node, adapter, link — is a derived kind of object.

Because every other concept inherits from Object, the following
characteristics apply to all of them:

1. **Draggable.** An object _can_ be dragged around on the canvas.
2. **Shared coordinate system.** All objects on the same canvas live
   in that canvas's coordinate system. There is only ever one canvas.
3. **Hit-testable.** Every object can have one or more **hit-boxes**
   that determine when the user is interacting with it. The
   _consumer_ supplies the hit-boxes — their shape, size, location,
   and quantity — when registering the object with the framework
   (think of them as callback handles passed in alongside the
   object). The _framework_ does the actual detection by leaning on
   PixiJS's built-in pointer-event / hit-testing system: when a
   pointer event lands inside one of the registered hit-boxes, the
   framework records the corresponding interaction on the object
   itself. The consumer is responsible for visuals; the framework
   is responsible for state.
4. **Click, hover, and focus state.** Every object can be clicked,
   hovered, and focused. The framework owns and tracks these states
   (resolved through the hit-boxes above); the visual styling of
   "clicked", "hovered", "focused", or "selected" is left to the
   consumer (§1.1).
5. **Z-order.** Every object has a z-order that determines stacking
   when objects overlap. The default rule is _newer objects render
   on top_; selected objects are lifted above their unselected
   peers. Each object also has a **z-index** that the consumer can
   set explicitly to override the default ordering.

### 2.2 Node

A **node** is the base building block of the UI. Visually it is a rectangle
that the user can drag around the canvas.

A node can also be a **container**: it can hold other framework elements as children.
That includes adapters (defined later) and, recursively, other nodes. 
The parent node owns its children's positioning; child positions are expressed 
in the parent's local coordinate space.

### 2.3 Adapter

An **adapter** is a UI element that lines can attach to. It is the
single, unified concept for "a place a line connects to", what other
node-based UIs sometimes call a port, a slot, or a pin. From this
framework's perspective there is no meaningful distinction between
those, and the term "adapter" carries no networking semantics.

An adapter usually lives on or inside a node (e.g. a small circle on
the rectangle's edge, or attached somewhere within the rectangle), but
because adapters are objects (§2.1) they can also exist standalone on
the canvas with no parent node.

#### Drag behaviour

Adapters inherit the base draggable contract from Object (§2.1), but
the framework deliberately does **not** prescribe _how_ a particular
adapter should drag. The consumer chooses the drag behaviour per use
case — for example: locked to slide along its parent node's
perimeter, free-drag within the parent node's interior, snap to a
grid, completely fixed, or anything else. The framework provides the
event plumbing; the policy is consumer territory.

#### Direction

An adapter also has a **direction**. The direction is the orientation
in which any link attached to the adapter — incoming or outgoing —
must enter or exit. For example, if an adapter's direction is set to
`left`, every link connected to it will at least start off pointing to
the left as it leaves the adapter (or arrive pointing to the left as
it lands on it). Direction is a property of the adapter, not of the
link, so all links sharing an adapter share that orientation
constraint.

Direction is one of the four **cardinal** values: `left`, `right`,
`up`, `down`. Diagonal or arbitrary-angle directions are not
supported.

#### Auto direction

In addition to the four cardinals, an adapter's direction can be set
to **`auto`**. In this mode the direction is not preconfigured;
instead, for each link attached to the adapter, the direction is
chosen at render time as the cardinal that points most directly at
the partner adapter on the other end of that link.

`auto` is the default direction for relay adapters (see "Relay
adapter" below). Non-relay adapters can also opt into `auto`, but
typically they have a meaningful preconfigured direction.

#### Center point

Every adapter has a **center point** — the canonical (x, y) position
of the adapter, used as the anchor for everything that needs to
reference "where the adapter is" (e.g. link endpoints, auto-offset
spreads, hit-tests).

By default the center point is the visual center of the adapter's
shape (typically the center of its small circle/icon). Consumers can
programmatically override the center point if a particular adapter
needs links to attach somewhere other than its visual middle.

#### Relay adapter

A **relay adapter** is a variant of an adapter that exists purely to
organize lines. It has no specific purpose beyond serving as a relay
point — a place a link can pass through to bend or reroute cleanly.

Critically, relay adapters are **not registered as adapters from a
logic perspective**. They exist only as visual elements; any system
that enumerates "the adapters in the canvas" — including any
underlying simulation, model, or data layer that the framework is
visualising — should not see them. They are bookkeeping for the
visual layer alone, used to give links intermediate waypoints when
they need to be routed around obstacles or grouped tidily.

Because relays are still adapters, a route that passes through one
or more relays is **not** a single link with extra waypoints — it is
a chain of separate links joined at each relay (e.g. an A→B route
through one relay R is _two_ links: A↔R and R↔B). Each link in the
chain is independently a normal link with its own two-adapter
endpoints.

The default direction for a relay adapter is `auto` (see "Auto
direction" above), so the relay automatically orients each of its
attached links toward the other end of that link.

### 2.4 Link

A **link** is a visual line that connects two adapters together.

#### Bidirectional, unowned

A link has **no direction and no ownership**. The two adapters
attached to a link are completely symmetric — neither is a "start"
and neither is an "end", and neither owns the link any more than the
other. Both adapters share it equally.

Because of this, decorations that imply direction cannot be expressed
as "from → to". For example, an arrowhead is _not_ specified as
"arrow at the end" or "arrow points from A to B"; it is specified by
naming the side it sits on — "arrow on the side of adapter X". The
same rule applies to any other directional embellishment a link
might carry.

#### Geometry

The default rendering mode is **curved zigzag**: a link is a series
of orthogonal (horizontal + vertical) segments joined by small
rounded-corner bends. The exact path is determined by the two
adapters' directions (§2.3) and their relative positions. (The cases
below are described from one adapter's point of view for readability,
but the link itself remains symmetric — see "Bidirectional, unowned"
above.)

The cases, from simplest to most complex:

1. **Straight.** When the two adapters' directions point at each
   other along a single axis (e.g. one points right and the other
   points left, with matching y; or one points down and the other
   points up, with matching x), the link is one straight segment.

2. **Z- or S-bend.** When the link has to cross both axes — going
   side-to-side with a height difference, or up-and-down with an
   x-difference — the path makes two bends, each with a small corner
   radius, forming a Z (or mirrored S).

3. **U-turn.** When an adapter's direction points _away_ from where
   its partner sits (e.g. a right-facing adapter wired to another
   right-facing adapter directly above it), the link first extends
   in that adapter's direction, then turns back. The initial "out"
   segment has length at least the **minimum segment length** before
   bending: out right, up, then left into the partner.

4. **Compound U-turn + zigzag.** When _both_ adapters' directions
   require turning back (e.g. a right-facing adapter wired to
   another right-facing adapter sitting to its left and slightly
   higher), the path composes the rules: out right (≥ minimum
   segment), up, left, zigzag down, then left (≥ minimum segment)
   into the partner.

#### Minimum segment length

The **minimum segment length** is a threshold that applies _only_ to
the segments that come directly out of an adapter — i.e. the two end
segments of a link, one at each adapter. Those end segments must run
at least the threshold length before any bend.

All other segments in the path (the internal segments between the two
end runs) are not subject to this constraint and can be any length.
The intent is to guarantee a clean, unambiguous exit/entry at every
adapter; once the link is clear of the adapter, internal turns can
sit wherever the geometry naturally puts them.

The threshold is measured in **world pixels** (§3.1) — i.e. it is
constant in world space, so on screen the minimum scales with camera
zoom. The same unit convention applies to the explicit Offset value
below.

#### Offset

A link can be **offset** perpendicular to its rendered path by some
number of pixels — similar in feel to growing a stroke off-center.
The offset shifts the entire path uniformly to one side. This is
useful when two parallel links share the same pair of adapters (or
run alongside each other), so they don't overlap visually.

Because links are directionless (see "Bidirectional, unowned"
above), the direction the offset shifts toward cannot be specified
relative to the link itself. Instead, the offset is expressed
**relative to one of the link's adapters**: the caller picks one
adapter as the reference, and the offset is measured in pixels
rotated **clockwise** from that adapter's direction.

Concretely, with the chosen adapter's direction as 0° and clockwise
being positive offset (using screen coordinates where y grows
downward):

- adapter pointing **right** → +3 px offset shifts the line **down**
- adapter pointing **down**  → +3 px offset shifts the line **left**
- adapter pointing **left**  → +3 px offset shifts the line **up**
- adapter pointing **up**    → +3 px offset shifts the line **right**

A negative offset shifts the line in the opposite
(counter-clockwise) direction. Picking the link's _other_ adapter as
the reference flips the sign — both expressions describe the same
visual offset, just from opposite ends.

#### Auto-offset

The framework provides an optional **auto-offset** mechanism so the
consumer doesn't have to pick offset values by hand for the common
cases:

1. **Parallel links between the same adapter pair.** When two or
   more links connect the same two adapters, auto-offset (when
   enabled) distributes them around the natural center line so they
   don't overlap. Each link receives a different offset value
   automatically.

2. **One-to-many fan-out.** When a single adapter has multiple links
   to different peer adapters, auto-offset (when enabled) shifts the
   _starting point_ of each link near that adapter so the lines fan
   out instead of all emanating from a single pixel. The fan-out
   spreads symmetrically around the adapter's **center point**
   (§2.3, "Center point") — which is why an adapter can override
   its center point if its visual shape calls for a different fan
   anchor.

Auto-offset is opt-in per use case. When disabled, links overlap
exactly and any visual separation must be specified manually via the
explicit Offset above.

#### Path sampling (`pointAt`)

A link must expose a helper that, given a parameter `t` in `[0, 1]`,
returns the `(x, y)` of the point at that fraction along the link's
rendered path. `t = 0` is one adapter, `t = 1` is the other; values
in between interpolate along the actual zigzag path (not a straight
line between the endpoints).

By default the result is in **world coordinates**, but the helper
should let the caller request a different coordinate system (§3) — at
minimum world; parent-relative is also useful when sampling for a
child of one of the link's parent nodes.

Because a link is bidirectional and unowned (see "Bidirectional,
unowned" above), which adapter is `t = 0` is purely a sampling
convention and is _not_ a property of the link itself. Callers that
care about orientation must pass the convention in (e.g. "sample
from adapter X").

## 3. Coordinate Systems

The framework uses three related coordinate systems.

### 3.1 World coordinates

The **world** coordinate system is the fundamental one. Whenever we say
an object's position is an `(x, y)`, we are by default talking about
its world coordinates — the absolute location of the object inside the
canvas's world.

### 3.2 Camera coordinates

The **camera** coordinate system describes where an object appears on
the user's screen. It is the world transformed by the camera's pan +
zoom.

This system matters whenever we cross between the user's input and the
world, or vice versa. For example:

- Click detection — translate a camera-space click to a world-space
  point so we can hit-test objects.
- Drawing UI relative to the camera (e.g. an overlay anchored to a
  fixed screen position regardless of where the camera is in the
  world).

### 3.3 Parent-relative coordinates

Every object can be a child of another object (a node containing
adapters or other nodes, an adapter parented to a node, etc.). When an
object has a parent, its position is expressed _relative to the
parent_, not in absolute world space.

In this case, the object effectively keeps track of two coordinates:

1. Its **world coordinate** — the absolute position in the canvas
   world.
2. Its **relative coordinate** — the offset from its parent's
   position.

Both views describe the same point; which one you use depends on the
operation. Layout and authoring usually deal in relative coordinates;
hit-testing, links between objects, and camera transforms usually deal
in world coordinates.

## 4. Simulation ↔ Visual separation

Every game entity that this framework visualises has **two distinct
objects** in the codebase, and they must stay distinct:

1. A **simulation object** under `app/src/lib/game/` — the engine
   that owns authoritative state and time (servers, packets, queues,
   timers, network adapters as data structures, etc.).
2. A **framework / visual object** under `app/src/lib/renderer/` — a
   `CanvasObject` (or a subclass like `Adapter`, `Link`) that holds
   only what's needed to draw. **Zero** authoritative state.

Communication between the two is asymmetric:

- **Sim → Visual: snapshots, every tick.** The sim hands the visual
  a fresh snapshot ("queue depth = 4", "task progress = 0.62", "packet
  at polyline t=0.4"). The visual reads it and redraws.
  Implemented via the `CanvasObject.update(snapshot)` method (the
  class's generic snapshot type `S`). This is the **only** sim →
  visual data path.
- **Visual → Sim: user intent only, via callbacks.** Mouse clicks,
  drags, "user dropped a new connection from adapter X to adapter Y",
  etc. — these come back to the sim through consumer-supplied
  callbacks the framework fires from its hit-box / event registry
  (§5). The visual never computes simulation outcomes; it only
  reports user intent.

### 4.1 The packet example

A packet that takes 5 s to traverse a link sits in the **sim's**
buffer with a 5 s timer. The **visual's** dot animates along
`Link.pointAt(t)`; `t` comes from the sim's progress snapshot every
frame. The dot's position is _derived_, never authoritative — pause
the sim and the dot freezes; it has no independent timer of its own.

### 4.2 Why this matters

Conflating the two layers is easy and corrosive: visuals start
computing concurrency, queue depth, hover-driven side effects on
their own; suddenly the source of truth is split. The framework
actively guards against this by:

- Limiting `update(snapshot)` to a single, typed entry point.
- Limiting visual → sim communication to consumer-supplied callbacks.
- Naming distinct concepts distinctly: today's framework `Adapter`
  (snap point, no networking semantics, in `framework/adapter.ts`)
  vs the sim's network adapter (NIC, in `game/adapter.ts`) is the
  pattern future entity pairs should follow.

If a renderer ever finds itself computing _new_ state from raw
events — that's a sign the seam was crossed and the logic belongs in
the sim instead.

## 5. User Input

The framework owns pointer-and-wheel routing for the canvas so that
consumers don't have to wire pointer plumbing per object. The base
hit-test contract from §2.1 ("Object") feeds into the policies below.

### 5.1 Hit-test priority

Pointer events resolve in **z-order**: when multiple objects' hit
areas cover the cursor, the topmost object receives the event.
"Topmost" is determined by the same stacking rule defined in §2.1
("Z-order") — explicit z-index overrides first, then selected above
unselected, then newer above older. Whatever is visually on top wins
the event; objects sitting beneath it are not considered.

This rule applies to every pointer interaction the framework
distributes — click, hover, focus, and the pan-vs-drag arbitration
in §4.2. When the topmost object under the cursor is the one that
begins a gesture, an object sitting visually behind it is not
eligible to receive the same gesture even if its hit-area is also
under the cursor.

The drag-region fall-through in §4.3 is the one explicit exception:
when a node passes the gesture through because the cursor is outside
its drag region, the search resumes against the next object in
z-order beneath it (and so on, until either a draggable object
accepts the gesture or it reaches the background).

### 5.2 Pan vs drag arbitration

There is exactly one camera, shared by the canvas (§3.2). When the
user presses a pointer button on the canvas, the framework decides
between two actions based on what is under the cursor at the moment
of pointer-down (resolved by z-order per §4.1):

1. **Pointer-down on a draggable object** — the gesture begins a
   **drag** of that object (per §2.1, "Draggable"). Subsequent
   pointer-move events translate the object; pointer-up ends the
   drag.

2. **Pointer-down on the background, or on an object that is not
   draggable** — the gesture begins a **camera pan**. Subsequent
   pointer-move events translate the camera (the world shifts under
   the viewport); pointer-up ends the pan.

"Background" means any point not covered by a draggable object's
drag hit-area (see §4.3). An object that is hit-testable for click
or hover but not flagged draggable is treated as background for the
purposes of this arbitration — pressing on it begins a pan, not an
object drag.

The decision is locked in at pointer-down. Once a gesture has begun
as a pan (or as a drag), moving the cursor over a different object
does not switch which gesture is in progress.

### 5.3 Drag regions

Hit-boxes (§2.1, "Hit-testable") describe where an object can be
clicked and hovered. Independently, a node can declare a **drag
region** — a subset of its area in which a pointer-down counts as
"begin dragging this node." Pointer-downs inside the drag region
drag the node; pointer-downs outside it, even if they're still
inside the node's overall body, **fall through** as if the node
weren't there for drag purposes — the gesture is then resolved
against the next object in z-order beneath it (per §4.1). That is
typically the canvas background, which produces a pan per §4.2; if
another draggable object sits underneath, that object is dragged
instead.

The motivating case is a node with a header bar where only the
header is a valid drag handle: clicking the header drags the whole
node; clicking the body pans the camera. Whether the body remains
hit-testable for click, hover, or selection is independent of this —
drag-region only governs the drag-vs-pan arbitration in §4.2.

When a node declares no drag region, its full hit-test area acts as
its drag region (the simple default).

### 5.4 Zoom

Mouse-wheel and trackpad-pinch input on the canvas zoom the camera
**around the cursor**: the world point currently under the cursor
remains fixed in screen space across the zoom. Scrolling up zooms
in; scrolling down zooms out. Zoom is applied uniformly in both
axes — aspect ratio is preserved.

Zoom is independent of pan and drag: it does not begin or end either
gesture, and it does not depend on whether the cursor is over a
draggable object. Zoom is always available regardless of what is
under the cursor.

## 6. Invariants

A short list of rules every framework user (and every contributor to
the framework itself) must follow. Each is restated from earlier
sections and gathered here for quick reference.

1. **Snapshot in, callbacks out.** Sim → visual state crosses
   _only_ through `CanvasObject.update(snapshot)`; visual → sim
   intent crosses _only_ through hit-box callbacks. (§4.)

2. **Visuals hold no authoritative state.** Anything time-driven or
   stateful belongs in the simulation under `app/src/lib/game/`.
   The visual is always derivable from the latest snapshot. (§4.)

3. **The framework is style-less.** Colours, fills, strokes,
   typography, glyphs, hover/selected appearance, etc. are
   consumer-defined. The framework owns _state_ (selection, hover,
   focus) and _structure_ (positions, hit-tests, geometry) — never
   how they look. (§1.1.)

4. **Adapters are the only attachment points.** `Port`, `Slot`, and
   `Anchor` do not exist as separate concepts. Anything a Link
   attaches to is an `Adapter`. (§2.3.)

5. **Links are bidirectional and unowned.** No `from` / `to`. The
   two adapters are completely symmetric. Direction-conveying
   decorations (arrowheads, etc.) are sided to a specific
   adapter, not to a "start" or "end". (§2.4 Bidirectional, unowned.)

6. **End segments only respect minimum length.** The
   minimum-segment-length threshold (in world pixels) applies only
   to the two segments touching each adapter. Internal segments
   can be any length. (§2.4 Minimum segment length.)

7. **Direction is one of four cardinals or `auto`.** Diagonal /
   arbitrary-angle directions are not supported. (§2.3 Direction.)

8. **One canvas.** All objects share a single coordinate system.
   ProcessRenderer's nested Pixi worlds are an implementation
   detail — they collapse back into world coordinates via
   `coords.containerToWorld`. (§3.1.)

9. **Z-order rule.** Insertion order by default; selected lifts
   above unselected; explicit `zIndex` overrides. The framework's
   `Canvas` enforces this; consumers must not reach into Pixi's
   `setChildIndex` directly. (§2.1 Z-order.)

10. **Topmost wins pointer events.** Hit-tests resolve through the
    z-order stack; objects beneath the topmost hit are not
    considered. (§5.1.)

## 7. Open questions

Carry-over items not yet decided. Ordered by how much they affect
downstream design.

- **Multi-select.** §2.1 / §5.1 / §6.9 currently assume a single
  `Canvas.selected` slot. If gameplay needs multi-select (e.g.
  marquee-drag, shift-click), the selection model needs to grow to
  a Set with rules for primary-vs-secondary lift behaviour.
- **Touch / multi-pointer.** Pointer arbitration (§5.2) implicitly
  assumes one pointer at a time. Pinch-to-zoom is mentioned in §5.4
  but not specified in detail; touch panning + drag interactions
  (two-finger pan vs one-finger drag) need fleshing out before
  mobile/tablet support.
- **Adapter snapping when dragged.** §2.3 leaves drag policy to the
  consumer. Whether the framework should offer a built-in catalogue
  of common drag controllers (perimeter-locked, free-drag, snap to
  grid, fixed) — or leave them entirely to consumers — is open.
- **Live link creation.** "User dropped a new link from adapter X
  to adapter Y" is mentioned in §4 but no specific gesture spec
  exists yet (drag from one adapter, hover-snap to candidate
  partners, commit on release vs click-click).
- **Visible relay adapter behaviour.** §2.3 says relays are not
  registered as adapters from a logic perspective. The visual
  layer still draws them. How the consumer is _supposed_ to render
  them (and whether the framework provides a default no-op style)
  is consumer territory but worth a recommended pattern.
