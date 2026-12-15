# Two stamps · unexpected query

What if Tiny Orbit only knows the required cone and nozzle? Find every blueprint with both stamps among 1,000. The first crew has room for two indexes. Each index lists matching model IDs. Following one list and inspecting every candidate works, but full records take longer to load than IDs. Put a cone or a nozzle on the Node.js reader to select an index. Removing both stamps asks the database to scan every model. Try checking both lists before collecting the actual models. Count the models fetched and the list entries examined.

Eight more crews now ask the same question 24 ms apart. Each needs the ten matching models within 200 ms. A third shelf is available. An index keyed by both stamps lets the reader seek the pair at once if it supplies both. Does the repeated search justify reserving that shelf?

## Study notes

The shared lookup resource performs posting-list filtering, intersection and paired-key matching. The application compares the resulting model IDs with a separate scan of the source records. The profile supplies part keys, data distribution, timing and index budget. This exercise charges the additional index against shelf count. It omits build time and update traffic, which The depot opens explores separately. See [PostgreSQL on combining indexes](https://www.postgresql.org/docs/current/indexes-bitmap-scans.html) and [the original query](unexpected-query.md).

Open **Order** to see the two search stamps. No model IDs arrive with that pallet. Open **Fetched parts** on the same order. Inspect the first three models the store pulled, one cone and one nozzle apiece. A crossed part fails the requested stamp. Try this with one stamp, both stamps and the paired index. **Delivery** reveals the matching IDs across two trays. Identical deliveries can hide very different amounts of discarded work.
