# Lunar Industrial sprites

Before editing a model, sheet or animation, find the entity in the [gallery](http://localhost:5173/gallery). Check related equipment and inspect its poses and source. Follow the [registration and playtest checklist](../../../docs/game/entity-gallery.md). Change the shared original and verify the same machine on two playable floors, desktop and phone.

Run the game from `app` with `npm run dev` and open [/preview/factory-art](http://localhost:5173/preview/factory-art). The preview uses the same game clock, broker, HTTP service and Canvas floor as the workshops. It has no save or grading path.

## Animation and recordings

Run `node bake-module-grid.mjs` for the pale Node.js roof, bolted module bases, independent belt and tool poses, and four orientations of the joined and capped conveyor seams. Run `node bake-underpasses.mjs` for the four wall faces and six widths of cable sleeves. Repeat with `--verify` to compare the shipped pixels. The original optical path still supplies the timing and light.

Run `node bake-platform.mjs --supports-only` for the Node.js support sheet. The lower rows of the sheet hold the compact posts for modular decks 29 art pixels apart. Add `--verify` to compare reversed mesh order and the shipped pixels. Check [stacked floors in Everything app](../../../docs/game/node-platforms.md#stack-a-nodejs-host) with the lower decks in shadow.

The [Node.js processor](http://localhost:5173/gallery#works-processor) and [programmable platform](http://localhost:5173/gallery#works-platform) share the casting in `service-badge.js`. Verify both with `node bake-processor.mjs --verify` and `node bake-platform.mjs --verify`. On the service floor compare [The blueprint depot](http://localhost:5173/campaign?chapter=blueprint-depot&goal=1) and [The fifth disk](http://localhost:5173/campaign?chapter=fifth-disk&goal=1). Keep the pressure flap, fault lamp and pallet mouth unobstructed.

For the [Shipyard](../../../docs/game/scripts/shipyard.md), run `node bake-shipyard.mjs` for the Fabric panel, server cabinets, trunk, waiting trays, refusal flag, half-tile cases and power plates. The 56×64 tray cells share a (28,42) pivot. The 2×2 panel seats at (56,52) and the two cabinet shells at (56,72) with the Pod head 24 pixels above the foot. Use ordinary fiber from a building to a panel. Mask bits point along +u, +v, −u, −v. Run `node bake-scale-host.mjs` for the shared green Node.js head and `node bake-scale-host.mjs --renderer` for the jade renderer dome. Both use 48×48 cells and a (24,32) pivot. Repeat the commands with `--verify` to check reverse draw order and shipped pixels. Test at max load on [the actual deck](http://localhost:5173/shipyard).

For the [PostgreSQL writer and its volume](../../../docs/game/scripts/recover-data.md), run `node bake-mounted-disk.mjs` here, then repeat with `--verify`. The 104×112 cells share a (52, 80) foot. Rows 0–1 show the cradle before and after a commit. Rows 2–3 show the local drive, row 4 the writer’s coupling and row 5 the vacant bed. Column 0 is at rest. Column 1 opens the detached clamps or raises the starter. Columns 2–9 follow the measured service interval. Check the assembled rack, cable ends and save receipt on the [live floor](http://localhost:5173/campaign?chapter=recover-data&goal=2).

Rows 6–8 of that sheet hold the second PostgreSQL blade. Read across ten columns per row, starting at cell 0. Each CPU piston has an idle pose and four work poses. The cell is the left pose plus five times the right pose. Cell 25 shows startup. Try [The missing save](http://localhost:5173/campaign?chapter=recovery-line&goal=3) at 7,004 ms and tap the scheduler to resize one Pod. The drive stays on its original blade. Only the two measured extra service lanes raise these pistons.

For the [Moonshot array](../../../docs/game/scripts/moonshot.md), run `node bake-scale-host.mjs --verify` to check all 84 registered poses, including the second bank with reservation clamps. Inspect the sheet on a [live floor](http://localhost:5173/campaign?chapter=moonshot&goal=6) while the power fails and returns.

[Control room](../../../docs/game/scripts/agent-platform.md) uses three registered sheets. Run each command here without `--verify` to regenerate the sheet. Check the assembled result [on the platform](http://localhost:5173/campaign?chapter=control-room&goal=1) with a queue and a moving press.

- `node bake-worker-collet.mjs --verify` checks the empty and loaded rails, their highlighted poses and the loose fin fixture held during a drag.
- `node bake-job-cargo.mjs --verify` checks each half-tile load and its mint rim against the moving jaws. The folded fins use the local holder.
- `node bake-provider-gauge.mjs --verify` checks one to three socket banks and the separate striped carriage. Occupied pistons change the silhouette. The carriage uses twelve positions along the front rail and shares the bank’s pivot. On [The provider limit](http://localhost:5173/campaign?chapter=control-room&goal=3), compare 855, 856 and 876 ms with three Main workers and one Fast worker. [Live gauge replay](../../../docs/game/recordings/provider-pistons.mp4)

For [The launch uplink](http://localhost:5173/campaign?chapter=launch-uplink&goal=1), check the send-buffer counter against the measured refusals. The public adapter has no cargo positions. The older [sender study](../../../docs/game/recordings/uplink-crews.mp4) shows the retired loading equipment.

For [The review room](../../../docs/game/recordings/review-room.mp4), verify both sheets with the two commands below. Cargo cells 37–40 hold the wire cone, wire rocket and corresponding solid prints. Use the same pivot and half-tile bed at Intake, RabbitMQ, Blender and the inspector. Each pair of fitted slots has its own tier. Recheck both platen contacts, projector travel, the hood hit area and the [handoff](../../../docs/game/art-service-review.md#the-model-chambers) at 6,034–6,538 ms.

For [Launch replays](../../../docs/game/recordings/launch-film.mp4), run `node bake-grid-cargo.mjs --verify` and `node bake-task.mjs --verify`. Cargo cells 33–36 hold the preview reel, the HD stack and their two sealed masters. The ground contact and orthographic camera match the other half-tile loads. Keep the hub, shutter and slot cassettes on separate measured strokes. Inspect the [handoff, blocked outlet and recovery](../../../docs/game/art-service-review.md#the-film-chamber) in the Campaign.

For the [museum cache](../../../docs/game/recordings/museum-cache.mp4), run `node bake-edge.mjs --verify` here. Omit the flag to rebuild. Keep the nickel rail, nine gold tab positions and seven moving fan frames registered to the enamel case. The resting blades are in the case. Use the assembled cover and grilles when extracting the moving blades. The neighboring pocket stays seated during a pickup or exchange.

The same cache atlas includes the independent nickel roller bed. Keep the bed tangent, tray pivot and aperture registered to the table in `pallet-edge.js`. A vertical move uses the same rounded offset for the bed, tray and visible target. Compare the miss at 184.25 ms, pickup at 264.25 ms and replacement at 400–401 ms in [One more exhibit](http://localhost:5173/campaign?chapter=museum-tickets&goal=4). [Live roller lift replay](../../../docs/game/recordings/cache-lift.mp4)

For [Six launch crews](../../../docs/game/recordings/crew-records.mp4), verify the module grid, grid cargo and table reader together. Cargo frames 21–24 hold rocket plans, 25–28 hold engine plans and 29–32 hold one to four filed sheets. Each tab represents a distinct outgoing key in that record, including embedded children. A prepared assembly travels whole. The red cone is the existing kit insert at 14. Keep the table reader’s inspection lift separate from the output shoe and clear the old side plug behind the fifteen windows.

Pack uses four orthographic enamel jaws. Copy the near jaw from the full tool pass with the isolated mesh as a mask. Stamp it above the load. The recessed roller contacts prevent belt changes from sharing edge pixels with the crimper. The 512 combinations of four facings, eight inlet masks, four belt poses and four crimp poses matched the assembled model, including all 92,160 foreground samples. Check both the early train and the ready engine with the jaws still open.

Run `node bake-blueprint-columns.mjs` to rebuild the neutral orthographic component cards for the Everything App lookup and receipts. The 36×36 exposures use the registered grid-cargo optics and geometry without a pallet. Add `--verify` to compare the atlas and frame manifest. Inspect the lookups and measured parts on [Key study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=keys).

For the [depot return train](../../../docs/game/recordings/depot-verdict.mp4), run `node bake-table-reader.mjs --verify`, `node bake-grid-cargo.mjs --verify` and `node bake-reply-gate.mjs --verify`. Omit the flag to rebuild. Keep the reader registered to the vault housing and test simultaneous disk and output motion. The outlet and input rack use separate projected anchors. Cargo frames 18–20 add gold nozzle bands to the three tank colors in 8–10.

Each Reply signal row covers one of sixteen inlet masks. Column 0 is dark. Columns 1–3 show kept, mismatch and full at the inspection tick. The pistons retract through 7–9 and then 4–6 as the pallet lowers. Verify the registered overlays against each belt and lift position. On the actual roof, check a diagonal approach and a straight one. One cap can be behind the next car, so both repeat the verdict and the recessed face carries its symbol.

Record every new demo in the live Campaign or Tutorial on the space platform. Keep the surrounding buildings, cables and incoming or returning cargo visible. Isolated views are useful for inspecting bakes. Show the actual player interaction and the resulting measured run in a demo. See the [art playtest log](../../../docs/game/art-playtest-loop.md) for coverage.

With the game running, use `node record-roof.mjs --pair` to capture [the final three SQL runs](../../../docs/game/recordings/depot-sql.mp4) at 1×. Each run opens at Sol’s request after Bo’s four edits. Omit `--pair` for the [opening comparison](../../../docs/game/recordings/depot-platform.mp4). Set `YARD_URL` for another port. The recorder uses the visible SQL machine, index and replay controls and keeps the previous recording until encoding completes. Verify the four SQL key combinations and moving hardware with `node bake-module-grid.mjs --verify`.

Run `node bake-roof-receiver.mjs --verify` to check the four optical receiver orientations. Align the ground point with the end of the routed fiber. The receiver surrounds the rear jack and the front jack covers its face.

Run `node bake-owner-drive.mjs` to rebuild the rotary drive and receiving socket. Add `--verify` to compare every pose with the shipped sheet and reverse the opaque draw order. The 36×48 frames share pivot (18, 36). Each row holds idle, four read phases and four write phases. The two enamel finishes each have a parked and raised flag row. The socket below them carries a half-tile landing at (0.75, 0.75) and elevation 16. Check [the same instant on both decks](../../../docs/game/art-service-review.md#the-fifth-disk).

Run `node bake-owner-map.mjs` to rebuild the matching map hardware. The revision dials, collars, marker levers, clockwise teeth, closed stop and queue semaphore share the drive camera. The bake writes the mounting points alongside the frame rectangles in `owner-map.json`. Use `--verify` to check the placements and pixels against the shipped atlas. Both bakes run in `npm run bake:release`.

Run `node bake-stamp-reader.mjs` to rebuild the [receipt press](../../../docs/game/art-service-review.md#the-receipt-press) or add `--verify` to check the shipped sheet. Mount the 88×72 frame by its (44, 48) pivot at the vault roof centre. Feed and press strips move independently. The 24×32 patch at (42, 21) restores teeth and shadows across their contact. Compare all 90 pairings to the assembled model.

Run `node bake-screening-booth.mjs` to rebuild the projection terminal and its cassette pivot. Add `--verify` to compare the 24 poses, including reversed mesh draw order. The first cell is the dark screen. Eight loading cells move the shutter while the shared master reel rides through the well. The following 15 cells show the launch. Check [the live floor replay](../../../docs/game/recordings/screening-booth.mp4) for a batch arrival and a rewind to before delivery.

The Pod rack bake also supplies the twin-spool GPU printer. Its fixed body, moving gate and selection lamp share the contact on both racks. The carrier uses the same raw reel frame as RabbitMQ. Compare a cold reservation with the first incoming reel and look for the empty gate after a power cut.

Run `node bake-pod-rack.mjs` to rebuild the [Assembler press](../../../docs/game/art-service-review.md#assembly-shift) and host hardware. Add `--verify` to check reverse draw order, the shipped sheet and frame registrations. The open grating sits at 27 model units and the compact shoe at 30. The same paper receipt sits two art pixels higher on the compact shoe. Check the brass collars, lift, head and receipt together when two workers turn over at 6,004–6,008 ms. On the [reader deck](../../../docs/game/art-service-review.md#launch-control), the shutter, impeller and pilot register to the same foot. Watch both readers at 2,012 ms. Leave the right half-tile clear for the lift.

The film Pod's gate has one parked pose and 17 working poses on the same rack pivot. The separate spool layer has one parked pose and 12 angular positions. Check the gate above the raised half-tile reel at full extension and leave a small clearance between the two roller ends. [Launch screenings platform replay](../../../docs/game/recordings/film-pod-gate.mp4)

The export Pod has 11 positions for each jaw and 12 angles for the strap coil. Keep the coil behind the raised carton and check the front jaw across the crate edge at full contact. The rear jaw, coil and front jaw use the same pivot as the fixed bander. [Export Pod platform replay](../../../docs/game/recordings/export-pod-bander.mp4)

For the [Editions press](../../../docs/game/art-service-review.md#the-shared-stamp-press), run `node bake-seal-press.mjs --verify` and `node bake-pod-rack.mjs --verify` here. Omit the flag to rebuild. The counter uses 160 × 160 frames at pivot (80, 108). Keep the three recessed lenses independent of the crank and locked paper feed. The little plum dies on the host have a folded boot pose and a separate working stroke. Compare the twin bars on both machines in [the platform replay](../../../docs/game/recordings/relay-press.mp4).

Run `node bake-pod-switches.mjs` to rebuild the [Pod controls](../../../docs/game/art-service-review.md#the-interrupted-worker). Use `node bake-pod-switches.mjs --verify` to compare all 20 poses against the shipped sheet. Each 48×44 frame seats at (24, 27). Hardware, lease and toleration each have two positions with the warning flag down or up. The fourth row pairs the Pack and Spread lever with the Fixed and Follow load governor. The final row adds the Dispatch transfer lever at both detents with its warning dog lowered and raised. Both decks use the same pivots.

For the [archive handoff](../../../docs/game/art-service-review.md#launch-archive), run `node bake-encoder.mjs --verify` for the FFmpeg carriage, shutter and S3 bed. Check the queue receipt and storage commit separately.

For the [Node.js roof](../../../docs/game/node-platforms.md#programming-the-roof), run `node bake-module-grid.mjs` and `node bake-grid-cargo.mjs` here. The machine sheet uses `cwebp` for lossless compression. Append `--verify` to either command to compare the output. Model each 1×1 casting in the world camera. Call joins three castings along the rim. Register the send well and each result independently. Reuse `conveyor.js` for the moving steel links and chevrons on the roof and NGINX. Use `roller-bed.js` for the deck height, roller spacing and steel finishes on the loading beds. Bake a resting base and separate four-frame strips for each moving part. All share a 104×80 frame and the (52, 46) pivot. Strips replace only pixels that changed in a full render, including newly exposed surfaces. The atlas shares identical strips between configurations.

For [Two launch sites](../../../docs/game/recordings/two-launch-sites.mp4), run `node bake-vault-register.mjs --verify` and `node bake-module-grid.mjs --verify`. The first checks the two dial mounts and the empty, brass and conflicting lease key poses against reversed mesh order. The second includes each Call’s seven lamp states. Poses 0–1 show the local wait and commit. Poses 2–4 show both pending, writer committed and replica confirmed. Poses 5–6 are the two dim idle fittings. The glass turns with the machine. Keep the lenses clear of the send carriage and both return wells.

Run `node bake-kit-cargo.mjs --verify`, `node bake-sqlite-mount.mjs --verify` and `node bake-grid-cargo.mjs --verify` for the [kit handoff](../../../docs/game/art-service-review.md#the-open-kit-carrier). Omit the flag to regenerate. Keep the half-tile insert on the same bed in the chamber, drawer and roof. The first fourteen grid cells retain their existing numbers. Check both file lamps with the same replay paused on different hosts.

The SQLite drawer has a hollow casting. Its rollers and grips follow the same height as the carried part until the near lip hides them. Check the same drawer with the roof open and on the service floor. Resize to an odd roof depth and check that its one-tile mounting stays flush with the platform. [Live drawer replay](../../../docs/game/recordings/sqlite-drawer.mp4)

The cargo sheet keeps a 32×40 frame and a (16, 30) pivot for every half-tile load. Frames 0–3 carry an empty ticket and the three pipe colors. Frames 4–7 carry a nozzle, fins, a receipt and a closed kit. Frames 8–10 carry cone plans for Standard, Reinforced and Cryogenic tanks. The collars have one, two or three marks so the player can follow the fit without relying on color. Use the same cargo frames on the return lift, roof and [depot tray](../../../docs/game/recordings/depot-query.mp4). In the [first Campaign run](../../../docs/game/recordings/kit-roof.mp4) check the incoming nozzle, the receipt on the return lift and the empty tickets before and after the route changes.

Draw the belts first. A Call has independent intake, send, return and outgoing drives. Draw send before return. When both lifts move, the small join patch restores the pixels where one exposes the other. The Filter has one rotating bed with a retractable fence and a strip for each exit. Draw the half-tile pallets in depth order. In the [Node.js workshop](http://localhost:5173/preview/blueprint-library/node), step to 34.25 ms for the two lifts, 60 ms for simultaneous intake and discharge, and 115 ms for the Filter and its chosen belt. Check the same poses after resizing and scrubbing backwards.

Run `node record-pace.mjs chambers` to capture [the brake, task beds and S3](../../../docs/game/recordings/integrated-handoffs.mp4) and [the two claim rules and reader positions](../../../docs/game/recordings/holds-and-edits.mp4). Run `node record-pace.mjs banks` to follow [twenty trays and a readback](../../../docs/game/recordings/waiting-chambers.mp4). These are native desktop crops with the shared capture clock. See the [viewing notes](../../../docs/game/machine-handoffs.md) for the cut times and the stationary objects to check.

Rebuild individual castings with `node bake-local.mjs`, `node bake-task.mjs`, `node bake-bucket.mjs`, `node bake-log.mjs`, `node bake-mysql.mjs` or `node bake-platform.mjs`. Append `--verify` to compare the registered frames to the checked-in art. Play a worker shift to inspect the parked ticket, losses, release, rewind and two capacity experiments. Compare paused tickets on the native canvas at fractional desktop density.

Both S3 hoists use the half-tile cargo contact. The nickel drive shoes ride with the hoists in slots baked from the same model. Check the shoes as the old reels clear the top sill and new reels enter from below. Each shoe should be hidden at both ends of the exchange. [S3 platform replay](../../../docs/game/recordings/s3-hoist-guides.mp4)

Run `node bake-dns.mjs --verify` to check the left and right contacts, centered scan and red trip lamp. In [Mission relay](http://localhost:5173/campaign?chapter=mission-relay&goal=1), follow one crew from its fresh lookup to a cached read while the entrance is closed, then through its next fresh lookup. [DNS platform replay](../../../docs/game/recordings/dns-address-contacts.mp4)

Run `node bake-wan.mjs --verify` to check the relay’s open contacts, trip lamps and registered light guides. In [The last revision](http://localhost:5173/campaign?chapter=mission-relay&goal=4), follow a private return before the outage, then check the guide gap and first restored transmission. [WAN platform replay](../../../docs/game/recordings/wan-isolation.mp4)

The game and recorders share [the 30 fps setting](../../../app/src/lib/ui/animation-rate.json). Use `capture-rate.mjs` when recording a new comparison. `frameStep` advances by the difference between successive rounded timestamps so thirty frames cover exactly one second. `pauseForCapture` positions the camera between browser refreshes before playback begins. Trigger edits by elapsed time with `frameAt`.

Run `npm test` in `app/` to check projection, picking, depth and the simulation clock. Check timing on the live floor on desktop and phone. Inspect long captures across cuts. Rebuild [Node.js](../../../docs/game/recordings/access-check.mp4) with `node record-pace.mjs access` and [RabbitMQ](../../../docs/game/recordings/broker-lanes.mp4) with `node record-pace.mjs queues`. Earlier study footage retains its original timing.

Play through crafting to check both storage layouts, the edit stepper and all seven optional recipe shifts. Capture the [shared nozzle](../../../docs/game/recordings/rocket-crafting.mp4) with `node record-pace.mjs crafting` or the [two spare engines](../../../docs/game/recordings/repairs-first.mp4) with `node record-pace.mjs repairs`. Each clip shows the failed design followed by a full 1× launch after a change to one socket.

Use `node record-pace.mjs rush` to compare [two overlapping edits and orders](../../../docs/game/recordings/orders-during-rebuild.mp4). The first run meets both deadlines but delivers four outdated orders. The second starts at 16 seconds. Rebuild the registered front and rear clamp jaws with `node bake-return.mjs`. Use `--verify` to reverse the source draw order and check the atlas and placement data.

Check when the seal on the carton meets the lowest Assembler die pixels. Sample the running deck at 1× in both orientations, including arrivals from the queue. Recreate the [chained modules](../../../docs/game/recordings/chain.mp4) with `node record-pace.mjs chain`.

Use `node bake-intake-rack.mjs --verify` for the [receiving rack](../../../docs/game/recordings/receiving-rack.mp4) on Node.js. Its queue is independent of the public adapter.

For [Fleet contract](../../../docs/game/recordings/fleet-peak.mp4), use `node bake-host-bank.mjs --verify` and `node bake-pod-press.mjs --verify`. Omit `--verify` to rebuild the sheets and registration data. The locked camera keeps the cabinet digits, four contact states and spring movement inside the original casing. The press has a parked pose and twelve working poses with a separate interlock. Compare day 91 hours 1, 7 and 8 on the service floor. Keep the crane, rental contacts, billing roll and physical leads visible in recordings.

For the [read clip](../../../docs/game/recordings/pod-clip.mp4), `node bake-pod-memory.mjs --verify` checks the three original RAM cam stops and eight combined poses against the assembled model with reversed draw order. Each clip pose includes its own detents and housing. A live waiter closes the striped yoke. Verify [the front cassette](http://localhost:5173/gallery#pod-clip) and both occupied host sockets after changing it.

For [Pod memory](../../../docs/game/recordings/pod-restart.mp4), run `node bake-host-memory.mjs --verify` after verifying both base sheets with `node bake-scale-host.mjs --verify` and `node bake-scale-host.mjs --renderer --verify`. Omit `--verify` to rebuild. The reader is part of the assembled host model. Each CPU angle can shade its corner differently. The bake compares 800 poses against the matching bare hosts and stores 71 distinct patches in `host-memory.png`. The frame map in `host-memory.json` registers the patches on the same camera. Inspect both [API](http://localhost:5173/gallery#api-host) and [renderer](http://localhost:5173/gallery#renderer-host) at full load.

For the [Flight computer replay](../../../docs/game/recordings/flight-stream.mp4), run `node bake-gpu.mjs --verify`, `node bake-stream-printer.mjs --verify` and `node bake-call-sign.mjs --verify`. The GPU has separate fans, socket states, lifting jaws and flags. Use the shared number tubes beside the crane. Check the printer at idle, first token, partial strip and through all seventeen return poses. The same wheel index and paper use the dock camera. Compare the finished report at 1,656 ms and the unfinished report at the 12,000 ms close. Omit `--verify` to rebuild. [Live printer replay](../../../docs/game/recordings/token-printer-return.mp4)

For the [Control room replay](../../../docs/game/recordings/job-tracking.mp4), run `node bake-call-sign.mjs --verify`, `node bake-check-bank.mjs --verify`, `node bake-receipts.mjs --verify` and `node bake-dispatch.mjs --verify` here. The dock bake compares digits, lamps and relay inserts with the assembled machine. The checkpoint bake verifies seven flag angles per contact state, independent flag layers and all eight assembled combinations from each side. Verify the angled paper fits the drawer, then compare the RAM and SQL flags at the 656 ms crash. Omit `--verify` to rebuild. [Live flag replay](../../../docs/game/recordings/checkpoint-flags.mp4)

For MySQL, `node bake-mysql.mjs --verify` checks the drum, two separate roller lifts and the front guides in reverse draw order. The lift translates with its carton behind the sill. In [The last nozzle](http://localhost:5173/campaign?chapter=seats&goal=1), compare the two paths at 650 ms and the independent B7 expiry at 2,040 ms. [Live row-lift replay](../../../docs/game/recordings/mysql-row-lifts.mp4)

The tracking sign’s rear rail sits inside the two-tile dock. The bake compares the separately registered reply shapes with all seven relay poses on the assembled model. In [A working tracking ID](http://localhost:5173/campaign?chapter=control-room&goal=2), follow the first-byte build at 38, 138 and 262 ms to see the failure, the next poll and its returned running status. [Live sign replay](../../../docs/game/recordings/crew-sign-relay.mp4)

Run `node bake-entrance.mjs --verify` to compare the public semaphore with the stored sheet and check the assembled clock letters on the model. Without `--verify` the baker writes `app/static/machines/entrance.png`. Recheck the unpowered shoulder, the raised and lowered arm and the full six-slot rack together in Mission relay.

Run `node bake-dns.mjs --verify` for both lamp states at each receiver angle and `node bake-address-clock.mjs --verify` for the dock shutter, letter, hand and alarm. The clock check compares registered inserts to the assembled model. Omit `--verify` to rebuild the matching sheet and registration file. [Follow a crew](../../../docs/game/recordings/mission-entrances.mp4) through an address change on the real platform. The dish moves on fresh resolution. The hand counts down at the crew dock between lookups.

The [save receipt](../../../docs/game/recordings/nozzle-receipt.mp4) and [freight shed](../../../docs/game/recordings/freight-shed.mp4) are historical studies. The release floor loads the crane and its duplex fiber only.

For the [parallel and chained readers](../../../docs/game/recordings/reader-cpus.mp4), use `node record-pace.mjs readers`. The central spindle follows actual CPU reservations. The two chambers can continue reading from storage while the spindle rests. Overlapping Redis probes share a sweep. Consecutive SQL reads reset between rows.

Check the inlet during the first 320 ms of preparation at 1×. The stack holds up to eight visible tickets, with the newest on top. The rear lip masks each ticket as the feeder draws it down. A neighbor receiving a tray through the joint must never show a second stack of fresh requests, even if the first reader skips its lookup.

For [NGINX in Three CPUs](../../../docs/game/recordings/nginx-routing.mp4), run `node record-pace.mjs dispatch`. The opening six seconds show the rush and both groups of replies. At six seconds A is down. At nine seconds B is down. Watch the lit contact on the right switch change sides. The green bridge at the front rises when a reply leaves for Crews. Check the two strokes, contact lights, pause and rewind. Try removing a switch, disconnecting its leads and recovering during maintenance.

Rebuild the shared Fabric panel with `node bake-shipyard.mjs`, then repeat with `--verify`. `fabric.js` bakes the paired shutters and recessed lattice in four native 112×88 cells with a (56, 52) pivot. Check the two panels opening in sequence in [Print shop](http://localhost:5173/campaign?chapter=sky-prints&goal=2) and the fitted RabbitMQ dispatch panel in [Eclipse relay](http://localhost:5173/workshops/eclipse-relay). [Live floor close-up](../../../docs/game/recordings/fabric-shutters.mp4)

The Fabric trunk also uses `fabric.js`. Rebuild its straight, bent and junction tiles with `node bake-shipyard.mjs` and the free-routed cable profiles with `node bake-jacks.mjs`. The dark glass stays centred under the optical samples. Follow the neutral address and blue reply in Print shop, then the mint receipt and orange archive copy on their shared lead in [The broadcast](http://localhost:5173/campaign?chapter=sky-prints&goal=6). [Live floor comparison](../../../docs/game/recordings/fabric-optical-groove.mp4)

Run `node bake-gate.mjs --verify` to check the shared NGINX shutters, belts and route slides. In [Missing receipt](http://localhost:5173/tutorial?lesson=kits/receipts/1), watch the return slide stay set after the load drops into the well, then clear when the reply reaches RabbitMQ. [NGINX platform replay](../../../docs/game/recordings/nginx-route-slides.mp4)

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

From this directory, **npm run bake** rebuilds the study, the edge crane and all release assets. **npm run bake:release** reuses the existing study atlas. Use **npm run verify** to check the ground, handoffs, orbital assets, scenarios, yard and receiver against the exported art. Use the Lunar Industrial bake for all these files. The older Python machine and cable generators produce the previous formats.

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

The [public crane](http://localhost:5173/gallery#works-fiber) sits on a single steel beam three tiles out from its 2×2 adapter. Run `node bake-modem.mjs` to build the release sheet or add `--verify` to compare all 33 poses at each of the four angles with the checked-in artwork. Poses are half steps of the jib, so the 30 fps sweep shows a new pose on nearly every frame of the swing. The bake fails if the render window clips the rig on any edge. Each pose includes a short twin drop tile sampled below the truss and strain relief. The floor repeats it down to the bottom of the screen. The bake checks jacket continuity at the seam and verticality of each light path. Keep the live drop on the same replay pose as the truss. Compare [both directions on the floor](../../../docs/game/recordings/crane-fiber.mp4).

The [older studio study](http://localhost:5173/preview/factory-art/clockwork?model=crane) shares the sheaves in `crane-rig.js` and cab and trusses in `crane.js`. Its tether has a fixed lower end. Use `npm run bake:crane` for that preview.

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

- Snap saved centers to the local deck grid for drawing, cable routing and hit testing. One pad spans three tiles. Its outer wall is 48 board units from its center. Route on the ground, then project the sockets up by half the 16-pixel pedestal height. The optical pulse and cable grips follow the straight sleeves and baked elbows.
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
- For visual checks, try a starter and an improved layout, inspect one receipt and resize the floor. The [original comparison](../../../docs/game/works-results.md) documents earlier measurements. Recording presets in `recording-layouts.mjs` are used only to film particular shots.
- `node record-works.mjs --proof` writes one still per segment to the system temporary directory. Omit the flag to regenerate [the reel](../../../docs/game/recordings/works.mp4) using ffmpeg. The six segments use the regular floor renderer and measured receipts on a fixed review deck. The time window and playback speed change between segments.
- `node bake-return.mjs --verify` checks the replacement crane deck, three carton finishes, missing stops, late dial and all the projected mount offsets.
- `node record-works.mjs --returns` renders the [18-second paired dock recording](../../../docs/game/recordings/returns.mp4) on matched timelines. Add `--proof` for stills only.
- `node bake-joints.mjs --verify` checks the six coupling poses, connector badges and batch plates against the native atlas and registration offsets.
- `node record-works.mjs --kits` renders [ten five-second shots](../../../docs/game/recordings/kits.mp4) including prepacked stock, stale copies, the two-key press and the spare nozzle. The recording pauses briefly on an incompatible pair.
- `node record-works.mjs --models` records [the four blueprint comparisons](../../../docs/game/recordings/blueprints.mp4). Add `--proof` to either command for stills.


### Node.js chambers and floors

- Run `node bake-platform.mjs` to regenerate the bases, chambers, couplings, fittings, supports and stock icons. Run with `--verify` to compare shipped pixels, reverse opaque draw order before reduction, and sweep both parcel outlines through each pose.
- The Filter scans 28 positions and the Assembler descends through 16. Both return home within the same service interval. For each axis and depth pass, `chamber-motion.json` starts with pixels common to every position, followed by the moving pixels for each pose. Render the rear pair, the parcel and then the front pair at the original registration. Keep the five indicator phases independent of tool motion. Measure both tools at 1× and recheck the seams after resizing.
- Clone uses a complete 30-step cycle. The read head rises as the copy head descends. Store runs its 11 positions down and back. Sample the shafts at 30 fps during real desktop reservations, pause both jobs and verify the heads return home. Record the CPU comparison with `node record-pace.mjs cores`.
- The fixed Store and Clone lanes use the registered chambers too. Each has a safety stop centered on its inner jack, 24 pixels inboard of the tool and 17 above the base origin. Check these stops and the revision seal in the opener. Use `node record-pace.mjs opener` for all three trips.
- The two-output Router uses the `a`, `b` and `both` sweeps. Keep both receivers raised until an outlet is removed. Only `solo` folds the second tower. Inspect the moving arm over the parcel at 7.25 ms.
- `pallet-cutaway.js` splits each tool into registered rear and foreground sprites. The contact plane lies 15 pixels above the mounting origin. One pitch projects to (±48, 28). The joint sits halfway between adjacent centers. The platform has a five-tile footprint. Measure jacks from its ground center at y − 16, using the half-tile steps (±12, 7). The mounting plane sits nine pixels higher. `pallet-support.js` raises the entire editable deck 88 native pixels. Keep the base and fiber jacks fixed.
- `pallet-fittings.js` bakes independent attachments on the near ledge. Change the fittings with the selected inputs or route. Avoid pre-rendering the product of all settings. The two decks share one configuration while their recorded jobs remain independent.
- With the game server running, inspect physical screen pixels at the shared seam and after resizing. Check actual edits, routing, billing and receipts. `node record-pace.mjs through` and `node record-pace.mjs floors` capture close-ups of the live 1× run.

### Lighting checks

On the workshop floor, use the full contact footprint under the base. A stacked machine shades only the layer below it. The lower rim should catch more light than the recess under the roof. Compare single and stacked floors at the same zoom. Compare the [worker and chain recording](../../../docs/game/recordings/node-platform-cpus.mp4) and the [broker rails](../../../docs/game/recordings/broker-lanes.mp4). Recreate them with `node record-pace.mjs cores` and `node record-pace.mjs queues`.
