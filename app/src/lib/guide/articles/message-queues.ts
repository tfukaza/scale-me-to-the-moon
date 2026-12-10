import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'message-queues',
	title: 'Message Queues and Async Processing',
	category: 'async',
	summary: 'How message queues decouple slow work from the request path, and why delivery guarantees, backpressure, and dead letter queues matter at scale.',
	practice: { href: '/queues', label: 'Play the Queue Workshop' },
	sections: [
		{
			heading: 'Why async processing exists',
			body: `Not every task belongs in the request-response cycle. When a user submits a form, they expect a fast acknowledgment — not a 30-second wait while your server sends a confirmation email, resizes an image, updates a search index, and notifies a dozen downstream services.

**Synchronous processing** means the client waits for everything to finish before it gets a response. If any step is slow, the entire request is slow. If any step fails, the entire request fails. At scale this creates a fragile chain: one sluggish downstream service can cascade latency into every endpoint that depends on it.

**Asynchronous processing** breaks that chain. The server accepts the request, drops a message onto a queue describing the work that needs to happen, and immediately responds to the client. A separate worker process picks up the message later and does the heavy lifting. The client gets a fast response. The slow work still happens — just not on the critical path.

This is the fundamental insight: **decouple the acceptance of work from the execution of work**. It makes your system faster, more resilient, and easier to scale.`,
		},
		{
			heading: 'How message queues work: producers, queues, and consumers',
			body: `A message queue system has three components:

**Producers** are the services that create messages. A message is just a blob of data describing work to be done — "send welcome email to user 4821" or "resize image abc.jpg to 200x200." The producer publishes the message to the queue and moves on.

**The queue** buffers messages until a consumer is ready. The broker can confirm that it accepted a publish before any worker has seen the message. Delivery order and durability depend on the queue and its configuration.

**Consumers** (also called workers) pull messages from the queue and process them. A consumer reads a message, does the work, and then **acknowledges** the message — telling the queue "I handled this, you can delete it." If the consumer crashes before acknowledging, the queue assumes the message wasn't processed and makes it available again.

This three-part pattern — produce, buffer, consume — is one of the most important building blocks in distributed systems. It appears everywhere: email delivery pipelines, video transcoding, payment processing, analytics ingestion, and thousands of other use cases.`,
		},
		{
			heading: 'Delivery guarantees: how many times will a message be processed?',
			body: `When you send a message through a queue, how many times will the consumer see it? This sounds like a simple question, but it's one of the hardest problems in distributed systems. There are three delivery guarantee levels:

**At-most-once delivery** means the message will be delivered zero or one times. The queue sends the message and immediately deletes it, without waiting for an acknowledgment. If the consumer crashes mid-processing, the message is gone. This is the fastest option but risks data loss. Use it when losing an occasional message is acceptable — metrics collection, non-critical logging.

**At-least-once delivery** means the message will be delivered one or more times. The queue keeps the message until the consumer explicitly acknowledges it. If the consumer crashes before acknowledging, the queue re-delivers the message. The risk: the consumer might process the same message twice (it finished the work but crashed before sending the ack). This is the most common guarantee in production systems. To handle duplicates, consumers need to be **idempotent** — processing the same message twice should produce the same result as processing it once.

**Exactly-once delivery** means the message will be delivered and processed exactly one time. This is what everyone wants and almost nobody truly gets. Achieving it requires tight coordination between the queue and the consumer — often using transactions or deduplication IDs. Kafka supports exactly-once semantics within its ecosystem, but the moment you interact with an external system (a database, an API), you're back to at-least-once with idempotency. True exactly-once is more of an engineering ideal than a practical default.

In practice, **at-least-once with idempotent consumers** is the industry standard. Design your workers so that processing a message twice is harmless, and you'll handle the vast majority of failure scenarios gracefully.`,
		},
		{
			heading: 'Backpressure: when producers outrun consumers',
			body: `What happens when messages arrive faster than workers can process them? The queue fills up. This is called **backpressure**, and how you handle it determines whether your system degrades gracefully or falls over.

Every queue has a **buffer limit** — a maximum number of messages (or total bytes) it can hold. When the buffer is full, the queue has a few options:

1. **Reject new messages**: The producer gets an error. This is honest — the producer knows immediately that the system is overloaded and can decide what to do (retry, drop, alert). But it means work is being refused.
2. **Drop oldest messages**: The queue evicts old messages to make room for new ones. This makes sense when freshness matters more than completeness — live dashboards, real-time bidding, sensor data where only the latest reading matters.
3. **Block the producer**: The producer's publish call blocks until space is available. This automatically throttles the producer to match the consumer's speed, but it can stall your entire upstream pipeline if you're not careful.

To handle sustained overload, increase processing capacity or reduce the arrival rate. More workers help when jobs can run in parallel and downstream services can keep up. A single ordering group or a slow destination can cap throughput even as the worker pool grows.

Watch both **queue depth** (how much work is waiting) and **oldest message age** (how long it has waited). A bigger buffer can absorb a short burst. During sustained overload, keep completion deadlines by increasing processing capacity or reducing admission.`,
		},
		{
			heading: 'Choosing what a worker takes next',
			body: `Parallel workers can finish jobs in a different order from the order they received them. If a shipment needs a reservation first, a FIFO group for each order lets that order proceed sequentially while other orders run on other workers. A single global group serializes every order, even when there are idle workers.

A priority queue can dispatch urgent messages ahead of queued routine work. Strict priority delays routine jobs as long as there is urgent work waiting. Weighted scheduling gives routine work a share of dispatches when both classes are backlogged. Workers in the workshop finish their current job before taking a higher-priority one.`,
		},
		{
			heading: 'Dead letter queues: where failed messages go',
			body: `Sometimes a message simply cannot be processed. Maybe the payload is malformed. Maybe the worker hits a bug that causes it to crash every time it tries to handle that specific message. Without intervention, this creates a **poison pill**: the queue re-delivers the message, the worker crashes, the queue re-delivers again, forever.

A **dead letter queue (DLQ)** breaks this cycle. After a message has been attempted and failed a configurable number of times (the **max retry count**), the queue moves it to a separate dead letter queue instead of retrying again. The DLQ is a holding area for messages that need human attention.

DLQs serve several purposes:

- **They prevent poison pills from blocking the queue.** Other messages behind the failed one can proceed.
- **They preserve evidence.** Instead of silently dropping bad messages, you can inspect them later, figure out what went wrong, fix the bug, and replay them.
- **They enable alerting.** A non-empty DLQ is a clear signal that something in your pipeline is broken.

In a well-run system, the DLQ is monitored with alerts. When messages land there, an engineer investigates, fixes the root cause, and replays the messages from the DLQ back into the main queue. Ignoring your DLQ is like ignoring the check-engine light — eventually something important will break.`,
		},
		{
			heading: 'Real-world message queue systems',
			body: `There are several battle-tested message queue systems, each with different strengths:

**RabbitMQ** is a traditional message broker that implements the AMQP protocol. It excels at **complex routing** — you can route messages to different queues based on headers, topics, or custom logic. It supports at-least-once delivery with acknowledgments, has built-in dead letter queues, and is a good general-purpose choice. Think of it as the Swiss Army knife of message queues. It's widely used for task queues, event routing, and RPC-style patterns.

**Apache Kafka** is a distributed event streaming platform designed for **extremely high throughput**. Instead of deleting messages after consumption, Kafka retains them for a configurable period (hours, days, or forever). This means multiple consumers can independently read the same stream of events at their own pace. Kafka is optimized for use cases like real-time analytics pipelines, event sourcing, and log aggregation — anywhere you need to process millions of events per second and potentially replay history.

**Amazon SQS** (Simple Queue Service) is a fully managed queue service in AWS. Standard queues offer at-least-once delivery and best-effort ordering. FIFO queues add producer-side deduplication and ordering within message groups. A worker can still receive a message again after its visibility timeout, so external writes need their own idempotency strategy.

**Which should you choose?** If you need sophisticated routing logic, RabbitMQ. If you need massive throughput, event replay, or stream processing, Kafka. If you want zero operational burden and you're on AWS, SQS. Many large systems use more than one — Kafka for the high-volume event backbone, SQS or RabbitMQ for task-specific job queues.`,
		},
	],
};
