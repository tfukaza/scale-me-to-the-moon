# Which film survived the cut?

[Watch the Spot host disappear](recordings/film-return.mp4). Follow the three occupied GPU wells on the right. At the cut the broker in the middle has all six deliveries again. After a brief pause, the same three stamps come off the rack first. The press adds a film seal inside each well. Three finished prints rise together at Crews on the left. This is a continuous 1× desktop replay with one pause, cropped and enlarged 2× at 30 fps.

## Two different outages

In [The uplink goes dark](http://localhost:5173/campaign?chapter=launch-replays&goal=3), films 1 and 3 are already inside the workshop. Film 2 tries the failed public fiber at 3,000 ms. Pause there and open its empty tray. Previously the ticket still showed film 3. The blocked upload now has an inspection stop without adding a delivered package.

Place S3. With one FFmpeg slot on each host, connect only A to S3. HD #1 arrives at 4,004 ms and HD #3 has no private route from B. Connect B too and 2/2 make it. Two slots on A and none on B also work with a single private cable.

Carry both cables and the two slots into [The launch archive](http://localhost:5173/campaign?chapter=launch-replays&goal=4). With previews first, the last two previews finish encoding at 4,000 ms. Open receipts #7 and #8 at 4,004 ms to see exactly how late the private copies arrived. Another slot on either host yields all 16 copies within their deadlines for $24/hr. The last HD copy arrives at 15,004 ms. FIFO on A1/B2 gets just 11 of 16 copies there on time.

## What RabbitMQ still owes

In [Six film masters](http://localhost:5173/campaign?chapter=launch-screenings&goal=1), change the render host from CPU to GPU. Allow the Job to tolerate the taint and stamp three Pods. Keep Spot.

| Simulated time | Observation |
| ---: | --- |
| 1,000 ms | All six are admitted. Deliveries 1–3 leave the broker. |
| 1,004 ms | Three GPU Pods start processing. |
| 5,000 ms | The host disappears while loaded. The broker retains 1–3 ahead of 4–6. No prints have been delivered. |
| 12,000–12,004 ms | The broker sends 1–3 to replacement Pods. |
| 16,504 ms | Three confirmed prints reach Crews. Each took 15,504 ms from admission. |
| 18,000 ms | 3/6. The failed check opens #4, the first order still owed. The journal keeps the earlier interruption of #1. |

Buy the same host outright. Three Pods finish all six at 11,504 ms. Two finish at 17,504 ms for the same 6.8 credits. The extra Pod shares the same power supply.

## Carry the installation forward

| Goal | Failed build | Working change |
| --- | --- | --- |
| [Kits for the audience](http://localhost:5173/campaign?chapter=launch-screenings&goal=2) | Two owned GPU Pods and a 10 s CronJob deliver 8/10. With five app slots and a 5 s CronJob, per-Pod sidecars leave only 3,024/3,400 replies on time. | Use one logging agent per host. All 3,400 replies are on time and logged, all ten packages finish, and cost stays at 7.7 credits. |
| [A pair of late orders](http://localhost:5173/campaign?chapter=launch-screenings&goal=3) | Three owned GPU Pods, five app slots, one agent per host and the 5 s CronJob leave kit #10 due at 20,004 ms, four milliseconds after closing. | Keep the export worker available. The last kit reaches Crews at 18,008 ms. |
| [A cheaper screening](http://localhost:5173/campaign?chapter=launch-screenings&goal=4) | The owned host exceeds seven credits. Two Spot Pods finish 8/10. | Three Spot Pods finish 10/10 for 6.56 credits. The first wave settles at 5,504 ms, before the 6 s cut. No retries. The second wave finishes at 17,504 ms. |

Here the broker sends parcels straight to the chosen host. The CronJob starts workers. Logging runs on the serving host. Desktop playback now shows only measured transfers. The simulation still owns all timing and grades. The first three waves of prints get more time on the lift. In the two-Pod kit run, the interval before the next blueprint took about 0.21 seconds on screen and now takes 0.99 seconds, within the same 24-second replay.

## Verification and remaining question

First-time agent review of the two archive goals found the stale upload and anonymous storage tickets. Separate agent reviews covered the render racks, simultaneous films and broker ownership. No independent human feedback was collected.

Repeated the six goals in desktop Chromium. Paused, rewound and resized between 1,376 × 808 and 1,024 × 620 at 1.25 device scale. Restoring the same instant reproduced the same canvas pixels at the cut, dispatch, film lift and late S3 receipt. A separate playback audit covered 144 archive settings and 1,296 builds across the first two screening goals. Across 3,471 job dispatches and 22,080 sampled public returns there were no extra timed cable trips. The 36 and 12 winning builds respectively stayed unchanged. The focused suite passed 19 checks and the production build succeeded.

## Which host is still working?

[Compare two sidecars with a single agent](recordings/spools.mp4). At four seconds the same workload restarts with a DaemonSet. Count the blue fans, paper rolls and violet press on Node.js at lower left. A single roll clamped to a fan costs one additional slot per Pod. The free-standing twin reel costs one slot on the host. A roll advances on confirmed logs, including replies outside the sampled journal. It never receives a second delivery over the network.

The four- and five-seat racks now use both rows. Each host shows occupied slots over capacity. Both controls name the platform they configure. Exports shows its interval in violet, or a continuous loop for a resident worker. Printing a work order and picking up a carton are separate events. A pending request for a Pod takes no slot. The pending count now appears at its controller.

Try these changes in [Kits for the audience](http://localhost:5173/campaign?chapter=launch-screenings&goal=2) with three GPU Pods on the owned host. All four designs finish ten packages.

| App slots | Export worker | Logging | Timely replies | Logs |
| ---: | --- | --- | ---: | ---: |
| 4 | Always | DaemonSet | 3,400 | 0 |
| 5 | Always | DaemonSet | 3,400 | 3,400 |
| 5 | Every 5 s | DaemonSet | 3,400 | 3,400 |
| 5 | Every 5 s | Sidecar | 3,024 | 3,024 |

In the first row OTel requests a Pod that cannot fit. In the last row two web Pods and their sidecars take four seats. When the export worker leaves, the single free seat cannot house a third pair.

[Follow kit #8 during the outage](recordings/kit-eight.mp4). At 6,001 ms in the cheaper screening the GPU host is offline. On the separate Node.js host the violet press still has the carton. The kit rises at Crews at 6,008 ms. The eight simulated milliseconds between the cut and delivery previously took 3.5 ms to play. Now they take 850 ms at 1×, followed by the actual return. The full replay still lasts 24 seconds and every deadline stays the same. Both videos use desktop captures at 1× and 30 fps with deliberate seeks and pauses.

### Follow-up checks

An agent entering from the home screen could fit the GPU using the keyboard but could not tell which platform the two remote controls affected. This was first-time agent feedback. Independent human feedback is still pending. Separate artwork and simulation reviews covered the seven-seat bend, retimed delivery and collector ownership.

Across 1,944 builds of goals 2–4 with seed 7143, all 3,855,600 recorded logs matched their ready collector and reply time. The four-seat subset included 81,216 failed reads and no false prints. Goals 2, 3 and 4 had 12, 6 and 1 winning builds. Checked 1,152 projected mount round trips and 136 control centers. Reversing the draw order in the Pod bake preserved the image. All 19 focused tests, type checks and the build passed.

Desktop Chromium repeated the missed kit and the winning change, pause, resume, rewind and reduced motion. Restoring the 1,376 × 808 viewport at 1.25 device scale reproduced the same pixels at 2,420 and 6,001 ms. One desktop issue remains. At 1,024 × 768 the bottom row fits at 1.25 device scale but its labels land at y = 919 at scales 1 and 2. Keyboard focus and scrolling reach it at the expense of the goal.
