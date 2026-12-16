# Following one job through the workshop

[Watch the interrupted upload at 1×](recordings/upload-cleanup.mp4) · [See the shared fiber cut](art/shared-fiber-cut.png)

## What stays on disk

Open [An interrupted video](http://localhost:5173/campaign?chapter=upload-intake&goal=3) in a fresh desktop session. Watch the lower pocket of PostgreSQL. Retake is job 4, with a round coral seal. Each of its three parts carries 2 MiB. The artist disconnects at 750 ms, when the last part is still on its way to disk.

| Node.js | PostgreSQL | Peak RAM | Orphans | Outcome |
| --- | --- | ---: | ---: | --- |
| Whole | Keep | 34 MiB | 0 MiB | Exceeds the 8 MiB limit |
| Chunks | Keep | 8 MiB | 6 MiB | Retake remains on disk |
| Chunks | Delete | 8 MiB | 0 MiB | Passes |

All three designs issue three working IDs, finish three previews and let the clients see Done within the deadline. Each kept the starting 500 ms poll interval. The last design also passed at 250 ms.

In the winning run the fork carries the last piece in from 761.5 to 764 ms. The write reply reaches Node.js at 768 ms. The delete arrives at 772 ms, withdraws the original carton and commits at 774.5 ms. Its acknowledgement arrives at 778.5 ms. The fork takes 850 ms of screen time in each direction at 1×. Both operations still cost 2.5 simulated milliseconds apiece. The clip contains 90 frames at 30 fps.

Open the result and alternate **Stored** and **Deleted**. Each shows the time and contents of that observation. Trace either to the corresponding instant on the floor. Later polls use the other pocket. With Keep, the coral carton survives until 7 s. With Delete, the pocket stays empty. Whole discards the body in RAM without a disk visit. A successful delete used to show a red loss marker.

Try issuing the ID on the first byte. ID 4 arrives at 254 ms, then the status lookup returns 404 at 295.23 ms. Staged bytes and a job record have different addresses. The counter now says **Incomplete uploads accepted** because handing the artist a premature ID counts even when Celery never gets a job.

## Which order recovered

In [the receipt outage](http://localhost:5173/campaign?chapter=receipts&goal=2), choose Commit, Order and Solar array. With two attempts 2 s apart, five of six orders settle. Review first lands on the missing order 3 at 5 s. Next reaches quarantined order 7 at 8 s. With two attempts 4 s apart, all six settle and the ledger, shelf and shipment agree on order 3 at 7 s. Three attempts 2 s apart recover it at 8 s.

The earlier review chose a duplicate acknowledgement for order 2. It now follows the job that hit the unavailable shard. A test moves the outage to order 4 and delays a different retry. The review still follows the recovery. The agent compared all 576 builds and found unchanged measurements.

## Two hosts, one lease

On the reorganized Campaign's second goal in Rae’s kit service, separate SQLite files leave B reading version 1 after A saves version 2. The first-time agent found that a cut marked B also disconnected A. Both share one PostgreSQL subscription. Previously one cable lit up and the tooltip named a different cable.

Either active host can now start the connection. With B selected, hover over PostgreSQL. Both paths preview in green. Each removal handle marks both routes in red and names both hosts. Disconnecting leaves the database foundation available. Its bill falls from 11 to 8 credits. Undo restores both routes and the 11-credit bill. An idle, rented lane still costs 3 credits. Host B stays out of the preview when only A is open.

| Desktop check | Observation |
| --- | --- |
| SQLite on each host | 1/2 correct |
| Drag from B or pick B first in Fiber mode | 2/2, 53 ms |
| Either cut handle | 0/2 |
| Undo | 2/2, 53 ms |
| Video Site, build inline on the shared hosts | 26% failures |
| Reconnect RabbitMQ from B | 3% failures |

## Reverse the blackout

An agent compared 1,728 builds on the second regional challenge. In a test copy, only the 10–15 s regional power loss moved from West to East. Both fiber cuts, seed 7143, 2,550 reads, 200 ms deadline, 94% threshold and four-credit cap stayed fixed. No campaign target or save changed.

| West / East Pods | West off | East off | Lease |
| --- | ---: | ---: | ---: |
| 1 / 2 | 95.53% | 74.31% | 2.10 |
| 1 / 3 | 95.53% | 74.31% | 2.80 |
| 2 / 2 | 99.88% | 99.96% | 2.80 |
| 3 / 3 | 99.88% | 99.96% | 4.20 |

35 builds passed West loss, 36 passed East loss and 24 passed both. Those 24 had at least two Pods per entrance and direct reads. Weighted DNS survived with 0, 1 or 3 s TTL. Failover survived with zero TTL. With 2/2 and one-second failover, West loss missed by one timely read, 2,396 of 2,397 required.

At equal cost, moving one Pod from East to West changed the East outage window from 455/750 to 750/750 timely reads. The dark rack was visible. The first missed read still gave little indication of the load on the surviving rack.

## Evidence and limits

Fresh agent runs used isolated desktop saves. The first Campaign tester carried the same build through all four goals in Rae’s kit service. The last rush went from 20/22 to 22/22 at 341 ms with two lanes and a four-connection pool. After an independent upload win, Continue restored the build and progress stayed at 4/75 in the version tested. A separate agent played the four Mission relay goals, including reload. Independent human feedback is still pending.

The shared cable was checked at 1360×810, 1080×720 and 960×680, including DPR 1.25. The upload check sampled shelf seals on the real canvas at DPR 1 and 1.25, with pause, rewind, forward and reload. Run `node tools/art/lunar/verify-upload-cleanup.mjs --record` with the development server running to reproduce the video in `app/.svelte-kit/bench/fresh-objects/`. The desktop run passed 3,650 tests in 330 files and the type check. The production build succeeded with the bundle size warning and the adapter's environment notice.
