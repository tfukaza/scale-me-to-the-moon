# World coordinates and depth in the workshop

The workshop uses one [camera](../../app/src/lib/pallet/works/workshop-camera.ts) to register foundations, project the physical floor and convert pointer positions. Stacked Node.js tools, adjoining chambers, their moving loads and the outboard crane now use positions relative to their parent. The same projection now places PostgreSQL drawers, RabbitMQ racks and the Celery press.

## One set of sprites

The same desktop artwork travels to every viewport. A given machine state selects the same atlas, frame, anchor and occlusion layers on phones and desktop. Zoom the whole scene on the shared pixel grid. At minimum zoom, allow more rows or a different camera framing. Keep hit targets on the projected sockets. The launch dock reserves room for the full crane swing and both hanging cables. An old saved position without that clearance uses the home position.

Check both orientations and fractional device pixel ratios. Pause on the same crane pose, resize, then compare the jib, cable drops and touch target. The menu cards and moon use the same source artwork at every width. A short landscape title screen can crop the top of the moon.

## Register a sprite

Compose a world point with `atOffset(parent, u, v, z)`. The two deck axes use tiles. Height and the optional atlas pivot use native pixels. Pass the point, a stable numeric ID and the footprint to `camera.sprites(parts)`. It returns the projected foot and sprite anchor in paint order. For buildings, `camera.register(foundations)` also indexes positions by pad for artwork and controls. Rebuild these registrations when the layout changes. Use `camera.pick` with the field bounds and the mount height to interpret a pointer.

The [depth resolver](../../app/src/lib/pallet/works/sprite-depth.ts) checks overlap along the camera ray before snapping. It orders the resulting dependencies back to front. A flat surface has zero height. Omit the height for a building of unknown extent. Exact ties and cycles use a stable fallback. Divide interlocking artwork into separate surfaces for correct occlusion inside openings.

## A missed roof in Preview rush

An agent opened [Preview rush](http://localhost:5173/campaign?chapter=render-farm&goal=2&extra=1), raised Node.js to three floors and placed Blender. Before the fix, clicking the upper deck hit the background. Selecting Blender from the building label placed the removal target 14 native pixels above the orange bracket. The exposed front edge missed and two empty corners accepted clicks.

The floor now projects the socket once per layout from the host's position and floor count. Its diamond covers the same four corners during placement and removal. The host can be opened from its roof. A click on a lower copy cannot change the tool. A desktop agent repeated this at 1360 × 810 and 1024 × 650. At DPR 1.25 the measured difference between the bracket and the target center fell to at most 0.02 native pixels.

| Reproduction | What it checks |
| --- | --- |
| [Camera tests](../../app/src/lib/pallet/works/__tests__/render-engine.test.ts) | A saved offset of (−1, 1) on a 960 × 560 board puts the feet at (468, 287), the sprite pivot at (468, 303) and the third seat at (468, 111). Pick each plane after changing the scale and field bounds. |
| Roof selection | Click the exposed roof, test the painted diamond and both lower copies at DPR 1.25 and 2. Move the worker by (−4, −2) half steps, resize before committing, then compare the same 12 × 12 rotor pixels in preview and on the floor. |
| Overlapping foundations | Place the worker closer than the normal aisle for an overlap test. On a 960 × 680 board, sample pixel (568, 330) against each isolated housing. Moving Blender half a tile along one axis puts it in front. The other axis puts Node.js in front. Reverse the inputs and compare every pixel at six seeks, including rewind. |
| Chamber handoff | Sample the joined chamber at 7.25 ms. Check the bed, box, edge and arm on desktop at DPR 1.25, 1.5 and 2.625. |

The [renderer](../../app/src/lib/pallet/works/floor.ts) and the transparent machine targets consume the same back-to-front foundation order. Moving surfaces need finer ordering within a footprint. The [fiber router](../../app/src/lib/pallet/works/loom.ts) uses the camera at both ends. The [crossing renderer](../../app/src/lib/pallet/works/fiber-depth.ts) assigns each jacket, pulse, cut and loss burst to its own strand. A future outage no longer changes the intact crossing.

## Picking through an opening

Open [the museum](http://localhost:5173/campaign?chapter=museum-tickets&goal=3). Each of the sixteen sockets uses the [same projected position](../../app/src/lib/pallet/works/grid-floor.ts) for fitting, pointing and playback. A Call owns its Send socket and both return sockets. Selecting any of them opens the same machine. Check both on the [closed host](playtests/node-platform/13-closed-museum.png) and on the [working grid](playtests/node-platform/10-museum.png).

| Native offset from the editable roof pivot | Previous pick | Painted surface and current pick |
| --- | --- | --- |
| (−26, −33) | Router | Filter through the window |
| (−44, −11) | Filter | Router lip in front |
| (−88, −33) | Nothing | Filter edge |
| (44, −11) | Empty socket | Router edge |

Compare all four pixels against the source atlas, click through the first two and resize with the Filter selected. The [path test](../../app/src/lib/pallet/works/__tests__/render-engine.test.ts) checks that the last 25 side positions coincide with the first 25 front positions. In the running game, check for a single box crossing the joint under the front arm at 7.25 ms. Reverse the foundation order and rewind through both approaches.

The crane's long arm used to miss clicks beyond the dock while empty air accepted them. The crane check tests the solid truss and its openings, raised lift and rewind at DPR 1.25 and 2. On Eight together the intake dropped four, two and then zero requests as capacity increased. At 1× the final sample ran at 30 fps with a 33.4 ms p95 frame gap.

Resizing also changed the shortest cable and reassigned a focused cutting tool to a different socket. Placement still gives short leads first choice of space. Controls keep their socket order. The construction check verifies focus before cutting. An immediate cut after resize failed three times at DPR 2 before the fix and passed three times afterward.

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
- [x] Test two crossing fibers. Reversing submission and varying the future outage left zero changed pixels in intact crossings and the expected cut endpoints. The rear pulse changed 108 pixels and its loss burst changed 58. Neither touched the foreground jacket.
- [x] Register the joined module and its moving box. Check the lip, open window and reversed depth through rewind on both approaches. Confirm exactly one box.
- [x] Register the outboard crane and the two suspended fibers. Test the arm, transparent openings, full reach and rewind on phone and desktop.
- [x] Register PostgreSQL, RabbitMQ and Celery. Compare drawer masks, row occlusion, press contacts and measured outcomes during playback and rewind.

## Storage, queues and workers

**PostgreSQL.** The [mounts](../../app/src/lib/pallet/vault-mounts.ts) locate the receiver, apron, outgoing copy, two front rows and three side drawers relative to the same foundation. Each drawer carries five positions and its own mask. Moving by (−2, −4) projected half steps translated every clipped row and the carton by (−24, −28) native pixels. The drawing test follows the third drawer through release and rewind. The former rectangular target missed all 910 solid pixels sampled across the upper ear. The same probe after registration missed zero. The desktop check tests both the metal and open sky at two viewport sizes.

In The morning edition, the primary changes to v2 at 45 ms. Select the clock at the failed delivery to see the primary at v2 and the replica at v1 at 154 ms. The replica still reads v1 at 231 ms, then shows v2 at 232 ms. The plates follow the selected row and disappear during motion. The finish hides the plates because both shelves have caught up. Changing the receipt route kept Rae's 53 ms trip but raised the result from 7/8 to 8/8. Breaking news independently committed at 45 ms, replied locally at 53 ms, applied at 132 ms and confirmed both sites at 144 ms.

**RabbitMQ.** The top of the second queue extended beyond the old target. The live broker check probes the head and open space at 1360×810 and 1024×680, DPR 1.25 and 2. At 460 ms the upper carton's silhouette had 378 visible pixels and 31 hidden by its own lip. All twelve machine crops matched across the change, including retries after a crash.

**Celery.** [The press](../../app/src/lib/pallet/works/task-machine.ts) registers 24 positions per foundation. Each occupied pose paints one independent carton and restores only the metal in front. Sixteen 160×160 crops matched the previous render through rewind. On Agent platform the same Monday traffic scored 12/15 at $43/hr without Express and 15/15 at $48/hr with one Express slot. The press test held 30 fps and the broker test sampled 30.3 fps, both with a 33.4 ms p95 gap. Pause held the scene still.

### Picking at the edge of a moving part

A whole label position rounds to CSS pixels. Two adjacent silhouettes could round in opposite directions at a pitch of 0.8 CSS pixels. [SpriteTarget](../../app/src/lib/pallet/works/SpriteTarget.svelte) keeps the fractional shift and the native scale in the same transform. Transparent holes still expose the object behind them.

- PostgreSQL check found 316 misses on the writer at 1 ms and missed all eight projecting copy teeth. The target now uses the drawer, fork and dispatch poses that paint the machine. Across a 39×45 region, no solid or open sample disagreed at either display density. The tip is clear at 1 ms and selectable at 22.5 ms. Seeking back restores the opening. The same setup failed a stale read and passed with the receipt read at the primary.
- Celery check originally missed 40 samples on the press head. At 278 ms the new target agreed on 2,191 solid points and 3,810 air points. The same tip cleared at 460 ms. At 1× the run sampled 29.7 frames per second with a 33.4 ms p95 interval. The Express slot took the result from 12 to 15 on time. The independent carton and the raised die use the same contacts as the artwork.

Both checks used 1360×810 and 1024×680 at display ratios 1.25 and 2. Comparing 40 storage crops and 16 press crops before and after the picking change found no painted differences. Crane and RabbitMQ checks also passed.
