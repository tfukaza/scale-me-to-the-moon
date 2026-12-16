# Before and after

Finish **A smaller grant** in Junior, then choose **Extra shift · Before and after**. The [direct entry](http://localhost:5173/campaign?chapter=request-path&goal=3&extra=1) starts with the same 21-credit build. The original three goals and their saves are unchanged.

Four crews each ask for a copy and submit a replacement at 0 ms. They request updated copies at 48 ms. The 150 ms deadline applies to each trip. The profile supplies that schedule and a 23-credit cap. The existing kit application supplies the contents, version expectations and save receipts. One shared PacketLine handles all twelve operations, with no reset between bursts.

## What changes the result

All rows use the same workload. A four-place send buffer drops four requests immediately. Two later copies really do come back, carrying old parts from the two saves that never left.

| Port | Send places | CPUs | Waiting places | Credits | Correct on time | First consequence |
|---|---|---|---|---|---|---|
| 12 ms | 4 | 2 | 2 | 17 | 6/12 | Four sender drops and two stale copies |
| 12 ms | 8 | 2 | 2 | 21 | 11/12 | Kit 4 waits 10 ms at Node.js and arrives 3 ms late |
| 6 ms | 8 | 4 | 0 | 27 | 10/12 | Two Node.js intake refusals |
| 12 ms | 8 | 4 | 2 | 25 | 12/12 | Two credits over budget |
| 12 ms | 8 | 4 | 0 | 23 | 12/12 | Final copy at 191 ms, 143 ms after the request |

On the carried build, add capacity and cycle the rack latch through six places to zero. This was the only clear in 81 combinations at seed 7143. The winning trace frees the fourth send position just as the second burst arrives. At 75 ms six requests remain on top, three claim stubs sit on the right, the 59 ms copy rests in the lower left drawer and the 71 ms paper receipt is visible between them. A new copy reaches the same drawer at 155 ms. The fixed sender stays put while the printer moves. Rewind and reduced motion use the same measured deliveries.

## Following a load

Desktop checks used disposable Chromium saves on the development server at 1× and paused replay. I checked the drawer, printer, receipt changes and the handoffs below at 1360 × 810 and 1.25 device pixels per CSS pixel. Times are simulated.

| Deck | Evidence |
|---|---|
| Fixed Echo, Store and Clone | In The new nozzle, Echo passed the same input under its arch at 4.4, 6.5 and 8.5 ms and scored 0/3. Store and Clone scored 3/3. Storage held the work at 31 ms. The returning copy crossed Clone at 126 ms. |
| Filter and Router | In Two owners the sealed carton stayed on the bed through the 6.5 ms switch and crossed the joint at 7.25 ms. Both orientations route to the measured owner. |
| Filter and Assembler | In Match and assemble a busy Assembler held the first handoff at its inlet. The tray remained visible at 71.99 and 72 ms when the queued item became active. The overloaded split scored 4/5 in the rush. A disconnected output made no crossing. |
| Filter and Clone | Landing day showed two independent inlets in parallel and one on either chained orientation. A skipped reader showed no new slip. An unfinished scan stayed in its chamber at closing. |
| Access check | In Access revoked a permitted slip crossed from Filter to Clone between 120 and 132 ms. The restricted slip stopped on the Filter at 3236 ms. Redis received no visit for it. |
| Scalable banks and dispatch | A waiting Store tray became active at 36 ms with the same seal. The NGINX contacts followed both hosts, then B, then A during the outages. A parked spare, a disconnected switch and a stopped host had distinct routing outcomes. |

The desktop checks in `tools/art/lunar` passed for sender, packing, filter, readers, dispatch, modules and cores. The Filter reset moved at most 1.11 native pixels across the two orientations. The press held no pose longer than two 30 fps samples in that check. The printer and drawer rebuild passed `node tools/art/lunar/bake-uplink.mjs --verify`. The regression tests are in `sender-trace.test.ts` and `receipt-art.test.ts`.

For playback overhead I warmed each trace once and timed five passes of 2,000 forward seeks spanning its screen duration in Chromium. Median total times were 2.3 ms for the mixed win, 2.4 ms for Landing day, 1.7 ms for Access revoked and 1.3 ms for the crowded assembler. This measures playback state only. The benchmark excludes canvas painting, layout and compositing. The receiving drawer is sized for the two actual parts in a serialized kit. It shows the latest copy, while the receipt history retains all deliveries.
