import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'nosql-eventual-consistency',
	title: 'NoSQL Databases and Eventual Consistency',
	category: 'databases',
	summary: 'Why NoSQL databases trade consistency for speed, and what "eventually consistent" actually means.',
	sections: [
		{
			heading: 'SQL vs NoSQL: the core difference',
			body: `In the real world, there are two broad families of databases.

**SQL databases** (PostgreSQL, MySQL) store data in tables with rows and columns and a fixed schema. They support complex queries that join data across tables — for example, "find all blog posts by users who signed up last month." They guarantee strong consistency: once a write succeeds, every subsequent read sees it.

**NoSQL databases** (MongoDB, DynamoDB, Cassandra) store data in more flexible formats — documents, key-value pairs, or wide columns. They're optimized for fast single-key lookups and high write throughput. They often sacrifice some consistency guarantees to achieve this speed.

Neither is "better." They solve different problems. The choice depends on your access patterns and scale requirements.`,
		},
		{
			heading: 'Why would you have multiple copies of data?',
			body: `Eventual consistency only matters when you have **multiple copies of the same data** — a distributed database running on multiple servers (nodes). Why would you do this?

1. **Redundancy**: If one server dies, others still have the data. Your blog posts don't vanish because a hard drive failed.
2. **Performance**: Reads can be served from the nearest or least-busy node instead of all hitting one server.
3. **Scale**: One database server can only handle so many queries per second. Spreading reads across replicas multiplies your capacity.

The problem is: if you write new data to one node, the other nodes don't have that update instantly. It takes some amount of time to propagate. So there's a window where different nodes disagree about what the current value is.`,
		},
		{
			heading: 'What eventual consistency means',
			body: `**Eventual consistency** means: if you stop writing, all nodes will **eventually** converge to the same value. It doesn't tell you *when* — could be milliseconds, could be seconds. During that window, two different clients reading from two different nodes might get different answers.

A classic example: you update your profile picture. You see the new one immediately (your read hits the node you just wrote to). Your friend, whose request hits a different node, still sees your old picture for a few seconds. That's eventual consistency in action.

For a profile picture, nobody cares about a few seconds of staleness. For a bank balance, you absolutely do. The question is always: **does my application tolerate stale reads?**`,
		},
		{
			heading: 'The alternative: strong consistency',
			body: `A **strongly consistent** system guarantees that after a write succeeds, every subsequent read — from any node in the cluster — sees that write. No stale data, ever.

The cost: strong consistency requires **coordination between nodes** before confirming a write. The primary node has to wait until replicas acknowledge the update. This adds latency to every write — and if a replica is slow or unreachable, the write might block entirely.

This is why SQL databases with synchronous replication are slower under heavy write load: every write has to wait for the replica to confirm.`,
		},
		{
			heading: 'The CAP theorem',
			body: `This tradeoff is formalized by the **CAP theorem**, which says a distributed system can only fully guarantee two of three properties:

- **C — Consistency**: Every read gets the most recent write.
- **A — Availability**: Every request gets a response (even if it might be stale).
- **P — Partition tolerance**: The system keeps working even if network connections between nodes are broken.

In practice, network partitions *do* happen (cables get cut, switches fail, data centers lose connectivity). So you have to tolerate **P**. That forces a choice between **C** and **A**.

- **CP systems** (strong consistency): Refuse to answer reads during a partition rather than return stale data. PostgreSQL with synchronous replicas behaves this way.
- **AP systems** (eventual consistency): Keep serving reads during a partition, even if the data might be stale. Cassandra, DynamoDB, and most NoSQL databases choose this.

There is no right answer. It depends on what your application can tolerate.`,
		},
		{
			heading: 'When to use what',
			body: `**Use SQL / strong consistency when:**
- Correctness matters more than speed (financial transactions, inventory counts, user authentication)
- You need complex queries that join multiple tables
- Your write volume is moderate

**Use NoSQL / eventual consistency when:**
- You need very high read/write throughput
- Your access pattern is simple (get by key, put by key)
- Your application can tolerate briefly stale data (social feeds, analytics, content delivery)
- You need to scale horizontally across many nodes

Many real-world systems use both: SQL for the critical path (user accounts, payments) and NoSQL for the high-volume path (activity feeds, session storage, caching).`,
		},
	],
};
