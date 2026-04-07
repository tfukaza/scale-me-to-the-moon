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
