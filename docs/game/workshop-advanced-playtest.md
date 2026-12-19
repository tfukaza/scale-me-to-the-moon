# Senior and Staff workshop playtest

15 December 2026 · v0.3 campaign · 28 goals

All 15 Senior and 13 Staff goals rejected their starters and accepted a working design. The most important counterexample was a **green archive with eight receipts and zero stored packages**. The repaired objective catches that shortcut. On the farm, three deliveries could indicate either too few workers or an interrupted host. Trace now distinguishes them.

## Scope and method

- Entered through Play campaign and Chapters, then opened individual goals in isolated Chromium contexts on the existing local server. Table keys map to `/campaign?chapter=video-site&goal=1` and equivalent URLs. Each run starts at zero with the offered traffic and incidents in its profile. The time column is the full grading window.
- At 1360 × 810, DPR 1.25, opened Targets, finished each starter, used Trace and edited the board through its real controls. The reference builds supplied working settings. No browser save or grade was injected. Of 22 intermediate designs, 20 failed. Two cheaper or shorter configurations won. No horizontal page overflow in these results.
- Also tried 390 × 844, DPR 2.625, on both farm goals, archive 1 and 5, agent 1, 2 and 4, access revocation, hybrid migration and capacity 2. Keyboard activation and reload kept the hardware change on Farm 1. At 1× the interruption jumped to 5,000 ms and resumed to about 5,079 ms after 650 real ms. Most comparisons used Finish and Trace. Full real-time animation, the separate Scenarios desk, optional rematches and an uninterrupted save across ranks remain outside this pass.
- In the browser's [campaign model](../../app/src/lib/pallet/works/course.ts) separately replayed starters and reference builds on seeds 7143 and 4919. Both seeds agreed on every outcome. On 7143 changed each ordinary socket one step at a time to every other value, 465 trials from starters and 465 from working builds. Module ordering was tested by physical moves. All 16 exact preceding reference builds needed another change on the following goal. Numbers below use 7143. Trace times refer to individual deliveries, which may differ from the scored percentile.

## Changes verified this pass

1. **The launch archive** now requires at least seven of eight builds stored by 20 s. Queue alone gave 58 ms blueprint p95 and won with eight items stranded. It now fails on RabbitMQ. A two-slot queue and a second Node.js host each finish seven in time. A larger single host finishes eight. Requiring all eight would have removed both alternate solutions. The previous loss and budget checks still apply.
2. **Two power cuts** carries over the previous limit of five unfinished builds and 10 s stamp delay. Removing FFmpeg used to pass with 75 waiting. Removing ClickHouse passed with zero counted. Both now fail, independently. Trace follows the acknowledged stamp at 26 ms even when a later site outage also lost a reply.
3. **Six launch masters** used to mark Crews at close for every shortage. The pool now reports its scheduler rejection or backlog. An actual interruption selects the requeued job at 5 s even when it eventually succeeds. Its ID stays distinct from a later undelivered order. A healthy Node.js host no longer shows a regional Spot interruption.

See the [archive objectives](../../app/src/lib/pallet/works/senior-video.ts), [receipt selection](../../app/src/lib/pallet/works/senior-video-orders.ts), [cluster observations](../../app/src/lib/pallet/works/advanced-fleet-run.ts), archive tests and cluster tests. These changes keep the original workloads, costs and simulated timings.

## Senior

| Goal | Window | Evidence from play and matched measurements | Teaching or control |
| --- | ---: | --- | --- |
| video-site/1 | 20 s | Starter p95 240 ms. Model 67 spent 217 of 274 ms waiting at A. Doubling A gives 105 ms at $43.64/h. A second host gives 134 ms at $47.57/h. | Keep both scaling choices. Show the ready count beside receipts. |
| video-site/2 | 24 s | A queue alone leaves 72 waiting. Four FFmpeg slots leave two unfinished with 51 ms reply p95. | Keep the separate acknowledgement and storage marks. |
| video-site/3 | 24 s | With CDN and 2× A, model 0 still waits 1,982 ms at PostgreSQL. Redis A brings blueprint p95 to 97 ms. | Give blueprint and package copies distinct stamps. |
| video-site/4 | 24 s | The row lock blocks model 0. Kafka alone leaves an uncounted stamp at 31 ms. ClickHouse counts 2,774 with 1 s worst delay. | Draw the batch leaving the log. |
| video-site/5 | 26 s | A second app and replica with Redis only in A still fail 6.9%. Copies at both sites cut failures to 3%. | Mark site boundaries so common power loss is visible. |
| video-site/6 | 30 s | Nine unfinished split into four queued, four encoding and one at S3. Six slots finish the backlog for $84,125/month. | Preserve that breakdown. Readiness alone hides stranded work. |
| overnight-farm/1 | 18 s | CPU and barred GPU each deliver zero. Spot with three Pods loses work at 5 s and delivers three. One owned Pod also delivers three. Two finish all six at 17,504 ms. | Show an empty socket, blocked gate or requeued job before the player opens details. |
| overnight-farm/2 | 20 s | A 10 s CronJob supplies two exports. A 5 s cadence and five slots deliver ten jobs, but logging off records zero replies. A DaemonSet records 3,400. | Show CronJob worker births separately from package arrivals. Always-on also wins. |
| release-day/1 | 18 s | A v1 response at 5,019 ms takes only 19.4 ms but misses the edition. Three slots and a healthy replacement yield 1,400 later v2 replies. | Show requested and returned versions together. |
| release-day/2 | 23 s | An idle trial gets zero visitors. A 10% split with three main Pods, one trial and rollout at 12 s gives 200 trial and 1,140 later v2 replies. | Give the two identical trial target labels one range. |
| second-region/1 | 18 s | Address reuse sends a request to a broken entrance at 5,014 ms. Zero TTL lifts service from 81.81% to 99.90%. | [Dec 17 replay](scripts/mission-relay.md#follow-a-cached-address) shows the destination and TTL. The corrected starter gives 83.24%. |
| second-region/2 | 20 s | Adding only West yields 71.96%. Only East already passes at 95.53%. Two Pods per side reach 99.88%. | A valid asymmetric win. Compare the reverse outage durations before teaching symmetric sizing. |
| second-region/3 | 30 s | 120 ms one way allows 1,338 crossings yet just 81.48% timely replies. At 40 ms service reaches 97.68%. | Mark each leg against the 200 ms deadline. |
| live-sports/1 | 30 d | Direct delivery with dynamic capacity wins at 99.68% published for 1,460.6 cr. Edge raises that to 100% for 1,463 cr. | Keep the cheaper win and expose intake versus publication during overtime. |
| render-platform/1 | 90 d | All lots admitted but 80.26% published initially. More queue room and 80% worker share raise publication to 99.20%. A 90-day term brings cost from 5,025.3 to 3,765.3 cr. | Separate queue overflow from contract cost. |

## Staff

The inference measurements below predate the token delivery change. [Flight computer](scripts/llm-serving.md#follow-a-reply) now times receipt at the crew. The [new replay](recordings/flight-stream.mp4) shows the first shift’s chat p95 falling from 2,103 to 765 ms.

| Goal | Window | Evidence from play and matched measurements | Teaching or control |
| --- | ---: | --- | --- |
| agent-platform/1 | 18 s | Parallel checks with two slots and local routine work still cost 6,600 tokens. Connecting review context reaches 4,800 and 1,472 ms maximum review. | Show reused context on the review parcel. |
| agent-platform/2 | 18 s | Waiting until finish takes 1,472 ms. First-byte IDs cause 36 unknown reads. Issuing on enqueue with 250 ms polls takes 110 ms, 129 reads and zero unknown IDs. | Let the same numbered slip pass through ID, Running and Saved. |
| agent-platform/3 | 18 s | Express routing alone strands dispute 3. An express worker and doubled API capacity bring maximum support from 1,558 to 418 ms. | Show the idle or absent consumer at the outlet. |
| agent-platform/4 | 18 s | Pickup acknowledgement loses two jobs. Retry without SQL repeats five checks. Trace selects the missing checkpoint at 1,156 ms. Durable stamps recover in 500 ms. | Keep lost and repeated work distinct. |
| knowledge-assistant/1 | 12 s | With Clone alone, longer answer life still leaves a 940 ms scan. The index brings p95 to 360 ms. Reuse drops generation from 4,800 to 1,600 tokens. | A second 20 ms step brings the indexed path to 380 ms. |
| knowledge-assistant/2 | 12 s | With eviction, bookmark and 8 s expiry, Clone before Filter leaks a private draft at 3,255 ms. Swapping the tools refuses it in 28 ms and gives 12 correct outcomes on 2,000 tokens. | At 1× the next allowed lookup reaches Clone at 3,331 ms. [Compare the three moves](recordings/access-check.mp4). |
| llm-serving/1 | 12 s | First token at 2,087 ms still leaves 288 ms decoding. A second slot cuts first-token p95 to 754 ms. | Keep the active slot lit through decoding. |
| llm-serving/2 | 12 s | Filtering tanks to a missing route leaves five correct. Three A slots and one B deliver all seven chats and five summaries with 694 ms first-token p95. | Display unavailable slots directly on the GPU. |
| hybrid-migration/1 | 24 s | A late committed lease delivers zero. Warm capacity with three workers delivers six. Four deliver eight at the same 6.28 cr as the starter. | Show supply, boot and available slots separately. |
| capacity-plan/1 | 180 d | At day 91 hour 1 the floor serves 9/16. Four warm hosts, peak 12 and seven hours lead achieve 99.82%. Buying nine also passes. | Let players compare purchases against a rental ramp. |
| capacity-plan/2 | 180 d | The prior plan costs 12,287.33 cr. Six purchases and reduced rentals pass at 8,142 cr on a 30-day term and 7,302 on 180 days. | Show a paid contract beside its active hosts. |
| capacity-plan/3 | 180 d | Rapid demand exposes 192 h shortage. Raising the rental limit to 18 cuts it to seven hours with a mean bill of 7,617.67 cr. | Keep the worst forecast visible beside the mean. |
| cloud-migration/1 | 365 d | Auto-renew leaves 1,400 cr outstanding. Disabling it drops cost from 14,199.42 to 12,441.42 cr at unchanged 99.87% served. Zero coverage also passes. | Keep the post-window liability visible. |

## Next teaching pass

**Phone retest.** On Access revoked at 390 × 844, finish a successful run, seek to 3,220 ms, resume at 1× for about 720 real ms and pause. The extra receipt row pushed the Kafka connector down to y=689–727 in a scroll area ending at y=711. The Redis dial also lost its lower half until scrolling. The compact six-machine floor now reserves extra height only for stamp banks. After repeating those steps, both controls ended at y=688 and remained usable without scrolling.

1. Place one blocked Pod on its intended host before introducing Spot interruptions. Reuse that shape for unavailable GPU slots and deployment headroom. A stop at the actual retry is easier to diagnose than a count at close.
2. In the [cluster profiles](../../app/src/lib/pallet/works/advanced-fleet-cluster.ts), show both the stale DNS destination and which entrance is still alive. A generic failed read alone also describes saturation and a broken downstream call.
3. Teach the [calendar controls](../../app/src/lib/pallet/works/advanced-fleet-calendar.ts) with one incoming host, one clock and one expiring lease. The learner needs to distinguish available machines from paid coverage before the long forecasts.
4. Carry the physical Filter and Clone lesson into [agent routing](../../app/src/lib/pallet/works/staff-ai-agents.ts). Show a numbered status slip and a staffed outlet on the platform, keeping the deeper settings available for inspection.

## Follow-up on bypasses and outages

On seed 7143, enumerated every socket combination in the browser model for all four agent goals (18,432 per goal), both knowledge goals (3,888 each) and all three regional goals (1,728 each). Counts include equivalent layouts and settings on unused components. Separately played selected cases through the controls. No grading changes were warranted.

- Only four Access revoked combinations passed. Each checked membership before cloning and evicted edited answers with Kafka replay from the bookmark. The two bay orders and two working lifetimes explain the four solutions. In play, Open leaked a draft and scored 10/12. Deny all scored 2/12.
- All three passing crash-recovery plans used SQL checkpoints, deferred acknowledgement and retries. A shared pool with three slots and sequential checks also won. Confirming at pickup lost two jobs. On the polling goal, returning an ID on the first byte caused 36 unknown reads, including a 404 at 22 ms.
- All 57 passing Fetch the edition plans made the required call with at least two edition Pods and a 40 ms private link. Most importantly, two quite different failures both served 81.48%. The revised Trace distinguishes them on desktop and phone.

| Fetch the edition, starting with two Pods at each entrance | First observed failure | Result |
| --- | ---: | --- |
| Direct reply | 2,019.36 ms | Editions highlights the skipped call. |
| Call enabled, no edition Pods | 2,015.36 ms | Editions shows zero Pods. |
| Two edition Pods, no link | 2,015.36 ms | WAN shows the disconnected route. No crossings. |
| Same Pods, 120 ms one way | 2,200 ms | The first read times out after 200 ms. The earlier trace showed the projected arrival at 2,276.73 ms. Even two bare legs exceed the deadline. 1,338 crossings. |
| Same Pods, 40 ms one way | Pass | 97.68% on time, 1,343 crossings, 8.49 cr. |

Trace only attributes delay to the link when its minimum round trip alone exceeds the deadline. A fast circuit with an overloaded worker retains the generic failure pending finer-grained service evidence.
