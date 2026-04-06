# Server Architecture: Actions, Cron Jobs, and Monolith vs Microservices

## Overview

Servers in the game evolve from simple "receive packet → route packet" nodes into general-purpose compute platforms. A server is a programmable environment that can run multiple actions triggered by different conditions, host its own embedded database, and execute scheduled tasks — all within a single node.

This generalization naturally enables the player to discover the monolith vs microservice spectrum through gameplay, without the game prescribing either approach.

## The Action System

An **action** is a generic unit of work. Instead of the current system where servers only have routing rules (match packet → emit packet), actions are the building block for all server behavior.

### Action Definition

Each action has:
- **Trigger** — what causes it to run
- **Steps** — what it does (a sequence of operations)
- **Name / label** — for the player's reference

### Trigger Types

**Packet match** (current behavior, generalized):
- Match on incoming packet metadata (method, endpoint, purpose, etc.)
- Identical to current routing rules but now one of several trigger types
- Example: "When a POST /api/posts request arrives..."

**Cron schedule** (new):
- Runs at a fixed interval (every N game-seconds)
- Not triggered by incoming traffic — runs independently
- Example: "Every 60 seconds, aggregate metrics and send to the data warehouse"

**Internal event** (new):
- Triggered by another action completing within the same server
- Enables chaining: action A finishes → triggers action B
- Near-zero latency since it's in-process
- Example: "After writing a blog post to the embedded DB, trigger a cache invalidation"

**Queue drain** (new):
- Triggered when items are available in an internal work queue
- The server processes items at its own pace, decoupled from request timing
- Example: "Process pending thumbnail generation jobs one at a time"

### Action Steps

Each action consists of one or more steps executed in sequence:

- **Send packet** — emit a packet to a specific IP address (current behavior)
- **Query embedded DB** — read from the server's local database
- **Write embedded DB** — write to the server's local database
- **Wait for response** — block until a response packet arrives from a downstream service
- **Enqueue internally** — add a job to an internal work queue for later processing
- **Emit internal event** — trigger another action on the same server
- **Transform / compute** — process data (takes processing time proportional to complexity)

## Cron Jobs

Cron jobs are actions with a schedule trigger. They model real-world periodic tasks:

### Use Cases

- **Data aggregation** — periodically scan a database and compute summary statistics, write results to a warehouse or cache
- **Cache warming** — pre-populate caches before peak hours so users don't hit cold cache misses
- **Cleanup** — delete expired sessions, archive old data, purge stale cache entries
- **Health checks** — periodically ping downstream services and update an internal health registry
- **Replication sync** — batch-copy data from a primary database to replicas or analytics stores
- **Report generation** — compile daily/weekly reports (ties into the analytics mechanic in database-design.md)
- **Certificate renewal** — rotate credentials before they expire (ties into security.md)

### Configuration

- **Interval**: how often the job runs (in game-seconds)
- **Action**: which action to execute
- **Jitter**: optional random offset to prevent all cron jobs from firing simultaneously (thundering herd)
- **Enabled/disabled**: toggle without deleting the configuration

### Resource Impact

Cron jobs consume the same server resources (queue slots, processing time) as request-handling actions. A server running expensive cron jobs during peak traffic hours will have less capacity for user requests. The player learns to:
- Schedule heavy jobs during low-traffic periods
- Move expensive periodic work to dedicated worker servers
- Balance cron frequency against resource cost

## Embedded Database

Each server can optionally host an **embedded database** — a lightweight, in-process data store (analogous to SQLite in the real world).

### Properties

- **Near-zero latency** — no network hop, no adapter overhead. Reads and writes are practically instant compared to querying an external database over the network.
- **Limited capacity** — bound by the server's own resources. Much smaller than a dedicated database node.
- **No external access** — other servers cannot query this database. Data is local to this server only.
- **Tied to server lifecycle** — if the server goes down, the embedded database goes down with it. Data survives restarts (warm restart) but not crashes or cold upgrades unless backed up.
- **No replication** — there's no built-in way to replicate an embedded database. If you need the same data on two servers, you must sync it yourself (via packets/events).

### When It's Useful

- **Session storage** — store user sessions locally instead of hitting an external Redis. Fast, but requires sticky sessions (same user must hit the same server).
- **Local cache** — cache frequently accessed data without a separate cache node. Simpler topology but no shared cache across instances.
- **Configuration / state** — store server-local state like rate limiting counters, circuit breaker status, feature flags.
- **Monolith database** — in a monolithic architecture, the server's embedded DB can serve as the primary data store for small-to-medium workloads.

### Limitations as Gameplay

The embedded database is deliberately constrained to create tradeoffs:
- It's fast but small — eventually the player outgrows it
- It's private — you can't share data between servers without explicit syncing
- It's fragile — server failure = data loss (without backup)
- It doesn't support advanced features (replication, sharding, analytics queries)

These limitations naturally push the player toward external databases as they scale — but for small workloads or local state, the embedded DB is simpler and faster.

## Monolith vs Microservices: Emergent Architecture

The action system and embedded database together enable a spectrum of architectures. The game never labels these or tells the player which to use — they discover what works through experimentation.

### The Monolith

A single server node with:
- Multiple actions handling different request types (blog reads, blog writes, user auth, search)
- An embedded database storing all application data
- Cron jobs for periodic tasks (cleanup, aggregation)
- Internal events chaining actions together (write post → update search index → invalidate cache)

**Advantages the player discovers:**
- Simple topology — one server, one database, minimal wiring
- Fast internal communication — actions trigger each other with near-zero latency
- Easy to reason about — everything is in one place
- Cheap — one node to purchase and run
- Consistent — embedded DB reads always see the latest writes (no replication lag)

**Problems the player hits as traffic grows:**
- Single point of failure — server crash takes down everything
- Can't scale independently — if search queries are heavy, you can't add more search capacity without adding more of everything
- One queue — all request types compete for the same processing slots. An expensive search query blocks a fast blog read.
- Embedded DB limits — storage capacity maxes out, no replication for redundancy
- Upgrade downtime — upgrading the server takes down ALL functionality, not just one service

### The Microservices Path

The player splits their monolith by moving actions to separate servers:
- Blog service (server + external database)
- Auth service (server + external database)
- Search service (server + search index)
- Each with its own wires, adapters, and independent scaling

**Advantages the player discovers:**
- Independent scaling — add more search servers without touching the blog service
- Isolated failures — search service crash doesn't affect blog reads
- Independent queues — each service has its own processing capacity
- Flexible database choices — SQL for auth, document store for blog posts, search index for queries
- Independent upgrades — upgrade one service at a time with no global downtime

**Problems the player hits:**
- Higher latency — every service-to-service call is a network hop (adapters, latency, potential packet loss)
- More infrastructure — more nodes, more wires, more adapters, higher running cost
- Distributed data — data that was in one embedded DB is now across multiple databases. Need to keep them in sync. Replication lag becomes real.
- More failure modes — network partitions between services, cascading failures, partial outages
- Configuration complexity — more routing rules, more adapters to configure, more things that can be misconfigured

### The Spectrum

Most real-world architectures aren't purely monolith or purely microservices. The player might discover hybrid approaches:

- **Modular monolith** — one server with well-organized actions, but external databases for scale. Fast internal communication, external data durability.
- **Selective extraction** — start monolith, extract only the services that need independent scaling. Blog reads and writes stay together; search becomes its own service because it has very different scaling characteristics.
- **Shared database** — multiple servers that all connect to the same external database. Some independence in compute, shared data layer. Simpler than full microservices but introduces connection pool contention.

### Why This Is a Good Game Mechanic

The monolith vs microservices debate is one of the most contentious topics in backend engineering. By letting the player experience both approaches — not through documentation but through direct consequences — the game teaches the real tradeoffs:

- Monolith is the right choice when you're small. The player who starts with microservices wastes money and complexity on infrastructure they don't need yet.
- Microservices become necessary when you outgrow the monolith. The player who refuses to split eventually hits a wall where one server can't handle the diverse workload.
- The transition itself is a gameplay challenge. "How do I extract the search functionality from my monolith into its own service without downtime?" is a real engineering problem that becomes a real game challenge.

## Implementation Notes

The current routing rule system in `simulation.ts` is the seed for the action system. The generalization path:
1. Rename "routing rules" to "actions" with the current packet-match trigger
2. Add cron trigger type (interval-based firing)
3. Add embedded database per server (reuse existing DataEntry model, scoped to the server node)
4. Add internal event triggers (action completion → fire another action)
5. The UI evolves from a simple rule list to an action editor with trigger type selector

See [compute-model.md](compute-model.md) for the virtual CPU (vHz) resource system, connection pooling tiers (direct → in-server pool → dedicated proxy), and the sync vs async coroutine model that determines how CPU cycles are consumed during database round-trips.
