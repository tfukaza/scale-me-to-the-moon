import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'caching',
	title: 'Caching: Trading Memory for Speed',
	category: 'caching',
	summary: 'How caches keep hot data in fast memory so your database doesn\'t melt — and the surprisingly tricky problems that come with them.',
	sections: [
		{
			heading: 'What caching is',
			body: `Every time a user requests a blog post, your server could query the database, wait for the disk read, and send back the result. That works fine at low traffic. At thousands of requests per second, your database starts sweating.

**Caching** means storing frequently-accessed data in a fast intermediate layer — typically an in-memory store like Redis or Memcached — so future requests for the same data skip the database entirely. Memory is orders of magnitude faster than disk. A key-value lookup in Redis takes microseconds; a database query might take milliseconds or more.

The idea is simple: the first time someone requests a blog post, fetch it from the database and store a copy in the cache. The next hundred requests for the same post get served from memory, and the database never sees them.

This only works well when the same data is requested repeatedly. If every request asks for something different, the cache never helps. Caching exploits **temporal locality** — the observation that recently accessed data is likely to be accessed again soon.`,
		},
		{
			heading: 'Cache hits vs cache misses',
			body: `When a request arrives at the cache, one of two things happens:

**Cache hit**: The requested key exists in the cache. The data is returned directly from memory — fast, cheap, no database load. This is the happy path.

**Cache miss**: The requested key is not in the cache. The request falls through to the database, which does the full read. The result is then typically written into the cache so the next request for this key will be a hit.

The **hit rate** is the percentage of requests served from cache: hits / (hits + misses). A 95% hit rate means only 5% of requests touch the database. That's often the difference between a database that's cruising at low utilization and one that's falling over.

The hit rate depends on several factors: how repetitive your access patterns are, how much memory the cache has (can it hold all the popular keys?), and how often data changes (forcing cache refreshes).`,
		},
		{
			heading: 'Cache invalidation',
			body: `There's a famous joke in computer science: **"There are only two hard things in computer science: cache invalidation and naming things."** It's funny because it's painfully true.

**Cache invalidation** is the problem of knowing when cached data is stale and needs to be removed or updated. If a user edits their blog post, the old version sitting in cache is now wrong. Every reader will see the outdated content until the cache entry is invalidated.

There are several strategies:

**Write-around**: Writes go to the database only, and the cache is left alone. This is what you get if you add a cache and change nothing else: the old copy keeps being served until it expires.

**Write-through**: Every time you write to the database, you also update the cache. The cache is always fresh, but every write is slower because it touches two systems.

**Write-behind (write-back)**: Writes go to the cache first, and the cache asynchronously flushes to the database later. Fast writes, but if the cache crashes before flushing, you lose data.

**TTL-based expiration**: Every cache entry gets a time-to-live. After it expires, the next request is a miss, forcing a fresh read from the database. Simple to implement, but data can be stale for up to the TTL duration.

**Explicit invalidation**: When you know data has changed (e.g., a user saves an edit), you explicitly delete or update that key in the cache. Precise, but you have to know every code path that can change the data — miss one, and you serve stale content.

In practice, most systems use a combination: TTL as a safety net plus explicit invalidation for known write paths.`,
		},
		{
			heading: 'Eviction policies: what to remove when the cache is full',
			body: `A cache lives in memory, and memory is finite. When the cache is full and a new entry needs to be stored, something has to go. The **eviction policy** decides which existing entry gets removed.

**LRU (Least Recently Used)**: Evict the entry that hasn't been accessed for the longest time. The logic is simple: if nobody has asked for it recently, they probably won't ask for it soon. LRU is the most widely used eviction policy because it works well for most real-world access patterns.

**LFU (Least Frequently Used)**: Evict the entry that has been accessed the fewest total times. This keeps long-term popular keys even if they haven't been requested in the last few seconds. The downside: a key that was popular yesterday but is now irrelevant can stick around, hogging space.

**FIFO (First In, First Out)**: Evict the oldest entry regardless of how often or recently it was accessed. Simple to implement but blind to access patterns — it might evict your most popular key just because it was cached first.

**Random**: Evict a random entry. Surprisingly, random eviction performs better than you'd expect, and it's trivially cheap to implement. But it's unpredictable, which makes it hard to reason about performance.

**Why LRU dominates**: Most real workloads follow a power-law distribution — a small number of keys account for most of the requests. LRU naturally keeps those hot keys in cache because they're constantly being accessed (and thus "recently used"). It's a good default unless you have a specific reason to choose something else.`,
		},
		{
			heading: 'Cache stampede: the thundering herd',
			body: `Imagine a blog post that gets 10,000 reads per second. It's cached, so all 10,000 requests hit the cache — the database sees zero load from this key. Now the cache entry expires.

In the instant after expiration, all 10,000 requests per second experience a cache miss **simultaneously**. Every single one of them falls through to the database and issues the same query. The database, which was handling zero load from this key a moment ago, suddenly gets hammered with 10,000 identical queries at once.

This is a **cache stampede** (also called a thundering herd). It can overwhelm a database that was operating comfortably, causing cascading failures.

Common defenses:

**Locking / request coalescing**: When a cache miss occurs, the first request acquires a lock and fetches from the database. All subsequent requests for the same key wait for that one fetch to complete, then share the result. Only one database query fires instead of 10,000.

**Stale-while-revalidate**: Serve the stale (expired) entry while one background request refreshes the cache. Users get slightly outdated data for a brief moment, but the database never sees a spike.

**Jittered TTLs**: Instead of giving every entry the exact same TTL, add a small random offset. This prevents many keys from expiring at the exact same moment, spreading the miss load over time.`,
		},
		{
			heading: 'Cache warming: avoiding the cold start',
			body: `When a cache node starts up for the first time — or restarts after a crash — it's empty. Every single request is a cache miss. This is the **cold start** problem.

If your system depends on the cache absorbing 95% of traffic, a cold cache means the database suddenly takes 100% of the load. If the database can't handle that (and it usually can't — that's why you added a cache), you get failures.

**Cache warming** means pre-populating the cache with data before the cache node starts receiving live traffic. Instead of waiting for organic requests to fill the cache, you proactively load the data you know will be requested.

Strategies for warming:

**Predictive loading**: Analyze your access logs and pre-load the top N most requested keys. If 80% of traffic hits the same 1,000 blog posts, load those 1,000 entries at startup.

**Gradual traffic shifting**: Don't send 100% of traffic to a new cache node immediately. Route a small percentage first, let the cache build up its entries from real requests, then gradually increase the share.

**Snapshot restore**: Some cache systems can persist their contents to disk. When restarting, reload from the snapshot instead of starting empty. The data might be slightly stale, but it's far better than zero data.`,
		},
		{
			heading: 'TTL (Time to Live): balancing freshness and performance',
			body: `A cache entry's **time to live (TTL)** sets when the stored copy expires. It can carry an older version even while its timer is running. After expiration, a cache-aside read misses and goes back to the source. Capacity eviction can remove a copy earlier to make room for other entries.

TTL is the simplest form of cache invalidation, and it forces you to make a tradeoff:

**Short TTL (seconds to low minutes)**:
- A changed record can become visible sooner
- Frequently read records may need more refills, increasing database load

**Long TTL (many minutes to hours)**:
- Frequently read records can absorb more requests before refilling
- After an edit, readers may see the old version until that copy expires

The right lifetime depends on how often a key is read, how often it changes, and how fresh the application promises to be. The publishing tutorial shows this by comparing freshness and primary load under the same demand.

A common pattern is to combine TTL with explicit invalidation: set a generous TTL (say, 1 hour) as a safety net, but explicitly delete the cache entry whenever the underlying data is updated. This way, you get the high hit rate of a long TTL with the freshness of on-demand invalidation.`,
		},
	],
};
