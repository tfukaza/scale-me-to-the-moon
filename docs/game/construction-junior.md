# Junior construction review

**Acceptance test.** After a successful run, change one condition and ask the player to predict who will wait, which value will be visible or what the next bill will include. Require the run to expose enough evidence to check that prediction. A correct grade alone cannot demonstrate that a player understood the cause.

The [25 blueprints](../../app/src/lib/construction/junior.ts) cover the live Junior menu. Four hidden chapters (Worker recovery, Bid race, Launch day and Chat catch-up) are excluded. The classifications estimate the work to express the lesson in a common construction language. They do not count completed ports.

| Proposed fit | Chapters | Meaning |
|---|---:|---|
| Direct | 3 | Wire or size ordinary shared machines. |
| Compose | 7 | Combine known machine behavior and record operations, including reusable capabilities outside the small experiment. |
| Missing | 7 | Expose an additional reusable mechanism to the builder. The current simulator already models much of it. |
| Specialized | 8 | Keep host placement or calendar simulation as a first-class part of the game. A per-record recipe cannot carry the central decision. |

## Request, storage and delivery

The numbers below describe the **original game** at baseline `ca675fc`. Unless noted, comparisons use the starter and reference installations for the same individual goal, seed 7143, in the [Junior golden outcomes](../../app/src/lib/campaign/__tests__/golden/junior.json). A reference is one possible design. The last column identifies what a port must still expose to retain the lesson.

| Scenario and input | Failure and competing construction | Evidence and transfer check |
|---|---|---|
| App outages · seat lookups | A bigger single app still disappears. Route to independent apps, then size the surviving path and shared database for the sale. | The first outage went from 0% to 100% timely in the worst case. The sale started at 3.54% and reached 100%. Fail each app separately and show the weakest result. |
| Breaking news · versioned corrections | A read replica can serve readers yet lack a confirmed edit. Delay confirmation until remote apply, decline edits during a known partition, then fence the failed writer before promotion. | Two remotely confirmed saves took up to 354 ms. One isolated edit was declined and writer recovery took 600 ms. Distinguish a timeout after commit from a rejection before commit. |
| Size the request path · camera images | Raise bandwidth and worker slots for sustained demand. Increase admission space for a burst, then trade headroom for lease savings. | Admission rose from 4 to 16 in the burst. Under budget, 20 credits became 12 and the last image moved from 2 to 3 s. Show adapter rejection separately from CPU delay. |
| Shared render farm · previews and finals | A borrowed preview slot can stay occupied by a long final. Reserve a lane, allow idle final workers to help previews, then face an earlier burst requiring extra capacity. | Review p95 fell from 4 to 1.1 s for a lease increase from $29 to $35/hr. Show which job holds each non-preemptive slot. |
| Upload intake · chunks and status IDs | An early ID without usable status fails the judge. Buffer work, persist progress, set a polling interval, stream chunks and discard interrupted uploads. | Eight statuses were current within 600 ms at 260 status requests. The final run left zero orphan MiB. Preserve byte accounting and partial staging so a fast acknowledgement cannot hide lost data. |
| Lost acknowledgement · order credit | Handoff can lose an order. Waiting for commit can repeat an effect. Record one credit per order atomically, then space retries across the storage outage. | Settled writes rose from five to six with one malformed job isolated. On the second goal the valid jobs quarantined fell from one to zero. A first-goal port still needs the second outage to teach recovery timing. |
| Index updates · driver positions and crawled pages | Retaining events fails if consumption resumes at the tail. Replay from a checkpoint and suppress repeated page versions. | The indexed location reached version 2. Two delivered search events produced one page write. Show log retention, consumer position and document version independently. |
| Auction Night · bids and spectator reads | A global queue blocks unrelated lots. Order by lot, test the deadline at database commit, and invalidate cached prices after a change. | First-goal storage checks fell from 27 to 23. Closing produced zero incorrect bidder receipts instead of two, and six spectator reads at storage instead of 120. Show arrival, read and commit against the bell. |
| Midnight Drop · product pages | The wide rush needs database throughput. Twelve hot deals change the value of caching. Capacity alone can leave old prices visible. | Wide timely reads rose from 1.52% to 98.51%. On the hot set stale public replies fell from 211 to zero. Separate invalidation cost from hit rate. |
| Activity history · timestamped account events | Partition by user, order newest first, then restrict growing partitions by month. Read across the boundary for a complete page. | Ordered access examined 10 events instead of 90. Monthly grouping cut the largest partition from 365 to 30 events and raised partitions visited from one to two. Verify actual IDs across the boundary. |
| People you may know · friendship edges | Index direct neighbors, expand a second hop and bound work at a popular organizer. A shallow search loses introductions. | Largest request cost fell from 298 to 30 ms on the popular graph. Change adjacency order to show who a cap could exclude. Avoid teaching that capping always preserves recall. |
| The hash ring · 800 link records | One token minimizes moved keys here, while virtual tokens improve balance. Replay concurrent edits before verification. | Moved keys rose from 89 to 188 as spread fell from 141 to 53 records. Switching after snapshot alone loses one edit in the [live test](../../app/src/lib/campaign/__tests__/live-attempt.test.ts). Preserve the timed copy. |
| Growing pains · live redirects | A good ownership map alone cannot move data. Wire a spare, copy, catch up, verify and switch before the broadcast. | The [recorded live run](campaign-playtest-report.md#tiny-orbit-playthrough) moved 216 records with 99.85% timely redirects and zero lost edits. The static golden “solved” board fails without commands. Replay the timed attempt to assess parity. |
| The viral link · publisher index and hot code | Split a publisher’s index or increase throughput. One hot redirect still targets one owner. Cache the code while bounding stale results. | First peak queue fell from 115 to 4. The hot run reached 98.13% timely redirects with 4,705 cache hits. Keep a destination edit so freshness still matters. |
| The marketplace · four request classes | Routing all traffic to one generic store can miss the query shape and split a checkout. Route by access pattern, preserve atomic checkout and select layouts independently. | Correct timely requests rose from 2.78% to 100% as lease rose from $12 to $32/hr. Inject the interrupted checkout and inspect both rows. Accept competing layouts within budget. |
| The celebrity problem · subscriptions and posts | Fan-out on write overloads a large audience. Fan-out on read works overnight but queues the morning burst. Prepare small audiences and merge direct reads for the largest. | Mixed visits rose from 25% to 100% timely at 32 writes and 96 lookups instead of 432. Maximum visit fell from 738 to 178 ms. Test a gap and overlap between filters and a stale cache. A fixed audience cutoff cannot test threshold selection. |
| On call · class schedule requests | A busy app and busy database produce similar customer symptoms. Inspect queues before changing capacity. | Enlarging the app reached 100% timely on the first board. Increasing database capacity reached 96.19% on Saturday. Expose readings on a common timeline and let the player try the earlier fix. |

## Placement and capacity

I reran the eight Junior [infrastructure fixtures](../../app/src/lib/campaign/__tests__/infrastructure.test.ts) against the original engine. Each pair keeps the demand and fault schedule fixed. The three infrastructure concepts that need visible state are **fit**, **readiness** and **failure domain**.

| Scenario | Failure and competing construction | Evidence and transfer check |
|---|---|---|
| The shared machine · FFmpeg jobs | A larger Pod speeds one job. A batch benefits from multiple workers. | Four units cut first completion from 11.004 to 6.004 s. One ten-unit Pod completed three previews while ten single-unit Pods completed ten. Each run cost 6.20 credits. Show simultaneous slots and individual job duration. |
| Keep three running · seat map | Three replicas help after host loss but the same power zone can take all copies offline. Move a host to independent power. | Timely service increased from 48.5% to 96.9% on host loss and from 30.7% to 97.2% on zone loss. Show ready copies by zone during the outage. |
| Where did the data go? · seat 17 | A temporary volume survives a container crash here but fails on Pod replacement. A persistent volume still needs a compatible host. | The first run recovered one of two reads, persistence recovered both. Moving the spare into the volume’s zone changed the next result from zero to one. Trace the volume identity with every read. |
| Opening night · seat checks | Late provisioning leaves replicas pending. Schedule a host ahead of the sale, then respond to the unforeseen encore with autoscaling. | The sale improved from 37.0% to 99.9% timely at a cost of 3.58 credits. Reactive scaling reached 78.5% from 30.6% on the encore. Show requested and ready replicas on separate lines. |

## Calendar decisions

I replayed the [season profiles](../../app/src/lib/campaign/seasons.ts) with starter policy and [reference changes](../../app/src/lib/game/__tests__/portfolio.test.ts) at seed 7143. Both service-line comparisons held Node.js → RabbitMQ → Celery → PostgreSQL fixed, with buffer 8 and the chapter’s worker share. Those bills include service charges. Earlier policy-only numbers omit them.

| Scenario | Failure and competing construction | Evidence and transfer check |
|---|---|---|
| Room to grow · day-four sale | Reactive capacity arrives late. Schedule four extra nodes seven hours early with twelve minimum Pods and fixed provisioning. | Weekly service improved from 94.70% to 100%, spending 221.33 credits instead of 212. Ask which hour pays for the Pods after the hosts boot. |
| The second rush · meal records | Releasing hosts during the lull can force a second cold start. Schedule five extra nodes eight hours early and retain idle hosts for 25 hours. | Service rose from 97.01% to 99.25% for 15 extra credits. Show starts and missed demand in both waves, then lengthen the lull. |
| Buy or rent? · render demand | Idle rental hurts the short job. Compare procurement delay against renting or committing over a quarter. | Immediate release cut the short-job bill from 676 to 644 credits. Covering four for 90 days cut the quarter from 2,880 to 1,800 credits. Keep delivery time and unused coverage visible. |
| The hosting bill · payroll and payslips | Covering each peak all month wastes quiet hours. Cover three equivalents for 90 days, then release idle rentals immediately. | Cost fell from 2,884.425 to 1,994.425 credits at 98.76% service. Inspect delivered jobs independently of fleet readiness and show unused contract hours. |

## Decision

Keep the record kit for workflows, joins and copies. Bind shared controls for logging and checkpointing, commit guards, transactions, versioned migration, upload staging and replicated writer recovery to the machines that own those effects. Give provisioning and placement a common host surface alongside record processing. One shared world can support both. A four-slot worker cannot explain why a zonal volume stays unavailable.

I ran the original engine boundary, profile boundary, simulation profiles, golden outcomes, campaign balance, campaign construction, live attempt, feed scenarios, infrastructure and portfolio suites. All 261 tests passed in 10 files. This is a source and simulation review of the reference behavior. Browser usability, transfer to a new problem and player understanding still require separate evidence.

### Bench verification

I also exercised all 13 goals from the last two sections through the experimental [bench](../../app/src/lib/construction/bridge.ts) in a headless Vite session. For each goal I measured the starter, selected the matching host, workload or calendar controls through the station choices, then measured again. All 13 starters failed and all 13 edited designs passed. The two service-line starters had no stages. I assembled their four stages and set the worker share and buffer before applying the policy changes. This checks access to the decisions through the bench. The original infrastructure and portfolio models still execute them.
