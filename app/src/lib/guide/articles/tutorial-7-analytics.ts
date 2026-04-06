import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'tutorial-7-analytics',
	title: 'Level 7: Analytics & Data Pipelines',
	category: 'tutorial',
	summary: 'Your platform generates valuable data. Business analysts and data scientists need access — but their heavy queries can\'t run on production databases. You need a separate analytics path.',
	sections: [
		{
			heading: 'The situation',
			body: `Your blog platform is thriving. The microservice architecture from Level 6 handles user traffic smoothly. But now your team has grown beyond just engineers.

**The business team** wants daily reports: how many posts were published this week? Which authors have the most readers? What's the average time between a user signing up and their first post?

**The data scientist** wants to run experiments: do users who read more posts also write more? Is there a correlation between post length and engagement? What's the churn rate by user cohort?

These are legitimate needs. The data to answer them exists — it's in your production databases. But the queries to extract it are fundamentally different from user traffic.

A user request looks like: "Give me post #4821." That's a simple key lookup — fast, touches one row.

An analytics query looks like: "Count all posts grouped by author and month for the last 12 months." That scans millions of rows, aggregates across the entire table, and can take minutes.

When the data scientist runs that query on your production database, it competes for the same CPU, memory, and disk I/O as user traffic. A single analytics query can lock up the database long enough to cause user-facing timeouts.`,
		},
		{
			heading: 'OLTP vs OLAP: two kinds of database work',
			body: `The database world divides work into two categories:

**OLTP (Online Transaction Processing)** — what user traffic generates. Small, fast, targeted queries. "Get this row." "Insert this record." "Update this field." Millisecond response times. High volume. Each query touches a tiny fraction of the data.

**OLAP (Online Analytical Processing)** — what analysts need. Large, slow, scanning queries. "Aggregate all orders by region for Q3." "Find the top 10 authors by post count." Second-to-minute response times. Low volume but each query touches a huge fraction of the data.

These two workloads want different things from a database:
- OLTP wants **fast row-level access**, strong consistency, and low latency
- OLAP wants **fast column scanning**, large-scale aggregation, and throughput

A database optimized for OLTP (row-oriented storage, B-tree indexes, ACID transactions) is terrible at OLAP. And a database optimized for OLAP (columnar storage, bitmap indexes, approximate aggregations) is terrible at OLTP.

Trying to serve both from one database means neither is served well.`,
		},
		{
			heading: 'The data warehouse',
			body: `The solution is a **separate database optimized for analytics** — a data warehouse.

Your production databases continue serving user traffic (OLTP). Periodically, data is copied from production into the warehouse in an analytics-friendly format. Analysts query the warehouse, not production.

**Why a separate database?**
- Analytics queries don't affect production performance
- The warehouse can use columnar storage (stores data by column instead of by row), making aggregation queries 10-100x faster
- Data from multiple services can be combined in one place (blog posts + user accounts + search logs)
- The warehouse schema can be denormalized and pre-aggregated for common queries

**The tradeoff:** data in the warehouse is not real-time. It's a copy, and the copy has a delay — minutes, hours, or even a day depending on how you set up the pipeline. Analysts see yesterday's data, not this second's data.`,
		},
		{
			heading: 'ETL pipelines: getting data from production to warehouse',
			body: `Data doesn't magically appear in the warehouse. You need a pipeline to extract it from production, transform it into the analytics schema, and load it into the warehouse. This is **ETL (Extract, Transform, Load)**.

**Extract:** Pull data from production databases. This can be a scheduled query ("give me all posts created since the last export") or a log-based approach ("stream me every change as it happens").

**Transform:** Reshape the data for analytics. Denormalize related tables (join posts with authors), compute aggregates (daily post counts), filter out irrelevant fields, and clean up data quality issues.

**Load:** Write the transformed data into the warehouse.

**ETL as a game mechanic:** You wire up worker nodes that run on a cron schedule:
- A cron job fires every 60 game-seconds
- The worker queries the production database for new/changed records
- It processes the data (compute cost on the worker's CPU)
- It writes the results to the warehouse

The worker consumes production database connections during extraction — if you schedule ETL during peak hours, it competes with user traffic. Smart players schedule ETL during low-traffic periods or use a read replica as the extraction source.`,
		},
		{
			heading: 'Change Data Capture (CDC): the real-time alternative',
			body: `ETL is batch-oriented — it runs periodically, so there's always a delay. For analytics that need near-real-time data (fraud detection, live dashboards, real-time recommendations), you need **Change Data Capture (CDC)**.

CDC streams every database change as it happens — every insert, update, and delete — to a message queue or directly to the warehouse. The warehouse applies changes continuously, staying within seconds of the production database.

**CDC vs ETL:**
- ETL: simpler to set up, data is minutes/hours stale, runs on a schedule, spikes production load periodically
- CDC: more infrastructure to maintain, data is seconds stale, runs continuously, small constant load on production

In the game, CDC is implemented as a dedicated connection from the production database to a message queue, with a worker consuming the stream and writing to the warehouse. It's more infrastructure to build and maintain, but the payoff is real-time analytics.`,
		},
		{
			heading: 'The data lake: when you don\'t know what questions to ask',
			body: `A data warehouse has a structured schema — you decide in advance what tables and columns to create. This works when you know what reports you need.

But data scientists often don't know what they'll need. They want to explore, run ad-hoc queries, and discover patterns. For this, you dump **everything** into a **data lake** — a raw, unstructured store of all your data.

The data lake is typically built on cheap object storage. Every event, log entry, database change, and user action is dumped there in its raw form. Data scientists can query across all of it, join data from different services, and run machine learning models.

**The tradeoff:** data lakes are cheap and flexible but slow and messy. Querying raw data is much slower than querying a well-designed warehouse schema. Most mature systems have both: a lake for exploration and a warehouse for known reports.

**In the game:** the data lake is an object storage node receiving streams from multiple sources. It's cheap to store data there, but queries against it are slow. The warehouse is a specialized database node that's fast for analytics but expensive to run and requires ETL to populate.`,
		},
		{
			heading: 'Analyst users as a game mechanic',
			body: `In the game, analysts are a special type of user — like regular users, but instead of uploading and reading blog posts, they run analytical queries.

**Business analysts** run scheduled reports (daily revenue, weekly active users). These are predictable, periodic loads. If their queries hit production, you'll see a daily spike of database load.

**Data scientists** run ad-hoc exploratory queries at unpredictable times. These are heavy — full table scans, complex joins, aggregations across millions of rows. A single data science query on your production database can cause a visible latency spike for real users.

The player must build infrastructure to serve both audiences without them interfering with each other. The progression:

1. **No analytics infrastructure** — analysts query production directly. User traffic suffers during reports.
2. **Read replica for analysts** — analysts are routed to the replica. Better, but complex queries still slow down the replica (which might also serve user reads).
3. **Dedicated warehouse** — analysts get their own database. Production is untouched. But data is stale (ETL delay).
4. **CDC + warehouse** — near-real-time analytics without production impact. The most infrastructure to build, but the cleanest separation.`,
		},
		{
			heading: 'Where to go from here',
			body: `You've now built a complete platform: user-facing microservices, caching, load balancing, database replication, and an analytics pipeline. This covers the core backend concepts.

Beyond this point, the game opens into **freeform scenarios** with different products (food delivery, real-time games, e-commerce) that stress different parts of the tech stack. The concepts you learned in the tutorial — caching, replication, sharding, async processing, analytics pipelines — apply everywhere, but each scenario weights them differently.

The blog tutorial taught you the vocabulary. The scenarios test your fluency.`,
		},
	],
};
