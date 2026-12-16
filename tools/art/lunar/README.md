# Lunar Industrial sprites

Run the game from `app` with `npm run dev` and open [/preview/factory-art](http://localhost:5173/preview/factory-art). The preview uses the same game clock, broker, HTTP service and Canvas floor as the workshops. It has no save or grading path.

## Animation and recordings

Run `node record-pace.mjs chambers` to capture [the brake, task beds and S3](../../../docs/game/recordings/integrated-handoffs.mp4) and [the two claim rules and reader positions](../../../docs/game/recordings/holds-and-edits.mp4). Run `node record-pace.mjs banks` to follow [twenty trays and a readback](../../../docs/game/recordings/waiting-chambers.mp4). These are native desktop crops with the shared capture clock. See the [viewing notes](../../../docs/game/machine-handoffs.md) for the cut times and the stationary objects to check.

Rebuild individual castings with `node bake-local.mjs`, `node bake-task.mjs`, `node bake-bucket.mjs`, `node bake-log.mjs`, `node bake-mysql.mjs` or `node bake-platform.mjs`. Append `--verify` to compare the registered frames to the checked-in art. Run `node verify-local.mjs workers` for the parked ticket, losses, release, rewind and two capacity experiments. The paused ticket comparison reads native canvas pixels at fractional desktop density.

The game and recorders share [the 30 fps setting](../../../app/src/lib/ui/animation-rate.json). Use `capture-rate.mjs` when recording a new comparison. `frameStep` advances by the difference between successive rounded timestamps so thirty frames cover exactly one second. `pauseForCapture` positions the camera between browser refreshes before playback begins. Trigger edits by elapsed time with `frameAt`.

With the game running, run `node verify-animation.mjs --desktop` from this directory for desktop timing. Omit the flag for desktop and phone checks. Run `node --test capture-rate.test.mjs` for long captures and edits across cuts. Rebuild [Node.js](../../../docs/game/recordings/access-check.mp4) with `node record-pace.mjs access` and [RabbitMQ](../../../docs/game/recordings/broker-lanes.mp4) with `node record-pace.mjs queues`. Earlier study footage retains its original timing.

Run `node verify-crafting.mjs` to check both storage layouts, the edit stepper and all seven optional recipe shifts. Capture the [shared nozzle](../../../docs/game/recordings/rocket-crafting.mp4) with `node record-pace.mjs crafting` or the [two spare engines](../../../docs/game/recordings/repairs-first.mp4) with `node record-pace.mjs repairs`. Each clip shows the failed design followed by a full 1× launch after a change to one socket.

Use `node record-pace.mjs rush` to compare [two overlapping edits and orders](../../../docs/game/recordings/orders-during-rebuild.mp4). The first run meets both deadlines but delivers four outdated orders. The second starts at 16 seconds. Rebuild the registered front and rear clamp jaws with `node bake-return.mjs`. Use `--verify` to reverse the source draw order and check the atlas and placement data.

`node verify-packing.mjs` checks when the seal on the carton meets the lowest Assembler die pixels. It samples the running deck at 1× in both orientations, including arrivals from the queue. Recreate the [chained modules](../../../docs/game/recordings/chain.mp4) with `node record-pace.mjs chain`.

`node bake-uplink.mjs --verify` checks the three serializer plates against the camera that registered the crane's carrier. Each place stays occupied through the end of its send. Paper stubs move to the three side pockets as the fiber lights. `node verify-sender.mjs` checks both kinds of rejection, a paused burst, cycling the latch on the left side of Node.js and a full delivery. Recreate the [sender comparison](../../../docs/game/recordings/sender-buffer.mp4) and [receiver comparison](../../../docs/game/recordings/receiving-rack.mp4) with `node record-pace.mjs sender`. Verify every rail pose with `node bake-intake-rack.mjs --verify`.

For the [parallel and chained readers](../../../docs/game/recordings/reader-cpus.mp4), use `node record-pace.mjs readers`. The central spindle follows actual CPU reservations. The two chambers can continue reading from storage while the spindle rests. Overlapping Redis probes share a sweep. Consecutive SQL reads reset between rows.

Run `node verify-readers.mjs` to check the inlet during the first 320 ms of preparation at 1×. The stack holds up to eight visible tickets, with the newest on top. The rear lip masks each ticket as the feeder draws it down. A neighbor receiving a tray through the joint must never show a second stack of fresh requests, even if the first reader skips its lookup.

For [NGINX in Three CPUs](../../../docs/game/recordings/nginx-routing.mp4), run `node record-pace.mjs dispatch`. The opening six seconds show the rush and both groups of replies. At six seconds A is down. At nine seconds B is down. Watch the lit contact on the right switch change sides. The green bridge at the front rises when a reply leaves for Crews. Use `node verify-dispatch.mjs` to check the two strokes, contact lights, pause and rewind, then `node verify-modules.mjs` to test removing a switch, disconnecting its leads and recovering during maintenance.

Use `node record-pace.mjs echo` to compare [the same load on Echo and Store](../../../docs/game/recordings/echo-and-save.mp4). Watch the two arrow plates below the bypass arch. Both Echo tools face the same direction. Their inputs pass along the plates, then the active return lead turns coral. The printer stays idle. The successful save returns from PostgreSQL before a sheet rises.

## Release artwork

Use the [machine catalog](http://localhost:5173/preview/factory-art/catalog) to inspect the technology, service and factory rows. Switch between idle, work and overload. Compare all four heights and try each pressure with and without effects. Use **Game** in the [interactive study](http://localhost:5173/preview/factory-art?scene=priority) for the real cable routing and motion sheets. Check [Dispatch desk](http://localhost:5173/workshops/new-grad/dispatch) and [Guestbook](http://localhost:5173/workshops/new-grad/guestbook) for spacing, labels and actual workloads.

The release bake uses the same orthographic workshop as the study. The game loads PNG cells and their registration data. Three.js and the high resolution models stay in this directory.

| Source | Output and use |
| --- | --- |
| `workshop.js`, `network*.js`, `storage.js`, `containers.js` | Technology and service mechanisms, alternate reads, host sockets, pods and stack sections |
| `release.js`, `bake-release.mjs` | Render at six times native resolution, reduce with stable dithering and export stills, 24 px badges, motion sheets and vent positions |
| `bake-effects.mjs`, `exhaust.js` | Reusable steam, smoke and flame frames, floor tiles, foundations, lift and broker actions |
| `jacks.js`, `bake-jacks.mjs` | Four jack orientations, selected poses, tintable cable sleeves, elbows and the optical path and the repeating uplink for the compact modem |
| `bake-ground.mjs` | Sixteen steel finishes, matching repeat for the GPU floor, and contact shadows for pedestal and chassis |
| `handoff.js`, `bake-handoff.mjs` | Recessed cargo lift and stamp with a registered tape mask |
| `orbital.js`, `bake-orbital.mjs` | Sixteen poses each for Voyager, Survey, Relay and the shuttle. `../orbital.py` retains the sky and Moon |
| `scenarios.js`, `bake-scenarios.mjs` | Scenario card subjects and host illustrations in three native sizes |

From this directory, **npm run bake** rebuilds the study, the edge crane and all release assets. **npm run bake:release** reuses the existing study atlas. Use **npm run verify** to check both sets of exports. Use the Lunar Industrial bake for all these files. The older Python machine and cable generators produce the previous formats.

For faster iteration, run `node bake-release.mjs --sample network nginx frr` to inspect four poses per model in `/tmp/network.png`. After one full bake, `node bake-release.mjs network pack` regenerates only that family and combines its badges and vents with the other cached families. Always include the generated sheets and matching JSON changes together. The local intermediate cache is disposable.

### Construction and collapse

Run `node bake-life.mjs` after the release stills. The output under `machines/life` uses the same anchors as idle. Each sheet has seven columns and three rows. Frames 0–11 assemble the machine and 12–20 collapse it. The two adjoining frames reuse the exact idle image. The full crane uses its wider camera in `bake-crane.mjs`.

The offline builder in `assembly.js` groups geometry by position in the assembled mechanism. Supply explicit stages for parts that span several layers, such as the crane cables. Keep temporary internals hidden once the casing closes. Review both sequences one frame at a time in the equipment catalog, including the tallest machine and smallest pod.

Rebuild the yard’s concrete and paint with `node bake-ground.mjs`. The menu and the playable floor share `yard-paint.png`, a transparent atlas of worn lane markings, allocation brackets and stencils. Each 48×28 stamp uses a four-bit edge mask and a finish derived from the steel tile, so the scuffs stay fixed when the camera moves. Run `node bake-yard.mjs` for the full yard, or add `--reuse-radio` to keep the receiver bearings. This also builds `pad-build.png` from the original pedestal parts. Its eight stages use the standard foundation origin. The four curb sockets meet the optical cable eight pixels above the floor and sit on the four-pixel concrete lip. The small pods have six frames per idle, work and strain row, plus 24 lift positions for Node.js. See `yard-atlas.ts` for registration. The receiver index records the pivot and feed of each pose. Native angles share identical pixels where possible. The title intro runs once before the recorded cluster workload loops.

### Registering a machine

1. Add the model to the appropriate family in `release-catalog.mjs` and its builder. Match row order to the TypeScript registries. Return the model-space exhaust outlet from the builder. Put aliases and tier spacing in `app/src/lib/factory/machine-families.json` so both bake and runtime use the same physical parts.
2. Use six columns and three rows for idle, working and overworked poses. Base cells measure 136 × 132 with origin (68, 100). Add the tier rise to both the height and the origin Y. The raised pad stays fixed at the tile origin. The chassis mounts 16 pixels above it. Preserve the ingress socket on existing boards by extending the crane pad off the deck.
3. Keep dense actions separate when they need more frames. The 24-frame Node.js and Celery lifts share one head across heights. RabbitMQ reuses the same intake, discharge and simultaneous strokes over both rail configurations. PostgreSQL and SQLite have distinct read and write passes. Use the registered tape mask for crate colors.
4. Read workload from the shared clock and reported machine state. `FloorMotion` selects poses, completes short actions and drives a fixed pool of vent effects. Queued machines vent steam, throttled machines vent smoke and critical pressure adds fire. Paused and reduced-motion presentation must keep the same packet positions and outcomes.
5. Check the rendered machine at native zoom, beside a neighbor and fully stacked. Verify the title, scrollable studies, camera resize and the GPU atlas when changing the shared registration. Use the short-jib crane in diagrams and on the dense Everything deck. Edge intakes use the crane.

## Study 11

Use [the project sprite skill](../../../skills/design-scale-me-to-the-moon-sprites/SKILL.md) for art direction, packet handoffs, pixel alignment, stacking and optimization. Invoke it with `$design-scale-me-to-the-moon-sprites` when installed.

[Inspect the full-size models](http://localhost:5173/preview/factory-art/clockwork) or play [Dispatch desk](http://localhost:5173/preview/factory-art), [Guestbook](http://localhost:5173/preview/factory-art?scene=guestbook) and [Guestbook with SQLite](http://localhost:5173/preview/factory-art?scene=sqlite).

### Edge modem

The [crane modem](http://localhost:5173/preview/factory-art/clockwork?model=crane) uses the normal pad and socket at the western edge. The jib reaches past the westernmost corner of the entire deck. Two independent jackets wrap around offset pulleys and hang toward Earth. The [compact crane](http://localhost:5173/preview/factory-art?modem=compact) shares the same socket.

`crane-rig.js` defines the hinge, sheave tangents and drop geometry. `crane.js` builds the cab, revolving machinery and Warren trusses. Use `npm run bake:crane` to rebuild just this module. The full bake includes it. The camera covers a wider rectangle at the same pixel density. The final sheet packs 17 lift positions, Raw and Flat stills, and a repeating strip for the straight part of the drop. `lunar-crane.json` registers the drum, pulleys and light paths with the sheet.

Keep the crane on the outside of the deck. When changing the map, check the entire vertical run against the deck silhouette. A different facing needs a new 3D camera-relative bake. Sample motion from the shared playhead and use the scene's playback pace so both workshops show the same lift. Reduced motion holds the resting pose.

### Inspect the recesses

Look at the dark opening, the parts inside it and the edge that passes in front of them. Compare the full-size render with the dithered board. The modem's three vents should stay separate in shadow. Celery's crank pin should slide in the slot as the press descends. PostgreSQL's extended ear should reveal both rods and the gear drive. A second cutout in the ear keeps the rack visible from the far side.

Use `panel()` from `mechanics.js` to form a rounded plate or cut a window through an extrusion with `shape.holes`. On the right wall the horizontal coordinate increases toward negative Z. Check clearance through the whole stroke and inspect how much of the moving part the near edge covers from the game camera.

### Blender optical printer

Rebuild the campaign printer with `node bake-printer.mjs`. Use `--verify` to reverse opaque draw order before reduction, check the plate against its guides and front lip and compare the shipped atlas and manifest. The gallery and printer share the Blender hood in `storage.js`. The printer turns its bench 45 degrees in model space so four identical exposed holders can share registered assets.

| Installed state | At rest | On pickup | When demand exceeds capacity |
| --- | --- | --- | --- |
| Capped | Steel cover | No carrier | Work stays on the source queue |
| Open, one to four slots | Each installed well exposes two guides | A single plate or thick pack enters the assigned well, moves under the scanner and sinks behind its own front wall | Busy slots keep their original packs while waiting jobs accumulate at RabbitMQ |
| Two source queues | One lens per allowed source, primary nearest | Only the actual pickup source flashes | A borrowed final holds its slot to completion |

Run `node record-pace.mjs printer` to compare one reserved slot with three long jobs and a simultaneous preview. Use `node record-pace.mjs queues` for dispatch and the Celery intake. Both capture the campaign at 1×.

### RabbitMQ conveyor configurations

Keep **Mixed arrivals** and two workers selected to compare the same jobs in all three modes. About one second into [Urgent first](http://localhost:5173/preview/factory-art?scene=priority), the second and fifth waiting crates lift on opposite sides and drop through the rim. [Inspect the raised conveyor](http://localhost:5173/preview/factory-art/clockwork?model=rabbitPriority) to see both pairs of rollers open.

| Dispatch order | Installed parts | What to check |
| --- | --- | --- |
| [FIFO](http://localhost:5173/preview/factory-art) | Low roller bed and single end chute | The head of the line tips through the right well. |
| [Urgent first](http://localhost:5173/preview/factory-art?scene=priority) | Elevated chassis and eight split roller gates | Selected orange crates drop in place while routine crates wait. |
| [Weighted 2:1](http://localhost:5173/preview/factory-art?scene=weighted) | Same elevated chassis and gates | A routine crate can leave while urgent work waits. Follow the broker's actual choices. |

Each mode supports capacities of 4, 8 and 16 and either one or two workers. **Urgent bursts** uses the campaign workload where immediate handoffs can bypass every gate. **Mixed arrivals** uses preview data with the same timing and interleaved job classes. Both run on the shared broker. The art study tests exercise these combinations and check all eight pickup positions.

Every machine uses RabbitMQ’s camera, castings and seeded wear map. The machines, crates, cables and foundations render at 8× resolution. The same bake produces the enlarged stills and the native atlas. `mechanics.js` adds shared fittings, roller beds, shafts, coils and fasteners to the original parts in `clockwork.js`.

Use RabbitMQ as the reference for future sprites. Let a recognizable part of the technology’s logo shape the machine or the tool it uses. Give each silhouette a single clear action. Hold the extended pose long enough to spot it on the small board. Keep broad surfaces in the technology’s enamel color. Group fine vents on one service panel and route narrow pipes between actual fittings. Check the unlabelled dithered sprite beside the rabbit before adding any more ornament.

| Machine | What to watch | Source |
| --- | --- | --- |
| Crane modem | The winding gear turns as the jib rises. A light travels along the hanging fibre and around the pulley. | `crane.js` |
| Compact crane | A short jib lifts the paired fibre over the winding drum. | `short.js` |
| RabbitMQ | The ears drive the intake press. The side shutter and counterweight move during dispatch. Both conveyor modules share the intake, dispatch and simultaneous strokes. | `clockwork.js` |
| Celery | An elevator lifts a crate onto the rollers. A crank recessed into the C-frame drives the stamp through a slotted yoke. Three rods rebound as the blue-banded crate falls through the outlet. | `dispatch.js` |
| Node.js | A pallet lifts a crate through the roof into a fork. The fork makes a full turn and returns the pallet to the shaft. The sign settles as the pallet descends. | `guestbook.js` |
| PostgreSQL | The ear on the viewer’s left extends on a write and the one on the right extends on a read. Twin pistons stay exposed while the trunk touches the record. [Compare all three poses](http://localhost:5173/preview/factory-art/clockwork?model=postgresql). | `guestbook.js` |
| SQLite | The quill pivots at the nib as the carriage writes across the ledger or scans in reverse. The cartridge fits all four tiers at the same point on the foundation. | `guestbook.js` |

## Bake

From this directory run

```sh
npm ci
npx playwright install chromium --only-shell
npm run bake
npm run verify
```

The lockfile pins the authoring tools independently of the game. Commit the generated PNGs in `app/static/lunar` and the corresponding `lunar-atlas.json` together. The comparison sheet shows the raw render, palette reduction and ordered dithering from left to right. These are stills. Each animated row of the runtime atlas has a resting pose followed by twelve frames. Celery and the Node.js carousel each use two rows for a continuous 24-frame stroke.

The four static Node.js racks share the same animated roof. Project the full height of each rack from `nodePitch` in `infrastructure.js` to export `nodeOffsets`. Bake rotation in 3D for every turn of the carriage and every tipping crate. Draw each frame at native size on the same snapped grid as the foundation.

`rabbit-rim.png` packs the recessed bed, foreground lip and two orientations of a single gate. Reuse the gate at all eight projected slots. The manifest exports the chassis, rail and gate offsets from `infrastructure.js`. Place the crates between the rollers and the foreground lip so each crate disappears behind the wall. The verifier checks registration, support and clearance at every slot.

`crate-strip.png` pairs 24-pixel wooden boxes with the shaded tape mask directly below. It holds the resting pose, twelve tipping poses and two stills for Raw and Flat. `crate-study.png` uses the same arrangement for a single high-resolution pose. Edit `bands` in `lunar-crates.ts` to recolor the tape. The renderer caches the tinted sheets across replays. `npm run verify` checks atlas coverage, stack registration and both mask sheets without rebaking them.

## Live floor registration

- Snap saved centers to the local deck grid for drawing, cable routing and hit testing. One pad spans three tiles. Its outer wall is 48 board units from its center. Route on the ground, then project the sockets up by half the 16-pixel pedestal height. The optical pulse and cable grips follow the baked bends and sag.
- Key the deck finish to its local column and row, independent of camera motion. Stamp the ground shadow beneath the footing, then the smaller shadow beneath the machinery. The GPU texture repeats the same finishes and seams every 16 cells.
- Give each machine one cargo path. Node.js, Celery and RabbitMQ have dedicated carriers. The standard hatch on the front ledge has 24 frames. Hold at frame 9 while waiting, continue into the stamp for service, or return via frame 18 for an abandoned wait. Keep the hatch fixed to the pad when its machine shakes. Check clearance against projecting drawers and modules at every tier.

## Model conventions

- Use Y up and about 34 model units per floor tile. The orthographic camera looks along the X/Z diagonal at an elevation of asin(14/24). Each tile projects to a 24 by 14 pixel step. The projected origin is (80, 110) in every 160 pixel cell.
- Keep the foundation independent of the chassis. Raise each machine, its attachment and its work by the exported `rise`. Insert additional server sections below the roof.
- The three cable runs in `infrastructure.js` fit the sockets of the fixed study layouts. Each glass strip exports its projected path in art pixels. A new route shape needs a matching baked run. The optical highlight travels along this path, green toward a worker and blue on the return.
- Draw live work after the chassis. The broker sample is in arrival order, with the oldest visible job on the right. The inlet lift feeds the track on the left. Green and orange bands distinguish routine and urgent jobs. Use the policy from `QueueLine` to select the conveyor and each departure's recorded position to open its gate. Keep surviving crates in their original slots until the supports return. Jobs taken immediately bypass the track. A plus count covers jobs beyond the eight drawn positions.
- Dispatch admissions occur at the queue. Each accepted batch triggers intake lights because there is no timed incoming cable leg. Worker transfers and Guestbook round trips use the recorded legs. The outgoing light deliberately starts during the crate’s fall. These visual durations use the shared playhead and never change a job’s timing. Queue depth includes retries and excludes jobs in service.
- Compare Game and Dither with labels off, then try Overload, one and two workers, priority, and SQLite with all four host tiers. Check movement, pause and reduced motion at integer and fractional display densities.

## Pallet Works study

Run the game from `app/` on `main` with `npm run dev`. Campaign checks and recordings use [the game server](http://localhost:5173) by default. For the older preview scripts below, run `export YARD_URL=http://localhost:5173` before testing to point them at the same checkout. Change the port if Vite prints a different one. These tools use the Playwright installation in this directory.

- `node bake-switchbank.mjs --verify` renders the six socket mechanisms through all six positions and compares native pixels and registration points. Omit the flag to regenerate the PNG and JSON.
- `node verify-works.mjs` plays every starter and passing fixture through the chapter desk, opens a receipt, jumps to it, fits parts and checks the grade. It also draws sampled frames at two densities, resizes the phone and checks touch controls. Set `WORKS_PROOF=/tmp/works-results.json` to save the paired check values for the [results table](../../../docs/game/works-results.md).
- `node record-works.mjs --proof` writes one still per segment to the system temporary directory. Omit the flag to regenerate [the reel](../../../docs/game/recordings/works.mp4) using ffmpeg. The six segments use the regular floor renderer and measured receipts on a fixed review deck. The time window and playback speed change between segments.
- `node bake-return.mjs --verify` checks the replacement crane deck, three carton finishes, missing stops, late dial and all the projected mount offsets.
- `node record-works.mjs --returns` renders the [18-second paired dock recording](../../../docs/game/recordings/returns.mp4) on matched timelines. Add `--proof` for stills only.
- `node bake-joints.mjs --verify` checks the six coupling poses, connector badges and batch plates against the native atlas and registration offsets.
- `node record-works.mjs --kits` renders [ten five-second shots](../../../docs/game/recordings/kits.mp4) including prepacked stock, stale copies, the two-key press and the spare nozzle. The recording pauses briefly on an incompatible pair.
- `node record-works.mjs --models` records [the four blueprint comparisons](../../../docs/game/recordings/blueprints.mp4). Add `--proof` to either command for stills.


### Node.js chambers and floors

- Run `node bake-platform.mjs` to regenerate the bases, chambers, couplings, fittings, supports and stock icons. Run with `--verify` to compare shipped pixels, reverse opaque draw order before reduction, and sweep both parcel outlines through each pose.
- The Filter scans 28 positions and the Assembler descends through 16. Both return home within the same service interval. For each axis and depth pass, `chamber-motion.json` starts with pixels common to every position, followed by the moving pixels for each pose. Render the rear pair, the parcel and then the front pair at the original registration. Keep the five indicator phases independent of tool motion. Run `node verify-filter.mjs` to measure both tools at 1× and `node verify-mounts.mjs --desktop` to recheck the seams after resizing.
- Clone uses a complete 30-step cycle. The read head rises as the copy head descends. Store runs its 11 positions down and back. Run `node verify-copy.mjs` to sample the shafts at 30 fps during real desktop reservations, pause both jobs and verify the heads return home. Record the CPU comparison with `node record-pace.mjs cores`.
- The fixed Store and Clone lanes use the registered chambers too. Each has a safety stop centered on its inner jack, 24 pixels inboard of the tool and 17 above the base origin. `node verify-copy.mjs` checks these stops and the revision seal in the opener. Use `node record-pace.mjs opener` for all three trips.
- The two-output Router uses the `a`, `b` and `both` sweeps. Keep both receivers raised until an outlet is removed. Only `solo` folds the second tower. Run `node verify-router.mjs` for motion and `node verify-mounts.mjs --desktop` for the moving arm over the parcel at 7.25 ms.
- `pallet-cutaway.js` splits each tool into registered rear and foreground sprites. The contact plane lies 15 pixels above the mounting origin. One pitch projects to (±48, 28). The joint sits halfway between adjacent centers. The platform has a five-tile footprint. Measure jacks from its ground center at y − 16, using the half-tile steps (±12, 7). The mounting plane sits nine pixels higher. `pallet-support.js` raises the entire editable deck 88 native pixels. Keep the base and fiber jacks fixed.
- `pallet-fittings.js` bakes independent attachments on the near ledge. Change the fittings with the selected inputs or route. Avoid pre-rendering the product of all settings. The two decks share one configuration while their recorded jobs remain independent.
- With the game server running, `node verify-mounts.mjs` checks physical screen pixels at the shared seam and after resizing. `node verify-floors.mjs` checks actual edits, routing, billing and receipts. `node record-pace.mjs through` and `node record-pace.mjs floors` capture close-ups of the live 1× run.

### Lighting checks

On the workshop floor, use the full contact footprint under the base. A stacked machine shades only the layer below it. The lower rim should catch more light than the recess under the roof. Check both `node verify-cores.mjs` and `node verify-floors.mjs`. Compare the [worker and chain recording](../../../docs/game/recordings/node-platform-cpus.mp4) and the [broker rails](../../../docs/game/recordings/broker-lanes.mp4). Recreate them with `node record-pace.mjs cores` and `node record-pace.mjs queues`.
