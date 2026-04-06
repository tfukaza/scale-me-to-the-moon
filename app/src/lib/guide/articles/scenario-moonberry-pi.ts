import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'tutorial-1-moonberry-pi',
	title: 'Level 1: The Moonberry Pi',
	category: 'tutorial',
	summary: 'The simplest possible setup: one server connected directly to the internet. Users upload and read blog posts on a Moonberry Pi that handles everything — networking, processing, storage, and your first database table.',
	sections: [
		{
			heading: 'The situation',
			body: `You've just launched a blogging platform. The product is as simple as it gets: users can upload blog posts and other users can read them. That's the entire product. No comments, no likes, no feeds, no search — just writing and reading.

**Endpoints:**
- **POST /api/blog/upload** — Upload a new blog post
- **GET /api/blog/read** — Read an existing blog post

Your entire infrastructure is a **Moonberry Pi** sitting on your desk. It connects directly to the internet, processes all requests, stores all data in its local database, and sends responses back. No gateway, no separate database server, no load balancer. One machine does everything.

**Traffic profile:** 3 users — 2 Readers who browse posts steadily, and 1 Author who uploads periodically. Baseline traffic is about 1 request per second.

**Performance expectations:** Users are patient (tolerating up to 200ms latency). The Author is slightly less patient (150ms). Nobody expects blazing speed from a personal blog.

**The question:** How far can one machine take you?`,
		},
		{
			heading: 'The architecture: one box',
			body: `This is the **monolith in its purest form**. The Moonberry Pi is a single server node that:

- **Receives traffic** directly from the internet (no gateway in front of it)
- **Processes requests** — parses the HTTP request, determines if it's a read or write
- **Stores data** internally — blog posts live on the same machine that processes them
- **Sends responses** back to the user

There are only **two nodes** in this scenario: the Internet (where users live) and the Moonberry Pi (where everything else happens). One network link connects them.

This is how most real projects start. A developer spins up a single server, deploys their app, connects a database on the same machine, and points their domain at it. It works. For a while.`,
		},
		{
			heading: 'Your first database: one table',
			tables: {
				blogPosts: {
					headers: ['Column', 'Type', 'Description'],
					rows: [
						['id', 'INTEGER (primary key)', 'Unique identifier for each post, auto-incremented'],
						['author', 'TEXT', 'Who wrote the post'],
						['content', 'TEXT', 'The blog post body'],
					],
				},
			},
			body: `The Moonberry Pi runs a small embedded SQL database — think SQLite. For this blog, you need exactly one table:

**blog_posts table:**

{{table:blogPosts}}

That's it. Three columns. When someone uploads a post, the server inserts a row. When someone reads a post, the server queries by id and returns the content.

This is the simplest possible database design — one table, no relationships, no indexes beyond the primary key. It works perfectly at this scale. Every read is a primary key lookup (fast). Every write is an append (fast). There's nothing to optimize because there's nothing complex enough to be slow.

**What you should notice:** At this scale, the database design doesn't matter much. One table, one million tables — with 3 users and 1 request per second, any schema works. The database will never be your bottleneck here. The lesson: don't over-design your data model before you have traffic that demands it.

**What will matter later:** As the blog grows, you'll want to add features — comments, tags, user profiles, search. Each feature means new tables, new relationships, and new queries. A read that's a simple \`SELECT * FROM blog_posts WHERE id = ?\` today becomes a multi-table JOIN tomorrow. That's when database design starts to matter. But not yet.`,
		},
		{
			heading: 'How requests work here',
			body: `Every request follows the same simple path: Internet → Moonberry Pi → Internet.

**Upload:** A user sends a POST request. It crosses the internet link, arrives at the Moonberry Pi, gets processed (the server parses the request, inserts a row into the blog_posts table, builds an HTTP 200 response), and travels back across the internet link to the user.

**Read:** Same path, but the server runs \`SELECT * FROM blog_posts WHERE id = ?\` on its local database instead of inserting.

There's no intermediate step. No gateway to pass through, no external database to query, no network hop between components. The request arrives, the server does everything locally, and the response goes back.

Because the database is embedded (running in the same process as the server), there's no network latency for database queries. The query is a function call, not a network request. This is the speed advantage of a monolith — and why it's hard to beat for small workloads.`,
		},
		{
			heading: 'What to watch for',
			body: `The Moonberry Pi breaks in a straightforward way. There's no cascading failure across multiple nodes — there's only one node, so when it's overwhelmed, that's it.

**The queue fills up.** As traffic increases, requests arrive faster than the Moonberry Pi can process them. The queue grows from green to yellow to red. Response times climb.

**Packets start dropping.** The queue has only 6 slots. Once it's full, new requests are dropped. Users see timeouts. There's nothing to absorb the overflow — no buffer, no fallback, no second server.

**The adapter becomes a bottleneck.** The Moonberry Pi's network adapter is slow (32 bytes/sec). Even if the server could process faster, data can only enter and leave the machine at a limited rate. Large upload payloads take noticeably longer to transmit than small read responses.

**Storage fills up.** The embedded database has limited capacity (64 bytes). As the Author uploads posts, storage climbs toward the cap. When it's full, writes fail. At this scale the fix is obvious — get a bigger disk. Later, when you have terabytes of data across multiple services, the fix is much harder.

This is the simplest possible demonstration of **capacity limits**. One machine has finite processing speed, finite queue depth, finite network bandwidth, and finite storage. When demand exceeds any of these, the system degrades.`,
		},
		{
			heading: 'Where to go from here',
			body: `The Moonberry Pi teaches you the ground floor: one machine, one queue, one table, one breaking point. But you've already seen the limit — a single server can't handle meaningful traffic.

The next level — **Dedicated Infrastructure** — takes the same product (upload and read blog posts) and splits the monolith into dedicated components:

- A **Gateway** that handles incoming internet traffic
- A **Server** that runs application logic and routing rules
- A **Database** that stores data persistently on its own machine

Same blog, same endpoints, same table. But now the work is distributed across specialized nodes connected by network links. You'll learn how requests flow through a pipeline, how routing rules transform packets, and what happens when multiple nodes fail in sequence (cascading failure) — something that's impossible with just one machine.

The database design also evolves: the blog_posts table moves from an embedded SQLite to a dedicated database server. The schema stays the same, but now every query crosses a network link — which means database access has real, visible latency for the first time.

The key insight you'll carry forward: the Moonberry Pi was simple but fragile. Splitting into components adds latency (network hops between nodes) but gives you the ability to scale, upgrade, and replace parts independently. That tradeoff — simplicity vs. flexibility — is the central tension in backend architecture.`,
		},
	],
};
