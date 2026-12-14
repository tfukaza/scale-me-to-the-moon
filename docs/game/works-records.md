# Record works · transfer contracts

This review covers 27 goals across 13 chapters. Each card compresses a decision from the [New Grad audit](construction-grad.md) or the [original scripts](scripts/). Preserve the customer-visible counterexample when shortening the run. A matching set of pins is never a goal.

## Division of work

* **Engine** — Use the existing engine for timed changes, row stores for ordered ranges and secondary-index visibility, posting lists for equality queries, relationships for bounded walks, locks for serial work, reservations for FIFO capacity, logs for replay, policy decisions for access and batches for checkout. Do not add a clock or duplicate these machines.
* **Application** — Resolve machine pins to operations. Read and combine records, reserve work by physical destination, schedule changes and readbacks, compare the result with an independent requested value. Each operation can receive a different record set. The receipts show a subset of large bursts while measurements include all requests.
* **Scenario** — Supply keys, requested values, connections, request lists, failure times, starting pins and customer targets as data. Reuse the same sockets across each chapter. Pin order carries meaning independently of titles and labels. A target change affects only the pass comparison.

## Before building

| Chapter | Records and reuse | What a port must preserve | Compression to disclose |
|---|---|---|---|
| The publishing platform | Article ID, author, name, secondary list | Fast bulk writes can oppose fast author pages. Compare index work and lookup work. | Smaller import and burst |
| The expanding catalog | Product fields, supplier, linked name | A missing spec, a slow join and many copied edits must fail for different reasons. | Representative attributes and preloaded layouts |
| Short links | Code, studio, index | A direct lookup can work before a studio list includes the write. | Expose confirmation semantics directly |
| The unexpected query | Two indexed attributes | Fetching fewer full records still leaves the cost of scanning IDs. | One repeated predicate pair |
| The byline correction | Same linked-name operation as suppliers | Require fresh reads as well as affordable author lookup. | One correction over a prepared archive |
| Last seat | Key, holder, token, expiry | Validate identity and time at commit under competing requests. | One reusable resource |
| Index updates | Key, version, log offset | Retention, resume position and duplicate suppression have different consequences. | One stream per run |
| Auction Night | Same timed conditional write as a hold | Serialize conflicting keys while letting unrelated keys progress. Recheck the closing bell and keep spectators current under a read budget. | Fixed burst and explicit service cost |
| Activity history | User, day, bucketed key | Account locality, sorted reads and a cross-month boundary each change the optimal work. | Thirty-day buckets |
| People you may know | Relationship pairs | Depth changes who is found. A high-degree contact changes the cost of walking the graph. | One anchor person and deterministic edge order |
| The marketplace | Mixed catalog, account, graph and checkout requests | Split queues selectively without losing data or overspending. | Limit adjustable routes and preinstall common layouts |
| Public market | Route, actor, owner and pending edit | A protected gateway still needs app authorization. The owner can change mid-write. | Fixed handover trace |
| The night shift | Same route and subject checks, then shared capacity | Keep earlier permissions intact while limiting a burst to protect two customer promises. | A deterministic ten-second redirect flood |

The [earlier measurements](campaign-playtest-report.md) are reference examples. These are new teaching workloads. Values are simulated milliseconds and fictional leases. A successful replay establishes a causal difference in the model. It cannot establish player comprehension without an explanation or transfer exercise.

## Replay findings

The [record tests](../../app/src/lib/pallet/works/__tests__/records.test.ts) replay every starter and a passing build, compare seed 7143 with a repeat, retest the win on 4919 and change labels and targets independently. The fixtures use fixed demand for easier comparisons. No card draws fresh random traffic. The following comparisons keep demand fixed.

* Two marketplace designs pass at $32/hr and $34/hr. Giving everything its own store exceeds the lease at $44/hr. Interrupting two independent checkout writes leaves a partial order.
* Reordering connections to put Rae after the eighth neighbor makes the formerly successful cap miss a mutual connection. A bounded walk can trade completeness for speed.
* A 36 ms storage check that starts exactly 36 ms before the bell must refuse the bid. A check made before storage permits it. Each of the three seat safeguards independently changes correctness.
* Three lots receive 40 spectator reads each. Reading the primary directly returns all 120 current values at the cost of 120 storage reads. Keeping the first cached value takes only three reads but shows the current price just 36 times. Evicting the changed keys at successful commits needs six reads and returns all 120 current prices. The same operation in a seat-hold test leaves the cache intact on rejected changes. This model charges spectator reads separately from bid checks. Cache fill and eviction are instantaneous, with a six-second lifetime and a four-millisecond return hop.
* Five history requests arrive 30 ms apart. Even a 30-day bucket can build a queue if every read examines every row. For 90 events, the last unsorted monthly read takes 208 ms. Sorting by newest first lets the reader stop after ten. At 365 events the reader must also visit the previous month.
* A rename and later page reads use the same FIFO lane. The record layout sets the service cost. The name is read at service start, after preceding writes. In the copied supplier workload the final update finishes at 303 ms and item 98 returns the corrected name from its 335 ms read. The design still misses the 200 ms edit deadline.
* Four and six redirects per second both pass. Two per second loses too many redirects. Sharing the report role still admits a second job that should have been denied.

The log timings, authorization traces and lock groups exercise a single stream, simulated identities and fixed-duration requests. The query measurements charge a single FIFO service lane for each active store. The toy document and JSONB layouts have identical field costs. Moving between layouts assumes preloaded data. A real migration, database optimizer, multi-step recovery and distributed transaction protocol are outside these exercises.

## Before the miniature catalog

Test whether someone can predict the impact of changing one shared component by opening six blueprints. Recombine RowStore primary and secondary lookups, the equality join from the press, the existing record trial and the kit cutaway. The resource stores a copied value or stable component ID independently on each side of a row, maintains one optional lookup, and counts actual rows examined and rewritten. Use unrelated book covers and binding suppliers to check the same program. The application schedules a search, a part change and a burst of four searches, then grades the exact set of models and their contents separately from time. The board supplies the component lists, connections, filter, edit and targets. Switch the edited field and predicate in a transfer while keeping the tools. The artist supplies tiny native models with a complete assembly in a single well.
