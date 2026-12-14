import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'sql-vs-nosql',
	title: 'Choosing Between SQL and NoSQL Databases',
	category: 'databases',
	summary: 'Compare tables, documents, and caches by the reads, writes, and guarantees your application needs.',
	practice: { href: '/workshops/new-grad/blog-data', label: 'Play Moonrise Publishing · Part 1 — The publishing platform' },
	sections: [
		{
			heading: 'Which question comes first?',
			body: `**NoSQL** groups several families with different strengths. Products can overlap. PostgreSQL can store documents and DynamoDB supports documents and key-value access.

**Relational** tables let you combine records in different ways and enforce links. A **document** gathers details of one item, even when attributes differ. A **key-value** lookup takes a known key and returns its value. A **wide-column** store groups ordered rows for predictable queries. A **graph** represents entities and relationships directly.

A contact list can stay in PostgreSQL with an index on each end of a friendship. For changing questions about paths through the network, Neo4j lets you follow stored relationships directly. That can save repeated index searches. Both approaches still have to examine a popular person’s many neighbors. A search limit saves work but risks missing suggestions.`,
			links: [
				{ href: 'https://neo4j.com/docs/getting-started/data-modeling/', label: 'Graph data modeling' },
				{
					href: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html',
					label: 'DynamoDB read consistency',
				},
			],
		},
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
			body: `A MongoDB post document can keep an **author ID** and resolve it with a separate lookup or an aggregation. This keeps the author’s name in one place. MongoDB can also **embed a copy** of the name in each post document. A post page can get everything it needs from one document. If the author has 73 posts, a rename may need to update 73 copies.

Waiting for those copies makes the rename slower. Acknowledging first leaves a window when a page can show the old name. Those are choices the application makes for this design. MongoDB also supports indexes, schema validation, and transactions across documents.`,
			links: [
				{ href: '/workshops/new-grad/byline', label: 'Play Moonrise Publishing · Part 2 — The byline correction' },
				{ href: 'https://www.mongodb.com/docs/manual/data-modeling/', label: 'MongoDB data modeling' },
				{
					href: 'https://www.mongodb.com/docs/manual/data-modeling/referencing/',
					label: 'MongoDB references and lookups',
				},
				{
					href: 'https://www.mongodb.com/docs/manual/tutorial/model-data-for-atomic-operations/',
					label: 'MongoDB atomic writes',
				},
			],
		},
		{
			heading: 'Redis caching and Cassandra history',
			body: `**Redis** earns its keep when many readers ask for the same post. Even an indexed PostgreSQL lookup takes work each time. A shared copy in memory can spare the database thousands of reads. If everyone asks for a different post, checking the cache adds a round trip to most requests. In a cache-aside design, the app checks Redis first. On a miss, it reads the primary and fills the cache. The key’s time to live limits how long that copy stays resident. The app can also invalidate a cached key after an update. In The viral blog, compare how often a shorter TTL refreshes the post with how often it sends traffic to the primary.

**Cassandra** can spread incoming activity across machines by user. It fits a large stream of events with predictable reads. A new question such as “which accounts used this device?” might require a second table maintained on every write. If reports change frequently, an existing PostgreSQL database with an ordered index may be simpler. Choose a partition key for the query you need to serve, then consider whether your busiest key will concentrate too much work. Read and write consistency levels affect which replicas must reply. Activity history explores how ordering and time buckets affect the records a query visits.`,
			links: [
				{ href: '/workshops/new-grad/blog', label: 'Play Redis hot-key caching' },
				{ href: '/workshops/new-grad/product-catalog', label: 'Play Orbit Books · Part 1 — The expanding catalog' },
				{ href: '/workshops/junior/history-store', label: 'Play Cassandra partition keys' },
				{ href: '/workshops/junior/people', label: 'Play People you may know' },
				{ href: 'https://redis.io/docs/latest/develop/use-cases/cache-aside/', label: 'Redis cache-aside' },
				{
					href: 'https://cassandra.apache.org/doc/stable/cassandra/architecture/dynamo.html',
					label: 'Cassandra replication and consistency',
				},
			],
		},
		{
			heading: 'Compare a specific design under the same traffic',
			body: `A QR code on a festival ticket opens a short URL. The app looks up one code to find its destination. An editor asks a different question on the dashboard. Which links did my studio publish most recently?

**DynamoDB** manages data distribution for a team serving many independent codes. It allows optional attributes, but a new field alone does not make a fast lookup. A global secondary index can serve the dashboard while the main key serves scans. That index updates asynchronously. If editors must see a new link immediately, the PostgreSQL design in Short links waits for both lookups before reporting success.

Short links supplies 800 identical starting records and both indexes. Try the printer’s 60 ms deadline first, then check dashboard visibility at confirmation. It skips backfilling a new index, moving live data and switching traffic. Equal queue speeds isolate the effect of the design. Real costs depend on the workload.

What if the festival needs comedies in Japanese? Both databases can have a language index and a genre index. PostgreSQL can intersect lists of IDs before fetching full trailers. The planner may also pick one index or scan the table. A DynamoDB Query selects one table or index by key. Filtering the Japanese group for comedies still costs a read of the whole group. Both can maintain a combined lookup when that request becomes common.

What if both combined indexes are equally quick? A single offline kiosk can use SQLite and maintain that same two-column index locally. Editors making concurrent changes to a shared catalog can benefit from PostgreSQL. For a large service built around predictable key lookups, DynamoDB handles distribution for the team. The index describes one search. The database has to fit the whole workload.

Adding another database or cache also adds a path to configure, monitor, and recover. Start with the simplest layout that meets the customer promises, then replay a concrete change and inspect the cost. The game models these decisions with shared work budgets and simplified storage operations.`,
			links: [
				{ href: 'https://www.postgresql.org/docs/current/sql-createindex.html', label: 'Building a PostgreSQL index' },
				{ href: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.Partitions.html', label: 'DynamoDB partitions' },
				{ href: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GSI.OnlineOps.html', label: 'Adding a global secondary index' },
				{ href: '/workshops/new-grad/short-links', label: 'Play Tiny Orbit Search · Part 1 — Short links' },
				{ href: '/workshops/new-grad/unexpected-query', label: 'Play Tiny Orbit Search · Part 2 — The unexpected query' },
				{ href: '/workshops/new-grad/sharding', label: 'Play Tiny Orbit Scaling · Part 1 — Sharding' },
				{ href: '/workshops/junior/hash-ring', label: 'Play Tiny Orbit Scaling · Part 2 — The hash ring' },
				{ href: '/workshops/junior/growing-pains', label: 'Play Tiny Orbit Scaling · Part 3 — Growing pains' },
				{ href: '/workshops/junior/marketplace', label: 'Play Orbit Books · Part 2 — The marketplace' },
			],
		},
	],
};
