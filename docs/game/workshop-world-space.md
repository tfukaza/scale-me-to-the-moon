# World coordinates and depth in the workshop

The desktop workshop now uses one [camera](../../app/src/lib/pallet/works/workshop-camera.ts) to register foundations, project the physical floor and convert pointer positions. The first migration covers stacked local Node.js tools beside a 2×2 task machine. The remaining migration concerns overlapping tools, the outboard crane and moving drawers.

## A missed roof in Preview rush

An agent opened [Preview rush](http://localhost:5173/campaign?chapter=render-farm&goal=2&extra=1), raised Node.js to three floors and placed Blender. Before the fix, clicking the upper deck hit the background. Selecting Blender from the building label placed the removal target 14 native pixels above the orange bracket. The exposed front edge missed and two empty corners accepted clicks.

The floor now projects the socket once per layout from the host's position and floor count. Its diamond covers the same four corners during placement and removal. The host can be opened from its roof. A click on a lower copy cannot change the tool. A desktop agent repeated this at 1360 × 810 and 1024 × 650. At DPR 1.25 the measured difference between the bracket and the target center fell to at most 0.02 native pixels.

| Reproduction | What it checks |
| --- | --- |
| [Camera tests](../../app/src/lib/pallet/works/__tests__/workshop-camera.test.ts) | A saved offset of (−1, 1) on a 960 × 560 board puts the feet at (468, 287), the sprite pivot at (468, 303) and the third seat at (468, 111). Pick each plane after changing the scale and field bounds. |
| `node tools/art/lunar/verify-construction.mjs --desktop` | Click the exposed roof, test the painted diamond and both lower copies at DPR 1.25 and 2. Move the worker by (−4, −2) half steps, resize before committing, then compare the same 12 × 12 rotor pixels in preview and on the floor. |
| `node tools/art/lunar/verify-depth.mjs` | Place the worker closer than the normal aisle for an overlap test. On a 960 × 680 board, sample pixel (568, 330) against each isolated housing. Moving Blender half a tile along one axis puts it in front. The other axis puts Node.js in front. Reverse the inputs and compare every pixel at six seeks, including rewind. |
| `node tools/art/lunar/verify-mounts.mjs --desktop` | Sample the joined chamber at 7.25 ms. Check the bed, box, edge and arm on desktop at DPR 1.25, 1.5 and 2.625. |

The [renderer](../../app/src/lib/pallet/works/floor.ts) and the transparent machine targets consume the same back-to-front foundation order. This covers square footprints resting on the deck. It cannot resolve an extended crane, a load passing under a lip, or a drawer that changes depth halfway through its stroke. Those cases need separate surfaces. The [fiber router](../../app/src/lib/pallet/works/loom.ts) now uses the camera at both ends. The [crossing renderer](../../app/src/lib/pallet/works/fiber-depth.ts) assigns each jacket, pulse, cut and loss burst to its own strand. A future outage no longer changes the intact crossing.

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

- [x] Register the Node.js foundation, stacked local seat and adjacent task. Test projection, picking, negative offsets, scaling, resize and the placement preview.
- [x] Reverse equal-depth and overlapping machine submissions and compare pixels across rewind. Confirm the expected foreground housing on both sides of a seam.
- [x] [Test two crossing fibers](../../tools/art/lunar/verify-fiber-depth.mjs). Reversing submission and varying the future outage left zero changed pixels in intact crossings and the expected cut endpoints. The rear pulse changed 108 pixels and its loss burst changed 58. Neither touched the foreground jacket.
- [ ] Move the joined module and its moving box to registered parent anchors. Step across the lip and rewind. Test an opaque surface and a transparent opening for both visibility and pointer selection. Compare reversed submissions and confirm exactly one box.
- [ ] Apply the same rules to the crane, PostgreSQL, RabbitMQ and Celery. Retire their duplicated offsets as each case passes. Compare a failed and a passing build with the same seed before and after migration. Verify identical measurements and smooth 1× playback.
