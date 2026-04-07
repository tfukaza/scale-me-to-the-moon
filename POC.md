# Scale Me to the Moon: POC

## Goal

Demonstrate the core game loop: a living network topology where packets flow through infrastructure, nodes process them according to player-configured rules, and misconfiguration has visible consequences.

## Tech Stack

- **SvelteKit** — web framework
- **PixiJS v8** — WebGL canvas for nodes, edges, and animated dots (graphics-intensive)
- **Svelte components** — all UI overlays: HUD, side panels, rule editor (DOM-based)

## Demo Scenario: Simple Blog

Three users (Alice, Bob, Charlie) interact with a blog platform. Two request types:

| Request | Method | Endpoint | Server Action | DB Operation |
|---------|--------|----------|--------------|-------------|
| **Upload blog** | POST | `/api/blog/upload` | Write to DB | Red dot (write) |
| **Read blog** | GET | `/api/blog/read` | Query DB | Green dot (query) |

All requests follow the same infrastructure path: Internet → Gateway → Server → Database → back.

### What the demo shows

- Packets carry HTTP metadata (method, endpoint, status code)
- The server routes packets based on player-configurable rules (Factorio-style sorting)
- DB write requests are red dots, read requests are green dots, HTTP traffic is black
- Responses must carry a valid HTTP 200 status to satisfy the user — no shortcuts
- Misconfigurations (wrong rules, wrong IPs) cause real consequences: dropped packets, timeouts
- Each node and adapter has an IP address (hardcoded for now, DNS discovery in the future)

## Architecture

### Topology (fixed for this POC)

```
Internet ──── Gateway ──── Server ──── Database
10.0.0.1    10.0.0.2    10.0.1.2    10.0.2.2
            10.0.1.1    10.0.2.1
```

Each connection has two dedicated adapters (one per end), each with its own IP. Full duplex.

### Simulation Model

**Message-passing, not persistent requests.** A user sends a request and waits. The packet is consumed at each node. Each node decides what new packets to emit. The "request" that enters the gateway is a different packet instance than the "write" that goes to the database.

**Three processing stages per node:**
1. Receive adapter pulls packets from wire into receive buffer (fixed 100ms network tick)
2. Processing queue runs node logic (smooth countdown per frame)
3. Send adapter pushes packets from send buffer onto wire (fixed 100ms network tick)

**Bandwidth model:** Adapters have a byte-per-second capacity. Packets have sizes (1/2/4/8 game bytes). Budget accumulates across ticks — large packets wait for enough credit.

**Server routing rules:** The server's `nodeEmit` is driven by player-configurable rules, not hardcoded logic. Rules match on HTTP method, endpoint, and packet purpose, then emit to a target IP. First match wins, no match = drop.

### Default Server Rules

```
IF POST /api/blog/upload [request]  → write to 10.0.2.2 (Database)
IF GET  /api/blog/read   [request]  → query to 10.0.2.2 (Database)
IF [query_response]                 → response to 10.0.1.1 (Gateway)
IF [write_ack]                      → response to 10.0.1.1 (Gateway)
```

## UI

- **Canvas** (PixiJS): nodes with icons, edges with port circles, animated dots, dotted grid background
- **Traffic slider** (Svelte): top-right, 0.1–50 req/s
- **HUD bar** (Svelte): bottom, shows served/active/latency/timeouts/drops
- **Side panel** (Svelte): click any node to inspect IPs, stats, and (for servers) edit routing rules

## Scope Boundaries

This POC operates at the **infrastructure level**. If the infrastructure is up and properly wired, requests succeed. We do not simulate:

- Application-level errors (blog post not found, invalid input, permission denied)
- Business logic (what the blog app actually does with the data)
- Content of database responses (the DB always acks successfully if it's up)

Errors in this game are structural: something is down, full, misconfigured, or too slow.

## What This POC Does NOT Include

- Placing/removing/adding components (fixed topology)
- Economy or currency
- Events/disasters (outages, DDoS)
- Multiple servers or databases
- Caching, load balancing, worker queues
- Observability tools (monitoring, alerts, dashboards)
- DNS service discovery (IPs are hardcoded)
- Progression or stages

