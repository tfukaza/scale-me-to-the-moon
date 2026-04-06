import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'tutorial-6-microservices',
	title: 'Level 6: Microservices',
	category: 'tutorial',
	summary: 'Same blog, massive scale. Users still upload and read posts — but now with thousands of users, you need 18 nodes across 7 tiers: load balancers, caches, message queues, database sharding, and microservices.',
	sections: [
		{
			heading: 'The situation',
			body: `Same blogging platform, same core product — users upload blog posts and other users read them. But the scale has changed completely. What started as a Moonberry Pi serving 3 users is now a social content platform with thousands of active users. The product has expanded to support the larger audience:

**Features:**
- Users can **sign up and log in** (authentication with stored credentials)
- Users can **upload blog posts** (write-heavy, variable payload sizes)
- Users can **read blog posts** by other users (read-heavy, the most common action)
- Users can **search** across all blog posts (complex queries, joins across data)
- Users can **browse a personalized feed** (aggregated content, frequently accessed)
- The system sends **notifications** when new posts are published (async, non-blocking)
- **Static assets** (images, CSS, JS) are served alongside the dynamic content

**Traffic profile:** 6 active user classes generating ~2 requests/second baseline:
- **Casual Browsers (×3)**: Steady stream of reads and feed views. Tolerant of latency (150ms).
- **Active Blogger (×1)**: Bursty uploads followed by immediate read-back to verify. Tests read-after-write consistency. Less tolerant (100ms).
- **Power Searcher (×1)**: Rapid bursts of search queries. The most demanding user — low latency tolerance (80ms) and high query volume.
- **New User (×1)**: Logs in, then browses the feed. Idle most of the time. Very tolerant (200ms).

**Endpoints:**
- **POST /api/posts** — Upload a blog post (15% of traffic)
- **GET /api/posts/:id** — Read a specific blog post (35%)
- **POST /api/auth/login** — User authentication (10%)
- **GET /api/search** — Full-text search across posts (15%)
- **GET /api/feed** — Personalized feed of recent posts (25%)

**Performance requirements:**
- Reads and feed views must be fast — users expect sub-150ms responses
- Search can be slower but the Power Searcher will notice if it degrades
- Uploads must complete and be immediately readable (read-after-write consistency)
- Login must succeed reliably — a failed login means a lost user
- Notifications are best-effort — users don't wait for them

**The question:** How do you architect a system that handles all of this with different performance requirements per feature, different data access patterns, and users who stress different parts of the system?`,
		},
		{
			heading: 'The architecture: why 18 nodes?',
			body: `The simplest possible blog has one server and one database. A request comes in, the server queries the database, and the response goes back. That works fine for a hundred users. It does not work for ten thousand.

The Social Blog Platform scenario shows what happens when you start hitting real bottlenecks and have to solve them one at a time. Every component in this 18-node architecture was added because something was failing without it. The CDN was added because static assets were clogging the backend. The cache was added because the database couldn't handle the read load. The message queue was added because notifications were making uploads slow. The SQL replica was added because login queries were competing with writes.

This scenario has **7 tiers**, from the user's browser all the way down to background workers:

**Tier 0**: Internet (where requests originate)
**Tier 1**: CDN and Firewall/WAF (edge and security)
**Tier 2**: Load Balancer (traffic distribution)
**Tier 3**: API Gateway (smart routing)
**Tier 4**: Blog Service 1 & 2, User Service 1 & 2, Search Service (microservices)
**Tier 5**: Redis Cache, Message Queue (acceleration and async layers)
**Tier 6**: NoSQL Shard 1 & 2, SQL Primary & Replica, Search Index, Notification Worker (storage and background processing)

Five different request types flow through this system, each taking a different path. Understanding those paths is the key to diagnosing where things break.`,
		},
		{
			heading: 'The five request paths',
			body: `Not all requests are equal. Each type takes a different route through the system, hits different nodes, and stresses different resources. Here's exactly how each one flows:

**upload_post (15% of traffic)**: Internet -> Firewall -> Load Balancer -> API Gateway -> Blog Service 1 -> NoSQL Shard 1 (write, waits for acknowledgment) -> Blog Service 1 -> API Gateway -> Load Balancer -> Firewall -> Internet. This is a write path — it has to wait for the database to confirm the write before responding. It also drops a message into the Message Queue for the Notification Worker, but the user doesn't wait for that.

**read_blog (35% of traffic)**: Internet -> Firewall -> Load Balancer -> API Gateway -> Blog Service 2 -> Redis Cache. If it's a **cache hit**, the response comes back immediately without touching the database. If it's a **cache miss**, the request continues to NoSQL Shard 1, the result is cached for next time, and then the response flows back. This is the most common request type, and the cache hit rate determines how much load reaches the database.

**user_login (10% of traffic)**: Internet -> Firewall -> Load Balancer -> API Gateway -> User Service 1 -> SQL Replica -> User Service 1 -> back. Login queries read from the SQL Replica, not the Primary. This is read/write splitting — keeping auth reads off the primary so it can focus on writes.

**search_blogs (15% of traffic)**: Internet -> Firewall -> Load Balancer -> API Gateway -> Search Service -> SQL Replica. This path has a problem. Search queries involve **slow JOIN operations** on the SQL Replica, which means each request ties up the replica for longer than a simple login lookup. This is one of the scenario's intentional bottlenecks.

**view_feed (25% of traffic)**: Internet -> Firewall -> Load Balancer -> API Gateway -> Blog Service 1 -> Redis Cache -> back. Feed views are read-heavy and almost always served from cache. When the cache is warm, this path is fast. When it's cold or the cache is too small, every feed request falls through to the database.`,
		},
		{
			heading: 'The security boundary: Firewall/WAF',
			body: `The Firewall (also called a **Web Application Firewall** or WAF) sits between the open internet and your infrastructure. Every single request passes through it before reaching anything else.

In the real world, a firewall inspects incoming traffic and blocks anything that looks malicious. SQL injection attempts, cross-site scripting payloads, requests from known-bad IP addresses, abnormally large payloads designed to crash your servers — the firewall catches all of this before it reaches your application code. It's your **security perimeter**.

Without a firewall, your application servers are directly exposed to the internet. Every vulnerability in your code is one HTTP request away from being exploited. The firewall doesn't make your code secure — it reduces the attack surface by filtering out known-bad traffic before it arrives.

A WAF specifically operates at **Layer 7** (the application layer). It understands HTTP and can inspect request bodies, headers, cookies, and query parameters. This is different from a network-level firewall that operates at Layer 3/4 and only sees IP addresses and ports. Most production systems have both: a network firewall for broad traffic filtering and a WAF for application-specific protection.`,
		},
		{
			heading: 'Traffic distribution: Load Balancer',
			body: `Behind the firewall sits the **Load Balancer**. Its job is simple: take incoming traffic and spread it across multiple downstream servers so no single server gets overwhelmed.

Without a load balancer, you have one server handling everything. When traffic spikes, that server's queue fills up, response times climb, and eventually requests start failing. The load balancer fixes this by distributing requests across a pool of servers. If one server is busy, the next request goes to a different one.

In this scenario, the Load Balancer currently routes to a **single API Gateway**. That might seem pointless — why load-balance to one thing? Because the architecture is designed to grow. When the API Gateway becomes a bottleneck (and it will), you deploy a second one and the Load Balancer distributes between them. The load balancer is already in place, ready for horizontal scaling.

Common load balancing algorithms include **round-robin** (each server gets requests in turn), **least connections** (send to whichever server has the fewest active requests), and **weighted** (send more traffic to more powerful servers). The right choice depends on whether your requests are uniform or some take much longer than others.

The Load Balancer also provides **health checking**. It periodically pings downstream servers and stops sending traffic to any that don't respond. If the API Gateway crashes, the load balancer detects it and routes around it — assuming you have more than one.`,
		},
		{
			heading: 'Smart routing: API Gateway',
			body: `The **API Gateway** is the brain of the routing layer. While the load balancer blindly distributes traffic, the API gateway inspects each request and sends it to the **correct microservice** based on the endpoint.

Here's the routing table for this scenario:

- **POST /api/posts** -> Blog Service (handles post uploads)
- **GET /api/posts/:id** -> Blog Service (handles post reads)
- **GET /api/feed** -> Blog Service (handles feed views)
- **POST /api/auth/login** -> User Service (handles authentication)
- **GET /api/search** -> Search Service (handles blog search)

Without an API gateway, you'd have two bad options. Either one monolithic server handles all endpoints (no separation of concerns), or clients need to know the address of every individual service (tight coupling, complex client logic, security nightmare). The gateway gives you a **single entry point** that hides the complexity of the backend.

The API Gateway is also where you'd implement **cross-cutting concerns**: rate limiting, authentication token validation, request logging, CORS headers. Every request passes through it, so it's the natural place for anything that applies globally.

The danger is that the gateway becomes a **single point of failure**. In this scenario, all five request types funnel through one API Gateway. If it goes down or its queue fills up, the entire system is unreachable — even if every microservice behind it is perfectly healthy. This is one of the bottlenecks you'll need to address.`,
		},
		{
			heading: 'Microservices: why split into multiple services?',
			body: `Instead of one big server that handles blog posts, user accounts, and search all at once, this architecture splits them into **separate, specialized services**:

- **Blog Service 1 & 2**: Handle post uploads, reads, and feed views. There are two instances because blog traffic is the heaviest (75% of all requests touch a blog service).
- **User Service 1 & 2**: Handle authentication and user profile operations. Two instances for redundancy and to handle login spikes.
- **Search Service**: Handles blog search queries. Only one instance — search is 15% of traffic.

Why split? Three major benefits:

**Independent scaling**. Search is slow because of complex database queries. If search traffic doubles, you can deploy more Search Service instances without touching the blog or user services. In a monolith, you'd have to scale the entire application even though only search needs more capacity.

**Independent deployment**. You can update the user authentication logic without redeploying the blog service. Each team owns their service, deploys on their own schedule, and doesn't risk breaking unrelated functionality.

**Failure isolation**. If the Search Service crashes, blog reads and user logins keep working. In a monolith, a crash in search logic could take down the entire application. With microservices, failures are **contained** — one service's problem doesn't become everyone's problem.

The tradeoff is **complexity**. Instead of one application to monitor, you now have five. Instead of one deployment pipeline, you have five. Instead of function calls between modules, you have network calls between services — which can fail, time out, or slow down. Microservices are not free; they're a trade you make when the benefits of independent scaling and isolation outweigh the operational cost.`,
		},
		{
			heading: 'The cache layer: Redis',
			body: `**Redis Cache** sits between the blog services and the database layer. Its purpose is simple: avoid hitting the database when you don't need to.

Here's how it works for a read_blog request. Blog Service 2 receives a request for a specific post. Before querying the database, it checks Redis: "Do you have post #4821?" If Redis has it (**cache hit**), the data comes back in microseconds and the database is never touched. If Redis doesn't have it (**cache miss**), the blog service queries NoSQL Shard 1, gets the result, stores a copy in Redis for next time, and then responds.

The cache **hit rate** is everything. At a 95% hit rate, only 5% of read requests reach the database. At a 50% hit rate, half of all reads slam into the database — which might be five or ten times more load than the database was designed to handle.

The cache starts **cold** — 0% hit rate, completely empty. Every request is a miss. As traffic flows, entries accumulate and the hit rate climbs. This is the warm-up period, and the database takes the full brunt of traffic during it.

Here's the catch: the cache has a **small capacity** (64 bytes in this scenario). That's tiny. When the cache is full and a new entry needs to be stored, the **least recently used (LRU)** entry gets evicted. If your working set (the set of posts being actively read) is larger than the cache capacity, entries get evicted constantly and the hit rate suffers. Popular posts get evicted to make room for new entries, then the popular posts get re-fetched from the database and cached again, evicting other entries. This churn is the enemy of a good hit rate.

The fix is to **upgrade the cache** — give it more memory so it can hold more of the working set without evicting entries. This is one of the most impactful upgrades available in this scenario.`,
		},
		{
			heading: 'Database strategy: SQL vs NoSQL and read/write splitting',
			body: `This scenario uses **two different database technologies** for two different types of data, plus a replication strategy to handle read load.

**NoSQL Shards (blog post storage)**: Blog posts are stored in NoSQL databases — specifically two shards. NoSQL is a natural fit for blog posts because each post is a self-contained document (title, body, author, timestamp) that can be looked up by a single key (the post ID). You don't need complex relational queries to fetch a blog post. NoSQL databases excel at **fast key-value lookups** and **horizontal scalability** — you can add more shards to distribute the data across more machines.

**SQL Primary & Replica (user data)**: User accounts, credentials, and profile data live in a SQL database. SQL is the right choice here because user data is **relational** — a user has posts, followers, sessions, and permissions that all reference each other. Authentication queries need transactional guarantees: when you check a password, you need a consistent, authoritative answer, not an eventually-consistent one.

The SQL layer uses **read/write splitting**. There are two SQL nodes: a **Primary** (handles writes) and a **Replica** (handles reads). When a new user registers or changes their password, the write goes to the Primary. When a user logs in, the read query goes to the Replica. This prevents read-heavy operations (like the constant stream of login checks) from competing with writes on the same database instance.

The replica is kept in sync with the primary through **replication** — the primary streams its changes to the replica, which applies them. There's a small delay (replication lag), meaning the replica might be a few milliseconds behind the primary. For login queries, this is almost never a problem. For scenarios where a user changes their password and immediately tries to log in with the new one, the replica might not have the update yet — but in practice, replication lag is typically under 1.5ms.`,
		},
		{
			heading: 'Async processing: Message Queue and Notification Worker',
			body: `When a user uploads a blog post, the system needs to do two things: save the post to the database and send notifications to the author's followers. Without async processing, the upload request would have to wait for both operations to complete before responding to the user. Saving to the database takes maybe 0.75ms. Sending notifications to hundreds of followers? That could take tens of milliseconds.

The solution is **async decoupling** via a message queue. Here's how it works:

1. The user uploads a post.
2. Blog Service 1 writes the post to NoSQL Shard 1 and waits for the write acknowledgment.
3. Blog Service 1 drops a message into the **Message Queue** saying "post #4821 was published, notify followers."
4. Blog Service 1 **immediately responds** to the user. The upload is done from the user's perspective.
5. In the background, the **Notification Worker** picks up the message from the queue and sends notifications at its own pace.

The user never waits for notifications. This is the **fire-and-forget** pattern. The blog service fires a message into the queue and forgets about it. If the worker is slow, messages pile up in the queue — but the upload endpoint stays fast. If the worker crashes, messages wait in the queue until the worker recovers.

This pattern is fundamental to any system that has both a "fast path" (things the user waits for) and "slow work" (things that happen in the background). Email sending, search index updates, analytics events, push notifications — all of these belong in a queue, not in the request-response cycle.`,
		},
		{
			heading: 'The intentional bottlenecks',
			body: `This scenario is designed with **deliberate weak points** that will break under load. Your job is to discover them, understand why they fail, and fix them. Here are the four major ones:

**(a) Search hits the SQL Replica with slow JOINs.** The Search Service sends complex queries to the SQL Replica — queries that join multiple tables to search across blog posts, authors, and tags. These JOIN operations are **much slower** than simple key lookups. Each search query ties up the SQL Replica for longer than a login query does. As search traffic increases, the replica's queue fills up, and login queries start waiting behind search queries. Two different services sharing one database — and the slow one poisons the fast one.

The real-world fix: give search its own dedicated database (or better, a purpose-built search index like Elasticsearch). In the game, you might redirect search queries to the Search Index node or deploy a second SQL Replica.

**(b) Single API Gateway.** All five request types — 100% of traffic — funnel through one API Gateway node. The gateway has finite throughput and queue capacity. As traffic ramps up, the gateway becomes saturated before any downstream service does. It doesn't matter that you have five microservices with plenty of capacity if all traffic is stuck waiting to get through one front door.

The fix: deploy additional API Gateway nodes behind the Load Balancer. Split the routing so each gateway handles a subset of endpoints, or run them as identical replicas with the load balancer distributing evenly.

**(c) NoSQL shard imbalance.** All blog post writes go to **Shard 1**. Shard 2 exists but isn't receiving write traffic. This means Shard 1 handles all the upload_post writes AND serves cache-miss reads, while Shard 2 sits idle. As upload traffic increases, Shard 1 becomes the bottleneck.

The fix: implement a sharding strategy that distributes writes across both shards — for example, hash the post ID and route even IDs to Shard 1 and odd IDs to Shard 2. In the game, you'd adjust routing rules to balance the write load.

**(d) Small cache.** The Redis Cache has only 64 bytes of capacity. Under load, with thousands of different blog posts being requested, the cache can't hold enough entries. LRU eviction kicks in aggressively — popular entries get evicted before they can be re-read, forcing constant database lookups. The hit rate plateaus at a mediocre level instead of climbing to 90%+.

The fix: upgrade the cache capacity. This is often the single highest-impact upgrade in the scenario — a larger cache means a higher hit rate, which means dramatically less database load, which means everything downstream runs cooler.`,
		},
		{
			heading: 'The CDN: serving static assets from the edge',
			body: `Not everything needs to go through the backend. When a user loads a blog page, their browser requests the HTML from the backend — but it also requests **static assets**: images, CSS stylesheets, JavaScript files, fonts. These files don't change between requests. They're the same for every user. Routing them through the Firewall, Load Balancer, API Gateway, and a microservice is wasteful.

A **CDN (Content Delivery Network)** serves these static files from servers located geographically close to the user — called **edge nodes**. Instead of a request traveling from Tokyo to a data center in Virginia (round-trip latency: maybe 3ms), the CDN serves the file from a node in Tokyo (round-trip latency: maybe 0.15ms).

In this scenario, the CDN handles static asset requests with a response time of around **12ms**, compared to **36ms** for requests that have to traverse the full backend path. That's a 3x improvement, and it comes with zero load on your backend infrastructure. The CDN absorbs traffic that would otherwise consume bandwidth at every tier.

CDNs work by **caching** your static files at edge locations around the world. The first time a file is requested in a region, the CDN fetches it from your origin server and caches it. Every subsequent request in that region is served from the cache. For files that rarely change (versioned JS bundles, optimized images), the cache hit rate approaches 100%.

The CDN in this scenario sits at **Tier 1**, alongside the Firewall. Static asset requests hit the CDN and return immediately. They never touch the Load Balancer, API Gateway, or any microservice. This is the ideal: offload as much traffic as possible before it enters your infrastructure.`,
		},
	],
};
