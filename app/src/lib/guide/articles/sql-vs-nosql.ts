import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'sql-vs-nosql',
	title: 'Choosing Between SQL and NoSQL Databases',
	category: 'databases',
	summary: 'Compare tables, documents, and caches by the reads, writes, and guarantees your application needs.',
	practice: { href: '/scenarios/blog-schema-design', label: 'Play Design the blog schema' },
	sections: [
		{
			heading: 'Start with the application’s requests',
			body: `The publishing app needs to open one post by ID, list an author’s newest posts, and show the author’s current name after a rename. The **Profiles** app owns the name. Publishing can look it up each time or keep a copy it can read alongside the post.

Write down what each request already knows, how often it runs, what must update together, and how much staleness is acceptable. These answers help you choose keys, indexes, and where related information lives.`,
		},
		{
			heading: 'PostgreSQL tables and joins',
			body: `Store posts in one table and authors in another. Each post has an **author ID**. A foreign key enforces that the ID refers to an existing author. A join retrieves the post and author in a single query. The database still has to access both records. When an author renames, the display name changes in one author row.

An index on author ID and publication order helps find that author’s newest posts without scanning the whole posts table. Each publish also maintains the index. PostgreSQL supports document-shaped data as well, including indexable **JSONB**.`,
			links: [
				{ href: 'https://www.postgresql.org/docs/current/tutorial-join.html', label: 'PostgreSQL joins' },
				{ href: 'https://www.postgresql.org/docs/current/ddl-constraints.html', label: 'PostgreSQL constraints' },
				{ href: 'https://www.postgresql.org/docs/current/indexes-intro.html', label: 'PostgreSQL indexes' },
				{ href: 'https://www.postgresql.org/docs/current/datatype-json.html', label: 'PostgreSQL JSON types' },
			],
		},
		{
			heading: 'MongoDB references and embedded fields',
			body: `A MongoDB post document can keep an **author ID** and resolve it with a separate lookup or an aggregation. This keeps the author’s name in one place. The alternative in the blog exercise is to **embed a copy** of the name in each post document. A post page can get everything it needs from one document. If the author has 72 posts, a rename may need to update 72 copies.

Waiting for those copies makes the rename slower. Acknowledging first leaves a window when a page can show the old name. Those are choices the application makes for this design. MongoDB also supports indexes, schema validation, and transactions across documents.`,
			links: [
				{ href: '/scenarios/blog-author-rename', label: 'Play Rename a prolific author' },
				{ href: 'https://www.mongodb.com/docs/manual/data-modeling/', label: 'MongoDB data modeling' },
				{ href: 'https://www.mongodb.com/docs/manual/data-modeling/referencing/', label: 'MongoDB references and lookups' },
				{ href: 'https://www.mongodb.com/docs/manual/tutorial/model-data-for-atomic-operations/', label: 'MongoDB atomic writes' },
			],
		},
		{
			heading: 'Redis caching and Cassandra history',
			body: `**Redis** can cache a popular post in front of either database. In a cache-aside design, the app checks Redis first. On a miss, it reads the primary and fills the cache. The key’s time to live limits how long that copy stays resident. The app can also invalidate a cached key after an update. In Cache expiry, compare how often a shorter TTL refreshes the post with how often it sends traffic to the primary.

**Cassandra** can organize recent activity by user so a history query reaches the partition it needs. Choose a partition key for the query you need to serve, then consider whether your busiest key will concentrate too much work. Read and write consistency levels affect which replicas must reply. In the quorum exercises, watch what changes when a replica is unreachable.`,
			links: [
				{ href: '/scenarios/redis-hot-key', label: 'Play Redis hot-key caching' },
				{ href: '/scenarios/redis-hot-key', label: 'Try Redis caching and expiry' },
				{ href: '/scenarios/cassandra-partition-key', label: 'Play Cassandra partition keys' },
				{ href: '/scenarios/cassandra-quorum', label: 'Play Cassandra read quorum' },
				{ href: 'https://redis.io/docs/latest/develop/use-cases/cache-aside/', label: 'Redis cache-aside' },
				{ href: 'https://cassandra.apache.org/doc/stable/cassandra/architecture/dynamo.html', label: 'Cassandra replication and consistency' },
			],
		},
		{
			heading: 'Compare a specific design under the same traffic',
			body: `In The Link Exchange, one layout acknowledges a publish and lets the app maintain the secondary lookup in the background. The transactional index design acknowledges once both indexes are current. Run the immediate redirect exercise to see which destination the lookup returns. Then try bucketing a busy creator and check how many partitions a read must visit.

Adding another database or cache also adds a path to configure, monitor, and recover. Start with the simplest layout that meets the customer promises, then replay a concrete change and inspect the cost. The game models these decisions with shared work budgets and simplified storage operations.`,
			links: [
				{ href: '/link-exchange', label: 'Play The Link Exchange' },
				{ href: '/scenarios/index-consistency', label: 'Play Transactional secondary index' },
			],
		},
	],
};
