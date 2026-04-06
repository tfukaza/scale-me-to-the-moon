# Traffic & Events

## Requests

Each request dot carries metadata — HTTP method, endpoint, source region, payload size, and a timeout. Players can inspect any dot to see this data. Load balancers and routing rules can reference these fields to make routing decisions.

## Traffic Patterns

Traffic isn't constant. It follows patterns the player must anticipate and react to:

- **Steady growth** — baseline traffic increases over time. The ever-present pressure.
- **Viral spikes** — sudden traffic bursts announced moments before they hit.
- **Bot swarms** — many requests from similar IPs that need to be identified and rate-limited.
- **Seasonal events** — predictable large-scale surges announced well in advance.
- **Composition shifts** — traffic gradually changes character (more writes, larger payloads, new endpoints), forcing architectural adaptation.

## Events

Events are the "enemies" of this game. They test your architecture's resilience.

### Outages

Infrastructure failures that knock components offline — server crashes, database corruption, network partitions, entire data center outages. Some give brief warnings; others strike without notice. The defense is redundancy: replicas, failover paths, multi-region setups.

### Attacks

Adversarial traffic events — DDoS floods, slowloris connection exhaustion, cache stampedes (a hot key expires and all requests slam the database). The defense is proper tooling: rate limiters, connection timeouts, cache warming.

### Operational Challenges

Scenario-based missions — migrating a database with zero downtime, rolling out a schema change, passing a compliance audit, or cutting infrastructure costs without violating your SLA.

## Connections

- Components are connected by drawing wire paths on the grid (Factorio-style).
- Connections have **bandwidth** (max throughput) and **latency** (added delay).
- Connections can be upgraded for higher bandwidth.

## Configuration & Strategy

Components aren't just placed — they're configured:

- **Load balancers**: choosing the right distribution algorithm.
- **Caches**: setting eviction policies and TTLs (freshness vs. hit rate tradeoff).
- **Databases**: adding indexes, choosing replication mode, sizing connection pools, picking shard keys.
- **Routing rules**: at gateways, directing traffic based on request metadata. Presented as a visual rule builder.
