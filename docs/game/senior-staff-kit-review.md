# Can the rocket kit carry Senior and Staff?

> This is the pre-port assessment. The [v0.3 campaign](flight-workshop.md) now includes all 28 goals reviewed here.

**Keep the four verbs and three objects.** Across 15 Senior and 13 Staff goals I found no reason to give customers a fifth action, introduce an AI-specific building or invent another family of parts. The work still needed is in how machines share resources and how players see what happened to an order. This is a transfer study. The 28 goals still run in their original campaigns.

My first port would be **One GPU down**. Seven crews want a small package quickly. Five others need a much longer assembly. Every design below leases four slots for $28/hr and loses one slot. A small box should start arriving within 800 ms. All twelve orders must finish, with completion p95 at most 3,400 ms.

| Allocation before failure | Chat p95 to first output | All completed jobs p95 | Finished by 12 s | Verdict |
|---|---:|---:|---:|---|
| Four shared | 1,594 ms | 1,762 ms | 12 | Late first output |
| Three long, one short | 694 ms | 3,156 ms | 12 | Pass |
| Same split, idle long workers can help short orders | 353 ms | 3,156 ms | 12 | Pass |
| Two each, first worker loses the tie | 402 ms | 7,220 ms | 11 | One long order unfinished |

The fastest fleet to finish all the work makes someone wait too long for the first part. The player can move the short queue's cable and see which worker takes it. Keep a worker occupied as the rest of the crate fills. A receipt for accepting the order would teach the wrong thing here.

The [independent kit replay](../../tools/art/lunar/review-inference-kits.mjs) fed stamped **Read Package** orders through the existing broker, slots, clock and packing check. For these loads, trying dedicated slots first reproduced the original counts and both p95s in all four layouts on both seeds. Trying routine slots first changed lending from 353 to 402 ms and from 346 to 380 ms on the second seed. Both still passed. The original scheduler picks the earliest free slot. The kit tries idle slots in registration order. Pick a documented tie rule before promising timing parity.

The replay uses the campaign's 24 and 180 units of output, fixed setup and per-unit times. Show repeated parts as a stack with a quantity. The model calls the end of setup the first token. It assumes a speed change for multiple healthy slots, without forming real batches. The original supplies the price and grade. For a separate packing check, I changed the local recipe from 24 to 23 parts while leaving crew orders alone. In the reserved layout, first output improved from 694 to 670 ms and all seven short packages failed inspection. A speedup obtained by doing less work should be visible to the player.

## What needs to carry over

A crew submits **Create, Read, Update or Delete** on a **Blueprint, Package or Receipt**. The [request slip](../../app/src/lib/game/resources/order.ts) carries the address and any input parts. A read should return a copy of what was actually on the shelf at lookup. Treat the following as separate from what the player puts on the request.

| Where it belongs | What the port needs | Concrete player interaction |
|---|---|---|
| Application | Correlate several receipts with one order and revision. Preserve who is asking. Distinguish a second order from a second attempt at the same order. | Fit a gate on Node.js. Select the three required part stamps. Choose whether completed checks live in RAM or PostgreSQL. |
| Shared resources | A worker can hold a local slot while waiting for a permit shared by several hosts. A timer can send an order or wake a worker. | Divide worker slots between queues and wire their dependency to the same limited pool. Show a blocked job holding its slot. |
| Observations | Timestamp acceptance, actual first output, durable completion and the client's next successful read separately. Keep serving software version separate from stored row revision. | Select the waiting pallet. Show the last stamp it earned, who issued it, and the next missing part. Show where a duplicate was suppressed or a stale clone was served. |
| Scenario | Supply demand, timing, outages, independent expected contents and deadlines. Preserve which forecasts and client groups must each pass. | On failure, follow an affected order from the worst wave. Leave alternatives open whenever the promises hold. |

No new general-purpose scripting language is justified. Three practical constraints matter.

- **Receipt identity.** A retry needs a stable order ID. A checkpoint also needs a step and input revision. A repeated use of the same blueprint needs its own event ID. Keep this information on the receipt or in the application context. Avoid encoding it in a human-readable label. The current slip alone lacks this context.
- **Capacity.** The Agent platform currently tracks three simultaneous provider calls [inside the application](../../app/src/lib/campaign/run-platform.ts). A fourth attempt holds its worker for 150 ms without spending a broker retry. A per-second rate limit cannot reproduce this. Try the existing [finite pool](../../app/src/lib/factory/connection-pool.ts) with no waiting as the admission check, shared by every caller. The same rule can constrain database connections and remote tools. This substitution still needs a replay.
- **Time and location.** Reuse the [cluster controller](../../app/src/lib/game/infrastructure/controller.ts), [regional network](../../app/src/lib/game/infrastructure/regions.ts) and [portfolio](../../app/src/lib/game/resources/portfolio.ts). Public fiber, private calls and power loss affect different paths. Circuit settings supply delay. The length of a drawn cable has no effect. A six-month plan should still move hourly lots through the same simulation clock.

### Two small tests of receipts

**Can a gate for payment and stock handle three independent checks?** I gave the [existing fulfillment line](../../app/src/lib/pallet/works/line-jobs.ts) order 37 with stamps A, B, A again, a restart at 500 ms, then C at 700 ms. Requiring only A and B shipped an incomplete package at 350 ms. Requiring all three in RAM left it held at 1,000 ms. Saving all three in PostgreSQL shipped the correct package at 850 ms. Replacing C with another B left it held. This tests the join and restart. The stamps are supplied inputs. A full port must have workers earn them, resume lost steps and publish the result.

**Can a batch prove what sold?** Two sets of receipts for models [1, 1, 2] and [1, 2, 2] gave [the current counter](../../app/src/lib/factory/view-counts.ts) identical summaries of three events on two models with the same oldest time. Packing inspection matched only two of three. Preserve quantities per model through the batch and deduplicate by event ID if teaching exact counts. For totals and reporting lag, the current counter suffices.

## Senior · six chapters, 15 goals

Each row compares a failed design with a passing design at seed 7143. The same change flipped the verdict at 4919. The chapter links open the original campaigns on the study server. Goal order follows the desk.

| Chapter and goal | What to place or change | What the customer experienced |
|---|---|---|
| [Video site](http://127.0.0.1:5197/workshops/senior/video-site) 1 · First design | Read a Blueprint from PostgreSQL and a Package from S3. Keep inline processing on the same Node.js as reads. Increase 1× to 2×. | Page p95 fell from 240 to 105 ms. Including egress, cost rose from $35.50 to $43.64/hr. |
| 2 · Uploads | Create Package. Pair RabbitMQ with four FFmpeg slots. | Upload replies stayed at 51 ms p95. Ready at close went from 0 to 70 of 72. |
| 3 · Viral | Keep the CDN for package copies. Add Redis for the hot blueprint. | Segment p95 stayed 64 ms. Page p95 fell from 2,063 to 97 ms. |
| 4 · Views | Create Receipt per use. Connect the Kafka roll to ClickHouse for batched counting. | Counted events went from zero to 2,774 by 24 s with 1 s worst observed lag. |
| 5 · Zone drill | Put a hot copy beside the small replica in B. Interrupt A and B in turn. | Page p95 fell from 2,058 to 79 ms. Failures fell from 6.9% to 3.0%. A larger replica can also work. |
| 6 · Final review | Restore the second app in B in the combined workload. | Failures fell from 14.6% to 2.5%. Page p99 was 101 ms at $77,942/month. |
| [Overnight farm](http://127.0.0.1:5197/workshops/senior/overnight-farm) 1 · GPU batch | Keep three parallel slots. Change the GPU host from reclaimable to owned. | The interruption at 5 s left 3 of 6 ready on spot. All six finished on owned capacity. |
| 2 · Scheduled exports | Keep the six masters, add four export jobs and a logger. Change the worker CronJob from 10 s to 5 s. | 8 to 10 jobs finished at the same 7.70 credits and 3,400 logged replies. A permanent worker also passed. |
| [Release day](http://127.0.0.1:5197/workshops/senior/release-day) 1 · Rollout | Give two live Pods a third space for a ready replacement. | Both served 2,100 requests. Correct new-version replies went from zero to 1,400. |
| 2 · Canary | Split early traffic 90/10. Start the main rollout at 12 s. | Both exposed exactly 200 early visitors to v2. Later v2 replies rose from 120 to 1,140. |
| [Second region](http://127.0.0.1:5197/workshops/senior/second-region) 1 · Entrances | Two public fibers. Change the cached address lifetime from 6 s to zero. | Timely replies rose from 859 to 1,049 of 1,050 during the run with two cuts. |
| 2 · Failover | Increase the East app from one to two replicas on the same host. | 1,835 to 2,547 timely of 2,550. A healthy address still needs room for the displaced traffic. |
| 3 · Private API | Require East's downstream lookup. Change the private circuit from 100 to 40 ms. | 1,340 versus 1,343 crossings, yet 3,300 versus 3,956 timely of 4,050. The model checks the path, without checking edition contents. |
| [Live sports](http://127.0.0.1:5197/workshops/senior/live-sports) · Overtime | Keep the planned peak. Allow extra rentals to respond to overtime. | Both admitted 100%. Fixed published 100% in Expected and 81.385% in Overtime. Dynamic published 100% in both at 1,079 and 1,463 credits. |
| [Rendering platform](http://127.0.0.1:5197/workshops/senior/render-platform) · Two studios | Keep 80% of capacity on FFmpeg and six 90-day commitments. Raise RabbitMQ from 16 to 32. | Intake stayed 99.68%. Publication rose from 97.23% to 99.20%, enough to pass. |

**Cron needs two targets.** The [parcel terminal](../../app/src/lib/game/resources/cron.ts) generates requests. A Kubernetes CronJob in the [overnight campaign](../../app/src/lib/campaign/infrastructure.ts) makes finite worker capacity due. Jobs already arrive at 1, 6, 11 and 16 s. Keep those jobs in the queue when the timer fires. Generating a second set would change demand. A useful next puzzle would charge for an idle worker or make it compete for its bay.

**Keep the original promises precise.** The [video profile](../../app/src/lib/campaign/video-acts.ts) offers view events independently. It cannot demonstrate that every successful play produced exactly one receipt. The final review also accepts a half-size encoder with 81 uploads ready, one failed and eight processing. The earlier upload goal caps outstanding work at five. The [readiness percentile](../../app/src/lib/factory/class-stats.ts) samples finished work. If the finale promises the earlier backlog limit, carry that target forward.

**Two different versions can be printed on one receipt.** I reconstructed both release goals from [actual response callbacks](../../app/src/lib/game/infrastructure/runtime.ts), stamping the serving build and grouping by request time. Counts matched the campaign for both designs and seeds. A v2 server can still supply revision 1 of a blueprint. Keep those stamps independent.

## Staff · six chapters, 13 goals

| Chapter and goal | What to place or change | What the customer experienced |
|---|---|---|
| [Agent platform](http://127.0.0.1:5197/workshops/staff/agent-platform) 1 · Two teams | Route routine orders locally. Issue three checks in parallel and join their receipts before a tool call and publication. | At 12/12 correct, 4,800 tokens and $35/hr, serial to parallel reduced worst review time from 1,872 to 1,472 ms while support rose from 422 to 790 ms. |
| 2 · Status | Accept after handoff. Read the saved receipt every 250 ms instead of every 100 ms. | 198 to 129 reads. Worst visibility delay rose from 84 to 266 ms, within 350 ms. A 1 s poll took 948 ms to reveal completion. |
| 3 · Surge | Leave one urgent worker. Reduce background slots from three to two against a shared quota of three. | Reviews slowed from 1,462 to 1,862 ms, yet retries fell from 15 to zero and support improved from 1,168 to 418 ms. |
| 4 · Recovery | Keep acknowledgement after commit and retries. Persist each check in PostgreSQL. | RAM and durable both finished 15/15. Repeated checks fell from five to zero and token use from 7,800 to 6,800. An early broker ACK lost two jobs. |
| [Knowledge assistant](http://127.0.0.1:5197/workshops/staff/knowledge-assistant) 1 · Find the policy | Use the index to find a blueprint. Keep a Redis copy for 8 s instead of 4 s. | Both returned 12 correct at 380 ms p95. Token use fell from 3,200 to 1,600. |
| 2 · Revocation | Check crew access before serving a cached copy. Replay the edit from the saved offset and evict the old copy. | Checking only on misses exposed two drafts. Checking every time exposed zero at the same p95. Skipping replay or invalidation separately returned two stale citations. |
| [Inference](http://127.0.0.1:5197/workshops/staff/llm-serving) 1 · First token | Increase one worker from one slot to two. Measure the first useful part and completion. | First p95 fell from 2,087 to 754 ms. Completion fell from 2,375 to 1,152 ms. |
| 2 · One GPU down | Split the long and short queues. Restrict the first queue to long jobs so it stops claiming short work. | First p95 fell from 1,699 to 694 ms with the same 12 finished, 3,156 ms completion p95 and $28/hr. The opening table compares four slot layouts. |
| [Hybrid migration](http://127.0.0.1:5197/workshops/staff/hybrid-migration) · Export rush | Start four committed units warm instead of requesting them at 6 s during a shortage. | Both cost 6.28 credits and served 2,940 web requests. Export completions climbed from zero to eight. |
| [Capacity plan](http://127.0.0.1:5197/workshops/staff/capacity-plan) 1 · Growth | Keep four baseline nodes. Bring twelve extra rentals up seven hours early. | 99.708% to 99.823% service against 99.8%. The extra lead time cost 16.33 credits. |
| 2 · Budget cut | Keep two units of 180-day coverage, zero rental minimum. Buy six small hosts. | Cost fell from 10,831 to 7,302 credits. Both met the service target. |
| 3 · Uncertainty | Same purchase. Lift the rental ceiling from ten to eighteen. | Expected and Slow stayed unchanged. Rapid's longest shortage fell from 192 to 7 hours. Rapid cost 10,181 credits. The mean of 7,617.67 passed the 8,900 budget. |
| [Cloud migration](http://127.0.0.1:5197/workshops/staff/cloud-migration) · One year | Buy seven hosts and cover two rentals for 180 days. Turn off auto-renewal. | Both served 99.87% and paid 1,526.42 in transfer. The bill fell from 14,199.42 to 12,441.42. Renewal left 1,400 owed after the year. |

**What the AI goals measure.** The [knowledge workload](../../app/src/lib/campaign/ai-workload.ts) uses four keys and revisions. It tests access, replay, caching and latency. It does not test vector search quality. The [agent workers](../../app/src/lib/campaign/run-platform.ts) get a fixed token discount for a Redis connection, including on the first call. If that becomes a cache puzzle, charge the discount only on reuse of a committed copy.

One extra stress run uncovered a timing error worth fixing before making traffic denser. With two reads of the same key at 100 and 200 ms, the second got a cached answer at 260 ms. The first finished producing it at 480 ms. In the shipped workload repeats are about three seconds apart. Publish copies on completion and check the revision again if an edit intervened. The [cache helper](../../app/src/lib/game/resources/cache.ts) already has an availability time.

### How to make these harder with the pieces we have

**The hybrid migration.** In the original, simply widening the existing owned host from two to six cleared every target for 4.44 credits. I added one existing incident in memory. Host H1 goes offline from 10 to 14 seconds. No other traffic, goals or equipment changed between workloads.

| Placement | Timely web replies / 2,940 | Exports / 8 | Credits | Verdict |
|---|---:|---:|---:|---|
| H1 alone, width six | 1,118 | 0 | 4.44 | Miss |
| Original H1 plus a six-unit H2, automatic placement | 2,902 | 8 | 5.92 | Miss |
| Same two hosts, pin two web replicas to H2 | 2,940 | 8 | 5.92 | Pass |
| Pin three web replicas to H2 | 2,940 | 6 | 5.92 | Miss |

Make it a scheduled maintenance puzzle. Let the player see the third web replica occupy the bay that the last two export crates needed. This tests a known outage. If the lesson is surviving *either* host, run both failures before qualifying a design. The experiment does not establish that such a design fits this budget.

**The capacity plan.** Starting at the defaults, setting the rental minimum to zero and buying twelve small hosts passed all three goals unchanged. The first two runs cost 7,568 credits each. The third averaged 7,770.33. This is a valid win. Give the player a reason to revisit it, for example a short contract that ends before purchased hardware can pay for itself. Keep efficient alternative wins.

## What is actually reusable

| Layer | Keep | Porting work |
|---|---|---|
| Engine | [Brokers](../../app/src/lib/game/resources/broker.ts), [slots](../../app/src/lib/game/resources/workers.ts), [joins](../../app/src/lib/game/resources/workflow.ts), [access checks](../../app/src/lib/game/resources/policy.ts), [indexes](../../app/src/lib/game/resources/rows.ts), [logs](../../app/src/lib/game/resources/log.ts), [service lots](../../app/src/lib/game/resources/service-line.ts) | Keep admission, ordering, retry and contention on the existing clock. Bound receipt history. Retain exact per-key counts if grading contents. |
| Application | [Physical line](../../app/src/lib/pallet/works/line-core.ts), [upload status](../../app/src/lib/pallet/works/line-upload.ts), [media flow](../../app/src/lib/factory/media-application.ts), [stream processing](../../app/src/lib/game/stations/stream.ts) | Connect an earned result to the next order on the same run. The current adapters still interpret specialized operations like upload and view. Three independent replays would miss contention across a whole site. |
| Scenario and floor | [Cluster controls](../../app/src/lib/pallet/works/fleet-cluster.ts), [calendar receipts](../../app/src/lib/pallet/works/fleet-calendar.ts), [service pipeline](../../app/src/lib/campaign/calendar-service.ts) | Bind edits to a particular host and workload. The Junior code assumes the first workload, second host and a single forecast. Allow the file line and buffer choices. Show failed lots per forecast and include unpaid obligations. |

**First three ports in order.** Try One GPU down for the first-output milestone, Resume from the crash for multi-step identity, then the whole video site for shared contention. Reject a proposed new operation until two unrelated orders require it and existing parts demonstrably lose a customer-visible distinction. Avoid exposing every control at once.

## Other ranked exercises

The [desk](../../app/src/lib/factory/ScenarioDesk.svelte) uses [menu chapters](../../app/src/lib/campaign/chapters.ts). The [rank registry](../../app/src/lib/campaign/rank-chapters.ts) also contains 23 Senior and 37 Staff workloads outside that menu. [Standalone levels are disabled](../../app/src/lib/release.ts). I checked these separately for concepts and reran the repository's [recorded simulation comparisons](../../app/src/lib/campaign/__tests__/golden-outcomes.test.ts). All 60 have starter runs on both seeds. Five Stay online goals also have solved fixtures there. The other 55 were not individually solved for this review.

| Rank | Workloads by ID | Preserve when adapting |
|---|---|---|
| Senior | transit-alerts, ingress-failover, replica-routing, reader-failover, remote-commit, relay, archive, load-balancer-health, probe-timing, writer-recovery | Independent fault targets, health observations, freshness at read, writer authority and confirmed edits after recovery. |
| Senior | members-preview-policy, checkout-retries-identity, checkout-retries-match | Authorize hits. A duplicate key with a changed payload must conflict. Compare against the stored receipt before returning an old result. |
| Senior | kafka-lag, kafka-retention, kafka-offsets, kafka-replay, kafka-partition-key, cassandra-quorum, cassandra-availability, cassandra-partition-key, recent-activity, feed-fanout | Append and replay by partition with separate bookmarks. Count acknowledgements from distinct copies. Distinguish accepted from visible. |
| Staff | link-exchange, secondary-index, hot-partition, sharded-redirect, direct-key-lookup, index-consistency | Primary key versus secondary ordering, hot ownership, immediate lookup and correct ordered pages. |
| Staff | clickstream, reporting-mirror, click-buffer, shards, shards-cells, shards-threads, shards-log | Count every event by key after buffering. Keep the fast reply separate from the durable report. |
| Staff | kubernetes-capacity, kubernetes-labels, kubernetes-taints, kubernetes-cloud, kubernetes-recovery, kubernetes-rollout, pod-autoscaling | Placement eligibility, host supply, ready replicas and replacement windows. |
| Staff | backbone, backbone-sites, backbone-authority, backbone-crew, resolver-ttl, weighted-dns, health-telemetry, site-loss, service-ha | Address caches, independent links, reporting paths, probes and shared failure boundaries. |
| Staff | objects, objects-cache, objects-spool, objects-replica, objects-uploadsFirst, photo-wire, restore-backup, writer-failover | Protect staged writes. Keep a point-in-time copy independent of live replication. Check recovered contents and exclusive writer authority. |

## Reproduce the review

With the [study server](works.md) running, use the repository root. Both commands accept YARD_URL and print JSON without changing saves.

```sh
node tools/art/lunar/review-upper-kits.mjs
node tools/art/lunar/review-inference-kits.mjs
```

The [campaign comparison](../../tools/art/lunar/review-upper-kits.mjs) inventories both ranks and checks **28 goals × two designs × two seeds = 112 runs** before extra experiments. It uses [installed missions](../../app/src/lib/campaign/workshop-run.ts), the actual [construction demands](../../app/src/lib/campaign/infrastructure.ts) and the [calendar grading rule](../../app/src/lib/game/resources/portfolio.ts). Each run starts fresh, without additional warmup, and ends at its own deadline. Video runs last 20–30 seconds, infrastructure 18–30 seconds, AI 12–18 seconds and calendars 30–365 days. Fixed workloads may ignore the seed. The probes reproduce selected consequences. They do not establish equivalence of a complete port.

Separate automated browser sessions checked the desk, chapter openings and selected measurements including Video final review, Live sports, Hybrid migration and Capacity plan. On Live sports the failed summary still showed 100% served and zero shortage. The Overtime detail exposed 911.4 expired host-hours. Start a failed replay on the first expired lot in that forecast. These were automated reviews, with no human difficulty study or full manual clear of every chapter.
