# Infrastructure: Compute, Servers, Scaling, Traffic, Databases

This doc covers the simulation's core mechanics: how CPU is modeled, how servers behave as platforms, how scaling and economy work, what traffic looks like, and the (future) database design mechanic.

---

## Compute Model: Virtual CPU (vHz)

### Overview

How CPU resources and database connection management are simulated. The model teaches real-world concepts — thread vs coroutine overhead, connection pool exhaustion, CPU saturation, and the sync vs async tradeoff — through direct gameplay consequences.

Each server has a virtual CPU measured in **vHz** (virtual cycles per second). This is the fundamental compute resource that limits how much work it can do.

### Compute budget

Each frame, the server has a compute budget:

```
availableCycles = cpuSpeed_vHz × (dt / 1000)
```

Example: a 50 vHz CPU with a 16ms frame has `50 × 0.016 = 0.8` cycles available that frame.

### Task compute cost

Each task in the processing queue has a **computeCost** — total vHz-cycles it needs to complete. Different operations cost different amounts:

| Task | Compute Cost (cycles) |
|------|----------------------|
| Parse incoming HTTP request | 4 |
| Build HTTP response | 2 |
| Serialize query to DB | 1 |
| Process DB response | 2 |
| Cache lookup (embedded) | 0.5 |
| Connection setup (new) | 3 |
| Connection teardown | 1 |
| Coroutine context switch | 0.05 |

These values are tunable per node type and scenario.

### CPU saturation model

Each frame:
1. Sum the compute demand of all **active** tasks (executing, not suspended or waiting)
2. If `totalDemand <= availableCycles`: all tasks progress at full speed
3. If `totalDemand > availableCycles`: CPU is overloaded. All tasks slow down proportionally:
   ```
   slowdownRatio = availableCycles / totalDemand
   each task advances by: taskCost × slowdownRatio
   ```

Example: 10 tasks each needing 4 cycles/sec on a 50 vHz CPU. Total demand = 40, budget = 50 → all tasks run at full speed. Add 5 more tasks → demand = 60, budget = 50 → everything runs at 50/60 = 83% speed. The server visibly slows down.

### What consumes CPU vs what doesn't

This is the critical distinction that makes sync vs async meaningful:

| Activity | Sync thread | Async coroutine |
|----------|-------------|-----------------|
| Processing request (parsing, routing, building) | Consumes cycles | Consumes cycles |
| Waiting for DB response | **Consumes cycles** (thread blocked but occupied) | **Does NOT consume cycles** (coroutine suspended) |
| Connection setup/teardown | Consumes cycles | Consumes cycles |
| Context switch overhead | Higher (~0.2 cycles) | Lower (~0.05 cycles) |

A sync thread that's waiting for a database response is like someone sitting at a desk doing nothing but refusing to let anyone else use the desk. An async coroutine that's waiting stands up and lets someone else use the desk until the response arrives.

---

## Connection Management — Three Tiers

### Tier 1: Direct connection (default)

The simplest and most wasteful model. No pool. Every outbound query creates a fresh connection.

**Lifecycle per query:**
1. **Create connection** — costs 3 cycles + ~200ms setup latency (TCP handshake simulation)
2. **Send query** — 1 cycle
3. **Wait for response** — CPU consumed the entire duration (sync). Thread blocked, doing nothing productive but occupying CPU capacity.
4. **Process response** — 2 cycles
5. **Tear down** — 1 cycle

**Total overhead per query:** ~7 cycles + 200ms setup latency + full round-trip CPU waste.

**When the player sees this break:** As query volume increases, the setup/teardown overhead dominates. CPU utilization shows high usage, but most is wasted on waiting. Throughput plateaus far below what the CPU should theoretically support.

### Tier 2: In-server coroutine pool

The server runs a connection pool as an internal process. Connections are established once and reused.

**Player config:**
- **Pool size** — persistent connections per target database
- **Concurrency mode** — sync (threads) or async (coroutines)

**Lifecycle:**
1. **Borrow connection** — near-zero if available; if pool exhausted, task queues up (timer frozen, no CPU consumed while waiting)
2. **Send query** — 1 cycle
3. **Wait for response:**
   - **Sync mode:** thread blocks, CPU consumed
   - **Async mode:** coroutine suspends (0.05 cycles for context switch), CPU freed, other tasks can run on the freed cycles
4. **Process response** — 2 cycles
5. **Return connection** — instant

**Cost model:**
- **Pool maintenance:** ~0.1 cycles per connection per second for keepalive/health checks
- **Context switch:** ~0.05 cycles per switch — cheap but not free
- **No setup/teardown per query** — the big win

**The async revelation:** A 50 vHz server with sync threads might handle 10 concurrent DB queries (each consuming 5 cycles just waiting). Switch to async → those 10 waiting queries consume 0 cycles → the same server now handles 50+ concurrent queries, limited only by pool size and actual processing cost.

### Tier 3: Dedicated connection proxy (PgBouncer-style)

A separate node placed between app servers and databases. Multiplexes: N app server connections → M real DB connections (M much less than N).

**Player config:**
- **Max real connections** — actual DB connections to maintain
- **Max client connections** — app server connections to accept
- **Pooling mode:**
  - **Transaction mode** — connection returned to real pool after each query. Most efficient multiplexing, but breaks multi-statement transactions.
  - **Session mode** — real connection held for the entire client session. Safer for transactions, less multiplexing benefit.

**When the player discovers this:** They scale to 5+ app servers, each with an in-server pool of 10 connections. The database hits its `maxConnections` limit. New connections refused. Queries fail. The bottleneck isn't CPU or bandwidth — it's connection count at the database. The proxy collapses many app-level connections into fewer real ones.

### Teaching arc

1. **"Why is my server slow?"** — Direct connections, CPU bar high but barely processing. Player thinks they need a faster CPU.
2. **"Connection pooling helps!"** — In-server sync pool. Setup overhead disappears, throughput improves. CPU still maxed because threads hold CPU during waits.
3. **"Async changes everything"** — Switch to coroutines. CPU utilization drops dramatically. Same hardware handles 5x more concurrent queries.
4. **"The database is the bottleneck now"** — Multiple servers with their own pools saturate the database's connection limit. Proxy solves it.

---

## Process Segment Execution

When players design their own request-handling pipelines as node graphs (e.g., Trigger → Extract Fields → Build Query → Query DB → Send 200 OK), the system derives compute costs automatically from the process definition instead of using hardcoded `COMPUTE_COSTS` values.

### Automatic segmentation at external-request nodes

When a process contains a node that emits an external request, that node is a **split point**. Nodes before the split form segment 1, nodes after form segment 2. Between segments, the compute task **hibernates** — consuming zero vHz (async) or blocking a thread (sync), exactly like `await queryDB()`.

```
Trigger → Extract Fields → Build Query → [QUERY DB] → Send 200 OK
         ╰──────────── Segment 1 ───────────────╯     ╰─ Segment 2 ─╯
```

### Per-node vHz cost

| Node Type | vHz Cost | Notes |
|-----------|----------|-------|
| Trigger | 0 | Match only |
| Extract Fields (splitter) | 1 | Parse packet body |
| Build Query (constructor) | 1 | Serialize fields |
| Query DB (send, emit) | 1 | Serialize + send |
| On Response (event) | 0 | Resume point |
| Send Response | 1 | Build HTTP response |
| Per-step overhead | +0.5 | Pipeline coordination |

**Segment cost formula**: `sum(node costs) + (stepCount × 0.5)`

### Per-step overhead (anti-monolith incentive)

Every action step in a process pipeline carries a small overhead cost in vHz, on top of its functional compute cost. This represents real-world data marshaling, context switching, and pipeline coordination.

A 3-step pipeline barely notices it (1.5 cycles total). But a 10-step monolithic process accumulates 5 cycles of pure overhead — which starts to matter on a 20 vHz CPU. This creates a natural incentive to:
1. **Split large processes** into smaller, focused ones
2. **Enable parallelism** — two short processes can run on different CPU slots
3. **Discover microservice patterns** organically

### Worked example — Upload Blog Post

```
Trigger → Extract Fields → Build Query → [Query DB] → Send 200 OK
         ╰──────────── Segment 1 ───────────────╯     ╰─ Segment 2 ─╯

Segment 1: Trigger(0) + Extract(1) + Build(1) + QueryDB(1) + 4×0.5 overhead = 5 vHz cycles
Segment 2: OnResponse(0) + Send200(1) + 2×0.5 overhead = 2 vHz cycles
```

### Execution mapping to ComputeEngine

The segment model maps directly to the existing `ComputeEngine` API in `compute.ts`:

1. Packet arrives matching trigger → `compute.addTask(packet, segment1Cost, 'parse')`
2. Segment 1 finishes → emit query packet with correlation ID, `compute.suspendTask(taskId)`
3. DB response arrives → `compute.resumeTask(taskId, segment2Cost, 'respond')`
4. Segment 2 finishes → emit HTTP response

### Query correlation ID

Each outbound query packet gets a unique **correlation ID** (e.g., `qcid-{taskId}-{segmentIdx}`) stamped into `PacketMeta`. This ID is opaque — never exposed to player or process UI. When a DB response arrives carrying this ID, the server looks up which compute task to resume and which segment to start next.

This mirrors how real async runtimes (tokio, libuv) use internal futures/handles to wake the correct coroutine when I/O completes.

```
Process A: Trigger → Extract → [Query DB1] → Transform → [Query DB2] → Send OK
                                  │                         │
                          emits qcid-7-1              emits qcid-7-2
                                  │                         │
                      DB1 response ─┘             DB2 response ─┘
                      → resume task-7             → resume task-7
                        start segment 2             start segment 3
```

### Embedded DB (127.0.0.1) — no split

When Query DB targets `127.0.0.1` (embedded DataStore), the read/write happens synchronously within the same compute tick. No external packet, no correlation ID, no hibernation:

```
Trigger → Extract → Build → Query DB(embedded) → Send OK
         ╰─────────── Single segment ──────────────────╯
```

The embedded DB node still has its vHz cost (1 cycle), but the process never hibernates.

### Per-process thread limit (trigger node)

Each process trigger has a configurable **max threads** (1–16). Controls how many concurrent instances of this process can execute simultaneously.

- **Low** (1–2): safe, full CPU per request, limited throughput
- **High** (8–16): more parallelism, but all threads share the vHz budget. If `activeThreads × segmentCost > cpuBudget`, all threads slow down proportionally

A 20 vHz CPU with 16 threads for a 5-cycle segment means each thread gets `20/16 = 1.25 cycles/frame` — below the 5-cycle cost, so each request takes ~4 frames instead of ~1. The player learns that more threads ≠ more throughput once the CPU saturates.

The thread count maps directly to `ComputeEngine.maxSlots`. The trigger node displays this as an interactive +/- counter.

### Thread instances and dot identity

Each trigger invocation creates a **thread instance** identified by a UUID. This UUID is the identity of that request as it flows through the pipeline:

- When the trigger fires, a dot appears with a new UUID
- The dot carries this UUID as it moves through the pipeline
- At a splitter (e.g., Extract Fields), the single dot splits into N child dots — all inherit the parent's UUID
- At a constructor (e.g., Build Query), the constructor waits until all N dots with the same UUID arrive, then recombines into a single dot. UUID persists
- The dot continues with the same UUID until response sent

**Why UUIDs matter:**
- **Recombination**: constructor knows which field dots belong together
- **Debugging**: click a dot to see UUID, trace back to original request
- **Metrics**: per-thread latency tracking

### Animation in the process UI canvas

Inside the process node-UI canvas, dot animation speed directly represents compute time:

- Dot traversal time per segment = `segmentCost / cpuSpeed` seconds
- Between segments (hibernation), no dots move
- Faster CPU = faster dots

The animation is not cosmetic — it is a 1:1 representation of how long the virtual CPU takes.

---

## Visual representation (server node)

In addition to the queue bar:

- **CPU bar** — utilization (green < 60%, orange 60-85%, red > 85%)
- **Connection pool indicators** — per-target mini-bars showing `used / max`
- **Coroutine count** — small label showing `active / suspended / total` in async mode

### Mapping to existing simulation code

| Current Field | New Role |
|--------------|----------|
| `NodeDef.cpuThreads` | Becomes `cpuSpeed` in vHz |
| `NodeDef.maxConnections` | Max concurrent processing slots (unchanged) |
| `NodeDef.connectionPools` | Outbound pool config (extended with sync/async mode) |
| `QueueItem.remainingTime` | Replaced by `computeCost` |
| `effectiveDt = dt * (threads/active)` | Replaced by vHz budget model |

### New NodeStats fields

```
cpuUtilization: number         // 0.0-1.0
cpuSpeed: number               // configured vHz
activeCoroutines: number       // currently executing
suspendedCoroutines: number    // waiting for DB response (async, not consuming CPU)
```

---

## Server Architecture: Actions, Cron Jobs, Embedded DB

Servers evolve from simple "receive packet → route packet" nodes into general-purpose compute platforms. A server is a programmable environment that can run multiple actions triggered by different conditions, host its own embedded database, and execute scheduled tasks — all within a single node.

This generalization naturally enables the player to discover the monolith vs microservice spectrum through gameplay.

### The action system

An **action** is a generic unit of work. Each action has:
- **Trigger** — what causes it to run
- **Steps** — what it does (a sequence of operations)
- **Name / label** — for the player's reference

### Trigger types

**Packet match** (current behavior, generalized): match on incoming packet metadata (method, endpoint, purpose, etc.). Identical to current routing rules but now one of several trigger types.

**Cron schedule**: runs at a fixed interval. Not triggered by incoming traffic — runs independently. Example: "Every 60 seconds, aggregate metrics and send to the data warehouse."

**Internal event**: triggered by another action completing within the same server. Enables chaining: action A finishes → triggers action B. Near-zero latency since it's in-process. Example: "After writing a blog post to the embedded DB, trigger a cache invalidation."

**Queue drain**: triggered when items are available in an internal work queue. The server processes items at its own pace, decoupled from request timing.

### Action steps

Each action consists of one or more steps executed in sequence:

- **Send packet** — emit a packet to a specific IP address
- **Query embedded DB** — read from the server's local database
- **Write embedded DB** — write to the server's local database
- **Wait for response** — block until a response packet arrives
- **Enqueue internally** — add a job to an internal work queue
- **Emit internal event** — trigger another action on the same server
- **Transform / compute** — process data (takes time proportional to complexity)

### Cron jobs

Use cases:
- **Data aggregation** — periodically scan a database, compute summaries, write to warehouse
- **Cache warming** — pre-populate caches before peak hours
- **Cleanup** — delete expired sessions, archive old data, purge stale cache entries
- **Health checks** — ping downstream services and update an internal health registry
- **Replication sync** — batch-copy data from primary to replicas
- **Report generation** — daily/weekly reports
- **Certificate renewal** — rotate credentials before they expire

Configuration: interval, action, jitter (prevent thundering herd), enabled toggle.

Cron jobs consume the same server resources as request-handling actions. A server running expensive cron jobs during peak traffic has less capacity for user requests. The player learns to schedule heavy jobs during low-traffic periods, move expensive periodic work to dedicated worker servers, and balance cron frequency against resource cost.

### Embedded database

Each server can optionally host an **embedded database** — a lightweight, in-process data store (analogous to SQLite).

**Properties:**
- **Near-zero latency** — no network hop, no adapter overhead
- **Limited capacity** — bound by the server's own resources
- **No external access** — other servers cannot query this database
- **Tied to server lifecycle** — server crash = data loss (without backup)
- **No replication** — no built-in sync between servers

**When useful:**
- Session storage (requires sticky sessions)
- Local cache without a separate cache node
- Server-local state (rate limit counters, circuit breaker status, feature flags)
- Monolith database for small-to-medium workloads

**Limitations as gameplay:** the embedded DB is deliberately constrained — fast but small, private, fragile, no advanced features. These naturally push the player toward external databases as they scale.

### Monolith vs microservices: emergent architecture

The action system and embedded database together enable a spectrum. The game never labels these or tells the player which to use — they discover what works through experimentation.

**The monolith** — single server with multiple actions, embedded DB, cron jobs, internal events.

Advantages: simple topology, fast internal communication, easy to reason about, cheap, consistent.

Problems as traffic grows: single point of failure, can't scale independently, one queue (expensive search blocks fast blog read), embedded DB limits, upgrade downtime affects everything.

**The microservices path** — split actions to separate servers (blog service, auth service, search service), each with its own external DB.

Advantages: independent scaling, isolated failures, independent queues, flexible database choices, independent upgrades.

Problems: higher latency (every call is a network hop), more infrastructure cost, distributed data + replication lag, more failure modes (partitions, cascades), configuration complexity.

**The spectrum** — most real architectures are hybrid:
- **Modular monolith** — one server with well-organized actions, external databases for scale
- **Selective extraction** — start monolith, extract only services that need independent scaling
- **Shared database** — multiple servers, same external DB; some compute independence, shared data layer

By letting the player experience both approaches through direct consequences, the game teaches the real tradeoffs. Monolith is right when small. Microservices become necessary when you outgrow the monolith. The transition itself is a gameplay challenge.

### Implementation notes

The current routing rule system in `simulation.ts` is the seed:
1. Rename "routing rules" to "actions" with the current packet-match trigger
2. Add cron trigger type (interval-based firing)
3. Add embedded database per server (reuse existing DataEntry model)
4. Add internal event triggers
5. UI evolves from rule list to action editor with trigger type selector

---

## Scaling & Economy

### Vertical scaling

Making a single node more powerful. Every configurable property is a vertical scaling knob:

| Node Type | Scalable Properties |
|-----------|-------------------|
| All nodes | Queue capacity, processing speed |
| Server | Concurrency (thread count), connection pool size |
| Database | Storage capacity, query speed, connection limit |
| Cache | Storage capacity, TTL, eviction policy |
| Queue | Buffer size, delivery guarantees |
| Load Balancer | Algorithm, max connections |
| Adapters | Bandwidth (bytes/sec) |

Three hard constraints:

**1. Caps.** Every property has a maximum. You cannot scale a single node infinitely — this motivates horizontal scaling.

**2. Downtime.** Changing a node's configuration may require taking it offline:
- **Hot config** (no downtime): routing rules, load balancer algorithm, cache TTL/eviction
- **Warm restart** (~2-5 game-seconds): thread count, connection pool size, queue depth
- **Cold upgrade** (~10-15 game-seconds): storage capacity, processing speed tier, adapter bandwidth

**3. Cost.** Every upgrade costs money. Running costs increase with capacity.

### Horizontal scaling

Adding more nodes instead of making one node bigger.
- **No downtime** on existing infrastructure
- **Requires re-wiring**: connect the new node, update routing rules
- **Creates new complexity**: data consistency, shard key distribution, cache coherence
- **Also costs money** — purchase + ongoing running cost

### The tension

Vertical is simpler (no re-wiring, no distributed concerns) but capped and causes downtime. Horizontal avoids downtime and has no hard cap but requires redesigning routing and handling distributed system complexity. Both paths viable.

### Economy

Revenue from successfully serving requests. Costs from buying, running, upgrading.

- **Purchase cost**: buying and placing a new node or connection
- **Running cost**: per-tick cost for each active node
- **Upgrade cost**: vertical scaling changes cost money on top of downtime
- **Revenue**: from successfully served user requests

**Core tension**: infrastructure costs money, but without it you can't serve requests to earn money. Over-provisioning bleeds cash. Under-provisioning drops requests and kills reputation.

### Real-time constraint

All changes happen live, with traffic flowing. Upgrading a server while it's under load means dropped packets during the downtime window. Pause freezes the simulation — the player can inspect and plan but cannot modify anything.

---

## Traffic & Events

### Requests

Each request dot carries metadata — HTTP method, endpoint, source region, payload size, and a timeout. Players can inspect any dot to see this data. Load balancers and routing rules can reference these fields.

### Traffic patterns

Traffic isn't constant. It follows patterns the player must anticipate and react to:

- **Steady growth** — baseline traffic increases over time
- **Viral spikes** — sudden bursts announced moments before they hit
- **Bot swarms** — many requests from similar IPs that need to be identified and rate-limited
- **Seasonal events** — predictable large-scale surges announced well in advance
- **Composition shifts** — traffic gradually changes character (more writes, larger payloads, new endpoints), forcing architectural adaptation

### Events

The "enemies" of this game. They test your architecture's resilience.

**Outages** — server crashes, database corruption, network partitions, entire data center outages. Some give brief warnings; others strike without notice. Defense: redundancy.

**Attacks** — DDoS floods, slowloris connection exhaustion, cache stampedes (a hot key expires and all requests slam the database). Defense: rate limiters, connection timeouts, cache warming.

**Operational challenges** — scenario-based missions: migrating a database with zero downtime, rolling out a schema change, passing a compliance audit, cutting infrastructure costs without violating SLA.

### Connections

- Components are connected by drawing wire paths on the grid (Factorio-style)
- Connections have **bandwidth** (max throughput) and **latency** (added delay)
- Connections can be upgraded for higher bandwidth

### Configuration & strategy

Components aren't just placed — they're configured:
- **Load balancers**: choosing the right distribution algorithm
- **Caches**: setting eviction policies and TTLs (freshness vs. hit rate tradeoff)
- **Databases**: indexes, replication mode, connection pool size, shard keys
- **Routing rules**: at gateways, directing traffic based on request metadata. Visual rule builder.

---

## Database Design (Future Feature)

Currently a basic database simulation where entries are stored and retrieved. Goal: evolve into a proper database design mechanic where schema and storage decisions have real performance consequences.

### Core idea

Players don't just place a "database node" — they design how data is stored. Choice of table structure, normalization level, and database type creates tradeoffs affecting query speed, write throughput, storage efficiency, and scalability.

### Database types

**SQL Database**
- Joins across tables (normalized reads)
- Strong consistency (ACID transactions)
- Schema must be defined upfront; migrations required
- Horizontal write scaling is hard (sharding requires careful key design)
- Connection pool limits create bottlenecks

**Key-Value Store (Redis-like)**
- Blazing fast lookups by exact key, useless for anything else
- No queries, no indexes, no joins — just get/set by key
- Ideal for caching, session storage, counters, rate limiting
- Forces players to think about access patterns

**Document Store (MongoDB-like)**
- Flexible schema — no migrations, fields can vary between entries
- Nested data structures (a blog post with embedded comments)
- No joins — multiple queries + combine results in the server
- Good for rapid iteration

**Wide-Column Store (Cassandra-like)**
- Designed for massive write throughput distributed across nodes
- Partition key design is a deep mechanic — pick wrong, get hotspots
- Excellent for time-series data, event logs, activity feeds
- Tunable consistency

**Graph Database**
- Optimized for relationship-heavy data (social networks, recommendations)
- Queries like "friends of friends who liked X" become trivial
- Poor for bulk data or simple key-value lookups
- Natural fit for social media

A player who only knows SQL will struggle with the FPS scenario's event logging (wide-column is better) or the social media scenario's follower graph (graph DB is better).

### Normalization vs denormalization

- **Fully normalized** — storage-efficient, fast writes, reads need joins. SQL with low-to-moderate read load.
- **Denormalized** — fast reads (single table), writes update multiple copies. Read-heavy.
- **Hybrid** — normalize the write path, denormalize into read-optimized views asynchronously. Where message queues and workers become essential — the **CQRS pattern emerges naturally from gameplay**.

### Design decisions as gameplay

- **Blog**: posts and comments in one document (fast reads) or separate tables (normalized)?
- **E-commerce**: order + line items + shipping in one document (fast checkout reads) or normalized (fast inventory updates)?
- **Social media**: profiles in document store, relationships in graph DB, activity feed in wide-column? Or cram everything into SQL and watch it struggle?

### Replication lag

When a player adds read replicas, they should discover this firsthand: a user who writes a post and immediately reads their feed might not see it because the replica hasn't caught up. This teaches eventual consistency through frustration. Naturally motivates:
- **Read-your-own-writes** — route the writing user's reads to the primary
- **Synchronous replication** — replicas stay in sync but writes become slower
- **Tunable consistency** — choose per-query whether you need latest data or can tolerate staleness

### Connection pooling (the database side)

Every database connection is expensive (memory, file descriptors). If 10 server instances each open 50 connections, that's 500 connections — often the actual bottleneck in real systems.

As mechanic:
- Each database has a **max connections** limit
- Each server-to-database wire consumes connections
- When pool is exhausted, new queries queue or fail
- Players learn to right-size pools, use connection pooler nodes (PgBouncer), reduce unnecessary connections

### Hot vs cold data

A blog platform's posts from yesterday get 80% of reads. Posts from 2 years ago get almost none but still take up space and slow down queries. Motivates:
- **Tiered storage** — fast SSD for hot, cheap object storage for archives
- **Data archival** — moving old data to cold storage
- **Cache warming** — preloading frequently accessed data

### Indexes as a mechanic

Adding an index:
- Makes reads on that field faster
- Makes writes slower (index updated on every write)
- Uses additional storage

The player decides which fields to index based on query patterns. Over-indexing slows writes; under-indexing slows reads. A composite index on (user_id, created_at) is different from two separate indexes.

### Schema migrations as events

"Your product team needs a new field on the users table. Migrate without downtime."

One of the most stressful real-world operations and a great in-game challenge. Teaches:
- **Online DDL** — schema changes that don't lock the table
- **Dual-write strategies** — write to old and new schema during migration
- **Blue-green deployments** — new database with new schema, migrate data, cut over
- **Backfill workers** — async jobs that populate the new field for existing rows

### Write-optimized vs read-optimized tables

Players could design separate write and read paths:
- **Write table**: normalized, minimal indexes, fast inserts
- **Read view**: denormalized, heavily indexed, fast queries
- **Sync mechanism**: worker or message queue propagating writes asynchronously

Naturally teaches **CQRS** through gameplay rather than lecture.

### Operational vs analytics (OLTP vs OLAP)

In real systems, internal analysts also need access — and their queries are fundamentally different from customer traffic.

**OLTP** (operational, what user traffic generates): small, fast, targeted. "Get blog post #4827." Hits a few rows in milliseconds.

**OLAP** (analytical, internal teams): large, slow, scanning. "Average order value by region for last 90 days?" Scans millions of rows, can take seconds to minutes.

If a data scientist runs a heavy analytical query directly on the production DB, it competes for the same resources as user traffic. Causes user-facing latency spikes.

**Real-world solutions:**
- **Read replicas for analytics** — route analyst queries to a replica. Simple, but replica still has OLTP-optimized schema
- **Data warehouse** — separate system optimized for analytics. Columnar storage. (Snowflake, BigQuery, Redshift)
- **ETL pipelines** — periodic jobs pulling data from production, transforming for analytics. Cron-driven. Analysts see data minutes/hours old.
- **Change Data Capture (CDC)** — streams every DB change as it happens. Lower latency, more infra
- **Data lake** — raw dump of all data into cheap object storage. Less structured. For ad-hoc queries when questions aren't known in advance

**As game mechanic** — multi-layered challenge:
- **Early game**: analysts query production directly. Works under light load. As traffic scales, latency spikes correlate with analyst activity.
- **Mid game**: add read replica, route analytics there. Works until queries become too complex for OLTP schema.
- **Late game**: build data warehouse, ETL workers or CDC streams. Separate operational and analytical paths entirely.

Potential scenario objectives:
- "Business team needs daily revenue reports — set up an analytics pipeline"
- "Data scientist needs real-time fraud detection — CDC latency under 5 seconds"
- "Analyst accidentally ran a full table scan on production, causing a 30-second outage — prevent this"

### Implementation notes

Future feature building on existing data store. The current `DataEntry` model (key + size) would evolve into something with schema-like properties — table definitions, field types, relationships, index declarations. The simulation would factor these into processing times.
