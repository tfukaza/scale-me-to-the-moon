# Scale Me to the Moon: Game Specification

A real-time strategy game where you build, scale, and defend backend infrastructure. Think Factorio, but for backend systems.

## Documentation

The full specification is split into focused documents:

| Document | What it covers |
|----------|---------------|
| [Vision & Philosophy](docs/game/vision.md) | Elevator pitch, why the game exists, time/scale design, scope boundaries |
| [Gameplay](docs/game/gameplay.md) | Scenarios, progression (no tech tree), metrics & scoring, components catalog, multiplayer |
| [Infrastructure](docs/game/infrastructure.md) | Compute model (vHz), server architecture (actions, cron, embedded DB), scaling & economy, traffic, database design |
| [Security & Observability](docs/game/security-observability.md) | Threats, network segmentation, firewalls, monitoring progression arc |
| [User System](docs/game/user-system.md) | Agent engine, satisfaction & player-facing UX, blog scenario worked example, satisfaction math |
| [Rendering Framework](docs/game/rendering-framework.md) | Unified node + connection rendering: design (what/why) and phased implementation plan |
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
