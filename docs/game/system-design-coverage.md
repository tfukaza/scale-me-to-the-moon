# System design coverage audit

See [system design interview practice](interview-questions.md) for the current Staff AI campaigns, agentic follow-ups and classic questions mapped to existing boards.

The morning edition, Short links, The reading list and their three Junior follow-ups are now playable. The table records the original gap analysis. The remaining recommendations are proposals. The [curriculum](curriculum.md) records shipped scenarios. Count a skill when a player can make the decision and observe its cost. Hidden chapters, tool names and dialogue alone do not establish prerequisites.

The [System Design Primer](https://github.com/donnemartin/system-design-primer#system-design-interview-questions-with-solutions) and [Codemia practice set](https://codemia.io/blog/path/how-to-answer-classic-system-design-interview-questions) suggest recurring question families. These are examples from practice material, not interview frequency statistics. Reuse a familiar business when two questions test the same mechanism.

| Interview question | Current foundation | New Grad action | Junior follow-up |
| --- | --- | --- | --- |
| How can a news site absorb a rush after an edit? | Publishing platform covers indexes and embedding. The viral blog tests cache freshness. | Add replica routing after Publishing platform. | Decide what can be acknowledged when a copy falls behind or disconnects. |
| How does a short URL find its destination? | The night shift limits redirects. Lost acknowledgement encounters an unavailable shard. | Add key lookup and shard selection before The night shift. | Handle one busy creator, then one exceptionally popular link. |
| How would you build a home feed? | Dispatch desk and Order fulfillment cover background work. | Compare assembling a page on demand with preparing a list when someone posts. | Mix both approaches when one writer has millions of followers. Measure backlog and feed age. |
| How do users recover chat history? | No visible catch-up lesson. Junior Index updates covers replay for search. | Teach stable pagination with tied timestamps on the newsroom archive. | Rework hidden Chat catch-up around reconnects, missed messages and repeated deliveries. |
| How does a service survive a burst or restart? | Catalog launch covers pooling. App outages introduces redundant apps in Junior. | Add a short load distribution experiment with two installed apps. Predict demand per app first. | Keep survivor sizing and failure diagnosis in App outages and On call. |
| How do you protect a busy public API? | Public market and The night shift cover access, routing and admission. | Retain. Check one noisy client against other customers. | Compare burst allowance with sustained limits and retry traffic. |
| How do you avoid double booking or charging? | Last seat covers atomic reservations. | Retain. | Lost acknowledgement tests retries and Auction Night tests contention. |
| How do you publish and deliver a video? | Premiere Night and Festival poster cover objects, jobs and edge copies. | Retain. | Upload intake adds interruptions and polling. Senior combines the paths. |

## Implemented experiments

The morning edition uses three waves of 480 reads and a concert correction. Inspect the version history to compare a reload 100 ms after the edit with the copy arriving at 350 ms. These timings and the different connection counts are workload assumptions. [Amazon RDS read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html) illustrate asynchronous copying. Breaking news models a stronger wait for application of the edit, comparable to [PostgreSQL remote_apply](https://www.postgresql.org/docs/current/runtime-config-replication.html). Its monitoring detects the break before the isolated edit, and a recovery service fences the old writer before promotion. These are supplied capabilities.

Short links compares confirmation and visibility. In Sharding, each cabled PostgreSQL building owns one shard. Node.js routes codes by hash. The hash ring compares adding one server under three prepared ownership maps. Growing pains requires a live migration. Managed DynamoDB partitions stay internal. The viral link distinguishes spreading different records with a [calculated suffix](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html) from absorbing repeated requests for a single record. See [MongoDB shard key guidance](https://www.mongodb.com/docs/manual/core/sharding-troubleshooting-shard-keys/).

The reading list compares eight indexed writer lookups with a prepared per-reader list of story IDs. The celebrity problem varies audience size and changes the number of readers arriving together. The largest writer has 256 followers in the replay. One worker slot spends 20 ms per delivery. The read lane spends 10 ms per list including merge work. These synthetic costs expose the [fan-out decision](https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-news-feed) on a small board. A prepared list is an example of a read model. [CQRS](https://learn.microsoft.com/azure/architecture/patterns/cqrs) can also use one shared store.
