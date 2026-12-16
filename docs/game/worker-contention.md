# When Node.js runs the job

In [Two teams, one platform](http://localhost:5173/campaign?chapter=agent-platform&goal=1), give Celery two main slots, connect Redis and run the checks together. With **Enqueue**, specialists handle all six routine refunds. With **Local**, the small model handles those same jobs on the API host. Both designs cost $35/hr.

| Fin requests | Tokens | Slowest support | Slowest review | Outcome |
| --- | ---: | ---: | ---: | --- |
| Enqueue | 7,200 | 1,126 ms | 1,772 ms | Misses all three targets |
| Local | 4,800 | 790 ms | 1,472 ms | 12/12, all targets met |

## What occupies the processor

The former 160 ms timer represented a local model call. Registration and final publication already pay separately for transit and PostgreSQL. There is no remote model request in this path. The revised profile charges the full 160 ms to the submitting host at 1× API capacity. The **two 100-token batches** are a gameplay assumption. Each reserves 80 ms, or 40 ms at 2×. Token charges occur on each actual start. A second batch rejoins the queue behind work already waiting. GET, POST and both batches use the same processor and engine clock.

The first wave shows why this matters. Refund 3 runs from 126 to 206 ms. Refund 4 reached the API at 132 ms and waited, so its registration runs next, from 206 to 226 ms. Refund 3 then finishes its second batch at 306 ms. The result crosses fiber in 4 ms and takes 2 ms to commit. Refund 4 is already running while PostgreSQL saves refund 3. The first two saves moved from 292 and 324 ms to 312 and 472 ms. The separate worker path still pays for a specialist call, holds a Celery slot and consumes provider quota.

For a controlled collision, the test submits two refunds at time zero and a dispute at 64 ms. Its API call arrives at 100 ms. The first batches occupy 76–156 and 156–236 ms. The unrelated submission gets 236–256 ms before either refund resumes. With dedicated workers, the API starts the dispute at 100 ms but the specialist queue delays its completion. The three outcomes cost 1,000 tokens locally or 1,800 on the workers.

## Campaign checks

Each row uses the existing passing installation. Values are simulated milliseconds. An arrow compares the old timer with the CPU reservation. All workloads, thresholds and prices were held fixed.

| Goal | Saved | Tokens / cap | $/hr / cap | Support | Review | POST | GET count | Last observer lag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Two teams | 12 | 4,800 / 4,800 | 35 / 35 | 790 | 1,472 | 1,472 | 0 | — |
| Where is my agent? | 12 | 4,800 / 4,800 | 35 / 35 | 790 | 1,472 | 110 | 129 → 117 | 266 → 188 |
| Monday backlog | 15 | 6,600 / 7,200 | 48 / 52 | 418 | 1,862 | 112 | 414 → 396 | 248 → 254 |
| Resume from the crash | 15 | 6,800 / 8,100 | 48 / 52 | 418 | 2,592 | 112 | 438 → 414 | 250 → 248 |

The first goal has no polling or ID deadline. Later goals require a POST within 155 ms and every observer within 350 ms of publication. A dashboard waits after each reply, so CPU queues can lower the number of polls while making observations later.

Desktop runs at 1× playback, using the campaign controls and a clean Chromium session at DPR 1.25, confirmed these choices.

- Goal 2 with **Enqueued** and 100 ms polling used 156 reads against 150 allowed. At 250 ms it passed with 117. Refund 3 committed at 518 ms. Its three observers first saw completion at 682, 694 and 706 ms. The last lag was 188 ms.
- Goal 3 with an express worker and 1× API capacity spent $40/hr but missed support, POST and visibility at 886, 182 and 504 ms. At 2× the same layout met all three limits. Choosing **In order** also passed with a 1,890 ms review and 220 ms lag.
- Carrying **In order** into goal 4 lost two jobs at pickup. Confirming after work, permitting three attempts and saving SQL checkpoints recovered all 15 jobs. The alternate win had 427 reads, a 2,664 ms review and 500 ms recovery, with no repeated checks.

Across both seeds, all 122 Staff snapshot results retained their verdicts. The eight solved runs and six starters already using Local changed their traffic fingerprints. Only GET counts and visibility changed among the recorded metrics. The desktop campaign test also checks failed starts and passing builds for all 13 Staff boards. No player progress or design was reset.

The short CPU intervals can pass quickly at 1×. Pause at 213 ms in goal 2 to distinguish refund 3 running from refund 4 waiting, then compare the two 100-token entries with the single completed 200-token save. Receipt rows describe separate events. A wait on the timeline can coincide with another job running on the floor.

## When judges fill the intake

In Junior [Four judges](http://localhost:5173/campaign?chapter=upload-intake&goal=2), leave **Issue ID** on **Enqueued**. Connect Celery to PostgreSQL, then vary only the polling interval at Artists. Node.js has **eight places** shared by new uploads and status checks. One request can run and seven can wait. PostgreSQL queries, uploads still receiving bytes and preview work on Celery do not hold these places. The last byte submits the upload. Each status check reaches the same processor after a 4 ms hop.

| Poll interval | Peak held before → now | Valid IDs / ready / seen before → now | Checks refused now | Uploads refused now |
| --- | --- | --- | ---: | ---: |
| 100 ms | 10 → 8 | 4 / 7 / 4 → 3 / 6 / 4 | 398 | 2 |
| 250 ms | 10 → 8 | 6 / 7 / 6 → 6 / 7 / 6 | 25 | 1 |
| 500 ms | 7 → 7 | 8 / 8 / 8 → 8 / 8 / 8 | 0 | 0 |
| 1 s | 7 → 7 | 8 / 8 / 3 → 8 / 8 / 3 | 0 | 0 |

The previous 100 ms patience limit alone allowed a peak of ten. Eight leaves one spare place at the passing cadence. A sweep of all 192 settings per goal preserved every pass or fail, with 64, 12 and 6 passing installations respectively. Only eight failing designs on the second goal changed scores. In all 576 cases the number of intake losses on the floor matched the service's API rejection count. The first and third goals never filled their racks.

On desktop at 1× and DPR 1.25, the 100 ms run lost its first check at 401.864 ms. Rewinding showed no loss at 401, one at 404, four at 430 and eleven at 495 ms. The receipt journal shows ten refusals, keeping one example of each change per job, including recovery. The impact counter includes all four observers and counts each refusal once on arrival. A **503** traveling back to a judge is the response to that refusal. It creates no second impact.

Luna's first check was refused at 420 ms and returned at 424 ms, invalidating the ID. Bo's 433.09 ms refusal followed a valid check and did not invalidate that ID. At 250 ms, a later check for Ada failed before Mika's 1,200 ms upload was refused. Mika explains the first missing ID. At 500 ms the same rack accepted every request. Turning off Celery's writeback at that cadence left all eight previews ready and none observed. This separates an overloaded intake from stale SQL and from an observer who checks too slowly.

## Faster CPU or another stack?

The following comparison varies just the host in a simulation of the same **Four judges** workload. The campaign still uses one standard CPU stack. Speed comes from the existing machine level. The optional `UploadPlan.apiStacks` adds equal-speed processor lanes behind the same eight-place intake. Each stack runs one complete operation at a time. All stacks still share the same PostgreSQL machine, Celery workers and network.

| Speed × stacks | API calls/s | CPU ms per call | 100 ms polling, IDs / ready / seen | Refused | 250 ms polling, IDs / ready / seen | Refused |
| --- | ---: | ---: | --- | ---: | --- | ---: |
| 1 × 1 | 88 | 11.36 | 3 / 6 / 4 | 400 | 6 / 7 / 6 | 26 |
| 2 × 1 | 176 | 5.68 | 6 / 8 / 8 | 232 | 8 / 8 / 8 | 0 |
| 1 × 2 | 176 | 11.36 | 6 / 8 / 7 | 274 | 8 / 8 / 8 | 0 |

At 250 ms, both higher-capacity designs served 472 requests. One faster CPU spent 2,681.82 ms running them. Two stacks spent 5,363.64 CPU ms in total, with two calls able to run simultaneously. At 100 ms the phase of a burst relative to completion matters. The faster CPU can release a place earlier and avoid some rejections. This illustrates a consequence of these arrival times, not a general rule about doubling clock speed.

Reply order matters on slower hardware. A synthetic test with two stacks at four calls/s each and a 1 s wait limit queued the first check from 280 to 1,000 ms. Its retry came back with 503 at 384 ms. The original request returned Running at 1,272 ms. Both answers remain in arrival order. The ID check now waits for the original request, as promised. The regression checks all 576 available installations against the same prior verdicts.
