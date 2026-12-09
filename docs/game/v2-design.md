# Scale Me to the Moon v2

*factorio meets system design*

## The first ten minutes

You inherit a tiny publishing service. Open a post and edit its headline yourself. Watch a reader arrive, a worker fetch the post, and the reader leave with a copy. The service earns enough to run on this setup.

A publisher offers you traffic from a front-page feature. You can see the forecast and payment before you accept. During a trial run, the site's primary starts to queue. Duplicate the app server if you like. You'll see two workers waiting on the same database. Try a bigger primary, cache popular posts, or send some reads to a replica. Pause, connect the new equipment, and direct a share of the traffic to it. When you resume, in-flight work finishes and new work follows the new policy.

An author edits the featured post. Click “View as author” to see which headline they get. If it is stale, the request trail shows where that copy came from. Once you're happy with the trial, apply the layout to your live service. The next customer arrives on the board you just built. You can turn them down.

## The construction kit

| Who owns it | What they decide |
| --- | --- |
| Game designer | How an operation works, what it consumes and produces, and when a caller receives an acknowledgment. |
| Scenario author | Which operations make up a product, initial records, customer populations, traffic patterns, and paid promises. |
| Player | Where work runs, which traffic shares capacity, what gets cached or replicated, when work can be deferred, and which customers to serve. |

The player gets a running default for each operation. Inspecting “Open post” reveals its one keyed read. A cache can serve that read wherever keyed reads occur. A miss continues to the selected store. A replica exposes how far it trails the primary. A load balancer distributes incoming requests among its connected workers. Each component has a visible input, output, capacity, and running cost. Components accept compatible work anywhere on the board.

Start with a small set of controls. Place, connect, duplicate, resize, and drain a node. A route can select a named traffic class, including public reads and author rereads, and split it by percentage between compatible destinations. Show the destination of unmatched traffic in the same panel. New routes affect new arrivals. Draining stops admission and lets work already accepted finish. Once players build repeated structures, let them copy a group of nodes with its internal connections and settings.

## What the simulation owes the player

Give every request an ID, class, key, and arrival time. For an edit, record the committed version. For an author reread, remember the last version that author successfully saved. Track finite service capacity, queueing delay, cache residency, and delayed replication. Keep packet and bandwidth detail where it affects a visible decision. A timestamped sequence of state changes can stand in for database and network internals. Use a stable simulation clock and event order so the same configuration and workload reproduce the same results.

One illustrative tuning case makes the design testable. Suppose the spike generates 100 public reads per second and the primary can serve 60. Ignoring writes and other bottlenecks for this estimate, its backlog grows by 40 reads each second. A warm cache that serves 70% of reads leaves the primary with 30 per second. A larger primary serving 120 per second can also cope, including on a cold start, at a higher lease cost. A read replica serving 60 per second can work too if roughly half the public reads go there and author rereads go to the primary. Change the hot-key distribution and the cache's advantage can disappear. These figures are balancing examples for a prototype.

Show queue length and direction of change on the canvas. Clicking a missed deadline opens a trace with time waiting, time executing, and the result returned. Clicking a stale read shows the version served and where the newer version was at that moment. At high traffic, animate a sample and label it. Compute scores from all arrivals, including failures. Let the player open the customer-facing page and see the consequence as well as the number.

## Contracts, economy, and freedom

A contract describes the arrival forecast, workload mix, payment terms, and promises to users. For the publisher, pay for public reads served within the deadline and separately track the author's read-after-write guarantee. Display earned revenue, lease costs, missed deadlines, and correctness violations. A bad interval can lose a contract bonus while the business keeps running. Make the entry-level service cheap enough to fund experimentation. Pause freezes the simulation and its costs.

Offer two prospective customers after the opening contract. A publisher brings a hot post with predictable evening spikes. A catalog brings scattered reads and price changes that have to be visible quickly. The player sees both forecasts and chooses where to invest. Later, serving both on shared equipment creates a reason to isolate workloads. Sandbox mode exposes workload controls and the component palette for players who want to push an architecture until it breaks.

Give every contract a reproducible trial. Take a snapshot of the live service, branch into a rehearsal, edit, then run the same forecast again. Restore the original queues, data versions, cache contents, random seed, and scheduled arrivals on each retry. Compare the runs over the same interval. Applying a design copies the equipment and policies into the live game at their quoted costs. Trial income, warmed caches, and discarded backlogs stay in the trial.

## Scenario portfolio

| Business | Work the game supplies | Decision that changes what you can see |
| --- | --- | --- |
| Publishing and catalogs | Read and update a keyed record | A cache absorbs repeated public reads. A wider catalog raises misses. After an edit, open the product as a buyer and as its author to inspect freshness. |
| Short links and analytics | Resolve a link, emit a click event, update a counter | Count inline or move counting to another pool. After a traffic spike, the link can still open quickly while the sponsor's report falls behind. |
| Video hosting | Accept an upload, produce renditions, publish playable output | Share workers, reserve capacity for new uploads, or prioritize low resolution. Watch time to first playback alongside outstanding HD work. |
| Activity history | Accept an event, build a per-user history, read recent history | Compare direct writes with a retained Kafka log feeding a consumer and a Cassandra history table. A storage outage separates durable acceptance from visibility. Reopening a user's history shows how far the consumer has caught up. |
| Ticket sales | Hold a seat, confirm before expiry, release expired holds | Queue admissions, reserve by section, or change the hold window. Inspect why a sale was lost and whether two customers received the same seat. |

For short links, the reusable boundary is especially important. Resolving a link performs a keyed read. Recording a click produces one event with an identity. The player can keep counting inline before the redirect returns, enqueue it for a worker, or append it to a retained log that several consumers can read independently. The contract counts successful redirects and unique accounted clicks separately. Moving the acknowledgment earlier gains time and creates work that the system still owes.

## Delivery and playtest gates

1. **A minute you can explain.** Reuse the existing canvas, time controls, simple blog topology, and packet inspection. Move the blog's read and update behavior into premade operations. Implement queue timing, version tracking, and a repeatable workload. Check the baseline against the expected queue growth.
2. **A minute worth replaying.** Add vertical scaling, cache, and replica options, read routing, customer view, and a trial comparison. Tune until two substantially different layouts can fulfill the same contract and each wins on a measurable dimension. Retain a viable small build at low traffic.
3. **A board worth keeping.** Add persistent equipment, running costs, and the two contract offers. Watch whether testers reuse part of their build and can explain why they accept or decline the next customer. If all players rebuild the same topology, vary demand, prices, and promises before adding machines.
4. **A second kind of factory.** Build video hosting to test queues, scheduling, worker pools, and partial completion. Expand to event logs and history stores once players have a reason to care about retention and lag.

In the first blind playtest, give someone the publisher's brief and a working service. Observe whether they can locate the growing queue, predict the effect of an edit, and explain a failed author reread from its trace. In a second session, give them the catalog on the same board. Success is a player deliberately keeping, adapting, or replacing their first design and showing the evidence behind that decision. Treat these as proposed acceptance checks until the prototype has been played.

### A small balance test for the video prototype

Eight uploads arrive together. Each produces two independent jobs from the original file. A preview takes one worker-second and an HD rendition takes four. Two workers each finish their current job before taking another. Pin a viewer waiting for the first playable copy to the canvas. At six seconds compare these outcomes.

| Scheduling policy | Uploads playable | HD renditions ready |
| --- | ---: | ---: |
| Queue each upload's preview and HD job together, in arrival order | 3 | 2 |
| Queue all previews first | 8 | 0 |

Both layouts can finish the batch. The festival customer pays for early previews. An editor pays for early HD delivery. A third worker can improve both and costs rent through completion. Carry outstanding work forward so delaying all HD jobs has an observable cost. In a blind playtest, watch what players choose to improve after the contract pays out. Voluntary rebuilding is evidence that operating the service is fun in its own right.
