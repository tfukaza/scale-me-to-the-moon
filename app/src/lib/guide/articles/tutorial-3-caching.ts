import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'tutorial-3-caching',
	title: 'Level 3: Adding a Cache',
	category: 'tutorial',
	summary: 'Your database is the bottleneck. Most requests read the same popular posts over and over. A cache layer serves frequent reads from memory instead of hitting the database every time.',
	sections: [
		{
			heading: 'The situation',
			body: `Same blog — users upload posts and read them. Same endpoints:

- **POST /api/blog/upload** — Upload a blog post
- **GET /api/blog/read** — Read a blog post

Traffic has grown. You now have 5-10 active users, and reads outnumber writes 9 to 1. The architecture from Level 2 (Gateway → Server → Database) handles the load, but the Database is under constant pressure. Every single read request hits the database, even though most users are reading the same popular posts.

Your Database queue is yellow most of the time. During peak traffic, it goes red and requests start timing out. But when you look at what's being read, it's the same 10-20 posts over and over. You're asking the Database to do the same work thousands of times.

**The question:** How do you stop asking the database for data it already gave you 5 seconds ago?`,
		},
		{
			heading: 'The new component: In-Memory Cache',
			body: `A cache sits between the Server and the Database. It stores recently-read data in memory — fast, volatile, limited capacity.

The new architecture: Internet → Gateway → Server → **Cache** → Database

**How a read works now:**
1. Server receives GET /api/blog/read
2. Server sends a query to the Cache: "Do you have post #4821?"
3. **Cache hit:** The cache has the post. It responds immediately. The database is never touched. This is fast — memory access vs. disk access.
4. **Cache miss:** The cache doesn't have it. The query continues to the Database. The Database responds, and the result is stored in the cache for next time.

**How a write works:**
Writes still go directly to the Database — you don't write to the cache. When a post is updated or created, the cached version (if any) becomes stale. The simplest approach: let it expire naturally via TTL (time-to-live). The more sophisticated approach: invalidate the cache entry on write.`,
		},
		{
			heading: 'Cache hit rate: the one number that matters',
			tables: {
				hitRate: {
					headers: ['Hit rate', 'Database load (at 100 reads/sec)'],
					rows: [
						['0% (cold)', '100 reads/sec (full load)'],
						['50%', '50 reads/sec'],
						['90%', '10 reads/sec'],
						['95%', '5 reads/sec'],
						['99%', '1 read/sec'],
					],
				},
			},
			body: `The **hit rate** is the percentage of reads served from the cache without touching the database. It determines how much load reaches the database.

{{table:hitRate}}

The difference between 90% and 99% doesn't sound like much, but it's a 10x reduction in database load. A cache that's "pretty good" and one that's "excellent" can be the difference between a database that's comfortable and one that's on fire.

**What affects hit rate:**
- **Cache size** — if the cache can hold your entire working set (the posts being actively read), the hit rate approaches 100%. If it's too small, entries get evicted before they're re-read.
- **TTL** — how long entries stay in the cache. Longer TTL = higher hit rate, but users see staler data. Shorter TTL = fresher data, but more cache misses.
- **Eviction policy** — when the cache is full and a new entry arrives, which old entry gets removed? LRU (Least Recently Used) is the most common: evict whichever entry hasn't been read in the longest time.`,
		},
		{
			heading: 'Cache warming and the cold start problem',
			body: `When the cache starts empty, every request is a miss. The database takes the full brunt of traffic until enough entries accumulate. This is the **cold start** problem, and it happens every time the cache restarts.

The danger: if the database can barely handle full load, a cache restart means a few seconds of 0% hit rate — which means full database load — which might push the database over the edge.

**Solutions:**
- **Cache warming** — preload popular entries into the cache before traffic arrives. This requires a cron job or startup script that queries the database for the most popular posts and stuffs them into the cache.
- **Graceful restart** — when upgrading the cache, spin up the new instance and warm it before cutting over. Don't just restart cold.
- **Over-provision the database** — give the database enough headroom to survive brief periods of full load. Expensive but simple.`,
		},
		{
			heading: 'The stale data tradeoff',
			body: `Caching introduces a fundamental tradeoff: **speed vs. freshness**.

A cached blog post might be 30 seconds old. If someone edited it 5 seconds ago, readers see the old version until the cache entry expires or is invalidated. For a blog, this is usually fine — nobody notices if a post takes 30 seconds to update. For a stock price or an inventory count, 30 seconds of staleness could be a real problem.

**TTL (Time-to-Live)** controls this tradeoff:
- TTL = 5 seconds → very fresh, but low hit rate (entries expire quickly)
- TTL = 60 seconds → good hit rate, but data can be up to a minute stale
- TTL = 3600 seconds → excellent hit rate, but data can be an hour stale

There's no universally right TTL. It depends on how much staleness your users can tolerate and how much database load you need to shed.

**Cache invalidation** — the alternative to TTL. Instead of letting entries expire on a timer, you actively delete the cache entry when the underlying data changes. This gives you both freshness and a high hit rate, but it requires the write path to know about the cache. The Server must delete the cache entry when it writes to the database.

As Phil Karlton said: "There are only two hard things in Computer Science: cache invalidation and naming things."`,
		},
		{
			heading: 'Where to go from here',
			body: `The cache dramatically reduces database load for reads. But your system still has a single server processing all requests. As traffic grows further, the Server becomes the new bottleneck — its queue fills up because one machine can't parse, route, and respond to all incoming requests.

The next level introduces **horizontal scaling**: a load balancer distributing traffic across multiple server instances. Same blog, same cache, but now the server layer can grow to match demand.`,
		},
	],
};
