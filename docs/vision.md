# Vision & Philosophy

## Elevator Pitch

A real-time strategy game where you build, scale, and defend backend infrastructure. Start with one server, one database, and one gateway. As your website explodes in popularity, expand your architecture to handle the load — add caches, load balancers, worker queues, replica databases, and more. Think Factorio, but instead of conveyor belts and assembly machines, you're wiring up the backend systems that power the internet.

## Why This Game Exists

Games like Factorio are beloved because they distill the *fun* part of engineering — high-level systems design, optimization, scaling — and strip away the tedious parts (off-by-one bugs, dependency breakages, flaky CI). This game does the same for backend engineering specifically. The player never writes a line of code. They architect, connect, configure, and react.

Secondary goal: a player who finishes this game should walk away with genuine intuition for how backend systems work — load balancing strategies, caching layers, database replication, queue-based processing, failover, and distributed systems tradeoffs.

## Time and Scale

The game deliberately inflates time and deflates scale so that architectural decisions are visible and manageable.

**Time is inflated.** In reality, a request round-trip takes milliseconds. In the game, packets visibly crawl across edges over seconds and sit in processing queues long enough for the player to observe them. This makes every bottleneck, every queue backup, every timeout something the player can see and react to. The ratios between components are realistic (internal network is ~5x faster than the public internet hop; servers process slower than gateways; etc.) — it's just the absolute timescale that's stretched.

**Scale is deflated.** A real website might handle millions of requests per second with queue depths in the thousands. The game compresses this: a busy system might see 10-50 requests per second, queue capacities are in the single digits to low tens, and the player can track individual dots. This is essential — the game teaches backend concepts through direct observation, not dashboards of aggregate numbers. If a queue has capacity 8 and is currently at 7, the player feels that pressure viscerally. If the queue had capacity 80,000 and was at 70,000, the same situation would be invisible without a chart.

## Scope: Infrastructure, Not Application Logic

This game is about **infrastructure-level** design, not application-level programming.

**In scope (infrastructure):**
- A database going down and all requests to it failing
- A server's queue filling up and packets getting dropped
- Network adapters saturating under load
- Routing rules misconfigured so packets go to the wrong place
- Timeouts because the system is too slow or overloaded
- Data center outages knocking out entire regions

**Out of scope (application logic):**
- A user requesting a blog post ID that doesn't exist (404 at the app layer)
- Input validation errors (malformed JSON, missing fields)
- Business logic bugs (wrong calculation, incorrect permissions)
- Application-level error handling (try/catch, error responses for bad input)

If the infrastructure is up and properly wired, requests succeed. Errors in this game are always structural: something is down, full, misconfigured, or too slow.
