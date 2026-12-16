# Eclipse relay

[Play the stress lab](http://localhost:5173/workshops/eclipse-relay) · [Watch the first cut at 1×](recordings/eclipse-relay.mp4) · [Mission brief](scripts/eclipse-relay.md)

Open **Play campaign → Chapters → Eclipse relay** on desktop. The lab keeps its own save. Four rooms each show two of the eight camera feeds. Switch rooms while paused to inspect the same moment across the broadcast.

## What to try

Finish the starter. Check the late clip's source, then add an FFmpeg machine at a vacant site. Connect its input to RabbitMQ and its output to S3. A second subscription lets that worker borrow from the other feed. Each result still goes to its own room's storage. If a borrowed worker clears the queue and the cut still misses, watch the uploading drum. A blocked upload has a different remedy from an idle encoder.

Each cut needs 96 distinct clips stored within 272 simulated milliseconds. The second burst arrives at 600 ms with a different distribution. The lease cap is $324 per hour. A plugged worker costs $6, another upload lane costs $4, and a second subscription costs $1 even when unused. The eight feeds and eight stores are supplied.

## Why 64 buildings

An encoder reserves its slot for a 4 ms pickup and 100 ms of work. Sending the result takes 4 ms. An uncontended write takes 12 ms. The first two clips from the same encoder can finish at 120 and 224 ms. The third would finish at 328 ms. That gives a lower bound of 48 workers and 16 fixed buildings. Grading uses unique on-time writes and rent. Removing any one of the 48 active encoders from the reference solution leaves at most 94 on-time results in each burst.

| Observed build | Working buildings | Cut 1 | Cut 2 | Hourly lease |
| --- | ---: | ---: | ---: | ---: |
| Starter | 60 | 84 | 81 | $273 |
| One short | 63 | 94 | 94 | $318 |
| One upload lane short | 64 | 95 | 95 | $320 |
| Passing at the limit | 64 | 96 | 96 | $324 |
| Alternate passing layout | 64 | 96 | 96 | $316 |
| One unnecessary lane | 64 | 96 | 96 | $328 |
| Every worker and subscription | 72 | 96 | 96 | $424 |

On desktop at 1360×810 and 1.25 device pixel ratio the first room drew 71 frames over 141 refreshes before pause and 47 over 94 after resume. The 95th percentile frame interval was 33.4 ms in both windows. The playhead remained stationary for the 420 ms pause. These are short observations on one machine.

The [capacity test](../../app/src/lib/pallet/works/__tests__/eclipse-relay.test.ts) reads the complete station activity, including all 192 writes and the 384 transfers. The short inspection history contains selected jobs. The [shared pool runner](../../app/src/lib/pallet/works/pool-run.ts) also runs an [unrelated batch of tiles](../../app/src/lib/pallet/works/__tests__/pool-run.test.ts).

## Tracing a dense room

On this board, pick **Switch**, select a busy endpoint and choose a 1×1 spot in its service aisle. Each switch has one trunk and up to five branches. Two can collect the seven cables at RabbitMQ A into two leads. Remove a switch to restore direct routing. Undo and reload keep the underlying subscriptions. Switches change the drawing and have no effect on time, cost or capacity. Scissors on a branch cut only that branch.

[Review fibers](http://localhost:5173/preview/fibers) shows all 1,092 ordered color arrangements for one through six strands in three colors. The same material code draws straight sections and bends in both directions. There are 4,368 combinations with the four preview geometries. A shared corridor accepts six strands per pitch. Additional fibers find a different route. Length never changes the simulated hop.

The full 72-building layout had 168 logical connections and 336 individual jacks. Of 5,212 half-tile steps, 1,576 shared a route. The routing review exercised 140 switch layouts, including 40 switches and 208 physical leads. A separate pointer check reached all 89 branch targets in the edited starter at four pixel densities. Cutting A1 left 88. Removing a switch kept 89. The [crossing check](../../tools/art/lunar/verify-fiber-depth.mjs) compares future failures, severed ends and loss bursts in both drawing orders.

## Playtest provenance

A first-time agent played from the chapter menu before the extra subscription had a price. Connecting every spare input was too easy. Charging for the subscription keeps pooling useful while making the decision consequential. The later [desktop replay](../../tools/art/lunar/verify-eclipse-relay.mjs) uses a known solution and checks failures, a win, undo, placement and restoration. An independent human playtest is still open. In particular, watch whether someone can distinguish an upload wait from a broker wait and find the savings without seeing the reference wiring.

### Following a borrowed worker

A second first-time agent entered from the landing page on a fresh 1440×900 desktop. The starter delivered 84 and 81 clips. Working from the two bursts, the agent reached 95 on each cut for $320/hr. The two late clips came from different queues. Clicking the missed clip moved the view, leaving the agent to piece the route together from several receipts.

Clicking a missed count or the compact incident now opens the corresponding receipt and brings the responsible building into view. The agent's wiring sent clip #60 from RabbitMQ E and clip #168 from RabbitMQ F through FFmpeg E4. Both waited 60 ms at S3 E and arrived at 284 ms, 12 ms late. Adding one upload lane at E delivered all 96 clips twice for $324/hr. That change survived a reload.

The [receipt tests](../../app/src/lib/pallet/works/__tests__/pool-receipts.test.ts) verify both routes and a separate broker delay. The desktop replay uses different subscriptions and identifies E6 for both uploads. The worker comes from the recorded handoff. The compact header used to hold both results until 1,200 ms. Now the first cut appears at 272 ms and the second at 872 ms. On the starter, the room marks and first count show the missed promise at 272 ms. Clip #14 becomes inspectable when it actually arrives at 328 ms. Rewinding before each event hides its evidence. The room layout stayed fixed at six desktop widths from 980 to 1360 pixels.

## Full-width bundles

[Compare the old and new fibers](art/fiber-racks.png). Each supported run uses the same painted jacket and bends as a single fiber. The spacing between centers is seven art pixels vertically in projection. Adjacent shadows can overlap. A through cable holds its place when a branch peels away. The original jacks, individual colors and scissors stay associated with their own connections. A longer or more crowded route still costs the same simulated time.

The [register check](../../tools/art/lunar/verify-fiber-register.mjs) passed 3,276 combinations across rising runs, falling runs and bends. It checked 18,045 individual jackets, recolored the hardware for placement and removal and broke the middle of a six-way run. In Eclipse relay, cutting RabbitMQ A → FFmpeg A1 reduced 89 available branches to 88. Undo restored 89.

A desktop art reviewer found a gap in a tight turn near RabbitMQ A. Two nearby crossings could each erase the other's foreground, exposing 2,072 floor pixels across 24 gaps on the 168-lead layout. A crossing now uses each installed lane's own position. The nearest overpass wins where the masks overlap. The [depth check](../../tools/art/lunar/verify-fiber-depth.mjs) found no missing opaque pixels on that board and no rear pulses visible through the foreground of a six-by-six crossing.

The review also sampled 70,153 signal positions on those 168 leads. Every point landed on a jacket and adjacent samples stayed within one pixel per axis. At fractional desktop scale, a centered preview could lose a pixel in its middle column. Aligning each canvas origin and shortening the sample run when necessary kept all plugs in view across 150 canvas checks at 1×, 2× and 3×.

In the desktop replay, the starter still stored 84 and 81 clips. One missing upload lane left both cuts at 95. Connecting the 64-building design at $324 per hour delivered both sets of 96. The floor stayed close to 30 fps through pause and resume.
