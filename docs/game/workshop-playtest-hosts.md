# Desktop playtest · Where did the work go?

We tried alternative builds on 24 goals across all four ranks. We used isolated desktop saves, watched selected events at 1× and used Pause, Replay and Finish to compare outcomes. These were developer playtests. We still need to observe whether a new player can read the machines unaided.

## How much work fits on one host?

![At the same instant on H1, one four-unit Pod, five two-unit Pods and ten single-unit Pods](art/host-pods.png)

[Watch all three starts at 1×](recordings/host-pods.mp4). Each clip lasts five seconds. The panels above show the same instant. Count the round heads for concurrent jobs. The striped blades belong to the adjoining head. Dark sockets are unused capacity. Recessed amber units are starting.

| Goal | What we tried | What passed |
| --- | --- | --- |
| One urgent launch | One or two one-unit Pods both took 11,004 ms. Two units per Pod took 8,076 ms. | A four-unit Pod took 6,004 ms against 6,100 ms. |
| Ten launches | The previous win finished 2/10. Requesting four such Pods only fit two and finished 4/10. One ten-unit Pod managed 3/10. Five pairs finished 5/10. | Ten single-unit Pods finished all ten at 11,004 ms. |
| A host goes dark | One Pod served 48.46% on time. Two packed onto H1 served 92.22%. | Two spread by host served 96.92%. At 6.1 s H2 retained one ready Pod during replacement. |
| A zone goes dark | Two or three Pods sharing power in A served 30.67%. | Two split across A and B served 97.21%. |
| Find package 17 | Local disk survived the crash but lost the second read after replacement. | A volume recovered 2/2. H2 power had no effect with only H1 installed. |
| Find the disk | A volume in A had no writer on B. Local storage in A had a writer without data. | A volume with H2 in A returned both parts at 8,041.33 ms. |
| Launch window | Fixed at one served 36.95%. Automatic rental with four hit 100% but cost 5.5 cr. Renting 6–16 s hit 84.52%. | Renting 4–16 s hit 99.9% at 3.58 cr. Three H2 sockets turned ready at 8 s. |
| A surprise launch | Carrying the previous timer served 65.7%. Starting at 1 s but ending at 16 s served 78.46%. | Renting 1–22 s hit 100% at 5.8 cr. Always warm cost 7 cr. |

The shared scheduler supplies the Pod identity and footprint. A job lights the corresponding head on service start, after the 4 ms hop. An unfinished package now points to H1 or RabbitMQ according to where it was held. The engine still measures the same workload and deadlines. A live pause held at 1,674.91 ms, then resumed to 2,329.45 ms. Rewinding restored the starting sockets.

## Copies and lookups

| Goal | What we tried | What passed |
| --- | --- | --- |
| Two shelves | Adding the cable alone left 4/7 on time. | Sending public reads to the replica returned 7/7. |
| Rae checks her work | A stale reply left 7/8. All primary managed 2/8. | Sending the receipt holder to the primary returned 8/8. |
| One printed ticket | Edition addresses alone still took six origin reads. | Enabling CDN reuse took one. |
| A replacement nozzle | The old copy left 3/5. Changing the address scheme alone still gave 3/5. | Purging the shared address on save gave 5/5. |
| The museum order | Reusing the same address gave 2/4. | Keeping both edition addresses gave 4/4. |
| One tank, 100 kits | 101 writes took 303 ms. Deferring them exposed an old copy at 240 ms. | A master lookup with a tag or deferred copies gave 6/6. |
| The recall | 74 writes took 222 ms. Deferred copies were stale at 232 ms. A live join with a scan served 3/10 on time. | An indexed list and master lookup gave 10/10. |

## Uploads, retries and capacity

The inference measurements below predate the token delivery change. [Flight computer](scripts/llm-serving.md#follow-a-reply) now times receipt at the crew. The [new replay](recordings/flight-stream.mp4) shows the first shift’s chat p95 falling from 2,103 to 765 ms.

| Goal | What we tried | What passed |
| --- | --- | --- |
| Did my entry arrive? | Waiting for completion was late. The first byte was premature. Both gave 0/4. | Acknowledge after enqueue for 4/4. |
| Four judges | Polling every 100 or 250 ms gave 4/8 or 6/8. At 1 s only three statuses were timely. | 500 ms met all targets. |
| An interrupted video | Whole files used 34 MiB. Chunks left 6 MiB after a disconnect. | Delete partial chunks on failure. |
| Missing receipt | Acknowledging at handoff lost order 1. Commit alone doubled order 2. Buyer keys suppressed a valid order. | Commit plus an order key settled 6/6. Look at 1,800 and 2,800 ms for the lost ACK and replay. |
| Shard outage | Two attempts failed with both immediate retry and a 2 s delay. | Three attempts with 2 s delays settled 6/6. |
| Six launch masters | The starter delivered 0/6. | Owned GPU, toleration and two Pods delivered 6/6 for 6.8 cr. |
| The export queue | The prior build gave 8/10. With a 5 s cron interval, sidecars gave 6/10. A DaemonSet gave 7/10 and 2,803 logs. | Five app slots with the DaemonSet delivered 10/10 and 3,400 logs for 7.7 cr. |
| First token | Chat time to first token at p95 was 2,087 ms. Three slots exceeded the $18 cap at $23. | Two slots brought p95 to 754 ms. |
| One GPU down | The inherited setup handled 8/12. Three slots took 1,699 ms. | A three-plus-one split with tanks on A and cones on B hit 353 ms at $28. |

## Repeatable checks

Run `node tools/art/lunar/bake-pod-rack.mjs --verify` to compare the atlas and reverse draw order. Use `node tools/art/lunar/record-pace.mjs pods` to reproduce the movie on the desktop development server. The 1360 × 840 recording contains 450 frames at 30 fps. The dedicated rack tests cover actual placement, boot, work, cutoff, completion, reduced motion and rewind.

Separately, the automated desktop campaign used reference builds and reduced motion to clear 116 goals and restore progress. All 19 tutorial lessons passed in an independent save. Live 1× desktop checks on Store and Clone and Dispatch desk measured 30.0–30.3 fps at DPR 1.25. The full suite passed 3,304 tests. Svelte reported zero errors or warnings. The production build passed with a warning about chunks over 500 kB.
