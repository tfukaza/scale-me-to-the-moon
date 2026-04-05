# Scale to the Moon: Game Specification

## Elevator Pitch

A real-time strategy game where you build, scale, and defend backend infrastructure. Start with one server, one database, and one gateway. As your website explodes in popularity, expand your architecture to handle the load — add caches, load balancers, worker queues, replica databases, and more. Think Factorio, but instead of conveyor belts and assembly machines, you're wiring up the backend systems that power the internet.

## Why This Game Exists

Games like Factorio are beloved because they distill the *fun* part of engineering — high-level systems design, optimization, scaling — and strip away the tedious parts (off-by-one bugs, dependency breakages, flaky CI). This game does the same for backend engineering specifically. The player never writes a line of code. They architect, connect, configure, and react.

Secondary goal: a player who finishes this game should walk away with genuine intuition for how backend systems work — load balancing strategies, caching layers, database replication, queue-based processing, failover, and distributed systems tradeoffs.

---

## Time and Scale

The game deliberately inflates time and deflates scale so that architectural decisions are visible and manageable.

**Time is inflated.** In reality, a request round-trip takes milliseconds. In the game, packets visibly crawl across edges over seconds and sit in processing queues long enough for the player to observe them. This makes every bottleneck, every queue backup, every timeout something the player can see and react to. The ratios between components are realistic (internal network is ~5x faster than the public internet hop; servers process slower than gateways; etc.) — it's just the absolute timescale that's stretched.

**Scale is deflated.** A real website might handle millions of requests per second with queue depths in the thousands. The game compresses this: a busy system might see 10-50 requests per second, queue capacities are in the single digits to low tens, and the player can track individual dots. This is essential — the game teaches backend concepts through direct observation, not dashboards of aggregate numbers. If a queue has capacity 8 and is currently at 7, the player feels that pressure viscerally. If the queue had capacity 80,000 and was at 70,000, the same situation would be invisible without a chart.

The combination means: the player sees every packet, feels every bottleneck, and makes architectural decisions based on what they can directly observe — which is exactly how the game teaches backend intuition.

---

## Scope: Infrastructure, Not Application Logic

This game is about **infrastructure-level** design, not application-level programming. The boundary:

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

If the infrastructure is up and properly wired, requests succeed. The game doesn't simulate "the database returned the wrong data" or "the blog post doesn't exist" — those are application concerns. Errors in this game are always structural: something is down, full, misconfigured, or too slow.

---

## Core Gameplay Loop

```
Receive traffic → Route traffic → Process requests → Return responses → Earn revenue → Upgrade infrastructure → Repeat
```

1. **Traffic arrives** at your gateway as visible dots flowing along network lines.
2. You must have infrastructure wired up to **route, process, and respond** to each request.
3. Successfully handled requests earn **revenue** (the game's currency).
4. Failed/dropped/timed-out requests lose you **reputation** (effectively your HP).
5. Spend revenue to **buy and place new components**, upgrade existing ones, or unlock new technologies.
6. Traffic volume and complexity increase over time, demanding continuous scaling and optimization.

---

## Visual Style

The primary game view is a **network topology diagram come to life**:

- **Nodes** are rectangles or rounded squares representing components (servers, databases, caches, etc.). Each has a visual status indicator (green = healthy, yellow = stressed, red = overloaded/down).
- **Edges** are lines/cables connecting components. Traffic flows along them as **animated dots**.
- **Dots** (requests) are color-coded by type and flow in real time from the internet through your infrastructure.
- **The Internet** is represented as a cloud shape on one edge of the screen, from which request dots originate.
- Zooming out shows your full architecture. Zooming in shows per-component detail.

Clean, dark-themed, reminiscent of a monitoring dashboard (Grafana/Datadog aesthetic). Minimalist but information-dense. The beauty comes from watching a well-designed system handle traffic smoothly — dots flowing like water through a well-built pipeline.

---

## Components

Each component is a node you can place on the board and wire to other components. Components unlock progressively through a tech tree as you advance through the game.

### Networking & Routing

- **DNS** — The very first step in the request lifecycle. Resolves your domain to an IP. Later upgrades to GeoDNS for routing users to the nearest region.
- **Gateway** — Entry point from the internet. All external traffic arrives here first.
- **Load Balancer** — Distributes incoming traffic across multiple servers. Configurable algorithm (e.g., round-robin, least-connections, IP-hash, weighted).
- **Reverse Proxy** — Sits in front of servers. Handles SSL termination, compression, rate limiting.
- **API Gateway** — Smart routing layer: authentication, rate limiting, request transformation, API versioning. An advanced replacement for the basic gateway.
- **Firewall / WAF** — Security filtering layer. Inspects incoming traffic and blocks malicious requests before they reach your infrastructure.
- **CDN Node** — Serves static assets without hitting your servers.
- **Rate Limiter** — Protects against abuse and traffic floods.

### Compute

- **Web Server** — Processes HTTP requests. Runs application logic.
- **WebSocket Server** — Handles persistent, bidirectional connections for real-time features (chat, live updates, notifications). Unlike normal HTTP, these connections stay open — a fundamentally different traffic pattern.
- **Worker** — Pulls jobs from a queue and processes them asynchronously.
- **Scheduled Task / Cron** — Jobs that fire on a timer, not triggered by incoming requests. Report generation, data cleanup, periodic aggregation.

### Authentication

- **Auth Service** — Dedicated authentication/authorization layer. Validates tokens, manages sessions (JWT, OAuth). Some requests require auth before processing — without this component, authenticated requests either fail or bottleneck your servers doing auth inline.

### Data Storage

- **SQL Database** — Traditional relational persistent storage.
- **NoSQL Database** — Key-value or document store. Higher throughput for simple lookups, no joins.
- **Database Replica** — Read-only copy of a database. Reduces load on the primary.
- **Sharded Database** — Horizontally partitioned database. Configurable shard key.
- **Object Storage** — Blob storage for files, images, videos. Cheap, high-capacity, high-latency.
- **Data Warehouse** — Analytics database for reporting, separate from production.
- **Backup System** — Periodically snapshots databases. When a database corruption event hits, recovery time depends on whether you invested in backups and how recent they are.

### Caching

- **In-Memory Cache** — Sits between servers and database. Serves frequent reads from memory. Configurable TTL and eviction policy (e.g., LRU, LFU).
- **Distributed Cache** — Cache with replication and partitioning for larger-scale setups.

### Async & Messaging

- **Worker Queue** — Decouples slow tasks (email sending, image processing) from the request-response cycle. Requests drop a job and return immediately.
- **Message Broker** — Pub/sub system for event-driven architecture. Decouples services from each other.

**Note on queues as a game mechanic:** Every node in the game has an internal processing queue — packets arrive, wait, get processed, and the node decides what to emit. This queue is not just an implementation detail; it's an exposed game mechanic. The player should be able to see queue depth on each node and, in later stages, configure queue behavior: max queue size (what happens when it's full — drop? backpressure?), priority ordering (FIFO vs. priority queue based on packet metadata), concurrency (how many packets a node processes in parallel), and retry policies (what happens when downstream is unavailable). Queue design is a core backend skill — choosing between at-most-once vs. at-least-once delivery, deciding buffer sizes, handling backpressure — and the game should make these decisions tangible and consequential.

### Resilience & Orchestration

- **Circuit Breaker** — When a downstream service starts failing, the circuit breaker trips and stops sending traffic to it, preventing cascade failures. Visually, the player sees the circuit "open" and traffic reroute.
- **Auto-Scaler** — Automatically spins up/down server instances based on load.
- **Service Mesh** — Manages service-to-service communication: retries, timeouts, observability.
- **Service Discovery** — Services auto-register and find each other dynamically. Without it, you manually wire every connection. Becomes important as your architecture grows into microservices.
- **Multi-Region Cluster** — Duplicate infrastructure in a second geographic region for redundancy and latency reduction.
- **Search Index** — Full-text search engine. Offloads search queries from the database.

### Observability

Observability is not just a component category — it's a **core game mechanic with its own progression arc**. See the dedicated section below.

---

## Observability: From Manual Inspection to Automated Ops

This is one of the game's key progression systems. It mirrors how real-world backend teams evolve from "SSH into the box and check" to sophisticated automated monitoring and alerting.

### Early Game: Manual Inspection

At the start, you have **no monitoring tools**. The only way to know what's happening is to click on individual components and inspect them yourself — check a server's connection count, look at a database's query queue, hover over dots to see if they're timing out. You are the monitoring system.

This is intentionally tedious. When an outage event hits, you're scrambling — clicking around trying to find which component broke, just like an engineer SSHing into boxes at 3 AM.

### Mid Game: Metrics & Logs

As you progress, you unlock observability components that you place and wire into your infrastructure:

- **Log Collector** — Attach to any component to capture its event stream. Without it, a component's history is invisible to you — you only see its current state. With it, you can scroll back and see what happened leading up to a failure.
- **Metrics Agent** — Attach to any component to track its key numbers over time (request rate, error rate, latency, queue depth, CPU, memory). Gives you mini time-series graphs on each monitored component.
- **Log Aggregator** — Collects logs from multiple Log Collectors into a single searchable feed. Without this, you're checking logs component by component. With it, you get a unified view.

### Late Game: Dashboards, Alerts, and Automation

This is where it gets powerful. The player designs their own monitoring system:

- **Dashboard** — A custom panel the player builds by dragging in metrics from any monitored component. You choose what to display: maybe you want to see all database query rates side by side, or a combined view of error rates across every server. The dashboard is *yours* — you decide what matters. This is the game's equivalent of building a Grafana dashboard.
- **Alert Rules** — The player defines conditions that trigger alerts. For example: "If error rate on any server exceeds 5% for 10 seconds, flash a warning." Or: "If database queue depth exceeds 80% capacity, alert immediately." You are designing the metrics and thresholds — the game doesn't hand them to you.
- **Auto-Remediation** — The most advanced tier. Wire an alert to an action: "If server health check fails, automatically reroute traffic away from it." Or: "If cache hit rate drops below 50%, automatically increase TTL." This is the endgame equivalent of automated runbooks — your infrastructure starts healing itself.

### Why This Matters for Gameplay

The observability progression creates a satisfying arc that parallels the infrastructure scaling:

- **Stage 1-2**: Your system is small enough to inspect manually. You *are* the monitoring.
- **Stage 3-4**: Things are too complex to eyeball. You start placing metrics agents and log collectors to keep up. Missing a problem because you weren't looking at the right component teaches you the value of coverage.
- **Stage 5-6**: You build dashboards and alert rules. An outage hits but you catch it in seconds because your alert fires — instead of discovering it 30 seconds later when reputation has already tanked.
- **Stage 7-8**: You set up auto-remediation. A server crashes and traffic seamlessly reroutes before you even notice. Your system has become self-healing.

This also creates interesting economic tension: observability components cost money to buy and run, but *not* having them costs you more in missed problems and slow response times. The player learns that monitoring is an investment, not overhead — a real-world lesson.

---

## Connections

- Components are connected by dragging a line from one node's output port to another node's input port.
- Connections have **bandwidth** (max throughput) and **latency** (added delay).
- Connections can be upgraded — thicker lines visually indicate higher bandwidth, and dots visibly slow down on high-latency connections.

---

## Traffic

### Requests

Each request dot carries metadata — things like HTTP method, endpoint, source region, payload size, and a timeout. Players can inspect any dot to see this data. Load balancers and routing rules can reference these fields to make routing decisions.

### Traffic Patterns

Traffic isn't constant. It follows patterns the player must anticipate and react to. Examples:

- **Steady growth** — baseline traffic increases over time. The ever-present pressure.
- **Viral spikes** — sudden traffic bursts announced moments before they hit.
- **Bot swarms** — many requests from similar IPs that need to be identified and rate-limited.
- **Seasonal events** — predictable large-scale surges announced well in advance.
- **Composition shifts** — traffic gradually changes character (more writes, larger payloads, new endpoints), forcing architectural adaptation.

---

## Configuration & Strategy

Components aren't just placed — they're configured. The strategic depth comes from tuning these settings. Examples:

- **Load balancers**: choosing the right distribution algorithm for your workload.
- **Caches**: setting eviction policies and TTLs (freshness vs. hit rate tradeoff).
- **Databases**: adding indexes (faster reads vs. slower writes), choosing replication mode (sync vs. async), sizing connection pools, picking shard keys.
- **Routing rules**: at gateways, setting up rules to direct traffic based on request metadata (endpoint, region, payload size, auth status, etc.). Presented as a visual rule builder, not code.

---

## Events

Events are the "enemies" of this game. They test your architecture's resilience.

### Outages

Infrastructure failures that knock components offline — server crashes, database corruption, network partitions between components, entire data center outages. Some give brief warnings; others strike without notice. The defense is redundancy: replicas, failover paths, multi-region setups.

### Attacks

Adversarial traffic events — DDoS floods, slowloris connection exhaustion, cache stampedes (a hot key expires and all requests slam the database at once). The defense is proper tooling: rate limiters, connection timeouts, cache warming strategies.

### Operational Challenges

Scenario-based missions that simulate real backend work — migrating a database with zero downtime, rolling out a schema change across dependent services, passing a compliance audit, or cutting infrastructure costs without violating your SLA.

---

## Progression

The game is structured as a series of escalating stages. You start as a **personal blog** handling a trickle of traffic with a bare-bones setup, and progress through stages of increasing scale and complexity — a growing site, a startup launch, going viral, enterprise scale — until you're an **internet giant** orchestrating a massive distributed system under constant pressure.

Each stage:
- Introduces new traffic volumes and patterns.
- Unlocks new components through a **tech tree** (you can't skip ahead; you learn each layer).
- Has objectives and a star rating based on uptime, latency, and cost efficiency.

A **sandbox mode** lets players access all components from the start, set custom traffic, and experiment freely without pressure.

---

## Economy

Revenue comes from successfully serving requests. Costs come from buying, running, and upgrading components. This creates constant tension: you need infrastructure to earn money, but infrastructure costs money to run. Over-provisioning bleeds cash. Under-provisioning drops requests and kills reputation.

---

## Multiplayer (Stretch Goal)

- **Co-op**: Two players manage the same infrastructure, splitting responsibilities (e.g., routing vs. data layer).
- **Competitive**: Both players run competing services drawing from the same traffic pool — better performance steals market share.
- **Shared Incident**: Both players face the same disaster. Compare responses afterward.

---

## Summary

Scale to the Moon turns the whiteboard system design interview into a living, breathing strategy game. Players learn real backend concepts — not by reading about them, but by experiencing the consequences of their design decisions in real time. A poorly placed cache is not a wrong answer on a quiz; it's a pile-up of requests you can *see* backing up and a latency number you can *watch* climbing. That feedback loop — design, observe, iterate — is what makes both Factorio and real engineering satisfying. This game captures that loop for backend systems, minus the off-by-one errors.
