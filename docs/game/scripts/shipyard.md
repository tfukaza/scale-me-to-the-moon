# Shipyard · earlier construction study

The four runs below document the prototype. [Sky prints](sky-prints.md) replaces it with seven Campaign goals. The old address opens that scenario.

Can a player tell which end of the preview line needs more machines? Crews ask an API for a preview of a saved spacecraft. Each accepted call needs a renderer before the API can return the picture. Blue API engines and green renderers share a physical network. No customer visits the scheduler. A forked trunk should let players grow a layout far beyond one bay.

1. Follow the first queue back to its host. Compare a longer row of the wrong colour with repairing the smaller pool. Check waits, refusals and on-time returns separately.
2. Extend the cable spine. Stamp repeated pairs or freehand independent banks. Break a link and check that every orphan goes dark. Undo and recover the same run.
3. Scale up the broadcast. Rent elastic machines and compare against reserving boots through a shortage. Move capacity across the independent power feeds.
4. Replay a power cut. Inspect a hot but serving machine, a refused call, and the recovered pool. Confirm a different layout can deliver the same promise. Verify that changing targets or order changes no packet.
5. Check mobile placement, keyboard pan and zoom, persistent edits, and dense queues in motion and paused.

## What you can build

[Enter Shipyard](http://localhost:5173/shipyard) · [Watch one build grow](../recordings/shipyard.mp4) · [Full load on a phone](../art/shipyard-phone.webp)

The main menu opens this independent construction floor. The four contracts share one locally saved layout. Each sets the traffic, deadline, incidents and budget for a fresh measurement. Try an earlier contract with your latest build. Undo restores a stroke in the current session. Clear deck leaves the public uplink so you can start from scratch.

- With **Inspect**, drag the station or tap a machine. The queue shortcut finds the largest backlog recorded in a closed second, zooms in and pauses at its exact peak. CPU is measured over the trailing 100 ms. Waiting is the current number of admitted jobs still awaiting CPU. Refused counts arrivals that could not get a slot so far this second. A request can also miss its deadline on the return leg.
- With **Bank**, drag out from a cable to place a row of API hosts and a row of renderers around a new trunk. **+ A** and **+ B** stamp up to six pairs onto the chosen power feed. **API** and **Render** fill individual gaps or refit existing machines. Choose a rental before the stroke. A single site holds one host and one Pod. The floor accepts up to 256 hosts.
- **Cable** draws a copper run with up to one turn. Only hosts touching a live switch join the pool. Unconnected sites are plans, so the provider does not start or bill them. **Remove** clears a line. Reconnect a severed branch and compare at the same cursor.
- Pan with WASD, zoom with + or −, reframe with F and undo with Z. Keys 1–6 pick the tools in order. The playback speed button slows transit to 1/64 speed. Zoom and playback leave the measurement alone.

## What actually travels

A crew calls an API Pod. That Pod spends one CPU slot handling the request, then calls a render Pod. The preview travels back through the caller. These are synchronous calls with a FIFO at each CPU. This floor assumes the renderer already has the saved drawing. It models the preview work, without a database round trip or an asynchronous job broker. The scheduler handles placement separately.

Each worker can process about 88 calls/s. Each service requests another Pod per 66 calls/s, within the capacity built for that role. Warm hosts cost 0.08 credits/s and start their Pods in 1 s. Reservations cost 0.05 credits/s for the run and can boot during a shortage. Elastic hosts cost 0.08 credits/s while booting or running. Both cold options need 3 s for the host and 1 s for a Pod. The supervisory controller manages scale-down. A power cut disables machines on that feed. The pass-through cable and uplink have independent power.

Each **logical** crossing takes 4 ms on this local network. A cable tile represents a stretch of that network. Bends and length have no effect on time. The renderer samples up to 1,200 visits per simulated second for moving cases. The simulator counts every visit. Live success uses completed outcomes. The final deadline check counts every outstanding request as missed. Live throughput counts returns over the preceding second. Peak uses the best complete one-second billing interval.

## Recorded build, 17 December

These are examples for reviewers. The grader accepts any layout that meets the on-time percentage and bill.

| Contract | Earlier build | One change to try | Measured return |
| --- | --- | --- | --- |
| Preview rush | 36 API hosts and 24 renderers miss 13,872 calls | Fill both six-site gaps with warm renderers | 23,200 of 23,200 for 69.12 credits |
| Public release | The same 72 machines miss 43,912 when demand grows | Add five reserved banks on B, A, B, A, B | 59,300 of 59,300 for 140.16 credits |
| Red eclipse | 132 hosts miss 22,914 while A is down or rebooting | Add five reserved banks to B | 73,968 of 74,000 for 241.44 credits |
| Deep space | 192 hosts miss 78,751 calls at the higher rates | Put four elastic banks on A | 178,950 of 178,950 for 379.20 credits, peaking at 10,500/s |

Two prefabricated banks in the opening rush also serve every call, but cost 82.56 against a 76-credit cap. In the final build, keeping all four added banks reserved serves the same crews for 396.48 against a cap of 386. An alternative 180-host layout with more capacity on B returned 73,971 in Red eclipse for 228.24. The price and the 160 ms promise are independent pressures.

**Distance check.** [Short run](../art/shipyard-near.webp) and [detour](../art/shipyard-bent.webp) connect the same two machines. Across six and 26 tile steps at 17, 88 and 105 calls/s, 1,373 completed crossings each cost 4 ms. The first complete response took 38.727 ms, including four crossings and two CPU slots. All packet times, occupancy, outcomes and bills matched. Disconnecting the renderer left zero completed calls. Reversing the offers and changing only the title and target left the measured record identical and changed the verdict.

**Input and replay.** Touch drags filled both renderer rows on 320×568 and 390×844 screens. Touch stamps then built the second passing layout. At 390×844 the full 240-host build survived a reload and a Clear deck followed by Undo. Zooming, resizing and stepping back to the same simulated millisecond reproduced the same native poses. Tests used Chromium viewport and device emulation.
