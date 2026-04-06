# Database Design (Future)

## Overview

The game currently has a basic database simulation where entries are stored and retrieved. The goal is to evolve this into a proper database design mechanic where schema and storage decisions have real performance consequences.

## Core Idea

Players don't just place a "database node" — they design how data is stored. The choice of table structure, normalization level, and database type creates tradeoffs that affect query speed, write throughput, storage efficiency, and scalability.

## Database Types

"NoSQL" is not one thing. The game should offer distinct database types, each with different strengths:

### SQL Database
- Can perform joins across tables (normalized reads are possible)
- Strong consistency guarantees (ACID transactions)
- Schema must be defined upfront; migrations are required to change it
- Horizontal write scaling is hard (sharding requires careful key design)
- Connection pool limits create bottlenecks under high concurrency

### Key-Value Store (Redis-like)
- Blazing fast lookups by exact key, useless for anything else
- No queries, no indexes, no joins — just get/set by key
- Ideal for caching, session storage, counters, rate limiting
- Forces players to think about access patterns: if you can't query by key, you need to know the key upfront

### Document Store (MongoDB-like)
- Flexible schema — no migrations needed, fields can vary between entries
- Nested data structures (a blog post with embedded comments)
- No joins — if data is split across collections, the server must do multiple queries and combine results
- Good for rapid iteration and data that doesn't have rigid relationships

### Wide-Column Store (Cassandra-like)
- Designed for massive write throughput distributed across nodes
- Partition key design is a deep mechanic — pick wrong and you get hotspots where one shard handles 90% of traffic
- Excellent for time-series data, event logs, activity feeds
- Tunable consistency (per-query choice between speed and correctness)

### Graph Database
- Optimized for relationship-heavy data (social networks, recommendation engines)
- Queries like "friends of friends who liked X" that would require recursive SQL joins become trivial
- Poor for bulk data processing or simple key-value lookups
- Natural fit for social media scenarios

Each database type excels in specific scenarios. A player who only knows SQL will struggle with the FPS game's event logging (wide-column is better) or the social media scenario's follower graph (graph DB is better). This forces learning.

## Normalization vs Denormalization

Players can choose how to structure their data:

- **Fully normalized** (many small tables, no data duplication) — storage-efficient, writes are fast and consistent, but reads require joins across tables. Works well for SQL databases with low-to-moderate read load.
- **Denormalized** (fewer, wider tables with duplicated data) — reads are fast (single table scan), but writes must update multiple copies. Storage cost is higher. Better for read-heavy workloads.
- **Hybrid** — normalize the write path (single source of truth), denormalize into read-optimized views asynchronously. This is where message queues and workers become essential — the "CQRS" pattern emerges naturally from gameplay.

## Design Decisions as Gameplay

Examples of decisions the player would make:

- **Blog platform**: Store posts and comments in one document (document store, fast reads) or separate tables (SQL, normalized)? If separate, every "read blog with comments" request requires a join or two queries.
- **E-commerce**: Store order + line items + shipping in one document (fast checkout reads) or normalized (fast inventory updates)? Normalized means updating inventory for one product is one row, but reading an order requires joining 3 tables.
- **Social media**: User profiles, posts, and follower graphs — document store for profiles, graph DB for relationships, wide-column for the activity feed? Or try to cram everything into SQL and watch it struggle under load?

## Replication Lag

When a player adds read replicas, they should discover a real-world problem firsthand: a user who writes a post and immediately reads their feed might not see it — because the replica hasn't caught up yet.

This teaches eventual consistency through direct frustration rather than theory. The player sees "Alice uploaded a post, then tried to view it, and got a stale feed" in the user satisfaction dashboard. It naturally motivates patterns like:
- **Read-your-own-writes** — route the writing user's subsequent reads to the primary, not the replica
- **Synchronous replication** — replicas stay in sync but writes become slower
- **Tunable consistency** — choose per-query whether you need the latest data or can tolerate staleness

## Connection Pooling

Every database connection is expensive (memory, file descriptors on the database). If 10 server instances each open 50 connections, that's 500 connections hitting the database — often the actual bottleneck in real systems, not query speed.

As a game mechanic:
- Each database has a **max connections** limit
- Each server-to-database wire consumes connections from this pool
- When the pool is exhausted, new queries queue up waiting for a connection (or fail)
- Players learn to right-size connection pools, use connection pooler nodes (like PgBouncer), and reduce unnecessary connections

## Hot vs Cold Data

Not all data is accessed equally. A blog platform's posts from yesterday get 80% of reads. Posts from 2 years ago get almost none but still take up space and slow down queries.

This motivates:
- **Tiered storage** — fast SSD for hot data, cheap object storage for archives
- **Data archival** — moving old data to cold storage to keep the primary database lean
- **Cache warming** — preloading frequently accessed data into the cache layer

## Indexes as a Mechanic

Adding an index to a database:
- Makes reads on that field faster
- Makes writes slower (index must be updated on every write)
- Uses additional storage

The player must decide which fields to index based on their query patterns. Over-indexing slows writes; under-indexing slows reads. A composite index on (user_id, created_at) is different from two separate indexes — the game should make this discoverable.

## Schema Migrations as Events

"Your product team needs a new field on the users table. Migrate the database without downtime."

This is one of the most stressful real-world operations and makes a great in-game challenge. The player learns about:
- **Online DDL** — schema changes that don't lock the table
- **Dual-write strategies** — write to both old and new schema during migration
- **Blue-green deployments** — spin up a new database with the new schema, migrate data, then cut over
- **Backfill workers** — async jobs that populate the new field for existing rows

## Write-Optimized vs Read-Optimized Tables

Players could design separate write and read paths:

- **Write table**: normalized, minimal indexes, optimized for fast inserts
- **Read table/view**: denormalized, heavily indexed, optimized for fast queries
- **Sync mechanism**: a worker or message queue that propagates writes from the write table to the read view asynchronously

This naturally teaches the CQRS (Command Query Responsibility Segregation) pattern through gameplay rather than lecture.

## Implementation Notes

This is a future feature that builds on the existing data store simulation. The current `DataEntry` model (key + size) would need to evolve into something with schema-like properties — table definitions, field types, relationships, and index declarations. The simulation would then factor these into processing times for queries and writes.

## Operational vs Analytics (OLTP vs OLAP)

In real-life database systems, it's not just users that query data. Internal analysts, data scientists, and business teams also need access — and the way they query is fundamentally different from customer traffic.

### The Problem

**Operational queries (OLTP)** are what user traffic generates: small, fast, targeted. "Get blog post #4827." "Insert a new order." These hit one or a few rows and return in milliseconds.

**Analytical queries (OLAP)** are what internal teams run: large, slow, scanning. "What's the average order value by region for the last 90 days?" "Which blog posts have the highest engagement this quarter?" These scan millions of rows, aggregate across tables, and can take seconds to minutes.

If a data scientist runs a heavy analytical query directly on the production database, it competes for the same resources (CPU, memory, disk I/O, connection pool) as user traffic. A single `SELECT COUNT(*) FROM orders GROUP BY region, month` can lock up the database long enough to cause user-facing latency spikes or timeouts.

### Real-World Solutions

**Read replicas for analytics** — route analyst queries to a replica instead of the primary. Simple, but the replica still has the same schema optimized for OLTP, not OLAP. Complex analytical queries are still slow; they just don't impact production.

**Data warehouse** — a separate database system optimized for analytical queries. Columnar storage (stores data by column rather than by row) makes aggregations dramatically faster. The production database handles user traffic; the warehouse handles analytics. Examples in real life: Snowflake, BigQuery, Redshift.

**ETL pipelines (Extract, Transform, Load)** — periodic jobs that pull data from production databases, transform it into analytics-friendly formats (pre-aggregated, denormalized, joined), and load it into the warehouse. These run on a schedule (cron jobs) and introduce a delay — analysts see data that's minutes or hours old, not real-time.

**Change Data Capture (CDC)** — a real-time alternative to ETL. Instead of periodic bulk copies, CDC streams every database change as it happens to the warehouse or data lake. Lower latency but more infrastructure to maintain.

**Data lake** — a raw dump of all data from multiple sources into cheap object storage. Less structured than a warehouse, but useful when analysts don't know what questions they'll ask in advance and need access to everything. Data scientists run ad-hoc queries across the lake.

### As a Game Mechanic

This creates a multi-layered challenge:

- **Early game**: analysts query the production database directly. Under light load, this works fine. As traffic scales, the player starts noticing latency spikes correlated with analyst activity.
- **Mid game**: the player adds a read replica and routes analytics there. This works until the analysts' queries become too complex for the OLTP-optimized schema.
- **Late game**: the player builds a data warehouse, sets up ETL workers or CDC streams, and separates the operational and analytical paths entirely. Analysts get fast queries without impacting users.

The tension is real: analysts need data to do their jobs (and their insights drive business decisions that affect scenario objectives), but giving them uncontrolled access to production databases degrades user experience. The player must build the infrastructure to serve both audiences.

Potential scenario objectives tied to this:
- "Business team needs daily revenue reports — set up an analytics pipeline"
- "Data scientist needs real-time fraud detection — CDC latency must be under 5 seconds"
- "Analyst accidentally ran a full table scan on production, causing a 30-second outage — prevent this from happening again" 