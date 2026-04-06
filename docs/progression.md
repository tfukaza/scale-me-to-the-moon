# Progression & Tech Tree

## No Locked Tech Tree

Unlike Factorio where you research technologies to unlock them, this game makes **all technologies available from the start**. There is no gating, no research points, no unlock progression.

This mirrors reality: in the real world, every database, every caching layer, every load balancer already exists and is available to anyone. Redis, Postgres, Kafka, Nginx — they're all free, open-source, and one `apt install` away. The only thing preventing adoption is **the willingness and knowledge to use them correctly**.

## The Player Is the Tech Tree

The "research" in this game is the player themselves. The progression isn't unlocking new tools — it's understanding when and why to use them.

A new player starts a scenario and sees: basic servers, basic databases, basic everything. They could, in theory, immediately place a distributed cache cluster with LRU eviction and a message broker with exactly-once delivery guarantees. But they don't know what those things do, when they help, or how to wire them up. So they start simple.

As traffic scales and their simple architecture starts breaking:
- Queues fill up → they learn about horizontal scaling and load balancing
- Database becomes the bottleneck → they discover read replicas and caching
- Writes get slow → they learn about async processing and message queues
- A server crashes and everything goes down → they learn about redundancy and failover

Each failure teaches them something. Each new component they adopt requires understanding its configuration, its tradeoffs, and how it fits into their existing architecture. **The documentation is the tech tree.** The player reads about a component, understands what problem it solves, and decides whether it's right for their current situation.

## Built-In Documentation

Every component type has an in-game documentation page that explains:
- What it does (in plain language, not marketing fluff)
- When to use it (what problem it solves)
- When NOT to use it (common misapplications)
- Configuration options and what they mean
- Real-world analogues ("This is how Redis works" / "This is like AWS SQS")

The documentation is written to be genuinely educational — a player who reads it should understand the concept well enough to apply it in a real system design interview or on-the-job decision.

## Scenario-Driven Discovery

Scenarios (see [scenarios.md](scenarios.md)) serve as the progression framework. Instead of a linear unlock path, the player encounters different challenges that organically push them toward different technologies:

- Blog scenario → teaches basics (routing, databases, caching)
- Food delivery → introduces message queues, geographic routing
- FPS game → forces learning about WebSockets, edge computing, low-latency networking
- Video platform → demands worker pipelines, object storage, CDN architecture

Each scenario is completable with basic components, but achieving high scores requires adopting and correctly configuring more advanced ones.

## Complexity as the Natural Gate

Even though everything is "unlocked," complexity serves as the natural gate:

- **A distributed cache is available from minute one**, but a player who doesn't understand cache invalidation will make things worse, not better (stale data, cache stampedes).
- **Database sharding is available immediately**, but choosing the wrong shard key creates hotspots worse than the original bottleneck.
- **A service mesh is there for the taking**, but adding one to a 3-node topology is pure overhead with zero benefit.

The game doesn't prevent the player from making these mistakes. It lets them make them, see the consequences, and learn from them. That's the progression.
