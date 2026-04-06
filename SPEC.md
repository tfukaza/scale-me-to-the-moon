# Scale Me to the Moon: Game Specification

A real-time strategy game where you build, scale, and defend backend infrastructure. Think Factorio, but for backend systems.

## Documentation

The full specification is split into focused documents:

| Document | What it covers |
|----------|---------------|
| [Vision & Philosophy](docs/vision.md) | Elevator pitch, why the game exists, time/scale design, scope boundaries |
| [Scenarios](docs/scenarios.md) | Predefined challenges (blog, food delivery, FPS, social media, etc.) |
| [Progression & Tech Tree](docs/progression.md) | No locked tech tree — the player is the research |
| [Metrics & Scoring](docs/metrics.md) | Throughput, uptime, latency, cost efficiency, scoring philosophy |
| [Components](docs/components.md) | All node types: networking, compute, storage, caching, messaging, resilience |
| [Scaling & Economy](docs/scaling.md) | Vertical vs horizontal scaling, costs, revenue, real-time constraints |
| [Traffic & Events](docs/traffic.md) | Request types, traffic patterns, outages, attacks, configuration |
| [Observability](docs/observability.md) | Manual inspection → metrics → dashboards → auto-remediation |
| [Server Architecture](docs/server-architecture.md) | Actions, cron jobs, embedded databases, monolith vs microservices |
| [Compute Model](docs/compute-model.md) | Virtual CPU (vHz), connection pooling tiers, sync vs async, coroutines |
| [Database Design](docs/database-design.md) | Normalization, SQL vs NoSQL tradeoffs, OLTP vs OLAP, indexes (future) |
| [Security & Threats](docs/security.md) | Malicious users, network segmentation, firewalls, breach consequences |
| [User Satisfaction](docs/user-satisfaction.md) | RollerCoaster Tycoon-style peep dashboard, mood states, churn |
| [Multiplayer](docs/multiplayer.md) | Co-op, competitive, and shared incident modes (stretch goal) |
| [Design System](DESIGN.md) | Visual language, typography, colors, canvas styling |
| [POC Scope](POC.md) | Current proof-of-concept implementation boundaries |

## Core Loop

```
Receive traffic → Route traffic → Process requests → Return responses → Earn revenue → Upgrade infrastructure → Repeat
```

## Key Design Principles

1. **All tech is unlocked from the start.** No artificial gating. The player's knowledge is the progression system — they learn what to use by encountering problems that demand it.

2. **Scenarios drive variety.** Different products (food delivery, FPS game, social media) require fundamentally different architectures, forcing the player to learn across the full tech stack.

3. **Beating a scenario is just the beginning.** Scoring rewards better throughput, higher uptime, and lower cost — identical business logic with a superior architecture should score higher.

4. **Infrastructure, not code.** The player architects, connects, and configures. They never write a line of code. Errors are structural (something is down, full, misconfigured, or too slow), not logical.

5. **Real-time pressure.** All changes happen live with traffic flowing. No pausing to reconfigure.
