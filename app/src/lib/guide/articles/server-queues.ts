import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'server-queues',
	title: 'Server Processing Queues and Concurrency',
	category: 'scaling',
	summary: 'How servers juggle incoming requests, what happens when they can\'t keep up, and why queue depth is the first sign of trouble.',
	sections: [
		{
			heading: 'What happens when a request arrives',
			body: `When a user's request reaches your server, it doesn't get processed instantly. It enters a **processing queue** — a line of work waiting to be handled.

Think of a restaurant kitchen. Orders come in from the dining room and get pinned to a rail. The cooks work through them one by one (or a few at a time if you have multiple cooks). If orders arrive faster than the kitchen can plate them, the rail gets longer and longer. That rail is your processing queue.

Every server has one, whether it's explicit or implicit. An HTTP server accepts a TCP connection, places the request into an internal queue, and a worker picks it up when one becomes available. The request waits in that queue until processing capacity frees up. The time spent waiting is **queuing delay**, and it's one of the biggest contributors to the latency your users actually experience.`,
		},
		{
			heading: 'Processing capacity: threads, event loops, and goroutines',
			body: `How many requests a server handles simultaneously depends on its **concurrency model** — the mechanism it uses to do multiple things at once.

**Thread-based servers** (traditional Java, C#, PHP) assign one operating system thread per request. A thread is an independent execution path with its own stack. If you have 200 threads, you can process 200 requests simultaneously. The 201st request waits in the queue. Threads are relatively heavyweight — each one consumes memory (typically 1-8 MB for the stack alone), and the OS pays a cost to switch between them.

**Event loop servers** (Node.js, Nginx) use a single thread to handle many requests by never blocking. Instead of waiting for a database query to return, the server says "call me back when it's done" and moves on to the next request. This works extremely well for I/O-bound workloads (most web apps) but poorly for CPU-intensive tasks, since one heavy computation blocks the entire loop.

**Lightweight thread servers** (Go's goroutines, Erlang's processes, Java's virtual threads) split the difference. They use many thousands of very cheap "green threads" scheduled by the language runtime rather than the OS. A Go server might run 100,000 goroutines on a handful of OS threads. This gives you thread-like simplicity with event-loop-like efficiency.

Regardless of the model, the principle is the same: there is a **finite number of requests your server can work on at once**. Everything beyond that capacity queues up.`,
		},
		{
			heading: 'What happens when the queue is full',
			body: `Every queue has a limit. When the queue is full and another request arrives, the server has no room for it. At that point, one of two things happens:

1. **The request is dropped.** The server silently closes the connection. The client gets a timeout or a connection reset. This is common at the TCP level — the OS has a finite **listen backlog**, and connections beyond it are simply refused.

2. **The server returns an error.** Specifically, it responds with **503 Service Unavailable** — the HTTP status code that means "I'm alive, but I can't handle your request right now." A well-behaved server sends this with a **Retry-After** header telling the client when to try again.

Either way, the user's request fails. This is the moment your service degrades from "slow" to "broken." Before the queue fills, requests are delayed but eventually processed. After it fills, requests are **lost**.

This is why monitoring queue depth is critical. A full queue isn't something you want to discover from user complaints — you want to detect it *before* it happens.`,
		},
		{
			heading: 'Queue depth as a health signal',
			body: `Queue depth — the number of requests currently waiting — is one of the most important metrics in backend engineering. It tells you something that CPU utilization and request count alone cannot: **whether you're keeping up.**

Here's the key insight. If requests arrive at 100 per second and your server processes 100 per second, queue depth stays near zero. Everything is fine. If requests arrive at 110 per second and you process 100, the queue grows by 10 every second. Within a minute, you have 600 queued requests. Within two minutes, your queue is full and you're dropping traffic.

The queue is a **leading indicator**. CPU might still look fine at 70%. Average latency might look acceptable because you're averaging fast responses with slow queued ones. But queue depth is growing linearly, and that trend line points directly at an outage.

**Stable queue depth** (fluctuates but doesn't trend upward) means you have enough capacity with some headroom being consumed by bursts. **Growing queue depth** means your arrival rate exceeds your processing rate and you need to act — either by scaling up, shedding load, or both.`,
		},
		{
			heading: 'Vertical scaling vs horizontal scaling',
			body: `When your queue is growing, you have two fundamental options for adding capacity.

**Vertical scaling** (scaling up) means making the individual server more powerful. More threads, faster CPUs, more memory. In practice, this means upgrading to a bigger machine. The advantages: your architecture stays simple (one server, no coordination needed), and some workloads — especially those with shared in-memory state — are hard to distribute. The disadvantages: there's a ceiling (you can't buy a CPU that's 100x faster), it's expensive at the high end, and a single server is a single point of failure.

**Horizontal scaling** (scaling out) means adding more servers and distributing traffic across them with a **load balancer**. Instead of one server handling 1,000 requests per second, you run ten servers each handling 100. The advantages: there's no ceiling (just add more servers), it provides redundancy (one server failing doesn't take down the system), and commodity hardware is cheap. The disadvantages: you need a load balancer, your application must be **stateless** (or you need sticky sessions / external state stores), and distributed systems are harder to reason about.

In the real world, most teams do both: vertically scale to a reasonable machine size, then horizontally scale beyond that. The queue depth on individual servers tells you when vertical scaling has hit its limit. The aggregate queue depth across all servers tells you when you need more horizontal capacity.`,
		},
		{
			heading: 'Connection pools: queues on the outbound side',
			body: `So far we've talked about the queue of **inbound** requests — users waiting for your server. But your server itself is a client of other services. When it queries a database, calls an API, or reaches a cache, it needs a **connection** to that downstream system. And connections are limited too.

A **connection pool** is a fixed set of pre-established connections to a downstream resource (usually a database). Instead of opening a new TCP connection for every query — which is slow and wasteful — the server grabs an idle connection from the pool, uses it, and returns it.

If the pool has 20 connections and 20 requests are simultaneously querying the database, the 21st request has to **wait for a connection to free up**. Sound familiar? It's the same queuing pattern, just on the outbound side. The pool has a maximum size, requests queue up waiting for an available connection, and if the wait is too long, the request times out.

This means your server can have plenty of inbound processing capacity but still bottleneck on outbound connections. You might have 500 threads ready to work, but if your database connection pool is limited to 50, only 50 of those threads can actually make progress on database queries at any given time. The rest queue up waiting for a connection.

**Pool exhaustion** — when every connection in the pool is busy and the wait queue is growing — is one of the most common causes of cascading failures. Your server looks healthy (low CPU, plenty of memory) but latency is climbing because every request is stuck waiting for a database connection. And because requests are stuck, they hold onto their inbound processing slot longer, which fills the inbound queue, which leads to 503s.`,
		},
	],
};
