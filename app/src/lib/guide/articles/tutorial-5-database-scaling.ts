import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'tutorial-5-database-scaling',
	title: 'Level 5: Database Replication & Sharding',
	category: 'tutorial',
	summary: 'One database can\'t handle everything. Read replicas offload read traffic. Sharding distributes writes across multiple nodes. But distributed data brings new problems: replication lag and consistency tradeoffs.',
	sections: [
		{
			heading: 'The situation',
			body: `Same blog. You now have a load balancer distributing traffic across multiple servers, and a cache handling most reads. The system handles 20-30 requests per second comfortably.

But the database is a single node, and it's doing double duty: handling the cache misses that slip through (reads) AND all the writes (blog post uploads). As the author base grows, write traffic increases. Each write takes longer than a read because the database has to persist data to disk, update indexes, and ensure durability.

The database queue is the new bottleneck. Reads and writes compete for the same processing slots. A burst of writes from active bloggers slows down reads for everyone else.

**The question:** How do you scale a database when making it bigger isn't enough?`,
		},
		{
			heading: 'Read replicas: splitting reads from writes',
			body: `The simplest database scaling strategy: keep one database for writes (the **primary**), and add a read-only copy (the **replica**) for reads.

The new flow:
- **Writes** (POST /api/blog/upload) → Server → Primary Database
- **Reads** (GET /api/blog/read) → Server → Cache → (on miss) → **Replica Database**

The Primary handles the write workload exclusively. The Replica handles cache-miss reads. They no longer compete for the same queue.

**Replication** keeps them in sync: every write to the Primary is streamed to the Replica, which applies the same changes. The Replica is always slightly behind — this delay is called **replication lag**.`,
		},
		{
			heading: 'Replication lag: your first consistency problem',
			body: `Here's where it gets interesting. A Blogger uploads a post (write goes to Primary). Then they immediately try to read it back (read goes to Replica). But the Replica hasn't received that write yet — replication lag means it's a few hundred milliseconds behind. The Blogger gets a "post not found" response. They just uploaded it. It's right there in the Primary. But the Replica doesn't know about it yet.

This is **eventual consistency**. The data will be consistent eventually — once replication catches up — but right now, in this moment, the system is giving contradictory answers depending on which node you ask.

**Solutions (each with tradeoffs):**

**Read-your-own-writes** — when a user writes something, route their subsequent reads to the Primary instead of the Replica for a short window (say, 5 seconds). The user sees their own writes immediately. Other users might see a brief delay, but they don't know the post should exist, so they don't notice.

**Synchronous replication** — the Primary waits for the Replica to confirm it received the write before acknowledging to the client. Zero lag, perfect consistency. But: writes are slower (they wait for a network round-trip to the replica). If the Replica is down, writes block entirely.

**Tunable consistency** — let the application choose per-query. "This read needs the latest data" → route to Primary. "This read can tolerate staleness" → route to Replica. Most reads are fine with slight staleness; only a few (read-after-write) need strong consistency.`,
		},
		{
			heading: 'Sharding: distributing writes',
			body: `Read replicas solve the read scaling problem but don't help with writes — all writes still go to one Primary. If write volume exceeds what one node can handle, you need to split the data itself across multiple nodes. This is **sharding**.

**How it works:** Divide your data into partitions (shards) based on a **shard key**. Each shard lives on its own database node and handles reads and writes for its subset of data.

**Example:** Blog posts are sharded by author ID. Authors A-M go to Shard 1, authors N-Z go to Shard 2. Each shard handles half the writes. Each shard also handles reads for its posts.

**Shard key selection is critical:**

**Good shard key (author_id):**
- Writes distribute evenly across shards (assuming authors are evenly distributed)
- A query for "all posts by author X" hits only one shard (efficient)
- But: "show me all posts from the last hour" must query ALL shards and merge results (expensive)

**Bad shard key (post_id, sequential):**
- All new posts go to the latest shard (hotspot — one shard does all the work)
- Old shards sit idle while the newest shard burns

**Bad shard key (first letter of title):**
- Posts starting with "The" overwhelm one shard
- Completely uneven distribution

The right shard key depends on your access patterns. For a blog: shard by author if you mostly query by author, shard by hash of post_id if you need even distribution.`,
		},
		{
			heading: 'The distributed data tax',
			body: `Splitting your database across replicas and shards gives you scale, but it comes with new costs:

**Joins across shards are impossible (or very expensive).** If posts live on Shard 1 and comments live on Shard 2, a query like "show me this post with its comments" can't be a single database query. The Server must query both shards and combine results in application code. This is slower and more complex.

**Cross-shard transactions don't work simply.** If you need to update data on two different shards atomically (either both succeed or both fail), you need a distributed transaction protocol (two-phase commit), which is slow and fragile. Most systems avoid this by designing shard boundaries to keep related data together.

**Schema changes must happen on every shard.** Adding a column to your posts table means running the migration on every shard. If you have 10 shards, that's 10 migrations to coordinate.

**Monitoring complexity multiplies.** Instead of watching one database, you're watching N. Each could be the bottleneck. Each could have different replication lag. Each could run out of storage at different times.

This is the fundamental tradeoff of distributed data: you gain capacity but lose simplicity. Every query that used to be one step becomes multiple steps. Every operation that used to be atomic becomes a coordination problem.`,
		},
		{
			heading: 'Where to go from here',
			body: `You now have a horizontally scaled system: load-balanced servers, cached reads, replicated and sharded databases. This handles the blog's core needs well.

But the blog has grown into a platform. Users want search, personalized feeds, notifications, and user accounts. Each feature has different data access patterns, different latency requirements, and different scaling characteristics. A single architecture can't optimally serve all of them.

The next level introduces **microservices**: splitting the monolithic server into specialized services, each with its own database, scaling strategy, and failure domain. This is where the blog becomes a distributed system.`,
		},
	],
};
