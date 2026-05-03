# Compute Model & Connection Management

## Overview

This document specifies how CPU resources and database connection management are simulated in the game. The model is designed to teach real-world concepts — thread vs coroutine overhead, connection pool exhaustion, CPU saturation, and the sync vs async tradeoff — through direct gameplay consequences.

## Virtual CPU (vHz)

Each server node has a virtual CPU measured in **vHz** (virtual cycles per second). This is the fundamental compute resource that limits how much work a server can do.

### Compute Budget

Each frame, the server has a compute budget:

```
availableCycles = cpuSpeed_vHz × (dt / 1000)
```

Example: a 50 vHz CPU with a 16ms frame has `50 × 0.016 = 0.8` cycles available that frame.

### Task Compute Cost

Each task in the processing queue has a **computeCost** — the total vHz-cycles it needs to complete. Different operations cost different amounts:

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

These values are tunable per node type and scenario. The key property is that active processing costs cycles, but the costs vary — some operations are cheap, others are expensive.

### CPU Saturation Model

Each frame:
1. Sum the compute demand of all **active** tasks (tasks currently executing, not suspended or waiting)
2. If `totalDemand <= availableCycles`: all tasks progress at full speed. Each task consumes its share of the budget and advances accordingly.
3. If `totalDemand > availableCycles`: CPU is overloaded. All tasks slow down proportionally:
   ```
   slowdownRatio = availableCycles / totalDemand
   each task advances by: taskCost × slowdownRatio
   ```

Example: 10 tasks each needing 4 cycles/sec on a 50 vHz CPU. Total demand = 40, budget = 50 → all tasks run at full speed (budget leftover). Add 5 more tasks → demand = 60, budget = 50 → everything runs at 50/60 = 83% speed. The server visibly slows down.

This replaces the current `effectiveDt = dt * (threads / activeConnections)` with a model based on actual compute demand rather than simple connection count.

### What Consumes CPU vs What Doesn't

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

### Tier 1: Direct Connection (Default)

The simplest and most wasteful model. No pool. Every outbound query creates a fresh connection.

**Lifecycle per query:**
1. **Create connection** — costs compute cycles (3 cycles) + fixed latency overhead (~200ms game time for TCP handshake simulation)
2. **Send query** — costs 1 cycle
3. **Wait for response** — CPU consumed the entire duration (sync behavior). The thread is blocked, doing nothing productive, but occupying CPU capacity.
4. **Process response** — costs 2 cycles
5. **Tear down connection** — costs 1 cycle

**Total overhead per query:** ~7 cycles of compute + 200ms setup latency + full round-trip CPU waste.

**Properties:**
- No configuration needed — it just works
- High per-query overhead from connection setup/teardown
- CPU wasted during the entire DB round-trip (the thread is "busy waiting")
- Simple to understand, terrible at scale

**When the player sees this break:** As query volume increases, the setup/teardown overhead dominates. The CPU utilization bar shows high usage, but most of it is wasted on waiting — not actual processing. Throughput plateaus far below what the CPU speed should theoretically support.

### Tier 2: In-Server Coroutine Pool

The server runs a connection pool as an internal process. Connections are established once and reused across queries. This is the "server as a platform" concept — the pool is a sub-process running inside the server node.

**Player Configuration:**
- **Pool size** — how many persistent connections to maintain per target database
- **Concurrency mode** — sync (threads) or async (coroutines)

**Lifecycle per query:**
1. **Borrow connection** — request a connection from the pool
   - If available: near-zero cost (no setup needed)
   - If pool exhausted: task queues up waiting. Timer frozen, no CPU consumed while waiting for a pool slot.
2. **Send query** — costs 1 cycle
3. **Wait for response:**
   - **Sync mode:** thread blocks. CPU still consumed (just like Tier 1, but without the setup overhead)
   - **Async mode:** coroutine suspends (costs 0.05 cycles for the context switch). CPU is freed. Other tasks can run on the freed cycles. When the response arrives on that connection, the coroutine resumes (another 0.05 cycle context switch).
4. **Process response** — costs 2 cycles
5. **Return connection** — connection goes back to the pool (instant)

**Cost model:**
- **Pool maintenance:** small ongoing compute cost (~0.1 cycles per connection per second) for keepalive and health checks. 20 idle connections = 2 cycles/sec of background CPU usage.
- **Coroutine context switch:** ~0.05 cycles per switch. Cheap but not free. 100 concurrent coroutines switching = 10 cycles/sec just for switching overhead.
- **No setup/teardown per query** — the big win. Eliminates the 3+1 cycle overhead and 200ms latency per query.

**What the player learns:**
- Connection reuse eliminates setup overhead → throughput jumps immediately
- Switching from sync to async frees CPU during waits → same hardware handles dramatically more concurrent queries
- But: too many coroutines × context switch cost = CPU spent on switching instead of actual work
- Pool too small → queries queue up waiting for connections (visible as growing queue)
- Pool too big → idle connections consume maintenance compute for no benefit

**The async revelation:** A 50 vHz server with sync threads might handle 10 concurrent DB queries (each consuming 5 cycles just waiting). Switch to async → those 10 waiting queries consume 0 cycles → the same server now handles 50+ concurrent queries, limited only by pool size and actual processing cost.

### Tier 3: Dedicated Connection Proxy (PgBouncer-style)

A separate node placed on the grid between app servers and databases. It's a dedicated microservice that manages database connections.

**What it does:**
- Accepts many lightweight connections from app servers
- Maintains a smaller pool of real database connections
- Multiplexes: N app server connections → M real DB connections (where M is much less than N)

**Example:**
```
5 app servers × 10 pool connections each = 50 connections to database
→ Proxy consolidates to 15 real DB connections
→ Database sees 15 connections instead of 50
```

**Player Configuration:**
- **Max real connections** — how many actual DB connections to maintain
- **Max client connections** — how many app server connections to accept
- **Pooling mode:**
  - **Transaction mode** — connection returned to the real pool after each query completes. Most efficient multiplexing, but breaks multi-statement transactions (BEGIN...COMMIT sequences won't work because subsequent statements may land on a different real connection).
  - **Session mode** — real connection held for the entire client session. Safer for transactions, but less multiplexing benefit (the connection is reserved even between queries).

**Properties:**
- Extra network hop: adapter latency both ways (app server → proxy → database → proxy → app server)
- Another node to purchase, configure, and pay running costs for
- Dramatically reduces connection pressure on the database
- The database's `maxConnections` limit is the hard constraint this solves

**When the player discovers this need:** They scale to 5+ app servers, each with an in-server pool of 10 connections. The database hits its `maxConnections` limit. New connections are refused. Queries start failing. They learn that the bottleneck isn't CPU or bandwidth — it's connection count at the database. The proxy solves this by collapsing many app-level connections into fewer real ones.

---

## Teaching Arc: The Progression

The three tiers form a natural learning progression:

### Stage 1: "Why is my server slow?"
Direct connections. The CPU bar shows high utilization, but the server is barely processing anything — most cycles are wasted on setup/teardown and waiting. The player thinks they need a faster CPU.

### Stage 2: "Connection pooling helps!"
The player adds an in-server pool (sync mode). Setup/teardown overhead disappears. Throughput improves. But the CPU is still maxed out — now because threads hold CPU during waits. The player thinks they need an even faster CPU.

### Stage 3: "Async changes everything"
The player switches to async coroutines. CPU utilization drops dramatically — the same 50 vHz server that was maxed out at 10 concurrent queries now handles 50+ because waiting queries don't consume cycles. The player learns that the CPU was never too slow — it was being wasted.

### Stage 4: "The database is the bottleneck now"
With async pools, the server can generate queries faster than the database can accept connections. The player scales to multiple servers. Each has its own pool. The database's connection limit becomes the bottleneck. The player places a connection proxy and learns about connection multiplexing.

---

## Interaction with Server Architecture

This compute model integrates with the server-as-a-platform concept from [server-architecture.md](server-architecture.md):

- **Actions** consume compute cycles based on their step costs
- **Cron jobs** consume CPU when they fire — a heavy cron job during peak hours competes with request processing
- **Embedded database** queries are cheap (~0.5 cycles, no network round-trip) — this is part of why monoliths are fast for small workloads
- **Internal events** between actions on the same server cost near-zero compute — no network, no connection overhead

The monolith advantage becomes concrete: everything is in-process, so there's no connection overhead, no network latency, and internal operations are cheap. The microservice cost also becomes concrete: every service-to-service call requires a connection, a network hop, and compute on both sides.

---

## Per-Step Overhead Cost (Anti-Monolith Incentive)

Every action step in a process pipeline carries a small **overhead cost** in vHz cycles, on top of its functional compute cost. This overhead represents the real-world cost of data marshaling, context switching, and pipeline coordination.

| Step Type | Functional Cost | Overhead Cost | Total |
|-----------|----------------|---------------|-------|
| Extract & Format | 4 cycles | +0.5 cycles | 4.5 |
| Query Database (emit) | 1-4 cycles | +0.5 cycles | 1.5-4.5 |
| Send Response | 2 cycles | +0.5 cycles | 2.5 |

The overhead is small enough that a 3-step pipeline barely notices it (1.5 cycles total overhead). But a 10-step monolithic process accumulates 5 cycles of pure overhead — which starts to matter on a 20 vHz CPU.

**Why this matters for gameplay:**

A player who builds one massive process with 8 steps that does everything (extract, validate, transform, query DB1, query DB2, aggregate, format, respond) pays `8 × 0.5 = 4 cycles` of overhead per request. The same work split into two 4-step processes running in parallel pays `2 × (4 × 0.5) = 4 cycles` total overhead — but because they run concurrently, the wall-clock time is halved.

This creates a natural incentive to:
1. **Split large processes** into smaller, focused ones
2. **Enable parallelism** — two short processes can run on different CPU slots simultaneously
3. **Discover microservice patterns** organically — smaller processes are more efficient and independently scalable

The overhead is intentionally small enough that beginners don't notice it, but advanced players optimizing throughput will discover that splitting processes improves performance.

---

## Process Segment Execution

When players design their own request-handling pipelines as node graphs (e.g., Trigger → Extract Fields → Build Query → Query DB → Send 200 OK), the system derives compute costs automatically from the process definition instead of using hardcoded `COMPUTE_COSTS` values.

### Automatic segmentation at external-request nodes

When a process contains a node that emits an external request (e.g., Query DB to a remote IP), that node is a **split point**. Nodes before the split form segment 1, nodes after form segment 2. Between segments, the compute task **hibernates** — consuming zero vHz (async mode) or blocking a thread (sync mode), exactly like `await queryDB()` in real code.

```
Trigger → Extract Fields → Build Query → [QUERY DB] → Send 200 OK
         ╰──────────── Segment 1 ───────────────╯     ╰─ Segment 2 ─╯
              (before external call)                   (after response)
```

### Per-node vHz cost

Each process node type carries a small vHz cost:

| Node Type | vHz Cost | Notes |
|-----------|----------|-------|
| Trigger | 0 | Match only, no compute |
| Extract Fields (splitter) | 1 | Parse packet body |
| Build Query (constructor) | 1 | Serialize fields into query |
| Query DB (send, emit) | 1 | Serialize + send |
| On Response (event) | 0 | Resume point, no compute |
| Send Response | 1 | Build HTTP response |
| Per-step overhead | +0.5 | Pipeline coordination (see above) |

**Segment cost formula**: `sum(node costs) + (stepCount × 0.5)`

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
3. DB response arrives carrying correlation ID → `compute.resumeTask(taskId, segment2Cost, 'respond')`
4. Segment 2 finishes → emit HTTP response

No changes to the ComputeEngine class itself — the only difference is that segment costs are computed from the process graph rather than hardcoded.

### Query correlation ID

Each outbound query packet gets a unique **correlation ID** (e.g., `qcid-{taskId}-{segmentIdx}`) stamped into `PacketMeta`. This ID is opaque — never exposed to the player or the process UI. When a DB response arrives carrying this correlation ID, the server looks up which compute task to resume and which segment to start next.

This mirrors how real async runtimes (tokio, libuv, etc.) use internal futures/handles to wake the correct coroutine when I/O completes. The correlation ID is the "future handle", and the DB response arriving is the "future resolving" that wakes the process.

```
Process A: Trigger → Extract → [Query DB1] → Transform → [Query DB2] → Send OK
                                  │                         │
                          emits qcid-7-1              emits qcid-7-2
                                  │                         │
                      DB1 response ─┘             DB2 response ─┘
                      carries qcid-7-1            carries qcid-7-2
                      → resume task-7             → resume task-7
                        start segment 2             start segment 3
```

**What changes in ServerNode**:
- `waitingTasks` map re-keyed from `userRequestId → taskId` to `queryCorrelationId → { taskId, nextSegmentIndex }`
- Outbound query packets get a `queryCorrelationId` field in `PacketMeta`
- `handleDbResponse` looks up by correlation ID instead of `userRequestId`
- Multiple concurrent processes for the same user request each get independent correlation IDs

### Multiple split points

A process with N external calls produces N+1 segments:

```
Trigger → Extract → [Query DB1] → Transform → [Query DB2] → Send OK
         ╰─ Seg 1 ─╯             ╰── Seg 2 ──╯             ╰ Seg 3 ╯
```

Three segments, two hibernation points. Each segment's cost is independently calculated from its constituent nodes.

### Embedded DB (127.0.0.1) — no split

When Query DB targets `127.0.0.1` (embedded DataStore), the read/write happens synchronously within the same compute tick. No external packet, no correlation ID, no hibernation. The entire process is a single segment:

```
Trigger → Extract → Build → Query DB(embedded) → Send OK
         ╰─────────── Single segment ──────────────────╯
```

The embedded DB node still has its vHz cost (1 cycle), but the process never hibernates.

### Animation in the process UI canvas

Inside the process node-UI canvas, dot animation speed directly represents compute time:

- Dot traversal time per segment = `segmentCost / cpuSpeed` seconds
- Between segments (hibernation), the process canvas shows a "waiting" state — no dots move
- Faster CPU = faster dot animation

The animation is not cosmetic — it is a 1:1 representation of how long the virtual CPU takes to process each segment.

### Per-process thread limit (trigger node)

Each process trigger has a configurable **max threads** value (1–16). This controls how many concurrent instances of this process can execute simultaneously on the server's CPU.

- **Low thread count** (e.g., 1–2): safe, each request gets full CPU attention, but throughput is limited. New requests queue up waiting for a free thread.
- **High thread count** (e.g., 8–16): more parallelism, but all threads share the same vHz CPU budget. If `activeThreads × segmentCost > cpuBudget`, all threads slow down proportionally (CPU saturation). The server visibly grinds under load.

This is the vertical scaling knob: the player is allocating how much of their server's capacity this process can consume. A 20 vHz CPU with 16 threads for a 5-cycle segment means each thread gets `20/16 = 1.25 cycles/frame` — which is below the 5-cycle cost, so each request takes ~4 frames instead of ~1. The player learns that more threads ≠ more throughput once the CPU saturates.

The thread count maps directly to `ComputeEngine.maxSlots` (or a per-process subset of it). The trigger node in the process canvas displays this as an interactive +/- counter.

### Thread instances and dot identity

Each trigger invocation creates a **thread instance** identified by a UUID. This UUID is the identity of that request as it flows through the process pipeline:

- When the trigger fires, a dot appears with a new UUID (e.g., `thread-a3f2`)
- The dot carries this UUID as it moves through the pipeline
- When it reaches a splitter node (e.g., Extract Fields), the single dot splits into N child dots — one per field. All child dots **inherit the parent's UUID**. They have different values (title, body, etc.) but belong to the same thread instance
- When the child dots reach a constructor node (e.g., Build Query), the constructor waits until all N dots with the same UUID have arrived, then recombines them into a single dot. The UUID persists
- The dot continues through the rest of the pipeline with the same UUID until the response is sent

**Why UUIDs matter:**
- **Recombination**: The constructor node needs to know which field dots belong together. Without UUIDs, fields from different concurrent requests could get mixed up
- **Debugging**: The player can click a dot to see its UUID, trace it back to the original request, and understand the full lifecycle
- **Metrics**: Per-thread latency tracking — how long from trigger to response for each UUID

**Visual representation**: The process canvas shows one pipeline graph, but multiple concurrent flows of dots moving through it. Each flow is a thread instance. At high thread counts, the canvas fills with dots — some at the splitter, some at the DB query, some returning — giving the player an intuitive sense of concurrency and pipeline utilization.

This is analogous to how stateless serverless functions work: one function definition, many concurrent invocations, each with its own request context.

---

## Visual Representation

On each server node, in addition to the existing queue bar:

- **CPU bar** — fill bar showing utilization (green < 60%, orange 60-85%, red > 85%). When the CPU is overloaded, the bar is full red and everything visibly slows down.
- **Connection pool indicators** — per-target mini-bars or dot indicators showing `used / max` for each outbound pool. A full pool means queries are waiting.
- **Coroutine count** — small label showing `active / suspended / total` coroutines when in async mode.

---

## Relation to Existing Simulation Code

The current `simulation.ts` has partial implementations that map to this model:

| Current Field | New Role |
|--------------|----------|
| `NodeDef.cpuThreads` | Becomes `cpuSpeed` in vHz |
| `NodeDef.maxConnections` | Max concurrent processing slots (unchanged) |
| `NodeDef.connectionPools` | Outbound pool configuration (extended with sync/async mode) |
| `QueueItem.remainingTime` | Replaced by `computeCost` (vHz cycles remaining) |
| `QueueItem.waitingForPool` | Unchanged (pool exhaustion blocking) |
| `effectiveDt = dt * (threads/active)` | Replaced by vHz budget model |

### New NodeStats Fields

```
cpuUtilization: number         // 0.0-1.0, fraction of vHz budget consumed this frame
cpuSpeed: number               // configured vHz
activeCoroutines: number       // currently executing (consuming CPU)
suspendedCoroutines: number    // waiting for DB response (async mode, not consuming CPU)
```
