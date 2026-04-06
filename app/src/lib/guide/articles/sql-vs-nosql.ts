import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'sql-vs-nosql',
	title: 'Choosing Between SQL and NoSQL Databases',
	category: 'databases',
	summary:
		'A decision framework for when to use relational databases, document stores, or both — and the tradeoffs each brings to your architecture.',
	sections: [
		{
			heading: 'What SQL databases are',
			body: `**SQL databases** — also called relational databases — store data in **tables** made up of rows and columns. Every table has a **schema**: a fixed definition of what columns exist, what types they hold, and what constraints apply (e.g., "email must be unique").

Popular examples include **PostgreSQL**, **MySQL**, and **Microsoft SQL Server**.

The key properties that define SQL databases:

- **Schemas enforce structure.** You declare the shape of your data up front. The database rejects anything that doesn't conform. This catches bugs early — you can't accidentally store a string where a number belongs.
- **ACID transactions** guarantee that a group of operations either all succeed or all fail. If you transfer money between two accounts, ACID ensures one account isn't debited without the other being credited. The four guarantees are **Atomicity** (all or nothing), **Consistency** (data always satisfies constraints), **Isolation** (concurrent transactions don't interfere), and **Durability** (committed data survives crashes).
- **JOINs** let you combine data from multiple tables in a single query. For example, you can write one query that fetches a user, all their blog posts, and the comments on each post — even though those live in three separate tables. This is extremely powerful for complex reporting and analytics.
- **A rich query language.** SQL supports filtering, sorting, grouping, aggregation, subqueries, window functions, and more. You can ask sophisticated questions about your data without writing application code to stitch results together.

The tradeoff: all of this structure and safety has a cost. Every write must validate against the schema, update indexes, and maintain transactional guarantees. Under very high write loads, this overhead adds up.`,
		},
		{
			heading: 'What NoSQL databases are',
			body: `**NoSQL databases** cover a broad family of non-relational data stores. The most common types:

- **Document stores** (MongoDB, CouchDB) store data as JSON-like documents. Each document can have a different structure — one blog post might have a "tags" field while another doesn't. There's no rigid schema enforced by the database.
- **Key-value stores** (Redis, DynamoDB) are the simplest model: you store a value under a key and retrieve it by that key. Extremely fast for lookups when you know exactly what you're looking for.
- **Wide-column stores** (Cassandra, HBase) organize data into rows and column families, optimized for queries across massive datasets.
- **Graph databases** (Neo4j) model data as nodes and edges, ideal for relationship-heavy queries like social networks.

The common thread across all NoSQL databases:

- **Flexible schema.** You can add fields to a document without altering a table definition. This makes iteration fast during early development and accommodates data that varies in shape.
- **Optimized for specific access patterns.** A key-value store is blazing fast when you fetch by key, but it can't efficiently answer "find all documents where status is active and created after January."
- **No JOINs** (in most cases). If your data is spread across collections, your application code has to fetch from each one separately and combine the results. This pushes complexity from the database into your application.
- **Horizontal scaling is a first-class feature.** Most NoSQL databases are designed from the ground up to run across many nodes, distributing data via **sharding**.`,
		},
		{
			heading: 'Performance characteristics',
			body: `The performance profile of SQL and NoSQL databases differs in important ways.

**SQL strengths:**
- **Complex queries are fast.** A well-indexed SQL database can execute a multi-table JOIN, filter by date range, group by category, and sort by count — all in one query, often in milliseconds. The query planner optimizes execution automatically.
- **Reads are predictable.** With proper indexing, read performance is consistent and well-understood.

**SQL weaknesses:**
- **Write-heavy workloads suffer.** Every write must maintain indexes, enforce constraints, and (if replicated) coordinate with replicas. Under thousands of writes per second, this overhead becomes the bottleneck.
- **Schema changes are expensive.** Adding a column to a table with millions of rows can lock the table for seconds or minutes.

**NoSQL strengths:**
- **Simple lookups are extremely fast.** Fetching a document by its key is often sub-millisecond. There's no query planning, no JOIN resolution, no constraint checking.
- **Write throughput is high.** Without schema enforcement and transactional coordination, writes are cheap. Append-only designs in some NoSQL databases make writes even faster.

**NoSQL weaknesses:**
- **Complex queries are slow or impossible.** Without JOINs, answering questions that span multiple collections requires multiple round trips and application-level logic. There's no query optimizer helping you.
- **Aggregations are limited.** Counting, grouping, and summarizing across large datasets is not what NoSQL databases are designed for.

The takeaway: **neither is universally faster.** SQL is faster for complex analytical queries. NoSQL is faster for simple key-based operations at high volume. The right choice depends on your access patterns.`,
		},
		{
			heading: 'Scaling differences',
			body: `This is where the two families diverge most dramatically.

**SQL databases scale vertically.** When your PostgreSQL server runs out of capacity, the primary strategy is to give it a **bigger machine** — more CPU, more RAM, faster disks. This is called **vertical scaling** (or "scaling up"). You can add read replicas to spread read traffic, but writes still funnel through a single primary node. There is a ceiling: eventually you hit the biggest machine available, or the cost becomes prohibitive.

Sharding a SQL database (splitting data across multiple servers) is possible but painful. The database wasn't designed for it, so you end up managing shard routing, cross-shard JOINs, and distributed transactions in your application code.

**NoSQL databases scale horizontally.** They're built to run across many commodity servers from day one. Data is automatically **sharded** — split across nodes based on a partition key. Adding capacity means adding more nodes to the cluster, and the database rebalances data automatically. This is **horizontal scaling** (or "scaling out").

A DynamoDB table or Cassandra cluster can grow from handling 1,000 requests per second to 1,000,000 requests per second by adding nodes. No single machine needs to be particularly powerful. This is how systems like Netflix, Discord, and Instagram handle planet-scale traffic.

**The cost of horizontal scaling:** your data model must be designed around the partition key. Queries that span multiple partitions are expensive. You lose the ability to do arbitrary JOINs. And you must handle **eventual consistency** (see the companion article) since replication across nodes takes time.`,
		},
		{
			heading: 'When to use which',
			body: `Here is a practical decision framework.

**Choose SQL when:**
- Your data has **clear relationships** — users have posts, posts have comments, comments have authors. JOINs are the natural way to query this.
- **Correctness is critical.** Financial transactions, inventory management, user authentication — anywhere a wrong read or lost write is unacceptable.
- Your query patterns are **varied and unpredictable.** SQL's flexible query language lets analysts and developers ask new questions without redesigning the data model.
- Your **write volume is moderate** (hundreds to low thousands per second). SQL handles this comfortably with proper indexing and hardware.

**Choose NoSQL when:**
- Your access pattern is **simple and known up front** — "get user profile by ID," "store this session," "append this event to a log."
- You need **very high throughput** (tens of thousands of writes per second or more).
- Your data is **naturally document-shaped** — nested, variable-structure objects that don't fit neatly into rows and columns.
- You need to **scale horizontally** to handle unpredictable or rapidly growing traffic.
- Your application can **tolerate eventual consistency** — a few seconds of stale data is acceptable.

**The red flags:**
- If you find yourself writing complex application logic to join data from multiple NoSQL collections, you probably need SQL.
- If your SQL database is constantly at capacity despite tuning and your queries are mostly simple key lookups, you probably need NoSQL.
- If you're choosing a database before understanding your access patterns, stop and map out your read and write paths first.`,
		},
		{
			heading: 'Using both together: polyglot persistence',
			body: `In practice, most production systems at scale use **both** SQL and NoSQL databases — a pattern called **polyglot persistence**. Each data store handles the workload it's best suited for.

A typical architecture:

- **SQL database for users and authentication.** User accounts, passwords, roles, permissions — this data is relational (users belong to organizations, organizations have subscription tiers) and correctness is non-negotiable. You never want a stale read on an authentication check.
- **NoSQL document store for content and feeds.** Blog posts, activity feeds, product listings — high-volume, read-heavy, naturally document-shaped. A few seconds of staleness is fine. Sharding across nodes handles traffic spikes.
- **Key-value store for sessions and caching.** Redis or Memcached sits in front of both databases, caching hot data for sub-millisecond reads. Session tokens are a perfect fit: simple key-based lookup, high volume, ephemeral.

The benefit: each database operates in its sweet spot. The SQL database stays small and fast because it only holds relational data that needs strong consistency. The NoSQL cluster handles the firehose of content reads without breaking a sweat.

**The cost of polyglot persistence:** operational complexity. You now have multiple database systems to deploy, monitor, back up, and keep healthy. Your application code needs to know which store to talk to for which data. Schema changes and data migrations get more involved. This is a tradeoff worth making at scale, but overkill for a simple app with moderate traffic.`,
		},
	],
};
