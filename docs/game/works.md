# Pallet Works

[Play the v0.3 campaign](http://127.0.0.1:5197/campaign) · [Campaign and controls](flight-workshop.md)

The following practice boards preserve the earlier comparisons.

[Play the 19 New Grad kit levels](http://127.0.0.1:5197/preview/pallet-works?mode=kits) · [Level review](new-grad-kits.md) · [36 measured goals](new-grad-kit-results.md)

[Play all 44 chapters](http://127.0.0.1:5197/preview/pallet-works) · [Watch 27 seconds of playback](recordings/works.mp4) · [Compare all 88 goals](works-results.md) · [Original and new versions side by side](construction-coverage.md)

**Keep one physical vocabulary, with a few different kinds of machine behind it.** A customer carries a tray, a copy fills a shelf, a queue holds real work and a receipt ties a decision to its consequence. The same gestures transferred to all 19 New Grad chapters (36 goals) and 25 Junior chapters (52 goals) in the study menu. The original campaign, hidden exercises, saves and advanced ranks stay separate.

The critical difference came from **what survives after the box moves on**. A queue ACK can erase the only remaining copy of a job. A receipt in a volatile worker can vanish with it. A durable order key can prevent the same purchase being charged twice. A retained sequence of state changes can answer a different question from a single status row. CRUD can express those records. Players still need control over placement, ownership, order, deadlines and recovery.

[Open the rocket kit experiment](rocket-kits.md) for a close-up of the saved box and its delivery, plus an assembly press for matching two records.

[Try Cron jobs](http://127.0.0.1:5197/preview/pallet-works?chapter=cron-jobs) to build timed read parcels on two terminals. The [three-goal study](scripts/cron-jobs.md) compares blueprint refreshes with polling job receipts and shows when eliminating a queue can hurt a customer.

[Senior and Staff transfer review](senior-staff-kit-review.md) covers all 28 visible goals, including a kit replay of the GPU outage and a placement rematch using an existing host failure. The original review predates their integration into the v0.3 campaign.

## Start with three comparisons

1. [Catalog launch, goal 2](http://127.0.0.1:5197/preview/pallet-works?chapter=catalog&goal=2). Press **Finish** then **Trace wait**. Look for pallet 20. Change the pool in Node.js, finish and trace again. Both designs can serve all 20 shoppers. Where did the 108 ms wait go?
2. [The reading list](http://127.0.0.1:5197/preview/pallet-works?chapter=reading-list). Run the quiet desk and take the same build into breakfast. Then try [Landing day](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity&goal=2). Before running, point to who will do the work for a publisher with 256 followers. Look at both the author scan and the queue.
3. [Four judges](http://127.0.0.1:5197/preview/pallet-works?chapter=upload-intake&goal=2). Hand out IDs and watch the workers finish. Which IDs were usable on the first poll? For a close-up of the difference between the stored status and what a client knows, play [the claim ticket](http://127.0.0.1:5197/preview/pallet-yard?level=8&shift=2).

Tap a machine marked + to fit a part. Drag between matching sockets to connect or remove fiber. The same connection can be changed by tapping a part. **Receipts** jumps to a specific event. **Try prior build** is available after visiting a previous goal with the same sockets. Replays and undo use the same demand. Refreshing clears this practice session. When the preview server is stopped, run `npm run dev -- --host 127.0.0.1 --port 5197 --strictPort` from the study worktree's `app` folder.

## What should a port preserve?

Each early chapter gets its own experiment for each live goal. A player should be able to recreate a reasonable mistake, see why it hurts a customer, change a machine and try again. Matched demand makes the comparison meaningful. We can shrink a crowd or move the clock forward on a replay. We cannot replace a race with a checkbox that grades a strategy name.

## Ownership before construction

* **Engine.** Keep Engine, service reservations, ConnectionPool, cache, RowStore, broker, clocks for hosts and calendar, and migration resources. A link uses the same four simulated milliseconds whatever the screen layout. Data transfer, service, waiting and delayed replication can cost extra. Reuse the same queue and service costs on unrelated records.
* **Application.** A machine socket takes one typed position. A profile maps the installed positions to routing, storage access, retry, scheduling or provisioning operations. Every line emits the same ordered event slips and measured checks. A read pallet can be empty, a write carries a carton and a receipt is evidence of an event. Retaining a history in the database is a separate design decision.
* **Scenario.** Supply customers, records, workload, faults, capacities on offer, starting pins, deadlines and checks separately. For the web line, replay application loss for either copy, contention on catalog and product bursts, stale copies of posters and prices, and recovery of confirmed edits. Play the eight earlier Yard studies for slower close-ups. Keep the original exercise alongside for numeric comparison.
* **Floor.** Play the measured slips with the shell loop. Use the orthographic crane, Node.js spindle, RabbitMQ, Celery press, PostgreSQL lift and cache claw on one deck. A socket belongs to a pad. Move a part into that machine or change one setting in place, replay a stop and read its receipt. Offer a complete list of targets on demand. Leave campaign saves and the original app routes alone.

## How the lessons fit

| Application operations | Chapters | Goals | Where this version draws the line |
|---|---:|---:|---|
| [Routing, service, caches and replication](../../app/src/lib/pallet/works/path.ts) | 13 | 26 | Simulated links, processors, pool, shelves and failover. Bounded batches replace open-ended traffic. |
| [Rows, indexes, locks, access and relationships](works-records.md) | 13 | 27 | Fixed data examples and explicit query costs. No optimizer. |
| [Delivery, background jobs, uploads and feeds](works-line.md) | 8 | 18 | Typed operations invoke the existing broker and services. Large fan-outs sample the visible transfers. |
| [Placement, provisioning, cost and migration](works-fleet.md) | 10 | 17 | Actual infrastructure, rental and migration runs. The player schedules commands before playback. Daily receipts summarize hourly accounting. |

The [menu](../../app/src/lib/pallet/works/catalog.ts) follows the live syllabus, including the introductory web server. The [shared fittings](../../app/src/lib/pallet/works/fitting.ts) map each part to typed settings. The [player](../../app/src/lib/pallet/works/playback.ts) consumes one receipt format. Example passing builds live in tests. There is no success check against those builds. The original bench remains a useful control for numeric and story details. Use the earlier [operation graph](backend-construction-study.md) to compare fine-grained programming with changing a few mechanisms directly.

### The web line

[PacketLine](../../app/src/lib/game/resources/packet-line.ts) schedules a request, reserves capacity and records its outcome. Updates change a shelf at commit. A read uses the version visible when storage serves it. A pool bounds concurrency and moves waiting elsewhere. The same route handles a catalog burst and a flash sale. A lagged replica, a local cache and a second owner make different promises about the same carton.

| Try these chapters together | What should transfer |
|---|---|
| First server · Guestbook · Catalog | A reply can fail after commit. An embedded record can avoid a remote hop. Adding query lanes and limiting the pool solve different forms of contention. |
| Morning edition · Festival poster · Blog | Give the public a fast copy and still serve a fresh edit to its author. Test a warmed cache, an invalidation and A, B, A, C, A with two slots. |
| Sharding · Viral link · Midnight drop | Parallel owners help different keys. The same key still goes to one owner. Twenty distinct cold lookups offer very little reuse. |
| Request path · On call | A faster port can reveal a CPU queue. A rack helps a burst. Saturday moves the bottleneck from app to disk without changing the lease ceiling. |
| Application outages · Breaking news | Survive either app disappearing, then examine a partition, confirmation loss and takeover after a writer dies. A timeout can follow a local commit. |

### Decisions that needed the strongest tests

| Experiment | Observed consequence |
|---|---|
| Same lease, one long file or ten short ones | With 6.20 credits, changing the size of one worker cuts the single-file run from 11,004 to 6,004 ms. Changing parallelism lifts the batch from 3 to 10 completions. |
| Provision in advance | Six hours before a day-four opening leaves an hour of shortage. Seven hours covers it. Ordering the right quantity does not ensure it is ready. |
| Read after write | In Morning edition the public replica can carry the burst. Under normal lag the editor can receive the old article. A faster replica also passes when it really has caught up. |
| A hot key during new writes | Seven separate publishes overlap a correction and its readers. Splitting keys or adding disk lanes can both work with invalidation, at 14 credits. Doing both overspends. |
| What was paid for? | In Marketplace, two designs return 80 correct results. One rents 44 dollars an hour of equipment and the other 32. Comparison now highlights the failed lease on the successful retry. |
| Closing bell and spectators | Checking a bid as it starts can accept an edit after close. Separately, serving 120 current prices takes 120 database reads directly or six with invalidation. Keeping the first three cached prices returns just 36 current answers. |
| Quiet reader, breakfast rush, famous author | Applying every update leaves 239 pending in the quiet celebrity run. On landing day the on-demand baseline serves 25% in time. A mixed design serves 100% with 32 inserts. Missing a source or returning an old copy still fails. |
| Polling and receipts | Upload intake separates prompt ID, durable state, completed preview, last client observation and abandoned bytes. The retry exercise checks one credit per real purchase even when the same attempt returns. |

## What I would keep

The best moment was following a single pallet through a change. In the [pool comparison](construction-images/works-pool.png), connections fall from 20 to four. The last pallet still waits for 108 ms. The player can see which machine now absorbs that wait. Preserve that experiment even if the surrounding interface changes.

The [dispatch wheel on a phone](construction-images/works-dispatch.png) also earns its space. Turning three switches gives the same two workers different behavior under contention. Always preferring urgent jobs delivers 10 urgent and two routine on time. Two urgent turns and a routine turn deliver seven and five. The player can predict the next pickup without having to memorize a scheduling algorithm's name.

The weakest transfers are placement and long calendar runs. A month of idle leases is hard to infer from a handful of moving boxes. A compact time strip and a physical delivery queue for purchased servers merit a separate study. For a first human playtest, withhold the debrief until the player predicts the next workload. Record the prediction, attempts and the pallet or receipt used to explain the result. Compare against the original bench with the board order reversed for another participant.

## What remains unproven

The ports are compressed practice versions. Pads, routine wiring, fault times and available choices are prepared. The board supports two to five pads. Several parts choose a high-level policy. This demonstrates that the same gestures and event record work across the curriculum. It does not establish that one minimal instruction set can replace every service implementation. The existing services still supply upload, feed, placement and billing semantics. A daily ledger entry or sampled delivery is not a literal depiction of every operation. A shape identifies a small family of records. Use the receipt to distinguish individual keys.

Separate agents played the prototype and reviewed the teaching examples and art. Automated sweeps verify reachability and examples of failure. No independent human learning or enjoyment study has been run. Keep campaign progress and interview practice on the original routes. See [playtest notes](pallet-playtests.md#pallet-works--14-december) for the checks and remaining visual issues.
