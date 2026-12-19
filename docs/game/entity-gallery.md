# Entity gallery

[Open the gallery](http://localhost:5173/gallery) · [Browse the register](../../app/src/lib/gallery/index.ts) · [Project rules](../../AGENTS.md)

Start the game with `npm run dev` from `app/` and choose **Entity gallery** on the main menu. The gallery brings the playable art together so a player can recognize a familiar machine as the factory grows. It also makes a conflicting design much easier to spot.

[![Entity gallery showing the programmable platform and its neighbors](art/entity-gallery.webp)](http://localhost:5173/gallery)

## Before adding or changing artwork

1. **Find the entity by job.** Search for its name, a part variant, a source filename or an asset path. Press **/** to search. Check **Related** for the equipment that does the same job on another floor. An empty result is a reason to check the code and relevant floors for a missing entry.
2. **Inspect the existing model.** Select a card. Step through its poses, change the installed variant, then play and pause it. Expand **Art and source** to see the stable ID, implementation and original sheets. Copy the URL to point a reviewer at the same card.
3. **Visit the floor.** Follow the playable link when present. Check the machine with its real cables, neighboring hardware, pallet and shadows. Follow one customer's request in the measured replay. Check which component owns the work, where a load waits and how the player sees the result.
4. **Change the shared original.** Reuse its model, camera, pivot, ports, depth, dimensions and state selection. Never fork by story, caption, screen dimensions or pixel ratio. A new physical device needs a distinct job. Put fitted hardware, colors, read and write strokes, outages and reservations under the existing entity where possible.
5. **Register and verify in the same change.** Update the entry, variants and source links. Use the production painter or the registered cells from its atlas. Check for aliases, duplicate art and missing poses. Reopen the card and compare two installations in motion and paused on desktop and phone with fractional DPR. Verify customer outcomes against the shared clock. Log unobserved or unresolved states in the relevant review.

## Follow one design through the factory

| Question | Inspect | Then play |
| --- | --- | --- |
| Where does the application run? | [Node.js platform](http://localhost:5173/gallery#works-platform). Compare the fixed lane with the [workshop server](http://localhost:5173/gallery#desk-nodejs) on the same card. | [Catalog launch](http://localhost:5173/workshops/new-grad/catalog) |
| Which application answered this request? | [All 18 Node.js platforms](playtests/node-platform/03-all-hosts.png) on a 100-building installation. Follow a request to the platform that actually took it. | [Everything app](http://localhost:5173/workshops/launch-grid?size=100) |
| Where do I decide which fields to query? | [Query Builder](http://localhost:5173/gallery#module-query) and [Call / SQL](http://localhost:5173/gallery#module-read). Compare the stamp, Send and both return strokes. | [Rae’s kit service](http://localhost:5173/campaign?chapter=kit-service&goal=1) |
| Which return is waiting at Merge? | [Roof pallets](http://localhost:5173/gallery#cargo-roof-pallets) shows a flat bound feed page and a thin upright headline edition on the same carrier. | [Parallel study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=parallel) |
| Where does a kit go? | The [export Pod](http://localhost:5173/gallery#works-pod-video) lifts a carton between two jaws. The [film printer](http://localhost:5173/gallery#works-film-pod) winds a reel. The [screen](http://localhost:5173/gallery#works-projector) waits for delivery. | [A pair of late orders](http://localhost:5173/campaign?chapter=launch-screenings&goal=3) |
| What gets replicated? | A [Pod](http://localhost:5173/gallery#works-pod-web) runs a service. A [host](http://localhost:5173/gallery#api-host) supplies capacity. Check the same socket ready, starting, overloaded, offline and reserved. | [Moonshot](http://localhost:5173/campaign?chapter=moonshot&goal=1) |
| Is the read correct? | Follow the [fiber](http://localhost:5173/gallery#works-fiber) into the [Fabric panel](http://localhost:5173/gallery#works-fabric) and along the [trunk](http://localhost:5173/gallery#fabric-trunk). A neutral address can produce a blue or orange [fin pallet](http://localhost:5173/gallery#fin-pallet). | [The wrong fins](http://localhost:5173/campaign?chapter=sky-prints&goal=4), print 434 |
| Can two crews share a read? | Compare the [read clip](http://localhost:5173/gallery#pod-clip) open and closed with and without [RAM](http://localhost:5173/gallery#pod-memory). Inspect the same striped jaw on an occupied host. | [One hot drawing](scripts/sky-prints.md#share-a-read-while-it-is-in-flight), print #4 |
| What survived the outage? | Compare the empty, fetching, blue, orange, expired and busy red-ringed poses of the [API](http://localhost:5173/gallery#api-host) and [renderer](http://localhost:5173/gallery#renderer-host). The window holds the last drawing the Pod actually loaded. | [Watch a replacement warm up](scripts/sky-prints.md#watch-a-replacement-warm-up) |
| Why did a free worker turn a request away? | Compare the [queue gauge](http://localhost:5173/gallery#queue-magazine) and the [render host](http://localhost:5173/gallery#renderer-host). The last refusal can still be visible after the queue empties. | [The broadcast](http://localhost:5173/campaign?chapter=sky-prints&goal=6), request 1651 |

Compare the shared [deck tile](http://localhost:5173/gallery#deck-tile), [fiber crane](http://localhost:5173/gallery#works-fiber) and [jack](http://localhost:5173/gallery#works-jack) on the Tutorial, workshop and Campaign floors. Bookmarks for the former crew dock, adapter and freight case now open the crane. Check both [directions of travel](recordings/crane-fiber.mp4) at the collar and the two vertical drops.

## Node.js platforms

The [grid painter](../../app/src/lib/pallet/works/grid-floor.ts) places the same modules from `module-grid.webp` on the modular deck. Small arrows show the direction on the dark treads. The [conveyor joint](http://localhost:5173/gallery#module-joint) bridges a working seam and caps an open outlet with a crossbar. [Intake](http://localhost:5173/gallery#module-in) has an outside roller seat for the next waiting ticket and the same [shutters](http://localhost:5173/gallery#works-queue-shutter) PostgreSQL uses to count its buffer. The [Splitter](http://localhost:5173/gallery#module-splitter) feeds both lanes. [Merge](http://localhost:5173/gallery#module-merge) parks the first load until its matching lane arrives, then delivers the pair to [Pack](http://localhost:5173/gallery#module-pack). Node.js starts at 4×4 in the lab and can be [resized on the floor](node-platforms.md#resizing-the-roof). A [fixed handler](../../app/src/lib/pallet/works/service-grid.ts) moves its admitted load from Intake along a straight belt to Reply over the measured service interval. Parallel worker slots can run separate rows. An editable service exposes its actual program. In **Everything app**, select a Node.js server and compare a feed Call bound to **Live inbox** with one bound to **Primary**. Check the selected customer's returned posts and time on each run.

The [stacked platform](http://localhost:5173/gallery#works-stacked-platform) shows the deck on its raised steel base. Broad light gray rails outline each tier. The moving chevrons follow the belts. Dark caps break the outline at the visible corners where neighboring decks overlap in projection. Fiber jacks sit in the base wall. Use the two- and three-floor poses to inspect the outlines and **Load window** to see the amber glass light while the deck carries a parcel.

The [Fiber crane](http://localhost:5173/gallery#works-fiber) shows all four bearings used on the Everything app floor. Each bearing uses the same crane, beam and adapter. The two hanging strands are separate from the crane body so the deck can obscure them where it crosses in front. Muted blue-gray cladding keeps both strands visible even when the bright cores face away from the camera.

The [cable underpass](http://localhost:5173/gallery#fiber-underpass) marks where a physical run crosses the foundation of another machine. The two wall collars belong to the same run. Closely packed strands share a wider opening. A cable that ends at that machine uses its usual jack.

In [Sky prints](http://localhost:5173/campaign?chapter=sky-prints&goal=6), select **Pod template** and switch between API and Renderer. Compare the [gallery template](http://localhost:5173/gallery#pod-template) with [two fitted readers on the floor](playtests/node-platform/12-pod.png). Each reader has a separate Intake, Call, Reply and empty result. The Pod chooses a ready reader before sending. **Split reads** alternates when both are available. An empty or stale answer ends that lookup. Fit [RAM](http://localhost:5173/gallery#pod-memory) or [shared reads](http://localhost:5173/gallery#pod-clip) and compare the first table fetch with the next request on the same Pod.

## Where to register a change

The [typed entry](../../app/src/lib/gallery/types.ts) describes a physical design. Its ID doubles as the URL fragment. The [index](../../app/src/lib/gallery/index.ts) checks duplicate IDs and unknown references, groups related equipment, indexes search terms and loads images on demand. Preserve IDs when changing labels.

| Source | Coverage |
| --- | --- |
| [Service floor](../../app/src/lib/gallery/works.ts) | Fixed services, fitted devices, Pods, control hardware, volumes and their working poses |
| [Modules and cargo](../../app/src/lib/gallery/parts.ts) | Roof machinery via the shared grid painter, parts, records, pallets and fittings via the cargo register |
| [Host banks and wiring](../../app/src/lib/gallery/yard.ts) | Host phases, reservations, fiber, cables, queues, fins, primary and standby, plus [Pod template](http://localhost:5173/gallery#pod-template) fittings, two neutral calls and both observed RAM variants |
| [Workshop desk](../../app/src/lib/gallery/factory.ts) | Desk equipment and infrastructure, including older designs for comparison |

The gallery shows inspection poses at a slow pace. It does not measure jobs, simulate a second shift or certify an animation's timing. Use the actual platform for gameplay evidence and every new video. The catalog groups variants and does not attempt to list each customer, decorative background, UI icon or possible wiring layout.

## PostgreSQL

[Writer](http://localhost:5173/gallery#works-pg) · [Replica](http://localhost:5173/gallery#works-replica) · [Drawing archive](http://localhost:5173/gallery#drawing-archive) · [Desk writer](http://localhost:5173/gallery#desk-postgresql) · [Desk replica](http://localhost:5173/gallery#desk-postgresql-replica)

All five entries load `/machines/pallet-vault.png`. Compare their idle housing, hoist, hydraulic head, guard and receiver before checking the installed fittings. The side coupling identifies a standby. The archive shows the drawing on the actual fork and shelf. The desk adds extra drive sockets by tier. Check the [live transfer](recordings/inside-the-cabinet.mp4) against the [two shelves](art/postgres-lift.webp).

Watch the [intake shutters](http://localhost:5173/gallery#works-queue-shutter) on the left jamb of [Twelve different kits](http://localhost:5173/campaign?chapter=catalog&goal=1). The first wait opens a window at 28 ms. During playback the [fiber jack](http://localhost:5173/gallery#works-jack) carries only light. The API and render host cards include a **Read ticket** cycle through the roof hatch.

## RabbitMQ

The [assembled queue](http://localhost:5173/gallery#works-broker) shows the head, front guard, rollers and pickup lamps. In **Parallel gates**, follow the cartons around the corner and watch three gates open together. In [Moving pickup](http://localhost:5173/gallery#moving-pickup), follow the nickel shoe up the side guides while a carton tips into the outlet well. The two configurations have 66 poses each. Compare [Shuttle pickup](http://localhost:5173/tutorial?lesson=kits/dispatch/1) with the [film queue](recordings/rabbit-queue.mp4) to see how the openings handle taller cargo.

## Scheduled work

Compare the [Cron reader](http://localhost:5173/gallery#works-cron), [Pod controller](http://localhost:5173/gallery#works-controller), [startup lamp](http://localhost:5173/gallery#works-pod-boot) and [reserved slot](http://localhost:5173/gallery#works-pod-boot-support). A timer issues an order. The lamp only rises once a Pod occupies a host slot. Watch the [five-second release](recordings/cron-startup.mp4) with the controller and both hosts in view.

## Coverage and open work

The register contains 146 entries across eight groups. All 5,081 sampled frame and variant combinations produced pixels. The 845 samples covering the Node.js platform, Pod template and seven module cards stayed inside their native canvases. There are 59 distinct playable destinations including configurations, and six entries with source references only.

- [Entity audit](entity-identity-audit.md) tracks visual differences by role and installation.
- [Viewport audit](viewport-identity-audit.md) covers browser size, camera, origin and density.
- [Engine audit](engine-coverage-audit.md) distinguishes measured work, disconnected starts and illustrative animation.
- [Art playtest log](art-playtest-loop.md) records evidence from actual gameplay.
