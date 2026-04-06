import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'network-bandwidth',
	title: 'Network Bandwidth and Adapters',
	category: 'networking',
	summary: 'What bandwidth actually is, how network adapters limit throughput, and why bandwidth is rarely your first bottleneck.',
	sections: [
		{
			heading: 'Bandwidth vs latency: two different things',
			body: `People confuse bandwidth and latency constantly. They are fundamentally different measurements.

**Bandwidth** (or throughput) is **how much data** you can push through a link per unit of time. Think of it as the width of a pipe. A 1 Gbps network link can move 1 gigabit of data every second — regardless of how far the data has to travel.

**Latency** is **how long it takes** for a single piece of data to travel from point A to point B. Think of it as the length of the pipe. A packet traveling from New York to Tokyo takes about 80ms one-way because of the speed of light through fiber optic cable — and no amount of bandwidth changes that.

A helpful analogy: imagine a highway between two cities. Bandwidth is the number of lanes (how many cars can pass per second). Latency is the length of the highway (how long one car takes to arrive). Adding more lanes doesn't make the highway shorter. Making the highway shorter doesn't add more lanes.

In practice, this means:
- **High bandwidth, high latency**: You can transfer large files quickly between distant data centers, but each individual request still takes a while to get a response. Bulk transfers are fine; interactive requests feel sluggish.
- **Low bandwidth, low latency**: A nearby server with a slow link. Individual packets arrive almost instantly, but you can't push much data per second. Fine for small API calls; terrible for streaming video.

Most backend systems care about **both**. Latency determines how fast a single request completes. Bandwidth determines how many requests you can serve simultaneously before the link saturates.`,
		},
		{
			heading: 'Network adapters (NICs): the gatekeeper',
			body: `A **Network Interface Card (NIC)** — also called a network adapter — is the physical hardware that connects a server to a network. Every server has at least one. It's the boundary between the machine's internal bus and the network wire.

The NIC determines the **maximum throughput** a machine can push or receive on a given connection. Even if your network backbone can handle 100 Gbps, a server with a 1 Gbps NIC can only send or receive 1 Gbps on that interface. The NIC is the bottleneck at the edge.

In modern data centers, you'll see a range of NIC speeds:
- **1 Gbps**: Common on older or smaller servers. Roughly 125 MB/s.
- **10 Gbps**: The current standard for most cloud instances.
- **25-100 Gbps**: High-performance instances, database servers, storage nodes.

A critical detail: each NIC is **per-connection**. If a server has two NICs — one for the public internet and one for the internal network — they operate independently. Traffic on one doesn't consume capacity on the other. This is how machines handle public-facing API traffic and internal database traffic simultaneously without them interfering.`,
		},
		{
			heading: 'Full duplex: send and receive are independent',
			body: `Modern network links are **full duplex**, meaning they can send and receive data **simultaneously** at full speed. A 1 Gbps full-duplex link can push 1 Gbps outbound while simultaneously receiving 1 Gbps inbound. The two directions use separate physical channels (separate wire pairs in copper, separate wavelengths in fiber).

This is why network specs often list a single number (e.g., "10 Gbps") but the effective aggregate capacity is double that. Sending doesn't compete with receiving.

The alternative — **half duplex** — means the link can only send or receive at any given moment, not both. Old Ethernet hubs and some wireless connections work this way. In modern wired data center networks, you can assume full duplex everywhere.

Why this matters for backend systems: a web server is constantly doing both. It **receives** HTTP requests from clients while simultaneously **sending** responses back. Under full duplex, these two streams don't interfere. The inbound request load doesn't eat into the outbound response capacity. This effectively doubles the useful throughput of every link compared to half duplex.`,
		},
		{
			heading: 'Internal vs external network speeds',
			body: `One of the biggest misconceptions in backend engineering is assuming all network links are equally fast. In reality, there is an **orders-of-magnitude difference** between datacenter-internal traffic and public internet traffic.

**Inside a data center**, machines talk to each other over high-speed switched networks. Latencies are typically **0.1-1ms** between machines in the same rack and **1-5ms** across the data center. Bandwidth is abundant — 10-100 Gbps per link is standard. The network is purpose-built, with short cable runs and no congestion from unrelated traffic.

**Over the public internet**, traffic crosses multiple autonomous systems, fiber backbones, and peering points. Latencies are typically **20-200ms** depending on geographic distance — and can spike much higher during congestion. Bandwidth is shared with millions of other users, and actual throughput depends on the weakest link in the chain.

This means:
- A database query from your app server to your database (same data center) takes **~1ms** of network time.
- The same-sized payload traveling from a user's browser to your server (public internet) takes **50-200ms** of network time.
- Internal service-to-service calls are roughly **100x faster** on the wire than public requests.

This is why backend architects put so much effort into minimizing the number of public internet round-trips. Doing 5 internal service calls to compose a response adds maybe 5-10ms. But having the client make 5 separate HTTP requests over the public internet adds 250-1000ms. **Aggregate internally, respond once externally.**`,
		},
		{
			heading: 'When bandwidth becomes a bottleneck',
			body: `Here is a counterintuitive truth about backend systems: **bandwidth is almost never your first bottleneck**. In a typical web application, the bottleneck order is usually:

1. **Database** — Queries are slow, connections are limited, disk I/O is finite.
2. **CPU** — Application logic, serialization, encryption, and compression consume compute.
3. **Memory** — Caching layers fill up, garbage collection pauses increase.
4. **Bandwidth** — The network link itself saturates.

Why is bandwidth usually last? Because most web traffic is **small**. A typical API response is 1-50 KB. Even at 10,000 requests per second, that's only 100-500 MB/s — well within a single 10 Gbps NIC (which handles ~1.25 GB/s). Your database will fall over long before you saturate the wire.

Bandwidth becomes the bottleneck in specific situations:
- **Large payload services**: Video streaming, file hosting, image-heavy APIs. When each response is megabytes instead of kilobytes, the math changes fast.
- **High fan-out internal traffic**: A single API call that triggers dozens of internal service calls, each carrying substantial data. The internal NICs add up.
- **Database replication**: Synchronizing large datasets between database nodes can saturate internal links, especially during initial sync or recovery.
- **Burst traffic**: Traffic patterns aren't uniform. A viral post or a flash sale can spike bandwidth 10-100x above baseline for minutes.

The practical takeaway: **don't optimize for bandwidth first**. Profile your system. If your database queries take 50ms and your network transfer takes 0.5ms, speeding up the network by 10x saves you 0.45ms. Speeding up the database by 10x saves you 45ms. Spend your effort where the time actually goes.`,
		},
		{
			heading: 'Bandwidth budgets: chunks, not packets',
			body: `Network adapters don't process data one packet at a time on demand. They operate on a **budget** system — accumulating capacity over time and spending it in chunks.

In real hardware, a NIC maintains internal buffers and processes data in bursts aligned to clock cycles. It's not "one packet in, one packet out" — it's "I have X bytes of capacity this cycle, let me drain as many queued packets as fit within that budget." If a packet is too large for the remaining budget, it waits until the next cycle tops up the budget.

This has practical consequences:

**Bursty throughput**: A link might appear idle for a few milliseconds, then push a burst of packets all at once. Average throughput is the advertised speed, but instantaneous throughput fluctuates. Monitoring tools that sample at low frequency can miss these bursts entirely.

**Large packets cost more**: A 1500-byte packet (standard Ethernet MTU) consumes 1500 bytes of budget. A 64-byte TCP ACK consumes only 64 bytes. If your adapter has a budget of 10,000 bytes per cycle, it can drain ~6 large packets or ~156 small packets. This means a mix of large and small packets interact: one large data transfer can delay many small control packets waiting in the same buffer.

**Budget caps prevent runaway accumulation**: If no data is sent for a while, the budget doesn't grow infinitely. It caps at some maximum (typically one second's worth of throughput). This prevents a long idle period from creating an unrealistic burst. You can't "save up" bandwidth.

Understanding the budget model helps explain why adding more bandwidth doesn't always fix throughput problems. If your packets are large and bursty, you might need deeper buffers, not faster links.`,
		},
	],
};
