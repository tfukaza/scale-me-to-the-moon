# Components

Each component is a node you can place on the board and wire to other components.

## Networking & Routing

- **DNS** — Resolves your domain to an IP. Later upgrades to GeoDNS for routing users to the nearest region.
- **Gateway** — Entry point from the internet. All external traffic arrives here first.
- **Load Balancer** — Distributes incoming traffic across multiple servers. Configurable algorithm (round-robin, least-connections, IP-hash, weighted).
- **Reverse Proxy** — Sits in front of servers. Handles SSL termination, compression, rate limiting.
- **API Gateway** — Smart routing layer: authentication, rate limiting, request transformation, API versioning. An advanced replacement for the basic gateway.
- **Firewall / WAF** — Security filtering layer. Inspects incoming traffic and blocks malicious requests.
- **CDN Node** — Serves static assets without hitting your servers.
- **Rate Limiter** — Protects against abuse and traffic floods.

## Compute

- **Web Server** — Processes HTTP requests. Runs application logic.
- **WebSocket Server** — Handles persistent, bidirectional connections for real-time features. Unlike HTTP, these connections stay open — a fundamentally different traffic pattern.
- **Worker** — Pulls jobs from a queue and processes them asynchronously.
- **Scheduled Task / Cron** — Jobs that fire on a timer, not triggered by incoming requests.

## Authentication

- **Auth Service** — Validates tokens, manages sessions. Some requests require auth before processing — without this component, authenticated requests either fail or bottleneck your servers.

## Data Storage

- **SQL Database** — Traditional relational persistent storage.
- **NoSQL Database** — Key-value or document store. Higher throughput for simple lookups, no joins.
- **Database Replica** — Read-only copy of a database. Reduces load on the primary.
- **Sharded Database** — Horizontally partitioned database. Configurable shard key.
- **Object Storage** — Blob storage for files, images, videos. Cheap, high-capacity, high-latency.
- **Data Warehouse** — Analytics database for reporting, separate from production.
- **Backup System** — Periodically snapshots databases. Recovery time depends on backup freshness.

## Caching

- **In-Memory Cache** — Sits between servers and database. Serves frequent reads from memory. Configurable TTL and eviction policy (LRU, LFU).
- **Distributed Cache** — Cache with replication and partitioning for larger-scale setups.

## Async & Messaging

- **Worker Queue** — Decouples slow tasks from the request-response cycle. Requests drop a job and return immediately.
- **Message Broker** — Pub/sub system for event-driven architecture. Decouples services from each other.

## Resilience & Orchestration

- **Circuit Breaker** — Stops sending traffic to a failing downstream service, preventing cascade failures.
- **Auto-Scaler** — Automatically spins up/down server instances based on load.
- **Service Mesh** — Manages service-to-service communication: retries, timeouts, observability.
- **Service Discovery** — Services auto-register and find each other dynamically.
- **Multi-Region Cluster** — Duplicate infrastructure in a second geographic region.
- **Search Index** — Full-text search engine. Offloads search queries from the database.

## Queue Mechanics

Every node in the game has an internal processing queue. This is an exposed game mechanic:
- **Queue depth** is visible on each node
- **Max queue size** determines when packets get dropped
- **Processing concurrency** controls how many packets a node handles in parallel
- **Overflow behavior** — configurable: drop newest, drop oldest, backpressure

Queue design is a core backend skill — choosing buffer sizes, handling backpressure, delivery guarantees — and the game makes these decisions tangible.
