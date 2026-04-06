# Metrics & Scoring

## Core Metrics

Every scenario tracks these metrics in real time, visible to the player via the HUD and dashboards:

### Throughput
- **Requests served** — total successfully completed requests
- **Requests per second** — current serving rate
- **Peak throughput** — highest sustained RPS achieved

### Reliability
- **Uptime** — percentage of time the system was able to serve requests without dropping them. Measured as: `1 - (seconds_with_drops / total_seconds)`. A system that drops even one request per second during a 10-second window takes a significant hit.
- **Error rate** — percentage of requests that failed (dropped, timed out, or returned errors)
- **Drop count** — total requests dropped due to full queues or missing routes

### Latency
- **Average latency** — mean time from request arrival to response delivery
- **P95 / P99 latency** — tail latency percentiles (the experience of the worst-served users)
- **Bad latency count** — requests that completed but exceeded the user's tolerance threshold

### Cost Efficiency
- **Total cost** — cumulative infrastructure spending
- **Cost per request** — total cost / requests served
- **Revenue** — earned from successfully served requests (future: tied to economy system)

## Scoring Philosophy

Beating a scenario (meeting the minimum win condition) is just the beginning. The scoring system rewards architectures that go beyond "it works" into "it works well":

**Same business logic, better architecture.** Two players can both serve a social media workload, but the one who achieves 3x throughput with 99.9% uptime on half the infrastructure cost has built a fundamentally better system. The score should reflect this.

**No single optimal score.** Scoring considers multiple dimensions. A player who maximizes throughput at the cost of high latency scores differently than one who minimizes latency at lower throughput. The scoring surface is multi-dimensional, not a single number.

**Scenario-specific weighting.** Different scenarios weight metrics differently:
- FPS game: latency is king (P99 matters most)
- Video platform: throughput and cost efficiency dominate
- E-commerce: reliability (uptime, zero dropped orders) is weighted heavily
- Chat app: connection count and message delivery rate

## Leaderboards (Future)

Per-scenario leaderboards ranked by composite score. Players can filter by different optimization targets (best uptime, cheapest architecture, highest throughput) to see different strategies.

## Post-Scenario Report

After completing (or failing) a scenario, the player sees a detailed breakdown:
- Time-series graphs of throughput, latency, error rate, and cost over the session
- Identification of bottlenecks ("Database was the bottleneck 62% of the time")
- Comparison to the scenario's target metrics
- Suggestions for improvement ("Adding a cache layer could reduce database load by ~40%")
