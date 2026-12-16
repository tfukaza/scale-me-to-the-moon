# World coordinates and depth in the workshop

Proposed long-term work for the v0.3 desktop floor. The first milestone is a stack of Node.js floors beside a 2×2 task machine. A player should be able to follow a box under a roof, click the exposed socket and move the building without the box, highlight or cable drifting out of place.

## Where errors can enter today

- [The floor](../../app/src/lib/pallet/works/floor.ts) sorts whole stations by the projected height of their centers. Equal values inherit input order. A crane, drawer or overhanging roof can extend beyond the area that its center represents.
- The floor bakes ordinary fiber into the background and draws interruptible fiber separately. Pulses have another pass. Two physically identical crossings can therefore depend on which cable can fail.
- [Construction](../../app/src/lib/pallet/works/ConstructionTools.svelte) converts the pointer to a pad position. [The workshop UI](../../app/src/lib/pallet/works/PalletWorks.svelte) separately positions the roof target. The sprite, bracket and input region can disagree when a registration offset changes.

These are findings from the source. Capture the following cases in the live game before changing the renderer.

## One position for each physical feature

1. **Place an object in the world.** Give it a stable identity, a footprint on the two deck axes and an elevation. Store named attachment points relative to their parent. A socket belongs to a module on a floor of a building. Moving the building changes one parent transform. The socket, attached fiber, selection corners and cargo path all follow. Keep placements on the half-tile grid and allow continuous motion between anchors.
2. **Project through one camera.** Distinguish world coordinates, native art pixels and client coordinates in TypeScript. Reuse the [projection and inverse](../../app/src/lib/factory/isometric.ts), [deck origin](../../app/src/lib/pallet/works/workshop-deck.ts) and [pixel density](../../app/src/lib/factory/pixel-density.ts). One deck step projects to (24, 14) or (−24, 14) native pixels. Apply elevation and the sprite's registered pivot once. Snap the composed result to the shared pixel grid. Apply pan and zoom uniformly. Keep CSS positioning at the UI boundary.
3. **Pick through the same camera.** For placement, intersect the pointer ray with the chosen deck plane. A screen point alone cannot distinguish the roof from the floor underneath. For selection, walk visible shapes front to back, respecting transparent holes and opaque obstructions. Ignore decorative effects. Only the top floor accepts module edits. Screen-space menus and tutorial cues can follow a projected anchor.

Keep the existing [saved layout](../../app/src/lib/pallet/works/construction.ts) readable. Its offsets measure projected half steps across and down. For a saved pair `(across, down)`, the displacement in deck tiles is `((down + across) / 4, (down - across) / 4)`. For example, `(2, 0)` moves half a tile on each axis in opposite directions, or 24 native pixels to the right. Test this conversion with negative offsets, Undo and reload.

## What draws in front

Build a back-to-front order for overlapping surfaces using their world bounds and the camera direction. Compare depth before pixel rounding. Resolve true ties with stable object and part identities. Keep the ordering independent of array order, object creation time and whether artwork was cached.

When two objects trade places across their overlap, split their artwork at that boundary. A single depth value for an entire building cannot represent a load inside it. Use registered rear and front pieces or pose-specific masks. The same visible surfaces should determine which object receives a click.

| Case | Expected result |
| --- | --- |
| Joined tools | Both beds sit behind the load. The near lip covers its lower edge. Exactly one box crosses the shared socket. |
| Stacked deck | The roof hides the back of the lower tool. Cargo is visible through the opening. The rear selection corners stay behind the housing. |
| Crossing fibers | Order the overlapping segments locally. The jacket, pulse, cut ends and impact stay at their own segment's depth. Changing outage eligibility leaves the intact crossing unchanged. |
| Crane or database drawer | The moving part can pass in front of one surface and behind another. Its shadow stays on the receiving surface. |

Cache static overlap relationships when the layout changes. Reuse working storage for moving parts. Sample all poses from the existing 30 fps playback frame. The renderer consumes the simulation's observations. Camera and draw order changes must preserve event times, cable latency and grades.

## Migration and acceptance checks

- [ ] Add repeatable scenes for equal-height neighbors, a three-floor host, a joined pair and two crossing fibers. Record the expected front object at specific overlap pixels and the expected pointer target. Include a transparent opening.
- [ ] Migrate the Node.js foundation, stacked mounts and adjacent task first. Test projection and inverse on each floor, including fractional desktop display scales, zoom, resize and moved foundations. Verify that a ghost lands exactly where the installed object appears.
- [ ] Reverse the submission order with stable identities. Compare pixels and pointer targets. Toggle a future outage on an intact cable and repeat. Pause, step across a transfer and rewind to the same frame. Check for missing or duplicated cargo.
- [ ] Apply the same rules to the crane, PostgreSQL, RabbitMQ and Celery. Retire their duplicated offsets as each case passes. Compare a failed and a passing build with the same seed before and after migration. Verify identical measurements and smooth 1× playback.
