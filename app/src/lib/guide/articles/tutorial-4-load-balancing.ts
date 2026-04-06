import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'tutorial-4-load-balancing',
	title: 'Level 4: Load Balancing',
	category: 'tutorial',
	summary: 'One server isn\'t enough. A load balancer distributes traffic across multiple server instances so no single machine bears all the load. Your first step into horizontal scaling.',
	sections: [
		{
			heading: 'The situation',
			body: `Same blog, more users. The cache from Level 3 solved your database problem — reads are fast because most of them hit the cache. But now the **Server** is the bottleneck.

Every request — reads and writes alike — goes through one Server node. The Server parses HTTP, runs routing rules, talks to the cache or database, builds responses, and sends them back. At 10-15 requests per second, its queue is permanently yellow. At 20, it goes red and requests start dropping.

You could make the server faster (bigger queue, faster processing — vertical scaling). But there's a cap on how fast one machine can be. And upgrading requires downtime.

**The question:** What if you had two servers instead of one?`,
		},
		{
			heading: 'The new component: Load Balancer',
			body: `A load balancer sits in front of your servers and distributes incoming requests across them.

The new architecture: Internet → Gateway → **Load Balancer** → Server 1 / Server 2 → Cache → Database

**How it works:**
1. A request arrives at the Load Balancer
2. The Load Balancer picks one of the servers (based on its distribution algorithm)
3. The request is forwarded to that server
4. The server processes it normally (cache lookup, database query, etc.)
5. The response goes back through the load balancer to the user

From the user's perspective, nothing changed. They send a request and get a response. But behind the scenes, the work is split across two machines. Each server handles roughly half the traffic, so each server's queue stays comfortable.`,
		},
		{
			heading: 'Distribution algorithms',
			body: `The load balancer needs a strategy for picking which server gets each request. The choice matters more than you'd think.

**Round-robin** — the simplest. Requests go to servers in turn: 1, 2, 1, 2, 1, 2... Every server gets an equal share. Works well when all requests take roughly the same time. Breaks down when some requests are expensive (a video upload vs. a health check) — the server handling the expensive request falls behind while the other sits idle.

**Least-connections** — sends each request to whichever server currently has the fewest active requests. This naturally balances load even when request costs vary, because busy servers stop receiving new work until they catch up. Requires the load balancer to track connection counts per server.

**Weighted round-robin** — like round-robin, but some servers get more traffic. Server A (8 vCPU) gets weight 4, Server B (2 vCPU) gets weight 1. Useful when your servers aren't identical — maybe you upgraded one but not the other.

**IP-hash** — hash the client's IP address to deterministically pick a server. The same client always goes to the same server. This is how **sticky sessions** work — if user session state is stored in server memory, the user must keep hitting the same server. But if that server dies, all its sessions are lost.

**Random** — surprisingly effective at scale. With many servers, random distribution is statistically close to even. No state to track, no coordination needed.`,
		},
		{
			heading: 'Health checks: what happens when a server dies?',
			body: `With one server, a crash takes down everything. With two servers behind a load balancer, a crash should only take down half your capacity — if the load balancer notices.

**Health checks** are periodic pings from the load balancer to each server: "Are you alive?" If a server fails several consecutive checks, the load balancer removes it from the pool and stops sending traffic to it. When it recovers, it's added back.

**Configuration:**
- Check interval — how often to ping (every 5 seconds)
- Failure threshold — how many consecutive failures before removal (3)
- Recovery threshold — how many consecutive successes before re-adding (2)

Without health checks, the load balancer blindly sends traffic to a dead server. Half your requests fail. With health checks, the surviving server absorbs all traffic — it's working harder, but the system stays up. This is your first taste of **redundancy**.`,
		},
		{
			heading: 'Vertical vs horizontal scaling',
			body: `You now have two ways to handle more traffic:

**Vertical scaling (scale up)** — make one server bigger. More CPU, more memory, bigger queue. Simple, no architectural changes. But: there's a maximum size, upgrades cause downtime, and you still have a single point of failure.

**Horizontal scaling (scale out)** — add more servers behind the load balancer. No downtime on existing servers. No hard limit on how many you can add. But: you need a load balancer, servers must be stateless (or use shared storage), and configuration is more complex.

The real world uses both. You vertically scale until you hit the limit of what one machine can do, then you horizontally scale by adding more machines. The load balancer is the enabler of horizontal scaling — without it, you have no way to distribute traffic.

**The stateless requirement:** For horizontal scaling to work, any request must be handleable by any server. If Server 1 stores user session data in memory, a request routed to Server 2 won't find it. Solutions: shared session storage (Redis), sticky sessions (always route the same user to the same server), or stateless design (every request carries all needed context, like a JWT token).`,
		},
		{
			heading: 'Where to go from here',
			body: `You can now scale your server layer horizontally. But the database is still a single node. All servers send queries to the same database, and as you add more servers, the database gets hammered harder.

The next level introduces **database replication and sharding** — splitting the database layer so reads and writes go to different nodes, and data is distributed across multiple machines. This is where things get interesting, because distributed data introduces new problems: replication lag, consistency tradeoffs, and shard key selection.`,
		},
	],
};
