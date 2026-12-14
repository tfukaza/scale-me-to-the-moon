# SQL, NoSQL and the cost of a byline

Start an interview with a concrete question. **If Ada changes her name, should yesterday’s article change too?** A publication credit might be a permanent snapshot. A portfolio might promise to display the writer’s current name. Those two requirements lead to different designs even at exactly the same traffic volume.

SQL is a query language. In this comparison, “SQL” means a relational design in PostgreSQL. “NoSQL” covers several families. The game compares a document model in MongoDB with the relational model. A key-value store fits a lookup by a known key, a wide-column store can group ordered activity by partition, and a graph database can follow networks of relationships. Each has a different set of useful queries. See [Microsoft’s data store selection guide](https://learn.microsoft.com/en-us/azure/architecture/guide/technology-choices/data-store-overview).

## What a join costs

For one article, the application can issue one statement.

```sql
SELECT p.title, a.name
FROM posts AS p
JOIN authors AS a ON a.id = p.author_id
WHERE p.id = 121;
```

With primary keys on both IDs, the planner might find one post and probe one author. With a million matching articles, it might build a hash table of authors or merge two ordered inputs. Check how many rows match, how many times the inner operation runs, how wide the result is and whether sorting or hashing spills to disk. A one-to-many join can repeat a large parent payload for every child. Try [PostgreSQL EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html) with ANALYZE and BUFFERS on representative test data. ANALYZE executes the statement.

A list of five posts followed by five individual author queries costs **six requests**. A batch of distinct author IDs can reduce that to two. A join may need one. Query count, records examined, bytes transferred and elapsed time are separate measures. MongoDB also supports server-side joins through [$lookup](https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/). Indexing the matching field matters there too. See [Microsoft’s examples of N+1 and repeated data](https://learn.microsoft.com/en-us/ef/core/performance/efficient-querying).

## Decisions to compare

| Decision | Relational starting point | Document or key-based alternative | What to measure or ask |
| --- | --- | --- | --- |
| Access patterns | Combine rows in new ways for reporting and evolving filters. | Shape documents or partition keys around recurring reads. A new query might need another index or projection. | List the three busiest reads and a likely future one. [DynamoDB modeling](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/data-modeling.html) |
| Relationships | Keep a single authoritative author row. An association table can represent many writers per story. | Embed small fields used together. Keep references for shared, frequently edited or many-to-many data. | How many articles share a writer? How often does the writer change? [MongoDB relationships](https://www.mongodb.com/docs/manual/data-modeling/concepts/embedding-vs-references/) |
| Read and write cost | A join does matching work on reads. Updating a shared name can touch one row. | A copied name saves a lookup. Every copy consumes space and may need repair or deletion later. SQL can also store copies. | Multiply read savings by views and correction work by fan-out. Check tail latency during bursts. |
| Indexes | An ordered index can find the latest five rows quickly. Each change can require index upkeep. | Document indexes have similar costs. A key-value design may maintain a separate lookup by author. | Compare scans, sorts, index size and writes. [PostgreSQL indexes](https://www.postgresql.org/docs/current/indexes-intro.html) |
| Shape and growth | Columns make common fields explicit. PostgreSQL also supports [JSONB and indexing](https://www.postgresql.org/docs/current/datatype-json.html). | Nested documents can vary by article type. An ever-growing array of comments risks [document limits and heavier reads](https://www.mongodb.com/docs/manual/data-modeling/design-antipatterns/unbounded-arrays/). | Bound each collection. What happens to the most popular article? |
| Validation and evolution | Use [constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) for required fields, uniqueness and foreign keys. Coordinate schema migrations with running clients. | MongoDB offers [schema validation](https://www.mongodb.com/docs/manual/core/schema-validation/). Plan how old documents are read and how dangling references are prevented. | Test mixed versions, author deletion and backfills. |
| Transaction boundaries | [Transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html) can commit related row changes together. Concurrent updates can contend or require retries. | A MongoDB document update is atomic. Multi-document transactions are available at additional cost. A bulk update alone gives [per-document atomicity](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/). | Which changes must succeed together? What if a writer crashes halfway through? |
| Freshness and availability | A reader routed to an asynchronous replica may see older data. Choose where to read after a write. | Product and read path matter. DynamoDB offers strong reads on tables and local secondary indexes while global secondary indexes use eventual reads. | Define what “saved” promises during lag or a failure. [DynamoDB consistency and price](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html) |
| Distribution | Colocate related rows where possible. Cross-shard joins and transactions may require network coordination. | Partitioning can spread independent requests. One celebrity author may concentrate demand on one partition. | Test skew, queries spanning partitions and failover. [Partition key design](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html) |
| Operations and cost | Compare compute, memory, storage, connections, replicas and backup needs. | Include request charges where applicable, duplicated storage, secondary indexes, synchronization and repair. | Price peak and normal traffic. Test restore, migration, rollback and whether the team can operate two stores. |

## What players can test

1. **The publishing platform, Goal 1** starts with 12 posts. During a 34-post import the extra index costs 34 maintenance writes. Removing it shortens the slowest confirmation from 278 to 200 ms. Readers still meet the target.
2. **Goal 2** starts with 120 posts. Compare a scan, an indexed join, an indexed document reference and an indexed embedded byline against the same 180-reader rush. The index cuts the author page to five records. Both reference layouts examine two records per article. Embedding examines one. Practice on ordinary browsing to see all three indexed layouts pass.
3. **The byline correction** slows demand and changes the promise. Updating 73 copies and one profile means 74 writes. Early confirmation exposes stale names. Waiting breaks the editor’s deadline. Both indexed reference designs can pass with one write.

The [workload](../../app/src/lib/campaign/blog-workloads.ts) and [simulation](../../app/src/lib/campaign/blog-schema.ts) deliberately share one database queue and equal record costs. The options represent preloaded designs. Switching stores skips migration. The game charges logical record work, with a separate question about query count. It does not benchmark vendors, simulate a query optimizer, price distributed transactions or model every database family. Try the [matched workload tests](../../app/src/lib/campaign/__tests__/blog-schema.test.ts) to check the comparisons.
