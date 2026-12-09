# Scale Me to the Moon — game redesign plan

Each level opens with a working application, a traffic forecast, a budget, and a promise to users. The player can inspect the application's behavior, change the infrastructure, and replay the same workload to see whether the promise holds.

## What a level author builds

Start with two premade operations. Give each operation a player-facing name and implement its behavior once in the game.

| Operation | Behavior supplied by the game | Decision left to the player |
| --- | --- | --- |
| Read one record | Looks up a key and returns the version it found. If a configured cache misses, the app fetches from storage and fills the cache. | Which reads use the cache? Which go to the primary or a replica? |
| Update one record | Writes a new version to the primary. On acknowledgment, the caller remembers the version it saved. | Should an edit invalidate a cached copy? Where should that caller's next read go? |

A level author binds these operations to product actions such as “Open post” and “Edit post.” A scenario supplies initial records, timed actions, actors, component prices, and success criteria. The same two operations can power a product catalog with different traffic and freshness requirements. Implement the operations as ordinary game code. Two scenarios that reuse them are enough to discover what deserves a shared configuration format.

## What the player does

1. Read the brief and run the baseline. The app already serves traffic.
2. Pause when a promise breaks. Click a user action to see its route, time waiting at each node, and the version returned.
3. Make a prediction and change one thing. Placing a replica exposes a choice such as “Public reads” or “All reads.” Connecting a compatible node supplies the necessary application behavior automatically.
4. Replay from the same starting state. Compare the previous and current run, then inspect a request that improved or regressed.
5. Finish when the system meets its promises within budget. The debrief shows the busiest component and a representative request that explains the outcome. Different topologies can pass.

## First playable level — the viral blog post

One minute of traffic begins with ordinary browsing. A link goes viral, driving most reads to one post. During the spike, the author edits its headline and immediately opens it again. The brief promises that at least 95% of public reads finish within 200 ms, every author reread sees the author's latest acknowledged edit, and the upgrade fits a one-component budget. Count failures and timeouts as missed deadlines. Treat 200 ms and prices as initial playtest settings.

| Experiment | Expected evidence |
| --- | --- |
| Run the existing app server and primary | The primary's queue grows during the spike. Inspecting a slow read shows where it waited. |
| Add a cache for public reads | The first miss reaches the primary. Subsequent hits bypass its queue. Inspecting the author's reread shows that it still uses the primary. |
| Route all reads to a replica | More reads can go stale during replication lag. The author can see the old headline even after the write succeeds. |
| Send only public reads to the replica | The author's reread passes. Public latency now depends on whether the replica has enough capacity. |

The result screen shows the public deadline success rate, stale author rereads, and spend. Clicking a failed promise selects an example from the run.

## Simulation scope

Use a record key and a version counter for each post. Track the minimum acceptable version on an author's reread. Model service time, finite processing capacity, queueing, cache hits and misses, and delayed replica updates. A headline can be a display label attached to a version. Render traffic dots from actual simulation events so the inspector and score agree.

Keep the PixiJS topology, time controls, and inspection interaction from the proof of concept. Introduce the blog as a separate scenario while developing it. Use the current node and storage behavior wherever it produces the required effects. Generate the workload once and reset records, caches, queues, clocks, and metrics before each replay. Verify that two identical runs produce identical results at different playback speeds.

## Build order and acceptance checks

1. **Prove the workload.** Run the two operations against a fixed topology and produce the one-minute trace. A reviewer can identify the saturated primary and follow the edit through acknowledgment and reread.
2. **Make the choice playable.** Add the cache, replica, and read-routing controls. The player can reproduce each experiment above using the canvas alone.
3. **Make the outcome explainable.** Add reset, replay, score comparison, and links from failed promises to requests. Replay the same configuration twice and check that both scores and traces match.
4. **Playtest before expanding.** Ask a player to predict what will happen if all reads move to a replica. After replay, ask them to explain the author's stale headline and fix it within budget. If they need to know the engine rules to diagnose it, improve the trace or the controls.
5. **Check reuse.** Author a catalog level using the same operations. Spread reads over many products and announce a price change. Check that the altered workload and freshness promise change which design performs well.

## Next concepts

Introduce load balancing with a compute-heavy operation that saturates an app server. Let the player compare adding a second instance with distributing traffic across both. For an activity-history level, add premade operations to accept an event, consume it, and fetch recent events for a user. Score time to durable acknowledgment separately from time to visibility in history. A Kafka log can absorb a burst while consumers lag. A Cassandra table organized by user can serve the history query. The player can then reason about when direct writes suffice and what a buffered write path buys during a storage outage.

The first release decision comes after the blog playtest. Expand the operation library when players can predict and explain a tradeoff from the evidence on screen.
