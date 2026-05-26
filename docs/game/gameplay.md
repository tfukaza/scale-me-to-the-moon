# Gameplay: Scenarios, Progression, Metrics, Components

This doc covers what the player encounters: the scenarios they play, how progression works (no tech tree), how scoring rewards better architectures, the catalog of placeable components, and stretch-goal multiplayer modes.

## Scenarios

### Overview

Scenarios are predefined challenges that present the player with a specific product to build and scale. Each has different traffic patterns, request types, data access patterns, and scaling requirements — which means different tech stacks and architectures are optimal for each.

The purpose is to prevent a single "build everything" meta-strategy. A food delivery app has fundamentally different infrastructure needs than a real-time FPS game, and the player should discover this through play.

### Scenario structure

Each scenario defines:
- **Product description** — what the app does, who uses it
- **Request types** — the specific API endpoints and traffic mix
- **User profiles** — different user behaviors (casual browsers, power users, bots)
- **Traffic patterns** — steady growth, bursts, peak hours, viral spikes
- **Win condition** — minimum uptime, throughput, and latency targets
- **Scoring** — rewarding better throughput, higher uptime, and cost efficiency beyond the win condition (see Metrics below)

### Scenario catalog

**Personal Blog** — The starter. Read-heavy with occasional writes. Low traffic, simple topology. Teaches basic request routing, database queries, and the request-response lifecycle.

**Food Delivery App** — Mixed read/write. Users browse restaurants (read-heavy), place orders (write-heavy bursts), and track deliveries (real-time polling or WebSocket). Requires geographic routing, order state consistency, and notification delivery. Peak hours create extreme load spikes.

**Social Media Platform** — High write volume (posts, likes, comments), fan-out reads (timelines, feeds), media uploads (large payloads to object storage), and search. Requires caching strategies for feeds, async processing for notifications, and sharding for user data. Viral content creates cache stampedes.

**Real-Time FPS Game** — Persistent WebSocket connections, ultra-low latency requirements, game state synchronization. Very different from HTTP request/response — the player must build for sustained connections rather than throughput. Packet loss and jitter matter more than raw bandwidth. Requires edge servers and regional deployment.

**Video Platform (YouTube-like)** — Massive asymmetry: writes are rare but enormous (video upload + transcode), reads are frequent but served from CDN/cache. The challenge is the transcoding pipeline (worker queues, object storage) and CDN cache management. Storage costs dominate.

**E-Commerce Platform** — Transaction-heavy with strict consistency requirements. Inventory management needs distributed locks or serialized writes. Flash sales create extreme burst patterns. Payment processing requires reliable async workflows. Read-after-write consistency is critical.

**Chat / Messaging App** — Persistent connections (WebSocket), message delivery guarantees, presence tracking, push notifications. The challenge is managing millions of concurrent connections efficiently and ensuring message ordering. Fan-out to group chats creates write amplification.

### Why multiple scenarios matter

Each scenario pushes the player toward different parts of the tech tree:
- **Blog** → basic caching, read replicas
- **Food delivery** → message queues, geographic routing, real-time updates
- **Social media** → fan-out architecture, sharding, async processing
- **FPS game** → WebSocket servers, edge computing, low-latency networking
- **Video platform** → worker pipelines, object storage, CDN
- **E-commerce** → distributed transactions, strong consistency, rate limiting
- **Chat** → connection management, message brokers, presence systems

A player who only knows how to build a blog architecture will fail at the FPS scenario. This forces learning and experimentation across the full tech stack.

---

## Progression: no locked tech tree

Unlike Factorio where you research technologies to unlock them, this game makes **all technologies available from the start**. There is no gating, no research points, no unlock progression.

This mirrors reality: Redis, Postgres, Kafka, Nginx — they're all free, open-source, and one `apt install` away. The only thing preventing adoption is **the willingness and knowledge to use them correctly**.

### The player is the tech tree

The "research" in this game is the player themselves. The progression isn't unlocking new tools — it's understanding when and why to use them.

A new player starts a scenario and sees: basic servers, basic databases, basic everything. They could, in theory, immediately place a distributed cache cluster with LRU eviction and a message broker with exactly-once delivery guarantees. But they don't know what those things do, when they help, or how to wire them up. So they start simple.

As traffic scales and their simple architecture starts breaking:
- Queues fill up → they learn about horizontal scaling and load balancing
- Database becomes the bottleneck → they discover read replicas and caching
- Writes get slow → they learn about async processing and message queues
- A server crashes and everything goes down → they learn about redundancy and failover

Each failure teaches them something. **The documentation is the tech tree.** The player reads about a component, understands what problem it solves, and decides whether it's right for their current situation.

### Built-in documentation

Every component type has an in-game documentation page that explains:
- What it does (in plain language, not marketing fluff)
- When to use it (what problem it solves)
- When NOT to use it (common misapplications)
- Configuration options and what they mean
- Real-world analogues ("This is how Redis works" / "This is like AWS SQS")

The documentation is written to be genuinely educational — a player who reads it should understand the concept well enough to apply it in a real system design interview or on-the-job decision.

### Complexity as the natural gate

Even though everything is "unlocked," complexity serves as the natural gate:

- **A distributed cache is available from minute one**, but a player who doesn't understand cache invalidation will make things worse, not better (stale data, cache stampedes).
- **Database sharding is available immediately**, but choosing the wrong shard key creates hotspots worse than the original bottleneck.
- **A service mesh is there for the taking**, but adding one to a 3-node topology is pure overhead with zero benefit.

The game doesn't prevent the player from making these mistakes. It lets them make them, see the consequences, and learn from them. That's the progression.

---

## Metrics & Scoring

### Core metrics

Every scenario tracks these in real time, visible to the player via the HUD and dashboards:

**Throughput**
- **Requests served** — total successfully completed requests
- **Requests per second** — current serving rate
- **Peak throughput** — highest sustained RPS achieved

**Reliability**
- **Uptime** — percentage of time the system was able to serve requests without dropping them. `1 - (seconds_with_drops / total_seconds)`. A system that drops even one request per second during a 10-second window takes a significant hit.
- **Error rate** — percentage of requests that failed (dropped, timed out, or returned errors)
- **Drop count** — total requests dropped due to full queues or missing routes

**Latency**
- **Average latency** — mean time from request arrival to response delivery
- **P95 / P99 latency** — tail latency percentiles
- **Bad latency count** — requests that completed but exceeded the user's tolerance threshold

**Cost efficiency**
- **Total cost** — cumulative infrastructure spending
- **Cost per request** — total cost / requests served
- **Revenue** — earned from successfully served requests (future: tied to economy system)

### Scoring philosophy

Beating a scenario (meeting the minimum win condition) is just the beginning. Scoring rewards architectures that go beyond "it works" into "it works well":

**Same business logic, better architecture.** Two players can both serve a social media workload, but the one who achieves 3x throughput with 99.9% uptime on half the infrastructure cost has built a fundamentally better system.

**No single optimal score.** Scoring considers multiple dimensions. A player who maximizes throughput at the cost of high latency scores differently than one who minimizes latency at lower throughput. The scoring surface is multi-dimensional.

**Scenario-specific weighting:**
- FPS game: latency is king (P99 matters most)
- Video platform: throughput and cost efficiency dominate
- E-commerce: reliability (uptime, zero dropped orders) is weighted heavily
- Chat app: connection count and message delivery rate

### Leaderboards (future)

Per-scenario leaderboards ranked by composite score. Players can filter by different optimization targets (best uptime, cheapest architecture, highest throughput) to see different strategies.

### Post-scenario report

After completing (or failing) a scenario, the player sees a detailed breakdown:
- Time-series graphs of throughput, latency, error rate, and cost over the session
- Identification of bottlenecks ("Database was the bottleneck 62% of the time")
- Comparison to the scenario's target metrics
- Suggestions for improvement ("Adding a cache layer could reduce database load by ~40%")

---

## Components catalog

Each component is a node you can place on the board and wire to other components.

### Networking & routing

- **DNS** — Resolves your domain to an IP. Later upgrades to GeoDNS for routing users to the nearest region.
- **Gateway** — Entry point from the internet. All external traffic arrives here first.
- **Load Balancer** — Distributes incoming traffic across multiple servers. Configurable algorithm (round-robin, least-connections, IP-hash, weighted).
- **Reverse Proxy** — Sits in front of servers. Handles SSL termination, compression, rate limiting.
- **API Gateway** — Smart routing layer: authentication, rate limiting, request transformation, API versioning. Advanced replacement for the basic gateway.
- **Firewall / WAF** — Security filtering. Inspects incoming traffic and blocks malicious requests.
- **CDN Node** — Serves static assets without hitting your servers.
- **Rate Limiter** — Protects against abuse and traffic floods.

### Compute

- **Web Server** — Processes HTTP requests. Runs application logic.
- **WebSocket Server** — Handles persistent, bidirectional connections for real-time features.
- **Worker** — Pulls jobs from a queue and processes them asynchronously.
- **Scheduled Task / Cron** — Jobs that fire on a timer, not triggered by incoming requests.

### Authentication

- **Auth Service** — Validates tokens, manages sessions. Without it, authenticated requests either fail or bottleneck your servers.

### Data storage

- **SQL Database** — Traditional relational persistent storage.
- **NoSQL Database** — Key-value or document store. Higher throughput for simple lookups, no joins.
- **Database Replica** — Read-only copy. Reduces load on the primary.
- **Sharded Database** — Horizontally partitioned. Configurable shard key.
- **Object Storage** — Blob storage for files, images, videos. Cheap, high-capacity, high-latency.
- **Data Warehouse** — Analytics database for reporting, separate from production.
- **Backup System** — Periodically snapshots databases. Recovery time depends on backup freshness.

### Caching

- **In-Memory Cache** — Sits between servers and database. Serves frequent reads from memory. Configurable TTL and eviction policy (LRU, LFU).
- **Distributed Cache** — Cache with replication and partitioning for larger-scale setups.

### Async & messaging

- **Worker Queue** — Decouples slow tasks from the request-response cycle. Requests drop a job and return immediately.
- **Message Broker** — Pub/sub system for event-driven architecture. Decouples services from each other.

### Resilience & orchestration

- **Circuit Breaker** — Stops sending traffic to a failing downstream service, preventing cascade failures.
- **Auto-Scaler** — Automatically spins up/down server instances based on load.
- **Service Mesh** — Manages service-to-service communication: retries, timeouts, observability.
- **Service Discovery** — Services auto-register and find each other dynamically.
- **Multi-Region Cluster** — Duplicate infrastructure in a second geographic region.
- **Search Index** — Full-text search engine. Offloads search queries from the database.

### Queue mechanics

Every node has an internal processing queue. This is an exposed game mechanic:
- **Queue depth** is visible on each node
- **Max queue size** determines when packets get dropped
- **Processing concurrency** controls how many packets a node handles in parallel
- **Overflow behavior** — configurable: drop newest, drop oldest, backpressure

Queue design is a core backend skill — choosing buffer sizes, handling backpressure, delivery guarantees — and the game makes these decisions tangible.

---

## Multiplayer (stretch goal)

- **Co-op**: Two players manage the same infrastructure, splitting responsibilities (e.g., routing vs. data layer).
- **Competitive**: Both players run competing services drawing from the same traffic pool — better performance steals market share.
- **Shared Incident**: Both players face the same disaster. Compare responses afterward.
