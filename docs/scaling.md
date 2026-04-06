# Scaling & Economy

## Vertical Scaling

Making a single node more powerful. Every configurable property on a node is a vertical scaling knob:

| Node Type | Scalable Properties |
|-----------|-------------------|
| All nodes | Queue capacity, processing speed |
| Server | Concurrency (thread count), connection pool size |
| Database | Storage capacity (bytes), query speed, connection limit |
| Cache | Storage capacity (bytes), TTL, eviction policy |
| Queue | Buffer size, delivery guarantees (at-most-once vs at-least-once) |
| Load Balancer | Algorithm, max connections |
| Adapters (per-connection) | Bandwidth (bytes/sec) |

Vertical scaling has three hard constraints:

**1. Caps.** Every property has a maximum value. You cannot scale a single node infinitely — this is what motivates horizontal scaling.

**2. Downtime.** Changing a node's configuration may require taking it offline:

- **Hot config** (no downtime): routing rules, load balancer algorithm, cache TTL/eviction policy.
- **Warm restart** (brief downtime, ~2-5 game-seconds): thread count, connection pool size, queue depth limits.
- **Cold upgrade** (full downtime, ~10-15 game-seconds): storage capacity, processing speed tier, adapter bandwidth.

**3. Cost.** Every upgrade costs money. Running costs increase with capacity.

## Horizontal Scaling

Adding more nodes instead of making one node bigger.

- **No downtime** on existing infrastructure — the new node comes online independently.
- **Requires re-wiring**: connect the new node and update routing rules.
- **Creates new complexity**: data consistency, shard key distribution, cache coherence.
- **Also costs money** — purchase cost plus ongoing running cost.

## The Tension

Vertical scaling is simpler (no re-wiring, no distributed system concerns) but has caps and causes downtime. Horizontal scaling avoids downtime and has no hard cap but requires redesigning routing and handling distributed system complexity. The game makes both paths viable.

## Economy

Revenue comes from successfully serving requests. Costs come from buying, running, and upgrading components.

- **Purchase cost**: buying and placing a new node or connection.
- **Running cost**: per-tick cost for each active node, proportional to its capacity and tier.
- **Upgrade cost**: vertical scaling changes cost money on top of the downtime.
- **Revenue**: earned from successfully served user requests.

**The core tension**: infrastructure costs money to run, but without it you can't serve requests to earn money. Over-provisioning bleeds cash. Under-provisioning drops requests and kills reputation.

## Real-Time Constraint

All changes happen live, with traffic flowing. Upgrading a server while it's under load means packets will be dropped during the downtime window. The player must decide: upgrade now and eat the dropped requests, or wait for a quieter moment.

Pause freezes the simulation. The player can inspect and plan but cannot modify anything.
