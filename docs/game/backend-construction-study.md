# Can players build the application?

[Play all 44 chapters](http://127.0.0.1:5197/preview/pallet-works) · [Watch the 27-second comparison](recordings/works.mp4) · [Read the port study](works.md)

[Play Pallet Yard](http://127.0.0.1:5197/preview/pallet-yard) · [Watch the machines](recordings/machines.mp4) · [Physical prototype and playtest findings](pallet-playtests.md)

**Recommendation — keep the whole backend visible, then let players open a machine and change the few operations responsible for its behavior.** A designer should be able to change a puzzle by changing the records, relationships, demand, deadlines and failures. A player should be able to explain a win by following one record and then predicting what happens to a thousand.

[Play the isolated lab](http://127.0.0.1:5197/preview/backend-construction) · [All chapters and port status](construction-coverage.md) · [New Grad teaching audit](construction-grad.md) · [Junior teaching audit](construction-junior.md) · [Runs and screenshots](construction-evaluation.md)

## The strongest result

One copy rule gives opposite incentives in successive puzzles. A newsroom has eight small desks. With one reader per wave, an implementation that builds each list as requested meets the deadline without maintaining copies. Give the same desks eight simultaneous readers and it serves just 25% on time. Preparing inboxes fixes that. Add a large wire service and those inboxes start falling behind.

The player can discover the boundary by sending one publication to the worker and watching its destination count. They can also build a perfectly reasonable broken system. A filter prevents large deliveries, but the query still reads only inboxes. Latency looks excellent and stories disappear. That particular failure is worth designing around. It reveals why two decisions have to agree.

In the other puzzle, the player can reuse the same **By ID** insert that previously dropped copies for different readers. Here two attempts really should share one receipt. Two purchases by the same person should not. A record's identity depends on what promise it represents. This is the bridge from a toy machine to a system design interview.

[The second purchase](http://127.0.0.1:5197/preview/pallet-yard?level=7) puts that decision on the floor. At 533 ms RabbitMQ still holds a circle that PostgreSQL already printed. Changing only the stamp die makes the retry print another circle, block a legitimate sale or recognize its own receipt. The [22-second comparison](recordings/receipts.mp4) shows all three. This is a useful test for future modules. Can a player see which work survives the failure and predict what happens next?

[The claim ticket](http://127.0.0.1:5197/preview/pallet-yard?level=8) gives the same piece of paper another purpose. Keep the package with the worker. Let a customer carry a claim check and let PostgreSQL file receipts for state changes. In the [late shift](http://127.0.0.1:5197/preview/pallet-yard?level=8&shift=2), two designs return identical answers to five polls. One leaves two final rows. The other leaves six receipts, including a 19 ms Queued state the customer never saw. [Watch the two racks](recordings/status.mp4) and [inspect the evidence](pallet-playtests.md#the-claim-ticket-and-the-late-shift--14-december).

**Give paper a consistent meaning.** A mark identifies an object across machines. An attached ticket can travel on a request. A filed receipt records an acknowledged change and its writer. Choose which changes deserve paper. A slip per network hop would crowd the floor and obscure the difference between asking a question and committing a change. A player should be able to point to the package, the last stored fact and the last fact the customer learned independently.

## How far does it go?

The isolated chapter desk runs the original models. **Pallet Works covers the same 44 early chapters and 88 goals with physical adaptations.** The new floor combines four families of machine operations. It keeps the earlier experiments available for comparison. The worker graph models six workloads across three chapters. Pallet Yard has eight slower physical levels, with two shifts in the eighth. The counts overlap. This study leaves the released campaign and saves intact.

| Design estimate | New Grad | Junior | Interpretation |
|---|---:|---:|---|
| Direct | 5 | 3 | A familiar machine and its ports already express the main decision. |
| Compose | 12 | 7 | Combine reusable operations, including existing capabilities outside this prototype. |
| Missing | 2 | 7 | Expose an additional mechanism or data shape before claiming transfer. |
| Specialized | 0 | 8 | Host placement, failure domains, schedules and purchasing need their own controls. |
| Total | 19 | 25 | The independent reviews cover every playable early-rank chapter. |

The estimates above describe the small worker graph before the port. The [matrix](construction-coverage.md) now links every adaptation and its control. Each has [a verified failure and win](works-results.md). Agent reviews and repeatable simulations identify counterexamples. Human testing is still needed to tell whether players enjoy the puzzles and transfer those lessons.

## Why CRUD runs out

CRUD describes changes inside a store. Consider two designs that both create the identical six ledger rows. One acknowledges a message before storage. The other acknowledges after commit. Both work on a quiet day. Only the second can recover the first simulated crash. Even that design can apply a credit twice without a stable unique key. The interesting decision lives in the ordering of effects across machines.

| Question | Smallest useful player action | Who owns the mechanism |
|---|---|---|
| Which data belongs together? | Pick a key or pair of fields. Follow a relationship in either direction. | Record schema and indexed store |
| When should work happen? | Place a read on the visit path or send a copy on the write path. | Request graph and broker |
| What is safe to repeat? | Place an insert under a unique key, then confirm delivery. | Store commit and queue |
| Which past facts must survive? | Replace the card for one key or file a receipt for each change. | Indexed records and retention |
| Which version may a reader observe? | Cable the writer to a replica and route one class of readers separately. | Replication and read routing |
| Will two machines help? | Split independent jobs or give one job a larger slot. | Scheduler, worker capacity and service time |
| Will capacity arrive in time? | Order or start hosts before a wave and observe readiness. | Host lifecycle and calendar accounting |

Making everything a generic Create or Update would move the interesting semantics into hidden request handlers. At the other extreme, arbitrary loops, arithmetic and conditionals would put the player in charge of writing a program. Use bounded, forward connections. Let a queue own redelivery and a database own atomicity. A player can arrange the guarantee and observe its consequences without implementing a transaction manager.

### Records and operations

| Schema strategy | Benefit | Failure to watch for |
|---|---|---|
| One fixed row | A newcomer can read every package immediately. | A group field changes meaning silently. Relationships and versioned copies become hard to distinguish. |
| Small family of shapes | Keep identity, destination and value legible. Show the extra fields only when relevant. | Requires deliberate field names and units. |
| Arbitrary schemas | Can represent product variation, composite access and changing records. | Schema editing takes time away from architecture. |

Choose a small family. Start with **event** (ID, group, value, target and validity), **relationship** (group and destination) and **stored copy** (unique key, destination and source ID). Those three exist in the trial. Add revision and effective time when teaching stale copies or leases. Keep a job's attempt count and retry time on the delivery envelope. A second attempt should not silently become a new purchase. Let a player inspect a package without relying on color.

The trial palette has 13 context-specific tiles spanning expansion, filtering, reading, enqueueing, inserting and acknowledging. The two expansion directions follow the same membership relation. Four inserts differ by key. Try collapsing those into one insert with visible key sockets. Keep both read sources explicit. The player needs to see an omitted source and a duplicate read. For the next prototype, expose the built-in ordered merge as a reusable component on both activity history and reading lists. Introduce conditional update and expiry together for Last seat and Auction Night. A deletion needs a second example such as cache eviction and revocation before it earns a new tile.

**Remaining application logic.** Input events, historical seeding, two query sources, descending ID merge, and the expected-result checks are baked into the current runner. It assumes a single membership relation, one append-only projection and two kinds of customer promise. It cannot express arbitrary joins, updates and deletes, changing subscriptions, general authorization or multi-store transactions. The kit demonstrates reuse across workloads and deliberately falls short of a universal interpreter.

## What the player should build

Use the floor for expensive, shared resources. Use a small internal board for sequencing. A publishing server, one queue, workers and PostgreSQL should stay visible while the player changes the point at which copies are made. If changing placement changes neither capacity, time, isolation nor information, collapse that placement into a preset. If it changes who waits or what survives, leave the choice visible.

1. **Predict.** Show the next burst or incident. Ask which record, job or user will wait.
2. **Construct.** Start with a functioning but inadequate design. Offer a few reusable parts at the selected port. Preserve the layout across demand changes.
3. **Observe.** Show the first missing row, the queued work and the actual reply. Keep service time, waiting and completion distinct.
4. **Transfer.** Change the distribution or failure. Reuse the winning design unchanged once. Ask what assumption just broke. Name the pattern in the debrief.

The four sockets are a readability experiment. The mixed query fills exactly four. A fifth useful step would currently require a redesign. Avoid turning that artificial limit into a lesson about Node.js. The two trial views have identical budgets and execution. The floor supports drag placement within tracks, while both views allow swapping and forward cables. Neither offers arbitrary spatial routing or extra processor boards. The [comparison](construction-evaluation.md) explains why that distinction matters.

## Original migration plan and release criteria

[The prototype results](works.md) document what worked and what still needs a release-quality trial. These were the criteria set before building the larger experiment.

1. **Prove transfer between two domains.** Retain the six workloads as fixtures. Move membership direction, selection, projection key, merge and result comparison into typed data. Reuse them for product bylines and relationship queries. Preserve the two subscriber groups, the stale-name counterexample and the cost of looking up neighbors.
2. **Connect the record kit to real machines.** Start with Morning edition, Sharding and Catalog launch. Use the existing replication, partition and pool resources. Require independent reproduction of a fast stale read, a hot shard despite idle servers and slower service from excess concurrency. The compact bench is the control in each case.
3. **Fill the nine gaps in pairs.** Test hold identity and bid expiry at commit, subscription replay and upload recovery across interruption, partition movement and online cutover during edits. Use product and marketplace data to separate ownership from layout. Verify writer failover with the hidden availability workload as a second fixture. Keep hidden material out of prerequisites.
4. **Integrate the eight infrastructure chapters through host controls.** Place workers on hosts. Give each host real readiness, size, zone and price. Keep the time axis visible for purchasing. A one-worker logic grid cannot show a zonal failure or idle contract time.
5. **Retire a chapter implementation only after all its goals pass the same test.** A player must be able to construct a passing design through the exposed UI, produce a plausible failure that reveals the original cause, and explain the changed result on a new workload. Check a materially different win where one exists. Repeat with renamed labels, different targets, the original seed and different frame sizes. Preserve existing progress IDs, measurement versions and old saves. Reject any port whose unique solution is simply recognizing a named recipe.

Keep the existing game available for interview study throughout. A release decision should wait for the 44-chapter matrix to meet those conditions and for human transfer testing.

## Sources and modeling boundaries

The game supplies all measured numbers. [RabbitMQ's acknowledgement guide](https://www.rabbitmq.com/docs/confirms) distinguishes consumer confirmation from publication. The trial uses explicit, bounded redelivery and a simulated timeout. It makes no claim about default broker backoff. [PostgreSQL INSERT](https://www.postgresql.org/docs/current/sql-insert.html) describes conflict handling on unique keys. Here the ledger row itself is the effect. Separate external effects would need separate protection. [AWS on idempotent retries](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/) describes the importance of caller intent when choosing identifiers. The workload sizes, deadlines and delay choices are teaching fixtures.
