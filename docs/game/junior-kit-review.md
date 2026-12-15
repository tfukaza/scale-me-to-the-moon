# Can Junior run on rocket parts?

**Yes. Keep the four request verbs and three objects. Let Junior change what a correct delivery means.** A tray of parts can arrive in any order. A stack of the last ten launches must arrive newest first. A crew tracking a long job needs the state that another process can actually read. The same request, *Read Receipt*, can fetch one job ticket or a numbered stack of events.

I would build **Shared render farm**, **The celebrity problem paired with Activity history**, then **Upload intake paired with Lost acknowledgement**. Those test three different questions. Can the player see work competing for slots? Can they produce the exact requested records? Can they explain what survived a failure? The last eight Junior chapters should let the player place and rent the machines that handle the same orders.

[New Grad kit design](new-grad-kits.md) · [Earlier Junior boards and measurements](works-results.md#junior) · [Original lessons](construction-junior.md) · [Rerun this review](../../tools/art/lunar/review-junior-kits.mjs)

## What the evidence covers

All **25 visible Junior chapters and 52 goals** have earlier Pallet Works boards. The [kit catalog](../../app/src/lib/pallet/works/catalog.ts) currently contains only New Grad. I ran the following experiments in memory on the study build at `58d0580`. They leave campaign progress, the older boards and the kit course unchanged.

| Transfer to the new mechanics | Chapters | Goals | What was tested |
|---|---:|---:|---|
| Physical orders on the existing request path | 6 | 14 | Reused actual New Grad stock and replacement parts. All 327 layouts preserved each earlier score. Two goals still accepted an empty update in a separate fault test. |
| Physical jobs on the worker line | 1 | 3 | All 108 layouts preserved their scores with job labels neutralized and work determined by actual part count. |
| Publication IDs in a package | 1 | 2 | Compiled audience filters into source lists. Revision keys preserved the scores of all 300 layouts. The current tray display cannot express the whole answer. |
| Other data, queue and ownership puzzles | 9 | 20 | Reviewed winning and losing earlier builds and the actual records, incident or ordering constraint each would need. |
| Host placement and capacity planning | 8 | 13 | Replayed the placement and billing decisions. Keep these resources in the world even when traffic is represented by packages. |

That is **735 goal and layout combinations on two seeds** with matched values for every graded measurement. This comparison is against the earlier study. It cannot detect a lesson that had already gone missing there. The examples below include checks against the original campaign. No Junior kit levels were installed by this review.

## Three playable ideas to try first

### 1. Which worker can take this pallet?

[Shared render farm](http://127.0.0.1:5197/preview/pallet-works?chapter=render-farm&goal=3) is the strongest first port. Give RabbitMQ a lane for one cone and a lane for a full kit. The worker spends 500 ms per piece. A twelve-piece kit holds the slot for six seconds. Show repeated parts as stacks with a quantity. The count determines service time and the first shape determines the lane. The player reserves slots, chooses which idle workers may help the other queue, and decides whether another worker is worth its lease.

In the early rush, reserving two of three slots for previews met the preview promise but left **3 of 4 finals** on time. A fourth slot, one reservation and help from idle final workers delivered all four at **$35/hr**. In the converted simulation, removing just one piece from a final saved 500 ms and failed every goal's reference build. A shorter job still owes the entire package. The [worker line](../../app/src/lib/pallet/works/line-jobs.ts) and [order check](../../app/src/lib/pallet/works/line-effects.ts) already support this.

**What a CPU buys.** In the [Node.js lab](http://127.0.0.1:5197/preview/pallet-works?mode=kits&chapter=night&goal=1&extra=1), a socket reserves a worker for a specific operation. I sent four simultaneous package orders at 0, 320 and 620 ms through the live-host router. Each used 32 ms of CPU and 16 ms of fiber travel with an 80 ms deadline. These are altered lab loads with identical local records, instant failure detection and no shared database.

| Assemblers on A + B | Healthy | A down | B down |
|---|---:|---:|---:|
| 2 + 0 | 4/4 | 0/4 | 4/4 |
| 1 + 1 | 4/4 | 2/4 | 2/4 |
| 2 + 1 | 4/4 | 2/4 | 4/4 |
| 2 + 2 | 4/4 | 4/4 | 4/4 |

Two workers finish the healthy burst at 48, 48, 80 and 80 ms in either arrangement. In the third row, combining outages would report 75% service while the worse incident served only 50%. Start the replay at the first missed pallet in the worse incident.

I then changed only the order mix. With two searches and two assemblies per burst, **4 of 729** arrangements pass, all with a Filter and an Assembler on each host. With one search and three assemblies **0 of 729** pass. The last assembly returns at 112 ms while the Filter has been free since its first task. The two-slot ceiling makes that workload impossible. Keep dedicated slots for the placement lesson. For shared work, let players fit a compatible second queue or expand the platform. Make compatibility explicit. An idle Filter cannot assemble a rocket by default.

### 2. Which ten launches belong in this box?

In [The celebrity problem](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity&goal=2), a crew asks for the ten newest launch receipts across subscribed workshops. Eight shops serve 16 crews each. One serves 256. Let players place a fan-out filter on publication, clone a saved stack on read, fetch selected originals and merge by publication ID. Expose audience size as a stamp. Splitting by shape alone would require a new recipe every time a workshop grew.

The second goal has 48 reads. Pulling everything on read got 25% current in time. Copying everything reached 33.33% with 215 writes and 73 pending. Copying for small audiences and pulling the large source reached 100% with 32 writes, a slowest update of 330 ms and nothing pending.

Then I kept the hybrid route fixed and changed the storage key. **Both runs scored 100% against their own expected output.** Checking each reply against the original order exposed the difference.

| Storage rule | Last reply in delivery order | Correct pages |
|---|---|---:|
| Replace the prior part from the same source | 10, 12, 3, 4, 5, 6, 7, 8, 11 | 0/48 |
| Retain each distinct publication | 12, 11, 10, 9, 8, 7, 6, 5, 4, 3 | 48/48 |

The first reply loses #9. Reversing the correct ten IDs also passes the [unordered parts check](../../app/src/lib/game/resources/order.ts) but fails the [ordered page check](../../app/src/lib/game/resources/packing-slip.ts). Keep both. Give customers an independent packing requirement. Keep the expected answer out of the incoming pallet and the player's storage configuration. A numbered receipt stack can hold several records for one shape without needing more part types.

The [store and merge](../../app/src/lib/game/resources/package-store.ts) already support both key rules. The [projection](../../app/src/lib/game/resources/feed-projection.ts) currently uses the selected rule for the requested and delivered lists, and the [kit readout](../../app/src/lib/pallet/works/line-feed.ts) shows one result per source. Those are the two places to separate before exposing that choice. Use the same ordered merge for a history page crossing a month and a manufacturer's launches split across servers.

### 3. How can the crew tell a job finished?

In [Four judges](http://127.0.0.1:5197/preview/pallet-works?chapter=upload-intake&goal=2), eight packages arrive. Each has four observers. Return an ID once its Queued row is readable and the work is handed off. Let a worker update the same PostgreSQL receipt as the job runs. Each empty status pallet uses **Read Receipt** with that ID and competes for Node.js capacity. The outgoing reply shows the committed value captured at lookup.

| Worker writes progress | Poll interval | Working IDs in 500 ms | Ready by 8 s | All judges saw Done in 600 ms |
|---|---:|---:|---:|---:|
| No | 100 ms | 4/8 | 7/8 | 0/8 |
| No | 500 ms | 8/8 | 8/8 | 0/8 |
| Yes | 500 ms | 8/8 | 8/8 | 8/8 |
| Yes | 1 s | 8/8 | 8/8 | 3/8 |

Use the [existing status service](../../app/src/lib/game/upload-service.ts). Let players inspect a finished package beside a stale Queued receipt and the last copy a client received. Keep these three observations distinct. In Lost acknowledgement, reuse the job stamp for a different promise. Recording the order ID and applying its credit must succeed together. A RabbitMQ ACK merely tells the broker when to stop trying.

## Where each chapter fits

The links below open the **earlier** study. The corresponding original route is `/workshops/junior/<chapter>` using the same chapter ID. Numbers in the second column give the **fewest settings changed from that goal's starter** at seed 7143, in goal order. Bold means every winning build from the immediately preceding goal fails here. Settings can interact or have several equivalent positions. A count measures the size of an edit, not how hard it is to discover.

### Delivery, records and workers

| Chapter | Edits | What to build and what to watch |
|---|---|---|
| 1 · [App outages](http://127.0.0.1:5197/preview/pallet-works?chapter=app-outages) | 1, 2 | Send the same empty pallets through each outage. The worst wave rose from 0/5 to 5/5, then 2/12 to 12/12 in the rush. Keep the shared PostgreSQL bottleneck and restore the original choice of more small hosts versus fewer large ones. A successful 78 ms receipt from the other wave obscured the first failure on mobile. |
| 2 · [Breaking news](http://127.0.0.1:5197/preview/pallet-works?chapter=breaking-news) | 1, 1, 2 | A replacement kit needs a committed local copy, remote apply and a confirmation. Distinguish refusal from timeout after commit. Two builds delivered 3/3 in time, but one left overlapping writer leases. Fence the old writer and check the saved contents too. |
| 3 · [Size the request path](http://127.0.0.1:5197/preview/pallet-works?chapter=request-path) | 2, 1, **3** | Keep the sender buffer, serialization, Node.js rack and CPU slots separate. Eight of eight can pass without a rack using a slower adapter and four workers. The current explanation still credits the rack. Restore the original burst in the last goal and recalibrate the budget. |
| 4 · [Shared render farm](http://127.0.0.1:5197/preview/pallet-works?chapter=render-farm) | 1, 1, 1 | Route by first part, reserve workers and give idle workers a second queue. Move the burst earlier so the player can see a six-second job still holding a borrowed slot. |
| 5 · [Upload intake](http://127.0.0.1:5197/preview/pallet-works?chapter=upload-intake) | 1, 2, 2 | Store the ticket separately from the package. Allow streaming chunks to reduce peak memory from 34 to 8 MiB. Interrupt after 6 MiB and require abandoned pieces to be removed before accepting a clean run. |
| 6 · [Lost acknowledgement](http://127.0.0.1:5197/preview/pallet-works?chapter=receipts) | 2, 1 | Press an order stamp onto the credit and receipt in one transaction. A buyer stamp suppresses two legitimate orders. Accept different retry schedules that settle all six and isolate the damaged job. |
| 7 · [Index updates](http://127.0.0.1:5197/preview/pallet-works?chapter=indexes) | 1, 2 | Keep an append-only receipt roll, a reader bookmark and the revision on the indexed part. Starting at the tail misses an update. Replay without a version check writes twice. |
| 8 · [Auction Night](http://127.0.0.1:5197/preview/pallet-works?chapter=auction-night) | 1, 4 | Sort bids by lot. Check the bell at commit and evict the old price. Without invalidation only 36 of 120 spectator copies were current. Restore the full original spectator window and post-bell attempt. |
| 9 · [Midnight Drop](http://127.0.0.1:5197/preview/pallet-works?chapter=midnight-drop) | 2, 2 | Change broad demand to repeated requests for a few kits. Keeping copies used one origin read but served ten stale replies. Invalidating used two reads and got 21/21 correct. Preserve the original app budget as well. |
| 10 · [Activity history](http://127.0.0.1:5197/preview/pallet-works?chapter=history-store) | 1, 1, 2 | Group launch receipts by crew and month. The largest stack shrinks from 365 to 30. A 22 ms read returned just 5/10 records. Continue into the previous month to complete the page. |
| 11 · [People you may know](http://127.0.0.1:5197/preview/pallet-works?chapter=people) | 1, **2**, 1 | Follow two links between blueprints, group by destination and count distinct intermediate stamps. Moving the desired match behind a hub's first eight edges flipped 3/3 to 0/3 at the same cost. Use that as a warning about recall. |
| 12 · [The hash ring](http://127.0.0.1:5197/preview/pallet-works?chapter=hash-ring) | 1, 1, 1 | Move ownership markers before copying records. Moving 89 instead of 188 keys left a spread of 141 instead of 53. During the live switch, 99.96% timely still hid one wrong reply and a missing version. |
| 13 · [Growing pains](http://127.0.0.1:5197/preview/pallet-works?chapter=growing-pains) | 3 | Start with a working ring schedule. On the new fleet, replay at 3 s was too early and left one wrong read. Moving only replay to 6 s fixed it. Keep a visible record of the last edit, the verification result and which owner serves traffic. |
| 14 · [The viral link](http://127.0.0.1:5197/preview/pallet-works?chapter=viral-link) | 1, 2 | **Largest lost query.** Eight independent saves rose from 2/8 to 8/8 when split. The [original](scripts/viral-link.md) also updates a creator index. Give each blueprint a manufacturer and ask for its latest ten launches. Charge all four bucket reads, merge them, and grade publishes, individual lookups and history separately. |
| 15 · [The marketplace](http://127.0.0.1:5197/preview/pallet-works?chapter=marketplace) | 4 | Route by lookup shape. Bundle the order and its related write in one PostgreSQL transaction. At the same $32 lease, separate writes left one partial checkout at 79/80. Atomic writes reached 80/80. |
| 16 · [The celebrity problem](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity) | 2, **3** | Clone a saved list and fetch other workshops independently. Check the ordered IDs. Grow a 16-crew workshop to 32 so apparently equivalent thresholds diverge. The previous hybrid fell to 85.71% in the rematch. |
| 17 · [On call](http://127.0.0.1:5197/preview/pallet-works?chapter=on-call) | 1, **2** | Send the same ten orders. Let the player follow the wait from Node.js to PostgreSQL. Saturday's 3/10 became 10/10 by moving capacity from CPU to disk. Preserve both queues. |

### Where the machines live

Keep the player on the factory floor. A host can hold Pods, several hosts can share power, and a volume can have a mounting zone. The [cluster](../../app/src/lib/pallet/works/fleet-cluster.ts) and [calendar](../../app/src/lib/pallet/works/fleet-calendar.ts) already charge for these decisions. Mark when a server is requested, available, and ready to serve. A rental receipt is useful evidence. It never has to be a new client request.

| Chapter | Edits | What to build and what to watch |
|---|---|---|
| 18 · [The shared machine](http://127.0.0.1:5197/preview/pallet-works?chapter=shared-machine) | 1, **2** | A larger Pod cut first completion from 11,004 to 6,004 ms. Ten small Pods finished ten jobs while a single large Pod finished three at the same 6.20 credits. Preserve single-job speed separately from parallelism. |
| 19 · [Keep three running](http://127.0.0.1:5197/preview/pallet-works?chapter=keep-three) | 1, 1 | Move one host from power zone A to B. With the same three Pods and 2.64 credits, timely service rose from 30.67% to 97.16% under zone failure. |
| 20 · [Where did the data go?](http://127.0.0.1:5197/preview/pallet-works?chapter=recover-data) | 1, 1 | Track a crate through a process crash and Pod replacement. Under host loss the persistent volume in A could restore one row on a spare in A and zero on the spare in B. Show the disk's identity and mount restriction. |
| 21 · [Opening night](http://127.0.0.1:5197/preview/pallet-works?chapter=opening-night) | 2, **1** | Schedule a host for the known sale, then face an unexpected encore. Reactive scaling raised the second result from 30.64% to 78.54%. Display pending Pods until usable. |
| 22 · [Room to grow](http://127.0.0.1:5197/preview/pallet-works?chapter=room-to-grow) | 2 | A rental arrives after six hours. A Pod takes one more. Six hours' notice still passed at 99.24%, with an hour short. Seven reached 100%. Let the player see what they paid to recover. |
| 23 · [The second rush](http://127.0.0.1:5197/preview/pallet-works?chapter=second-rush) | 2 | Keep hosts through a lull or release them. In a matched comparison, 24 and 48 hours both delivered 99.25%. The longer hold cost 40 more credits and broke budget. |
| 24 · [Buy or rent?](http://127.0.0.1:5197/preview/pallet-works?chapter=buy-or-rent) | 1, **2** | Release rentals quickly in a short run. Over a quarter, covering four hosts cut the bill from 2,880 to 1,800 credits at the same 99.84% service. Keep delivery delays and idle contract hours. |
| 25 · [The hosting bill](http://127.0.0.1:5197/preview/pallet-works?chapter=hosting-bill) | 4 | Separate accepted orders from finished batches. Moving the worker share from 50% to 60% raised published work from 92.07% to 98.76% at the same bill. Preserve the hourly ledger alongside the work queue. |

## What to preserve before building

**Give a player a reason to change a working design.** Across 18,966 combinations of goal and settings in the earlier study at seed 7143, 27 of 52 starters could be fixed by changing one setting. A single arrangement can clear every goal in 13 of the 20 multi-goal chapters. That can reward foresight. It also means a guessed setting may bypass a lesson. In the seven bold transitions, try the old build automatically and let the player inspect the first changed outcome before the debrief. On call and Celebrity are particularly good transfer tests.

**Keep the demand when teaching a budget tradeoff.** In [Grant renewal](../../app/src/lib/campaign/packet-scripts.ts), the original exercise keeps the burst. The earlier study spreads eight arrivals 15 ms apart. Four of 27 layouts pass there. Restoring simultaneous arrivals alone makes 12 credits impossible, with 6/8 timely at best. Thirteen allows one solution. Fifteen allows two, one with waiting space and another with more workers. Use 15 as a starting point for the study's timing model and retest when the separate send buffer returns.

**Grade the parcel independently of the machinery.** In the request-path transfer, I removed all parts from the first update while keeping the version stamp and arrival time. Breaking news 1 and 2 still cleared with an incomplete slip because those goals measure synchronized confirmations, refusals and timeouts. Goal 3 caught it. For a port, require every confirmed edit to preserve its requested contents at the promised sites. Rejected edits must leave no effect. A timeout can leave a committed edit. This was an injected test, not a move available to players on the earlier board.

**Keep a live handoff distinguishable from an ordinary copy.** For the ring comparison, start copying at 1 s with 12 records per tick and per-owner markers. Check at 14 s and switch at 16 s. Replaying at 3 s passed on the ring but failed in Growing pains on both seeds. Replaying at 6 s passed both. A successful copy animation alone cannot establish safe ownership.

### Implementation boundary

- The **scenario** supplies stock, membership, requests, incidents and the customer's promise. A lookup can specify a key, a filter or a requested count. It must never specify the right destination or contain the expected answer.
- The **application** connects the familiar operations. Route or filter on a stamp, clone, join matching records, group or merge a numbered stack, and write a package or receipt. Keep the filter for copying on write independent of the filter for fetching on read. The first additions to expose are ordered merges with a limit and a transaction boundary for related writes.
- The **shared engine** owns elapsed time, queue service, commit visibility, replay, capacity, leases, zones and billing. Reuse the [record queries](../../app/src/lib/pallet/works/records-queries.ts), [worker effects](../../app/src/lib/pallet/works/line-effects.ts), [migration](../../app/src/lib/pallet/works/fleet-growth.ts) and existing resource models. A Node.js socket buys a dedicated worker in the study. Putting a receipt on that worker does not make the receipt durable.

For the first human playtest, ask the player to point to the next late pallet, the missing launch ID and the last state a judge can see. Then show a different workload using the same controls. The test of learning is whether the player predicts the failure and changes a relevant part without being told the pattern's name.

## Reproduction and limits

Use the study worktree's Vite server. The chapter links assume port 5197. The scripts take `YARD_URL` if the port differs.

```sh
node tools/art/lunar/review-junior-kits.mjs
node tools/art/lunar/verify-works.mjs
(cd app && npx vitest run --maxWorkers=4)
```

The [audit](../../tools/art/lunar/review-junior-kits.mjs) reports the [visible catalog](../../app/src/lib/campaign/chapters.ts) in order, checks both failed starters and passing fixtures at seeds 7143 and 4919, repeats passing scores, and tries every displayed setting combination at 7143 for the edit counts. It intersects winning settings only across identical menus. A layout is a vector of settings. Symmetric and behaviorally equivalent layouts count separately. Each run uses the card's full schedule and deadline. The JSON includes durations and check names. Some workloads have fixed schedules.

Three independent reviews covered touch interaction, data and worker lessons, and infrastructure. I checked entry from Scenarios → Junior into App outages by keyboard. The [browser run](../../tools/art/lunar/verify-works.mjs) replayed failing and passing designs for all 88 earlier goals at widths 1280 and 390, including all 52 Junior goals. A separate touch pass played 16 Junior goals and checked pause, resume, undo, keyboard and reload in Breaking news. The application suite passed 2,611 tests including original campaign outcomes, engine boundaries and simulation profiles.

The cargo conversions, damaged parcels, changed bursts and CPU mixes are simulator experiments. The active campaign was checked against its scripts and automated tests, with selected browser visits. This review did not manually replay every original workshop, measure human enjoyment or validate a new Junior interface. The four hidden chapters and standalone archived levels are excluded.
