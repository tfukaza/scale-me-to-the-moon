import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'nosql-eventual-consistency',
	title: 'NoSQL Databases and Eventual Consistency',
	category: 'databases',
	summary: 'How replica coordination, consistency levels, and network partitions affect what applications can read.',
	sections: [
		{
			heading: 'Where a stale read comes from',
			body: `A PostgreSQL read from an asynchronous replica can lag a committed write. Cassandra lets the application choose how many replicas acknowledge an operation. A MongoDB application can also read a copied field from a document while the process responsible for updating that copy is still running.

Check where a read goes, when a write is acknowledged, and how the data reaches the copy that serves the read.`,
			links: [{ href: '/guide/sql-vs-nosql', label: 'Choosing Between SQL and NoSQL Databases' }],
		},
		{
			heading: 'Why would you have multiple copies of data?',
			body: `A distributed database may keep multiple copies of data on different servers. Each copy is called a replica. Why would you do this?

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
			body: `With **linearizable** reads and writes, a read that starts after an acknowledged write sees that write or a later one. The system must ensure that a replica asked to serve such a read can prove it has the current value.

Coordination can involve a leader, a quorum, or another protocol. It adds work and may prevent successful operations when the required participants are unreachable. Waiting for synchronous replication is one part of some systems’ write guarantees. Read routing and failover also have to uphold the promise.`,
		},
		{
			heading: 'The CAP theorem',
			body: `During a partition, some live nodes cannot communicate. The CAP theorem says an asynchronous replicated read/write service cannot guarantee both linearizability and successful responses to every request at every non-failing node under those conditions.

A service can reject an operation when the required replicas cannot coordinate. It can also permit an operation with a weaker guarantee, such as a read that may be stale. Policies can vary by operation. Different operations in the same application may tolerate different outcomes.

Cassandra illustrates **tunable consistency**. With three replicas, a write at ONE can be acknowledged by one replica. A read at ONE can use a different replica and miss that write. At QUORUM for both operations, each waits for two replicas, and those sets overlap. Under an outage that leaves only one replica reachable, QUORUM is unavailable. Recent Activity lets you compare those settings and inspect which copies replied.

[Gilbert and Lynch’s CAP paper](https://groups.csail.mit.edu/tds/papers/Gilbert/Brewer2.pdf) and [Cassandra’s consistency documentation](https://cassandra.apache.org/doc/stable/cassandra/architecture/dynamo.html) describe these guarantees in more detail.`,
		},
		{
			heading: 'When to use what',
			body: `**Prioritize stronger guarantees when:**
- Correctness matters more than speed (financial transactions, inventory counts, user authentication)
- You need complex queries that join multiple tables
- Your write volume is moderate

**Consider weaker replica guarantees when:**
- You need very high read/write throughput
- Your access pattern is simple (get by key, put by key)
- Your application can tolerate briefly stale data (social feeds, analytics, content delivery)
- You need to scale horizontally across many nodes

Many real-world systems use both: SQL for the critical path (user accounts, payments) and NoSQL for the high-volume path (activity feeds, session storage, caching).`,
		},
	],
};
