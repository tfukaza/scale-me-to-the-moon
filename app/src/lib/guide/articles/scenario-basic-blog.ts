import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'tutorial-2-dedicated-infra',
	title: 'Level 2: Dedicated Infrastructure',
	category: 'tutorial',
	summary: 'Your blog has outgrown the Moonberry Pi. Same product — users upload and read blog posts — but now with separate gateway, server, and database nodes. Learn how a real backend pipeline works.',
	sections: [
		{
			heading: 'The situation',
			body: `Same product, bigger ambitions. Your blogging platform still does exactly two things: users upload blog posts and other users read them. The endpoints haven't changed:

- **POST /api/blog/upload** — Upload a new blog post
- **GET /api/blog/read** — Read an existing blog post

But your Moonberry Pi can't keep up anymore. You've moved to proper hosted infrastructure — a dedicated server, a dedicated database, and a gateway to handle incoming traffic. Each component has its own machine, its own resources, and its own failure modes.

**Traffic profile:** About 3 active users — 2 Casual Readers generating a steady stream of reads, and 1 Blogger who uploads in bursts and expects to read posts back immediately after uploading (read-after-write). Total baseline: ~1 request per second.

**Performance expectations:** Users tolerate up to 150ms latency. The Blogger is less patient (100ms) and tests read-after-write consistency.

**The question:** You've gone from one box doing everything to three specialized components. How does splitting the work across dedicated nodes change the way traffic flows — and where does it break?`,
		},
		{
			heading: 'What changed from the Moonberry Pi',
			body: `In the Basic Blog, one server did everything: received traffic from the internet, processed requests, stored data, and sent responses. It was simple but brittle. One box, one failure mode, one queue for everything.

Now the work is split across three dedicated nodes:

**Gateway** — the front door. All internet traffic enters here. It doesn't process requests itself; it forwards them to the Server. In a more complex architecture, this becomes an API gateway that handles authentication, rate limiting, and smart routing. For now, it's a simple pass-through — but it's in the topology so you can see where it sits and what role it plays.

**Server** — the application logic. It receives requests from the Gateway, decides what to do with them (read or write), sends the appropriate query to the Database, waits for the response, and sends the result back. The Server has routing rules that map HTTP endpoints to database operations — this is the core of the game's configuration system.

**Database** — persistent storage. Blog posts live here. The Database receives write and query operations from the Server and responds with acknowledgments or data. It has limited storage capacity (256 bytes), a processing queue, and connection limits. It's deliberately the slowest node in the chain because disk operations are inherently slower than in-memory processing.

The key difference: in the Moonberry Pi, internal communication was instant (everything was in one process). Now every operation crosses a network link with real latency and bandwidth limits. A database query that was "free" in the monolith now costs a full network round-trip.`,
		},
		{
			heading: 'How a request flows through the pipeline',
			body: `Every request follows the same path: Internet → Gateway → Server → Database → Server → Gateway → Internet.

**Upload (POST /api/blog/upload):**
1. Request arrives at the Gateway from the Internet
2. Gateway forwards it to the Server
3. Server's routing rules match POST /api/blog/upload → emit a "write" operation to the Database
4. Database stores the blog post, responds with a "write_ack"
5. Server's routing rules match write_ack → emit an HTTP 200 response back to the Gateway
6. Gateway forwards the response to the Internet
7. User sees "upload successful"

**Read (GET /api/blog/read):**
1. Same path, but the Server emits a "query" instead of a "write"
2. Database looks up the post and responds with a "query_response"
3. Server converts it to an HTTP 200 response and sends it back

The critical insight: the Server doesn't just forward packets. It **transforms** them. An HTTP request becomes a database operation. A database response becomes an HTTP response. The routing rules define these transformations. If the rules are wrong — targeting the wrong IP, using the wrong purpose — packets get lost or dropped.`,
		},
		{
			heading: 'Where it breaks under load',
			body: `Increase the traffic multiplier and watch the system fail in a predictable sequence:

**First, the Server queue fills up.** The Server does the most work per request — it has the longest processing time. As traffic increases, it falls behind. Requests pile up in its queue. Response times climb. Users are still getting responses, just slowly.

**Next, the Database queue fills up.** The Server pushes operations downstream faster than the Database can handle them. Now two queues are growing simultaneously. The Server is waiting for Database responses that take longer and longer, which means the Server holds onto each request longer, which makes its own queue grow faster. This is a **cascading backlog**.

**Then packets drop and users time out.** When a queue hits capacity, new packets are dropped. Users see timeouts. Your system has gone from "slow" to "broken."

This pattern — slow, then cascading, then failing — is the fundamental pattern of overload in any backend. Learning to recognize it in a 4-node topology gives you the instinct to spot it in far more complex systems.`,
		},
		{
			heading: 'Where to go from here',
			body: `The Intermediate Blog teaches you the pipeline: how requests flow through dedicated components, how routing rules transform packets, and what cascading failure looks like. But a gateway, one server, and one database won't survive real traffic.

The next scenario — the **Social Blog Platform** — takes the same blog product and scales it to handle thousands of users. Same endpoints (upload and read posts), plus search, feeds, and user accounts. The architecture grows to 18 nodes across 7 tiers:

- A **load balancer** distributes traffic across multiple servers
- A **cache** serves frequent reads from memory instead of hitting the database
- A **message queue** decouples slow background work from the request path
- **Database sharding** splits data across multiple nodes
- **Microservices** let each feature scale independently

Each addition solves a specific bottleneck from this scenario. The load balancer fixes the server queue problem. The cache fixes database read load. Sharding fixes the storage and write throughput cap. Before moving on, make sure you can trace a request from Internet to Database and back, and predict which node breaks first under load.`,
		},
	],
};
